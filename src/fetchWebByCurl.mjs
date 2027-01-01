import { execFile } from 'child_process'
import { promisify } from 'util'
import cint from 'wsemi/src/cint.mjs'
import getUrlErrorResult from './getUrlErrorResult.mjs'
import { fetchedAtIso } from './fetchedAt.mjs'
import { DEFAULT_MAX_RETRIES, readRetryDelays } from './getRetryWaitMs.mjs'
import withRetry from './withRetry.mjs'
import errText from './errText.mjs'
import dropUrlAuth from './dropUrlAuth.mjs'
import maskUrl from './maskUrl.mjs'
import { getOptPInt, getOptP0Int, getOptBool, MAX_TIMER_MS } from './getOpt.mjs'
import { getCurlIdentity } from './requestIdentity.mjs'
import { METHOD_CURL as METHOD } from './constants.mjs'
import { checkHttpStatus } from './httpStatus.mjs'
import createAddressGuard, { isDerivedFetch } from './addressGuard.mjs'
import { execCurlOf } from './fetcherSeam.mjs'
import getCustomHeaders from './customHeaders.mjs'
import decodeHtml from './decodeHtml.mjs'


//預設值
let DEFAULT_TIMEOUT_MS = 15000
let MIN_HTML_LENGTH = 100

//curl之--max-time上限秒數: Windows版curl(long為32位元)實測2147482可、2147483即報
//「expected a proper numerical parameter」而整次失敗; 取此值於各平台皆可(約24.8日)
let CURL_MAX_TIME_S = 2147482

//轉址次數上限
let MAX_REDIRECTS = 20

//curl之離開碼: 轉址次數超過--max-redirs。本套件以0次執行, 故其意即為「收到轉址」
let CURL_EXIT_REDIRECT = 47

//各協定適用之代理環境變數, 取第一個非空者, 次序與curl相同
//http不列大寫之HTTP_PROXY: curl只認小寫(Windows之環境變數不分大小寫, 讀小寫即得)
let PROXY_ENVS = Object.freeze({
    'http:': ['http_proxy', 'all_proxy', 'ALL_PROXY'],
    'https:': ['https_proxy', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY'],
})


//命令列過長而起不了curl之錯誤碼(Windows、其他平台): 網址本身過長所致, 重試必然相同
let ARGS_TOO_LONG = ['ENAMETOOLONG', 'E2BIG']

//curl輸出末兩行之換行位元組, 及redirect_url與content_type之間之分隔字樣
let LF = 0x0a
let TYPE_MARK = '\tcontent-type:'


//採非同步execFile, 不可用execFileSync, 否則抓取期間會阻塞整個node event loop
let execFilePm = promisify(execFile)


//執行curl; execOpt.input為寫入標準輸入之文字, 其餘同execFile之選項
function _execCurl(args, { input, ...execOpt }) {
    let pm = execFilePm('curl', args, execOpt)

    //行程起不來時部分平台沒有stdin, 其時由pm之拒絕回報
    let stdin = pm.child.stdin
    if (input !== undefined && stdin) {

        //curl先行結束(如連線即失敗)時寫入會得EPIPE, 未監聽error即成未捕捉例外; 失敗與否以curl之離開碼為準
        stdin.on('error', () => {})
        stdin.end(input)
    }
    return pm
}


//該協定是否有適用之代理環境變數
let _hasProxy = (protocol) => PROXY_ENVS[protocol].some((k) => !!process.env[k])


//組出--resolve之值, 使curl只連到已檢查之位址
//主機須與網址之hostname逐字相同(含尾端點), 否則不生效; IPv6位址加方括號, 多個位址以逗號相接。
//curl把以'-'起頭之值解讀為「移除該筆」, 故主機名以'-'起頭者前置'+'(其意為一般之快取時效, 於單次請求無差別)
function _resolveArg(u, addrs) {
    let port = u.port || (u.protocol === 'https:' ? '443' : '80')
    let list = addrs.map((v) => (v.includes(':') ? '[' + v + ']' : v)).join(',')
    return (u.hostname.startsWith('-') ? '+' : '') + u.hostname + ':' + port + ':' + list
}


//由標準輸出取出內容之位元組、轉址目標、內容型別與狀態碼
//末兩行依序為「redirect_url＋TYPE_MARK＋content_type」與http_code(見--write-out)
function _parseStdout(raw) {
    let buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)

    //自尾端找換行, 只看位元組: 內容之編碼此時尚未決定
    let atCode = buf.lastIndexOf(LF)
    let atUrl = atCode > 0 ? buf.lastIndexOf(LF, atCode - 1) : -1

    let httpCode = cint(buf.toString('latin1', atCode + 1).trim())
    let [redirectUrl, contentType = ''] = buf.toString('utf8', atUrl + 1, Math.max(atCode, 0)).split(TYPE_MARK)
    return { body: buf.subarray(0, Math.max(atUrl, 0)), httpCode, redirectUrl, contentType }
}


