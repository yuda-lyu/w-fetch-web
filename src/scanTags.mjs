//原始HTML字串之標籤掃描, 供巢狀層數估算、<body>切取與標籤剝除共用, 不對外匯出
//
//略過註解; 屬性值引號內之'<'與'>'不算標籤; 皆為單趟, 處理時間與輸入長度成正比


//內容為純文字者, 其內之標籤不成為元素
//noscript與template不在此列: 本套件之解析未開啟scripting, 兩者之內容照樣建成元素
let RAW_TEXT = new Set('script style textarea title xmp iframe noembed noframes plaintext'.split(' '))

//註解: 以'-->'或'--!>'結束; '<!-->'與'<!--->'亦為已結束; 未關閉者直到結尾。與dropNonText同一規則
let RE_COMMENT = /<!--(?:-?>|[\s\S]*?(?:--!?>|$))/y


let _isSpace = (c) => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f'
let _isLetter = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')


//由標籤名之後掃到標籤結尾之'>', 屬性值引號內之'>'不算; 回傳'>'之位置, 標籤未結束者回-1
function _tagEnd(html, i) {
    let afterEq = false
    for (; i < html.length; i++) {
        let c = html[i]
        if (c === '>') {
            return i
        }
        if (afterEq && (c === '"' || c === '\'')) {
            i = html.indexOf(c, i + 1)
            if (i < 0) {
                return -1
            }
            afterEq = false
            continue
        }
        if (!_isSpace(c)) {
            afterEq = c === '='
        }
    }
    return -1
}


/**
 * 讀取指定位置之標籤
 *
 * @param {String} html 輸入HTML字串
 * @param {Integer} i 輸入'<'之位置整數，須在標籤與註解之外
 * @returns {Object|null} 回傳{name,isClose,start,end}，name為小寫標籤名，start與end為'<'與'>'之位置，標籤未結束者end為-1；該'<'不是標籤（其後非字母）者回傳null
 * @example
 *
 * import { readTag } from './src/scanTags.mjs'
 *
 * console.log(readTag('<P title="1>0">', 0))
 * // => { name: 'p', isClose: false, start: 0, end: 14 }
 *
 * console.log(readTag('< b', 0))
 * // => null
 *
 */
function readTag(html, i) {

    //'<'之後非字母者為文字; 須先於取標籤名判斷, 否則連續之'<'每個都會掃到結尾
    let isClose = html[i + 1] === '/'
    let at = i + (isClose ? 2 : 1)
    if (!_isLetter(html[at])) {
        return null
    }

    //標籤名
    let to = at
    while (to < html.length && !_isSpace(html[to]) && html[to] !== '/' && html[to] !== '>') {
        to += 1
    }

    return { name: html.slice(at, to).toLowerCase(), isClose, start: i, end: _tagEnd(html, to) }
}


/**
 * 取得指定位置起之下一個標籤
 *
 * @param {String} html 輸入HTML字串
 * @param {Integer} from 輸入起始位置整數，須在標籤與註解之外
 * @returns {Object|null} 回傳{name,isClose,start,end}，name為小寫標籤名，start與end為'<'與'>'之位置；沒有下一個標籤，或標籤未結束者回傳null
 * @example
 *
 * import { nextTag } from './src/scanTags.mjs'
 *
 * console.log(nextTag('<!-- <a> -->b<P title="1>0">', 0))
 * // => { name: 'p', isClose: false, start: 13, end: 27 }
 *
 */
function nextTag(html, from) {

    let i = html.indexOf('<', from)
    while (i >= 0) {

        //註解
        RE_COMMENT.lastIndex = i
        if (RE_COMMENT.test(html)) {
            i = html.indexOf('<', RE_COMMENT.lastIndex)
            continue
        }

        let tag = readTag(html, i)
        if (tag === null) {
            i = html.indexOf('<', i + 1)
            continue
        }
        return tag.end < 0 ? null : tag
    }

    return null
}


/**
 * 取得純文字元素之內容結束處，即其結束標籤名之後
 *
 * @param {String} html 輸入HTML字串
 * @param {String} name 輸入小寫標籤名字串
 * @param {Integer} from 輸入內容起始位置整數
 * @returns {Integer} 回傳位置整數，未關閉者與plaintext（無結束標籤）回傳-1
 */
function rawTextEnd(html, name, from) {
    if (name === 'plaintext') {
        return -1
    }
    let re = new RegExp('</' + name + '(?=[\\s/>])', 'gi')
    re.lastIndex = from
    return re.test(html) ? re.lastIndex : -1
}


export {
    RAW_TEXT,
    readTag,
    nextTag,
    rawTextEnd
}
