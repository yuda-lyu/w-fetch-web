# w-fetch-web
A tool for fetch web.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-fetch-web.svg?style=flat)](https://npmjs.org/package/w-fetch-web) 
[![license](https://img.shields.io/npm/l/w-fetch-web.svg?style=flat)](https://npmjs.org/package/w-fetch-web) 
[![npm download](https://img.shields.io/npm/dt/w-fetch-web.svg)](https://npmjs.org/package/w-fetch-web) 
[![npm download](https://img.shields.io/npm/dm/w-fetch-web.svg)](https://npmjs.org/package/w-fetch-web) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-fetch-web.svg)](https://www.jsdelivr.com/package/npm/w-fetch-web)

## 定位
抓取網頁文章並解析標題內文,受阻時升級為瀏覽器抓取之工具

## 何時用 / 不適用
- 適用:給網址取得文章標題與內文純文字(新聞、部落格、SPA頁面)
- 適用:一般請求遇403、挑戰頁或空內容時,自動依序升級為無頭瀏覽器、有頭瀏覽器與Camofox(兩個Playwright階需另安裝Google Chrome,Camofox階需Camoufox執行檔)
- 不適用:下載檔案請用`w-dwload-file`,下載影音串流請用`w-dwload-dlp`
- 不適用:固定公開來源之財經與新聞資料可用`w-dwdata-hub`;要自行操作瀏覽器請用`w-playwright`或`w-screenctl`

## API 一覽
<!-- wpt:api:start files=WFetchWeb.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WFetchWeb.fetchWeb | url, [opt], [opt.method], [opt.allowHeaded], [opt.parse], [opt.adapters], [opt.useDefaultAdapters], [opt.detectors], [opt.inspect], [opt._fetchers], [opt.useShowLog], [opt.maxRetries], [opt.baseDelayMs], [opt.maxDelayMs], [opt.headers] | 抓取網頁文章內容，支援四種抓取方法自動階梯升級 |
| WFetchWeb.fetchWebByCurl | url, [opt], [opt.timeoutMs], [opt.maxRetries], [opt.baseDelayMs], [opt.maxDelayMs], [opt.userAgent], [opt.referer], [opt.acceptLanguage], [opt.headers], [opt.useShowLog] | 使用系統curl抓取網頁原始HTML |
| WFetchWeb.fetchWebByPlaywrightHeadless | url, [opt], [opt.navigationTimeoutMs], [opt.postNavigationWaitMs], [opt.waitForRedirect], [opt.maxRetries], [opt.baseDelayMs], [opt.maxDelayMs], [opt.useShowLog] | 使用Playwright無頭Chrome抓取網頁原始HTML |
| WFetchWeb.fetchWebByPlaywrightHead | url, [opt], [opt.navigationTimeoutMs], [opt.postNavigationWaitMs], [opt.waitForRedirect], [opt.skipVerificationClick], [opt.maxRetries], [opt.baseDelayMs], [opt.maxDelayMs], [opt.useShowLog] | 使用Playwright有頭Chrome抓取網頁原始HTML，含驗證checkbox自動點擊 |
| WFetchWeb.fetchWebByCamofox | url, [opt], [opt.port], [opt.serverStartTimeoutMs], [opt.snapshotRetries], [opt.snapshotWaitMs], [opt.maxRetries], [opt.baseDelayMs], [opt.maxDelayMs], [opt.navigationTimeoutMs], [opt.useShowLog] | 使用Camofox反偵測瀏覽器抓取網頁原始HTML，透過accessibility snapshot取得內容 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-fetch-web
```

Note:
- `fetchWebByCurl` needs `curl` in system PATH.
- `fetchWebByPlaywrightHeadless` and `fetchWebByPlaywrightHead` need **Google Chrome** installed (launched through `w-playwright` with `channel: 'chrome'`).
- `fetchWebByCamofox` spawns the `@askjo/camofox-browser` server as a child process, and needs the Camoufox binaries fetched by that package's postinstall. The server runs on a pinned copy of `playwright-core` that ships with this package (see "Camofox driver" below).

Browser launch (w-playwright):
- 兩個Playwright抓取函數(含`fetchWeb`之`playwright`、`playwright-headed`兩法)一律經自有套件`w-playwright`啟動瀏覽器，本套件不直接依賴`playwright`／`playwright-core`。安裝本套件即經`w-playwright`帶入`playwright-core`，版本由`w-playwright`決定；使用端不需、也不應另裝`playwright`。Camofox階不經此途徑，見下方Camofox driver。
- 只用系統Chrome(`channel: 'chrome'`)，**須自行安裝Google Chrome**。不使用Playwright受管之瀏覽器，故不需`ensureChromium()`，也**不要用`npx playwright install`**(依賴樹中他版被提升時會下載到不同版本之瀏覽器)；離線環境只需安裝Google Chrome(`PLAYWRIGHT_BROWSERS_PATH`只影響受管瀏覽器，本套件用不到)。
- **守門參數與原因**：Windows上Chromium 153起，每啟動一個瀏覽器根行程即以無效密碼替目前使用者呼叫一次`LogonUser`(錯誤密碼次數+1；常見之帳戶原則為10分鐘內10次即鎖住帳號)，而本套件每次嘗試各啟動一次瀏覽器(預設含重試至多6次)。`w-playwright`於每次啟動之命令列恰給一串`--disable-features`(Playwright預設清單＋`AutofillAiWalletPrivatePasses`＋呼叫端自給者)，用以停用該功能；不提供關閉之選項。已實測錯誤密碼次數增量為0之組合(瀏覽器版本、通道、無頭)與未驗證之範圍(含有頭)見`w-playwright`之README〈驗證狀態〉，未列者不視為已證。
- **拒絕啟動之情形**(皆回`status:'error'`、`reason:'playwright-error'`，函數仍不reject；另帶`launchCode`，此類拒絕重試也不會成功，故只嘗試1次)：環境變數`PWDEBUG`為inspector模式之值(含其npm別名，且`w-playwright`載入時之值亦算)、`SELENIUM_REMOTE_URL`有值(兩者會使守門失效)；依賴樹之`playwright-core`版本與`w-playwright`內附表不符；環境變數`W_PLAYWRIGHT_LOGON_GUARD`開啟，且目前使用者之錯誤密碼次數≥1、帳號已鎖或讀不到(非Windows、網域帳號等一律讀不到)。詳見`w-playwright`之README。
- **行為變更**(改經`w-playwright`起)：啟動失敗之`message`改為`w-playwright`之固定詞彙(如`browser launch failed`、`unsupported environment: PWDEBUG`)，不再含Playwright之原錯誤(其內含完整命令列與設定檔路徑)。請以`reason`與`launchCode`(見〈launchCode〉)判斷，勿解析`message`；導航與取內容之失敗訊息不變。

Camofox driver (playwright-core-camofox):
- Camofox階使用本套件自帶之`playwright-core`，以別名依賴`playwright-core-camofox`安裝，版本固定(現為1.63.0)，不隨`w-playwright`升級。原因：Camoufox對多出一個欄位之請求整個拒收，而較新之`playwright-core`會多送其不認得之欄位。安裝本套件即帶入，使用端不需另裝或設定。
- 改用只發生於Camofox server之子行程內，且只及於`@askjo/camofox-browser`與`camoufox-js`所匯入之`playwright-core`：起該行程時以`--import`載入本套件之`src/camofoxDriverHook.mjs`(Node之`module.registerHooks`)。呼叫端之行程、兩個Playwright抓取函數與其他套件皆不受影響；呼叫端已設之`NODE_OPTIONS`原樣傳入且照常生效。
- 該別名未安裝，或名稱、版本不符(如以`overrides`改寫)時，不起server，回`reason:'camofox-not-found'`、`launchCode:'E_NOT_INSTALLED'`，`message`寫明所需與所得之版本；不會改用其他版本。
- 該server以執行本套件之Node.js(`process.execPath`)起動，不需`PATH`內有`node`。執行檔不是`node`者(Electron、打包成單一執行檔)，該檔無法用來執行另一支程式，改用`PATH`內之`node`，故此類環境要用Camofox階者須另裝Node.js；找不到時回`reason:'camofox-error'`、`launchCode:'E_SPAWN'`。
- 自行打包使用端程式者，請保留`node_modules`內之`w-fetch-web`、`playwright-core-camofox`與`@askjo/camofox-browser`(連同其自身之依賴)，並以使用端專案為工作目錄執行：掛鉤檔、驅動與`@askjo/camofox-browser`先由本套件之位置尋找，再由工作目錄(含由該處找到之`w-fetch-web`之位置)尋找；掛鉤檔只用Node內建模組，不需另留其他套件。以pnpm安裝或巢狀安裝者亦可取得，不必另列為使用端之直接依賴。

Parsing (jsdom + Readability):
- 解析(`parse:true`且未命中adapter之`parse`時)以`jsdom`建DOM、交`@mozilla/readability`取出`title`與`content`。安裝本套件即帶入`jsdom`(現為31.x)；Node.js版本須符合其`engines`(`^22.22.2 || ^24.15.0 || >=26`，與30.x相同)。
- 解析只讀已抓回之HTML字串：**不執行頁面之script、不載入任何子資源**(樣式表、`@import`、圖片、iframe、object等)，故不會因解析而對外發出請求，也不會把解析錯誤(如無法解析之CSS)轉印到呼叫端之console。使用端不需、也不應為此另設`jsdom`選項。
- **行為變更**(`jsdom` 30→31起)：判定「隱藏而不納入`content`」依元素之inline `style`(`display:none`、`visibility:hidden`)與`hidden`、`aria-hidden="true"`屬性。`jsdom` 31起inline style之屬性名不分大小寫，`style="DISPLAY:NONE"`現亦視為隱藏(30.x視為可見)，故少數使用此類寫法之頁面，其`content`會少一個被隱藏之區塊；回傳形狀、其餘結果不變。
- **巢狀層數上限**：解析為同步執行，耗時隨元素之巢狀層數快速增加，故超過上限(建DOM後之實際層數256)之頁面不解析，回`parse-error`、`page nesting too deep`。命中adapter之`parse`者、`parse:false`者不受限。

Concurrency:
- `fetchWebByCamofox` binds a **fixed port** (default `19377`) and **must not run concurrently on the same port**. A second concurrent call fails to bind, then mistakes the first call's server for its own; whichever finishes first kills that server, and the other one fails with `camofox-error`. To run several at once, give each call a distinct `port`.
- This also applies to `fetchWeb` in `auto` mode, since its last escalation step is `fetchWebByCamofox`. Methods ①②③ have no such limit.

Camofox server environment (`fetchWebByCamofox`起server時之環境變數):
- **當機回報預設關閉**：`@askjo/camofox-browser`預設開啟當機回報(server當機時把錯誤報告送往其設定之回報端)，本套件起server時一律傳入`CAMOFOX_CRASH_REPORT_ENABLED=false`。只有**呼叫端行程**之環境變數`CAMOFOX_CRASH_REPORT_ENABLED`經`wsemi`之`cbol`判為`true`(去除前後空白後之小寫`true`；`TRUE`、`1`、`yes`皆不算)時才開啟，此時`CAMOFOX_CRASH_REPORT_URL`等相關變數照呼叫端行程所設原樣傳入server。本套件不改寫呼叫端自己之`process.env`。
- **綁定位址預設`127.0.0.1`**：原本不指定而綁全部介面。現在傳入`CAMOFOX_BIND_HOST=127.0.0.1`，連線亦走`127.0.0.1`(不經`localhost`，以免同埠另有他人綁在`::1`時被帶走)；呼叫端行程已設`CAMOFOX_BIND_HOST`者(去除前後空白後非空)以該值傳入，不覆蓋，此時連線主機隨該位址：萬用位址(`0.0.0.0`、`::`、`[::]`)連`localhost`，IPv6位址字面自動加方括號(`::1`連`[::1]`)，其餘(`localhost`、具體IPv4位址、主機名)連該位址本身，使server綁在哪就連哪。
- **單次請求之上限預設60秒**：該server自身對單次請求之上限為環境變數`HANDLER_TIMEOUT_MS`(毫秒)，未設時為30秒，先於本套件等待開分頁之60秒而回錯誤。呼叫端行程未設(或為空白)時，本套件傳入`HANDLER_TIMEOUT_MS=60000`；已設者原樣傳入。
- 該套件之Sentry回報只在環境變數`SENTRY_DSN`有值時啟用；本套件不代設、不清除，呼叫端行程若設了即原樣傳入server。其餘環境變數亦原樣傳入。

#### Functions:
| function | description |
| --- | --- |
| `fetchWeb(url, opt)` | fetch and parse an article, auto escalating through the 4 methods below |
| `fetchWebByCurl(url, opt)` | fetch raw html by system curl |
| `fetchWebByPlaywrightHeadless(url, opt)` | fetch raw html by playwright headless Chrome |
| `fetchWebByPlaywrightHead(url, opt)` | fetch raw html by playwright headed Chrome, with verification checkbox auto click |
| `fetchWebByCamofox(url, opt)` | fetch raw html by Camofox anti-detect browser, through accessibility snapshot |

#### Example for fetchWeb:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-fetch-web/blob/master/g.mjs)]
```alias
import w from 'wsemi'
import wi from 'w-fetch-web'

let test = async () => {

    let url = 'https://example.com/'

    //auto模式, 自動由curl起階梯升級, 並以Readability解析出標題與內文
    let r1 = await wi.fetchWeb(url)
    console.log('auto+parse:', r1.status, r1.method, r1.title, r1.contentLength)
    // => auto+parse: success curl Example Domain 111

    //不解析, 直接取原始HTML
    let r2 = await wi.fetchWeb(url, { parse: false })
    console.log('auto+html:', r2.status, r2.method, r2.html.length)
    // => auto+html: success curl 559

    //指定抓取方法, 並關閉階梯升級過程訊息
    await w.pmSeries(['curl', 'playwright'], async (method) => {
        let r = await wi.fetchWeb(url, { method, useShowLog: false })
        console.log('method=' + method + ':', r.status, r.method, r.contentLength)
        // => method=curl: success curl 111
        // => method=playwright: success playwright-headless 125
    })

    //直接呼叫單一抓取方法, 回傳原始HTML不解析
    let r3 = await wi.fetchWebByCurl(url)
    console.log('byCurl:', r3.status, r3.httpCode, r3.htmlLength, r3.attempts)
    // => byCurl: success 200 559 1

    //失敗時回傳error結果物件, 不會reject
    let r4 = await wi.fetchWeb('abc')
    console.log('invalid:', r4.status, r4.message)
    // => invalid: error invalid url (must be http/https)

}
await test()
    .catch((err) => {
        console.log(err)
    })
```

#### Options for fetchWeb:
| key | type | default | description |
| --- | --- | --- | --- |
| `method` | String | `'auto'` | `'auto'`、`'curl'`、`'playwright'`、`'playwright-headed'`、`'camofox'`。塑形的是「要爬的時候用哪一種爬法」，不影響adapter之`fetch`是否執行 |
| `allowHeaded` | Boolean | `true` | 是否允許階梯升級至Playwright**有頭**階（會在桌面開出可見之瀏覽器視窗）。無人值守之呼叫（子代理、排程）請給`false`：`method:'auto'`之全部計畫（含網域分流）剔除該階、其餘階次序不變，Camofox階照常可升；被剔除之階於`attempts`留一列`status:'skipped'`（見Attempts）。明給`method:'playwright-headed'`而此值為`false`者以禁止為準，不啟動任何瀏覽器，回`status:'error'`、`reason:'headed-not-allowed'`、`attempts`為該略過列；但命中之adapter之`fetch`階照常先行（adapter不是瀏覽器，禁止未被違反）：其成功即回該adapter之成功結果，其宣告`fallback:false`而收攤者回該adapter自報之`reason`且無略過列，失敗而續走者才輪到略過列。`useShowLog:true`時，被剔除之階處印一行`playwright-headed skipped: opt.allowHeaded is false`，`headed`網域之分流說明由「jumping to playwright-headed」改為「jumping to camofox」（`true`或未給時兩者皆維持原文）。須為**真布林**，其他型別（含字串`'false'`）視為未給而採`true`。不影響直接呼叫之`fetchWebByPlaywrightHead` |
| `parse` | Boolean | `true` | 以Readability解析出`title`與`content`，`false`則回傳原始`html` |
| `useShowLog` | Boolean | `true` | 是否顯示過程訊息（階梯升級，及各抓取函數之重試、snapshot重取、驗證點擊訊息） |
| `inspect` | Boolean | `true` | 是否以`inspectHtml`對抓取結果做原始內容判識，關閉後不因判定為挑戰頁或空內容而升級。此為**整次呼叫**之總開關，只想豁免特定站台請改用adapter之`inspect` |
| `adapters` | Array | `[]` | 站台adapter陣列，用於覆寫特定站台之取得、判識與解析方式，形狀為`{id,match,fetch,parse,inspect,fallback}`，使用端註冊者排於內建（gelonghui、bloomberg、msn）之前，同網域以先命中者勝 |
| `useDefaultAdapters` | Boolean | `true` | 是否附加內建adapter清單。`false`時只用`adapters`所給者，可配合對外匯出之`defaultAdapters`陣列自行剔除或重排 |
| `detectors` | Array | `[]` | 判識器陣列，用於補充內建判識器所不涵蓋之攔阻頁形態，形狀為`{type,message,test}`，使用端註冊者優先於內建 |
| `maxRetries` | Integer | `5` | 各抓取方法失敗時之最大重試次數，含初始共執行`maxRetries+1`次 |
| `headers` | Object | 無 | 自訂HTTP標頭，形狀為`{名稱: 值}`，**只作用於curl階**：`method:'auto'`升級後之瀏覽器各階不帶。與本套件預設之標頭同名（不分大小寫）者以此為準。只送往與起點同來源（協定、主機、埠皆同）之各跳，轉址離開該來源後即不再送；由轉址服務之參數提取出之網址、內建msn之內容API皆不帶。名稱限英數、連字號、底線且以英數起頭，值限非空之可列印ASCII；`Host`、`Content-Length`、`Transfer-Encoding`、`Connection`、`TE`、`Trailer`、`Upgrade`、`Expect`、`Accept-Encoding`不可指定。任一項不合，或兩名稱僅大小寫不同時，**整個選項視為未給**（`debug:true`時警告，不含名稱與值）。標頭不出現在curl之命令列與失敗訊息 |

其餘設定會轉傳給實際執行抓取之函數，例如`port`、`userAgent`等，常用者如下：

| key | 適用 | default | description |
| --- | --- | --- | --- |
| `timeoutMs` | curl階 | `15000` | 單次嘗試之總時限毫秒，含全部轉址；不足1000者以1000計，其餘照原值傳給curl |
| `navigationTimeoutMs` | 瀏覽器各階 | `15000` | 頁面導航之最長等待毫秒 |
| `postNavigationWaitMs` | Playwright兩階 | 無頭`3000`、有頭`5000` | 導航後額外等待之毫秒，使以腳本載入之內容來得及出現；等待轉址者於轉址完成後亦等。`0`為不等 |
| `baseDelayMs` | 全部 | `3000` | 重試前等待之基數毫秒，第n次失敗後等待n倍 |
| `maxDelayMs` | 全部 | `15000` | 重試前等待之上限毫秒；小於`baseDelayMs`者每次皆等此值 |

`opt`須為一般物件，只讀其自有屬性；非預期之值（含讀取即拋錯者）視為未給而採預設，整數類收十進位數字字串，`port`限1至65535。`opt.debug`為`true`時以固定詞彙警告被忽略之鍵（可給`opt.funLog`接收；此警告由`debug`控制，不受`useShowLog`影響）。

過程訊息（`useShowLog`）中之網址只留協定、主機、埠與路徑，不含帳密、查詢參數與`#`片段。失敗結果之`url`與`message`（含`attempts`各列）內之網址亦同；該次網址之查詢參數值與密碼（只有帳號者為其帳號）於`message`單獨出現者，與`password`、`token`、`secret`、`api_key`類鍵值，皆以`***`遮罩，主機與路徑保留。不為http(s)之網址只留協定，無法解析者為`(invalid-url)`。成功結果之`url`欄為輸入原樣；`finalUrl`欄不論成敗一律去除帳密，其餘部分不遮。adapter自報之`message`於結果保留原值。

#### Encoding:
curl階取得位元組後依下列次序決定編碼，前者沒有宣告或名稱無法辨認時看下一項，皆無者為UTF-8；`html`為解碼後之字串。瀏覽器各階由瀏覽器自行判定。

1. 檔首之BOM
2. 回應標頭`Content-Type`之`charset`
3. XML宣告之`encoding`（只限以`<?xml`起首者，如訂閱源）
4. `<meta charset>`或`<meta http-equiv="Content-Type">`（只限HTML；沒有回應標頭`Content-Type`者，內容以`<?xml`、`<rss`、`<feed`起首即視為XML而不看，XHTML亦同，與瀏覽器相同）

可用之名稱為Node.js之`TextDecoder`所支援者，含`big5`、`gbk`、`gb18030`、`shift_jis`、`euc-kr`等。標示為UTF-16而內容以單位元組之`<`起首者，不採用該標示。Node.js之`big5`不含香港增補字集（HKSCS），該類字元會成為造字區字元（U+E000至U+F8FF）；須正確取得者改用`fetchWebByPlaywrightHeadless`。

#### Attempts:
`attempts`為各階嘗試之紀錄，`status`有四種（第四種只在`allowHeaded:false`時出現）：

| status | 意義 | 欄位 |
| --- | --- | --- |
| `success` | 取得並解析成功 | `method`、`htmlLength`（**原始HTML長度**，與頂層`contentLength`之正文長度不同） |
| `failed` | 抓取本身失敗 | `method`、`reason`、`message`；瀏覽器或Camofox server於本機起不來者另帶`launchCode` |
| `blocked` | 取得內容但被判識或解析拒絕，或因走到內網而擋下（`reason`為`internal-address`，此後各階不再執行） | `method`、`type`、`reason`、`message` |
| `skipped` | 該階因呼叫端禁止而**未執行**（`allowHeaded:false`之有頭階）；告知呼叫端「這裡本還有一階可升」 | `method`（`'playwright-headed'`）、`reason`（`'headed-not-allowed'`）、`message` |

`skipped`之列出現在該階於階梯中原本之位置，且**只在階梯實際走到該位置時出現**：前一階已成功、或adapter階收攤而未續走者不會有此列。例如`allowHeaded:false`、curl與headless皆被判`captcha`而camofox成功時，`attempts`依序為`curl`（`blocked`）、`playwright-headless`（`blocked`）、`playwright-headed`（`skipped`）、`camofox`（`success`）。

經adapter之`fetch`掛點者其`method`為`'adapter'`，且該筆紀錄另帶`adapterId`；成功結果與於adapter階收攤之失敗結果，頂層亦帶`adapterId`（落回後階梯耗盡者則無，最後決定者不是adapter）。

#### launchCode:
失敗結果有`launchCode`欄時，代表**本機之瀏覽器或Camofox server起不來**，與目標網址無關。無此欄不代表不是本機環境之問題：Camofox server起得來而其瀏覽器起不來者，於開分頁時才失敗，`reason`為`camofox-error`，`message`以`tab creation failed`起首而不帶`launchCode`。但開分頁之請求同時前往目標網址，故須再看其後之文字：

| `message` | 屬何者 |
| --- | --- |
| `tab creation failed: page.goto …`（查不到主機、連線被拒、導航逾時等）、`tab creation failed: SSL certificate error …` | 目標網站，或本機到該站之網路 |
| `tab creation failed: tab create timed out …`；呼叫端行程設`NODE_ENV=production`時之`Internal server error` | 無法由`message`分辨 |
| `tab creation failed: `後為其他文字（含`launch`、`newContext`、`newPage`、`Protocol error`、`spawn`等） | 本機之瀏覽器 |

`attempts`該列與四個抓取函數之失敗結果皆帶；`fetchWeb`頂層只在最後一階為此類失敗時帶。

| launchCode | 對應之`reason` | 意義 |
| --- | --- | --- |
| `E_`起頭之代碼（如`E_ENV`、`E_LAUNCH`） | `playwright-error` | 尚未取得瀏覽器即失敗，值為`w-playwright`之錯誤代碼，讀不到者為`E_LAUNCH`。`E_ENV`、`E_PW_VERSION`、`E_LOGON_GUARD`、`E_BROWSER_MISSING`、`E_ARG`只嘗試1次；其餘照`maxRetries`重試，未安裝Google Chrome者現為`E_LAUNCH`，屬後者 |
| `E_NOT_INSTALLED` | `camofox-not-found` | 未安裝`@askjo/camofox-browser`，或其專用之`playwright-core`未安裝、版本不符(見Camofox driver) |
| `E_SPAWN` | `camofox-error` | Camofox server之行程起不來，或於就緒前即結束（`message`帶離開碼或訊號）；只嘗試1次 |
| `E_START_TIMEOUT` | `camofox-error` | Camofox server未於`serverStartTimeoutMs`內就緒 |

#### url 與 finalUrl:
結果之`url`是**本套件最後實際發出請求的網址**（含轉址參數提取後之目標）；內容若來自HTTP轉址或JS轉址之後的另一個網址，另帶`finalUrl`欄。一句話分辨：**`url`是我要了什麼，`finalUrl`是我拿到了什麼**。`fetchWeb`於兩者相同時不輸出`finalUrl`，故**省略代表與`url`相同**，要取內容之實際來源者請一律寫`finalUrl || url`。`finalUrl`不含帳密，故`url`帶帳密者即使未轉址也會輸出`finalUrl`。

失敗結果之`url`只留協定、主機、埠與路徑，不含查詢參數、`#`片段與帳密。

失敗結果只在因走到內網而擋下（`reason:'internal-address'`）時可能帶`finalUrl`，值為該內網網址（去除帳密，其餘完整）；省略代表該內網網址即為`url`（如轉址服務所帶之目標，其主機名之DNS指向內網）。認可該位址者以`finalUrl || url`再呼叫一次即可取得，但下列兩種情形之`url`不是該內網網址，位址只寫在`message`：
- 轉址服務之參數所帶之目標，其字面即為內網：未發任何請求，`url`為轉址服務之原網址，請自其參數取出目標。
- 內建msn之內容API走到內網：`url`為文章網址。

兩者刻意分開：知識庫類呼叫端以成功結果之`url`對回自己送出的網址、當主鍵，把它改成最終值會拿走那個能力（失敗者請用呼叫時自己持有之網址）；而不給`finalUrl`則使「內容其實來自別站」無從察覺。

判識所致之`blocked`，其`reason`與`type`同值，故呼叫端可一律讀`reason`取得失敗歸因。

#### Reasons:
`reason`為失敗歸因，供呼叫端分辨該重試、告警或修adapter。完整值域（權威定義見`src/constants.mjs`之`REASONS`）：

| reason | 意義 | 重試是否有用 |
| --- | --- | --- |
| `invalid-url` | 網址非字串或非http/https | 否 |
| `invalid-method` | `opt.method`不在支援清單內 | 否 |
| `http-error` | HTTP狀態碼為4xx或5xx（curl與Playwright兩階皆檢核，camofox階取不到狀態碼） | 5xx與429會自動重試，4xx否 |
| `empty-response` | HTTP回應本文過短（curl階） | 否 |
| `curl-error` | curl執行失敗（連線失敗、逾時、查不到主機名等） | 是（已自動重試；轉址超過20次、轉址至http與https以外、網址長到無法作為命令列引數者不重試） |
| `playwright-error` | Playwright啟動、導航或取內容失敗 | 是（已自動重試；確定性之啟動拒絕除外，見〈launchCode〉） |
| `camofox-not-found` | 未安裝`@askjo/camofox-browser`，或其專用之`playwright-core`未安裝、版本不符（`message`寫明是哪一項） | 否，須重新安裝 |
| `camofox-error` | Camofox server啟動、tab建立或snapshot傳輸失敗（含server回報錯誤、內容未能取完），或推導之網址查不到主機名 | 是（已自動重試；server起不來或於就緒前結束者除外，見〈launchCode〉） |
| `camofox-empty` | Camofox取得之snapshot確實無足量內容（已於同一分頁內重取`snapshotRetries`次） | 否 |
| `parse-error` | Readability或adapter之`parse`拋錯或回傳非法結果（含回傳值之欄位讀取拋錯），或頁面巢狀層數超過上限（`page nesting too deep`） | 否 |
| `empty-content` | 解析出之正文未達最低字數 | 否 |
| `adapter-error` | adapter之`match`拋錯，或adapter物件／`opt.adapters`陣列之欄位讀取拋錯（取值器、疊代器；`message`為固定詞彙如`invalid opt.adapters[0].match: must be a readable value`，不附取值器之錯誤文字）。顯性回報，不靜默改用預設解析器；發出請求前即回，`attempts`為空陣列 | 否，須修adapter |
| `adapter-parse-failed` | adapter回`success:false`且未自報`reason` | 否 |
| `adapter-parse-miss` | adapter命中網域但頁面缺少其預期之結構 | 否 |
| `adapter-fetch-error` | adapter之`fetch`拋錯或回傳形狀不合契約（含`status`不是`success`、`error`、`skip`者，與回傳值之欄位讀取拋錯；不落回階梯） | 否，須修adapter |
| `adapter-fetch-skip` | adapter之`fetch`表明此網址不適用，改由階梯抓取 | — |
| `adapter-fetch-miss` | adapter之`fetch`取得回應但形狀不合預期（非JSON、非物件或無正文），與`adapter-parse-miss`對稱 | 否 |
| `fetcher-error` | 抓取器拋錯或回傳形狀不合契約（含回傳值之欄位讀取拋錯） | 否 |
| `internal-address` | 套件自行推導之網址（轉址參數提取、內建msn之內容API）指向內網或保留位址，或呼叫端給定之公開網址轉址至內網（規則見〈位址檢查〉） | 否；認可該位址者以`finalUrl \|\| url`直接呼叫，例外見〈url 與 finalUrl〉 |
| `headed-not-allowed` | `allowHeaded:false`而略過Playwright有頭階；於`attempts`之`skipped`列，且在明給`method:'playwright-headed'`時同為頂層失敗歸因 | 否，改給`allowHeaded:true`或改用其他方法 |
| `captcha` | 判識為CAPTCHA或反爬蟲攔阻頁 | 否，該站需更高階抓取方法 |
| `verify` | 判識為驗證頁 | 否 |
| `redirect` | 判識為轉址包裝頁 | 否 |
| `empty` | 判識為空內容，或解析未取得足量正文；因走到內網而擋下之紀錄亦以此為`type`（其`reason`為`internal-address`） | 否 |
| `unknown` | 無上游歸因可用之退路值 | — |

後四者即`attempts`中`blocked`紀錄之`type`，判識所致者其`reason`與`type`同值。

使用端adapter可於`parse`回傳自訂之`reason`，該值會原樣保留至頂層與`attempts`，不受上表限制。

#### 位址檢查:
規則只有一條：**起點由呼叫端給定且本身在內網者不設限；其餘一律不得走到內網**。四個抓取函數（含單獨呼叫者）皆適用，走到內網者回`reason:'internal-address'`，不重試，`fetchWeb`亦不再升級。

| 起點 | 處置 |
| --- | --- |
| 呼叫端給定，網址為內網位址，或主機名之DNS結果全為內網 | 照常抓取，其後之轉址不設限 |
| 呼叫端給定，其餘 | 照常抓取；其後轉到內網（字面或DNS任一為內網）即擋 |
| 由套件推導之網址：轉址服務之參數所帶之目標（如linkedin、youtube之轉址網址），內建msn之內容API | 一律不得指向內部網路：字面為內網者直接失敗，不發任何請求；DNS結果有任一內網位址，或其後轉到內網者亦擋 |

- 「內網」含：迴路、私有、鏈路本機、共用、測試、群播與其他保留網段（IPv4、IPv6，含內嵌IPv4之IPv6寫法）、單段主機名，以及`.localhost`、`.local`、`.internal`、`.localdomain`、`.intranet`、`.private`、`.corp`、`.home`、`.lan`、`.home.arpa`後綴。
- 例外：主機名之**DNS結果**落在`198.18.0.0/15`（含其IPv4對映之IPv6寫法）者不算內網，因為透明代理之fake-ip模式以該網段回答所有主機名，視為內網會使該環境下之轉址一律被擋。網址直接寫該網段之位址者仍算內網。
- curl階由本套件逐跳處理轉址，每一跳先查主機名再連線，並只連往已檢查之位址；轉址至多20次，只跟隨http與https，`timeoutMs`為含全部轉址之總時限。
- 代理：curl階照環境變數（`http_proxy`、`https_proxy`、`all_proxy`、`no_proxy`）使用代理。設了代理仍先於本機查主機名，查得到者照上表判定；查不到時只判網址字面，名稱交由代理解析，且該次一律經代理而不看`no_proxy`。以`.curlrc`設定代理者，本套件無從得知，請改用環境變數。
- 主機名於本機查不到時：curl階無適用之代理者回`curl-error`、`could not resolve host`；瀏覽器各階（Playwright、Camofox）對推導之網址同樣失敗，對呼叫端給定之網址放行（系統代理環境下本機可能查不到外部名稱）。
- 查詢**逾時**不等於查無此名：curl階對呼叫端給定之網址不因此失敗，改由curl自行查詢（不釘住位址），其後之轉址照公開起點設限；轉址所到與推導之網址逾時者仍為失敗。轉到同一主機名而此時才查得在內網者，該次以`curl-error`、`start host was resolved too late to be checked`失敗並重試，重試時重新判定起點。
- 查不到仍會續行者（curl階有適用之代理，或網址由呼叫端給定），等待查詢至多3秒，且同一次嘗試內同一主機名不再重查；其餘照`timeoutMs`、`navigationTimeoutMs`等待。

#### 已知限制:
- 編碼（curl階）：宣告之編碼與內容不符，或沒有宣告且非UTF-8者，無法辨認之位元組成為U+FFFD（`�`）而仍回報成功；本套件不猜測編碼。要避免者改用瀏覽器各階，或以`detectors`註冊「U+FFFD過多」之判識器，使`auto`升級。
- 位址檢查：瀏覽器各階只能於導航前檢查起點、導航後檢查最終網址；途中經過之轉址與頁面內之子資源請求不檢查。
- 位址檢查：本機查不到名稱而經代理抓取，或查詢逾時而由curl自行查詢時，只能判字面。
- 位址檢查：主機名之DNS結果同時含內網與公開位址者視為公開起點，curl階照常抓取；其後有轉址（含轉到同一主機）者，於curl階亦擋下。瀏覽器各階於導航後之檢查即擋下，不論有無轉址。
- 同一行程大量並行抓取時，名稱查詢共用Node之執行緒池，名額占滿者須排隊而可能逾時；可於啟動行程前以環境變數`UV_THREADPOOL_SIZE`調高。
- 解析後之巢狀超過256層者不解析，回`parse-error`、`page nesting too deep`。版面並不複雜而含大量未關閉之行內標籤（如以`<i/>`書寫之圖示、漏寫`</span>`）者，因解析時層層相套而可能超過。須取得者以`parse:false`取原始`html`，或註冊adapter之`parse`。
- curl階之網址（含轉址目標）以命令列引數傳遞：Windows上約逾3.2萬字元者起不了curl，回`curl-error`（`spawn ENAMETOOLONG`）且不重試。
- Camofox階之`playwright-core`固定於1.63.0，不隨`w-playwright`升級；1.65.0至1.66.1會送出Camoufox（135.0.1）不收之欄位，不可用。1.63.0亦有少數功能如此（指定或變更viewport、錄製畫面等），該階抓取一頁時不會用到。
- Camofox階以同一設定檔重複抓取，而其內已存有localStorage者，開分頁須先還原而較久。本套件等待開分頁至多60秒，並令Camofox server採同一上限（見〈Camofox server environment〉）；機器忙碌而逾60秒者，重試後回`camofox-error`。呼叫端行程自設環境變數`HANDLER_TIMEOUT_MS`者，以較小者為準。
- Camofox階之內容至多取70段（約520萬字），逾者回`camofox-error`、`content not fully retrieved: more than 70 segments`。
- Camofox階於Windows上，每次嘗試結束前另查兩次行程清單以清除遺留之瀏覽器行程，約多2秒。只清除本次server之瀏覽器於終止完成之前所開者；server於終止之前已自行結束（如當機）者，其遺留之瀏覽器行程不清除，須自行結束。Linux、macOS無此清除。

#### Adapters:
adapter用於覆寫特定站台之取得、判識與解析方式，形狀為`{id, match, fetch, parse, inspect, fallback}`。

##### 內建adapter與其組合方式

內建清單為`gelonghui`、`bloomberg`、`msn`三個，以`defaultAdapters`對外匯出（凍結陣列）：

| id | 掛點 | 說明 |
| --- | --- | --- |
| `gelonghui` | `parse` | 由頁面內嵌之SSR state取正文 |
| `bloomberg` | `parse` | 由`__NEXT_DATA__`取正文 |
| `msn` | `fetch` | 文章頁（`/ar-`）與影片頁（`/vi-`，取得逐字稿）為純前端渲染，四階抓取皆取不到正文，改經其內容API取得；`fallback:false`（落回階梯實測成功率為0）、`inspect:false`（內容由API之JSON組成而非爬回的頁面，內建判識對它只可能誤判；呼叫端之`detectors`仍會比對） |

`opt.adapters`排在內建清單**之前**，同網域以先命中者勝出。三種常見組合：

```js
import fetchWeb, { defaultAdapters } from 'w-fetch-web/src/fetchWeb.mjs'

//逐站覆寫: 自己的msn adapter排前面, 內建的msn就不會被用到
await fetchWeb(url, { adapters: [myMsn] })

//整份停用內建清單
await fetchWeb(url, { useDefaultAdapters: false })

//只剔除其中一個
await fetchWeb(url, { useDefaultAdapters: false, adapters: defaultAdapters.filter((a) => a.id !== 'msn') })
```

三個掛點分屬管線的三個階段，**各自獨立，可只註冊其中之一**：

| 掛點 | 階段 | 回答的問題 |
| --- | --- | --- |
| `fetch` | 取得內容 | 這次要不要爬 |
| `inspect` | 內容判識 | 這份內容能不能用 |
| `parse` | 解析為文章 | 怎麼從這份內容取出正文 |


```js
let r = await fetchWeb(url, {
    adapters: [
        {
            id: 'mysite',                                  //必填, 供稽核與錯誤訊息
            match: /^https?:\/\/(?:www\.)?mysite\.com\//,  //必填, RegExp或(url)=>truthy
            parse: (html, url, ctx) => {                   //必填
                let m = html.match(/__NEXT_DATA__[^>]*>(.*?)<\/script>/)
                if (!m) {
                    return { success: false, reason: 'mysite-no-data', message: 'no __NEXT_DATA__' }
                }
                return { success: true, title: 'x', content: JSON.parse(m[1]).body }
            },
            inspect: false,                                //選填, 見下
        },
    ],
})
```

`match`為RegExp時，以所給之原字串與正規化之網址（去前後空白與帳密，協定、主機轉小寫，補雙斜線與結尾斜線，去預設埠）各比對一次，任一命中即算；為函數時收所給之原字串，須自行處理書寫之差異。函數之回傳值會作為`ctx`傳給`parse`（回`true`時`ctx`為`null`）。`parse`回傳`success:false`時可自報`reason`，該值原樣保留至頂層與`attempts`。

`parse`另有**第四個參數`meta`**，形狀為`{requestUrl, finalUrl, httpCode, method, contentKind}`（`httpCode`為抓取器回報之HTTP狀態碼，如curl階之`200`；camofox階取不到，為`undefined`）。它存在的理由是：adapter必須以**請求網址**挑選（抓取前才知道要不要用`fetch`掛點），但內容可能來自轉址後的別站——`navigateWithRedirectWait`更是刻意等到host脫離原host。故套件把「這份內容實際來自哪裡」交給adapter，由知道該站台的人自己判斷，而不是由套件代為猜測。既有的三參數adapter不受影響（JS對多餘參數天生相容）。

**`inspect: false` 的用途**：通用判識會把「內嵌結構化資料但可見文字極少」的頁面判為空內容而升級，於是註冊了adapter、自知如何解析該站台的呼叫端，其adapter根本輪不到被呼叫。此欄使豁免範圍**只限該adapter命中之網址**；`opt.inspect`則是整次呼叫的總開關。

兩者不對稱是刻意的：`opt.inspect=false`位階較高，adapter不能把判識開回來——否則呼叫端就失去一個能一律關閉的總開關。此欄對內建與使用端adapter一視同仁。

adapter的挑選在計畫執行前只做一次（`match`只被呼叫一次，即使階梯升級跨多階）；`match`拋錯時**不發出任何請求**即回報`adapter-error`，`attempts`為空陣列。`opt.adapters`陣列或adapter物件之欄位讀取拋錯（取值器、疊代器；如Proxy或類別getter）同樣回報`adapter-error`，`message`為固定詞彙（`invalid opt.adapters[i].key: must be a readable value`，索引為其在`opt.adapters`之位置，不附取值器之錯誤文字），`useDefaultAdapters:false`時亦然（不會靜默改走預設解析）。

adapter之各欄於挑選時**讀一次成快照**（`id`、`match`、`parse`、`fetch`；命中後再讀`inspect`、`fallback`），其後一律用快照，故「檢核之值」即「使用之值」；函數欄仍以**你的原物件為`this`**呼叫（物件字面量以`this`取其他欄位、類別實例之私有欄位與私有方法照常可用）。於`match`等掛點執行中改寫自身欄位者，改寫不影響本次呼叫。`parse`、`fetch`之回傳值亦同：欄位讀取拋錯回報為`parse-error`、`adapter-fetch-error`，失敗之`message`非字串者轉為字串（數字、`Symbol`）或固定詞彙，一律不使`fetchWeb` reject。完整契約以`src/adapterContract.mjs`為唯一事實來源。

##### `fetch`：取代爬取

呼叫端手上若有更好的取得方式——官方API、內部快取、已登入的session、RSS——可用`fetch`掛點取代爬取，同時仍沿用本套件的判識、重試、歸因與結果形狀：

```js
let r = await fetchWeb(url, {
    adapters: [
        {
            id: 'my-api',
            match: /^https?:\/\/(?:www\.)?mysite\.com\//,
            fetch: async (url, opt, ctx) => {
                let id = url.match(/\/(\d+)$/)?.[1]
                if (!id) {
                    return { status: 'skip' }            //這篇我沒有, 交還給階梯
                }
                let res = await myApi.getArticle(id)
                if (!res.ok) {
                    return { status: 'error', reason: 'my-api-down', message: 'HTTP ' + res.status }
                }
                return { status: 'success', html: res.html }
            },
            fallback: true,                              //選填, 預設true; false表此adapter階以任何方式失敗皆不落回
        },
    ],
})
// => { status: 'success', method: 'adapter', adapterId: 'my-api', title, content, ... }
```

命中時該階插在計畫**最前面**，成功即不動用任何抓取器。結果之`method`為`'adapter'`，並另帶`adapterId`（`method`只說得出「來自某個adapter」，說不出是哪一個）。`adapterId`亦出現在對應的`attempts`紀錄中。

**失敗分三個通道**：

| 回傳 | 處置 | `reason` |
| --- | --- | --- |
| `{status:'error', reason, message}` | 顯性失敗，依`fallback`決定續走階梯或收攤 | 保留你自報的值 |
| `{status:'skip'}` | 此網址不適用，**恆**續走階梯（不受`fallback`拘束） | `adapter-fetch-skip` |
| 拋錯／reject／非物件／`success`卻無`html`字串／`status`缺漏或為其他值 | 契約錯誤，**一律不落回** | `adapter-fetch-error` |

`'skip'`獨立於`fallback`，是因為`match`只看得到網址，而「我的來源有沒有這一篇」常常要查了才知道——那不是失敗，是「我不該被算進來」。契約錯誤不落回則與`match`拋錯同構：呼叫端的程式碼壞了，靜默改用爬蟲會讓他永遠不知道。

**`fallback`管的是整個adapter階，不只`fetch`**（只對具`fetch`掛點的adapter有意義：沒有`fetch`就沒有adapter階，只有`parse`的adapter其解析失敗恆續走階梯）。受它管的失敗出口有三個：`fetch`回傳失敗、`fetch`成功但被判識擋下、`fetch`成功但解析未取得足量正文。`fallback:false`時三者皆收攤，`reason`即該出口之歸因（判識型別、`empty-content`、`parse-error`或你在`parse`自報的值），頂層另帶`adapterId`；未宣告時三者皆落回階梯。另有第四個出口——因走到內網而擋下（見〈位址檢查〉）——不分階一律收攤，不受`fallback`拘束；呼叫端給定之網址，adapter之`fetch`所報之`finalUrl`不在此限（走到哪裡由你的程式決定）。宣告`fallback:false`說的是「對這個站台，爬蟲拿不到」，這句話不因失敗發生在哪一段而改變。

去留依**出口**判斷，不依`reason`字串：你在`fetch`或`parse`自報的`reason`不會改變去留。只有`adapter-fetch-error`與`adapter-fetch-skip`是保留名，在`fetch`出口自報它們即得其登記語意（前者恆收攤、後者恆續走）。

**`opt.method`不影響`fetch`是否執行**。兩者回答的是不同問題：`opt.method`是「要爬的時候用哪一種爬法」，`fetch`是「這次要不要爬」；`method`指定的那一階就是`fetch`失敗後的落回對象。

`fetch`取得的內容**照常經過判識**（判識問的是「這份內容能不能用」，與內容從哪來無關）；不需要判識時以同一個adapter的`inspect: false`表達，不必另設旗標。

#### Detectors:
內建判識器之關鍵字全為英文。非英語之攔阻頁（如簡體中文之「正在进行安全检测」）內建一個都不認得，唯一的兜底是「可見文字過少」，而攔阻頁文案一長即失效——該頁會被當成一篇標題為「安全验证」的文章正常回傳，呼叫端無任何欄位可據以察覺。

套件的發版次數必然少於安裝方遇到新情況的次數，故此處提供註冊機制而非持續追加清單：

```js
let r = await fetchWeb(url, {
    detectors: [
        {
            id: 'cn-sec',                                        //選填, 供錯誤訊息辨識
            type: 'captcha',                                     //必填, 須為captcha/verify/redirect/empty之一
            message: '中文攔阻頁',                                //必填, 字串或(ctx)=>字串
            test: (c) => c.lower.includes('正在进行安全检测'),     //必填, (ctx)=>布林
        },
    ],
})
```

`test`收到的`ctx`為`{html, lower, title, titleLower, visible}`，其中`visible`為估算之可見文字且為惰性計算。命中者使該階判為`blocked`，`type`與`message`即所註冊者，`auto`模式據此升級至下一階。

須知的四點：

- **註冊者一定會被比對**。內建之弱判準受一道「內容量閘門」保護（可見文字過多即不比對，以免談論反爬蟲的正常長文被誤殺），該閘門**不套用於**使用端判識器——否則長篇攔阻頁這個唯一動機情境正好落在閘門之上，註冊了也不會生效。相對地，**判準之精確度由呼叫端負責**：請取攔阻頁專屬之字串，不要用該站正常文章也會出現的詞。
- **`evidence`選填**。判準若依賴script來源、class、id或meta標籤，標`evidence:'structural'`；Camofox階之內容由accessibility snapshot合成，結構已被剝除，標記後該階即不比對此判識器。未標時視為`'semantic'`。
- **不合契約者略過，拋錯只略過該項**。判識器是補充保護，一個寫壞不會使整次抓取失敗（與adapter刻意不同：adapter是內容來源，`match`拋錯會顯性回報`adapter-error`）。「拋錯」含`test`、`message`函數之執行拋錯，以及判識器物件之欄位、`opt.detectors`陣列之索引讀取拋錯（取值器、Proxy；判識器只以索引逐項讀取，不使用疊代器）：只略過該項，其餘判識器照常運作；`useShowLog`開啟時以警告指出索引與欄位（如`invalid opt.detectors[1].test: must be a readable value — skipped`）。各欄讀一次成快照，`message`、`test`以你的原物件為`this`呼叫。
- **`test`須為同步函數，`message`須回傳字串**。`test`回傳Promise者（如`async`函數）略過該項並警告（原本Promise恆為truthy，每個頁面都被判為攔阻，其reject更成為未處理之拒絕）；需要非同步資訊者於註冊前取得、經閉包帶入。`message`函數回傳非字串者，仍依`test`之判定擋下，訊息改用`detector <id> matched`。

完整契約以`src/detectorContract.mjs`為唯一事實來源。`opt.inspect=false`會一併關閉內建與使用端判識器。

#### Result of fetchWeb:
```alias
//parse=true, 成功
{
    status: 'success',
    url: 'https://example.com/',
    method: 'curl',
    fetchedAt: '2026-08-06 23:38:10',
    attempts: [{ method: 'curl', status: 'success', htmlLength: 559 }],
    title: 'Example Domain',
    content: 'This domain is for use in documentation examples without needing permission. ...',
    contentLength: 111,
}

//parse=false, 成功
{
    status: 'success',
    url: 'https://example.com/',
    method: 'curl',
    fetchedAt: '2026-08-06 23:38:10',
    attempts: [{ method: 'curl', status: 'success', htmlLength: 559 }],
    html: '<!doctype html><html lang="en"><head><title>Example Domain</title><lin ...',
}

//失敗, 本套件各函數皆不reject
{
    status: 'error',
    url: 'abc',
    message: 'invalid url (must be http/https)',
    fetchedAt: '2026-08-06 23:38:10',
    attempts: [],
}
```

## 用法

下例以本機示範頁展示,指定`curl`法(需系統有`curl`);實際使用時直接給目標網址,`method`未給時為`auto`.

```alias
import http from 'http'
import fetchWeb from 'w-fetch-web/src/fetchWeb.mjs'

//示範用之本機文章頁
let body = '<p>這是一段示範內文,用來讓解析器取得足量之正文內容。</p>'.repeat(10)
let srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(`<html><head><title>示範文章</title></head><body><article><h1>示範文章</h1>${body}</article></body></html>`)
})
await new Promise((resolve) => srv.listen(8080, '127.0.0.1', resolve))

//本函數不會reject, 以status判斷成敗
let r = await fetchWeb('http://127.0.0.1:8080/', { method: 'curl' })
console.log(r.status, r.method, r.title)
// => success curl 示範文章

srv.close()
```

## Breaking changes

### 晚於1.0.109

| 項目 | 原本 | 現在 | 安裝方須配合 |
|---|---|---|---|
| 標題含`<`者（判識用之標題、內建彭博與格隆匯解析之`title`） | 只取到第一個`<`之前 | 取到`</title>`為止，其間之`<`與標籤字樣照留為文字，與瀏覽器相同；沒有結束標籤者不變 | 以標題比對新舊者，含`<`之標題會不同 |
| 沒有回應標頭`Content-Type`，而內容以`<?xml`、`<rss`、`<feed`起首者之編碼 | 內文有`<meta charset>`字樣即以其解碼 | 不看`<meta>`：依BOM、XML宣告，皆無者為UTF-8（見〈Encoding〉） | 要以他種編碼提供者，於`Content-Type`或XML宣告標示 |
| 提取轉址目標後再抓取，與內部改寫選項後轉交時，所帶之`opt` | 含符號鍵與不可列舉之鍵；讀取即拋錯之鍵略過 | 只帶可列舉之字串鍵；讀取即拋錯之鍵照帶，讀取時拋錯。本套件自己之選項不受影響（讀取拋錯者仍視為未給） | 要傳到adapter之`fetch`之自訂選項，以可列舉之字串鍵給；於`fetch`內自行展開所收之`opt`者，不給讀取即拋錯之鍵 |
| 抓取結束時瀏覽器關不掉（`playwright`、`playwright-headed`） | 一直等待，不交回結果 | 10秒內關不掉者結束其行程，照常交回已取得之內容或原本之失敗 | 不需改動 |

### 晚於1.0.108

| 項目 | 原本 | 現在 | 安裝方須配合 |
|---|---|---|---|
| 失敗結果之`url` | 輸入原樣，含帳密、查詢參數與`#`片段 | 只留協定、主機、埠與路徑；不為http(s)者只留協定，無法解析者為`(invalid-url)`。沒有查詢參數、片段與帳密者不變 | 要完整網址者用呼叫時自己持有之網址；不以失敗結果之`url`當鍵 |
| 失敗結果之`message`與`attempts` | 只遮帳密與`token`類鍵值，其餘查詢參數照列 | 其內之網址同上；該次網址之查詢值與密碼（只有帳號者為其帳號）單獨出現者亦以`***`遮罩 | 以`message`內之完整網址比對者改以主機與路徑比對 |
| 失敗結果之`finalUrl`（`reason:'internal-address'`） | 與`url`相同時省略 | 與輸出之`url`相同時省略；目標帶查詢參數者一律帶`finalUrl` | 無；照舊以`finalUrl \|\| url`再呼叫 |
| Camofox階之文字跳脫 | `\"`、`\\`、`\n`等照原樣留在文字內；圖片與選項之名稱含雙引號者只取到第一個雙引號之前，末尾留下`\` | 還原為原字元，取得完整名稱 | 自行還原者移除該段 |
| Camofox階之段落與清單項 | 外層引號留在文字內 | 去除，與其他角色相同 | 自行去除者移除該段 |
| 屬性值含`>`之標籤（判識用之可見文字、內建格隆匯解析） | 屬性值之後段混入文字 | 整個標籤去除 | 無 |

成功結果之`url`、`finalUrl`不變。

### 晚於1.0.107

| 項目 | 原本 | 現在 | 安裝方須配合 |
|---|---|---|---|
| curl階之編碼 | 一律以UTF-8解讀，Big5、GBK、Shift_JIS等頁面得到亂碼而仍回`success` | 依BOM、回應標頭、XML宣告、`<meta>`決定編碼（見〈Encoding〉）；檔首之BOM不留在`html` | 自行把亂碼重新解讀者移除該段；置換`_execCurl`之測試替身，`stdout`可為字串或`Buffer` |
| adapter之`fetch`回傳`status`不是`success`、`error`、`skip`者 | 當成失敗而改用爬蟲 | `adapter-fetch-error`，停止 | 修正`status`；要交還給階梯者回`{ status: 'skip' }` |
| 由套件推導之網址 | — | 一律不得指向內部網路（見〈位址檢查〉） | 無 |
| 網址之書寫與站台規則 | 前後有空白、協定或主機大寫、省略雙斜線、帶帳密等書寫對不上站台規則，改走一般流程 | 以正規化之網址比對，與一般書寫同結果；以RegExp登記之adapter另以原字串比對一次 | adapter之RegExp刻意排除上述書寫者，改用函數式`match` |
| 轉址服務所帶目標之解碼 | 解碼兩次，目標網址自身之`%26`、`%23`、`%2F`被解開而抓到另一個網址 | 只解一次；解一次後仍不是絕對網址而再解一次才是者才解第二次 | 無 |
| 等待轉址（`waitForRedirect`）時之`postNavigationWaitMs` | 不作用 | 轉址完成後仍等該時間，未給者用該階之預設（無頭3000、有頭5000毫秒） | 不需要等待者給`postNavigationWaitMs: 0` |
| curl階之`timeoutMs` | 進位到整秒（1200以2000計），實際等待長於所給 | 照原值；不足1000者仍以1000計 | 無 |
| Shadow DOM穿透所得之內容 | 與子元素並列之文字遺失；段落之間沒有分隔；script、style之文字混入 | 全部文字依區塊換行；插槽取放入之內容且只取一次；script、style、noscript、svg不取 | 以內容比對新舊者，同一頁之內容會不同 |
| Camofox server於就緒前結束 | 等到`serverStartTimeoutMs`才回`E_START_TIMEOUT`，並重試 | 立即回`camofox-error`、`E_SPAWN`，`message`帶離開碼或訊號，不重試；行程起不來者亦不重試 | 以`E_START_TIMEOUT`判斷者一併看`E_SPAWN` |
| Camofox server所用之Node.js | `PATH`內之`node` | 執行本套件之Node.js；執行檔不是`node`者（Electron、單一執行檔）仍用`PATH`內之`node` | 為此把`node`加入`PATH`者可移除 |
| Camofox階之內容是否足量 | 依server自報之字數 | 依實際取得之內容 | 無 |
| Camofox階之文字引號 | 開頭與結尾之引號各自去除，`He said "yes"`少一個引號 | 整段由一對同種引號包住時才去除 | 無 |
| 內建格隆匯解析之反轉義 | 只處理換行、雙引號、反斜線與`\u`碼 | 依JSON字串之全部跳脫，標籤之斜線亦跳脫者照樣去除 | 無 |
| 判識用之可見文字 | 註解、`<script>`、`<style>`與屬性值內之`<body>`字樣亦當成起點或結尾 | 不計 | 無 |
| 過程訊息中之網址 | 帳密與`token`類參數遮罩，其餘參數照列 | 只留協定、主機、埠與路徑 | 要記錄完整網址者用呼叫時自己持有之網址，或成功結果之`url`、`finalUrl` |

另新增`baseDelayMs`、`maxDelayMs`（見〈Options for fetchWeb〉），未給者與原本相同。

### 晚於1.0.104

| 項目 | 原本 | 現在 | 安裝方須配合 |
|---|---|---|---|
| Camofox階之大頁面（snapshot逾80,000字） | 只取得開頭約74,800字、一列英文提示與末尾5,000字，仍回`success` | 逐段取完並拼回全文；未能取完者回`camofox-error`（可重試），`message`含`content not fully retrieved` | `snapshot`、`html`、`content`不再有80,000字之上限，有長度限制者自行截斷；`snapshotChars`之意義不變（全文字數） |
| Camofox階等待開分頁 | 至多15秒，機器忙碌時每次皆逾時 | 至多60秒；單次嘗試之總時限不超過放寬前各步上限之和，用盡者不再送請求而回`camofox-error`（可重試） | 無 |
| Camofox server單次請求之上限 | 隨`@askjo/camofox-browser`預設30秒 | 本套件起server時傳`HANDLER_TIMEOUT_MS=60000`；呼叫端行程已設者原樣傳入 | 無；要維持30秒者，於呼叫端行程設`HANDLER_TIMEOUT_MS=30000` |
| `camofox-empty`之重試 | 依`maxRetries`重試，預設共嘗試6次 | 只嘗試1次 | 須再試者自行再次呼叫，或調高`snapshotRetries`、`snapshotWaitMs` |
| Camofox server對snapshot之請求回錯誤或非JSON | `camofox-empty` | `camofox-error`（可重試）；最後一次未取得而先前只得不足量內容者亦同 | 以`reason`分支者留意 |

### 晚於1.0.102

| 項目 | 原本 | 現在 | 安裝方須配合 |
|---|---|---|---|
| Camofox階所用之`playwright-core` | 依賴樹中由`w-playwright`決定之版本；其為1.65.0至1.66.1時，該階每次皆於開分頁或取snapshot時失敗（`camofox-error`） | 本套件自帶之固定版本（別名`playwright-core-camofox`，現為1.63.0），只於Camofox server之行程內改用 | 無；曾為此以`overrides`釘住`playwright-core`者可移除 |
| `camofox-not-found`（`E_NOT_INSTALLED`）之範圍 | 只代表未安裝`@askjo/camofox-browser` | 另含專用之`playwright-core`未安裝或版本不符，此時不起server | 以`overrides`或去重工具改寫`playwright-core-camofox`之版本者，請排除該項 |
| 轉址服務網址所帶之目標為內網 | 改以原網址走一般流程 | `internal-address`，`attempts`為空陣列，不發任何請求 | 認可該目標者，自行取出目標網址直接呼叫 |
| 呼叫端給定之公開網址轉到內網 | 照常取回內容 | `internal-address`，帶`finalUrl` | 認可該位址者，以`finalUrl`再呼叫一次；或直接以內網網址為起點 |
| 轉址服務所帶之目標，其主機名之DNS指向內網 | 照常抓取 | `internal-address`；`url`即為該目標，`finalUrl`與其相同時省略 | 認可該目標者，以`finalUrl \|\| url`再呼叫一次 |
| 推導之抓取轉到內網而回4xx、5xx | `http-error`，續走其餘各階 | `internal-address`，不續走 | 無 |
| 判為內網之範圍 | 主要之IPv4、IPv6私有網段與`.localhost`、`.local`、`.internal`、`.localdomain` | 增加保留、測試、群播網段、內嵌IPv4之各種IPv6寫法、尾端帶點之主機名，與`.intranet`、`.private`、`.corp`、`.home`、`.lan`、`.home.arpa`（清單與`198.18.0.0/15`之例外見〈位址檢查〉） | 無 |
| curl階之轉址 | curl自行跟隨，至多50次，協定不限 | 本套件逐跳處理，至多20次，只跟隨http、https；其餘回`curl-error`且不重試 | 無 |
| curl階之代理 | 環境變數與`.curlrc`皆可 | 只認環境變數；以`.curlrc`設定者，主機名於本機查不到時即失敗 | 改用`http_proxy`、`https_proxy`或`all_proxy` |
| curl階之網址 | 原字串交給curl：方括號、大括號被展開成多個網址，含空白或非ASCII者失敗 | 以`new URL()`正規化後發一個請求；有轉址時`finalUrl`為正規化網址，無轉址時為輸入原樣，故`fetchWeb`不再只因正規化（如補上結尾斜線）而輸出`finalUrl` | 以`finalUrl`取正規化網址者改為自行正規化`url` |
| `finalUrl`之帳密 | 網址帶帳密者，依curl版本可能含帳密 | 一律去除；`url`帶帳密者即使未轉址亦輸出`finalUrl` | 需要帳密者自`url`取得；以有無`finalUrl`判斷轉址者，帶帳密之網址改為自行比對 |
| curl階失敗結果之`httpCode` | 本次未收到最終回應者，帶先前嘗試之狀態碼 | 帶最近一次收到之狀態碼，含轉址之3xx；從未收到者才沒有 | 無 |
| 標題（內建格隆匯、Bloomberg） | 自最後一個連字號截斷（`US-China …`得`US`）；帶屬性之`<title>`得空字串；實體不還原 | 有兩側空白之連字號（`標題 - 站名`）者自最後一個截斷；沒有者只在結尾為`-站名`（連字號後可有空白）時剝除。實體還原，連續空白收成一格 | 以標題為鍵者，同一篇之標題可能與先前不同 |
| 判識用之標題（含自訂判識器收到之`title`、`titleLower`） | 帶屬性之`<title>`視為沒有標題；實體不還原，空白照留；註解、`<script>`、`<svg>`內之`<title>`亦取 | 帶屬性者照取；實體還原，連續空白收成一格；略過註解、`<script>`、`<style>`、`<svg>`內者 | 標題帶屬性或以實體書寫之攔阻頁現判為`captcha`；自訂判識器改以還原後之文字比對 |
| 內建格隆匯之內文 | 具名實體成為空白，數字實體留原文 | 還原為原字元 | 無 |
| 判識器之`visible` | 具名實體成為空白，數字實體照原文計字；未關閉之`<script>`、`<style>`其內容計入；`<body>`內為空者改計整份文件之文字 | 還原為原字元後計字；未關閉者視為直到結尾，不計入；`<body>`內為空者為空字串；零寬空白、軟連字號等不佔版面之字元不計 | 以`visible`比對者改以原字元比對，其中不含格式字元 |
| meta refresh之判識 | `content`在`http-equiv`之前者不認得；其餘一律判為`redirect`，含註解內、`<noscript>`內者與數分鐘才重新整理一次者 | 屬性順序不拘；註解內者不計；`<noscript>`內、`<script>`字串內者與延遲超過10秒者，只在頁面幾乎無正文時才判為`redirect` | 有正文而帶後三種寫法之文章頁，由`redirect`變為通過；要視為轉址者以`detectors`註冊 |
| 巢狀極深之頁面 | 解析並長時間占住行程 | `parse-error`、`page nesting too deep` | 須取得者以`parse:false`取原始`html`，或註冊adapter之`parse` |
| 確定性之瀏覽器啟動拒絕（如`PWDEBUG`） | 照`maxRetries`重試 | 只嘗試1次，帶`launchCode` | 以`message`字樣判斷啟動問題者改讀`launchCode`；Camofox之`tab creation failed`仍須看`message`（見〈launchCode〉） |
| 隱藏之判定（`jsdom` 31起） | `style="DISPLAY:NONE"`視為可見 | 屬性名不分大小寫，視為隱藏，不納入`content` | 無 |

### 晚於1.0.81

1.0.81之後（需`wsemi`^1.9.102）。以下為呼叫端可觀察之改變與需配合事項：

| 項目 | 原本 | 現在 | 安裝方須配合 |
|---|---|---|---|
| `opt`之讀取（改經`wsemi`之`getOptReader`） | 讀得到繼承鍵與類別實例之屬性；取值器拋錯使函數reject；整數類收`'0x10'`等；`port:70000`照收 | `opt`須為一般物件且只讀自有屬性；讀取拋錯、非預期之值視為未給；整數類只收十進位寫法；`port`超出1至65535改用19377；`inspectHtml`之各選項同 | 以類別實例或原型鏈帶選項者改傳一般物件 |
| 網址非字串時之結果`url`欄 | `String(url)`（`null`為`'null'`；`Object.create(null)`使函數reject） | 以`wsemi`之`cstr`轉換：字串、數字（含`BigInt`、`Symbol`）轉為字串，`null`、`undefined`、`NaN`、布林、物件（含`URL`物件）為`''`，一律不reject | 以`url`欄對回輸入者勿依賴`'null'`等字樣 |
| 失敗`message`與過程訊息 | 原樣輸出（curl錯誤含整行命令） | 網址帳密與`password`、`token`、`secret`、`api_key`類鍵值改為`***` | 勿以含憑證之字串比對`message` |
| 例外值之訊息 | `err.message \|\| String(err)` | `message`為空之`Error`由`'Error'`改`'unknown error'`；拋出非Error之物件者改為其JSON表示 | 以`message`字串判斷者改讀`reason` |
| `useShowLog:false` | 只關階梯升級訊息 | 亦關各抓取函數之重試、snapshot重取、驗證點擊訊息 | 需要該些訊息者勿關 |
| Camofox之清理與就緒等待 | Windows `taskkill`未隱藏視窗；Linux／macOS對行程群組送`SIGTERM`；就緒探測卡住時最多多等15秒；`node`起不來時呼叫端行程崩潰 | 經`wsemi`之`execProcessKillPid`（Windows隱藏視窗；Linux／macOS依父子關係逐一`SIGKILL`）；到`serverStartTimeoutMs`即回；起不來時回`camofox-error` | 依賴server收`SIGTERM`自行收尾者需知悉；Linux／macOS上server先行結束而遺留之子行程不在清理範圍 |
| `opt.method`為原型鍵名（`'constructor'`等） | 函數reject | 回`invalid-method` | 無 |
| 判識器`message`函數拋錯 | 函數reject | 仍依`test`之判定擋下，`message`為`'detector <id> matched'` | 無 |
| 合成之`html`（camofox、Shadow DOM穿透、msn重組） | 引號、撇號、重音符原樣（msn另轉雙引號） | 轉為`&quot;`、`&apos;`、`&grave;`；解析出之`title`、`content`不變 | 以原文字面比對`html`之自訂判識器（如`you're`）改比對實體；`visible`已還原實體，照原文字面比對即可 |
| `fetchedAt`（`fetchWeb`） | 系統時鐘年份超過9999時完整輸出 | 年份超出0000至9999時為`''`（`wsemi`之`now2str`行為） | 無（正常時鐘不受影響） |
| 內建格隆匯解析之反轉義 | 字面之反斜線加`n`被解成反斜線加換行 | 依單次掃描反轉義 | 無 |
| Camofox當機回報 | 隨`@askjo/camofox-browser`預設開啟 | 本套件起server時傳`CAMOFOX_CRASH_REPORT_ENABLED=false`；僅呼叫端行程之同名環境變數經`wsemi`之`cbol`判為`true`時才開啟 | 要保留當機回報（含自架之`CAMOFOX_CRASH_REPORT_URL`）者，於呼叫端行程設`CAMOFOX_CRASH_REPORT_ENABLED=true` |
| Camofox server之綁定位址 | 不指定，綁全部介面 | 預設`127.0.0.1`，連線亦走`127.0.0.1`；呼叫端行程已設`CAMOFOX_BIND_HOST`者以該值傳入，連線主機隨之（萬用位址連`localhost`、IPv6字面加方括號、其餘連該位址） | 要自遠端連該server者，於呼叫端行程設`CAMOFOX_BIND_HOST` |
| adapter物件或`opt.adapters`陣列之欄位讀取拋錯 | 函數reject（`useDefaultAdapters:false`時陣列讀取拋錯則被視為空陣列，靜默改走預設解析） | `reason:'adapter-error'`，`message`為固定詞彙，`attempts`為空陣列，不發出請求 | 修正adapter（取值器、Proxy、疊代器須能安全讀取） |
| adapter欄位之讀取時點 | 檢核、挑選、取用各處各讀一次 | 挑選時各欄讀一次成快照（命中後再讀`inspect`、`fallback`），其後只用快照；函數欄仍以原物件為`this`呼叫 | 於掛點執行中改寫自身欄位（如`match`內改寫`parse`）者，改寫不再影響本次呼叫 |
| 判識器之欄位、陣列讀取拋錯，與`this` | 函數reject；`message`、`test`以本套件正規化後之複本為`this`（取不到類別私有欄位） | 略過該項（`useShowLog`開啟時警告指出索引與欄位），其餘判識器照常；`message`、`test`以使用端原物件為`this` | 無 |
| 判識器`message`函數回傳非字串（`Symbol`、無原型物件、Promise等） | 函數reject | 仍依`test`之判定擋下，`message`為`'detector <id> matched'` | 無 |
| 判識器`test`回傳Promise（如`async`函數） | 恆判為攔阻（Promise恆為truthy），其reject成為未處理之拒絕 | 略過該項並警告，不成為未處理之拒絕 | `test`改為同步函數；需非同步資訊者於註冊前取得、經閉包帶入 |
| `parse`、`fetch`或抓取器之回傳值欄位讀取拋錯 | 函數reject | 分別回報為`parse-error`、`adapter-fetch-error`、`fetcher-error`（`adapter-fetch-error`不落回階梯） | 無 |
| 抓取器失敗結果之`message`非字串 | 原樣輸出，或於字串串接處使函數reject | 數字、`Symbol`轉為字串，其餘改為固定詞彙（`<前綴>returned non-string message`）；未給與`null`維持原樣 | 以非字串`message`傳資料者改用`reason` |
| `parse`之`meta.httpCode` | 恆為`undefined`（抓取層未帶出） | 為抓取器回報之HTTP狀態碼 | 無（既有三參數adapter不受影響） |

## Tests

`npm test` 預設**不啟動**已安裝之 Google Chrome／Microsoft Edge（Windows 上每啟動一次安裝版或完整版 Chromium 瀏覽器即累積一次錯誤密碼登入，短時間內次數過多會鎖住帳號）。需瀏覽器之案例改以 Playwright 受管之 headless shell 執行（未安裝時由 `w-playwright` 之 `ensureChromium()` 下載一次），有頭抓取器之案例亦同（不開視窗）。測試中任何試圖啟動安裝版或完整版瀏覽器者，該次執行即失敗（`test/tools/browserGuard.mjs`）。

要以安裝版 Google Chrome 驗證時，以環境變數明示開啟（只認 `1`）：

| 環境變數 | 作用 |
|---|---|
| `WFETCHWEB_REAL_CHROME=1` | 需瀏覽器之無頭案例改用安裝版 Google Chrome；本機沒有 Chrome 時略過 |
| `WFETCHWEB_REAL_CHROME_HEADED=1` | 須與上者同時設定：有頭抓取器之案例改以安裝版 Chrome 有頭執行（會開視窗，需桌面環境） |
| `WFETCHWEB_TEST_CAMOFOX=1` | 另跑實際啟動 Camoufox（無頭）之案例（須已下載其執行檔）：兩案抓取本機頁面，一案抓取 `example.com` |

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-fetch-web/global.html).
