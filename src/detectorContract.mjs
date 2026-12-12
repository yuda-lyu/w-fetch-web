import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import { DETECT_CAPTCHA, DETECT_VERIFY, DETECT_REDIRECT, DETECT_EMPTY } from './constants.mjs'


//使用端判識器之契約：本模組為其唯一事實來源
//
//── 為何開放註冊 ──
//套件的發版次數必然遠少於安裝方遇到新情況的次數。內建判識器的關鍵字全為英文，
//實測簡體中文攔阻頁（如「正在进行安全检测」）無任何判識器認得，只靠empty兜底，
//而empty是最脆弱的判準——該頁文案一長即漏判，挑戰頁樣板遂被當文章回傳。
//日文、韓文、各家新WAF同理。套件補不完，故改為套件提供機制與合理預設、安裝方補自己遇到的
//
//── 判識器之形狀 ──
//  type      必填，須為'captcha'、'verify'、'redirect'、'empty'之一（見constants之DETECT_*）
//  message   必填，字串或(ctx)=>字串
//  test      必填，(ctx)=>布林
//  evidence  選填，'structural'或'semantic'，預設'semantic'
//  id        選填，供錯誤訊息辨識
//
//無strength欄。內建判識器有此欄是為了決定要不要套內容量閘門，而該閘門**不套用於本契約
//註冊者**（理由見下節），故此欄對使用端無意義，給了也不讀
//
//── ctx 之公開形狀（對外契約，不可任意增刪） ──
//  html        原始HTML字串
//  lower       html之小寫版本
//  title       <title>之內容，已去除前後空白
//  titleLower  title之小寫版本
//  visible     估算之可見文字（惰性計算，取用才付出成本）
//
//── evidence 之語意 ──
//  evidence='structural'  判準依賴script來源、class、id或meta標籤。抓取器穿透Shadow DOM
//                         或由accessibility snapshot合成內容時這些結構已被剝除，
//                         故合成內容不比對此類。判準若只看內文字串，不要標structural
//  evidence='semantic'    判準只看標題文字、內文文字或內容量，合成內容亦成立
//
//未標時視為semantic，刻意選在安全側：合成內容也會比對，寧可多擋
//
//── 內容量閘門不套用於使用端判識器（呼叫端須知的精確度責任） ──
//內建判識器之弱判準（單看某個內文字串）受一道內容量閘門保護：可見文字超過門檻即不比對，
//以免談論反爬蟲的正常長文被誤殺。**此閘門不套用於本契約註冊者**，理由有三：
//  一、閘門是為了保護套件自己的猜測。內建判準要套用到全世界每一個頁面，套件不知道呼叫端
//      的語料，只能保守；使用端判識器則是呼叫端**因為內建漏判了他實際遇到的頁面**才註冊，
//      關鍵字與語料都由他掌握，套件無從判斷其誤判率，代為設限只是替他做錯決定
//  二、兩種失敗不對稱。呼叫端寫太鬆→在他自己的關鍵字上出現可歸因的誤擋，查得出來；
//      被閘門靜默跳過→「註冊了但完全沒反應」，查不出來，且看起來就是機制壞掉
//  三、本機制的動機情境依定義就在閘門之上。內建靠empty兜底的長篇中文攔阻頁，正是
//      「可見文字夠多所以empty漏判」的那一類；套閘門等於讓機制在唯一動機情境下必然無效
//
//故責任分野是：**套件保證註冊的判識器一定會被比對，判準的精確度由呼叫端負責**。
//判準請盡量取攔阻頁專屬之字串（如其固定文案、廠商名），不要用該站正常文章也會出現的詞
//
//── 錯誤邊界：與adapter刻意不同 ──
//adapter之match拋錯會顯性回報reason='adapter-error'而不靜默改用預設解析器，
//因為adapter是**內容來源**，壞掉就取不到正確內容，必須讓呼叫端知道。
//判識器則是**補充保護**：一個判識器拋錯不該使整次抓取失敗，故攔下後略過該項、
//其餘判識器照常運作，並於showLog開啟時輸出警告
//
//── 讀取契約：欄位於本模組讀一次成快照，與adapterContract同型 ──
//原本: 檢核(isValidDetector)與正規化(normalizeDetector)各讀一次使用端物件之欄位，取值器拋錯、
//      陣列之索引取值器或疊代器拋錯皆使fetchWeb(或公開匯出之inspectHtml)拋錯或reject；
//      message函數回傳Symbol或無原型物件時，於字串串接處拋TypeError而使fetchWeb reject；
//      test回傳Promise時，Promise恆為truthy，每個頁面都被判為攔阻，其reject更成為未處理之拒絕
//為何不足: 判識器是補充保護，不該因使用端之判識器寫壞而中斷整次抓取；檢查之值與使用之值亦分兩次讀取
//現在: 各欄於readDetector讀一次(順序type、message、test、evidence、id)，讀取拋錯者只略過該項，
//      其餘判識器照常運作(readDetectors逐項隔離，陣列本身讀不到則整批略過)；
//      快照之函數欄(message、test)以使用端原物件為this呼叫；
//      message(函數)回傳之值非字串時，inspectHtml改用固定訊息；test回傳Promise者略過該項並警告
//安裝方須配合: test須為同步函數；message須回傳字串；取值器須能安全讀取


