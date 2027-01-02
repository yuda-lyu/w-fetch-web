import wpw from 'w-playwright'
import isestr from 'wsemi/src/isestr.mjs'
import getUrlErrorResult from './getUrlErrorResult.mjs'
import { fetchedAtIso } from './fetchedAt.mjs'
import { DEFAULT_MAX_RETRIES, readRetryDelays } from './getRetryWaitMs.mjs'
import withRetry from './withRetry.mjs'
import navigateWithRedirectWait from './navigateWithRedirectWait.mjs'
import extractPageContent from './extractPageContent.mjs'
import errText from './errText.mjs'
import dropUrlAuth from './dropUrlAuth.mjs'
import maskUrl from './maskUrl.mjs'
import { getOptP0Int, getOptBool } from './getOpt.mjs'
import { getBrowserPageOptions } from './requestIdentity.mjs'
import { checkHttpStatus } from './httpStatus.mjs'
import { createBrowserAddressGuard, readNavTimeout } from './addressGuard.mjs'
import isFatalLaunchCode from './isFatalLaunchCode.mjs'


//未另有歸因之失敗(啟動、導航、取內容)所採之reason
let REASON_PLAYWRIGHT_ERROR = 'playwright-error'


//取啟動錯誤之代碼; 讀不到或非'E_'起頭之字串者為E_LAUNCH
function _launchCodeOf(err) {
    try {
        let code = err.code
        return isestr(code) && code.startsWith('E_') ? code : 'E_LAUNCH'
    }
    catch {
        return 'E_LAUNCH'
    }
}


//導航等拋錯時, 頁面可能已轉到內網才逾時: 該情形改以internal-address回報而不重試, 否則每次重試再連一次。
//尚未導航(about:blank)、停在瀏覽器錯誤頁、讀不到網址, 或不屬內網者回null, 照原錯誤
async function _judgeAfterError(guard, page) {
    try {
        let pageUrl = page.url()
        if (!/^https?:/i.test(pageUrl)) {
            return null
        }
        let fail = await guard.next(pageUrl)
        return fail?.finalUrl ? fail : null
    }
    catch {
        return null
    }
}


