import net from 'net'
import pmTimeout from 'wsemi/src/pmTimeout.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import maskUrl from './maskUrl.mjs'
import isInternalHost, { isInternalResolved } from './isInternalHost.mjs'
import dropUrlAuth from './dropUrlAuth.mjs'
import { getOptPInt, getOptP0Int } from './getOpt.mjs'
import { lookupOf } from './fetcherSeam.mjs'
import { DEFAULT_NAV_TIMEOUT_MS } from './constants.mjs'


//位址檢查：「套件自己會不會走到內網」之唯一擁有者（四個抓取器共用，不對外匯出）
//
//規則只有一條：**起點由呼叫端給定且本身在內網者不設限；其餘一律不得走到內網**。
//
//原本: 只看字面主機名，且只在抓取成功後對套件推導之網址複驗一次；網域名解析到內網者、
//      呼叫端給公開網址而站方轉到內網者、抓取失敗者皆不檢查
//為何不足: 請求已送出才檢查；轉址之中途位址沒有任何檢查
//現在: 連線前先查DNS，任一位址為內網即擋；curl階逐跳檢查並釘住已檢查之位址(檢查之值即連線之值)；
//      瀏覽器階於導航前查起點、導航後查最終網址
//安裝方須配合: 要抓內網者直接給該內網網址(字面，或DNS全為內網之主機名)；
//      公開網址轉到內網而被擋者，認可時以失敗結果之finalUrl再呼叫一次
//
//── 規則表 ──
//  步驟   情形                      呼叫端給定之起點         推導而來(opt._depth大於0)
//  begin  字面為內網                通過，之後不設限         擋
//  begin  字面為公開IP              通過，設限               通過，設限
//  begin  DNS全部為內網             通過並釘住，之後不設限   擋
//  begin  DNS混有內網與公開         通過並釘住，設限         擋
//  begin  DNS全為公開               通過並釘住，設限         通過並釘住，設限
//  next   不設限                    通過                     (無此情形)
//  next   設限，任一為內網          擋                       擋
//  next   設限，全為公開            通過並釘住               通過並釘住
//
//「之後不設限」由連線前之同一次查詢決定並釘住該結果，不得於轉址後才回頭查起點：兩次查詢之答案可以不同。
//
//DNS查得198.18.0.0/15者不算內網(透明代理之fake-ip，見isInternalHost)；網址直接寫該網段者仍算。
//
//查不到名稱者不視為通過：逾時回kind:'timeout'，其餘(失敗、空結果、項目形狀不符)回kind:'unresolved'。
//能不能續行因抓取器而異，由各抓取器決定，其時字面已判過而狀態為設限：
//  curl階    有適用之代理者續行(名稱由代理解析)；呼叫端給定之起點逾時者續行(由curl自行查詢)；其餘失敗
//  瀏覽器階  呼叫端給定者續行(瀏覽器用系統之代理設定)；推導者失敗
//
//查不到仍會續行者(isOptional)，等待另以3秒為限，且同一次嘗試內同一主機名不再重查：
//等待只是白費，逐跳各等一次會用盡抓取之時間。查得位址者一律重查，瀏覽器階靠第二次查詢擋下改答內網者


//擋下時之固定訊息; 下游以文字比對, 不得改字
let MSG_INTERNAL = Object.freeze({

    //轉址服務網址之參數所帶之目標(未發出任何請求)
    target: 'redirect target is an internal address: ',

    //推導而來之抓取, 起點或其後
    derived: 'derived fetch resolved to an internal address: ',

    //呼叫端給定之公開起點, 其後轉到內網
    redirected: 'redirected to an internal address: ',

})
let MSG_UNRESOLVED = 'could not resolve host'

//起點查詢逾時, 其後才查得在內網者之訊息
let MSG_LATE = 'start host was resolved too late to be checked'

//查不到仍會續行者之查詢等待上限毫秒
let OPTIONAL_LOOKUP_MS = 3000


/**
 * 組出位址檢查擋下時之固定訊息，網址經遮罩
 *
 * @param {String} kind 輸入情形字串，可為'target'、'derived'、'redirected'
 * @param {String} url 輸入內網網址字串
 * @returns {String} 回傳訊息字串
 * @example
 *
 * import { internalMessage } from './src/addressGuard.mjs'
 *
 * console.log(internalMessage('target', 'http://127.0.0.1/a?token=abc'))
 * // => 'redirect target is an internal address: http://127.0.0.1/a'
 *
 */