let VALID_TYPES = Object.freeze([DETECT_CAPTCHA, DETECT_VERIFY, DETECT_REDIRECT, DETECT_EMPTY])


//使用端判識器之來源標記
let ORIGIN_CUSTOM = 'custom'


//函數欄之快照包裝：保住this為使用端原物件
function _bindMethod(f, entry) {
    return (...args) => Reflect.apply(f, entry, args)
}


//讀取拋錯時之警告詞彙(本模組為其單一擁有者)：index為undefined表整個陣列讀不到，key為空表整個條目讀不到
function detectorReadMessage(index, key) {
    if (index === undefined) {
        return 'invalid opt.detectors: must be a readable array'
    }
    return 'invalid opt.detectors[' + index + ']' + (key ? '.' + key : '') + ': must be a readable value'
}


/**
 * 讀取並檢核使用端判識器，回傳正規化之快照
 *
 * 檢核準則：物件、type為既有值域之一、message為非空字串或函數、test為函數；各欄只讀一次，
 * 補上預設之evidence與id並標記來源。本函數不拋錯
 *
 * @param {*} entry 輸入待讀取之判識器
 * @returns {Object} 回傳結果物件，合法時為{type:'ok',detector}；不合法為{type:'invalid'}；欄位讀取拋錯為{type:'unreadable',key}，key為拋錯之欄位名(整個條目讀不到時為空字串)
 * @example
 *
 * import { readDetector } from './src/detectorContract.mjs'
 *
 * console.log(readDetector({ type: 'captcha', message: 'x', test: () => true }).type, readDetector({ type: 'x' }).type)
 * // => 'ok' 'invalid'
 *
 */
function readDetector(entry) {

    //key為目前正在讀取之欄位, 拋錯時據以回報
    let key = ''

    try {

        if (!isobj(entry)) {
            return { type: 'invalid' }
        }

        //type須為既有值域內之一, 否則呼叫端會收到自己認不得的type
        key = 'type'
        let type = entry.type
        if (!VALID_TYPES.includes(type)) {
            return { type: 'invalid' }
        }

        //message可為字串或函數
        key = 'message'
        let message = entry.message
        if (!isestr(message) && !isfun(message)) {
            return { type: 'invalid' }
        }

        key = 'test'
        let test = entry.test
        if (!isfun(test)) {
            return { type: 'invalid' }
        }

        key = 'evidence'
        let evidence = entry.evidence

        key = 'id'
        let id = entry.id

        return {
            type: 'ok',
            detector: {
                type,
                message: isfun(message) ? _bindMethod(message, entry) : message,
                test: _bindMethod(test, entry),

                //未標evidence時視為semantic, 落在安全側: 合成內容亦比對, 寧可多擋
                evidence: evidence === 'structural' ? 'structural' : 'semantic',

                //來源標記, 不取自輸入; 判識流程據此得知內容量閘門不適用
                origin: ORIGIN_CUSTOM,
                id: isestr(id) ? id : 'custom',
            },
        }
    }
    catch {
        return { type: 'unreadable', key }
    }
}


