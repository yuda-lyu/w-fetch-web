import { spawn } from 'child_process'
import { dirname } from 'path'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import cbol from 'wsemi/src/cbol.mjs'
import cstr from 'wsemi/src/cstr.mjs'
import delay from 'wsemi/src/delay.mjs'
import waitFun from 'wsemi/src/waitFun.mjs'
import genID from 'wsemi/src/genID.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import execProcessKillPid from 'wsemi/src/execProcessKillPid.mjs'
import errText from './errText.mjs'
import dropUrlAuth from './dropUrlAuth.mjs'
import { createBrowserAddressGuard } from './addressGuard.mjs'


let IS_WIN = process.platform === 'win32'

//server啟動、tab建立、snapshot傳輸與名稱查詢失敗所採之reason
let REASON_CAMOFOX_ERROR = 'camofox-error'

//單次HTTP請求之硬上限, 使server啟動與tab對話不致無限等待
let FETCH_TIMEOUT_MS = 15000

//snapshot內容達此字數即視為足夠, 不再重取
let SNAPSHOT_ENOUGH_CHARS = 200

//就緒探測之間隔毫秒; 次數上限取最大值, 使就緒等待只由serverStartTimeoutMs決定
let READY_INTERVAL_MS = 300
let READY_ATTEMPT_MAX = 4294967295

//終止行程樹之子指令(taskkill或ps)逾時毫秒
let KILL_TIMEOUT_MS = 5000

//本套件起camofox server時, 使用端未指定綁定位址所採用之位址
let DEFAULT_BIND_HOST = '127.0.0.1'

//萬用位址: server綁此類位址時本機任何位址皆連得到, 連線主機改用localhost
let WILDCARD_HOSTS = ['0.0.0.0', '::', '[::]']

//camofox server判讀之環境變數名稱
let ENV_CRASH_REPORT = 'CAMOFOX_CRASH_REPORT_ENABLED'
let ENV_BIND_HOST = 'CAMOFOX_BIND_HOST'


//設定環境變數複本之一個鍵; Windows之環境變數名稱不分大小寫, 複本卻是分大小寫之一般物件,
//須先移除複本內同名而大小寫不同之鍵, 否則子行程可能取到舊值
function _setEnvKey(env, name, value) {
    if (IS_WIN) {
        for (let k of Object.keys(env)) {
            if (k.toUpperCase() === name) {
                delete env[k]
            }
        }
    }
    env[name] = value
}


/**
 * 組出Camofox server之環境變數物件
 *
 * 原本: 直接傳 { ...process.env, CAMOFOX_PORT }, 不碰camofox之當機回報開關與綁定位址。
 *      camofox以「環境變數不是字串'false'」判定回報為開啟(含未設、空字串、'FALSE'、'0'),
 *      故抓取失敗時之環境資訊與錯誤文字(可能含內網主機名、本機路徑)預設即送往camofox之第三方端點;
 *      綁定位址未設時綁全部介面, 且未設存取金鑰時無驗證, 抓取期間同網段可驅動本機瀏覽器、讀取分頁內容
 * 不足: 使用端不知有此開關, 預設把資料送給第三方, 並向網段開放一個未驗證之瀏覽器控制埠
 * 現在: 當機回報預設關閉, 只有呼叫端行程之環境變數CAMOFOX_CRASH_REPORT_ENABLED經wsemi cbol判為true時才開啟
 *      (其餘值, 含空字串、'1'、'yes'、'FALSE', 一律傳'false'); 綁定位址未設或為空白時傳127.0.0.1, 已設則去前後空白後傳(連線主機隨之, 見buildBaseUrl)
 *      不改寫呼叫端之process.env, 僅作用於本次起之server行程
 * 安裝方須配合: 要保留當機回報(含自架中繼CAMOFOX_CRASH_REPORT_URL者)須設CAMOFOX_CRASH_REPORT_ENABLED=true;
 *      要自遠端連入該server須設CAMOFOX_BIND_HOST
 *
 * @param {Integer|String} port 輸入server監聽埠號
 * @returns {Object} 回傳環境變數物件, 供child_process.spawn之env使用
 */
