import getUrlErrorResult from './getUrlErrorResult.mjs'
import { fetchedAtIso } from './fetchedAt.mjs'
import { DEFAULT_MAX_RETRIES, readRetryDelays } from './getRetryWaitMs.mjs'
import withRetry from './withRetry.mjs'
import resolveCamofoxServer from './resolveCamofoxServer.mjs'
import resolveCamofoxDriver from './resolveCamofoxDriver.mjs'
import snapshotToHtml, { unescapeQuoted } from './snapshotToHtml.mjs'
import runCamofoxAttempt from './runCamofoxAttempt.mjs'
import maskUrl from './maskUrl.mjs'
import { readNavTimeout } from './addressGuard.mjs'
import { getOptPInt, getOptP0Int, getOptPort, getOptBool } from './getOpt.mjs'
import { METHOD_CAMOFOX as METHOD } from './constants.mjs'


//預設值
let DEFAULT_PORT = 19377
let DEFAULT_SERVER_START_TIMEOUT_MS = 30000
let DEFAULT_SNAPSHOT_RETRIES = 3
let DEFAULT_SNAPSHOT_WAIT_MS = 5000
let SNAPSHOT_MIN_CHARS = 50


/**
 * 使用Camofox反偵測瀏覽器抓取網頁原始HTML，透過accessibility snapshot取得內容
 *
 * 流程：
 * 以Node模組解析機制取得已安裝之@askjo/camofox-browser之server.js位置；
 * 確認專用之playwright-core（別名依賴playwright-core-camofox）已安裝且版本相符；
 * spawn `node --import <掛鉤檔> <server.js>` 啟動Camofox server，使其改用該專用版本；
 * POST /tabs 建立tab；
 * GET /tabs/:id/snapshot 取accessibility snapshot(含內部重試)，逾80,000字者依server之分段逐段取完並拼回原文；
 * DELETE /tabs/:id 關閉tab；
 * 殺整棵server進程樹(經wsemi之execProcessKillPid：Windows以taskkill /T /F且不開視窗，Linux／macOS以ps列舉子孫後逐一SIGKILL)；
 * Windows上另終止其後才發現之遺留瀏覽器行程(只限本次server之瀏覽器所開者，不影響他人之同名行程)
 *
 * 對server之每次HTTP請求皆有硬上限，逾時即abort，不因server無回應而永久等待：建立分頁60秒(首個分頁須等瀏覽器開好)，其餘15秒；
 * 單次嘗試另有總時限，不超過放寬前各步上限之和(建立分頁以15秒計，由serverStartTimeoutMs、snapshotRetries、snapshotWaitMs、navigationTimeoutMs推得)，用盡者不再送請求；
 * 單次嘗試之server啟動與清理皆由runCamofoxAttempt完成，故重試退避期間不會佔用該埠
 *
 * 內容未能取完者(任一段取不到、頁面於取用期間一再改變、逾70段即約520萬字)為'camofox-error'而可重試，
 * message以'camofox snapshot incomplete, content not fully retrieved'起首，不回傳只有一部分之內容
 *
 * 專用之playwright-core：新版Playwright會多送Camoufox不收之協定欄位，故本階不使用依賴樹中由w-playwright決定版本者，
 * 而自帶一份；改換只發生於camofox server之行程內，不影響兩個Playwright階與呼叫端之行程，呼叫端已設之NODE_OPTIONS照常生效。
 * 細節見resolveCamofoxDriver與camofoxDriverHook
 *
 * 起server時之環境變數：當機回報預設關閉(傳CAMOFOX_CRASH_REPORT_ENABLED=false；只有呼叫端行程之同名環境變數為true時才開啟)，
 * 綁定位址預設127.0.0.1(呼叫端行程已設CAMOFOX_BIND_HOST者原樣傳入)，
 * server單次請求之上限預設60秒(傳HANDLER_TIMEOUT_MS=60000，呼叫端行程已設者原樣傳入)，其餘環境變數原樣傳入；細節見runCamofoxAttempt之buildServerEnv
 *
 * 該套件之server.js無任何export且於top-level即無條件listen，故只能spawn為子行程執行，
 * 不可直接import；解析不到安裝位置，或專用之playwright-core未安裝、版本不符時，回傳reason='camofox-not-found'且不起server。
 *
 * server以執行本套件之Node.js（process.execPath）起動，不需PATH內有node；執行檔不是node者（Electron、打包成單一執行檔）
 * 無法以它執行另一支程式，改用PATH內之node，須自行安裝
 *
 * 失敗歸因分四種：'camofox-not-found'為未安裝（含專用之playwright-core版本不符）、'camofox-empty'為頁面確實無足量內容（重試無益，不重試）、
 * 'camofox-error'為server起不來或於就緒前結束（不重試，launchCode為'E_SPAWN'）、server逾時未就緒、tab建立失敗、
 * snapshot傳輸失敗(含server回報錯誤)或未取完、推導而來之網址查不到名稱（以上可重試）、
 * 'internal-address'為推導而來之網址指向內網或公開網址轉到內網（不重試，規則見addressGuard）
 *
 * **同一埠號同時只能有一個抓取在進行，本函數不可並行呼叫。**
 * Camofox server綁定固定埠（預設19377），且就緒探測只確認該埠有服務回應、不驗證是否為自己啟動者。
 * 故並行呼叫時：後啟動者因埠被占用而啟動失敗，卻會探到前者的server而誤認就緒並借用之；
 * 待任一方先完成，其清理程序會殺掉該server，另一方隨即全數失敗（回'camofox-error'）。
 * 需要並行時，**必須為每個同時進行的呼叫指定互不相同的opt.port**。
 * 此限制同樣適用於auto模式的fetchWeb——其階梯末階即為本函數。
 *
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Integer} [opt.port=19377] 輸入Camofox server監聽埠號整數(1至65535，超出者視為未給)，預設19377。並行呼叫時每個呼叫須給不同埠號
 * @param {Integer} [opt.serverStartTimeoutMs=30000] 輸入等待Camofox server啟動最長毫秒整數，預設30000
 * @param {Integer} [opt.snapshotRetries=3] 輸入snapshot內容不足時之重取次數整數，預設3
 * @param {Integer} [opt.snapshotWaitMs=5000] 輸入snapshot重取間隔毫秒整數，預設5000
 * @param {Integer} [opt.maxRetries=5] 輸入失敗時最大重試次數整數，含初始共執行maxRetries+1次，預設5
 * @param {Integer} [opt.baseDelayMs=3000] 輸入重試前等待之基數毫秒整數，第n次失敗後等待n倍，預設3000
 * @param {Integer} [opt.maxDelayMs=15000] 輸入重試前等待之上限毫秒整數，預設15000
 * @param {Integer} [opt.navigationTimeoutMs=15000] 輸入查詢主機名之最長等待毫秒整數，預設15000；呼叫端給定之網址查不到名稱仍會續行，故至多等3秒
 * @param {Boolean} [opt.useShowLog=true] 輸入是否輸出重試退避與snapshot重取訊息布林值，預設true
 * @returns {Promise} 回傳Promise，resolve回傳結果物件，成功時為{status:'success',url,html,htmlLength,contentKind,snapshot,snapshotChars,method,fetchedAt,attempts}（contentKind恆為'synthesized'，因內容由accessibility snapshot合成），失敗時為{status:'error',url,message,reason,method,fetchedAt,attempts}（失敗時之url只留協定、主機、埠與路徑），因走到內網而擋下者另帶finalUrl（該內網網址，不含帳密），未安裝或server於本機起不來者另帶launchCode（'E_NOT_INSTALLED'、'E_SPAWN'、'E_START_TIMEOUT'），本函數不會reject
 * @example
 *
 * import fetchWebByCamofox from './src/fetchWebByCamofox.mjs'
 *
 * let test = async () => {
 *
 *     let r = await fetchWebByCamofox('https://mp.weixin.qq.com/s/xxxxxx')
 *     console.log(r.status, r.snapshotChars, r.htmlLength)
 *     // => 'success' 3215 4102
 *
 *     let re = await fetchWebByCamofox('abc')
 *     console.log(re.status, re.reason)
 *     // => 'error' 'invalid-url'
 *
 * }
 * await test()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 */
