import childProcess from 'child_process'
import dns from 'dns'
import net from 'net'
import util from 'util'
import { syncBuiltinESMExports } from 'module'
import { testCamofox } from './env.mjs'


//守門: 測試行程不得查真實DNS, 亦不得連往本機以外; 違反即使目前之案例失敗
/*
 * 緣由: 產品於連線前先查主機名(src/addressGuard.mjs), 測試漏給opt._lookup時不會轉紅, 只會悄悄查真實DNS,
 * 結果隨執行環境而異, 離線時還要等到逾時; 查得位址後更會真的連出去。
 *
 * 攔截點三處, 匯入即生效(每行程一次):
 *   dns.promises.lookup          產品之唯一查詢點, 一律拒絕
 *   child_process.execFile       只看curl: 其連線對象(字面位址、--resolve所釘位址、代理)須為本機
 *   net.Socket.prototype.connect 本行程直接發出之連線須為本機
 *
 * 違規時除拋錯拒絕外, 另以setImmediate拋出未捕捉例外: 產品會把查詢與連線之錯誤轉成失敗結果,
 * 只靠拋錯案例照樣可以全綠(同test/tools/browserGuard.mjs)。
 *
 * 接線: 由test/tools/noBrowser.mjs匯入; 不經noBrowser而可達src/addressGuard.mjs之測試檔自行匯入
 * (盤點由test/unit-dnsGuard.test.mjs)。curl之攔截只對「於本模組之後才載入」之fetchWebByCurl.mjs有效,
 * 故須置於匯入產品之前; 變異測試另以NODE_OPTIONS之--import預載本模組, 使匯入次序不影響守門。
 *
 * 例外: WFETCHWEB_TEST_CAMOFOX=1時放行example.com之查詢(該案真的抓取它)。
 * 範圍: 只守本行程; 子行程(curl本身、camofox server、瀏覽器)之連線由上列第二點與各測試之夾具負責
 */


//以開關啟用之真連網案所用之主機
let REAL_HOSTS = testCamofox ? ['example.com'] : []


let isLoopback = (h) => {
    let s = String(h).toLowerCase().replace(/^\[|\]$/g, '')
    return s === 'localhost' || s === '::1' || /^127\./.test(s) || /^::ffff:7f/.test(s) || /^::ffff:127\./.test(s)
}


/**
 * 回報一次違規(寫stderr), 並使目前之案例失敗
 *
 * @param {String} what 輸入被擋之說明字串
 * @returns {Error} 回傳錯誤物件, 呼叫端另行拋出以拒絕本次動作
 */
function reportNetwork(what) {
    let err = new Error(`[test/tools/noDns] tests must not reach the network (${what}). Supply opt._lookup and a local server.`)
    process.stderr.write(err.message + '\n')
    setImmediate(() => {
        throw err
    })
    return err
}


/**
 * 判定一次curl執行是否只會連往本機
 *
 * @param {Array} args 輸入curl之引數陣列, 末項為網址
 * @param {Object} env 輸入環境變數物件, 讀取代理設定
 * @returns {String} 回傳''代表放行, 否則回傳被擋之對象
 */
function judgeCurl(args, env) {
    let href = args[args.length - 1]
    let u
    try {
        u = new URL(href)
    }
    catch {
        return ''
    }

    //經代理者之連線對象為代理; no_proxy有值而未以空之--noproxy蓋過者, 可能不經代理, 不以代理論
    let proxy = env[u.protocol === 'https:' ? 'https_proxy' : 'http_proxy'] || env.all_proxy
    let i = args.indexOf('--noproxy')
    if (proxy && (!env.no_proxy || (i >= 0 && args[i + 1] === ''))) {
        return isLoopback(new URL(proxy).hostname) ? '' : proxy
    }

    let j = args.indexOf('--resolve')
    let hosts = j >= 0 ? args[j + 1].replace(/^\+?[^:]+:\d+:/, '').split(',') : [u.hostname]
    return hosts.find((v) => !isLoopback(v)) || ''
}


let origLookup = dns.promises.lookup
dns.promises.lookup = async (hostname, ...rest) => {
    if (REAL_HOSTS.includes(hostname)) {
        return origLookup.call(dns.promises, hostname, ...rest)
    }
    throw reportNetwork(`dns lookup ${hostname}`)
}


let origExecFile = childProcess.execFile
let checkCurl = (file, args) => {
    if (file === 'curl' && Array.isArray(args)) {
        let hit = judgeCurl(args, process.env)
        if (hit) {
            throw reportNetwork(`curl ${hit}`)
        }
    }
}
let execFile = function(...a) {
    checkCurl(a[0], a[1])
    return origExecFile.apply(this, a)
}
let customExecFile = origExecFile[util.promisify.custom]
execFile[util.promisify.custom] = function(...a) {
    checkCurl(a[0], a[1])
    return customExecFile.apply(this, a)
}
childProcess.execFile = execFile
syncBuiltinESMExports()


let origConnect = net.Socket.prototype.connect
net.Socket.prototype.connect = function(...a) {

    //net.connect()傳入之首項為正規化後之[options, callback]
    let o = Array.isArray(a[0]) ? a[0][0] : a[0]
    let host = o && typeof o === 'object' ? (o.path ? '' : o.host) : (typeof a[1] === 'string' ? a[1] : '')
    if (host && !isLoopback(host)) {
        throw reportNetwork(`connect ${host}`)
    }
    return origConnect.apply(this, a)
}


//供測試使用之公開位址: 產品判為公開, 測試只用於查詢結果, 實際連線由代理或替身承接
let LOOKUP_PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }]


export {
    judgeCurl,
    LOOKUP_PUBLIC
}
