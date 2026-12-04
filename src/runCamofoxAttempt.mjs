import { spawn } from 'child_process'
import { dirname } from 'path'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import delay from 'wsemi/src/delay.mjs'
import waitFun from 'wsemi/src/waitFun.mjs'
import genID from 'wsemi/src/genID.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import execProcessKillPid from 'wsemi/src/execProcessKillPid.mjs'
import errText from './errText.mjs'


let IS_WIN = process.platform === 'win32'

//單次HTTP請求之硬上限, 使server啟動與tab對話不致無限等待
let FETCH_TIMEOUT_MS = 15000

//snapshot內容達此字數即視為足夠, 不再重取
let SNAPSHOT_ENOUGH_CHARS = 200

//就緒探測之間隔毫秒; 次數上限取最大值, 使就緒等待只由serverStartTimeoutMs決定
let READY_INTERVAL_MS = 300
let READY_ATTEMPT_MAX = 4294967295

//終止行程樹之子指令(taskkill或ps)逾時毫秒
let KILL_TIMEOUT_MS = 5000


//殺整棵進程樹, 經wsemi之execProcessKillPid
//
//原本: 自寫——Windows以execFileSync跑taskkill(未帶windowsHide, 由無主控台之背景行程呼叫時閃出視窗, 且同步佔住事件迴圈);
//      Linux/macOS以負PID對spawn時建立之行程群組送SIGTERM
//現在: Windows以taskkill /T /F(windowsHide); Linux/macOS以ps列舉子孫後由深至淺逐一SIGKILL; 子指令逾時5秒
//安裝方須配合: Linux/macOS之server改收SIGKILL(無從自行收尾); server先行結束而子孫已改掛他行程者不在其子孫之內
//
//失敗(含行程已不存在)時退回只終止直接子行程
async function killProcessTree(proc, deps = {}) {

    if (!proc || proc.killed) {
        return
    }

    let killTree = deps.killTree || execProcessKillPid

    try {
        await killTree(proc.pid, { timeout: KILL_TIMEOUT_MS })
        return
    }
    catch {}

    //最後手段: 只殺直接子行程
    try {
        proc.kill('SIGTERM')
    }
    catch {}
}


