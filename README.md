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
| WFetchWeb.fetchWeb | url, [opt], [opt.method], [opt.allowHeaded], [opt.parse], [opt.adapters], [opt.useDefaultAdapters], [opt.detectors], [opt.inspect], [opt._fetchers], [opt.useShowLog], [opt.maxRetries] | 抓取網頁文章內容，支援四種抓取方法自動階梯升級 |
| WFetchWeb.fetchWebByCurl | url, [opt], [opt.timeoutMs], [opt.maxRetries], [opt.userAgent], [opt.referer], [opt.acceptLanguage], [opt.useShowLog] | 使用系統curl抓取網頁原始HTML |
| WFetchWeb.fetchWebByPlaywrightHeadless | url, [opt], [opt.navigationTimeoutMs], [opt.postNavigationWaitMs], [opt.waitForRedirect], [opt.maxRetries], [opt.useShowLog] | 使用Playwright無頭Chrome抓取網頁原始HTML |
| WFetchWeb.fetchWebByPlaywrightHead | url, [opt], [opt.navigationTimeoutMs], [opt.postNavigationWaitMs], [opt.waitForRedirect], [opt.skipVerificationClick], [opt.maxRetries], [opt.useShowLog] | 使用Playwright有頭Chrome抓取網頁原始HTML，含驗證checkbox自動點擊 |
| WFetchWeb.fetchWebByCamofox | url, [opt], [opt.port], [opt.serverStartTimeoutMs], [opt.snapshotRetries], [opt.snapshotWaitMs], [opt.maxRetries], [opt.useShowLog] | 使用Camofox反偵測瀏覽器抓取網頁原始HTML，透過accessibility snapshot取得內容 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-fetch-web
```

Note:
- `fetchWebByCurl` needs `curl` in system PATH.
- `fetchWebByPlaywrightHeadless` and `fetchWebByPlaywrightHead` need **Google Chrome** installed (launched through `w-playwright` with `channel: 'chrome'`).
- `fetchWebByCamofox` spawns the `@askjo/camofox-browser` server as a child process, and needs the Camoufox binaries fetched by that package's postinstall.

Browser launch (w-playwright):
- 兩個Playwright抓取函數(含`fetchWeb`之`playwright`、`playwright-headed`兩法)一律經自有套件`w-playwright`啟動瀏覽器，本套件不直接依賴`playwright`／`playwright-core`。安裝本套件即經`w-playwright`帶入`playwright-core`精確`1.64.1`；使用端不需、也不應另裝`playwright`。
- 只用系統Chrome(`channel: 'chrome'`)，**須自行安裝Google Chrome**。不使用Playwright受管之瀏覽器，故不需`ensureChromium()`，也**不要用`npx playwright install`**(依賴樹中他版被提升時會下載到不同版本之瀏覽器)；離線環境只需安裝Google Chrome(`PLAYWRIGHT_BROWSERS_PATH`只影響受管瀏覽器，本套件用不到)。
- **守門參數與原因**：Windows上Chromium 153起，每啟動一個瀏覽器根行程即以無效密碼替目前使用者呼叫一次`LogonUser`(錯誤密碼次數+1；常見之帳戶原則為10分鐘內10次即鎖住帳號)，而本套件每次嘗試各啟動一次瀏覽器(預設含重試至多6次)。`w-playwright`於每次啟動之命令列恰給一串`--disable-features`(Playwright預設清單＋`AutofillAiWalletPrivatePasses`＋呼叫端自給者)，用以停用該功能；不提供關閉之選項。已實測錯誤密碼次數增量為0之組合(瀏覽器版本、通道、無頭)與未驗證之範圍(含有頭)見`w-playwright`之README〈驗證狀態〉，未列者不視為已證。
- **拒絕啟動之情形**(皆回`status:'error'`、`reason:'playwright-error'`，函數仍不reject；仍依`maxRetries`重試，拒絕條件持續期間重試無效)：環境變數`PWDEBUG`為inspector模式之值(含其npm別名，且`w-playwright`載入時之值亦算)、`SELENIUM_REMOTE_URL`有值(兩者會使守門失效)；依賴樹之`playwright-core`版本與`w-playwright`內附表不符；環境變數`W_PLAYWRIGHT_LOGON_GUARD`開啟，且目前使用者之錯誤密碼次數≥1、帳號已鎖或讀不到(非Windows、網域帳號等一律讀不到)。詳見`w-playwright`之README。
- **行為變更**(改經`w-playwright`起)：啟動失敗之`message`改為`w-playwright`之固定詞彙(如`browser launch failed`、`unsupported environment: PWDEBUG`)，不再含Playwright之原錯誤(其內含完整命令列與設定檔路徑)。請以`reason`判斷失敗歸因，勿解析`message`；導航與取內容之失敗訊息不變。

Parsing (jsdom + Readability):
- 解析(`parse:true`且未命中adapter之`parse`時)以`jsdom`建DOM、交`@mozilla/readability`取出`title`與`content`。安裝本套件即帶入`jsdom`(現為31.x)；Node.js版本須符合其`engines`(`^22.22.2 || ^24.15.0 || >=26`，與30.x相同)。
- 解析只讀已抓回之HTML字串：**不執行頁面之script、不載入任何子資源**(樣式表、`@import`、圖片、iframe、object等)，故不會因解析而對外發出請求，也不會把解析錯誤(如無法解析之CSS)轉印到呼叫端之console。使用端不需、也不應為此另設`jsdom`選項。
- **行為變更**(`jsdom` 30→31起)：判定「隱藏而不納入`content`」依元素之inline `style`(`display:none`、`visibility:hidden`)與`hidden`、`aria-hidden="true"`屬性。`jsdom` 31起inline style之屬性名不分大小寫，`style="DISPLAY:NONE"`現亦視為隱藏(30.x視為可見)，故少數使用此類寫法之頁面，其`content`會少一個被隱藏之區塊；回傳形狀、其餘結果不變。

Concurrency:
- `fetchWebByCamofox` binds a **fixed port** (default `19377`) and **must not run concurrently on the same port**. A second concurrent call fails to bind, then mistakes the first call's server for its own; whichever finishes first kills that server, and the other one fails with `camofox-error`. To run several at once, give each call a distinct `port`.
- This also applies to `fetchWeb` in `auto` mode, since its last escalation step is `fetchWebByCamofox`. Methods ①②③ have no such limit.

Camofox server environment (`fetchWebByCamofox`起server時之環境變數):
- **當機回報預設關閉**：`@askjo/camofox-browser`預設開啟當機回報(server當機時把錯誤報告送往其設定之回報端)，本套件起server時一律傳入`CAMOFOX_CRASH_REPORT_ENABLED=false`。只有**呼叫端行程**之環境變數`CAMOFOX_CRASH_REPORT_ENABLED`經`wsemi`之`cbol`判為`true`(去除前後空白後之小寫`true`；`TRUE`、`1`、`yes`皆不算)時才開啟，此時`CAMOFOX_CRASH_REPORT_URL`等相關變數照呼叫端行程所設原樣傳入server。本套件不改寫呼叫端自己之`process.env`。
- **綁定位址預設`127.0.0.1`**：原本不指定而綁全部介面。現在傳入`CAMOFOX_BIND_HOST=127.0.0.1`，連線亦走`127.0.0.1`(不經`localhost`，以免同埠另有他人綁在`::1`時被帶走)；呼叫端行程已設`CAMOFOX_BIND_HOST`者(去除前後空白後非空)以該值傳入，不覆蓋，此時連線主機隨該位址：萬用位址(`0.0.0.0`、`::`、`[::]`)連`localhost`，IPv6位址字面自動加方括號(`::1`連`[::1]`)，其餘(`localhost`、具體IPv4位址、主機名)連該位址本身，使server綁在哪就連哪。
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

其餘設定會轉傳給實際執行抓取之函數，例如`timeoutMs`、`navigationTimeoutMs`、`postNavigationWaitMs`、`port`等。

`opt`須為一般物件，只讀其自有屬性；非預期之值（含讀取即拋錯者）視為未給而採預設，整數類收十進位數字字串，`port`限1至65535。`opt.debug`為`true`時以固定詞彙警告被忽略之鍵（可給`opt.funLog`接收；此警告由`debug`控制，不受`useShowLog`影響）。

失敗結果之`message`與過程訊息中，網址帳密（`scheme://帳密@`）與`password`、`token`、`secret`、`api_key`類鍵值以`***`遮罩；其他參數名（如`key=`、`sig=`）不遮，結果之`url`、`finalUrl`欄不改。adapter自報之`message`於結果保留原值。

