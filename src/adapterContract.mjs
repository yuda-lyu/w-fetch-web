import isestr from 'wsemi/src/isestr.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import { MIN_CONTENT } from './constants.mjs'


//站台adapter之契約：本模組為其唯一事實來源
//
//adapter供使用端覆寫特定站台之內容解析方式，形狀為{id,match,parse}。
//在本模組成立之前，這份契約同時存在於三個地方各說一次(findAdapter之JSDoc、fetchWeb之
//opt.adapters JSDoc、parseArticle之實作)，任一處修改都不會讓另外兩處失效，
//故文件、範例、測試三者只能各自從實作反推。凡契約有變，只改本模組。
//
//── 輸入契約(由readAdapter把關，isValidAdapter為其布林投影；不合法者略過而非拋錯) ──
//  id       非空字串，供稽核與錯誤訊息使用
//  match    RegExp(以test判定)或函數(回傳truthy即命中，其回傳值作為ctx傳給parse與fetch)
//  parse    函數，簽章為(html, url, ctx)；與fetch至少須有其一
//  fetch    函數，簽章為(url, opt, ctx)；與parse至少須有其一
//  inspect  選填布林，false表**此adapter命中時**不做原始內容判識
//  fallback 選填布林，預設true；false表**此adapter階**以任何方式失敗皆不落回階梯（見下）。
//           只對具fetch掛點之adapter有意義：沒有fetch掛點就沒有adapter階，此欄無作用
//
//── fetch掛點：三個掛點分屬管線的三個階段 ──
//  fetch    取得內容    ——「這次要不要爬」
//  inspect  內容判識    ——「這份內容能不能用」
//  parse    解析為文章  ——「怎麼從這份內容取出正文」
//三者各自獨立，可只給其中之一。呼叫端手上有官方API、內部快取、已登入session或RSS時，
//以fetch取代爬取，仍可沿用本套件的判識、重試、歸因與結果形狀
//
//── fetch之輸出契約(與四個內建抓取器同形，由fetchContract把關) ──
//  {status:'success', html}                成功；html須為非空字串
//  {status:'error', reason, message}       顯性失敗；依fallback決定續走階梯或收攤
//  {status:'skip'}                         此網址不適用；**恆**續走階梯，不受fallback拘束
//回傳形狀不合契約或拋錯 → reason='adapter-fetch-error'，不落回（與match拋錯同構：
//呼叫端程式碼的確定性錯誤，換一個抓取器不會讓它變好）
//
//'skip'獨立於fallback之理由：match只看得到網址，而「我的來源有沒有這一篇」常常要查了才知道。
//既然這是match表達不了的資訊，它就不是「失敗」而是「我不該被算進來」
//
//── fallback之涵蓋範圍：整個adapter階，不只fetch ──
//adapter階受fallback管的失敗出口有三個：fetch回傳失敗、fetch成功但被判識擋下、fetch成功但解析未取得足量正文。
//fallback:false時三者**皆**收攤，並以該出口之reason回報（判識型別、empty-content、parse-error或自報值），
//頂層結果另帶adapterId。第四個出口（套件自行推導之網址於抓取後解析至內網）不分階一律收攤，不受此欄拘束。
//理由：宣告fallback:false說的是「對這個站台，爬蟲拿不到」，這句話不因失敗發生在哪一段而改變；
//而落回的代價是白跑其餘各階（auto下為三層瀏覽器）、且最終歸因被末階蓋掉。
//此前它只在fetch失敗出口生效，另兩個出口無條件續走——由安裝方之提案以替身重現、本套件以真實msn影片頁
//（逐字稿31字）重現後修正。
//
//去留決定之唯一實作在runPlan之_mayEscalate，依**出口**判斷而非reason字串：reason在fetch與parse出口是
//呼叫端的自由值（本檔輸出契約明寫自報值原樣保留），拿它反推出口會讓自報值改寫去留。
//只有兩個保留名在fetch出口有固定語意，呼叫端自報它們亦得其登記語意：
//  'adapter-fetch-error'  契約錯誤，恆收攤    'adapter-fetch-skip'  不適用，恆續走
//只有parse掛點之adapter不產生adapter階，其parse失敗恆續走階梯（換抓取器可能得到不同html），此欄對它無作用
//
//── fetch與opt.method之關係 ──
//opt.method非'auto'時fetch**照跑**，其後的落回對象就是method所指定的那一階。
//兩者回答的是不同問題：opt.method是「要爬的時候用哪一種爬法」，fetch是「這次要不要爬」，
//沒有衝突就不需要位階。反之若讓method='curl'跳過fetch，呼叫端會得到
//「我註冊了但完全沒反應」這種查不出來的失敗——本套件已於判識器與inspect宣告上各踩過一次
//
//── 為何inspect要能掛在adapter上(而非只有opt.inspect) ──
//通用判識會把「內嵌結構化資料但可見文字極少」的頁面判為空內容而升級，於是註冊了adapter、
//自知如何解析該站台的呼叫端，其adapter根本輪不到被呼叫(實測見test之/nextdata案例)。
//
//在此欄成立之前，唯一解法是設opt.inspect=false，但那是**整次呼叫**的開關：
//呼叫端若以同一個包裝函數處理各種網址，就得自行先判斷「這個網址是不是我有adapter的站台」
//才能決定要不要關——而那個判斷正是adapter.match已經在做的事。同一個決定被迫寫兩處，
//且兩處會分歧(呼叫端改了match卻忘了改開關，判識就悄悄擋回來)。
//
//故此欄與match放在一起：**站台知識與其判識豁免同屬一個擁有者**。
//此欄對內建adapter與使用端adapter一視同仁，無特例。
//
//語意刻意只做**關**不做開：實際生效之判識為 step.inspect && adapter.inspect !== false，
//亦即opt.inspect=false時adapter無法把它開回來。opt是呼叫端對本次呼叫的明確指示，
//位階高於站台知識；反向若允許adapter強制開啟，呼叫端就失去一個能一律關閉的總開關
//
//── 輸出契約(由normalizeParsed把關) ──
//  success      **須為嚴格布林**，不以truthiness判定，否則'false'等字串會被當成功
//  成功時 title 非字串一律取空字串
//  成功時 content 須達MIN_CONTENT字元，與Readability路徑同一標準(見meetsMinContent)
//  contentLength 一律由content計算，不採信adapter自述值
//  失敗時 reason/message 保留adapter自述值，供呼叫端辨識「adapter程式錯誤」與「頁面真的沒內容」
//  回傳之其餘欄位(含html、method、snapshot)一律不採用——它們會使finalize改走原始HTML分支，
//  讓呼叫端取不到正文，故成功結果只投影為白名單四欄
//
//── 錯誤邊界 ──
//  parse拋錯或async reject → reason='parse-error'，不使fetchWeb reject
//  match拋錯 → reason='adapter-error'，**顯性回報而不靜默改用預設解析器**
//    (由findAdapter負責；靜默回退會讓呼叫端出現非預期的處理管線階段)
//  adapter物件(或opt.adapters陣列)之欄位讀取拋錯 → reason='adapter-error'，同上不靜默改用預設解析器
//    (讀取由本模組之readAdapter、readAdapterFlags、readAdapterList負責，見下方「讀取契約」)
//  parse回傳值之欄位讀取拋錯 → reason='parse-error'(由normalizeParsed負責)
//
//── 讀取契約：使用端物件之欄位於本模組讀一次成快照，下游只讀快照 ──
//原本: 檢核(isValidAdapter)、挑選(findAdapter)、取用(runPlan、parseArticle)各讀一次使用端物件之同一欄位，
//      id、match、parse、fetch、inspect、fallback之取值器拋錯、opt.adapters之陣列疊代拋錯，皆使fetchWeb reject，
//      違反「不會reject」之契約；useDefaultAdapters:false時陣列讀取拋錯更被視為空陣列，靜默改走預設解析
//為何不足: 「檢查之值」與「使用之值」是兩次讀取，取值器可使兩者不同(檢核時為字串、取用時拋錯或變Symbol)；
//      各使用處逐一補try須補八處以上且漏一處即reject
//現在: 欄位於本模組讀一次(讀取順序id、match、parse、fetch；命中後再讀inspect、fallback)，回傳快照
//      {id,match,parse,fetch,inspect,fallback}，下游一律只讀快照；快照中之函數欄為包裝函數，
//      以使用端原物件為this呼叫(類別實例、以this取其他欄位之物件字面量照常可用)，RegExp保留原實例；
//      讀取拋錯回報為adapter-error，訊息為固定詞彙(invalid opt.adapters[i].key: must be a readable value)，不附取值器之錯誤文字
//安裝方須配合: 於掛點執行中改寫自身欄位者(如match內改寫parse)，改寫不再影響本次呼叫；取值器須能安全讀取


