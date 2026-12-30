/**
 * 取得供站台規則比對之網址：與瀏覽器及curl實際連往之位址同一種書寫
 *
 * 原本: 站台規則直接比對呼叫端給的原字串
 * 為何不足: 前後空白、協定或主機大寫、省略雙斜線、帶帳密、預設埠、主機尾端之點等書寫皆為有效網址且抓得到，
 *           卻對不上規則，該站台之專屬抓取方式、轉址提取與內建解析器因而靜默失效
 * 現在: 以new URL()解析後之字串比對，另去除帳密與主機尾端之點；只用於比對，實際抓取與回傳之網址不變
 *
 * @param {String} url 輸入網址字串
 * @returns {String} 回傳供比對之網址字串，解不出網址者回傳原字串
 * @example
 *
 * import ruleUrl from './src/ruleUrl.mjs'
 *
 * console.log(ruleUrl(' HTTPS://WWW.Example.com:443/A?b=1'))
 * // => 'https://www.example.com/A?b=1'
 *
 * console.log(ruleUrl('https:u:pw@example.com./'))
 * // => 'https://example.com/'
 *
 */
function ruleUrl(url) {
    let u
    try {
        u = new URL(url)
    }
    catch {
        return url
    }
    u.username = ''
    u.password = ''
    u.hostname = u.hostname.replace(/\.$/, '')
    return u.href
}


export default ruleUrl