#### Attempts:
`attempts`為各階嘗試之紀錄，`status`有四種（第四種只在`allowHeaded:false`時出現）：

| status | 意義 | 欄位 |
| --- | --- | --- |
| `success` | 取得並解析成功 | `method`、`htmlLength`（**原始HTML長度**，與頂層`contentLength`之正文長度不同） |
| `failed` | 抓取本身失敗 | `method`、`reason`、`message` |
| `blocked` | 取得內容但被判識或解析拒絕，或推導網址於抓取後解析至內網 | `method`、`type`、`reason`、`message` |
| `skipped` | 該階因呼叫端禁止而**未執行**（`allowHeaded:false`之有頭階）；告知呼叫端「這裡本還有一階可升」 | `method`（`'playwright-headed'`）、`reason`（`'headed-not-allowed'`）、`message` |

`skipped`之列出現在該階於階梯中原本之位置，且**只在階梯實際走到該位置時出現**：前一階已成功、或adapter階收攤而未續走者不會有此列。例如`allowHeaded:false`、curl與headless皆被判`captcha`而camofox成功時，`attempts`依序為`curl`（`blocked`）、`playwright-headless`（`blocked`）、`playwright-headed`（`skipped`）、`camofox`（`success`）。

經adapter之`fetch`掛點者其`method`為`'adapter'`，且該筆紀錄另帶`adapterId`；成功結果與於adapter階收攤之失敗結果，頂層亦帶`adapterId`（落回後階梯耗盡者則無，最後決定者不是adapter）。