//是否為須跟隨之轉址
let _isRedirect = ({ httpCode, redirectUrl }) => httpCode >= 300 && httpCode < 400 && !!redirectUrl


//執行一次curl並解析其輸出
//收到轉址者curl以離開碼47結束而拋錯, 狀態碼與轉址目標在該錯誤之stdout; 其餘離開碼照原錯誤拋出
async function _fetchHop(execCurl, args, execOpt) {
    try {
        let { stdout } = await execCurl(args, execOpt)
        return _parseStdout(stdout)
    }
    catch (err) {
        if (err?.code === CURL_EXIT_REDIRECT && err.stdout?.length > 0) {
            let r = _parseStdout(err.stdout)
            if (_isRedirect(r)) {
                return r
            }
        }
        throw err
    }
}


//由轉址目標決定下一跳之網址, 不可跟隨者回message
function _nextHop(u, redirectUrl) {

    let next = null
    try {
        next = new URL(redirectUrl)
    }
    catch {
        return { message: 'invalid redirect url' }
    }

    if (next.protocol !== 'http:' && next.protocol !== 'https:') {
        return { message: 'unsupported redirect protocol' }
    }

    //帳密只在同來源(協定、主機、埠皆同)間沿用, 不同來源一律不帶
    //轉址目標自帶帳密者, curl各版之redirect_url是否回報不一, 有回報時才以其為準
    if (next.origin !== u.origin) {
        next.username = ''
        next.password = ''
    }
    else if (next.username === '' && next.password === '') {
        next.username = u.username
        next.password = u.password
    }

    return { next }
}