async function fetchWebByCamofox(url, opt = {}) {

    //fetchedAt
    let fetchedAt = fetchedAtIso()

    //check url
    let rErr = getUrlErrorResult(url, METHOD, fetchedAt)
    if (rErr) {
        return rErr
    }

    //notInstalled, 本階所需之套件未安裝, 不起server
    let notInstalled = (message) => ({
        status: 'error',
        url: maskUrl(url),
        message,
        reason: 'camofox-not-found',
        launchCode: 'E_NOT_INSTALLED',
        method: METHOD,
        fetchedAt,
        attempts: 0,
    })

    //camofoxServer
    let camofoxServer = resolveCamofoxServer()
    if (!camofoxServer) {
        return notInstalled('@askjo/camofox-browser not installed (npm install @askjo/camofox-browser)')
    }

    //driver, 專用驅動不可用時即停止: 任其使用依賴樹中之他版, 只會於開分頁或取snapshot時才失敗, 看不出原因
    let driver = resolveCamofoxDriver()
    if (!driver.ok) {
        return notInstalled(driver.message)
    }

    //port
    let port = getOptPort(opt, 'port', DEFAULT_PORT)

    //serverStartTimeoutMs
    let serverStartTimeoutMs = getOptPInt(opt, 'serverStartTimeoutMs', DEFAULT_SERVER_START_TIMEOUT_MS)

    //snapshotRetries
    let snapshotRetries = getOptP0Int(opt, 'snapshotRetries', DEFAULT_SNAPSHOT_RETRIES)

    //snapshotWaitMs
    let snapshotWaitMs = getOptP0Int(opt, 'snapshotWaitMs', DEFAULT_SNAPSHOT_WAIT_MS)

    //navTimeout
    let navTimeout = readNavTimeout(opt)

    //maxRetries
    let maxRetries = getOptP0Int(opt, 'maxRetries', DEFAULT_MAX_RETRIES)

    //useShowLog
    let useShowLog = getOptBool(opt, 'useShowLog', true)

    //單次嘗試自行擁有server之生命週期, 回傳時資源已釋放, 故退避期間不會有殘留server佔用埠
    let r = await withRetry(() => runCamofoxAttempt(url, {
        opt,
        navTimeout,
        camofoxServer,
        nodeArgs: driver.nodeArgs,
        port,
        serverStartTimeoutMs,
        snapshotRetries,
        snapshotWaitMs,
        snapshotMinChars: SNAPSHOT_MIN_CHARS,
        useShowLog,
    }), {
        maxRetries,
        ...readRetryDelays(opt),
        tag: 'fetchWebByCamofox',
        useShowLog,
    })

    if (r.ok) {
        //snapshot為每行一個節點, 錨定行首使每行只比對一次, 處理時間與輸入長度成正比
        let pageTitle = unescapeQuoted(r.snapshot.match(/^[ \t]*(?:- *)?'?heading\s+"(.+?)"\s*\[level=1\]/m)?.[1] || '')
        let html = snapshotToHtml(r.snapshot, pageTitle)
        return {
            status: 'success',
            url,
            html,
            htmlLength: html.length,
            contentKind: 'synthesized',
            snapshot: r.snapshot,
            snapshotChars: r.snapshotChars,

            //內容實際來源之網址, 由camofox server之snapshot回應帶回
            finalUrl: r.finalUrl,
            method: METHOD,
            fetchedAt,
            attempts: r.attempts,
        }
    }

    return {
        status: 'error',
        url: maskUrl(url),
        message: r.message,
        reason: r.reason,
        ...(r.finalUrl ? { finalUrl: r.finalUrl } : {}),
        ...(r.launchCode ? { launchCode: r.launchCode } : {}),
        method: METHOD,
        fetchedAt,
        attempts: r.attempts,
    }
}


export { snapshotToHtml }
export default fetchWebByCamofox