#### url 與 finalUrl:
結果之`url`是**本套件最後實際發出請求的網址**（含轉址參數提取後之目標）；內容若來自HTTP轉址或JS轉址之後的另一個網址，另帶`finalUrl`欄。一句話分辨：**`url`是我要了什麼，`finalUrl`是我拿到了什麼**。兩者相同時不輸出`finalUrl`，故呼叫端據「有沒有這個欄位」即知本次有無轉址。

兩者刻意分開：知識庫類呼叫端以`url`對回自己送出的網址、當主鍵，把它改成最終值會拿走那個能力；而不給`finalUrl`則使「內容其實來自別站」無從察覺。

判識所致之`blocked`，其`reason`與`type`同值，故呼叫端可一律讀`reason`取得失敗歸因。

#### Reasons:
`reason`為失敗歸因，供呼叫端分辨該重試、告警或修adapter。完整值域（權威定義見`src/constants.mjs`之`REASONS`）：

| reason | 意義 | 重試是否有用 |
| --- | --- | --- |
| `invalid-url` | 網址非字串或非http/https | 否 |
| `invalid-method` | `opt.method`不在支援清單內 | 否 |
| `http-error` | HTTP狀態碼為4xx或5xx（curl與Playwright兩階皆檢核，camofox階取不到狀態碼） | 5xx與429會自動重試，4xx否 |
| `empty-response` | HTTP回應本文過短（curl階） | 否 |
| `curl-error` | curl執行失敗（連線失敗、逾時等） | 是（已自動重試） |
| `playwright-error` | Playwright導航或取內容失敗 | 是（已自動重試） |
| `camofox-not-found` | 未安裝`@askjo/camofox-browser` | 否 |
| `camofox-error` | Camofox server啟動、tab建立或snapshot傳輸失敗 | 是（已自動重試） |
| `camofox-empty` | Camofox取得之snapshot確實無足量內容 | 否 |
| `parse-error` | Readability或adapter之`parse`拋錯或回傳非法結果（含回傳值之欄位讀取拋錯） | 否 |
| `empty-content` | 解析出之正文未達最低字數 | 否 |
| `adapter-error` | adapter之`match`拋錯，或adapter物件／`opt.adapters`陣列之欄位讀取拋錯（取值器、疊代器；`message`為固定詞彙如`invalid opt.adapters[0].match: must be a readable value`，不附取值器之錯誤文字）。顯性回報，不靜默改用預設解析器；發出請求前即回，`attempts`為空陣列 | 否，須修adapter |
| `adapter-parse-failed` | adapter回`success:false`且未自報`reason` | 否 |
| `adapter-parse-miss` | adapter命中網域但頁面缺少其預期之結構 | 否 |
| `adapter-fetch-error` | adapter之`fetch`拋錯或回傳形狀不合契約（含回傳值之欄位讀取拋錯；不落回階梯） | 否，須修adapter |
| `adapter-fetch-skip` | adapter之`fetch`表明此網址不適用，改由階梯抓取 | — |
| `adapter-fetch-miss` | adapter之`fetch`取得回應但形狀不合預期（非JSON、非物件或無正文），與`adapter-parse-miss`對稱 | 否 |
| `fetcher-error` | 抓取器拋錯或回傳形狀不合契約（含回傳值之欄位讀取拋錯） | 否 |
| `internal-address` | 套件自行推導之網址（轉址參數提取）於抓取後解析至內網或保留位址 | 否 |
| `headed-not-allowed` | `allowHeaded:false`而略過Playwright有頭階；於`attempts`之`skipped`列，且在明給`method:'playwright-headed'`時同為頂層失敗歸因 | 否，改給`allowHeaded:true`或改用其他方法 |
| `captcha` | 判識為CAPTCHA或反爬蟲攔阻頁 | 否，該站需更高階抓取方法 |
| `verify` | 判識為驗證頁 | 否 |
| `redirect` | 判識為轉址包裝頁 | 否 |
| `empty` | 判識為空內容，或解析未取得足量正文；推導網址複驗至內網之紀錄亦以此為`type`（其`reason`為`internal-address`） | 否 |
| `unknown` | 無上游歸因可用之退路值 | — |

