import fetcherOf from './fetcherSeam.mjs'
import inspectHtml from './inspectHtml.mjs'
import parseArticle from './parseArticle.mjs'
import { adapt, summarizeFail, finalize } from './finalizeResult.mjs'
import { runFetchSafely } from './fetchContract.mjs'
import { wantsInspect, wantsFallback } from './adapterContract.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import { getOptBool, getOptArr, copyOpt } from './getOpt.mjs'
import { internalMessage, isDerivedFetch, isInternalUrl } from './addressGuard.mjs'
import { DETECT_EMPTY, DETECT_REDIRECT, PASS_INSPECTION, METHOD_CURL, METHOD_PW_HEADLESS, METHOD_PW_HEADED, METHOD_CAMOFOX } from './constants.mjs'
import fetchWebByCurl from './fetchWebByCurl.mjs'
import fetchWebByPlaywrightHeadless from './fetchWebByPlaywrightHeadless.mjs'
import fetchWebByPlaywrightHead from './fetchWebByPlaywrightHead.mjs'
import fetchWebByCamofox from './fetchWebByCamofox.mjs'


//adapter階之step.key; 該階之抓取函數於執行期才由命中之adapter取得, 故不在FETCHER_BY_KEY內
let STEP_ADAPTER = 'adapter'

//本檔須據以**分支或發出**之歸因: adapter之fetch掛點所產生之三種, 與位址檢查之一種。
//值域之唯一權威仍為constants之REASONS(unit-reasons之守門亦掃描此常數形態)
let REASON_ADAPTER_FETCH_ERROR = 'adapter-fetch-error'
let REASON_ADAPTER_FETCH_SKIP = 'adapter-fetch-skip'
let REASON_FETCHER_ERROR = 'fetcher-error'
let REASON_INTERNAL_ADDRESS = 'internal-address'

//各失敗出口於過程訊息中之動詞, 以_runStep回報之stage為鍵
let FAIL_VERB = Object.freeze({ fetch: 'failed', guard: 'blocked', inspect: 'blocked', parse: 'parse failed' })


//對外公開之方法名值域, 供_methodOf把關抓取器自報值
let KNOWN_METHODS = Object.freeze([METHOD_CURL, METHOD_PW_HEADLESS, METHOD_PW_HEADED, METHOD_CAMOFOX])


//抓取器註冊表, 以step.key為索引
//
//本套件的四種抓取方法在不同層各有一套稱呼, 此處是它們唯一的交會點:
//  step.key      計畫內部之階代號(buildPlan.STEPS)
//  fetcherKey    opt._fetchers之鍵名, 為對外文件化之測試接縫, 改名即破壞既有測試與呼叫端
//  fn            實際抓取函數
//新增第五種抓取方法時, 此表與buildPlan.STEPS各加一列即可, 不需再改其他地方
let FETCHER_BY_KEY = Object.freeze({
    curl: { fetcherKey: 'curl', fn: fetchWebByCurl },
    headless: { fetcherKey: 'playwrightHeadless', fn: fetchWebByPlaywrightHeadless },
    headed: { fetcherKey: 'playwrightHead', fn: fetchWebByPlaywrightHead },
    camofox: { fetcherKey: 'camofox', fn: fetchWebByCamofox },
})


//測試接縫(opt._fetchers)之取用規則由fetcherSeam單一擁有:
//內建msn adapter之fetch掛點亦經同一接縫呼叫curl, 規則若在兩處各寫一份日後會分歧
let _fetcherOf = fetcherOf


