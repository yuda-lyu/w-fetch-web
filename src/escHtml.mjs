import htmlEncode from 'wsemi/src/htmlEncode.mjs'


//合成HTML之符號轉義: 本模組為其單一擁有者(snapshotToHtml、extractPageContent、fetchMsn之重組文件共用)
//
//原本: 三處各自手寫replace, 轉義之字元集不一(兩處只轉& < >, 一處另轉雙引號)
//現在: 用wsemi之htmlEncode(onlySymbols): 只轉& < > " ' `六個符號, 非ASCII(中文)原樣; 經HTML解析後仍還原為原文
//useNamedReferences: 撇號與重音符轉為&apos;與&grave;——estimateVisibleText以&[a-z]+;把實體計為一字,
//若輸出數字參照(&#x27;)會被當成6個可見字元, 使合成內容之可見字數膨脹而影響判識門檻
//安裝方須配合: 合成之html(camofox階、Shadow DOM穿透、msn)中引號、撇號、重音符現為實體


let OPT_ENC = Object.freeze({ onlySymbols: true, useNamedReferences: true })


/**
 * 轉義HTML之特殊符號
 *
 * @param {String} s 輸入字串，非字串回傳''
 * @returns {String} 回傳轉義後字串
 * @example
 *
 * import escHtml from './src/escHtml.mjs'
 *
 * console.log(escHtml(`<a href='x'>中</a>`))
 * // => '&lt;a href=&apos;x&apos;&gt;中&lt;/a&gt;'
 *
 */
function escHtml(s) {
    return htmlEncode(s, OPT_ENC)
}


//escHtml所轉之引號、撇號、重音符還原為原字元, 供以字面估算可見字數者使用: estimateVisibleText把實體換成空白,
//緊鄰空白或位於首尾者會被併掉而少算, 使可見字數門檻之判定與轉義前不同(實測: 標題Loading、引號開頭之500字頁面由通過變為判作轉址)
let QUOTE_ENT = Object.freeze({ 'quot': '"', 'apos': '\'', 'grave': '`' })


/**
 * 還原合成HTML中之引號、撇號與重音符實體
 *
 * @param {String} html 輸入HTML字串
 * @returns {String} 回傳還原後字串
 * @example
 *
 * import { unescQuotes } from './src/escHtml.mjs'
 *
 * console.log(unescQuotes('a &quot; b &apos; &lt;'))
 * // => 'a " b \' &lt;'
 *
 */
function unescQuotes(html) {
    return html.replace(/&(quot|apos|grave);/g, (m, n) => QUOTE_ENT[n])
}


export { unescQuotes }
export default escHtml
