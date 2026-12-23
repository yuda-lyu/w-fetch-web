import isstr from 'wsemi/src/isstr.mjs'
import dropNonText from './dropNonText.mjs'
import htmlToText from './htmlToText.mjs'


//切出<body>內容: 第一個開標籤之後至最後一個</body>, 兩者不齊時視為全文
function _sliceBody(html) {
    let k = html.search(/<body/i)
    let i = k >= 0 ? html.indexOf('>', k) : -1
    let j = -1
    for (let m of html.matchAll(/<\/body>/gi)) {
        j = m.index
    }
    return i >= 0 && j > i ? html.slice(i + 1, j) : html
}


/**
 * 由網頁HTML估算可見文字內容
 *
 * 取<body>內容後移除註解、script、style（未關閉者視為直到結尾，規則見dropNonText）與標籤，還原實體，
 * 去除不佔版面之格式字元（零寬空白、軟連字號、方向標記等，即Unicode類別Cf）後壓縮空白，用以粗估頁面實質可見字數，
 * 供轉址殼頁、空內容頁之判識使用；處理時間與輸入長度成正比
 *
 * 原本: 具名實體換成空白、數字實體留原文
 * 為何不足: 同一字元因書寫方式不同而得不同字數（一個不換行空白之數字實體計為6字），影響以字數為準之判識
 * 現在: 實體一律還原為原字元再計字，合成內容與原始文件同一算法；還原後之格式字元不計，否則只有填充字元之殼頁被當成有內容
 *
 * @param {String} html 輸入網頁HTML字串
 * @returns {String} 回傳估算之可見文字字串
 * @example
 *
 * import estimateVisibleText from './src/estimateVisibleText.mjs'
 *
 * console.log(estimateVisibleText('<html><body><p>abc</p> <p>def</p></body></html>'))
 * // => 'abc def'
 *
 * console.log(estimateVisibleText('<body><script>var a=1</script><div>xyz</div></body>'))
 * // => 'xyz'
 *
 */
function estimateVisibleText(html) {

    //check
    if (!isstr(html)) {
        return ''
    }

    return htmlToText(dropNonText(_sliceBody(html))).replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim()
}


export default estimateVisibleText