//執行單一階之抓取, 含結構適配
//是否帶入轉址旗標由step.redirectAware決定, 該欄位於buildPlan定義, 此處不另判斷階別——
//先前由「_FETCH_BY_KEY之各條目要不要接第三參數」表達同一件事, 等於同一事實編碼於兩處
//
//轉址旗標取「計畫所判定」與「呼叫端所指定」之聯集, 不是直接覆寫。
//此前為直接覆寫: 呼叫端傳waitForRedirect:true, 抓取器實收false(實測), 選項靜默失效——
//而它是fetchWebByPlaywrightHeadless之公開選項, fetchWeb亦宣稱「其餘鍵值會轉傳給抓取函數」,
//兩份文件都讓呼叫端以為有效。與先前UA/Referer/Accept-Language在playwright階靜默失效同型
//(那次已修, 此處是同型的第二處而當時未一併查)。
//
//取聯集而非讓呼叫端全權決定: 計畫判定為轉址包裝頁時是有證據的(前一階實際抓到轉址殼頁),
//呼叫端傳false不應把它關掉; 反之呼叫端要強制等待轉址時, 計畫沒有理由否決
//
//抓取一律經runFetchSafely: 抓取器拋錯或回傳形狀不合契約時轉為結構化失敗, 不外洩為reject。
//此保護對四個內建抓取器與adapter之fetch一視同仁——內建的不拋錯故今天不出事,
//但opt._fetchers是文件化的測試接縫、adapter.fetch更是呼叫端程式碼, 兩者皆會走到這裡。
//理由與實測見fetchContract
async function _runFetcher(step, url, opt, redirect, hit) {

    //adapter階: 抓取函數於執行期才取得, 故不在FETCHER_BY_KEY內。
    //ctx由match帶下來, 與parse掛點所收到的是同一個
    if (step.key === STEP_ADAPTER) {
        let ad = hit.adapter
        let pre = 'adapter ' + ad.id + ' fetch '
        let r = await runFetchSafely((u, o) => ad.fetch(u, o, hit.ctx), url, opt, REASON_ADAPTER_FETCH_ERROR, pre)

        //'不適用'通道: adapter表明此網址它沒有, 非失敗而是「我不該被算進來」
        if (r?.status === 'skip') {
            r = { status: 'error', reason: REASON_ADAPTER_FETCH_SKIP, message: pre + 'not applicable for this url' }
        }

        //launchCode只由內建抓取器產生(其意為本機之瀏覽器或server起不來), adapter自報者不採用
        return { ...adapt(r), launchCode: undefined }
    }

    let e = FETCHER_BY_KEY[step.key]
    let fn = _fetcherOf(opt, e.fetcherKey, e.fn)
    let optUse = step.redirectAware ? copyOpt(opt, { waitForRedirect: redirect || getOptBool(opt, 'waitForRedirect', false) }) : opt
    return adapt(await runFetchSafely(fn, url, optUse, REASON_FETCHER_ERROR, step.label + ' '))
}


//取本階實際之方法名, 並確保其落在對外列舉內
//
//抓取器自報之method優先(它才知道自己實際做了什麼), 但須先檢核: 此前為
//`r.method || step.method`, 無任何把關——實測讓抓取器回 method:'MY-OWN-METHOD',
//該值原樣出現在對外結果之method與attempts[].method, 汙染一個對外公開的列舉。
//
//今天只因_fetchers是測試接縫而不可達, 但METHOD_*是呼叫端據以分支的契約,
//「不可達」不是「不該把關」的理由; 且此處正是未來新增抓取掛點時最先流入的位置。
//不合法時退回計畫所宣告之method, 不拋錯: 方法名是回報用的標籤, 不值得使整次抓取失敗
function _methodOf(r, step) {

    //adapter階恆由套件填, 不採信其自述值: 該掛點是呼叫端程式碼,
    //若讓它自稱'curl', 呼叫端事後看結果會以為內容是本套件爬來的
    if (step.key === STEP_ADAPTER) {
        return step.method
    }
    return KNOWN_METHODS.includes(r?.method) ? r.method : step.method
}


//依parse決定是否解析文章
//僅於抓取成功時呼叫, 故不再重複檢核r.success
//method由呼叫端傳入已把關之值, 不再自r.method取——後者未經檢核,
//是同一個決定的第二處實作(_methodOf為其唯一擁有者)
async function _applyParse(r, url, parse, hit, method, meta) {
    if (!parse) {

        //不解析時亦須換上把關後之method: finalize由結果物件取該欄位,
        //直接回r會讓抓取器自報之未檢核值繞過_methodOf流到對外結果
        return { ...r, method }
    }
    let parsed = await parseArticle(r.html, url, hit, meta)
    if (!parsed.success) {
        return parsed
    }
    //解析成功時重組物件, 抓取層之欄位須逐一帶過來——漏帶即靜默丟失。
    //snapshot曾是這樣漏過一次, finalUrl是第二個
    let out = { ...parsed, method }
    if (r.snapshot) {
        out.snapshot = r.snapshot
    }
    if (r.finalUrl) {
        out.finalUrl = r.finalUrl
    }
    return out
}


