import isstr from 'wsemi/src/isstr.mjs'
import strOneline from 'wsemi/src/strOneline.mjs'
import dropNonText from './dropNonText.mjs'
import htmlToText from './htmlToText.mjs'
import { RAW_TEXT, nextTag, rawTextEnd } from './scanTags.mjs'


//切出<body>內容: 第一個開標籤之後至最後一個</body>, 兩者不齊時視為全文
//
//原本: 直接以字串找<body與</body>
//為何不足: 註解、script、style、標題或屬性值內提到<body>者被當成頁面自己的, 正文被切掉一部分或混入腳本
//現在: 只認標籤; 註解、屬性值與純文字元素(見scanTags)內者不算
function _sliceBody(html) {
    let i = -1
    let j = -1

    //已知未關閉之純文字元素: 其後同名者亦必未關閉, 不再逐一找到結尾
    let opens = new Set()

    let tag = nextTag(html, 0)
    while (tag) {
        let { name, isClose, start, end } = tag
        let next = end + 1
        if (name === 'body') {
            if (isClose) {
                j = start
            }
            else if (i < 0) {
                i = next
            }
        }
        else if (!isClose && RAW_TEXT.has(name) && !opens.has(name)) {
            next = rawTextEnd(html, name, next)
            if (next < 0) {

                //未關閉者之內容如何處置由dropNonText決定, 此處照常往後找
                opens.add(name)
                next = end + 1
            }
        }
        tag = nextTag(html, next)
    }
    return i >= 0 && j >= i ? html.slice(i, j) : html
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

    return strOneline(htmlToText(dropNonText(_sliceBody(html))).replace(/\p{Cf}/gu, ''))
}


export default estimateVisibleText