//單次嘗試: 逐跳抓取至最終回應, 每跳先檢查位址再以一個curl行程連線; 每收到回應即以onHttpCode回報狀態碼
//
//原本: 以curl之-L自行跟隨轉址, 且網址以輸入原字串交給curl
//為何不足: 中途位址不經任何檢查; curl與new URL()對同一字串之解讀不同時, 檢查之主機不等於連線之主機;
//          網址含方括號、大括號時curl展開為多個請求或拒絕執行
//現在: 每跳以new URL()正規化後之網址判別並連線, 以--resolve釘住已檢查之位址, 只跟隨http與https, 上限20次。
//      以-L加--max-redirs 0執行: curl收到轉址即結束而不發第二個請求(命令列之值亦蓋過使用者.curlrc),
//      且不讀轉址回應之內容——不帶-L時curl會讀完它, 內容長度不符、壓縮損毀或過大者整次抓取隨之失敗
//安裝方須配合: 以.curlrc設定代理者改用環境變數(http_proxy、https_proxy、all_proxy), 本機查不到名稱時才認得到
async function _runOnce(url, opt, cfg, onHttpCode) {

    let guard = createAddressGuard(opt)
    let execCurl = execCurlOf(opt, _execCurl)
    let isGiven = !isDerivedFetch(opt)

    //整段轉址之總時限, 各跳取剩餘時間
    let deadline = performance.now() + cfg.totalMs
    let getRemain = () => Math.ceil(deadline - performance.now())

    //與起點同來源時才送自訂標頭; 一旦離開起點之來源即不再送, 之後轉回亦同
    let origin = new URL(url).origin
    let useCustom = cfg.customHeaders.length > 0

    let u = new URL(url)
    for (let hop = 0; ; hop++) {

        let remain = getRemain()
        if (remain <= 0) {
            return { ok: false, reason: 'curl-error', message: 'redirects exceeded timeoutMs' }
        }

        //位址檢查。有無代理都先查: 設了代理不代表本跳經代理(協定不符或列於no_proxy時curl仍直連)。
        //查不到仍可能續行者(有適用之代理, 或呼叫端給定之起點)查詢只用一半之剩餘時間, 本機查詢卡住時仍有時間抓取
        let hasProxy = _hasProxy(u.protocol)
        let isGivenStart = isGiven && hop === 0
        let isOptional = hasProxy || isGivenStart
        let chk = await guard[hop === 0 ? 'begin' : 'next'](u.href, isOptional ? Math.ceil(remain / 2) : remain, isOptional)
        if (!chk.ok && chk.kind === 'internal') {
            return { ok: false, retryable: false, reason: 'internal-address', message: chk.message, finalUrl: dropUrlAuth(u.href) }
        }
        if (!chk.ok && chk.kind === 'late') {
            return { ok: false, reason: 'curl-error', message: chk.message }
        }

        //連線位址: 已查得者釘住; 查不到而有代理者名稱交代理解析, 並以空之--noproxy使curl必經代理,
        //否則主機恰列於no_proxy時curl會自行解析並直連。
        //呼叫端給定之起點逾時者不釘住, 由curl自行查詢: 逾時常是本行程之查詢名額被占滿, 不代表名稱不存在;
        //起點本就由呼叫端決定, 其後之轉址照公開起點設限
        let addrArgs = []
        if (chk.ok) {
            addrArgs = chk.addrs.length > 0 ? ['--resolve', _resolveArg(u, chk.addrs)] : []
        }
        else if (hasProxy) {
            addrArgs = ['--noproxy', '']
        }
        else if (!isGivenStart || chk.kind !== 'timeout') {
            return { ok: false, reason: 'curl-error', message: chk.message }
        }

        //標頭: 自訂者與預設同名(不分大小寫)時以自訂者為準; 自訂者經標準輸入傳遞, 不出現於命令列與錯誤訊息
        useCustom = useCustom && u.origin === origin
        let custom = useCustom ? cfg.customHeaders : []
        let names = custom.map(([name]) => name.toLowerCase())
        let headArgs = cfg.defaultHeaders
            .filter(([name]) => !names.includes(name.toLowerCase()))
            .flatMap(([name, value]) => ['-H', name + ': ' + value])
        if (useCustom) {
            headArgs.push('-H', '@-')
        }

        //位址檢查用去之時間一併計入; 至少1毫秒, --max-time為0代表不限時
        let hopMs = Math.max(getRemain(), 1)

        //網址由參數陣列傳遞, 無命令注入風險
        let { body, httpCode, redirectUrl, contentType } = await _fetchHop(
            execCurl,
            [
                '-s', '--compressed', '--globoff', '-L', '--max-redirs', '0',
                '--proto', '=http,https',
                '--max-time', String(hopMs / 1000),
                ...addrArgs,
                '--write-out', '\n%{redirect_url}' + TYPE_MARK + '%{content_type}\n%{http_code}',
                ...headArgs,
                u.href,
            ],
            {
                //取位元組, 編碼由decodeHtml依回應決定
                encoding: 'buffer',

                //子行程之逾時比--max-time多留5秒; 相加不得超過計時上限, 超過即被Node設為1毫秒而立即終止curl
                timeout: Math.min(hopMs + 5000, MAX_TIMER_MS),
                maxBuffer: 10 * 1024 * 1024,
                windowsHide: true,
                ...(useCustom ? { input: custom.map(([name, value]) => name + ': ' + value + '\n').join('') } : {}),
            }
        )
        onHttpCode(httpCode)

        //轉址
        if (_isRedirect({ httpCode, redirectUrl })) {
            if (hop === MAX_REDIRECTS) {
                return { ok: false, retryable: false, reason: 'curl-error', message: `too many redirects (max ${MAX_REDIRECTS})` }
            }
            let { next, message } = _nextHop(u, redirectUrl)
            if (!next) {
                return { ok: false, retryable: false, reason: 'curl-error', message }
            }
            u = next
            continue
        }

        //最終回應; 未轉址者finalUrl為輸入原樣, 使呼叫端比對字串即知有無轉址; 帳密一律去除
        return { ok: true, html: decodeHtml(body, contentType), httpCode, finalUrl: dropUrlAuth(hop === 0 ? url : u.href) }
    }
}


