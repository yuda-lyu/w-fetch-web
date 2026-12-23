import isestr from 'wsemi/src/isestr.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import { getOptChecked } from './getOpt.mjs'


//自訂標頭(opt.headers)之值域與取值：本模組為其唯一擁有者
//
//整個選項只要有一處不合即視為未給，不挑出合格者送出：少送一個標頭時站方回的常是「未授權」或另一份內容，
//呼叫端看不出是自己的選項寫錯；視為未給並於opt.debug為true時警告，錯誤才看得見


//名稱: 只收英數、連字號、底線, 且以英數起頭
let RE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

//值: 只含可列印ASCII與Tab(不含換行, 一個值不會變成多個標頭)
let RE_VALUE = /^[\t\x20-\x7e]*$/

//由curl依請求內容自行決定者, 覆寫會使請求與實際內容或連線不符
let RESERVED = [
    'host', 'content-length', 'transfer-encoding', 'connection',
    'te', 'trailer', 'upgrade', 'expect', 'accept-encoding',
]


//把選項值讀成[[名稱,值],…]; 任一處不合回null。各值只讀一次, 檢查之值即使用之值
function _parse(v) {

    if (!isPlainObj(v)) {
        return null
    }

    let seen = new Set()
    let out = []
    for (let [name, value] of Object.entries(v)) {
        let key = name.toLowerCase()
        if (!RE_NAME.test(name) || RESERVED.includes(key) || seen.has(key)) {
            return null
        }
        if (!isestr(value) || !RE_VALUE.test(value) || value.trim() === '') {
            return null
        }
        seen.add(key)
        out.push([name, value.trim()])
    }
    return out
}


/**
 * 取得使用者自訂之HTTP標頭
 *
 * 未給、undefined、null與空物件皆為不加標頭；非一般物件，或任一名稱、值不合者整個選項視為未給，
 * opt.debug為true時以固定詞彙警告（不含名稱與值）
 *
 * @param {Object} opt 輸入設定物件
 * @returns {Array} 回傳[[名稱,值],…]陣列，值已去頭尾空白，不加標頭時為空陣列
 * @example
 *
 * import getCustomHeaders from './src/customHeaders.mjs'
 *
 * console.log(getCustomHeaders({ headers: { 'X-Api-Key': 'abc' } }))
 * // => [ [ 'X-Api-Key', 'abc' ] ]
 *
 * console.log(getCustomHeaders({ headers: { Host: 'example.com' } }))
 * // => []
 *
 */
function getCustomHeaders(opt) {

    let out = []
    let check = (v) => {
        let r = _parse(v)
        out = r || []
        return r !== null
    }
    getOptChecked(opt, 'headers', null, check, 'a plain object of valid header names and values', 'no extra headers')
    return out
}


export default getCustomHeaders