後四者即`attempts`中`blocked`紀錄之`type`，判識所致者其`reason`與`type`同值。

使用端adapter可於`parse`回傳自訂之`reason`，該值會原樣保留至頂層與`attempts`，不受上表限制。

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

`match`為函數時其回傳值會作為`ctx`傳給`parse`（回`true`時`ctx`為`null`）。`parse`回傳`success:false`時可自報`reason`，該值原樣保留至頂層與`attempts`。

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
| 拋錯／reject／非物件／`success`卻無`html`字串 | 契約錯誤，**一律不落回** | `adapter-fetch-error` |

`'skip'`獨立於`fallback`，是因為`match`只看得到網址，而「我的來源有沒有這一篇」常常要查了才知道——那不是失敗，是「我不該被算進來」。契約錯誤不落回則與`match`拋錯同構：呼叫端的程式碼壞了，靜默改用爬蟲會讓他永遠不知道。

**`fallback`管的是整個adapter階，不只`fetch`**（只對具`fetch`掛點的adapter有意義：沒有`fetch`就沒有adapter階，只有`parse`的adapter其解析失敗恆續走階梯）。受它管的失敗出口有三個：`fetch`回傳失敗、`fetch`成功但被判識擋下、`fetch`成功但解析未取得足量正文。`fallback:false`時三者皆收攤，`reason`即該出口之歸因（判識型別、`empty-content`、`parse-error`或你在`parse`自報的值），頂層另帶`adapterId`；未宣告時三者皆落回階梯。另有第四個出口——套件自行推導之網址於抓取後解析至內網——不分階一律收攤，不受`fallback`拘束。宣告`fallback:false`說的是「對這個站台，爬蟲拿不到」，這句話不因失敗發生在哪一段而改變。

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
| 合成之`html`（camofox、Shadow DOM穿透、msn重組） | 引號、撇號、重音符原樣（msn另轉雙引號） | 轉為`&quot;`、`&apos;`、`&grave;`；解析出之`title`、`content`不變 | 以原文字面比對`html`或`visible`之自訂判識器（如`you're`；`visible`中該符號成為空白）改比對實體或解析後文字 |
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
| `WFETCHWEB_TEST_CAMOFOX=1` | 另跑實際啟動 Camoufox 之案例（須已下載其執行檔） |

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-fetch-web/global.html).
