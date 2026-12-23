import isstr from 'wsemi/src/isstr.mjs'
import escHtml from './escHtml.mjs'


//「角色: 文字」之各角色、所轉成之標籤、文字之比對式; 後三者之文字可帶一層引號
let RE_TEXT = /^(.+)$/
let RE_QUOTED = /^"?(.+?)"?$/
let ROLES = [
    ['paragraph', 'p', RE_TEXT],
    ['listitem', 'li', RE_TEXT],
    ['strong', 'strong', RE_QUOTED],
    ['emphasis', 'em', RE_QUOTED],
    ['text', 'span', RE_QUOTED],
]


//比對「角色: 文字」, 不符者回null; line須已去頭尾空白
//先去掉冒號後之空白才比對, 不把\s*寫進比對式: 文字含.不接受之換行字元(\r、U+2028等)時整式必然失敗,
//其時每少吃一格空白就重掃一次, 處理時間隨空白數平方成長
function _matchRole(line) {
    let hit = ROLES.find(([role]) => line.startsWith(role + ':'))
    if (!hit) {
        return null
    }
    let [role, tag, re] = hit
    let m = line.slice(role.length + 1).trimStart().match(re)
    return m ? { tag, text: m[1] } : null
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

        //純文字行
        let plainText = trimmed.replace(/\[e\d+\]/g, '').replace(/^['"]|['"]$/g, '').trim()
        if (
            plainText.length > 0 &&
            !/^(link|img|heading|paragraph|listitem|strong|emphasis|text|option|button|banner|navigation|main|contentinfo|complementary|list)\b/.test(plainText)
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