/**
 * 使用系統curl抓取網頁原始HTML
 *
 * 特點：
 * 純curl抓取直接回傳原始HTML字串不解析；
 * 依BOM、回應標頭、XML宣告與<meta>決定編碼後解碼，皆無者為UTF-8，規則見decodeHtml；
 * HTTP 5xx與429及curl錯誤會自動重試(線性退避，預設3至15秒)，HTTP 4xx(429除外)則不重試；
 * 網址由execFile以參數陣列傳遞，無命令注入風險，且採非同步執行不阻塞node event loop；
 * 轉址由本函數逐跳處理(上限20次，只跟隨http與https)，每跳連線前先檢查位址並釘住：
 * 起點本身在內網者不設限，其餘轉到內網或推導而來之網址指向內網者，以reason='internal-address'失敗且不重試，規則見addressGuard
 *
 * 代理：依環境變數http_proxy、https_proxy、all_proxy；設了代理仍先於本機查名稱，查不到時才交由代理解析
 *
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Integer} [opt.timeoutMs=15000] 輸入單次嘗試最長等待毫秒整數，含全部轉址，不足1秒者以1秒計，預設15000
 * @param {Integer} [opt.maxRetries=5] 輸入失敗時最大重試次數整數，含初始共執行maxRetries+1次，預設5
 * @param {Integer} [opt.baseDelayMs=3000] 輸入重試前等待之基數毫秒整數，第n次失敗後等待n倍，預設3000
 * @param {Integer} [opt.maxDelayMs=15000] 輸入重試前等待之上限毫秒整數，預設15000
 * @param {String} [opt.userAgent] 輸入自訂User-Agent字串，未給時採requestIdentity.mjs之DEFAULT_UA（偽裝為Chrome，否則curl會送出自己的UA而被擋）
 * @param {String} [opt.referer] 輸入自訂Referer字串，未給時採requestIdentity.mjs之DEFAULT_REFERER
 * @param {String} [opt.acceptLanguage] 輸入自訂Accept-Language字串，未給時採requestIdentity.mjs之DEFAULT_ACCEPT_LANG
 * @param {Object} [opt.headers] 輸入自訂HTTP標頭物件，鍵為名稱、值為字串，與預設標頭同名(不分大小寫)者以此為準；只送往與起點同來源之各跳，推導而來之抓取不送。任一名稱或值不合者整個選項視為未給，值域見customHeaders.mjs
 * @param {Boolean} [opt.useShowLog=true] 輸入是否輸出重試退避訊息布林值，預設true
 * @returns {Promise} 回傳Promise，resolve回傳結果物件，成功時為{status:'success',url,html,htmlLength,httpCode,finalUrl,contentKind,method,fetchedAt,attempts}（contentKind恆為'raw'；finalUrl為內容實際來源，未轉址時同url，帳密一律去除），失敗時為{status:'error',url,message,reason,httpCode,method,fetchedAt,attempts}（失敗時之url只留協定、主機、埠與路徑）（httpCode為最近一次收到之狀態碼，含先前之嘗試與轉址，從未收到者為undefined），因指向內網而擋下者另帶finalUrl（該內網網址，不含帳密），本函數不會reject
 * @example
 *
 * import fetchWebByCurl from './src/fetchWebByCurl.mjs'
 *
 * let test = async () => {
 *
 *     let r = await fetchWebByCurl('https://example.com/')
 *     console.log(r.status, r.httpCode, r.htmlLength)
 *     // => 'success' 200 559
 *
 *     let re = await fetchWebByCurl('abc')
 *     console.log(re.status, re.reason)
 *     // => 'error' 'invalid-url'
 *
 * }
 * await test()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 */
