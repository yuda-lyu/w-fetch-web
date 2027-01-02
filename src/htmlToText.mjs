import htmlDecode from 'wsemi/src/htmlDecode.mjs'
import strOneline from 'wsemi/src/strOneline.mjs'
import { readTag } from './scanTags.mjs'


//剝除標籤; 屬性值引號內之'>'不作為標籤結尾
//
//原本: 以'<'至其後第一個'>'為一個標籤
//為何不足: 屬性值含'>'者(如title="1>0")於該處即視為結束, 其餘屬性成為文字
//現在: '<'之後為標籤名者, 標籤結尾由scanTags判定; 其餘(如<!doctype>、<?xml>)仍至其後第一個'>'
//
//標籤未結束者(引號不成對, 或沒有'>')自該處起照原方式剝除, 不因少一個引號而丟失其後文字;
//此後不再逐一判定, 故每個字元至多掃過兩次
function _dropTags(html) {
    let out = ''
    let at = 0
    let i = html.indexOf('<')
    while (i >= 0) {
        let tag = readTag(html, i)
        let end = tag === null ? html.indexOf('>', i + 1) : tag.end
        if (end < 0) {
            break
        }

        //'<>'不是標籤
        if (end === i + 1) {
            i = html.indexOf('<', end)
            continue
        }

        out += html.slice(at, i)
        at = end + 1
        i = html.indexOf('<', at)
    }

    //最後一個'>'之後不可能再有完整標籤, 其前之每個'<'必找得到'>'
    let rest = html.slice(at)
    let k = rest.lastIndexOf('>') + 1
    return out + rest.slice(0, k).replace(/<[^>]+>/g, '') + rest.slice(k)
}


/**
 * 由HTML片段取出純文字：剝除標籤、還原實體、收斂連續空白為一格並去頭尾
 *
 * 本套件「標籤剝成文字」之唯一實作（estimateVisibleText與parseGelonghui共用）。
 * 屬性值引號內之'>'不作為標籤結尾；最後一個'>'之後不可能再有完整標籤，文字原樣保留；
 * 處理時間與輸入長度成正比
 *
 * @param {String} html 輸入HTML字串
 * @returns {String} 回傳純文字字串
 * @example
 *
 * import htmlToText from './src/htmlToText.mjs'
 *
 * console.log(htmlToText('<p>A&amp;B</p> <p>it&#39;s</p>'))
 * // => 'A&B it\'s'
 *
 * console.log(htmlToText('<a title="1 > 0">A</a>'))
 * // => 'A'
 *
 */
function htmlToText(html) {
    return strOneline(htmlDecode(_dropTags(html)))
}


export default htmlToText
