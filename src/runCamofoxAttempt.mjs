import { spawn } from 'child_process'
import { dirname } from 'path'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import cbol from 'wsemi/src/cbol.mjs'
import cstr from 'wsemi/src/cstr.mjs'
import delay from 'wsemi/src/delay.mjs'
import waitFun from 'wsemi/src/waitFun.mjs'
import genID from 'wsemi/src/genID.mjs'
import execProcessKillPid from 'wsemi/src/execProcessKillPid.mjs'
import execProcessList from 'wsemi/src/execProcessList.mjs'
import errText from './errText.mjs'
import { maskUrlText } from './maskUrl.mjs'
import dropUrlAuth from './dropUrlAuth.mjs'
import joinSnapshot from './joinSnapshot.mjs'
import { findBrowsers, findOrphans } from './camofoxOrphans.mjs'
import { createBrowserAddressGuard } from './addressGuard.mjs'
import { DEFAULT_NAV_TIMEOUT_MS } from './constants.mjs'


let IS_WIN = process.platform === 'win32'

//server啟動、tab建立、snapshot傳輸與名稱查詢失敗所採之reason
let REASON_CAMOFOX_ERROR = 'camofox-error'

//單次HTTP請求之硬上限, 使server啟動與tab對話不致無限等待
let FETCH_TIMEOUT_MS = 15000

//建立分頁之請求另設較長之上限: 首個分頁須等瀏覽器開好, 電腦滿載時逾15秒(實測16.8秒)
//server自身對此請求另有上限(其環境變數HANDLER_TIMEOUT_MS, 未設時30秒), 呼叫端未設者由buildServerEnv代設為同值
let CREATE_TIMEOUT_MS = 60000

//snapshot內容達此字數即視為足夠, 不再重取
let SNAPSHOT_ENOUGH_CHARS = 200

//一份snapshot分段取完之段數上限; server每段約74,800字, 足以涵蓋5,000,000字
let SEGMENT_MAX = 70

//就緒探測之間隔毫秒; 次數上限取最大值, 使就緒等待只由serverStartTimeoutMs決定
let READY_INTERVAL_MS = 300
let READY_ATTEMPT_MAX = 4294967295

//終止行程樹之子指令(taskkill或ps)逾時毫秒
let KILL_TIMEOUT_MS = 5000

//查詢行程清單, 與核對起始時刻後終止單一遺留行程之逾時毫秒; 平時約1秒, 逾時者只是不清理遺留行程
let PROC_TIMEOUT_MS = 10000

//本套件起camofox server時, 使用端未指定綁定位址所採用之位址
let DEFAULT_BIND_HOST = '127.0.0.1'

//萬用位址: server綁此類位址時本機任何位址皆連得到, 連線主機改用localhost
let WILDCARD_HOSTS = ['0.0.0.0', '::', '[::]']

//camofox server判讀之環境變數名稱
let ENV_CRASH_REPORT = 'CAMOFOX_CRASH_REPORT_ENABLED'
let ENV_BIND_HOST = 'CAMOFOX_BIND_HOST'
let ENV_HANDLER_TIMEOUT = 'HANDLER_TIMEOUT_MS'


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
 * 另代設HANDLER_TIMEOUT_MS(server單次請求之上限毫秒):
 * 原本: 不設, server採其預設30秒, 使本套件為開分頁所留之60秒實際只到30秒
 * 現在: 未設或為空白時傳60000(與本套件之上限同值), 已設則原樣傳
 * 安裝方須配合: 無; 自設較小值者開分頁之等待隨之縮短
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
    if (cstr(process.env[ENV_HANDLER_TIMEOUT]).trim() === '') {
        _setEnvKey(env, ENV_HANDLER_TIMEOUT, String(CREATE_TIMEOUT_MS))
    }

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


/**
 * 取得起Camofox server所用之node執行檔
 *
 * 原本: 一律以node為名由PATH尋找
 * 為何不足: PATH上沒有node(如以絕對路徑執行、由服務或排程起動)者本階必定失敗; 有多個版本者用到的不是呼叫端之版本
 * 現在: 目前行程由node執行檔執行者，用該執行檔(process.execPath)；
 *      其餘(Electron、打包成單一執行檔者)其執行檔即應用程式自己，以它起server會再開一次應用程式，故維持由PATH尋找node
 * 安裝方須配合: Electron與打包成單一執行檔者，須另裝Node.js並使PATH上找得到node
 *
 * @param {String} [execPath=process.execPath] 輸入目前行程之執行檔路徑字串，預設process.execPath
 * @returns {String} 回傳執行檔路徑字串，或字串'node'
 */