//某階失敗後是否續走其餘階: 本決定之**唯一擁有者**
//
//此前fallback只在「adapter之fetch回傳失敗」這一個出口被諮詢, 而adapter階另有兩個失敗出口
//(判識擋下、解析失敗)各自無條件續走——同一個旗標在三個出口中只有一個生效。
//後果以內建msn adapter之真實影片頁重現(2026-09-12, vi-AA1OIlxP之逐字稿僅31字):
//解析判empty-content後仍續跑headless/headed/camofox三層, 白耗43秒, 且最終歸因被末階
//蓋成camofox-empty, 呼叫端看不出真正原因是「這篇本來就沒有正文」。
//安裝方(使用端)之提案以替身獨立重現同一缺口(建議擴充msn之adapter.md §4.3)。
//
//fallback之語意因此定為**整個adapter階**: 該階以任何方式失敗, 都由它決定續走或收攤。
//理由: 落回的存在理由是「換一個抓取器可能拿得到」, 而adapter宣告fallback:false時說的正是
//「對這個站台, 爬蟲拿不到」——這句話不因失敗發生在fetch、判識或解析而改變。
//
//**以出口(stage)判斷, 不以reason字串反推出口**。本函數第一版以reason為鍵(internal-address→收攤、
//adapter-fetch-error→收攤、adapter-fetch-skip→續走), 但reason在fetch與parse出口是呼叫端的自由值
//(README明寫自報值原樣保留): 呼叫端一自報這些名字, 去留就被資料改寫——雙複審以替身各自重現
//(parse自報internal-address時未宣告fallback亦收攤; 自報adapter-fetch-skip時fallback:false亦續走)。
//_runStep明明已回報出口, 再由reason反推是同一事實的第二種編碼, 而且是較弱的那種。
//
//決定表:
//  guard        走到內網位址, 不分階一律收攤: 換抓取器不會讓內網位址變成外網
//  非adapter階  一律續走(內建四階之失敗本來就是升級的理由)
//  fetch出口    以兩個保留名辨識通道, 呼叫端自報它們亦得其登記語意(見adapterContract):
//                 契約錯誤(adapter-fetch-error)  恆收攤。呼叫端程式碼壞了, 靜默改用爬蟲會讓他永遠不知道
//                 不適用(adapter-fetch-skip)      恆續走。那不是失敗, 是「我不該被算進來」
//  其餘          依adapter之fallback
//match拋錯之「恆收攤」發生在計畫產生前(fetchWeb), 不經本函數
function _mayEscalate(step, hit, stage, reason) {
    if (stage === 'guard') {
        return false
    }
    if (step.key !== STEP_ADAPTER) {
        return true
    }
    if (stage === 'fetch' && reason === REASON_ADAPTER_FETCH_ERROR) {
        return false
    }
    if (stage === 'fetch' && reason === REASON_ADAPTER_FETCH_SKIP) {
        return true
    }
    return wantsFallback(hit.adapter)
}


//本階是否走到不得走到之內網位址, 是則回{finalUrl, message}, 否則回null
//
//兩個來源:
//  內建抓取器自報    各抓取器於連線前後以addressGuard檢查, 擋下時以reason:'internal-address'回報
//  推導網址之複驗    以抓取器回報之最終網址之字面再判一次, 供adapter之fetch與置換之抓取器(兩者不經addressGuard)。
//                    成功而未回最終網址者以請求網址判; 失敗而未回者無從判, 不擋
//非推導時, adapter之fetch所報之最終網址不判: 那是呼叫端自己之程式, 走到哪裡是他的決定
function _readInternal(r, step, url, isDerived) {
    if (step.key !== STEP_ADAPTER && !r.success && r.reason === REASON_INTERNAL_ADDRESS) {
        return { finalUrl: r.finalUrl, message: r.message }
    }
    let finalUrl = isestr(r.finalUrl) ? r.finalUrl : (r.success ? url : '')
    if (isDerived && finalUrl !== '' && isInternalUrl(finalUrl)) {
        return { finalUrl, message: internalMessage('derived', finalUrl) }
    }
    return null
}


