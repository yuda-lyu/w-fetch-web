//一次比對註解與內容不含標籤之元素, 使先出現者先成立: 註解內之<script>不算標籤, script、textarea內之'<!--'不算註解。
//'<!-->'與'<!--->'依HTML標準即為已結束之註解, 結束處亦可寫為'--!>'; 標籤名後須接空白、'/'或'>', 使<style-guide>等自訂元素不被視為style。
//未關閉者一次吃到結尾, 故處理時間與輸入長度成正比
let RE_NON_TEXT = /<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<(script|style|textarea|title)(?=[\s/>])[\s\S]*?(?:<\/\1\s*>|$)/gi

//內容為文字者: 只為不使其內之'<!--'成為註解而比對, 本身原樣保留
let KEEPS = ['textarea', 'title']


/**
 * 由網頁HTML去除註解與script、style（含其內容；未關閉者視為直到結尾）
 *
 * 可見文字、標題、meta refresh三項判讀皆先經本函數，為此規則之唯一實作
 *
 * 原本: 可見文字以/<(script|style)…/比對，標題與meta refresh直接比對原文
 * 為何不足: 註解提到<script>者其後正文整段不見，<style-guide>等自訂元素之內容亦同，正常頁面被判為空內容；
 *           註解內之標題與meta refresh被當成頁面自己的
 *
 * @param {String} html 輸入HTML字串
 * @param {Boolean} [keepScript=false] 輸入是否保留script布林值，供判讀script內寫出之標籤，預設false
 * @returns {String} 回傳去除後之HTML字串
 * @example
 *
 * import dropNonText from './src/dropNonText.mjs'
 *
 * console.log(dropNonText('<!-- <script> --><p>a</p><style>b</style><style-guide>c</style-guide>'))
 * // => '<p>a</p><style-guide>c</style-guide>'
 *
 */
function dropNonText(html, keepScript = false) {
    let keeps = keepScript ? [...KEEPS, 'script'] : KEEPS
    return html.replace(RE_NON_TEXT, (m, name = '') => (keeps.includes(name.toLowerCase()) ? m : ''))
}


export default dropNonText