function buildServerEnv(port) {

    //須直接讀process.env: Windows下其屬性查找不分大小寫, 展開後之複本不是
    let crash = cbol(process.env[ENV_CRASH_REPORT]) ? 'true' : 'false'
    let bind = cstr(process.env[ENV_BIND_HOST]).trim()

    let env = { ...process.env }
    _setEnvKey(env, 'CAMOFOX_PORT', String(port))
    _setEnvKey(env, ENV_CRASH_REPORT, crash)
    _setEnvKey(env, ENV_BIND_HOST, bind === '' ? DEFAULT_BIND_HOST : bind)

    return env
}


/**
 * 由傳給server之環境組出本套件連server所用之基底網址
 *
 * 原本: 綁定位址為本套件代設之127.0.0.1時連127.0.0.1，其餘一律連localhost——
 *      使用端自設具體位址(如192.168.1.5、127.0.0.2、::1)而server只綁該位址時，localhost解析所得之位址連不到，
 *      整個階被判為server未就緒(camofox-error)
 * 不足: 連線主機與server實際綁定之位址由兩處各自決定，兩者不一致即連不到
 * 現在: 連線主機取自傳給server之CAMOFOX_BIND_HOST(與綁定同一個擁有者，server綁在哪就連哪)：
 *      預設之127.0.0.1連127.0.0.1(不經localhost，以免同埠另有他人綁在::1時被帶走)；
 *      萬用位址(0.0.0.0、::、[::])連localhost；IPv6位址字面加方括號(::1連[::1])；
 *      其餘(localhost、具體IPv4位址、主機名)連該位址本身
 * 安裝方須配合: 自設CAMOFOX_BIND_HOST者，該位址須為本機連得到之位址
 *
 * @param {Object} env 輸入buildServerEnv回傳之環境變數物件
 * @param {Integer|String} port 輸入server監聽埠號
 * @returns {String} 回傳基底網址字串，形如http://127.0.0.1:19377
 */
