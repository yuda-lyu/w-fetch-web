import isstr from 'wsemi/src/isstr.mjs'


//server每段內容之字數, 與每段末尾所附原文末尾之字數(lib/snapshot.js之MAX_SNAPSHOT_CHARS、SNAPSHOT_TAIL_CHARS與所留之200字)
let CHUNK_CHARS = 74800
let TAIL_CHARS = 5000


/**
 * 把Camofox server分段回傳之snapshot拼回原文，未分段者即為全文
 *
 * server對逾80,000字之snapshot只回一段，形式為「自offset起之74,800字＋提示列＋末尾5,000字」；
 * 沒有後續者，提示列為一個換行，且該段內容可能止於末尾之前、之中或已含全部末尾。
 * 本函數取各段之內容，去掉提示列與重複之末尾，並補上末段未涵蓋之部分。
 *
 * 只認得@askjo/camofox-browser現用版本之形式(lib/snapshot.js之windowSnapshot)，不符者不猜測而回傳null：
 * 各段須與「由總字數與先前各段推得之該段」逐字相符，其末尾須與第一段者相同(兩次擷取之網址與字數可皆相同而內容不同，不得混接)；
 * 不分段者之字數須等於totalChars，且不得自稱已截短。totalChars未給者無從核對，以全文論。
 * 內容本身含與提示列相同之字樣者不受影響：提示列之位置由字數決定，不以搜尋取得
 *
 * @param {Array} segs 輸入各段之server回應陣列，自第一段起依序排列，每項須含snapshot字串，另含truncated布林值、totalChars整數，分段者再含hasMore布林值、nextOffset整數
 * @returns {String} 回傳原文字串，非陣列、空陣列、任一段沒有snapshot字串、形式不符、或拼回之長度不等於totalChars者回傳null
 * @example
 *
 * import { windowSnapshot } from '@askjo/camofox-browser/lib/snapshot.js'
 * import joinSnapshot from './src/joinSnapshot.mjs'
 *
 * let text = '- paragraph: abc\n'.repeat(6000)
 * let a = windowSnapshot(text, 0)
 * let b = windowSnapshot(text, a.nextOffset)
 * console.log(text.length, a.nextOffset, b.hasMore)
 * // => 102000 74800 false
 *
 * console.log(joinSnapshot([{ ...a, snapshot: a.text }, { ...b, snapshot: b.text }]) === text)
 * // => true
 *
 * console.log(joinSnapshot([{ ...a, snapshot: a.text }]))
 * // => null
 *
 */
function joinSnapshot(segs) {
    if (!Array.isArray(segs) || segs.length === 0 || !segs.every((seg) => isstr(seg?.snapshot))) {
        return null
    }

    let { snapshot: first, totalChars: total, truncated, hasMore } = segs[0]
    if (!hasMore) {
        return !truncated && (total ?? first.length) === first.length ? first : null
    }

    let text = ''
    let tail = first.slice(-TAIL_CHARS)

    for (let seg of segs) {

        //由總字數推得本段之內容字數、是否還有後續段與下一段之起點
        let size = Math.min(CHUNK_CHARS, total - text.length)
        let next = text.length + CHUNK_CHARS
        let isMore = next < total - TAIL_CHARS
        if (Boolean(seg.hasMore) !== isMore || (isMore && seg.nextOffset !== next)) {
            return null
        }

        let mark = isMore ? `\n[... truncated at char ${next} of ${total}. Call snapshot with offset=${next} to see more. Pagination links below. ...]\n` : '\n'
        let chunk = seg.snapshot.slice(0, size)
        if (seg.snapshot !== chunk + mark + tail) {
            return null
        }
        text += chunk
    }

    //末段內容止於末尾之前或之中者, 不足之字數由末尾補上
    text += tail.slice(tail.length - (total - text.length))

    return text.length === total && text.endsWith(tail) ? text : null
}


export default joinSnapshot
