import dns from 'dns'
import { getOptObj, getOptFun } from './getOpt.mjs'


//測試接縫之取用規則：本模組為其唯一事實來源
//
//底線前綴表示內部用途，僅供測試，未傳時一律使用真實實作，生產環境不應傳入：
//
//  opt._fetchers   以假函數置換個別抓取函數。階梯升級須走完四階才能驗證，真跑等於每條測試啟動 Chrome 兩次
//                  加 camofox 一次，且有頭模式會彈實體視窗，無法作為常規測試
//  opt._lookup     置換DNS查詢。位址檢查之各種查詢結果(內網、混合、失敗、逾時)無法以真實DNS穩定造出，
//                  且測試不得對外查詢
//  opt._execCurl   置換curl子行程之執行。用以核對釘住之位址與引數，而不真的連線
//
//此規則原寫在 runPlan 內; 內建 msn adapter 之 fetch 掛點亦須經 curl 呼叫其內容 API,
//且同樣需要被測試置換——若在 adapter 內再手寫一份「有 _fetchers.curl 就用它」,
//即是同一個決定的第二處實作, 兩處日後會分歧(例如一處加了型別檢核、另一處沒有)
//
//取值口徑同其他選項(getOpt): 讀取拋錯、非一般物件視為未給, 不使呼叫端之公開函數reject


/**
 * 依測試接縫取出應使用之抓取函數
 *
 * @param {Object} opt 輸入設定物件
 * @param {String} fetcherKey 輸入接縫鍵名字串，可為'curl'、'playwrightHeadless'、'playwrightHead'、'camofox'
 * @param {Function} real 輸入真實抓取函數
 * @returns {Function} 回傳應使用之抓取函數：opt._fetchers[fetcherKey]為函數時用它，否則用real
 * @example
 *
 * import fetcherOf from './src/fetcherSeam.mjs'
 *
 * let real = async () => 'real'
 * let fake = async () => 'fake'
 * console.log(fetcherOf({ _fetchers: { curl: fake } }, 'curl', real) === fake, fetcherOf({}, 'curl', real) === real)
 * // => true true
 *
 */
function fetcherOf(opt, fetcherKey, real) {
    return getOptFun(getOptObj(opt, '_fetchers', null), fetcherKey, real)
}


//真實之DNS查詢: 與curl、瀏覽器同取作業系統之解析結果(含hosts檔)
//須於呼叫時取dns.promises.lookup, 不可於模組載入時先存成變數, 否則測試之斷網守門攔不到
let _realLookup = (hostname) => dns.promises.lookup(hostname, { all: true })


/**
 * 依測試接縫取出應使用之DNS查詢函數
 *
 * opt._lookup僅供測試使用，簽章為(hostname)，回傳Promise，resolve回傳[{address,family}]
 *
 * @param {Object} opt 輸入設定物件
 * @returns {Function} 回傳應使用之DNS查詢函數：opt._lookup為函數時用它，否則查詢作業系統
 * @example
 *
 * import { lookupOf } from './src/fetcherSeam.mjs'
 *
 * let fake = async () => [{ address: '93.184.216.34', family: 4 }]
 * console.log(lookupOf({ _lookup: fake }) === fake)
 * // => true
 *
 */
function lookupOf(opt) {
    return getOptFun(opt, '_lookup', _realLookup)
}


/**
 * 依測試接縫取出應使用之curl執行函數
 *
 * opt._execCurl僅供測試使用，簽章為(args,execOpt)，回傳Promise，resolve回傳{stdout}
 *
 * @param {Object} opt 輸入設定物件
 * @param {Function} real 輸入真實執行函數
 * @returns {Function} 回傳應使用之執行函數：opt._execCurl為函數時用它，否則用real
 * @example
 *
 * import { execCurlOf } from './src/fetcherSeam.mjs'
 *
 * let real = async () => ({ stdout: '' })
 * let fake = async () => ({ stdout: 'x' })
 * console.log(execCurlOf({ _execCurl: fake }, real) === fake, execCurlOf({}, real) === real)
 * // => true true
 *
 */
function execCurlOf(opt, real) {
    return getOptFun(opt, '_execCurl', real)
}


export {
    lookupOf,
    execCurlOf
}
export default fetcherOf