//執行單一階之完整管線: 抓取 → 位址檢查 → 判識 → 解析
//
//回傳{stage, rec, parsed, redirectHint, finalUrl}:
//  stage         本階結束於哪一段: 'fetch'|'guard'|'inspect'|'parse'為失敗, 'done'為成功
//  rec           本階之attempt紀錄, 由runPlan推入attempts
//  parsed        成功時之解析結果(已帶把關後之method與adapterId), 失敗時為null
//  redirectHint  本階判為轉址包裝頁, runPlan據此把後續Playwright階改為等待轉址
//  finalUrl      只於guard出口有值: 所走到之內網網址, 供頂層結果輸出, 不放入rec
//
//本函數只回報「本階發生了什麼」, 不決定「接下來要不要續走」——該決定歸_mayEscalate單一擁有。
//此前runPlan之迴圈內三個失敗出口各自手寫尾段(組紀錄、推入、記錄訊息、決定去留),
//於是fallback只在其中一個尾段被諮詢, 另兩個尾段無條件continue。尾段收成一處後,
//少寫一個出口會是語法上看得見的缺口, 而非行為上靜默的缺口。
//
//五個出口一律經done()產生回傳值, adapterId只在done內展開一次:
//adapter階之紀錄與結果一律帶adapterId(method只說得出「來自某個adapter」, 說不出是哪一個,
//而呼叫端可能同時註冊多個)。該欄此前於四處各自手寫、第五處(內網複驗)漏寫; 本輪第一版改為
//五處各自展開stamp, 複審以突變測試證實其中一處拿掉後沒有測試會紅——形狀沒變, 只是換了寫法。
//各出口只描述自己特有的欄位, 展開集中在done, 漏帶在語法上就不可能發生。
//stamp展開於紀錄末尾, 使欄位順序與此前相同(adapterId在最後); 鍵序不是契約,
//但以JSON字串比對快照的安裝方會看到差異, 沒有理由製造它
async function _runStep(step, url, opt, parse, hit, redirect, isDerived, useShowLog) {

    let stamp = step.key === STEP_ADAPTER ? { adapterId: hit.adapter.id } : {}
    let done = (stage, rec, { parsed = null, redirectHint = false, finalUrl } = {}) => ({
        stage,
        rec: { ...rec, ...stamp },
        parsed: parsed ? { ...parsed, ...stamp } : null,
        redirectHint,
        finalUrl,
    })

    let r = await _runFetcher(step, url, opt, redirect, hit)
    let method = _methodOf(r, step)

    //位址檢查須先於成敗: 走到內網而回4xx、5xx者若先以抓取失敗論, 會續走其餘各階而逐階再連一次
    let internal = _readInternal(r, step, url, isDerived)
    if (internal) {
        let rec = { method, status: 'blocked', type: DETECT_EMPTY, reason: REASON_INTERNAL_ADDRESS, message: internal.message }
        return done('guard', rec, { finalUrl: internal.finalUrl })
    }

    //抓取失敗
    if (!r.success) {
        return done('fetch', { method, ...summarizeFail(r) })
    }

    //本次抓取之附帶資訊, 供解析器與adapter判斷
    //finalUrl取抓取器回報之最終網址, 取不到時退回請求網址(而非留undefined,
    //使下游不必各自處理缺值)
    let meta = {
        requestUrl: url,
        finalUrl: isestr(r.finalUrl) ? r.finalUrl : url,
        httpCode: r.httpCode,
        method,
        contentKind: r.contentKind,
    }

    //內容判識
    //合成內容(Shadow DOM穿透或accessibility snapshot)之標籤結構已被剝除,
    //故以contentKind告知判識器只比對semantic類判準, 詳見inspectHtml之DETECTORS註解
    //命中之adapter可宣告inspect:false豁免判識, 使「自知如何解析該站台」的呼叫端
    //不必為此關掉整次呼叫的判識; 只做關不做開, 理由見adapterContract。
    //
    //該宣告只關掉**內建**判識器: 它要豁免的是套件對全世界頁面所下的猜測,
    //而呼叫端自己註冊的detectors是他的判準, 不歸adapter的站台知識管。
    //此前兩者共用一個布林, adapter一宣告豁免就把呼叫端的判識器一起關掉——
    //而detectorContract明寫「套件保證註冊的判識器一定會被比對」。
    //step.inspect(即opt.inspect總開關)則兩邊都關: 那是呼叫端對本次呼叫的明確指示
    let inspection = step.inspect
        ? inspectHtml(r.html, { contentKind: r.contentKind, detectors: getOptArr(opt, 'detectors', []), builtin: wantsInspect(hit?.adapter), useShowLog })
        : PASS_INSPECTION
    if (!inspection.pass) {

        //reason與type同值並非冗餘: status為'blocked'的紀錄有三種來源(位址檢查、判識與解析失敗),
        //形狀須一致, 呼叫端才能一律讀reason取得失敗歸因而不必先分辨是哪一種。
        //先前判識這一路不帶reason, 與JSDoc及README所宣稱者不符
        let rec = { method, status: 'blocked', type: inspection.type, reason: inspection.type, message: inspection.message }
        return done('inspect', rec, { redirectHint: inspection.type === DETECT_REDIRECT })
    }

    //解析
    let parsed = await _applyParse(r, url, parse, hit, method, meta)
    if (!parsed.success) {

        //解析失敗(SPA與JS渲染頁面)視為empty
        return done('parse', { method, status: 'blocked', type: DETECT_EMPTY, reason: parsed.reason, message: parsed.message || 'parse failed' })
    }

    //此處記的是抓取器取回之原始HTML長度, 與頂層contentLength(解析後之正文長度)不同,
    //故另名htmlLength, 避免同名不同義
    return done('done', { method, status: 'success', htmlLength: r.html.length }, { parsed })
}