//讀取拋錯時之訊息：index為undefined表整個陣列讀不到，key為空表整個條目讀不到
//本套件把使用端adapters排於內建之前，故index即opt.adapters之索引
function adapterReadMessage(index, key) {
    if (index === undefined) {
        return 'invalid opt.adapters: must be a readable array'
    }
    return 'invalid opt.adapters[' + index + ']' + (key ? '.' + key : '') + ': must be a readable value'
}


//函數欄之快照包裝：保住this為使用端原物件
function _bindMethod(f, entry) {
    if (!isfun(f)) {
        return undefined
    }
    return (...args) => Reflect.apply(f, entry, args)
}


/**
 * 讀取並檢核adapter條目，回傳快照
 *
 * 檢核準則同輸入契約(物件、非空字串id、RegExp或函數之match、parse與fetch至少有其一)，各欄只讀一次。
 * 本函數不拋錯：條目不合法回{type:'invalid'}，欄位讀取拋錯回{type:'unreadable',key}
 *
 * @param {*} entry 輸入待讀取之adapter條目
 * @returns {Object} 回傳結果物件，合法時為{type:'ok',adapter}，其中adapter為快照{id,match,parse,fetch}；不合法為{type:'invalid'}；欄位讀取拋錯為{type:'unreadable',key}，key為拋錯之欄位名(整個條目讀不到時為空字串)
 * @example
 *
 * import { readAdapter } from './src/adapterContract.mjs'
 *
 * console.log(readAdapter({ id: 'a', match: /x/, parse: () => ({}) }).type, readAdapter({ id: 'a' }).type)
 * // => 'ok' 'invalid'
 *
 */
