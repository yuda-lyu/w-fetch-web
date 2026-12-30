import pmRetry from 'wsemi/src/pmRetry.mjs'
import getRetryWaitMs from './getRetryWaitMs.mjs'
import logText from './logText.mjs'


/**
 * 以線性退避重試單次嘗試函數，直到成功或次數用盡
 *
 * 三個抓取器的重試骨架原本各寫一份（含退避訊息共四處），本函數為其唯一實作；重試迴圈經wsemi之pmRetry，
 * 本函數只宣告本套件之政策（次數、退避、何時重試、退避訊息）。
 *
 * 單次嘗試函數回傳`{ok:true,...}`表示成功，回傳`{ok:false,...}`表示失敗；
 * 失敗時以`retryable:false`表示該錯誤不應重試（如HTTP 4xx、內容過短），
 * 未指定則視為可重試。抓取器自身的欄位（httpCode、html等）原樣帶回，本函數不解讀。
 * 單次嘗試函數拋錯者不重試，原錯誤外拋
 *
 * @param {Function} attemptFn 輸入單次嘗試async函數，簽章為(attempt)，回傳{ok,retryable,message,...}
 * @param {Object} cfg 輸入設定物件
 * @param {Integer} cfg.maxRetries 輸入最大重試次數整數，含初始共執行maxRetries+1次
 * @param {Integer} [cfg.baseDelayMs=3000] 輸入退避之基數毫秒正整數，由readRetryDelays取得，預設3000
 * @param {Integer} [cfg.maxDelayMs=15000] 輸入退避之上限毫秒正整數，由readRetryDelays取得，預設15000
 * @param {String} cfg.tag 輸入退避訊息之來源標籤字串
 * @param {Boolean} [cfg.useShowLog=true] 輸入是否輸出退避訊息布林值，預設true；訊息中之網址不含帳密與查詢參數
 * @returns {Promise} 回傳Promise，resolve回傳單次嘗試函數之最後結果並附加attempts實際執行次數
 * @example
 *
 * import withRetry from './src/withRetry.mjs'
 *
 * let test = async () => {
 *
 *     let n = 0
 *     let r = await withRetry(async () => {
 *         n += 1
 *         return n < 2 ? { ok: false, message: 'boom' } : { ok: true, value: n }
 *     }, { maxRetries: 3, tag: 'demo' })
 *     console.log(r.ok, r.value, r.attempts)
 *     // => true 2 2
 *
 * }
 * await test()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 */
async function withRetry(attemptFn, cfg) {

    let maxRetries = cfg.maxRetries
    let tag = cfg.tag
    let useShowLog = cfg.useShowLog !== false

    let attempts = 0
    let fun = (attempt) => {
        attempts = attempt
        return attemptFn(attempt)
    }

    let r = await pmRetry(fun, {
        maxAttempts: maxRetries + 1,
        delayMs: (n) => getRetryWaitMs(n, cfg),

        //成功與不可重試之失敗即停; 拋錯者不重試(pmRetry原樣外拋)
        shouldRetry: (o) => o.status === 'fulfilled' && !o.value.ok && o.value.retryable !== false,

        //退避訊息之唯一實作處; detail由抓取器提供, 未給時取其錯誤訊息。常含網址, 故經logText輸出
        onRetry: (o, attempt, ms) => {
            if (useShowLog) {
                let detail = o.value.logDetail || ('error: ' + (o.value.message || 'unknown'))
                process.stderr.write(`[${tag}] ${logText(detail)}，等 ${ms}ms 後重試 (${attempt}/${maxRetries})\n`)
            }
        },
    })

    return { ...r, attempts }
}


export default withRetry
