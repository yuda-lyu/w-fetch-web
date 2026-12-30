/**
 * 於頁面內取得穿透Shadow DOM之文字，供extractPageContent以page.evaluate執行
 *
 * 本函數會被轉為原始碼送入瀏覽器，故不得引用函數外之任何名稱。
 * 依畫面組成走訪：有shadowRoot者取其內容，插槽取放入之節點（沒有者取其預設內容），未放入任何插槽之節點不取；
 * 區塊元素與<br>前後換行，表格同列各格以空白相隔，其餘空白比照畫面收成一格（white-space保留換行者照留）。
 * script、style、noscript與非HTML元素（svg、math）之內容不取；不顯示之元素照取
 *
 * 原本: 只走訪子元素，取沒有子元素者之文字
 * 為何不足: 與子元素並列之文字（如<p>甲<b>乙</b>丙</p>之甲、丙）整段遺失；各元素之文字直接相接，段落之間沒有分隔
 * 現在: 走訪全部子節點，並依區塊邊界換行
 *
 * @returns {String} 回傳文字字串
 * @example
 *
 * import getDeepText from './src/getDeepText.mjs'
 *
 * let text = await page.evaluate(getDeepText)
 *
 */
function getDeepText() {

    let SKIPS = ['script', 'style', 'noscript']
    let NS_HTML = 'http://www.w3.org/1999/xhtml'

    //分隔先記為待加, 遇下一段文字才寫出: 行首與行尾因而不留空白, 相鄰之區塊邊界只換行一次
    //以陣列累積並只看最後一個字元, 使處理時間與內容長度成正比
    let parts = []
    let last = ''
    let pending = ''
    let push = (s) => {
        if (s !== '') {
            parts.push(pending, s)
            pending = ''
            last = s[s.length - 1]
        }
    }

    let newLine = () => {
        if (last !== '' && last !== '\n') {
            pending = '\n'
        }
    }

    let space = () => {
        if (pending === '' && last !== '' && !' \t\n'.includes(last)) {
            pending = ' '
        }
    }

    let addText = (s, keep) => {
        if (keep) {
            push(s)
            return
        }

        //只收CSS所稱之空白, 不換行空白等照留
        s.split(/[ \t\n\r\f]+/).forEach((w, i) => {
            if (i > 0) {
                space()
            }
            push(w)
        })
    }

    let walkAll = (nodes, keep) => {
        for (let node of nodes) {
            walk(node, keep)
        }
    }

    let walk = (node, keep) => {
        if (node.nodeType === 3) {
            addText(node.data, keep)
            return
        }
        if (node.nodeType !== 1 || node.namespaceURI !== NS_HTML || SKIPS.includes(node.localName)) {
            return
        }
        if (node.localName === 'br') {
            newLine()
            return
        }

        let style = getComputedStyle(node)
        let isCell = style.display === 'table-cell'
        let isInline = isCell || /^(inline|contents|ruby)/.test(style.display)
        let keepIn = /^(pre|break-spaces)/.test(style.whiteSpace)

        if (isCell) {
            space()
        }
        if (!isInline) {
            newLine()
        }

        if (node.shadowRoot) {
            walkAll(node.shadowRoot.childNodes, keepIn)
        }
        else {
            let assigned = node.localName === 'slot' ? node.assignedNodes() : []
            walkAll(assigned.length > 0 ? assigned : node.childNodes, keepIn)
        }

        if (isCell) {
            space()
        }
        if (!isInline) {
            newLine()
        }
    }

    walk(document.body || document.documentElement, false)
    return parts.join('').trim()
}


export default getDeepText