//單次嘗試: 開瀏覽器、導航、取內容, 並於回傳前必定關閉瀏覽器
//資源在本函數回傳前釋放, 呼叫端才可安全進入重試退避
async function _runOnce(url, opt, cfg, o) {

    //位址檢查: 起點於啟動瀏覽器前查, 不通過即不啟動
    let guard = createBrowserAddressGuard(opt, REASON_PLAYWRIGHT_ERROR, o.navTimeout)
    let fail = await guard.begin(url)
    if (fail) {
        return fail
    }

    let browser = null
    let pid = null
    let page = null
    try {

        //啟動一律經w-playwright(本套件之唯一啟動點)
        //原本: 直接以playwright之chromium.launch(cfg.launch)啟動。
        //為何不足: Windows上Chromium 153起每啟動一個瀏覽器根行程即以無效密碼替目前使用者呼叫一次LogonUser,
        //10分鐘內10次即鎖住帳號; 而本函數每次嘗試各啟動一次(預設至多6次), 單次呼叫即可逼近門檻。
        //現在: w-playwright於每次啟動之命令列恰給一串--disable-features(Playwright預設＋AutofillAiWalletPrivatePasses＋呼叫端自給者),
        //並統一Playwright版本(由w-playwright決定)。
        //安裝方須配合: 仍須安裝Google Chrome(channel='chrome'); 環境變數PWDEBUG(inspector值)或SELENIUM_REMOTE_URL有值時拒絕啟動;
        //W_PLAYWRIGHT_LOGON_GUARD開啟時錯誤密碼次數>=1即拒絕; 啟動失敗之message改為w-playwright之固定詞彙(不再含Playwright原錯誤之命令列與路徑)。
        //以上拒絕與失敗皆回playwright-error並帶launchCode, 本函數仍不reject
        //
        //launchCode只在「尚未取得瀏覽器」時存在: 有此欄即為本機啟動問題, 與目標網址無關
        try {
            browser = await wpw.launchChromium(cfg.launch)
        }
        catch (err) {
            let launchCode = _launchCodeOf(err)
            return { ok: false, retryable: !isFatalLaunchCode(launchCode), message: errText(err, url), launchCode }
        }

        //主行程識別碼須於啟動後隨即取得: 供結束時之關閉使用, 瀏覽器卡住後即取不到
        pid = await wpw.getBrowserPid(browser)

        //套用呼叫端指定之HTTP請求身分
        //未指定者不帶入, 交由瀏覽器用自己的真實身分——硬套寫死的UA會與其餘指紋不一致,
        //對反偵測是負面的; 理由詳見requestIdentity.mjs
        page = await browser.newPage(getBrowserPageOptions(opt))

        if (cfg.onPage) {
            await cfg.onPage(page)
        }

        let resp = null
        if (o.waitForRedirect) {
            resp = await navigateWithRedirectWait(page, url, o.navTimeout)
        }
        else {
            resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: o.navTimeout })
        }

        //導航(含等待轉址)後之等待
        //原本: 等待轉址者不等, opt.postNavigationWaitMs對它無作用
        //為何不足: 轉址後之頁面若於載入後才以腳本補上內容, 呼叫端沒有辦法多等
        //現在: 兩種導航皆等
        //安裝方須配合: waitForRedirect者每次多等該毫秒數(預設無頭3000、有頭5000), 不需要者給postNavigationWaitMs:0
        await page.waitForTimeout(o.postWait)

        //位址檢查須先於HTTP狀態: 轉到內網而回4xx、5xx者, 歸因是走到內網而非站方回應異常
        fail = await guard.next(page.url())
        if (fail) {
            return fail
        }

        //HTTP狀態檢核, 判準與curl階共用同一模組
        //此前page.goto()之Response被丟棄, 於是**只有curl階看得到HTTP狀態**:
        //實測同一個回500與404的網址, curl回error/http-error, playwright回success並帶回錯誤頁HTML。
        //curl被擋而升級至playwright時, 站台的404或403頁面遂被當成抓取成功的內容送進判識與解析
        let httpCode = resp ? resp.status() : 0
        let bad = checkHttpStatus(httpCode)
        if (bad) {
            return { ok: false, retryable: bad.retryable, reason: bad.reason, message: bad.message, httpCode }
        }

        let extra = cfg.afterNavigate ? await cfg.afterNavigate(page, opt) : {}
        let { html, contentKind } = await extractPageContent(page)

        //內容實際來源之網址: 轉址(含JS轉址)後page.url()即為它, 與輸入之url可能不同。
        //navigateWithRedirectWait更是刻意等到host脫離原host, 故該路徑上兩者必然不同
        //
        //等待、點擊與取內容期間頁面可能又導航, 故取內容後以同一個值再檢查一次
        let finalUrl = page.url()
        fail = await guard.next(finalUrl)
        if (fail) {
            return fail
        }

        return { ok: true, html, contentKind, extra, httpCode, finalUrl: dropUrlAuth(finalUrl) }
    }
    catch (err) {

        //導航等錯誤之訊息常含完整網址, errText去除其查詢參數與帳密
        return await _judgeAfterError(guard, page) || { ok: false, message: errText(err, url) }
    }
    finally {

        //關閉之成敗不改變抓取結果
        //原本: await browser.close(), 沒有時限
        //為何不足: 瀏覽器卡住而不回應時, 已取得之內容無法交回, 呼叫端永遠等不到結果
        //現在: 10秒內關不掉者結束其行程; 不拋錯
        //安裝方須配合: 無
        await wpw.closeBrowser(browser, { pid })
    }
}


