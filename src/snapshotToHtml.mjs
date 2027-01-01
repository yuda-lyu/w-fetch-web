import isstr from 'wsemi/src/isstr.mjs'
import escHtml from './escHtml.mjs'


//「角色: 文字」之各角色與所轉成之標籤
let ROLES = [
    ['paragraph', 'p'],
    ['listitem', 'li'],
    ['strong', 'strong'],
    ['emphasis', 'em'],
    ['text', 'span'],
]


//雙引號內之跳脫還原為原字元, 單次由左至右掃描; 不在表內者原樣
//
//snapshot之文字含冒號加空白、起首為引號等情形時整段外包雙引號, heading、img、option之名稱則一律外包雙引號,
//其內之雙引號、反斜線與控制字元以反斜線跳脫: 文字為二位之x碼, 名稱為四位之u碼(JSON字串)
//
//原本: 只判斷是否為外包之引號, 跳脫照留
//為何不足: 「他說: "好"」成為「他說: \"好\"」, img與option之名稱於第一個跳脫之雙引號處截斷
let UNESC = Object.freeze({ '"': '"', '\\': '\\', 'b': '\b', 'f': '\f', 'n': '\n', 'r': '\r', 't': '\t' })
function unescapeQuoted(s) {
    return s.replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|(["\\bfnrt]))/g, (m, x, u, c) => (c === undefined ? String.fromCharCode(parseInt(x || u, 16)) : UNESC[c]))
}


//整段恰由一對同種引號包住者去除該層引號, 其為雙引號者另還原跳脫; 其餘原樣
//
//原本: 開頭與結尾之引號各自去除
//為何不足: 文字自身之引號只在一端者(如 He said "yes"、'90年代)少掉一個字元, 兩端各屬不同引文者("a"與"b")亦同
//現在: 首尾為同種引號、且其間沒有未跳脫之同種引號, 才視為外包之引號
function _unquote(s) {
    let q = s[0]
    if (s.length < 2 || (q !== '"' && q !== '\'') || s[s.length - 1] !== q) {
        return s
    }
    let inner = s.slice(1, -1)
    for (let i = 0; i < inner.length; i++) {
        if (inner[i] === '\\') {

            //跳脫者連同其後一字元略過; 位於末尾者表示結尾之引號是文字
            i += 1
            if (i === inner.length) {
                return s
            }
        }
        else if (inner[i] === q) {
            return s
        }
    }
    return q === '"' ? unescapeQuoted(inner) : inner
}


//比對「角色: 文字」, 不符或文字為空者回null; line須已去頭尾空白
//文字含.不接受之換行字元(\r、U+2028等)者亦為不符
function _matchRole(line) {
    let hit = ROLES.find(([role]) => line.startsWith(role + ':'))
    if (!hit) {
        return null
    }
    let [role, tag] = hit
    let raw = line.slice(role.length + 1).trimStart()

    //換行字元之檢查須先於還原: 還原所得之換行字元屬於文字
    let text = /^.+$/.test(raw) ? _unquote(raw) : ''
    return text === '' ? null : { tag, text }
}


/**
 * 將Camofox之accessibility snapshot轉換為簡易HTML
 *
 * 保留heading、paragraph、listitem、strong、emphasis、text、img等語意元素，跳過button、
 * banner、navigation等結構容器標記
 *
 * @param {String} snapshot 輸入accessibility snapshot字串
 * @param {String} [pageTitle=''] 輸入頁面標題字串，預設''
 * @returns {String} 回傳簡易HTML字串
 * @example
 *
 * import snapshotToHtml from './src/snapshotToHtml.mjs'
 *
 * console.log(snapshotToHtml('- heading "abc" [level=1]\n- paragraph: def', 'abc'))
 * // => '<!DOCTYPE html><html><head><title>abc</title></head><body><article><h1>abc</h1>\n<h1>abc</h1>\n<p>def</p></article></body></html>'
 *
 */
function snapshotToHtml(snapshot, pageTitle = '') {

    //check
    if (!isstr(snapshot)) {
        snapshot = ''
    }
    if (!isstr(pageTitle)) {
        pageTitle = ''
    }

    let lines = snapshot.split('\n')
    let htmlParts = []

    for (let line of lines) {

        let trimmed = line.replace(/^ *- */, '').trim()
        if (!trimmed) {
            continue
        }

        //heading "..." [level=N]
        let headingMatch = trimmed.match(/^(?:')?heading\s+"(.+?)"\s*\[level=(\d)\]/)
        if (headingMatch) {
            let lvl = headingMatch[2]
            htmlParts.push(`<h${lvl}>${escHtml(unescapeQuoted(headingMatch[1]))}</h${lvl}>`)
            continue
        }

        //link與/url:皆跳過, 內容由子行處理
        if (/^(?:')?link\s+"/.test(trimmed)) {
            continue
        }
        if (/^\/url:\s+/.test(trimmed)) {
            continue
        }

        //img "alt"; 跳脫之雙引號不作為結尾
        let imgMatch = trimmed.match(/^img\s+"((?:\\.|(?!["\\]).)+)"/)
        if (imgMatch) {
            htmlParts.push(`<img alt="${escHtml(unescapeQuoted(imgMatch[1]))}">`)
            continue
        }

        //paragraph: text、listitem: text、strong: text、emphasis: text、text: "..."
        //(paragraph與listitem獨佔一行而無內容者為容器, 由下方純文字行之排除清單略過)
        let hit = _matchRole(trimmed)
        if (hit) {
            htmlParts.push(`<${hit.tag}>${escHtml(hit.text)}</${hit.tag}>`)
            continue
        }

        //option "..." (微信附註)
        let optionMatch = trimmed.match(/^(?:')?option\s+"((?:\\.|(?!["\\]).)+)"/)
        if (optionMatch) {
            htmlParts.push(`<p>${escHtml(unescapeQuoted(optionMatch[1]))}</p>`)
            continue
        }

        //結構與容器標記皆跳過
        if (/^(button|banner|navigation|main|contentinfo|complementary|list)\b/.test(trimmed)) {
            continue
        }

        //純文字行; 角色名稱之前可帶一個引號(整鍵含特殊字元時所加)
        let plainText = _unquote(trimmed.replace(/\[e\d+\]/g, '').trim()).trim()
        if (
            plainText.length > 0 &&
            !/^['"]?(link|img|heading|paragraph|listitem|strong|emphasis|text|option|button|banner|navigation|main|contentinfo|complementary|list)\b/.test(plainText)
        ) {
            htmlParts.push(`<p>${escHtml(plainText)}</p>`)
        }
    }

    let titleEsc = escHtml(pageTitle)
    return (
        '<!DOCTYPE html><html><head><title>' + titleEsc + '</title></head>' +
        '<body><article><h1>' + titleEsc + '</h1>\n' +
        htmlParts.join('\n') +
        '</article></body></html>'
    )
}


export {
    unescapeQuoted
}
export default snapshotToHtml
