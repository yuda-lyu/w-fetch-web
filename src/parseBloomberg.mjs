import isobj from 'wsemi/src/isobj.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import j2o from 'wsemi/src/j2o.mjs'
import strOneline from 'wsemi/src/strOneline.mjs'
import { meetsMinContent } from './adapterContract.mjs'
import extractHtmlTitle from './extractHtmlTitle.mjs'


//標題尾端之站名
let SITE_NAMES = ['Bloomberg']


/**
 * 解析Bloomberg之文章內文
 *
 * 由<script id="__NEXT_DATA__">取出props.pageProps.story.body.content區塊陣列，
 * 跳過廣告與媒體等非內文型別後，遞迴取出各區塊之文字並以兩換行相接；
 * 作為內建站台adapter之parse掛點使用
 *
 * @param {String} html 輸入網頁HTML字串
 * @param {String} url 輸入網址字串，本解析器未使用
 * @returns {Object} 回傳解析結果物件，成功時為{success:true,title,content,contentLength}，失敗時為{success:false,reason,message}
 * @example
 *
 * import { defaultAdapters } from './src/fetchWeb.mjs'
 *
 * let r = defaultAdapters[1].parse(html, 'https://www.bloomberg.com/news/articles/2026-01-01/abc')
 * console.log(r.success, r.contentLength)
 * // => true 58
 *
 */
//Bloomberg, 由__NEXT_DATA__提取story.body.content
function parseBloomberg(html, url) {

    //先找開標籤再找其後之結束標籤, 兩步各掃一次, 處理時間與輸入長度成正比
    let m = html.match(/<script(?=[^<>]+id=["']__NEXT_DATA__["'])[^<>]*>/)
    let from = m ? m.index + m[0].length : 0
    let to = m ? html.indexOf('</script>', from) : -1
    if (to < 0) {
        return { success: false, reason: 'adapter-parse-miss', message: 'bloomberg: no __NEXT_DATA__' }
    }

    let rj = j2o(html.slice(from, to), { returnWithStateAndMsg: true })
    if (rj.state === 'error') {
        return { success: false, reason: 'adapter-parse-miss', message: 'bloomberg: __NEXT_DATA__ JSON parse failed' }
    }
    let data = rj.msg

    let story = data?.props?.pageProps?.story
    let blocks = story?.body?.content
    if (!Array.isArray(blocks) || blocks.length === 0) {
        return { success: false, reason: 'adapter-parse-miss', message: 'bloomberg: no story.body.content' }
    }

    let SKIP = new Set(['ad', 'inline-newsletter', 'inline-recirc', 'media', 'image', 'video', 'blockquote-instagram'])
    let nodeText = (n) => {
        if (!isobj(n)) {
            return ''
        }
        let t = isstr(n.value) ? n.value : ''
        if (Array.isArray(n.content)) {
            t += n.content.map(nodeText).join('')
        }
        return t
    }

    let paragraphs = []
    for (let block of blocks) {
        if (SKIP.has(block?.type)) {
            continue
        }
        let t = strOneline(nodeText(block))
        if (t.length > 0) {
            paragraphs.push(t)
        }
    }

    let content = paragraphs.join('\n\n')
    let title = (isstr(story.headline) ? story.headline : extractHtmlTitle(html, SITE_NAMES)).trim()

    if (!meetsMinContent(content)) {
        return { success: false, reason: 'empty-content', message: 'bloomberg: content too short (' + content.length + ' chars)' }
    }
    return { success: true, title, content, contentLength: content.length }
}


export default parseBloomberg
