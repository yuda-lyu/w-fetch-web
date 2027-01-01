import runPlaywright from './runPlaywright.mjs'
import { METHOD_PW_HEADLESS as METHOD } from './constants.mjs'


//預設值
//
//本值與有頭模式之5000不同, 該差異自初版即存在且未見記錄。
//有頭模式另需等待驗證元件出現與人為點擊, 較長之等待有其道理, 但3000與5000這兩個
//具體數字未經量測, 屬未經驗證之推測。調整前應先量測真實頁面之渲染完成時間
let DEFAULT_POST_NAV_WAIT_MS = 3000


/**
 * 使用Playwright無頭Chrome抓取網頁原始HTML
 *
 * 特點：
 * 無頭模式適用SPA等須執行JS渲染之頁面；
 * 可見文字過少時自動穿透Shadow DOM取得內文並重組為簡易HTML；
 * 失敗時自動重試(線性退避，預設3至15秒)；
 * 經w-playwright啟動並指定channel='chrome'，故執行環境須已安裝Google Chrome瀏覽器；
 * 每次啟動之命令列一律含停用AutofillAiWalletPrivatePasses之守門參數(避免Windows帳號因LogonUser被鎖)，
 * 環境變數PWDEBUG(inspector值)或SELENIUM_REMOTE_URL有值時拒絕啟動並回playwright-error
 *
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Integer} [opt.navigationTimeoutMs=15000] 輸入頁面導航最長等待毫秒整數，預設15000
 * @param {Integer} [opt.postNavigationWaitMs=3000] 輸入導航後額外等待毫秒整數，等待JS轉址者於轉址完成後亦等，0為不等，預設3000
 * @param {Boolean} [opt.waitForRedirect=false] 輸入是否等待JS轉址完成布林值，預設false
 * @param {Integer} [opt.maxRetries=5] 輸入失敗時最大重試次數整數，含初始共執行maxRetries+1次，預設5
 * @param {Integer} [opt.baseDelayMs=3000] 輸入重試前等待之基數毫秒整數，第n次失敗後等待n倍，預設3000
 * @param {Integer} [opt.maxDelayMs=15000] 輸入重試前等待之上限毫秒整數，預設15000
 * @param {Boolean} [opt.useShowLog=true] 輸入是否輸出重試退避訊息布林值，預設true
 * @returns {Promise} 回傳Promise，resolve回傳結果物件，成功時為{status:'success',url,html,htmlLength,contentKind,method,fetchedAt,attempts}（contentKind為'raw'或'synthesized'，後者代表內容由Shadow DOM穿透後合成），失敗時為{status:'error',url,message,reason,method,fetchedAt,attempts}（失敗時之url只留協定、主機、埠與路徑），本函數不會reject
 * @example
 *
 * import fetchWebByPlaywrightHeadless from './src/fetchWebByPlaywrightHeadless.mjs'
 *
 * let test = async () => {
 *
 *     let r = await fetchWebByPlaywrightHeadless('https://example.com/')
 *     console.log(r.status, r.htmlLength)
 *     // => 'success' 234
 *
 *     let re = await fetchWebByPlaywrightHeadless('abc')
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
async function fetchWebByPlaywrightHeadless(url, opt = {}) {
    return runPlaywright(url, opt, {
        method: METHOD,
        logName: 'fetchWebByPlaywrightHeadless',
        defaultPostWaitMs: DEFAULT_POST_NAV_WAIT_MS,
        launch: { headless: true, channel: 'chrome' },
    })
}


export default fetchWebByPlaywrightHeadless