function internalMessage(kind, url) {
    return MSG_INTERNAL[kind] + maskDiagText(maskUrl(url))
}


/**
 * 判斷本次抓取之網址是否為套件自行推導而來(轉址服務之參數所帶之目標、內建msn之內容API)
 *
 * @param {Object} opt 輸入設定物件
 * @returns {Boolean} 回傳判斷布林值
 */
function isDerivedFetch(opt) {
    return getOptP0Int(opt, '_depth', 0) > 0
}


/**
 * 由網址字面判斷是否指向內網，不查DNS
 *
 * @param {String} url 輸入網址字串
 * @returns {Boolean} 回傳判斷布林值，解不出主機名者(含非網址、about:blank)回傳true
 */
function isInternalUrl(url) {
    try {
        return isInternalHost(new URL(url).hostname)
    }
    catch {
        return true
    }
}


//查詢主機名之全部位址; 查得者回{addrs}, 逾時者回{kind:'timeout'}, 其餘查不到或結果形狀不符者回{kind:'unresolved'}; 不拋錯
async function _resolve(lookup, hostname, ms) {
    try {

        //lookup可能同步拋錯, 故包成async
        let rs = await pmTimeout((async () => lookup(hostname))(), ms)
        let addrs = rs.map((v) => v.address)
        if (addrs.length > 0 && addrs.every((v) => net.isIP(v) !== 0)) {
            return { addrs }
        }
    }
    catch (err) {
        if (err?.code === 'TIMEOUT') {
            return { kind: 'timeout' }
        }
    }
    return { kind: 'unresolved' }
}


/**
 * 建立單次抓取嘗試之位址檢查，每次嘗試各建一個
 *
 * begin用於起點、next用於其後每一個網址，兩者皆為async且不reject，簽章為(url,ms,isOptional)，
 * ms為DNS查詢之最長等待毫秒整數，isOptional為查不到名稱時抓取器是否仍會續行之布林值(預設false)；
 * 通過時回傳{ok:true,addrs}，addrs為須釘住之位址陣列，空陣列代表不釘住；
 * 未通過時回傳{ok:false,kind,message}，kind為'internal'(指向內網)、'timeout'(查詢逾時)、'unresolved'(查不到名稱)
 * 或'late'(起點當時逾時而未判定，其後之網址為同一主機名且查得在內網；須由下一次嘗試重新判定起點；isOptional為true者沿用前次之逾時而不重查，不會得此結果)
 *
 * @param {Object} opt 輸入設定物件，讀取_depth與測試接縫_lookup
 * @returns {Object} 回傳{begin,next}物件
 * @example
 *
 * import createAddressGuard from './src/addressGuard.mjs'
 *
 * let test = async () => {
 *
 *     let guard = createAddressGuard({ _lookup: async () => [{ address: '93.184.216.34', family: 4 }] })
 *     console.log(await guard.begin('https://example.com/', 5000))
 *     // => { ok: true, addrs: [ '93.184.216.34' ] }
 *
 *     console.log(await guard.next('http://127.0.0.1/', 5000))
 *     // => { ok: false, kind: 'internal', message: 'redirected to an internal address: http://127.0.0.1/' }
 *
 * }
 * await test()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 */