/**
 * 以Playwright抓取網頁原始HTML之共用流程
 *
 * 無頭與有頭兩種模式僅差別於：方法名稱、導航後預設等待毫秒、瀏覽器啟動參數、
 * 開頁後之前置處理、導航後之額外處理與其帶回之結果欄位。
 * 其餘（網址檢核、選項解析、重試與線性退避、Shadow DOM穿透、瀏覽器關閉）完全相同，
 * 故收斂於本函數，由fetchWebByPlaywrightHeadless與fetchWebByPlaywrightHead各自帶入設定
 *
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} opt 輸入設定物件，由呼叫端原樣轉入
 * @param {Object} cfg 輸入模式設定物件
 * @param {String} cfg.method 輸入方法名稱字串，寫入結果物件之method欄位
 * @param {String} cfg.logName 輸入重試訊息之前綴名稱字串
 * @param {Integer} cfg.defaultPostWaitMs 輸入導航後等待毫秒之預設值整數
 * @param {Object} cfg.launch 輸入w-playwright之launchChromium之參數物件(其合併守門參數後轉交Playwright之chromium.launch)
 * @param {Function} [cfg.onPage=null] 輸入開頁後、導航前之前置處理async函數，簽章為(page)，預設null
 * @param {Function} [cfg.afterNavigate=null] 輸入導航後、取內容前之處理async函數，簽章為(page,opt)，其回傳物件會併入成功結果，預設null
 * @returns {Promise} 回傳Promise，resolve回傳結果物件，成功時為{status:'success',url,html,htmlLength,contentKind,httpCode,...cfg.afterNavigate之回傳,method,fetchedAt,attempts}，失敗時為{status:'error',url,message,reason,httpCode,method,fetchedAt,attempts}（失敗時之url只留協定、主機、埠與路徑）（reason為'http-error'、'playwright-error'或'internal-address'），因走到內網而擋下者另帶finalUrl（該內網網址），瀏覽器於本機起不來者另帶launchCode，本函數不會reject
 */
async function runPlaywright(url, opt, cfg) {

    //fetchedAt
    let fetchedAt = fetchedAtIso()

    //check url
    let rErr = getUrlErrorResult(url, cfg.method, fetchedAt)
    if (rErr) {
        return rErr
    }

    //navTimeout
    let navTimeout = readNavTimeout(opt)

    //postWait
    let postWait = getOptP0Int(opt, 'postNavigationWaitMs', cfg.defaultPostWaitMs)

    //waitForRedirect
    let waitForRedirect = getOptBool(opt, 'waitForRedirect', false)

    //maxRetries
    let maxRetries = getOptP0Int(opt, 'maxRetries', DEFAULT_MAX_RETRIES)

    //useShowLog
    let useShowLog = getOptBool(opt, 'useShowLog', true)

    //單次嘗試自行擁有browser之生命週期, 回傳前必定關閉。
    //不可把close放在重試迴圈之finally——finally晚於catch內之await delay,
    //會使失敗的browser在退避的3至15秒期間繼續存活
    let r = await withRetry(() => _runOnce(url, opt, cfg, { navTimeout, postWait, waitForRedirect }), {
        maxRetries,
        ...readRetryDelays(opt),
        tag: cfg.logName,
        useShowLog,
    })

    if (r.ok) {
        return {
            status: 'success',
            url,
            html: r.html,
            htmlLength: r.html.length,
            contentKind: r.contentKind,

            //與curl階之成功結果同形: 該階自初版即回報httpCode, 此階先前沒有
            httpCode: r.httpCode,
            finalUrl: r.finalUrl,
            ...r.extra,
            method: cfg.method,
            fetchedAt,
            attempts: r.attempts,
        }
    }

    //歸因取單次嘗試自報者, 未自報時才落回playwright-error
    //此前一律寫死playwright-error, 使HTTP狀態所致之失敗與導航失敗無從區分——
    //前者不該重試(4xx)且是站方回應, 後者是本地環境或網路問題
    return {
        status: 'error',
        url: maskUrl(url),
        message: r.message,
        reason: r.reason || REASON_PLAYWRIGHT_ERROR,
        httpCode: r.httpCode,
        ...(r.finalUrl ? { finalUrl: r.finalUrl } : {}),
        ...(r.launchCode ? { launchCode: r.launchCode } : {}),
        method: cfg.method,
        fetchedAt,
        attempts: r.attempts,
    }
}


export default runPlaywright