//帶硬上限之fetch, 逾時即abort
function _fetchTimeout(url, opt = {}) {
    return fetch(url, { ...opt, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
}


//輪詢等待Camofox server啟動完成, 經wsemi之waitFun, maxMs為總時限
//
//原本: 自寫迴圈只在兩次探測之間檢查時限, 探測請求卡住時須等其15秒上限, 實際等待可遠超serverStartTimeoutMs
//現在: 到maxMs即回未就緒; 進行中之請求由其自身之上限收尾, 結果忽略
//isDead回true(server起不來)時即停止探測
function _waitReady(base, maxMs, isDead) {
    let probe = async () => {
        if (isDead()) {
            return Promise.reject(new Error('server not spawned'))
        }
        try {
            let r = await _fetchTimeout(base + '/tabs')
            return r.ok
        }
        catch {
            return false
        }
    }
    return waitFun(probe, { timeoutMs: maxMs, timeInterval: READY_INTERVAL_MS, attemptNum: READY_ATTEMPT_MAX })
        .then(() => true, () => false)
}


//與已就緒之server進行tab對話: 建立tab、重取snapshot至足量、關閉tab
//取得tabId後即以try/finally保證DELETE, 不因中途失敗而遺留tab
async function _runSession(base, url, cfg) {

    let createRes = await _fetchTimeout(base + '/tabs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'fetchWebByCamofox', sessionKey: 's-' + genID(), url }),
    })
    let createJson = await createRes.json().catch(() => ({}))
    let tabId = createJson?.tabId
    if (!tabId) {

        //server回報之錯誤可能回顯網址, 遮罩其中之憑證
        return { ok: false, reason: 'camofox-error', message: maskDiagText('tab creation failed: ' + (createJson?.error || createJson?.message || 'no tabId')) }
    }

    let snap = null
    let chars = 0

    //記錄最後一次請求失敗之原因: 傳輸失敗與「頁面真的沒內容」是兩回事,
    //前者該重試、後者重試也沒用, 混報為camofox-empty會使呼叫端無從分辨
    let lastErr = null
    try {
        for (let i = 0; i <= cfg.snapshotRetries; i++) {
            try {
                let snapRes = await _fetchTimeout(base + '/tabs/' + tabId + '/snapshot?userId=fetchWebByCamofox')
                snap = await snapRes.json().catch(() => null)
                chars = (snap && snap.totalChars) || 0
                if (chars > SNAPSHOT_ENOUGH_CHARS) {
                    break
                }
            }
            catch (err) {
                lastErr = err
            }
            if (i < cfg.snapshotRetries) {
                if (cfg.useShowLog !== false) {
                    process.stderr.write(`[fetchWebByCamofox] snapshot ${i + 1} only ${chars} chars, waiting ${cfg.snapshotWaitMs}ms...\n`)
                }
                await delay(cfg.snapshotWaitMs)
            }
        }
    }
    finally {
        await _fetchTimeout(base + '/tabs/' + tabId + '?userId=fetchWebByCamofox', { method: 'DELETE' }).catch(() => {})
    }

    //從未取得任何回應且有請求錯誤: 屬傳輸層失敗而非內容為空
    if (snap === null && lastErr !== null) {
        return { ok: false, reason: 'camofox-error', message: 'snapshot request failed: ' + errText(lastErr) }
    }

    if (!snap || chars < cfg.snapshotMinChars || !isstr(snap.snapshot)) {
        return { ok: false, reason: 'camofox-empty', message: `camofox snapshot empty (${chars} chars)` }
    }

    //snapshot回應本身即帶tab當前網址(camofox server之page.url()), 此前被丟棄。
    //四個抓取器皆須回報內容實際來源, 少一個就是又一次「三個做得到、一個沒有」的不對稱
    return { ok: true, snapshot: snap.snapshot, snapshotChars: chars, finalUrl: isestr(snap.url) ? snap.url : undefined }
}


/**
 * 執行一次完整的Camofox抓取嘗試
 *
 * 本函數擁有單次嘗試的**完整資源生命週期**：spawn server、等待就緒、進行tab對話、
 * 並於回傳前必定殺掉整棵server進程樹。
 *
 * 資源必須在本函數回傳前釋放，呼叫端才可以安全地進入重試退避——
 * 若把清理留給呼叫端的finally，退避的3至15秒期間server與其佔用的埠會繼續存活
 *
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} cfg 輸入設定物件
 * @param {String} cfg.camofoxServer 輸入Camofox server之server.js絕對路徑字串
 * @param {Integer} cfg.port 輸入server監聽埠號整數
 * @param {Integer} cfg.serverStartTimeoutMs 輸入等待server就緒最長毫秒整數
 * @param {Integer} cfg.snapshotRetries 輸入snapshot內容不足時之重取次數整數
 * @param {Integer} cfg.snapshotWaitMs 輸入snapshot重取間隔毫秒整數
 * @param {Integer} cfg.snapshotMinChars 輸入snapshot最低有效字數整數
 * @param {Boolean} [cfg.useShowLog=true] 輸入是否輸出snapshot重取訊息布林值，預設true
 * @returns {Promise} 回傳Promise，resolve回傳{ok:true,snapshot,snapshotChars}或{ok:false,reason,message}，本函數不會reject
 */
async function runCamofoxAttempt(url, cfg) {

    let base = 'http://localhost:' + cfg.port
    let serverProc = null

    try {

        //啟動Camofox server, cwd須為套件目錄, 其camofox.config.json等設定由該處讀取
        //非Windows沿用detached使server自成行程群組, 本行程之終端訊號不直接波及它; 清理時走訪其子孫(見killProcessTree)
        serverProc = spawn('node', [cfg.camofoxServer], {
            cwd: dirname(cfg.camofoxServer),
            stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, CAMOFOX_PORT: String(cfg.port) },
            windowsHide: true,
            detached: !IS_WIN,
        })

        //spawn失敗(如PATH上沒有node)以非同步error事件回報, 未監聽即成uncaughtException而使呼叫端行程崩潰;
        //須於存取stdio之前掛上
        let spawnError = null
        serverProc.on('error', (err) => {
            spawnError = err
        })
        serverProc.stderr?.on('data', () => {})
        serverProc.stdout?.on('data', () => {})

        if (!(await _waitReady(base, cfg.serverStartTimeoutMs, () => spawnError !== null))) {
            if (spawnError !== null) {
                return { ok: false, reason: 'camofox-error', message: 'camofox server spawn failed: ' + errText(spawnError) }
            }
            return { ok: false, reason: 'camofox-error', message: 'camofox server failed to start within ' + (cfg.serverStartTimeoutMs / 1000) + 's' }
        }

        return await _runSession(base, url, cfg)
    }
    catch (err) {
        return { ok: false, reason: 'camofox-error', message: errText(err) }
    }
    finally {

        //清理必須在本函數回傳前完成, 不可留給呼叫端的重試迴圈
        if (serverProc) {
            await killProcessTree(serverProc)
            await delay(500)
        }
    }
}


export { killProcessTree }
export default runCamofoxAttempt
