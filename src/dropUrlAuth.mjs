/**
 * 去除網址中之帳號與密碼
 *
 * 帳密只用於送出請求，不寫入對外結果之finalUrl：該欄常被存入紀錄或資料庫。
 * 不含帳密者與解不出之字串皆原樣回傳，不做正規化
 *
 * @param {String} url 輸入網址字串
 * @returns {String} 回傳不含帳號與密碼之網址字串
 * @example
 *
 * import dropUrlAuth from './src/dropUrlAuth.mjs'
 *
 * console.log(dropUrlAuth('http://user:pw@example.com/a?b=1'))
 * // => 'http://example.com/a?b=1'
 *
 * console.log(dropUrlAuth('http://EXAMPLE.com'))
 * // => 'http://EXAMPLE.com'
 *
 */
function dropUrlAuth(url) {
    let u
    try {
        u = new URL(url)
    }
    catch {
        return url
    }
    if (u.username === '' && u.password === '') {
        return url
    }
    u.username = ''
    u.password = ''
    return u.href
}


export default dropUrlAuth
