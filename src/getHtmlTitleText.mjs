import htmlDecode from 'wsemi/src/htmlDecode.mjs'
import dropNonText from './dropNonText.mjs'


let RE_TITLE = /<title(?:\s[^<>]*)?>([^<]*)/i

//svg連同其內容; 其內之<title>為圖形之說明文字, 不是頁面標題
let RE_SVG = /<svg(?=[\s/>])[\s\S]*?(?:<\/svg\s*>|$)/gi


/**
 * 取出網頁HTML之標題文字
 *
 * 本套件「自原始HTML讀標題」之唯一實作（判識與站台解析器共用）：取註解、script、style、svg以外之第一個<title>，標籤可帶屬性，
 * 實體還原為原字元，連續空白（含換行與不換行空白）收成一格並去頭尾；svg以外找不到者才取svg內者
 *
 * 原本: 判識與標題擷取各自以/<title>…/比對，帶屬性之標題取不到、實體不還原
 * 為何不足: 帶屬性或以實體書寫標題之攔阻頁被判為通過；解析所得標題含未還原之實體
 * 安裝方須配合: 以標題字串當鍵或比對者，實體處現為原字元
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
 */
function getHtmlTitleText(html) {
    let s = dropNonText(html)

    //svg未關閉者會連同其後之標題一併去除, 故找不到時退回未去除svg者
    let m = s.replace(RE_SVG, '').match(RE_TITLE) || s.match(RE_TITLE)
    return m ? htmlDecode(m[1]).replace(/\s+/g, ' ').trim() : ''
}


export default getHtmlTitleText