function buildBaseUrl(env, port) {
    let bind = cstr(env[ENV_BIND_HOST]).trim()
    let host = bind
    if (bind === '' || WILDCARD_HOSTS.includes(bind)) {
        host = 'localhost'
    }
    else if (bind.includes(':') && !bind.startsWith('[')) {
        host = '[' + bind + ']'
    }
    return 'http://' + host + ':' + port
}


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
async function _runSession(base, url, cfg, guard) {

    let createRes = await _fetchTimeout(base + '/tabs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'fetchWebByCamofox', sessionKey: 's-' + genID(), url }),
    })
    let createJson = await createRes.json().catch(() => ({}))
    let tabId = createJson?.tabId
    if (!tabId) {

        //server回報之錯誤可能回顯網址, 遮罩其中之憑證
        return { ok: false, reason: REASON_CAMOFOX_ERROR, message: maskDiagText('tab creation failed: ' + (createJson?.error || createJson?.message || 'no tabId')) }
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

                //位址檢查須先於字數: 走到內網而內容不足者, 重取或重試只會再連一次。
                //server未回url者以請求網址判
                let fail = await guard.next(isestr(snap?.url) ? snap.url : url)
                if (fail) {
                    return fail
                }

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
        return { ok: false, reason: REASON_CAMOFOX_ERROR, message: 'snapshot request failed: ' + errText(lastErr) }
    }

    if (!snap || chars < cfg.snapshotMinChars || !isstr(snap.snapshot)) {
        return { ok: false, reason: 'camofox-empty', message: `camofox snapshot empty (${chars} chars)` }
    }

    //snapshot回應本身即帶tab當前網址(camofox server之page.url()), 此前被丟棄。
    //四個抓取器皆須回報內容實際來源, 少一個就是又一次「三個做得到、一個沒有」的不對稱
    return { ok: true, snapshot: snap.snapshot, snapshotChars: chars, finalUrl: isestr(snap.url) ? dropUrlAuth(snap.url) : undefined }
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
 * server之環境變數由buildServerEnv組出：當機回報預設關閉(僅呼叫端行程之CAMOFOX_CRASH_REPORT_ENABLED為true時開啟)，
 * 綁定位址預設127.0.0.1，其餘照呼叫端行程原樣傳入；連線主機隨綁定位址(見buildBaseUrl)；細節與安裝方須配合見buildServerEnv
 *
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} cfg 輸入設定物件
 * @param {Object} [cfg.opt={}] 輸入呼叫端之設定物件，供位址檢查讀取(見addressGuard)，預設{}
 * @param {Integer} [cfg.navTimeout=15000] 輸入起server前後查詢主機名之最長等待毫秒整數，預設15000
 * @param {String} cfg.camofoxServer 輸入Camofox server之server.js絕對路徑字串
 * @param {Array} cfg.nodeArgs 輸入起server時置於server.js之前之node參數字串陣列，由resolveCamofoxDriver取得(使server改用專用驅動)，不需者須明給空陣列
 * @param {Integer} cfg.port 輸入server監聽埠號整數
 * @param {Integer} cfg.serverStartTimeoutMs 輸入等待server就緒最長毫秒整數
 * @param {Integer} cfg.snapshotRetries 輸入snapshot內容不足時之重取次數整數
 * @param {Integer} cfg.snapshotWaitMs 輸入snapshot重取間隔毫秒整數
 * @param {Integer} cfg.snapshotMinChars 輸入snapshot最低有效字數整數
 * @param {Boolean} [cfg.useShowLog=true] 輸入是否輸出snapshot重取訊息布林值，預設true
 * @returns {Promise} 回傳Promise，resolve回傳{ok:true,snapshot,snapshotChars,finalUrl}或{ok:false,reason,message}；因指向內網而擋下者另帶retryable為false與finalUrl，server於本機起不來者另帶launchCode，本函數不會reject
 */
async function runCamofoxAttempt(url, cfg) {

    //位址檢查: 起點於起server前查, 不通過即不起server
    let guard = createBrowserAddressGuard(cfg.opt, REASON_CAMOFOX_ERROR, cfg.navTimeout)
    let fail = await guard.begin(url)
    if (fail) {
        return fail
    }

    let env = buildServerEnv(cfg.port)
    let base = buildBaseUrl(env, cfg.port)
    let serverProc = null

    try {

        //啟動Camofox server, cwd須為套件目錄, 其camofox.config.json等設定由該處讀取
        //非Windows沿用detached使server自成行程群組, 本行程之終端訊號不直接波及它; 清理時走訪其子孫(見killProcessTree)
        serverProc = spawn('node', [...cfg.nodeArgs, cfg.camofoxServer], {
            cwd: dirname(cfg.camofoxServer),
            stdio: ['ignore', 'pipe', 'pipe'],
            env,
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
                return { ok: false, reason: REASON_CAMOFOX_ERROR, message: 'camofox server spawn failed: ' + errText(spawnError), launchCode: 'E_SPAWN' }
            }
            return { ok: false, reason: REASON_CAMOFOX_ERROR, message: 'camofox server failed to start within ' + (cfg.serverStartTimeoutMs / 1000) + 's', launchCode: 'E_START_TIMEOUT' }
        }

        return await _runSession(base, url, cfg, guard)
    }
    catch (err) {

        //spawn之部分失敗(如Windows之UNKNOWN)為同步拋出而不經error事件, 此時尚未取得行程, 同屬server起不來
        return { ok: false, reason: REASON_CAMOFOX_ERROR, message: errText(err), ...(serverProc === null ? { launchCode: 'E_SPAWN' } : {}) }
    }
    finally {

        //清理必須在本函數回傳前完成, 不可留給呼叫端的重試迴圈
        if (serverProc) {
            await killProcessTree(serverProc)
            await delay(500)
        }
    }
}


export { killProcessTree, buildServerEnv, buildBaseUrl }
export default runCamofoxAttempt
