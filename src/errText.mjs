import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import { maskUrlText } from './maskUrl.mjs'


//例外值轉對外訊息: 本模組為其單一實作
//
//原本: 各處各寫`err?.message || String(err)`——throw Object.create(null)這類值於catch內再拋TypeError,
//      使公開函數reject; 錯誤文字(curl之錯誤含整行命令, Playwright之錯誤含網址)原樣輸出, 網址帳密與token隨之外洩
//現在: 以wsemi之getErrorMessage取訊息(任何值皆不拋錯), 取不到時用固定退路字樣;
//      其內之網址去除查詢參數、片段與帳密, 所抓網址之查詢值與密碼(只有帳號者為其帳號)單獨出現者亦遮蔽(見maskUrl.mjs)
//安裝方須配合: 以訊息字串比對者, 網址處只剩協定、主機、埠與路徑, 其餘憑證處為***; message為空字串之Error由'Error'改為'unknown error'


/**
 * 取得例外值之對外訊息字串(網址之查詢參數與憑證已去除)
 *
 * @param {*} err 輸入任意例外值
 * @param {String} [url] 輸入該次抓取之網址字串，給了者其查詢值與密碼(只有帳號者為其帳號)單獨出現亦遮蔽
 * @returns {String} 回傳訊息字串
 * @example
 *
 * import errText from './src/errText.mjs'
 *
 * console.log(errText(new Error('connect https://u:pw@h.example/a?token=abc failed')))
 * // => 'connect https://h.example/a failed'
 *
 * console.log(errText(null))
 * // => 'unknown error'
 *
 */
function errText(err, url) {
    return maskUrlText(getErrorMessage(err) || 'unknown error', url)
}


export default errText