async function fetchWebByCurl(url, opt = {}) {

    //fetchedAt
    let fetchedAt = fetchedAtIso()

    //check url
    let rErr = getUrlErrorResult(url, METHOD, fetchedAt)
    if (rErr) {
        return rErr
    }

    //timeoutMs
    let timeoutMs = getOptPInt(opt, 'timeoutMs', DEFAULT_TIMEOUT_MS)

    //maxRetries
    let maxRetries = getOptP0Int(opt, 'maxRetries', DEFAULT_MAX_RETRIES)

    //useShowLog
    let useShowLog = getOptBool(opt, 'useShowLog', true)

    //HTTP請求身分, 未指定者採預設; 預設值與瀏覽器階之處置理由見requestIdentity.mjs
    let { userAgent, referer, acceptLanguage } = getCurlIdentity(opt)

    let cfg = {

        //不足1秒者以1秒計, 其餘照所給之毫秒數; curl之--max-time可帶小數
        totalMs: Math.min(Math.max(timeoutMs, 1000), CURL_MAX_TIME_S * 1000),

        defaultHeaders: [
            ['User-Agent', userAgent],
            ['Accept', 'text/html,application/xhtml+xml'],
            ['Accept-Language', acceptLanguage],
            ['Referer', referer],
        ],

        //自訂標頭是給呼叫端所指定之網址的, 套件推導出之另一網址不帶
        customHeaders: isDerivedFetch(opt) ? [] : getCustomHeaders(opt),
    }

    //最近一次收到之狀態碼(跨重試保留, 含轉址)
    let lastHttpCode = 0

    //失敗結果之唯一組成處: 收過狀態碼者一律帶出, 供呼叫端辨識是連線失敗或站方回應異常
    let fail = (o) => ({ ok: false, httpCode: lastHttpCode || undefined, ...o })

    //單次嘗試: 只判斷這一次的結果, 重試與退避交由withRetry
    let attemptOnce = async () => {
        try {

            let r = await _runOnce(url, opt, cfg, (v) => {
                lastHttpCode = v
            })
            if (!r.ok) {
                return fail(r)
            }
            let { html, httpCode, finalUrl } = r

            //HTTP狀態之判準由httpStatus模組單一擁有, 四個抓取器共用
            let bad = checkHttpStatus(httpCode)
            if (bad) {
                return fail({
                    retryable: bad.retryable,
                    reason: bad.reason,
                    message: bad.message,
                    ...(bad.retryable ? { logDetail: bad.message + ' ' + new URL(url).href } : {}),
                })
            }

            //內容過短亦不重試: 再抓一次仍是同一份內容
            if (!html || html.length < MIN_HTML_LENGTH) {
                return fail({
                    retryable: false,
                    reason: 'empty-response',
                    message: `response too short (${html ? html.length : 0} chars)`,
                })
            }

            return { ok: true, html, httpCode, finalUrl }
        }
        catch (err) {

            //curl之錯誤訊息含整行命令(網址、標頭), errText去除其中網址之查詢參數與帳密
            let message = errText(err, url)
            return fail({
                ...(ARGS_TOO_LONG.includes(err?.code) ? { retryable: false } : {}),
                reason: 'curl-error',
                message,
                logDetail: 'curl error: ' + message,
            })
        }
    }

    let r = await withRetry(attemptOnce, { maxRetries, ...readRetryDelays(opt), tag: 'fetchWebByCurl', useShowLog })

    if (r.ok) {
        return {
            status: 'success',
            url,
            html: r.html,
            htmlLength: r.html.length,
            contentKind: 'raw',
            httpCode: r.httpCode,

            //內容實際來源之網址(跟隨轉址後), 與輸入之url可能不同
            finalUrl: r.finalUrl,
            method: METHOD,
            fetchedAt,
            attempts: r.attempts,
        }
    }

    return {
        status: 'error',
        url: maskUrl(url),
        message: r.message,
        reason: r.reason,
        httpCode: r.httpCode,

        //因指向內網而擋下者帶該內網網址, 呼叫端認可時可直接以它再呼叫一次
        ...(r.finalUrl ? { finalUrl: r.finalUrl } : {}),
        method: METHOD,
        fetchedAt,
        attempts: r.attempts,
    }
}


export default fetchWebByCurl