/**
 * 讀取判識器陣列，回傳通過檢核之快照清單與被略過之項目
 *
 * 逐項隔離：一項讀取拋錯只略過該項。沿用Array.prototype.filter之語意略過陣列之空洞。
 * 陣列本身讀不到(length拋錯)時，回傳listUnreadable為true。本函數不拋錯
 *
 * @param {Array} list 輸入判識器陣列
 * @returns {Object} 回傳結果物件{detectors,skipped,listUnreadable}，detectors為通過檢核之快照陣列，skipped為被略過之{index,key}陣列(僅讀取拋錯者，不合法者不列)，listUnreadable為陣列本身是否讀不到
 * @example
 *
 * import { readDetectors } from './src/detectorContract.mjs'
 *
 * let r = readDetectors([{ type: 'captcha', message: 'x', test: () => true }, { type: 'x' }])
 * console.log(r.detectors.length, r.skipped, r.listUnreadable)
 * // => 1 [] false
 *
 */
function readDetectors(list) {

    let detectors = []
    let skipped = []

    let n = 0
    try {
        n = list.length
    }
    catch {
        return { detectors, skipped, listUnreadable: true }
    }

    for (let i = 0; i < n; i++) {

        let entry
        try {

            //空洞不是條目(同filter), 不讀
            if (!(i in list)) {
                continue
            }
            entry = list[i]
        }
        catch {
            skipped.push({ index: i, key: '' })
            continue
        }

        let r = readDetector(entry)
        if (r.type === 'ok') {
            detectors.push(r.detector)
        }
        else if (r.type === 'unreadable') {
            skipped.push({ index: i, key: r.key })
        }
    }

    return { detectors, skipped, listUnreadable: false }
}


/**
 * 檢核使用端判識器是否符合契約
 *
 * 不合法者一律略過而非拋錯，與adapter之處置一致；欄位讀取拋錯者亦視為不合法
 *
 * @param {*} detector 輸入待檢核之判識器
 * @returns {Boolean} 回傳是否合法之布林值
 * @example
 *
 * import { isValidDetector } from './src/detectorContract.mjs'
 *
 * console.log(isValidDetector({ type: 'captcha', message: 'x', test: () => true }))
 * // => true
 *
 * console.log(isValidDetector({ type: 'unknown', message: 'x', test: () => true }))
 * // => false
 *
 */
function isValidDetector(detector) {
    return readDetector(detector).type === 'ok'
}


/**
 * 把使用端判識器正規化為內部形狀，補上預設之evidence並標記來源
 *
 * origin標記為'custom'，供判識流程據以略過內容量閘門，理由見本檔檔頭。
 * 未通過檢核(含欄位讀取拋錯)者回傳null，不拋錯
 *
 * @param {Object} detector 輸入已通過檢核之判識器
 * @returns {Object|null} 回傳正規化後之判識器物件，未通過檢核時為null
 * @example
 *
 * import { normalizeDetector } from './src/detectorContract.mjs'
 *
 * console.log(normalizeDetector({ type: 'captcha', message: 'x', test: () => true }).evidence)
 * // => 'semantic'
 *
 */
function normalizeDetector(detector) {
    let r = readDetector(detector)
    return r.type === 'ok' ? r.detector : null
}


export {
    VALID_TYPES,
    ORIGIN_CUSTOM,
    detectorReadMessage,
    readDetector,
    readDetectors,
    isValidDetector,
    normalizeDetector
}