/**
 * 依序執行計畫中各階，首個取得可用內容者勝出
 *
 * 轉址旗標之後續變化由本函數擁有：某階被判為轉址包裝頁時，後續之Playwright階改以等待轉址方式抓取。
 * 各階之管線由_runStep執行，失敗後是否續走由_mayEscalate決定；本函數只負責串接
 *
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} opt 輸入設定物件
 * @param {Boolean} parse 輸入是否解析文章布林值
 * @param {Boolean} useShowLog 輸入是否顯示過程訊息布林值
 * @param {Object|null} hit 輸入已解析之adapter命中結果，由fetchWeb以findAdapter取得
 * @param {Array} plan 輸入step描述陣列，由buildPlan產生
 * @param {Boolean} redirect 輸入轉址旗標初值
 * @param {Array} skips 輸入被剔除之階之陣列{at,rec}，由buildPlan產生(無被剔除者為空陣列)。階梯走到索引at之位置(該階原位)時推入rec(status為skipped之紀錄)，未走到者(前一階已成功、或adapter階收攤)不推入
 * @returns {Promise} 回傳Promise，resolve回傳對外之結果物件，本函數不會reject
 */
async function runPlan(url, opt, parse, useShowLog, hit, plan, redirect, skips) {

    let attempts = []

    //被剔除之階(opt.allowHeaded為false)於階梯走到其原位時留下略過紀錄。
    //只在「前一階失敗而續走」時才輪到: 成功或收攤者沒有走到該位置, 不該出現一列「略過了什麼」。
    //紀錄之內容(reason、message)由buildPlan決定且每次呼叫產生新物件, 此處只依at推入
    let flushSkips = (i) => {
        for (let s of skips) {
            if (s.at === i) {
                attempts.push(s.rec)
                if (useShowLog) {
                    console.log('[fetchWeb] ' + s.rec.message)
                }
            }
        }
    }

    //本次網址是否為套件自行推導而來(轉址參數提取), 決定抓後要不要複驗內網位址
    let isDerived = isDerivedFetch(opt)

    for (let i = 0; i < plan.length; i++) {

        flushSkips(i)
        let step = plan[i]
        let tag = step.label + (redirect && step.redirectAware ? ' (redirect)' : '')
        if (useShowLog) {
            console.log('[fetchWeb] trying ' + tag + ' ...')
        }

        let { stage, rec, parsed, redirectHint, finalUrl } = await _runStep(step, url, opt, parse, hit, redirect, isDerived, useShowLog)
        attempts.push(rec)

        if (stage === 'done') {
            return finalize(url, parsed, attempts)
        }

        //過程訊息遮罩憑證; adapter自報之message於結果保留原值(adapterContract), 只在印出時遮罩
        if (useShowLog) {
            console.warn('[fetchWeb] ' + tag + ' ' + FAIL_VERB[stage] + ': ' + maskDiagText(rec.message))
        }

        //判為轉址包裝頁者, 後續之Playwright階改以等待轉址方式抓取
        if (redirectHint) {
            redirect = true
        }

        //本階失敗後是否續走, 四個失敗出口一律問同一個地方。
        //收攤時頂層亦帶adapterId(紀錄有才有): 收攤出口由一個增為三個之後,
        //只讀頂層的呼叫端也該知道是哪一個adapter決定的; 階梯耗盡者則無, 最後決定者不是adapter
        if (!_mayEscalate(step, hit, stage, rec.reason)) {
            return finalize(url, { success: false, reason: rec.reason, message: rec.message, adapterId: rec.adapterId, launchCode: rec.launchCode, finalUrl }, attempts)
        }
    }

    //略過位置在計畫尾端者(指定playwright-headed而allowHeaded為false時, 計畫剩adapter階或空):
    //該略過列即為最後一筆, 其reason成為頂層歸因
    flushSkips(plan.length)

    //計畫內各階皆未取得可用內容
    let last = attempts[attempts.length - 1]
    return finalize(url, {
        success: false,
        reason: last?.reason || last?.type || 'unknown',
        message: last?.message || 'all methods exhausted',

        //最後一階為本機啟動問題者, 頂層亦帶其代碼; 前面各階者只在attempts
        launchCode: last?.launchCode,
    }, attempts)
}


export default runPlan