function createAddressGuard(opt) {

    let derived = isDerivedFetch(opt)
    let lookup = lookupOf(opt)

    //設限為預設狀態, 只有「呼叫端給定之起點本身在內網」才解除
    let restricted = true

    //查詢逾時而未判定之起點主機名
    let lateHost = ''

    //查不到之主機名及其kind, 只供isOptional者沿用
    let misses = new Map()

    let pass = (addrs = []) => ({ ok: true, addrs })
    let block = (url) => ({ ok: false, kind: 'internal', message: internalMessage(derived ? 'derived' : 'redirected', url) })

    let resolve = async (hostname, ms, isOptional) => {
        if (isOptional && misses.has(hostname)) {
            return { kind: misses.get(hostname) }
        }
        let r = await _resolve(lookup, hostname, isOptional ? Math.min(ms, OPTIONAL_LOOKUP_MS) : ms)
        if (r.kind) {
            misses.set(hostname, r.kind)
        }
        return r
    }

    let check = async (url, ms, isOptional, isBegin) => {

        //起點由呼叫端給定者, 指向內網是他的決定
        let isGiven = isBegin && !derived

        //字面
        if (isInternalUrl(url)) {
            if (!isGiven) {
                return block(url)
            }
            restricted = false
            return pass()
        }

        //公開IP之字面沒有名稱可查
        let hostname = new URL(url).hostname
        if (net.isIP(hostname.replace(/^\[|\]$/g, '')) !== 0) {
            return pass()
        }

        //DNS
        let { addrs, kind } = await resolve(hostname, ms, isOptional)
        if (kind) {
            if (isGiven && kind === 'timeout') {
                lateHost = hostname
            }
            return { ok: false, kind, message: MSG_UNRESOLVED }
        }
        let internals = addrs.filter((v) => isInternalResolved(v))
        if (internals.length > 0 && !isGiven) {

            //起點在內網者本不設限, 只因當時逾時才照公開起點設限, 不可據以報為終態之internal-address;
            //亦不於此時才解除限制, 否則途中改答為內網者即得放行
            return hostname === lateHost ? { ok: false, kind: 'late', message: MSG_LATE } : block(url)
        }
        if (internals.length === addrs.length) {
            restricted = false
        }
        return pass(addrs)
    }

    let begin = (url, ms, isOptional = false) => check(url, ms, isOptional, true)

    let next = async (url, ms, isOptional = false) => {
        if (!restricted) {
            return pass()
        }

        //頁面最後停在非http/https(about:blank、瀏覽器之錯誤頁等)者沒有連線位址可判:
        //推導者擋(內容來源不明), 呼叫端給定者不判
        if (!/^https?:/i.test(url)) {
            return derived ? block(url) : pass()
        }
        return check(url, ms, isOptional, false)
    }

    return { begin, next }
}


/**
 * 取瀏覽器類抓取階之導航時限，名稱查詢亦以此為限；各階於重試之外讀一次，再傳入各次嘗試
 *
 * @param {Object} opt 輸入設定物件
 * @returns {Integer} 回傳opt.navigationTimeoutMs之毫秒整數，未給或不合者回傳15000
 */
function readNavTimeout(opt) {
    return getOptPInt(opt, 'navigationTimeoutMs', DEFAULT_NAV_TIMEOUT_MS)
}


/**
 * 建立瀏覽器類抓取階（Playwright兩階與Camofox）單次嘗試之位址檢查
 *
 * 規則同createAddressGuard，另把檢查結果轉為單次嘗試之失敗結果：指向內網者不重試且帶finalUrl(不含帳密)；
 * 查不到名稱者，推導而來之抓取以該階之錯誤歸因失敗(可重試)，呼叫端給定者只判字面後放行——
 * 瀏覽器用系統之代理設定，該環境下本機可能解析不到外部名稱
 *
 * @param {Object} opt 輸入設定物件，讀取_depth與測試接縫_lookup
 * @param {String} reason 輸入查不到名稱時採用之失敗歸因字串
 * @param {Integer} [navTimeout=15000] 輸入DNS查詢之最長等待毫秒整數，為呼叫端以readNavTimeout讀出者，預設15000
 * @returns {Object} 回傳{begin,next}物件，簽章皆為(url)之async函數且不reject，可續行時回傳null，否則回傳{ok:false,...}
 */
function createBrowserAddressGuard(opt, reason, navTimeout = DEFAULT_NAV_TIMEOUT_MS) {

    let guard = createAddressGuard(opt)
    let derived = isDerivedFetch(opt)

    let judge = async (fn, url) => {
        let r = await fn(url, navTimeout, !derived)
        if (r.ok) {
            return null
        }
        if (r.kind === 'internal') {
            return { ok: false, retryable: false, reason: 'internal-address', message: r.message, finalUrl: dropUrlAuth(url) }
        }
        return derived ? { ok: false, reason, message: r.message } : null
    }

    return {
        begin: (url) => judge(guard.begin, new URL(url).href),
        next: (url) => judge(guard.next, url),
    }
}


export {
    createBrowserAddressGuard,
    internalMessage,
    isDerivedFetch,
    isInternalUrl,
    readNavTimeout
}
export default createAddressGuard