function getNodePath(execPath = process.execPath) {
    return /[\\/]node(?:js)?(?:\.exe)?$/i.test(execPath) ? execPath : 'node'
}


//子行程是否已自行結束; 已結束者其識別碼可能已由他行程重用, 不得再以該識別碼終止或認定任何行程
let _isExited = (proc) => (proc.exitCode ?? null) !== null || (proc.signalCode ?? null) !== null


//殺整棵進程樹, 經wsemi之execProcessKillPid
//
//原本: 自寫——Windows以execFileSync跑taskkill(未帶windowsHide, 由無主控台之背景行程呼叫時閃出視窗, 且同步佔住事件迴圈);
//      Linux/macOS以負PID對spawn時建立之行程群組送SIGTERM
//現在: Windows以taskkill /T /F(windowsHide); Linux/macOS以ps列舉子孫後由深至淺逐一SIGKILL; 子指令逾時5秒
//安裝方須配合: Linux/macOS之server改收SIGKILL(無從自行收尾); server先行結束而子孫已改掛他行程者不在其子孫之內
//
//失敗(含行程已不存在)時退回只終止直接子行程
//
//已自行結束者不終止任何行程, 其遺留之子孫亦不另清理: 查行程清單需時, 故於終止之前再確認一次
//
//Windows另清理終止後遺留之瀏覽器行程(認定見camofoxOrphans): 終止前後各查一次行程清單, 終止前查不到瀏覽器行程、
//任一次查詢失敗者不另終止任何行程。終止時核對起始時刻, 識別碼已由他行程重用者不終止。
//Linux/macOS未做(該處之子行程於父行程結束後改掛他行程, 不能以父行程認定)
async function killProcessTree(proc, deps = {}) {

    if (!proc || proc.killed || _isExited(proc)) {
        return
    }

    let killTree = deps.killTree || execProcessKillPid
    let listProcs = async () => {
        if (!(deps.isWin ?? IS_WIN)) {
            return []
        }
        try {
            return await (deps.listProcs || execProcessList)({ timeout: PROC_TIMEOUT_MS })
        }
        catch {
            return []
        }
    }

    let browsers = findBrowsers(await listProcs(), proc.pid)

    if (_isExited(proc)) {
        return
    }

    try {
        await killTree(proc.pid, { timeout: KILL_TIMEOUT_MS })
    }
    catch {

        //最後手段: 只殺直接子行程
        try {
            proc.kill('SIGTERM')
        }
        catch {}
    }
    let killedMs = Date.now()

    if (browsers.length > 0) {
        for (let p of findOrphans(await listProcs(), browsers, killedMs)) {
            await killTree(p.pid, { startMs: p.startMs, timeout: PROC_TIMEOUT_MS }).catch(() => {})
        }
    }
}


//帶硬上限之fetch, 逾時即abort
function _fetchTimeout(url, opt = {}, ms = FETCH_TIMEOUT_MS) {
    return fetch(url, { ...opt, signal: AbortSignal.timeout(ms) })
}


