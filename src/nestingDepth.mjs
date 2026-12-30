//網頁巢狀層數之量測：供parseArticle於建DOM前、進Readability前把關，不對外匯出
//
//建DOM與Readability之耗時皆隨層數超線性成長且同步執行，故分兩段：
//  estimateNesting   建DOM前，由原始字串以單趟掃描估算，擋下建DOM本身就會停住呼叫端者
//  getDomDepth       建DOM後，以迭代走訪取實際層數
//
//估算不求與解析結果逐一相同，只求「正常頁面不誤判、層數真的很多時看得出來」：
//結束標籤可省略者(p、li、td等)不計層，但留在堆疊內當作記號，使其內未關閉之標籤隨之結束——
//常見之未關閉行內標籤(如以<i/>書寫之圖示)每列一個，若只以開關標籤之差計數，列數一多即誤判為巢狀過深

import { RAW_TEXT, nextTag, rawTextEnd } from './scanTags.mjs'


let _set = (s) => new Set(s.split(' '))

//無結束標籤者
let VOID = _set('area base basefont bgsound br col embed frame hr img input keygen link meta param source track wbr')

//文件骨架, 解析時各只有一個, 不計
let SKELETON = _set('html head body')

//結束標籤可省略者, 及其再次出現時視為已結束之同組標籤
let IMPLIED = new Map([
    ...['p', 'li', 'button', 'a', 'nobr', 'optgroup', 'caption', 'colgroup'].map((v) => [v, [v]]),
    ...['dt', 'dd'].map((v) => [v, ['dt', 'dd']]),
    ...['td', 'th'].map((v) => [v, ['td', 'th']]),
    ...['tbody', 'thead', 'tfoot'].map((v) => [v, ['tbody', 'thead', 'tfoot']]),
    ...['rp', 'rt'].map((v) => [v, ['rp', 'rt']]),
    ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((v) => [v, ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']]),
    ['tr', ['tr']],
    ['option', ['option']],
    ['form', ['form']],
])

//結束標籤不得跨越者: 其內之結束標籤只作用於其內
let SCOPE = _set('table template object marquee applet')

//區塊容器: 行內標籤之結束標籤不隔著它關閉其內容; 同組標籤亦不隔著它結束, 但下列兩類例外
let BLOCK = _set('address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer header hgroup listing main menu nav noscript ol pre search section select summary ul table template object marquee applet')

//例外一: 再次出現時只受SCOPE所隔, 其內未關閉之區塊一併結束(如<td><div>…<td>)
let ONLY_SCOPED = _set('td th tr tbody thead tfoot button')

//表格之組成部分: 不在表格內者解析時整個略過, 其內容照常相套
let TABLE_PART = _set('td th tr tbody thead tfoot')

//例外二: 再次出現時可隔著div與address結束, 其餘區塊仍隔開(如<li><div>…<li>)
let ITEM = _set('li dt dd')
let ITEM_PASS = _set('div address')

//於svg、math內出現時仍依HTML解讀者: 其自閉寫法不成立
let HTML_IN_FOREIGN = new Set([...BLOCK, ...IMPLIED.keys(), ...'b big code em font i s small span strike strong sub sup tt u var'.split(' ')])


//未關閉標籤之堆疊; 深度只計非IMPLIED者
function _mkStack() {

    let names = []
    let depth = 0

    //各名稱與三類邊界所在之位置, 皆由小至大
    //三類各存一份而不於查詢時往回找: 往回找者於外層區塊很多時, 每遇一個標籤就重掃一次
    let at = new Map()
    let scopes = []
    let blocks = []
    let itemBlocks = [] //ITEM_PASS以外之區塊
    let last = (list) => (list && list.length > 0 ? list[list.length - 1] : -1)
    let lastOf = (group) => Math.max(...group.map((v) => last(at.get(v))))
    let countOf = (name) => (at.has(name) ? at.get(name).length : 0)

    //同組標籤再次出現時, 隔開兩者之最近邊界
    let wallOf = (name) => {
        if (ONLY_SCOPED.has(name)) {
            return last(scopes)
        }
        return last(ITEM.has(name) ? itemBlocks : blocks)
    }

    let push = (name) => {
        let i = names.length
        names.push(name)
        if (!at.has(name)) {
            at.set(name, [])
        }
        at.get(name).push(i)
        if (SCOPE.has(name)) {
            scopes.push(i)
        }
        if (BLOCK.has(name)) {
            blocks.push(i)
            if (!ITEM_PASS.has(name)) {
                itemBlocks.push(i)
            }
        }
        depth += IMPLIED.has(name) ? 0 : 1
    }

    //關閉位置i(含)以上之全部
    let popTo = (i) => {
        while (names.length > i) {
            let name = names.pop()
            if (name === null) {
                continue
            }
            at.get(name).pop()
            if (SCOPE.has(name)) {
                scopes.pop()
            }
            if (BLOCK.has(name)) {
                blocks.pop()
                if (!ITEM_PASS.has(name)) {
                    itemBlocks.pop()
                }
            }
            depth -= IMPLIED.has(name) ? 0 : 1
        }
    }

    let open = (name) => {
        if (TABLE_PART.has(name)) {
            let scope = names[last(scopes)]
            if (scope !== 'table' && scope !== 'template') {
                return
            }
        }
        let group = IMPLIED.get(name)
        if (group) {
            let i = lastOf(group)
            if (i > wallOf(name)) {
                popTo(i)
            }
        }
        push(name)
    }

    let close = (name) => {
        let i = last(at.get(name))
        if (i < 0 || last(scopes) > i) {
            return
        }

        //行內標籤之內尚有未關閉之區塊者, 只有該行內標籤結束, 區塊仍在
        if (!BLOCK.has(name) && !IMPLIED.has(name) && last(blocks) > i) {
            names[i] = null
            at.get(name).pop()
            depth -= 1
            return
        }

        popTo(i)
    }

    return {
        open,
        close,
        getDepth: () => depth,

        //目前是否在svg或math內: 由堆疊得出, 使隨外層一併結束者(如<div><svg></div>)不再算在內
        isForeign: () => countOf('svg') + countOf('math') > 0,
    }
}


/**
 * 由原始HTML字串估算巢狀層數，單趟掃描，處理時間與輸入長度成正比
 *
 * 略過註解與內容為純文字之標籤（script、style、textarea、title等）；不計無結束標籤者與結束標籤可省略者，
 * svg與math內之自閉標籤亦不計
 *
 * @param {String} html 輸入HTML字串
 * @param {Integer} max 輸入上限整數，估得層數超過時即停止掃描
 * @returns {Integer} 回傳估得之最大層數整數，超過max時回傳max+1
 * @example
 *
 * import { estimateNesting } from './src/nestingDepth.mjs'
 *
 * console.log(estimateNesting('<body><div><p>a<p>b<br></div></body>', 1000))
 * // => 1
 *
 */
function estimateNesting(html, max) {

    let stack = _mkStack()
    let deepest = 0

    let tag = nextTag(html, 0)
    while (tag) {

        let { name, isClose, end } = tag
        let next = end + 1

        let isForeign = name === 'svg' || name === 'math'
        if (isClose) {
            stack.close(name)
        }
        else if (RAW_TEXT.has(name) && !stack.isForeign()) {
            next = rawTextEnd(html, name, next)
        }
        else if (!VOID.has(name) && !SKELETON.has(name)) {
            let isSelfClosed = html[end - 1] === '/' && (isForeign || (stack.isForeign() && !HTML_IN_FOREIGN.has(name)))
            if (!isSelfClosed) {
                stack.open(name)
                deepest = Math.max(deepest, stack.getDepth())
                if (deepest > max) {
                    return deepest
                }
            }
        }

        tag = next < 0 ? null : nextTag(html, next)
    }

    return deepest
}


/**
 * 以迭代走訪取得DOM節點之實際巢狀層數，直接子元素為第1層
 *
 * @param {Object} root 輸入DOM元素，自身不計
 * @param {Integer} max 輸入上限整數，層數超過時即停止走訪
 * @returns {Integer} 回傳最大層數整數，超過max時回傳max+1
 */
function getDomDepth(root, max) {

    let deepest = 0
    let depth = 0
    let node = root
    while (node) {

        if (node.firstElementChild) {
            node = node.firstElementChild
            depth += 1
            deepest = Math.max(deepest, depth)
            if (deepest > max) {
                return deepest
            }
            continue
        }

        //沒有子元素者換下一個兄弟, 該層走完則回上一層, 回到root即結束
        while (node !== root && !node.nextElementSibling) {
            node = node.parentElement
            depth -= 1
        }
        if (node === root) {
            break
        }
        node = node.nextElementSibling
    }

    return deepest
}


export {
    estimateNesting,
    getDomDepth
}
