import isestr from 'wsemi/src/isestr.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import maskDiagHttpUrl from 'wsemi/src/maskDiagHttpUrl.mjs'
import getDiagSecrets from 'wsemi/src/getDiagSecrets.mjs'


//網址去除查詢參數、片段與帳密: 本模組為其單一實作, 失敗結果(url、message)與過程訊息(logText)共用
//樣式與秘密清單一律取自wsemi, 本模組只決定怎麼組合
//
//原本: 失敗結果之url為輸入原樣; message只遮帳密與名稱為token、password、secret、api_key類之查詢參數
//為何不足: 名稱不在該清單內之參數(如識別碼、簽章、信箱)隨失敗結果進入呼叫端之紀錄
//現在: 失敗結果之url只留協定、主機、埠與路徑; message內之網址亦同, 該網址之查詢值與密碼(只有帳號者為其帳號)單獨出現者亦遮蔽。
//      成功結果之url與finalUrl不變; 因走到內網而擋下者之finalUrl供再呼叫一次之用, 亦不變
//安裝方須配合: 以失敗結果之url對回自己送出之網址者, 改用呼叫時自己持有之網址


//文字內之http(s)網址; 雙斜線可省略(https:example.com/a亦為有效書寫)。單引號可出現在路徑內, 不作為結尾
let RE_URL = /https?:[^\s"<>]+/gi

//含查詢參數、片段或帳密段者才需去除; 路徑含@者一併進入而結果不變
let RE_EXTRA = /[?#@]/


/**
 * 網址去除查詢參數、片段與帳密，只留協定、主機、埠與路徑
 *
 * 沒有查詢參數、片段與帳密者原樣回傳；有而無法解析者回'(invalid-url)'，非http(s)者只回協定名稱
 *
 * @param {String} url 輸入網址字串
 * @returns {String} 回傳去除後之網址字串
 * @example
 *
 * import maskUrl from './src/maskUrl.mjs'
 *
 * console.log(maskUrl('https://u:pw@example.com/a/b?id=7&sig=xyz#top'))
 * // => 'https://example.com/a/b'
 *
 * console.log(maskUrl('https://example.com/a'))
 * // => 'https://example.com/a'
 *
 */
function maskUrl(url) {
    return RE_EXTRA.test(url) ? maskDiagHttpUrl(url, { keepPath: true }) : url
}


/**
 * 文字內之http(s)網址一律去除查詢參數、片段與帳密，其餘文字不變
 *
 * @param {String} s 輸入文字字串
 * @returns {String} 回傳處理後之字串
 * @example
 *
 * import { maskUrlsIn } from './src/maskUrl.mjs'
 *
 * console.log(maskUrlsIn('HTTP 503 https://u:pw@example.com/a/b?id=7 retry'))
 * // => 'HTTP 503 https://example.com/a/b retry'
 *
 */
function maskUrlsIn(s) {
    return s.replace(RE_URL, maskUrl)
}


//url之秘密清單: 全部查詢值與密碼(含各編碼書寫), 不含主機、路徑與單獨之帳號; 只有帳號而沒有密碼者, 帳號即憑證, 另列
function _getSecrets(url) {
    if (!isestr(url)) {
        return []
    }
    let values = []
    try {
        let u = new URL(url)
        if (u.username !== '' && u.password === '') {
            values.push(u.username)
        }
    }
    catch {}
    return getDiagSecrets({ urls: [url], values }, { queryValues: 'all', keepHttpHost: true }).reject
}


/**
 * 將抓取某網址所得之外來訊息轉為可交給呼叫端之文字：其內之網址去除查詢參數、片段與帳密，該網址之查詢值與密碼(只有帳號者為其帳號)單獨出現者亦遮蔽，主機與路徑保留
 *
 * @param {String} s 輸入訊息字串
 * @param {String} [url] 輸入該次抓取之網址字串，未給者只處理文字內之網址與憑證樣式
 * @returns {String} 回傳處理後之字串
 * @example
 *
 * import { maskUrlText } from './src/maskUrl.mjs'
 *
 * console.log(maskUrlText('bad id user-7 at https://example.com/a?id=user-7', 'https://example.com/a?id=user-7'))
 * // => 'bad id *** at https://example.com/a'
 *
 */
function maskUrlText(s, url) {
    return maskDiagText(maskUrlsIn(s), _getSecrets(url))
}


export {
    maskUrlsIn,
    maskUrlText
}
export default maskUrl
