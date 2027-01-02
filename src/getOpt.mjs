import isbol from 'wsemi/src/isbol.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'


//共用之取值與檢核: 型別不符一律採預設值, 不拋錯
//本套件之公開函數皆以「不reject、非法輸入退回預設」為契約, 故各選項一律經此處理
//
//── 讀取口徑: 經wsemi之getOptReader(主控跨套件規格〈輸入參數之檢測機制〉§4、§7) ──
//原本: 自寫`opt?.[key]`取值——讀得到繼承鍵與類別實例之屬性; 取值器拋錯即使公開函數reject;
//      數字類以ispint判定, 收'0x10'等寫法; 埠號只受計時上限約束(70000照收, server起不來)
//為何不足: 取值器拋錯使「不reject」契約失效; 非十進位寫法與超出範圍之埠號並非呼叫端之本意
//現在: opt須為一般物件(原型為Object.prototype或null), 只讀其自有屬性; 讀取拋錯、非一般物件、非預期之值
//      一律視為未給而採預設; opt.debug為true時另以固定詞彙警告(可給opt.funLog接收, 不含傳入之值)
//安裝方須配合: 以類別實例或原型鏈帶選項者改傳一般物件; 埠號限1至65535
//
//── 各型別之寬容度並不一致, 此為刻意 ──
//  數字類(getOptPInt／getOptP0Int／getOptPort)  **接受十進位數字字串並轉為數字**: 逾時、埠號、重試次數
//                                   常來自環境變數、CLI參數或JSON設定, 到手即為字串,
//                                   要求呼叫端自行轉型只會讓每個呼叫端各寫一次parseInt
//  布林類(getOptBool)               **只接受真布林**: 字串'false'為truthy, 一旦接受字串,
//                                   呼叫端寫'false'卻得到true, 是與其書寫相反的行為
//  字串類與陣列類                    只接受該型別本身
//
//此差異由 unit-getOpt 之「各型別寬容度」一節鎖住。
//
//── 數字類之範圍 ──
//逾時、等待間隔類會進計時器, 而setTimeout與child_process之timeout只吃32位元有號整數, 超過即溢位而被Node設為
//1毫秒(實測 timeout:3e9 使curl於22毫秒內被SIGTERM殺掉, 呼叫端寫的是「不要逾時」, 得到的卻是「立即逾時」),
//故取use:'timer'; 重試次數沿用同一上限(正當值遠小於此, 不會擋掉任何合理用法); 埠號取use:'port'(1至65535)
let TAG = 'w-fetch-web'
let MAX_TIMER_MS = 2147483647


let _rd = (opt) => getOptReader(TAG, opt)


/**
 * 由設定物件取布林選項，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {Boolean} def 輸入預設值布林值
 * @returns {Boolean} 回傳選項布林值
 * @example
 *
 * import { getOptBool } from './src/getOpt.mjs'
 *
 * console.log(getOptBool({ parse: false }, 'parse', true), getOptBool({ parse: 'x' }, 'parse', true))
 * // => false true
 *
 */
function getOptBool(opt, key, def) {
    return _rd(opt)(key, def, isbol, 'a boolean', String(def))
}


/**
 * 由設定物件取正整數選項(上限為計時器上限2147483647)，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {Integer} def 輸入預設值整數
 * @returns {Integer} 回傳選項整數
 * @example
 *
 * import { getOptPInt } from './src/getOpt.mjs'
 *
 * console.log(getOptPInt({ timeoutMs: 3000 }, 'timeoutMs', 15000), getOptPInt({ timeoutMs: 0 }, 'timeoutMs', 15000))
 * // => 3000 15000
 *
 */
function getOptPInt(opt, key, def) {
    return _rd(opt).int(key, def, { use: 'timer', min: 1 }, 'an integer from 1 to 2147483647')
}


/**
 * 由設定物件取非負整數選項(上限為計時器上限2147483647)，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {Integer} def 輸入預設值整數
 * @returns {Integer} 回傳選項整數
 * @example
 *
 * import { getOptP0Int } from './src/getOpt.mjs'
 *
 * console.log(getOptP0Int({ maxRetries: 0 }, 'maxRetries', 5), getOptP0Int({ maxRetries: -1 }, 'maxRetries', 5))
 * // => 0 5
 *
 */
function getOptP0Int(opt, key, def) {
    return _rd(opt).int(key, def, { use: 'timer' }, 'an integer from 0 to 2147483647')
}


/**
 * 由設定物件取埠號選項(1至65535之整數)，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {Integer} def 輸入預設值整數
 * @returns {Integer} 回傳選項整數
 * @example
 *
 * import { getOptPort } from './src/getOpt.mjs'
 *
 * console.log(getOptPort({ port: '9377' }, 'port', 19377), getOptPort({ port: 70000 }, 'port', 19377))
 * // => 9377 19377
 *
 */
function getOptPort(opt, key, def) {
    return _rd(opt).int(key, def, { use: 'port' }, 'an integer from 1 to 65535')
}


/**
 * 由設定物件取非空字串選項，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {String} def 輸入預設值字串
 * @returns {String} 回傳選項字串
 * @example
 *
 * import { getOptStr } from './src/getOpt.mjs'
 *
 * console.log(getOptStr({ method: 'curl' }, 'method', 'auto'), getOptStr({ method: '' }, 'method', 'auto'))
 * // => 'curl' 'auto'
 *
 */
