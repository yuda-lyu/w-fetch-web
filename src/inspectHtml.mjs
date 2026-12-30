import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import ispm from 'wsemi/src/ispm.mjs'
import estimateVisibleText from './estimateVisibleText.mjs'
import dropNonText from './dropNonText.mjs'
import { DETECT_PASS, DETECT_CAPTCHA, DETECT_VERIFY, DETECT_REDIRECT, DETECT_EMPTY, REDIRECT_WAIT_MS } from './constants.mjs'
import { CHALLENGE_RESOURCES } from './challengeResources.mjs'
import { detectorReadMessage, readDetectors, ORIGIN_CUSTOM } from './detectorContract.mjs'
import { getOptStr, getOptArr, getOptBool } from './getOpt.mjs'
import errText from './errText.mjs'
import logText from './logText.mjs'
import getHtmlTitleText from './getHtmlTitleText.mjs'


//載入與轉址interstitial之標題前綴
//
//**以前綴比對, 且只留不綁站台的通用載入詞**——兩者都是修過的:
//
//一、原為子字串比對(includes), 造成跨站誤判: 實測標題「MSNBC 新聞台」被'msn'命中、
//    「Preloading 技術」被'loading'命中。**把B站的正常頁面判成A站的殼頁**是最壞的一種誤判,
//    而且有連鎖效果——判為redirect會使runPlan把後續階改為等待轉址。
//    改前綴後與CHALLENGE_TITLE_PREFIXES一致(真interstitial之標題是「Loading...」而非「Preloading」)
//
//二、原含'msn'與'google news'兩個站台名, 已移除。2026-09-10實抓量測顯示它們不提供任何保護:
//      MSN殼頁          title="MSN"(完全相等) bytes=35786 visible=0 → empty本來就接得住
//      Google News殼頁  title="Google 新聞"(中文) → 'google news'根本認不得; 該站另有<c-wiz規則
//    亦即這兩個條目的淨效果只有MSNBC那種跨站誤判。
//    msn更是被歸錯類: msn.com是SPA不是轉址服務, 判為redirect會讓有頭階空等轉址逾時(實測20秒)
let WRAPPER_TITLES = ['redirecting', 'loading']


//「幾乎無實質內容」之可見文字上限
//
//凡靠字串比對的弱判準皆須搭配本閘門, 否則談論反爬蟲的正常文章一律被誤殺。
//攔阻頁與正常文章在此維度上相距極遠, 故閘門有很大的安全餘裕:
//  攔阻頁     實測典型頁可見文字約64字
//  正常文章   實測13個真實頁面(見 test/tools/probeThreshold.mjs), 判定全部符合預期;
//             其中5個內文同時含captcha與challenge之維基條目, 可見文字為3.0萬至8.7萬,
//             對本閘門有61至174倍餘裕
//
//已知風險帶為「可見文字介於200至500且內文含關鍵字」之頁面: 低於200者另由empty判識攔下,
//高於500者不受弱判準影響。實測樣本中落在該帶者皆不含關鍵字
let SPARSE_VISIBLE_MAX = 500


//判為「空內容」之門檻: HTML夠大但可見文字極少, 即為只有框架未載入內容之頁面
//
//EMPTY_VISIBLE_MAX與extractPageContent.mjs之SHADOW_VISIBLE_THRESHOLD**必須相同**:
//後者決定「可見文字低於多少才啟動Shadow DOM穿透」, 本值決定「低於多少判為空」。
//兩者若不一致即開縫——本值調高時, 中間帶的頁面會被判空而升級, 但下一階同樣不啟動穿透,
//升級後仍是同一份空內容, 白費一階; 本值調低則出現「穿透了卻仍被判空」的頁面。
//此約束由 unit-inspectHtml 之「兩處門檻須一致」鎖住
let EMPTY_VISIBLE_MAX = 200

//HTML位元組數下限: 未達此值者即使可見文字少也可能是正常短頁(如example.com), 不判為空
let EMPTY_HTML_MIN_BYTES = 5000


//反爬蟲攔阻頁之標題前綴
//以前綴而非全等比對: 真實頁面標題常帶尾綴, 實測「Just a moment...」「Just a moment…」
//「Just a moment - 站名」在全等比對下全部漏判, 而漏判之攔阻頁文案長度多超過MIN_CONTENT,
//會被Readability解析成功而當作文章回傳
let CHALLENGE_TITLE_PREFIXES = ['just a moment', 'just a quick check', 'checking your browser', 'attention required']


