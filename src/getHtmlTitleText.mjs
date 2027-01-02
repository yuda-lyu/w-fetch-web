import htmlDecode from 'wsemi/src/htmlDecode.mjs'
import strOneline from 'wsemi/src/strOneline.mjs'
import dropNonText from './dropNonText.mjs'


//標題; 內容為純文字, 其內之'<'亦為文字, 讀到結束標籤為止, 沒有結束標籤者只讀到第一個'<'
let RE_TITLE = /<title(?:\s[^<>]*)?>(?:([\s\S]*?)<\/title(?=[\s/>])|([^<]*))/i

//svg連同其內容; 其內之<title>為圖形之說明文字, 不是頁面標題
let RE_SVG = /<svg(?=[\s/>])[\s\S]*?(?:<\/svg\s*>|$)/gi

//svg或標題, 先出現者先成立: 標題文字內之<svg>不是圖形
let RE_SVG_OR_TITLE = new RegExp(RE_SVG.source + '|' + RE_TITLE.source, 'gi')


//取svg以外之第一個標題之文字, 沒有或其未結束者回undefined
//遇第一個標題即停: 其未結束者, 其後之標題亦必未結束, 逐一找到結尾會使處理時間隨長度平方增加
function _readClosedTitle(s) {
    for (let m of s.matchAll(RE_SVG_OR_TITLE)) {
        if (/^<title/i.test(m[0])) {
            return m[1]
        }
    }
    return undefined
}


/**
 * 取出網頁HTML之標題文字
 *
 * 本套件「自原始HTML讀標題」之唯一實作（判識與站台解析器共用）：取註解、script、style、svg以外之第一個<title>，標籤可帶屬性，
 * 實體還原為原字元，連續空白（含換行與不換行空白）收成一格並去頭尾；svg以外找不到者才取svg內者。
 * 標題之內容為純文字：其內之'<'與標籤皆為標題文字，讀到結束標籤為止；沒有結束標籤者只讀到第一個'<'。處理時間與輸入長度成正比
 *
 * 原本: 讀到標題內之第一個'<'為止
 * 為何不足: 標題含'<'者（如「a < b」、「<b>標籤之用法」）自該處起被截去
 * 安裝方須配合: 以標題字串當鍵或比對者，標題含'<'者現為完整標題
 *
 * @param {String} html 輸入網頁HTML字串
 * @returns {String} 回傳標題字串，無標題時回傳空字串
 * @example
 *
 * import getHtmlTitleText from './src/getHtmlTitleText.mjs'
 *
 * console.log(getHtmlTitleText('<title data-rh="true">A&amp;B\n Corp</title>'))
 * // => 'A&B Corp'
 *
 * console.log(getHtmlTitleText('<title>if a < b, use <b></title>'))
 * // => 'if a < b, use <b>'
 *
 */
function getHtmlTitleText(html) {
    let s = dropNonText(html)
    let text = _readClosedTitle(s)
    if (text === undefined) {

        //svg未關閉者會連同其後之標題一併去除, 故找不到時退回未去除svg者
        let m = s.replace(RE_SVG, '').match(RE_TITLE) || s.match(RE_TITLE)
        text = m ? m[1] ?? m[2] : ''
    }
    return strOneline(htmlDecode(text))
}


export default getHtmlTitleText
