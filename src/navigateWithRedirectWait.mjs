import { REDIRECT_WAIT_MS } from './constants.mjs'


//等待networkidle之最長毫秒
let NETWORK_IDLE_WAIT_MS = 10000


//供比對之主機名: 去掉開頭之www.。站台常先在裸網域與www之間轉一次, 那不是頁面自行轉往之目標
let _hostOf = (url) => new URL(url).hostname.replace(/^www\./, '')


/**
 * 導航至網址並等待JS轉址完成
 *
 * 先以domcontentloaded導航，再等待網址host脫離原host(代表已轉址，開頭之www.不計)，最後等待networkidle；
 * 等待轉址與networkidle皆為盡力而為，逾時不視為失敗
 *
 * @param {Object} page 輸入Playwright之page物件
 * @param {String} url 輸入待導航網址字串
 * @param {Integer} navTimeout 輸入導航最長等待毫秒整數
 * @returns {Promise} 回傳Promise，resolve回傳首次導航之Response物件（供呼叫端檢核HTTP狀態），同頁錨點導航等情形可能為null
 * @example
 *
 * import wpw from 'w-playwright'
 * import navigateWithRedirectWait from './src/navigateWithRedirectWait.mjs'
 *
 * let test = async () => {
 *
 *     let browser = await wpw.launchChromium({ headless: true, channel: 'chrome' })
 *     let page = await browser.newPage()
 *     await navigateWithRedirectWait(page, 'https://news.google.com/articles/xxxxxx', 15000)
 *     console.log(page.url())
 *     // => 'https://www.example-news.com/real-article'
 *     await browser.close()
 *
 * }
 * await test()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 */
async function navigateWithRedirectWait(page, url, navTimeout) {

    let originalHost = _hostOf(url)

    //回傳首次導航之Response供呼叫端檢核HTTP狀態
    //轉址後之最終頁狀態不在此物件內: 本函數之轉址由頁面內JS發動, 其請求不經此次導航。
    //故本值代表「所要求之網址本身回了什麼」, 這正是要檢核的對象
    let resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: navTimeout })

    //比對主機名而非「網址是否含原主機名」: 目標網址之參數或子網域名常帶原主機名, 以子字串判斷會白等到逾時
    await page
        .waitForURL((u) => _hostOf(u.href) !== originalHost, { timeout: REDIRECT_WAIT_MS })
        .catch(() => {})

    await page
        .waitForLoadState('networkidle', { timeout: NETWORK_IDLE_WAIT_MS })
        .catch(() => {})

    return resp
}


export default navigateWithRedirectWait