//反爬蟲挑戰頁專屬之資源位址, 與有頭模式之點擊選擇器共用同一份清單
//(此前兩處各存一份形態不同的複本, 見challengeResources.mjs)


//內容量閘門是否套用於某判識器: 本判斷之唯一擁有者
//
//套用於「內建之弱判準」一種而已, 另兩種都不套:
//  strength='strong'      頁面自我宣告身分(標題前綴、meta標籤), 正常文章不會如此命名自己
//  origin=ORIGIN_CUSTOM   使用端註冊者。閘門是為了保護套件自己對全世界頁面所下的猜測,
//                         而呼叫端是**因為內建漏判了他實際遇到的頁面**才註冊, 語料與關鍵字
//                         都由他掌握; 且本機制的動機情境(內建靠empty兜底的長篇非英語攔阻頁)
//                         依定義就在閘門之上, 套了等於讓機制在唯一動機情境下必然無效。
//                         責任分野與完整理由見detectorContract.mjs檔頭
function _isVolumeGated(d) {
    return d.origin !== ORIGIN_CUSTOM && d.strength !== 'strong'
}


//noscript連同其內容, 未關閉者視為直到結尾
let RE_NOSCRIPT = /<noscript(?=[\s/>])[\s\S]*?(?:<\/noscript\s*>|$)/gi