function readAdapter(entry) {

    //key為目前正在讀取之欄位, 拋錯時據以回報
    let key = ''

    try {

        if (!isobj(entry)) {
            return { type: 'invalid' }
        }

        //id為稽核與錯誤訊息來源, 不可省
        key = 'id'
        let id = entry.id
        if (!isestr(id)) {
            return { type: 'invalid' }
        }

        //match須為RegExp或函數
        key = 'match'
        let match = entry.match
        let isRe = match instanceof RegExp
        if (!isRe && !isfun(match)) {
            return { type: 'invalid' }
        }

        //parse與fetch至少須有其一: 兩者分屬管線的不同階段, 可只註冊其中之一
        key = 'parse'
        let parse = entry.parse
        key = 'fetch'
        let fetch = entry.fetch
        if (!isfun(parse) && !isfun(fetch)) {
            return { type: 'invalid' }
        }

        return {
            type: 'ok',
            adapter: {
                id,
                match: isRe ? match : _bindMethod(match, entry),
                parse: _bindMethod(parse, entry),
                fetch: _bindMethod(fetch, entry),
            },
        }
    }
    catch {
        return { type: 'unreadable', key }
    }
}


/**
 * 讀取命中之adapter之inspect與fallback旗標，併入快照
 *
 * 只對命中者呼叫，未命中者不讀(與讀取契約一致)。本函數不拋錯
 *
 * @param {Object} entry 輸入使用端原adapter條目
 * @param {Object} adapter 輸入readAdapter回傳之快照
 * @returns {Object} 回傳結果物件，成功為{type:'ok',adapter}，其中adapter為併入inspect與fallback之新快照；欄位讀取拋錯為{type:'unreadable',key}
 * @example
 *
 * import { readAdapter, readAdapterFlags } from './src/adapterContract.mjs'
 *
 * let entry = { id: 'a', match: /x/, parse: () => ({}), inspect: false }
 * console.log(readAdapterFlags(entry, readAdapter(entry).adapter).adapter.inspect)
 * // => false
 *
 */
