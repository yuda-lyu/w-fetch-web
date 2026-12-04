import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'


//例外值轉對外訊息: 本模組為其單一實作
//
//原本: 各處各寫`err?.message || String(err)`——throw Object.create(null)這類值於catch內再拋TypeError,
//      使公開函數reject; 錯誤文字(curl之錯誤含整行命令, Playwright之錯誤含網址)原樣輸出, 網址帳密與token隨之外洩
//現在: 以wsemi之getErrorMessage取訊息(任何值皆不拋錯), 取不到時用固定退路字樣;
//      輸出前經wsemi之maskDiagText遮罩網址帳密與password／token／secret／api_key類之鍵值
//安裝方須配合: 以訊息字串比對者, 憑證處現為***; message為空字串之Error由'Error'改為'unknown error'


/**
 * 取得例外值之對外訊息字串(憑證已遮罩)
 *
 * @param {*} err 輸入任意例外值
 * @returns {String} 回傳訊息字串
 * @example
 *
 * import errText from './src/errText.mjs'
 *
 * console.log(errText(new Error('connect https://u:pw@h.example/a?token=abc failed')))
 * // => 'connect https://***@h.example/a?token=*** failed'
 *
 * console.log(errText(null))
 * // => 'unknown error'
 *
 */
function errText(err) {
    return maskDiagText(getErrorMessage(err) || 'unknown error')
}


export default errText