//列出各meta refresh之延遲秒數; 只計有轉址目標者(只有秒數者為重新整理本頁)
//逐一取出<meta>標籤再各自比對, 故不拘屬性順序; 標籤內一律用[^<>], 處理時間與輸入長度成正比
function _refreshDelays(html) {
    return (html.match(/<meta(?=[\s/])[^<>]*/gi) || [])

        //url=之值須含反斜線與引號以外之字元: 只有引號者是空值, 不是轉址
        .filter((v) => /http-equiv=["']refresh["']/i.test(v) && /url=["']?\\*[^"'\s<>\\]/i.test(v))

        //解不出延遲者以0計
        .map((v) => Number(v.match(/[\s"'/]content\s*=\s*(?:["']\s*)?(\d+)/i)?.[1] || 0))
}


//判定頁面之meta refresh屬何種轉址, 回傳'strong'、'weak'或''(沒有)
//
//  strong  瀏覽器會自行轉走: 不在noscript內, 且延遲不超過套件等待轉址之上限
//  weak    正常頁面也會有: 在noscript內者只對停用script之讀者生效; 在script內者未必會寫出;
//          延遲較長者多為新聞站之定時重新整理。此三者只有頁面幾乎無正文時才是轉址殼頁
//
//原本: 直接比對原文, 且不看延遲
//為何不足: 註解內、noscript內之refresh, 與數分鐘才重新整理一次之文章頁, 皆被判為轉址而整篇抓取失敗
function _judgeRefresh(html) {
    if (_refreshDelays(dropNonText(html).replace(RE_NOSCRIPT, '')).some((v) => v * 1000 <= REDIRECT_WAIT_MS)) {
        return 'strong'
    }
    return _refreshDelays(dropNonText(html, true)).length > 0 ? 'weak' : ''
}


//建立判識用之上下文
//visible之估算須掃過整份HTML, 成本較高, 故改為惰性計算並快取,
//僅在實際用到可見文字之判識器才付出該成本
function _mkCtx(html) {

    let lower = html.toLowerCase()
    let title = getHtmlTitleText(html)
    let visible = null

    return {
        html,
        lower,
        title,
        titleLower: title.toLowerCase(),
        get visible() {
            if (visible === null) {
                visible = estimateVisibleText(html)
            }
            return visible
        },
    }
}


//判識器表, 依序比對, 首個命中者勝出; message可為字串或以上下文產生字串之函數
//
//evidence標明該判識器所依賴之證據形態, 決定它是否適用於合成內容:
//  structural  依賴script來源、class、id或meta標籤。抓取器穿透Shadow DOM或由
//              accessibility snapshot合成內容時, 這些結構一律被剝除, 只剩純文字——
//              證據已不存在, 留著比對只會因「內文剛好提到該字串」而誤判
//  semantic    依賴標題文字、內文文字或內容量。合成內容完整保留title與內文, 判準依然成立,
//              且這是判識合成內容的唯一手段, 不可略過
//
//此欄取代了先前三處「不含<article>」的擋板。那個擋板是為了修合成側的誤判而加,
//卻同時作用在原始側: 真挑戰頁只要含<article>標籤即被放行(實測漏判且parse成功),
//而它只掛在3個判識器上, 同類的其他判識器一個都沒有。
//
//擋板另有一個維度上的錯誤: 它想擋的是「談論反爬蟲的正常文章」, 但用的判準是
//「有沒有<article>標籤」。正確的分野是**內容量**——真攔阻頁可見文字極少(實測約64字),
//正常文章則有整篇正文。
//
//strength標明證據強度, 決定要不要套內容量閘門:
//  weak(預設)  依賴內文出現某個字串。正常文章談論該主題即會命中, **必須**搭配內容量閘門
//  strong      頁面自我宣告其身分——標題前綴比對, 或meta refresh一類的結構事實。
//              正常文章不會這樣命名自己, 故**不**套閘門
//
//先前此欄為anyContent(語意是「要不要套閘門」), 分的不是證據強度而是「例外與否",
//於是標題型的強證據也被閘門擋掉: 實測title為「Just a moment...」之真實Cloudflare挑戰頁,
//只要文案超過500字即漏判(多語系或Enterprise自訂挑戰頁即屬此類)
let DETECTORS = [

    //反爬蟲基礎設施特徵: 靠script來源、class或id判斷, 對合成內容不適用
    {
        type: DETECT_CAPTCHA,
        message: 'DataDome CAPTCHA',
        evidence: 'structural',
        test: (c) => c.lower.includes('captcha-delivery.com'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'PerimeterX challenge',
        evidence: 'structural',
        test: (c) => c.lower.includes('perimeterx'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'Cloudflare challenge',
        evidence: 'structural',
        test: (c) => c.lower.includes('cf-challenge-running'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'Cloudflare/anti-bot challenge',
        evidence: 'semantic',

        //標題前綴比對: 頁面以標題自我宣告身分, 正常文章不會如此命名
        strength: 'strong',
        test: (c) => CHALLENGE_TITLE_PREFIXES.some((t) => c.titleLower.startsWith(t)),
    },
    {

        //挑戰元件之資源位址搭配「幾乎無實質內容」雙條件, 缺一不可。
        //單以資源位址判定會誤殺正常頁面內嵌之Turnstile或hCaptcha表單(登入頁、留言板),
        //而攔阻頁之可見文字極少(實測典型頁約64字), 故以內容量為第二條件區隔。
        //與下方platform wrapper之雙條件同構
        type: DETECT_CAPTCHA,
        message: 'anti-bot challenge resource',
        evidence: 'structural',
        test: (c) => CHALLENGE_RESOURCES.some((v) => c.lower.includes(v)),
    },
    {

        //弱字串判準須搭配「幾乎無實質內容」之閘門, 否則談論反爬蟲的正常文章一律被誤殺
        //(本套件自身的測試fixture即為一例: 其內文寫「contains no captcha wording,
        //no challenge wording」而含有該二字)。真挑戰頁之可見文字極少, 此為兩者之分野。
        //原以c.html.length < 50000為閘門, 但位元組數與「是否為挑戰頁」只是弱相關,
        //短的正常文章一樣落在閘門內
        type: DETECT_CAPTCHA,
        message: 'generic CAPTCHA',
        evidence: 'semantic',
        test: (c) => c.lower.includes('captcha') && c.lower.includes('challenge'),
    },
    {
        type: DETECT_CAPTCHA,
        message: (c) => 'robot challenge: "' + c.title + '"',
        evidence: 'semantic',
        test: (c) => c.titleLower.includes('are you a robot'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'Cloudflare Turnstile',
        evidence: 'structural',
        test: (c) => c.lower.includes('cf-turnstile'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'human verification page',
        evidence: 'semantic',
        test: (c) => c.lower.includes('verify you are human'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'server security block',
        evidence: 'semantic',
        test: (c) => c.lower.includes('blocked by our server') || c.lower.includes('request has been blocked'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'access denied (WAF/CDN block)',
        evidence: 'semantic',

        //標題前綴比對, 與Cloudflare那條同型
        strength: 'strong',
        test: (c) => c.titleLower.startsWith('access denied'),
    },
    {

        //Akamai之攔阻頁: 內文同時含access denied與其CDN網域。
        //兩個條件皆為內文字串, 故仍屬弱證據——談論Akamai攔阻的文章即可能同時含此二者
        type: DETECT_CAPTCHA,
        message: 'access denied (Akamai)',
        evidence: 'semantic',
        test: (c) => c.lower.includes('access denied') && c.lower.includes('edgesuite.net'),
    },
    {
        type: DETECT_CAPTCHA,
        message: 'X/Twitter error page',
        evidence: 'semantic',
        test: (c) => c.lower.includes('something went wrong') && (c.lower.includes('//x.com') || c.lower.includes('//twitter.com')),
    },

    //驗證頁面
    {
        type: DETECT_VERIFY,
        message: 'WeChat verification page',
        evidence: 'structural',

        //**刻意維持weak**。與上方Google News那條的差別在於證據強弱不同:
        //該條有實測數字(真殼頁visible約1822, 超過閘門故必須標strong), 本條沒有——
        //我手上沒有真實微信驗證頁的量測值, 不知道它的可見文字是否超過閘門。
        //在沒有量測的情況下標strong, 是拿「談論該主題的正常長文被誤殺」去換一個未經證實的漏判,
        //屬CLAUDE.md原則五所禁之「未經自己查證即沿用說法」。
        //取得真實頁面量測值後再回頭決定
        test: (c) => c.lower.includes('secitptpage') && c.lower.includes('wx.qq.com'),
    },

    //轉址包裝頁
    {
        type: DETECT_REDIRECT,
        message: 'meta refresh redirect',
        evidence: 'structural',

        //比對的是HTML標籤結構而非內文字串: 正常文章即使談論meta refresh, 其範例碼亦已被轉義,
        //不會命中。strong與weak之分界見_judgeRefresh
        strength: 'strong',
        test: (c) => _judgeRefresh(c.html) === 'strong',
    },
    {
        type: DETECT_REDIRECT,
        message: 'meta refresh redirect',
        evidence: 'structural',

        //刻意維持weak: noscript內者與延遲較長者, 正常文章頁亦有, 須由內容量閘門分辨
        test: (c) => _judgeRefresh(c.html) === 'weak',
    },
    {
        type: DETECT_REDIRECT,
        message: 'Google News wrapper',
        evidence: 'structural',

        //**本條刻意維持weak(受內容量閘門管轄), 那個閘門正是它能只擋殼頁的原因。**
        //
        //2026-09-10實抓三種Google News頁面:
        //  /read/ 真殼頁    visible=0       ← 要擋。閘門(500)不作用, 弱判準照常命中
        //  首頁             visible=724~775 ← 不該擋, 它是listing不是殼頁
        //  /topics/         visible=13359   ← 不該擋, Readability可解析出萬字內容
        //
        //曾有一輪把本條改標strong, 理由是「真殼頁visible約1822, 超過閘門故不會執行」——
        //**那個1822是錯的數字**, 抄自上一輪自己寫的註解而未重量(實際為724/775, 且真殼頁是0)。
        //改標strong後真實/topics/頁由success變成error, 是一次實際迴歸。
        //教訓見CLAUDE_experience.md二之1: 上一輪的自己寫的註解, 這一輪當成事實繼承。
        //
        //判準粒度則保留改進: 比對'<c-wiz'這個**元素起始標記**而非裸字'c-wiz',
        //使談論Google News版面的短文不致誤判(裸字連內文提及都會命中)。真殼頁的c-wiz是HTML元素,
        //文章裡談到它時是純文字, 貼範例碼則已被轉義為&lt;c-wiz
        test: (c) => c.lower.includes('<c-wiz') && c.lower.includes('news.google.com'),
    },

    //轉址與載入interstitial殼頁: 標題含平台或載入關鍵字「且」頁面幾乎無實質內容, 才判定。
    //雙條件缺一不可, 只靠標題前綴會把標題剛好如此開頭的正常頁面誤殺(實測Wikipedia
    //「Loading screen」visible約13k被誤判為轉址頁, 導致整篇抓取失敗), 真interstitial之
    //visible近0。
    //
    //本條**刻意維持weak**: 判準只是標題前綴, 換成strong會讓標題以'loading'開頭的正常長文
    //全被誤殺, 而那正是加閘門要修的東西。
    //殘餘之誤判帶為「visible介於200至500且標題以該些詞開頭」(如標題為「Loading Dock 物流」
    //之小型頁面), 低於200者另由empty攔下, 高於500者不受弱判準影響
    {
        type: DETECT_REDIRECT,
        message: (c) => 'platform wrapper: "' + c.title + '"',
        evidence: 'semantic',
        test: (c) => WRAPPER_TITLES.some((t) => c.titleLower.startsWith(t)),
    },

    //空內容與無實質可見文字
    {
        type: DETECT_EMPTY,
        message: (c) => 'minimal visible text (' + c.visible.length + ' chars in ' + c.html.length + ' bytes HTML)',
        evidence: 'semantic',

        //本身即為內容量判準, 再套閘門為同義反覆
        strength: 'strong',
        test: (c) => c.html.length > EMPTY_HTML_MIN_BYTES && c.visible.length < EMPTY_VISIBLE_MAX,
    },
]


//標記Promise之拒絕已被處理, 避免成為未處理之拒絕(只用於已由ispm判為Promise者)
function _swallow(p) {
    try {
        p.then(() => {}, () => {})
    }
    catch {}
}


/**
 * 由網頁原始HTML檢測頁面是否為有效內容
 *
 * 純粹基於原始HTML結構判斷，不依賴Readability，用於判識CAPTCHA與反爬蟲挑戰頁、驗證頁、
 * 轉址包裝頁、空內容頁，供階梯升級決策使用。
 * 判識器以資料表定義並依序比對，首個命中者勝出；順序本身即語意，調動順序會改變判定結果。
 *
 * contentKind標明待測內容是抓取器取回的原始文件，或由已渲染DOM萃取後合成者。
 * 合成內容之標籤結構已被剝除，故只比對semantic類判識器；預設為'raw'，
 * 亦即未指定時行為與原先一致
 *
 * @param {String} html 輸入網頁HTML字串
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {String} [opt.contentKind='raw'] 輸入內容形態字串，'raw'為原始文件，'synthesized'為合成內容，預設'raw'
 * @param {Array} [opt.detectors=[]] 輸入使用端判識器陣列，排於內建判識器之前故優先命中，其契約以src/detectorContract.mjs為唯一事實來源，預設[]
 * @param {Boolean} [opt.builtin=true] 輸入是否比對內建判識器布林值，預設true。false時只比對opt.detectors所註冊者，供adapter之inspect:false豁免「套件對該站台之通用猜測」而不動呼叫端自己的判準
 * @returns {Object} 回傳檢測結果物件，格式為{pass,type,message}，其中pass為是否通過布林值，type為'pass'、'captcha'、'verify'、'redirect'、'empty'之一，message為說明字串
 * @example
 *
 * import inspectHtml from './src/inspectHtml.mjs'
 *
 * console.log(inspectHtml('<html><head><title>Just a moment</title></head><body></body></html>'))
 * // => { pass: false, type: 'captcha', message: 'Cloudflare/anti-bot challenge' }
 *
 * console.log(inspectHtml('<html><head><title>abc</title></head><body><p>' + 'x'.repeat(300) + '</p></body></html>'))
 * // => { pass: true, type: 'pass', message: 'ok' }
 *
 */
function inspectHtml(html, opt = {}) {

    //check
    if (!isestr(html)) {
        return { pass: false, type: DETECT_EMPTY, message: 'html is required (string)' }
    }

    //合成內容只跑semantic類; 非'synthesized'之值一律視為原始文件, 跑全部判識器
    let isSynth = getOptStr(opt, 'contentKind', 'raw') === 'synthesized'

    //使用端判識器排於內建之前, 與adapter之覆寫順序一致。
    //內建清單之關鍵字全為英文, 中文與其他語系之攔阻頁只能靠呼叫端自行補充——
    //套件的發版次數必然少於安裝方遇到新情況的次數, 故此處提供機制而非追加清單
    //
    //使用端判識器之欄位與陣列由detectorContract讀一次成快照(readDetectors), 讀取拋錯只略過該項並警告,
    //不使本函數(公開匯出)拋錯, 亦不使fetchWeb reject
    let useShowLog = getOptBool(opt, 'useShowLog', true)
    let rd = readDetectors(getOptArr(opt, 'detectors', []))
    let custom = rd.detectors
    if (useShowLog) {
        if (rd.listUnreadable) {
            console.warn('[inspectHtml] ' + detectorReadMessage() + ' — skipped')
        }
        for (let s of rd.skipped) {
            console.warn('[inspectHtml] ' + detectorReadMessage(s.index, s.key) + ' — skipped')
        }
    }

    //builtin=false時只跑使用端註冊者
    //
    //供adapter之inspect:false使用。該宣告的語意是「此站台不做**套件的**通用判識」,
    //它要豁免的是套件對全世界頁面所下的猜測, 不是呼叫端自己下的判準。
    //此前兩者共用一個布林, 於是adapter一宣告豁免, 呼叫端註冊的判識器也一起失效——
    //而detectorContract檔頭明寫「套件保證註冊的判識器一定會被比對」, 該保證當時不成立。
    //兩個不同擁有者共用一個開關, 是CLAUDE_rulebook.md〇「閘門的軸與被閘的軸必須是同一個」所禁。
    //
    //opt.inspect為總開關則不在此列: 它是呼叫端對本次呼叫的明確指示, 兩邊都關是他自己的決定
    let useBuiltin = getOptBool(opt, 'builtin', true)
    let base = useBuiltin ? DETECTORS : []
    let all = custom.length > 0 ? [...custom, ...base] : base

    let c = _mkCtx(html)

    for (let d of all) {
        if (isSynth && d.evidence === 'structural') {
            continue
        }

        //內容量閘門對內建弱判準預設套用(適用範圍見_isVolumeGated)。
        //預設為「套用」而非「不套用」, 是因為只要判準含字串比對, 正常文章談論該主題即會命中,
        //而攔阻頁與談論攔阻的文章之分野正是內容量。先前由各判識器自行決定要不要寫這個條件,
        //結果是17個判識器中只有5個有, 其餘同型者無——實測一篇1000字談反爬蟲的正常文章
        //會被human verification、server security block、PerimeterX三項誤判為攔阻頁
        if (_isVolumeGated(d) && c.visible.length >= SPARSE_VISIBLE_MAX) {
            continue
        }

        //判識器拋錯只略過該項, 不使整次判識失敗——判識器是補充保護, 與adapter之內容來源角色不同,
        //一個使用端判識器寫壞不該讓所有抓取中斷。理由詳見detectorContract.mjs
        let hit = false
        try {
            hit = d.test(c)
        }
        catch (err) {
            if (useShowLog && d.id) {
                console.warn('[inspectHtml] detector ' + d.id + ' error: ' + logText(errText(err)) + ' — skipped')
            }
            continue
        }

        //test須為同步函數
        //原本: test回傳Promise(如async函數)時, Promise物件恆為truthy, 每個頁面都被判為攔阻;
        //      其reject更成為未處理之拒絕, Node預設模式下使整個行程結束
        //現在: 標記該Promise之拒絕已被處理, 略過該項並警告(同test拋錯之處置)
        //安裝方須配合: test改為同步函數; 需要非同步資訊者於註冊前自行取得, 經閉包帶入
        if (ispm(hit)) {
            _swallow(hit)
            if (useShowLog && d.id) {
                console.warn('[inspectHtml] detector ' + d.id + ' error: test must be synchronous — skipped')
            }
            continue
        }

        if (hit) {

            //message為函數時另行呼叫, 拋錯不得使fetchWeb reject; test已判定命中, 保留其判定而以固定退路作訊息
            //(略過該項會使攔阻頁被當文章回傳)
            let message
            try {
                message = isfun(d.message) ? d.message(c) : d.message
            }
            catch (err) {
                if (useShowLog && d.id) {
                    console.warn('[inspectHtml] detector ' + d.id + ' message error: ' + logText(errText(err)))
                }
                message = 'detector ' + (d.id || d.type) + ' matched'
            }

            //message須為字串: 回傳Symbol或無原型物件時, 下游之字串串接與遮罩會拋TypeError而使fetchWeb reject;
            //回傳Promise(如async函數)者同時標記其拒絕已被處理
            if (!isstr(message)) {
                if (ispm(message)) {
                    _swallow(message)
                }
                if (useShowLog && d.id) {
                    console.warn('[inspectHtml] detector ' + d.id + ' message error: message must be a string')
                }
                message = 'detector ' + (d.id || d.type) + ' matched'
            }
            return { pass: false, type: d.type, message }
        }
    }

    return { pass: true, type: DETECT_PASS, message: 'ok' }
}


export { EMPTY_VISIBLE_MAX }
export default inspectHtml