function readAdapterFlags(entry, adapter) {

    let key = ''

    try {
        key = 'inspect'
        let inspect = entry.inspect
        key = 'fallback'
        let fallback = entry.fallback
        return { type: 'ok', adapter: { ...adapter, inspect, fallback } }
    }
    catch {
        return { type: 'unreadable', key }
    }
}


/**
 * 讀取adapter陣列為一份一般陣列之複本
 *
 * 陣列之索引取值器、疊代器拋錯時回{type:'unreadable'}；非陣列視為空陣列。本函數不拋錯
 *
 * @param {*} list 輸入adapter陣列
 * @returns {Object} 回傳結果物件，成功為{type:'ok',list}，其中list為新建之一般陣列；讀取拋錯為{type:'unreadable'}
 * @example
 *
 * import { readAdapterList } from './src/adapterContract.mjs'
 *
 * console.log(readAdapterList([1, 2]).list, readAdapterList('x').list)
 * // => [ 1, 2 ] []
 *
 */
function readAdapterList(list) {
    try {
        if (!Array.isArray(list)) {
            return { type: 'ok', list: [] }
        }
        return { type: 'ok', list: [...list] }
    }
    catch {
        return { type: 'unreadable' }
    }
}


/**
 * 檢核adapter條目是否符合輸入契約
 *
 * 簽章與回傳型別不變且不拋錯：欄位讀取拋錯者視為不合法
 *
 * @param {*} adapter 輸入待檢核之adapter
 * @returns {Boolean} 回傳是否合法之布林值
 * @example
 *
 * import { isValidAdapter } from './src/adapterContract.mjs'
 *
 * console.log(isValidAdapter({ id: 'a', match: /x/, parse: () => ({}) }), isValidAdapter({ id: 'a', match: 'x', parse: () => ({}) }))
 * // => true false
 *
 */
function isValidAdapter(adapter) {
    return readAdapter(adapter).type === 'ok'
}


/**
 * 判定命中之adapter於其adapter階失敗時（fetch失敗、被判識擋下或解析未取得足量正文）是否落回階梯
 *
 * 只認嚴格false為「不落回」，其餘值(含未給)一律落回，使忘記宣告的後果偏保守——
 * 忘了宣告的結果是「還是抓得到內容，只是走了爬蟲」，不是「什麼都沒有」。
 * 此欄之涵蓋範圍與例外見檔頭「fallback之涵蓋範圍」
 *
 * @param {Object|null} adapter 輸入命中之adapter物件
 * @returns {Boolean} 回傳是否落回之布林值
 * @example
 *
 * import { wantsFallback } from './src/adapterContract.mjs'
 *
 * console.log(wantsFallback(null), wantsFallback({ fallback: false }), wantsFallback({ fallback: 0 }))
 * // => true false true
 *
 */
function wantsFallback(adapter) {
    return adapter?.fallback !== false
}


/**
 * 判定命中之adapter是否要求做原始內容判識
 *
 * 只認嚴格false為「不做」，其餘值（含未給、未命中adapter）一律維持既有行為之做，
 * 使忘記標記的後果偏保守（多判識）而非偏危險（漏判識）
 *
 * @param {Object|null} adapter 輸入命中之adapter物件，未命中時為null或undefined
 * @returns {Boolean} 回傳是否做判識之布林值
 * @example
 *
 * import { wantsInspect } from './src/adapterContract.mjs'
 *
 * console.log(wantsInspect(null), wantsInspect({ inspect: false }), wantsInspect({ inspect: 0 }))
 * // => true false true
 *
 */