//單次嘗試自起server至關閉分頁之總時限毫秒: 放寬前各步上限之和, 其中建立分頁仍以一般請求之上限計。
//
//原本: 沒有明文之總時限, 最長需時即各步上限之和
//為何不足: 放寬建立分頁之請求與分段取完皆會使該和增加
//現在: 以放寬前各步上限之和為總時限, 各請求之上限不超過其剩餘時間(取snapshot者另留出其後查主機名之時間), 沒有剩餘時間者不送請求,
//      故單次嘗試不超過該和; 各步皆未逾其原上限者, 剩餘時間必足夠, 不受影響
function _getTotalMs(cfg) {
    let snapshotMs = (FETCH_TIMEOUT_MS + cfg.navTimeout) * (cfg.snapshotRetries + 1) + cfg.snapshotWaitMs * cfg.snapshotRetries
    return cfg.serverStartTimeoutMs + FETCH_TIMEOUT_MS + snapshotMs + FETCH_TIMEOUT_MS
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


//自第一段first起取完其餘各段並拼回原文
//
//原本: 只取第一段, 逾80,000字之頁面只得一部分內容(連同server之提示列)而仍為成功
//現在: 依nextOffset逐段取完, 拼回之長度等於totalChars才算成功
//安裝方須配合: snapshot與html不再有80,000字之上限; 內容未取完者由成功改為camofox-error(可重試)
//
//first為null即未取得第一段, 由呼叫端判定
//
//getSegment簽章為(offset), 回傳{seg,fail}; url為所抓之網址, 供訊息之遮蔽; 成功回{text}; 走到內網者回{fail}; 其餘回{why}, 其中頁面已改變而值得由第一段重取者另帶isChanged
async function _takeRest(first, getSegment, url) {
    if (first === null) {
        return {}
    }

    let segs = [first]
    let changed = { isChanged: true, why: 'page changed while being read' }

    for (let last = first; last.hasMore; last = segs[segs.length - 1]) {
        if (segs.length >= SEGMENT_MAX) {
            return { why: `more than ${SEGMENT_MAX} segments` }
        }
        let offset = last.nextOffset
        let r = await getSegment(offset).catch((err) => ({ why: errText(err, url) }))
        if (r.fail || r.why) {
            return r
        }
        if (r.seg === null) {
            return { why: `segment at ${offset} unavailable` }
        }

        //server之快照已失效者不理會offset而重新擷取並回第一段, 其字數與網址可與先前相同, 只看得出nextOffset未前進
        let isStuck = r.seg.hasMore && r.seg.nextOffset <= offset
        if (r.seg.url !== first.url || r.seg.totalChars !== first.totalChars || isStuck) {
            return changed
        }
        segs.push(r.seg)
    }

    let text = joinSnapshot(segs)
    return text === null ? changed : { text }
}


//與已就緒之server進行tab對話: 建立tab、重取snapshot至足量並取完各段、關閉tab
//取得tabId後即以try/finally保證DELETE, 不因中途失敗而遺留tab
//getRemain回傳單次嘗試之剩餘毫秒, 各請求之上限與重取間隔皆不超過它
async function _runSession(base, url, cfg, guard, getRemain) {

    //沒有時間可用者不送請求: 上限為0之請求仍可能先得到回應, 使單次嘗試超過其總時限而仍為成功
    let request = async (path, opt, ms = FETCH_TIMEOUT_MS) => {
        ms = Math.min(ms, getRemain())
        if (ms <= 0) {
            throw new Error('time limit of this attempt reached')
        }
        return _fetchTimeout(base + path, opt, ms)
    }

    let createRes = await request('/tabs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'fetchWebByCamofox', sessionKey: 's-' + genID(), url }),
    }, CREATE_TIMEOUT_MS)
    let createJson = await createRes.json().catch(() => ({}))
    let tabId = createJson?.tabId
    if (!tabId) {

        //server回報之錯誤可能回顯網址, 去除其查詢參數與帳密
        return { ok: false, reason: REASON_CAMOFOX_ERROR, message: 'tab creation failed: ' + maskUrlText(String(createJson?.error || createJson?.message || 'no tabId'), url) }
    }

    //可用於取snapshot之剩餘毫秒: 其後之查主機名不可截短(逾時即視為查不到而放行), 故先留出其時間, 使單次嘗試不逾總時限
    let getReadMs = () => Math.max(0, getRemain() - cfg.navTimeout)

    //取一段snapshot並檢查其網址; offset為0者由server重新擷取, 大於0者自最近一次擷取之內容切出
    //seg為null即未取得(狀態碼非2xx、非JSON、或沒有snapshot字串)
    let getSegment = async (offset) => {
        let res = await request('/tabs/' + tabId + '/snapshot?userId=fetchWebByCamofox' + (offset > 0 ? '&offset=' + offset : ''), {}, Math.min(FETCH_TIMEOUT_MS, getReadMs()))
        let seg = await res.json().catch(() => null)

        //位址檢查須先於字數與內容: 走到內網者, 重取或重試只會再連一次。
        //server未回url者以請求網址判
        let fail = await guard.next(isestr(seg?.url) ? seg.url : url)
        return { seg: res.ok && isstr(seg?.snapshot) ? seg : null, fail }
    }

    let snap = null
    let chars = 0

    //最近一次未取得snapshot之原因, 每次取用皆重設, 有取得者為null: 未取得與「頁面真的沒內容」是兩回事,
    //前者該重試、後者重試也沒用, 混報為camofox-empty會使呼叫端無從分辨
    let lastErr = null

    //取第一段, 字數不足者重取; 走到內網者回傳失敗結果, 其餘回傳null
    let takeFirst = async () => {

        //由第一段重取時不沿用前次之第一段, 否則重取失敗者會以舊的第一段接新的後續段
        snap = null
        chars = 0

        for (let i = 0; i <= cfg.snapshotRetries; i++) {
            try {
                let r = await getSegment(0)
                if (r.fail) {
                    return r.fail
                }
                snap = r.seg
                lastErr = snap === null ? new Error('no snapshot in response') : null

                //server未報總字數者以本段之長度計
                chars = snap === null ? 0 : snap.totalChars ?? snap.snapshot.length
                if (chars > SNAPSHOT_ENOUGH_CHARS) {
                    break
                }
            }
            catch (err) {
                lastErr = err

                //已沒有時間可取者不再等待與重取
                if (getReadMs() === 0) {
                    break
                }
            }
            if (i < cfg.snapshotRetries) {
                if (cfg.useShowLog !== false) {
                    process.stderr.write(`[fetchWebByCamofox] snapshot ${i + 1} only ${chars} chars, waiting ${cfg.snapshotWaitMs}ms...\n`)
                }
                await delay(Math.min(cfg.snapshotWaitMs, getReadMs()))
            }
        }
        return null
    }

    //_takeRest之結果: 取完者有text, 未取完者有why, 未取得第一段者兩者皆無
    let whole = {}
    let isAgain = false
    try {

        //取其餘各段時頁面已改變者, 由第一段重取一次
        for (let i = 0; i < 2; i++) {
            isAgain = i > 0
            let fail = await takeFirst()
            if (fail) {
                return fail
            }
            whole = await _takeRest(snap, getSegment, url)
            if (whole.fail) {
                return whole.fail
            }
            if (!whole.isChanged) {
                break
            }
        }
    }
    finally {
        await request('/tabs/' + tabId + '?userId=fetchWebByCamofox', { method: 'DELETE' }).catch(() => {})
    }

    //只取得一部分者不得當成完整結果; 頁面改變而由第一段重取, 仍未取得者亦同
    let incomplete = (why) => ({ ok: false, reason: REASON_CAMOFOX_ERROR, message: 'camofox snapshot incomplete, content not fully retrieved: ' + why })

    if (whole.why) {
        return incomplete(whole.why)
    }

    //字數以實際取得之內容計
    //原本: 以server所報之totalChars計。為何不足: server未報該值者一律當成0字, 有內容亦判為camofox-empty而不重試
    let text = whole.text ?? ''
    if (text.length < cfg.snapshotMinChars) {

        //最後一次未取得者, 無從得知內容是否確實不足
        if (lastErr !== null) {
            let why = errText(lastErr, url)
            return isAgain ? incomplete(why) : { ok: false, reason: REASON_CAMOFOX_ERROR, message: 'snapshot request failed: ' + why }
        }
        return { ok: false, retryable: false, reason: 'camofox-empty', message: `camofox snapshot empty (${text.length} chars)` }
    }

    //snapshot回應本身即帶tab當前網址(camofox server之page.url()), 此前被丟棄。
    //四個抓取器皆須回報內容實際來源, 少一個就是又一次「三個做得到、一個沒有」的不對稱
    return { ok: true, snapshot: text, snapshotChars: text.length, finalUrl: isestr(snap.url) ? dropUrlAuth(snap.url) : undefined }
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
 * 綁定位址預設127.0.0.1，單次請求之上限預設60秒，其餘照呼叫端行程原樣傳入；連線主機隨綁定位址(見buildBaseUrl)；細節與安裝方須配合見buildServerEnv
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
 * @returns {Promise} 回傳Promise，resolve回傳{ok:true,snapshot,snapshotChars,finalUrl}或{ok:false,reason,message}；內容確實不足者另帶retryable為false，因指向內網而擋下者另帶retryable為false與finalUrl，server於本機起不來者另帶launchCode，本函數不會reject
 */
async function runCamofoxAttempt(url, cfg) {
    cfg = { ...cfg, navTimeout: cfg.navTimeout ?? DEFAULT_NAV_TIMEOUT_MS }

    //位址檢查: 起點於起server前查, 不通過即不起server
    let guard = createBrowserAddressGuard(cfg.opt, REASON_CAMOFOX_ERROR, cfg.navTimeout)
    let fail = await guard.begin(url)
    if (fail) {
        return fail
    }

    //getRemain, 單次嘗試之剩餘毫秒
    let deadline = performance.now() + _getTotalMs(cfg)
    let getRemain = () => Math.max(0, Math.ceil(deadline - performance.now()))

    let env = buildServerEnv(cfg.port)
    let base = buildBaseUrl(env, cfg.port)
    let serverProc = null

    try {

        //啟動Camofox server, cwd須為套件目錄, 其camofox.config.json等設定由該處讀取
        //非Windows沿用detached使server自成行程群組, 本行程之終端訊號不直接波及它; 清理時走訪其子孫(見killProcessTree)
        serverProc = spawn(getNodePath(), [...cfg.nodeArgs, cfg.camofoxServer], {
            cwd: dirname(cfg.camofoxServer),
            stdio: ['ignore', 'pipe', 'pipe'],
            env,
            windowsHide: true,
            detached: !IS_WIN,
        })

        //server行程起不來或已自行結束之原因, 尚在執行者為空字串
        //
        //原本: 只監聽error事件, server起動後隨即結束(如設定有誤、相依不符、埠被占用)者, 仍等到serverStartTimeoutMs才回報逾時, 且照maxRetries重試
        //為何不足: 每次嘗試白等該時限(預設次數下合計數分鐘), 訊息亦看不出行程早已結束
        //現在: 行程結束即停止等待, 回報離開碼; 起不來與就緒前即結束者皆不重試(同一原因重試無用)
        //安裝方須配合: 此兩類失敗之attempts為1; 就緒前即結束者之launchCode由E_START_TIMEOUT改為E_SPAWN
        //
        //spawn失敗以非同步error事件回報, 未監聽即成uncaughtException而使呼叫端行程崩潰, 須於存取stdio之前掛上
        let deadWhy = ''
        let dead = new Promise((resolve) => {
            serverProc.on('error', (err) => {
                deadWhy = 'camofox server spawn failed: ' + errText(err, url)
                resolve(false)
            })
            serverProc.on('exit', (code, signal) => {
                deadWhy = deadWhy || 'camofox server exited during startup (' + (code === null ? 'signal ' + signal : 'exit code ' + code) + ')'
                resolve(false)
            })
        })
        serverProc.stderr?.on('data', () => {})
        serverProc.stdout?.on('data', () => {})

        //先就緒者照常進行: 同埠已有可用之server時, 本次起之server會因埠被占用而結束
        if (!(await Promise.race([_waitReady(base, cfg.serverStartTimeoutMs, () => deadWhy !== ''), dead]))) {
            if (deadWhy !== '') {
                return { ok: false, retryable: false, reason: REASON_CAMOFOX_ERROR, message: deadWhy, launchCode: 'E_SPAWN' }
            }
            return { ok: false, reason: REASON_CAMOFOX_ERROR, message: 'camofox server failed to start within ' + (cfg.serverStartTimeoutMs / 1000) + 's', launchCode: 'E_START_TIMEOUT' }
        }

        return await _runSession(base, url, cfg, guard, getRemain)
    }
    catch (err) {

        //spawn之部分失敗(如Windows之UNKNOWN)為同步拋出而不經error事件, 此時尚未取得行程, 同屬server起不來
        return { ok: false, reason: REASON_CAMOFOX_ERROR, message: errText(err, url), ...(serverProc === null ? { launchCode: 'E_SPAWN', retryable: false } : {}) }
    }
    finally {

        //清理必須在本函數回傳前完成, 不可留給呼叫端的重試迴圈
        if (serverProc) {
            await killProcessTree(serverProc)
            await delay(500)
        }
    }
}


export { killProcessTree, buildServerEnv, buildBaseUrl, getNodePath }
export default runCamofoxAttempt
