import isestr from 'wsemi/src/isestr.mjs'
import { adapterReadMessage, readAdapter, readAdapterFlags, readAdapterList } from './adapterContract.mjs'
import errText from './errText.mjs'
import ruleUrl from './ruleUrl.mjs'


//以RegExp比對網址, 且不留下狀態
//帶g或y旗標之RegExp其test會推進lastIndex, 使同一網址連查結果交替;
//此處改以去除g與y之複本比對, 既避免狀態殘留, 亦不竄改呼叫端(或內建清單)持有之RegExp實例
//
//原本: 只比對呼叫端給的原字串
//為何不足: 前後空白、大寫主機等有效書寫對不上, 該站台之adapter靜默失效而改走預設解析
//現在: 原字串或ruleUrl取得之書寫任一命中即算; 函數式match照舊只收原字串
function _testRegExp(re, url) {
    let use = re.global || re.sticky ? new RegExp(re.source, re.flags.replace(/[gy]/g, '')) : re
    return use.test(url) || use.test(ruleUrl(url))
}


/**
 * 由adapter清單中找出第一個命中網址者
 *
 * adapter之形狀與合法性判準以src/adapterContract.mjs為唯一事實來源，本函數只負責挑選。
 *
 * 依序試各adapter，第一個命中者勝出；條目不合法(非物件、缺id、match型別不符、缺parse)一律略過。
 * match執行拋錯時回傳type='error'而非視為未命中——呼叫端註冊了adapter即代表選定該解析階段，
 * 若靜默改用預設解析器，等於讓呼叫端在不知情下經歷未選擇的處理管線階段，故一律顯性回報。
 * 陣列或條目欄位之讀取拋錯(取值器、疊代器)同理回傳type='error'(讀取由adapterContract負責，條目各欄只讀一次成快照)。
 * match為RegExp者比對原字串與正規化之網址（前後空白、大小寫、帳密等書寫之差異見ruleUrl），任一命中即算；為函數者收原字串。
 * match之回傳值一律await，故async match可正常運作，其reject亦被同一錯誤邊界攔下
 *
 * @param {String} url 輸入待比對網址字串
 * @param {Array} adapters 輸入adapter物件陣列，非陣列時視為空陣列
 * @returns {Promise} 回傳Promise，resolve回傳結果物件，命中時為{type:'hit',adapter,ctx}，其中adapter為adapterContract讀取之快照(非使用端原物件，其函數欄以原物件為this呼叫)，ctx為match函數之回傳值(RegExp或回傳true時為null)；未命中時為{type:'miss'}；match執行拋錯時為{type:'error',id,message}；陣列或欄位讀取拋錯時為{type:'error',id:undefined,message}(message為invalid opt.adapters[i].key: must be a readable value之固定詞彙，索引以傳入之陣列為準)，本函數不會reject
 * @example
 *
 * import findAdapter from './src/findAdapter.mjs'
 *
 * let adapters = [
 *     { id: 'a', match: /^https?:\/\/a\.com\//, parse: () => ({ success: true }) },
 *     { id: 'b', match: (u) => { let m = u.match(/\/ar-(\w+)/); return m ? { id: m[1] } : null }, parse: () => ({ success: true }) },
 * ]
 *
 * console.log(findAdapter('https://a.com/x', adapters).adapter.id)
 * // => 'a'
 *
 * console.log(findAdapter('https://b.com/ar-AA1X', adapters).ctx)
 * // => { id: 'AA1X' }
 *
 * console.log(findAdapter('https://c.com/', adapters))
 * // => { type: 'miss' }
 *
 */
async function findAdapter(url, adapters) {

    //check
    if (!isestr(url)) {
        return { type: 'miss' }
    }

    //陣列之讀取(索引取值器、疊代器)拋錯回報為error, 不視為空陣列:
    //視為空陣列會使呼叫端註冊之adapter靜默失效而改走預設解析
    let rl = readAdapterList(adapters)
    if (rl.type === 'unreadable') {
        return { type: 'error', id: undefined, message: adapterReadMessage() }
    }

    for (let i = 0; i < rl.list.length; i++) {

        let entry = rl.list[i]
        let r = readAdapter(entry)
        if (r.type === 'invalid') {
            continue
        }
        if (r.type === 'unreadable') {
            return { type: 'error', id: undefined, message: adapterReadMessage(i, r.key) }
        }

        //後續一律用快照, 不再讀使用端原物件之欄位(檢查之值即使用之值)
        let adapter = r.adapter

        //match之執行一律納入同一錯誤邊界
        //RegExp之test亦可能拋錯(被覆寫、subclass自訂exec), 與函數式match同等處理
        let hit = null
        try {
            if (adapter.match instanceof RegExp) {
                hit = _testRegExp(adapter.match, url)
            }
            else {

                //await可同時涵蓋同步拋錯與async reject, 避免async match產生unhandledRejection,
                //亦避免Promise物件被當成truthy而誤判為命中並成為ctx
                hit = await adapter.match(url)
            }
        }
        catch (err) {
            return { type: 'error', id: adapter.id, message: 'adapter ' + adapter.id + ' match error: ' + errText(err, url) }
        }

        if (hit) {

            //inspect與fallback只在命中後讀(未命中者不讀), 併入快照
            let f = readAdapterFlags(entry, adapter)
            if (f.type === 'unreadable') {
                return { type: 'error', id: undefined, message: adapterReadMessage(i, f.key) }
            }

            return { type: 'hit', adapter: f.adapter, ctx: hit === true ? null : hit }
        }
    }

    return { type: 'miss' }
}


export default findAdapter