function wantsInspect(adapter) {
    return adapter?.inspect !== false
}


/**
 * 判定正文長度是否達最低門檻
 *
 * adapter路徑與Readability路徑刻意採同一標準，故兩處皆呼叫本函數而非各自比較，
 * 避免同一規則手寫兩處而日後分歧
 *
 * @param {String} content 輸入正文字串
 * @returns {Boolean} 回傳是否達門檻之布林值
 * @example
 *
 * import { meetsMinContent } from './src/adapterContract.mjs'
 *
 * console.log(meetsMinContent('x'.repeat(50)), meetsMinContent('x'.repeat(49)))
 * // => true false
 *
 */
function meetsMinContent(content) {
    return String(content).length >= MIN_CONTENT
}


/**
 * 把adapter之parse回傳值檢核並投影為固定形狀
 *
 * 回傳值之欄位各只讀一次且整段納入錯誤邊界：欄位為取值器而讀取拋錯時回parse-error(訊息為固定詞彙，不附取值器之錯誤文字)，
 * 本函數不拋錯
 *
 * @param {*} parsed 輸入adapter.parse之回傳值
 * @param {String} pre 輸入錯誤訊息前綴字串
 * @returns {Object} 回傳內部結構結果物件，成功時為{success:true,title,content,contentLength}，失敗時為{success:false,reason,message}
 * @example
 *
 * import { normalizeParsed } from './src/adapterContract.mjs'
 *
 * console.log(normalizeParsed({ success: 'true', content: 'x' }, 'adapter a '))
 * // => { success: false, reason: 'parse-error', message: 'adapter a returned non-boolean success' }
 *
 */
function normalizeParsed(parsed, pre) {

    //回傳值之欄位為使用端物件之欄位(可為取值器), 各欄只讀一次且整段納入錯誤邊界:
    //讀取拋錯不使呼叫端reject, 回報為parse-error(固定詞彙, 不附取值器之錯誤文字)
    try {

        if (!isobj(parsed)) {
            return { success: false, reason: 'parse-error', message: pre + 'returned invalid result' }
        }

        //success須為嚴格布林, 不以truthiness判定, 否則'false'等字串會被當成功
        let success = parsed.success
        if (!isbol(success)) {
            return { success: false, reason: 'parse-error', message: pre + 'returned non-boolean success' }
        }

        //失敗時保留adapter自述之reason與message供呼叫端辨識, 不可壓成通用空內容
        if (!success) {
            let reason = parsed.reason
            let message = parsed.message
            return {
                success: false,
                reason: isestr(reason) ? reason : 'adapter-parse-failed',
                message: isestr(message) ? message : pre + 'parse failed',
            }
        }

        //內容須通過與Readability路徑相同之最低字數門檻, 否則adapter可回傳空內容卻標記為成功,
        //使呼叫端取得status:'success'但無正文
        let rawContent = parsed.content
        let content = isestr(rawContent) ? rawContent : ''
        if (!meetsMinContent(content)) {
            return { success: false, reason: 'empty-content', message: pre + 'content too short (' + content.length + ' chars)' }
        }

        //投影為白名單, 且contentLength一律由content計算
        let title = parsed.title
        return {
            success: true,
            title: isestr(title) ? title : '',
            content,
            contentLength: content.length,
        }
    }
    catch {
        return { success: false, reason: 'parse-error', message: pre + 'returned unreadable result' }
    }
}


export {
    adapterReadMessage,
    readAdapter,
    readAdapterFlags,
    readAdapterList,
    isValidAdapter,
    wantsInspect,
    wantsFallback,
    meetsMinContent,
    normalizeParsed
}
