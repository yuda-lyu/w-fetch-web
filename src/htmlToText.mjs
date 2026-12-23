import htmlDecode from 'wsemi/src/htmlDecode.mjs'


/**
 * 由HTML片段取出純文字：剝除標籤、還原實體、收斂連續空白為一格並去頭尾
 *
 * 本套件「標籤剝成文字」之唯一實作（estimateVisibleText與parseGelonghui共用）。
 * 剝標籤只作用於最後一個'>'之前：其後不可能再有完整標籤，文字原樣保留；
 * 且該範圍內每個'<'必找得到'>'，故處理時間與輸入長度成正比
 *
 * @param {String} html 輸入HTML字串
 * @returns {String} 回傳純文字字串
 * @example
 *
 * import htmlToText from './src/htmlToText.mjs'
 *
 * console.log(htmlToText('<p>A&amp;B</p> <p>it&#39;s</p>'))
 * // => 'A&B it\'s'
 *
 */
function htmlToText(html) {
    let i = html.lastIndexOf('>') + 1
    let text = html.slice(0, i).replace(/<[^>]+>/g, '') + html.slice(i)
    return htmlDecode(text).replace(/\s+/g, ' ').trim()
}


export default htmlToText
