import isstr from 'wsemi/src/isstr.mjs'
import escHtml from './escHtml.mjs'


//「角色: 文字」之各角色、所轉成之標籤、文字是否可能外包一層引號
let ROLES = [
    ['paragraph', 'p', false],
    ['listitem', 'li', false],
    ['strong', 'strong', true],
    ['emphasis', 'em', true],
    ['text', 'span', true],
]


//整段恰由一對同種引號包住者去除該層引號, 其餘原樣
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
    return inner
}


//比對「角色: 文字」, 不符或文字為空者回null; line須已去頭尾空白
//文字含.不接受之換行字元(\r、U+2028等)者亦為不符
function _matchRole(line) {
    let hit = ROLES.find(([role]) => line.startsWith(role + ':'))
    if (!hit) {
        return null
    }
    let [role, tag, isQuotable] = hit
    let text = line.slice(role.length + 1).trimStart()
    if (isQuotable) {
        text = _unquote(text)
    }
    return /^.+$/.test(text) ? { tag, text } : null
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
            htmlParts.push(`<h${lvl}>${escHtml(headingMatch[1])}</h${lvl}>`)
            continue
        }

        //link與/url:皆跳過, 內容由子行處理
        if (/^(?:')?link\s+"/.test(trimmed)) {
            continue
        }
        if (/^\/url:\s+/.test(trimmed)) {
            continue
        }

        //img "alt"
        let imgMatch = trimmed.match(/^img\s+"(.+?)"/)
        if (imgMatch) {
            htmlParts.push(`<img alt="${escHtml(imgMatch[1])}">`)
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
        let optionMatch = trimmed.match(/^(?:')?option\s+"(.+?)"/)
        if (optionMatch) {
            htmlParts.push(`<p>${escHtml(optionMatch[1])}</p>`)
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


export default snapshotToHtml