function getOptStr(opt, key, def) {
    return _rd(opt)(key, def, isestr, 'a non-empty string', 'the default')
}


/**
 * 由設定物件取陣列選項，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {Array} def 輸入預設值陣列
 * @returns {Array} 回傳選項陣列
 * @example
 *
 * import { getOptArr } from './src/getOpt.mjs'
 *
 * console.log(getOptArr({ adapters: [1] }, 'adapters', []), getOptArr({ adapters: 'x' }, 'adapters', []))
 * // => [1] []
 *
 */
function getOptArr(opt, key, def) {
    return _rd(opt)(key, def, Array.isArray, 'an array', 'the default')
}


/**
 * 由設定物件取物件選項，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {Object} def 輸入預設值
 * @returns {Object} 回傳選項物件
 * @example
 *
 * import { getOptObj } from './src/getOpt.mjs'
 *
 * console.log(getOptObj({ _fetchers: {} }, '_fetchers', null), getOptObj({ _fetchers: 1 }, '_fetchers', null))
 * // => {} null
 *
 */
function getOptObj(opt, key, def) {
    return _rd(opt)(key, def, isobj, 'an object', 'the default')
}


/**
 * 由設定物件取函數選項，型別不符時採預設值
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {Function} def 輸入預設值
 * @returns {Function} 回傳選項函數
 * @example
 *
 * import { getOptFun } from './src/getOpt.mjs'
 *
 * let real = () => 'real'
 * console.log(getOptFun({ curl: 'x' }, 'curl', real) === real)
 * // => true
 *
 */
function getOptFun(opt, key, def) {
    return _rd(opt)(key, def, isfun, 'a function', 'the default')
}


/**
 * 由設定物件取須以專屬規則檢核之選項，不合時採預設值
 *
 * 供值域不只是型別之選項使用（如opt.headers），規則由該選項之擁有模組給；檢核函數拋錯視為不合
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} key 輸入鍵名字串
 * @param {*} def 輸入預設值
 * @param {Function} check 輸入檢核函數，簽章為(value)，回傳true為合格
 * @param {String} desc 輸入警告用之合格值說明字串，固定詞彙，不得含傳入之值
 * @param {String} defDesc 輸入警告用之預設值說明字串
 * @returns {*} 回傳選項值
 * @example
 *
 * import { getOptChecked } from './src/getOpt.mjs'
 *
 * let isEven = (v) => v % 2 === 0
 * console.log(getOptChecked({ n: 4 }, 'n', 0, isEven, 'an even number', '0'), getOptChecked({ n: 3 }, 'n', 0, isEven, 'an even number', '0'))
 * // => 4 0
 *
 */
function getOptChecked(opt, key, def, check, desc, defDesc) {
    return _rd(opt)(key, def, check, desc, defDesc)
}


/**
 * 取得轉傳用之設定物件複本並覆寫指定鍵
 *
 * 取代直接展開{...opt}: 展開會執行取值器, 任一拋錯即使公開函數reject。以wsemi之rd.pick取得：
 * 非一般物件視為未給(只含extra)；只取可列舉之自有字串鍵；讀取拋錯之鍵照帶為會拋錯之存取器，下層以本模組讀取者視為未給，其餘鍵不受影響
 *
 * 原本: 另帶符號鍵與不可列舉鍵，讀取拋錯之鍵略過
 * 為何不足: 與其他自有套件之轉傳口徑不一；略過拋錯之鍵，下層即無從分辨「未給」與「給了而讀不到」
 * 安裝方須配合: 要經轉址後仍傳到adapter或抓取函數之選項，以可列舉之字串鍵給；自行展開所收之opt者，不給讀取即拋錯之鍵
 *
 * @param {Object} opt 輸入設定物件
 * @param {Object} [extra={}] 輸入覆寫鍵值物件，預設{}
 * @returns {Object} 回傳新物件
 * @example
 *
 * import { copyOpt } from './src/getOpt.mjs'
 *
 * console.log(copyOpt({ a: 1, timeoutMs: 3000 }, { _depth: 1 }))
 * // => { a: 1, timeoutMs: 3000, _depth: 1 }
 *
 */
function copyOpt(opt, extra = {}) {

    //先去除要覆寫之鍵: 讀取拋錯者帶為沒有設定器之存取器, 留著即無法覆寫。不可改用展開, 展開會執行該存取器
    let keys = _enumKeys(opt).filter((k) => !Object.hasOwn(extra, k))
    return Object.assign(_rd(opt).pick(keys), extra)
}


//取可列舉之自有字串鍵, 無法列舉者回空陣列
//
//不用Object.keys與rd.rest: 兩者於任一鍵之屬性描述讀取拋錯時(Proxy)得不到任何鍵,
//其餘有效之選項會一併失去而改用預設, 且沒有訊息。該鍵照列, 由讀取器帶為讀取拋錯之鍵
function _enumKeys(opt) {
    let isEnum = (k) => {
        try {
            return Object.prototype.propertyIsEnumerable.call(opt, k)
        }
        catch {
            return true
        }
    }
    try {
        return Reflect.ownKeys(opt).filter((k) => typeof k === 'string' && isEnum(k))
    }
    catch {
        return []
    }
}


export {
    MAX_TIMER_MS,
    getOptBool,
    getOptPInt,
    getOptP0Int,
    getOptPort,
    getOptStr,
    getOptArr,
    getOptObj,
    getOptFun,
    getOptChecked,
    copyOpt
}
