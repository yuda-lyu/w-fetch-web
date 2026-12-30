import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import maskDiagHttpUrl from 'wsemi/src/maskDiagHttpUrl.mjs'


//過程訊息(console與stderr)之文字處理: 本模組為其單一實作
//
//原本: 各處只以maskDiagText遮罩帳密與名稱為token、password、secret、api_key類之查詢參數
//為何不足: 名稱不在該清單內之參數(如識別碼、簽章、信箱)仍完整寫入紀錄
//現在: 文字內之http(s)網址一律只留協定、主機、埠與路徑, 查詢參數與#片段整段不輸出; 其餘文字照原遮罩
//      只作用於過程訊息; 結果之url、finalUrl、message照舊
//安裝方須配合: 以紀錄文字比對完整網址者改以結果之欄位比對


//文字內之http(s)網址; 雙斜線可省略(https:example.com/a亦為有效書寫)。單引號可出現在路徑內, 不作為結尾
let RE_URL = /https?:[^\s"<>]+/gi


/**
 * 將過程訊息轉為可寫入紀錄之文字：網址去除帳密、查詢參數與片段，其餘文字遮罩憑證
 *
 * @param {String} s 輸入過程訊息字串
 * @returns {String} 回傳可寫入紀錄之字串
 * @example
 *
 * import logText from './src/logText.mjs'
 *
 * console.log(logText('HTTP 503 https://u:pw@example.com/a/b?id=7&sig=xyz#top'))
 * // => 'HTTP 503 https://example.com/a/b'
 *
 * console.log(logText('blocked: https://example.com/a'))
 * // => 'blocked: https://example.com/a'
 *
 */
function logText(s) {
    return maskDiagText(s.replace(RE_URL, (u) => (/[?#@]/.test(u) ? maskDiagHttpUrl(u, { keepPath: true }) : u)))
}


export default logText
