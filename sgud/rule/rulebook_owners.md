# 規則帳本：單一擁有者與曾分裂之紀錄

索引見`rulebook.md`.

## 一、已確立的單一擁有者

| 決定 | 擁有者 | 備註 |
|---|---|---|
| 失敗歸因 `reason` 之值域 | `src/constants.mjs` 之 `REASONS` | 實作端仍寫字面量，一致性由 `unit-reasons` 守門；對外契約是值域不是變數名 |
| 抓取方法名稱 | `src/constants.mjs` 之 `METHOD_*` | 守門於 `unit-valueDomains`；`METHOD_AUTO` 為**輸入**選項，不得流入結果之 `method` |
| `opt.method` 之合法值域 | `src/buildPlan.mjs` 之 `METHOD_VALID` | 錯誤訊息由它產生；此前取自 `METHOD_OPTIONS` 之鍵而漏掉 `'auto'` |
| 判識型別 | `src/constants.mjs` 之 `DETECT_*` | 守門於 `unit-valueDomains`；使用端可註冊之子集見 `detectorContract` 之 `VALID_TYPES` |
| 判識器契約 | `src/detectorContract.mjs` | 輸入形狀、預設值、錯誤邊界，以及**內容量閘門不適用於使用端判識器**之理由 |
| 內容量閘門之適用範圍 | `src/inspectHtml.mjs` 之 `_isVolumeGated` | 單一判斷點；此前散在迴圈條件式內 |
| 時間戳格式與取值時機 | `src/fetchedAt.mjs` | 兩種格式分屬兩個對外表面，統一任一邊皆為破壞性變更；本地時間取自 wsemi（R-DATE-WSEMI） |
| adapter 契約 | `src/adapterContract.mjs` | 輸入形狀、輸出檢核、錯誤邊界、MIN_CONTENT 門檻；三個掛點（fetch／inspect／parse）各自獨立 |
| 抓取端契約 | `src/fetchContract.mjs` | 抓取器之輸出檢核與錯誤邊界；對四個內建抓取器與 adapter 之 fetch 一視同仁。`status` 之值域為 `success`、`error`、`skip`，其餘（含缺漏）為不合契約，不當成自稱失敗 |
| 測試接縫（`opt._fetchers`）之取用規則 | `src/fetcherSeam.mjs` | 原寫在 `runPlan` 內；內建 msn adapter 之 fetch 亦經同一接縫呼叫 curl，故抽出，不在 adapter 內手寫第二份 |
| msn 之網址比對與內容 API 端點 | `src/fetchMsn.mjs` | `defaultAdapters` 只登記 `{id, match, fetch, inspect, fallback}`；站台知識本體在此檔（已列入 `auditSiteRules` 之 SOURCES）。收 `ar-`（文章）與 `vi-`（影片，逐字稿），語系固定 en-us（11 種語系實測回應相同） |
| 某階失敗後是否續走 | `src/runPlan.mjs` 之 `_mayEscalate` | 四個失敗出口皆諮詢此一函數；決定表以**出口**為鍵：guard 否、非 adapter 階 是、fetch 出口之契約錯誤 否、fetch 出口之 skip 是、其餘依 `wantsFallback`。此前只有 fetch 出口諮詢 `fallback`；本輪第一版以 reason 字串反推出口，呼叫端自報保留名即改寫去留（雙複審抓到） |
| adapter 階紀錄與結果之 `adapterId` | `src/runPlan.mjs` 之 `_runStep` 的 `done()` | 一次決定、單一展開點；各出口只描述自己特有的欄位，漏帶在語法上不可能。此前四處手寫、第五處（內網複驗）漏寫；本輪第一版改為五處各自展開 `...stamp`，複審以突變測試證實拿掉其中一處無測試會紅。收攤時頂層之 `adapterId` 由 `runPlan` 自紀錄帶入、`finalize` 錯誤分支輸出 |
| 單階管線（抓取→內網複驗→判識→解析） | `src/runPlan.mjs` 之 `_runStep` | 只回報 `{stage, rec, parsed, redirectHint}`，不做去留決定；`runPlan` 迴圈只剩推入紀錄、記錄訊息、更新轉址旗標、問 `_mayEscalate` |
| 內建 adapter 清單之組合 | `src/fetchWeb.mjs` 之 `useDefaultAdapters` 處 | 前置 `opt.adapters`、依旗標決定是否附加內建；剔除單一內建由呼叫端以匯出之 `defaultAdapters` 過濾 |
| HTTP 請求身分 | `src/requestIdentity.mjs` | curl 帶預設、瀏覽器只帶明確指定者（理由見該檔） |
| 挑戰元件特徵 | `src/challengeResources.mjs` | 判識器與有頭模式點擊共用；後者由前者衍生。三大 CAPTCHA（reCAPTCHA／hCaptcha／Turnstile）皆須涵蓋。**含 managed challenge 之 frame host 與 Turnstile 容器選擇器**——這兩項曾是該知識的第三份手寫複本，留在 `fetchWebByPlaywrightHead` 內，而本檔第 1 行自稱單一擁有者 |
| 位址檢查：何時擋、要不要先查 DNS | `src/addressGuard.mjs` | R-ADDR-GUARD。呼叫端給定而本身在內網之起點不設限（那是他的決定），**其餘一律不得走到內網**，含呼叫端給公開網址而站方轉到內網者。原載「只把關套件自行推導之網址，不把關呼叫端給定者」→ 2026-12-24 改 |
| 主機名或位址之字面是否為內網 | `src/isInternalHost.mjs` | 網段、後綴、內嵌 IPv4 之 IPv6 寫法；只看字面，不查 DNS。由 DNS 查得之位址另以同檔之 `isInternalResolved` 判別，與前者只差 `198.18.0.0/15` 一處（fake-ip） |
| 對外 `finalUrl` 去除帳密 | `src/dropUrlAuth.mjs` | 四個抓取器之成功結果與擋下結果皆經此；送出請求之網址不變。adapter 自報之 `finalUrl` 不處理 |
| curl 階失敗結果之組成（含 `httpCode`） | `src/fetchWebByCurl.mjs` 之 `fail` | 收過任何狀態碼者一律帶 `httpCode`，各失敗出口不自行組物件 |
| 等待頁面轉址之上限 | `src/constants.mjs` 之 `REDIRECT_WAIT_MS` | `navigateWithRedirectWait` 之等待，與 `inspectHtml` 判定 meta refresh 強弱之分界共用：等不到之轉址無從跟隨 |
| `opt.navigationTimeoutMs` 之讀取與預設 | `src/addressGuard.mjs` 之 `readNavTimeout` | `runPlaywright`、`fetchWebByCamofox` 於重試之外各讀一次，再以參數傳入各次嘗試；嘗試內不得重讀 |
| DNS 查詢之取得 | `src/fetcherSeam.mjs` 之 `lookupOf` | `src` 內唯一查詢點；測試以 `opt._lookup` 代之 |
| 由 `<title>` 取標題文字；剝除站名 | `src/getHtmlTitleText.mjs`；`src/extractHtmlTitle.mjs` | R-TITLE-TEXT |
| 去除註解與 script、style | `src/dropNonText.mjs` | R-TITLE-TEXT 之 4；可見文字、標題、meta refresh 三項判讀共用 |
| HTML 片段轉純文字 | `src/htmlToText.mjs` | R-TITLE-TEXT 之 3；與 `escHtml` 互為反向 |
| 可解析之巢狀上限 | `src/parseArticle.mjs` 之兩個常數 | 走訪方法在 `src/nestingDepth.mjs`（R-LINEAR-SCAN 之 3） |
| 啟動拒絕是否值得重試 | `src/isFatalLaunchCode.mjs` | 代碼清單取自 w-playwright；可能為一時狀況者（`E_LAUNCH` 等）不列 |
| 自訂標頭之檢核與保留名稱 | `src/customHeaders.mjs` | 任一項不符即整個選項視為未給；只送往與起點同來源之各跳，推導之抓取不送 |
| HTTP 狀態之失敗判準與可重試性 | `src/httpStatus.mjs` | 四個抓取器共用；此前只寫在 `fetchWebByCurl` 內，playwright 兩階完全看不到狀態碼 |
| adapter 之挑選時機 | `src/fetchWeb.mjs` 之 `findAdapter` 呼叫處 | 計畫產生前一次；只取決於網址，與抓回之 HTML 無關。內容可能來自轉址後的別站，故 `parse` 另收 `meta.finalUrl` 供其自行判斷 |
| 轉址旗標之最終值 | `src/runPlan.mjs` 之 `_runFetcher` | 取「計畫判定」與「呼叫端指定」之聯集，不是覆寫 |
| 判識豁免之站台範圍 | adapter 之 `inspect` 欄（契約見 `adapterContract`） | 只做關不做開；`opt.inspect` 位階較高 |
| 重試骨架與退避訊息 | `src/withRetry.mjs` | 迴圈本身經 wsemi `pmRetry`；本檔只宣告次數、退避、何時重試與訊息 |
| 退避之基數與上限（預設值、`opt.baseDelayMs`、`opt.maxDelayMs` 之讀取） | `src/getRetryWaitMs.mjs` 之 `readRetryDelays` | 四個抓取器各於呼叫 `withRetry` 處展開一次（curl、`runPlaywright`、camofox 共 3 處）；新增抓取器者同此 |
| 回應之編碼 | `src/decodeHtml.mjs` | R-DECODE |
| 供站台規則比對之網址書寫 | `src/ruleUrl.mjs` | R-RULE-URL |
| 過程訊息內網址之處理 | `src/logText.mjs` | R-DIAG-MASK。與 `errText`（結果之 `message`）分屬兩個表面：紀錄不輸出查詢參數，結果保留 |
| 由原始 HTML 找標籤、何者為純文字元素 | `src/scanTags.mjs` | R-TITLE-TEXT 之 7 |
| 頁面內取得穿透 Shadow DOM 之文字 | `src/getDeepText.mjs` | R-DEEP-TEXT |
| 起 Camofox server 之執行檔 | `src/runCamofoxAttempt.mjs` 之 `getNodePath` | R-CAMOFOX-START |
| 呼叫端 opt 之讀取與轉傳複本 | `src/getOpt.mjs` | R-OPT-READ |
| 例外值轉對外訊息（取訊息＋遮罩） | `src/errText.mjs` | R-DIAG-MASK |
| 網址去除查詢參數、片段與帳密；文字內之網址及其查詢值之遮蔽 | `src/maskUrl.mjs`（`maskUrl`、`maskUrlsIn`、`maskUrlText`） | R-DIAG-MASK |
| snapshot 引號內之跳脫還原 | `src/snapshotToHtml.mjs` 之 `unescapeQuoted`；`fetchWebByCamofox` 取標題時共用 | 對照 `playwright-core-camofox` 之 `yamlEscape` 系列；格隆匯之反轉義依 JSON 規則，不共用 |
| 合成 HTML 之符號轉義 | `src/escHtml.mjs` | `snapshotToHtml`、`extractPageContent`、`fetchMsn` 共用；`useNamedReferences` 只為使合成 HTML 之位元組與先前相同；原載「使 `estimateVisibleText` 以一字計撇號」已不成立（2026-12-24 起可見字數於還原實體後計算，具名與數字寫法結果相同） |
| Camofox 行程樹終止與就緒等待 | `src/runCamofoxAttempt.mjs`（wsemi `execProcessKillPid`、`execProcessList`、`waitFun` `timeoutMs`） | 不自寫 `taskkill`／行程群組訊號／行程查詢／輪詢迴圈 |
| Camofox 階單次嘗試之總時限 | `src/runCamofoxAttempt.mjs` 之 `_getTotalMs` | R-CAMOFOX-WHOLE 之 4。各請求只取剩餘時間，不另訂總額 |
| server 分段回應之形式與拼接 | `src/joinSnapshot.mjs` | R-CAMOFOX-WHOLE 之 1。提示列之字樣只在此一處 |
| 何者為本次 server 之瀏覽器行程 | `src/camofoxOrphans.mjs` | R-CAMOFOX-WHOLE 之 5。只作認定，終止在 `killProcessTree` |
| Camofox 階所用之 `playwright-core`（別名、版本、掛鉤檔位置） | `src/resolveCamofoxDriver.mjs`；改換之範圍在 `src/camofoxDriverHook.mjs` | R-CAMOFOX-DRIVER。與 `w-playwright` 之版本無關 |
| 抓取器註冊表 | `src/runPlan.mjs` 之 `FETCHER_BY_KEY` | 四套命名的唯一交會點 |
| 有頭階之准否剔除與其略過紀錄之內容 | `src/buildPlan.mjs` 之 `pick` | 5 條含有頭階之計畫路徑皆經此；`runPlan` 只依 `skips` 之 `at` 於原位推入紀錄，不判斷「為何略過」。`reason`／`message` 於此一處決定（R-ALLOW-HEADED） |
| 測試環境開關 | `test/tools/env.mjs` | `hasChrome` 例外，留在自己的檔（理由見該檔）。含 `WFETCHWEB_REAL_CHROME`、`WFETCHWEB_REAL_CHROME_HEADED`（R-TEST-BROWSER） |
| 測試不得啟動安裝版瀏覽器之守門 | `test/tools/browserGuard.mjs` | 判定（`judgeLaunch`、`isShellLaunch`）與回報（使案例失敗）一處決定；`noBrowser` 匯入即生效 |
| 瀏覽器之啟動（參數合併、守門、Playwright 版本） | 自有套件 `w-playwright`（`wpw.launchChromium`） | 本套件只決定 `cfg.launch`（各階之 headless／channel／args），唯一啟動點為 `src/runPlaywright.mjs` 之 `_runOnce`；不直接依賴 `playwright`／`playwright-core`（版本由 w-playwright 精確釘定）。Camofox 階之驅動不在此列，見 R-CAMOFOX-DRIVER |
| 瀏覽器之關閉（時限、關不掉者結束其行程）（R-PW-CLOSE） | 自有套件 `w-playwright`（`wpw.getBrowserPid`、`wpw.closeBrowser`） | 啟動後隨即取主行程識別碼，於開頁之前；`finally` 內只呼叫 `wpw.closeBrowser`，不直接 `browser.close()`。關閉之成敗不改變抓取結果。測試見 `unit-playwrightWiring`；盤點見〈瀏覽器關閉點全集〉 |
| 測試之真瀏覽器共用（每檔至多啟動一次）與引擎選擇 | `test/tools/sharedChrome.mjs` | 以 `wpw.setBrowserTypeForTest` 使同檔之全部嘗試共用一個瀏覽器行程；引擎預設 headless shell（`engineOf`），明示開啟才原樣啟動安裝版；備妥瀏覽器（`prepareBrowser`，缺 headless shell 時下載一次）與各檔之啟動以跨行程鎖（`test/_tmp/sharedChrome/launch.lock`）依序進行；被替身取代之部分寫於該檔 |
| 測試中禁止未經共用之真啟動 | `test/tools/noBrowser.mjs` | 載入即安裝且永不還原之基底替身（一律拒絕；要求非 headless shell 者另使案例失敗）；`sharedChrome`／接線測試之替身疊其上，還原後回到它——擋住 auto 模式意外升級與逾時後殘存之重試 |
| 測試之守門判讀（恰一串、居末、含守門與預設清單） | `test/tools/guardFacts.mjs` | 接線測試與各真 Chrome 檔之「至多一次」案共用 |
| 測試不得查真實 DNS、不得連往本機以外 | `test/tools/noDns.mjs` | 由 `noBrowser` 匯入；違反者另使當前案例失敗，產品把錯誤轉成失敗結果亦遮不住。須先於產品模組匯入 |
| 測試執行參數 | `package.json` 之 `scripts.test` | 由外部統一控制器管理；`runCoverage` 從此處解析，不另寫一份 |

**跨模組耦合**（改一處必須同時改另一處，已有測試守門）：
`inspectHtml` 之 `EMPTY_VISIBLE_MAX` ＝ `extractPageContent` 之 `SHADOW_VISIBLE_THRESHOLD`。

## 二、同一決定曾分裂的紀錄

**已收斂（勿再分裂）**：

| 曾分裂處 | 後果 |
|---|---|
| adapter 契約散在 3 處＋MIN_CONTENT 散在 4 處 | 文件、範例、測試只能各自從實作反推 |
| 挑戰資源清單 2 份（字串版／selector 版） | 加第二份時註解已寫明「同源」卻仍複製 |
| `reason` 35 處 13 值 12 檔 | 無處可查完整值域，README 亦未列舉 |
| 預設 UA 字串 2 處（實作＋JSDoc） | JSDoc 改了實作不會失效 |
| 測試前綴分類同時寫在全域規範與 `.mocharc.yml` | 全域改了專案內複本不會跟著改 |

**待收斂**：

| 分裂處 | 現況 |
|---|---|
| 站台知識之**可覆寫性**不對稱 | `defaultAdapters` 可經 `opt.adapters` 覆寫，`routeByUrl` 的 5 組完全不可；兩者同屬「安裝方要維護的知識」，應然是兩者都可覆寫（`CLAUDE.md` 原則一：內建清單是預設值）。方向見下方「C1 之裁決」 |

### C1 之裁決：站台知識**不合併**（經雙獨立複審）

「同一站台出現在多處」曾被列為唯一的待收斂項。**該問題陳述本身是錯的**，故不再視為待收斂。

跨處出現者（現為 google／weixin），其兩處知識**本來就該分開**：

| | 路由（`routeByUrl`） | 判識（`inspectHtml`） |
|---|---|---|
| 判準 | 網址 | HTML 內容狀態 |
| 時機 | 抓取前 | 抓取後 |

**以網址為鍵的合併方案（C1a）已否決**，理由不是成本而是判準不成立，且有兩個方向：

1. **誤判**（更嚴重，會打壞現行主流程）：msn 走 `requiresHeadless`、weixin 走 `requiresCamofox`，
   兩者**都不換網址**。該站的「JS 未跑的空殼」與「渲染完成的文章」網址完全相同——
   網址在那裡**零判別力**。現行靠內容量閘門區分（實測空殼 visible=0、真文章 2520）。
   改以 host 為鍵會對兩者都命中，四階皆 block，**該站永久抓不到**。
2. **漏判**：`navigateWithRedirectWait` 刻意等待網址離開原 host，故 JS_REDIRECT 那 4 條
   （linkedin ×2、news.google ×2）的內容依設計來自別的網域，而結果之 `url` 仍為請求值。

「判識綁站台卻不看網址」不是缺陷，是正確的分工。

**盤點腳本仍是這件事的控制手段**（`node test/tools/auditSiteRules.mjs`），且已加入**掃描範圍自檢**：
SOURCES 以外的 `src` 檔案若出現已知廠商或站台識別字串即以非零離開碼結束。
加自檢的理由是該腳本自己漏過兩次（見經驗一之第 10、11 次）。

**待辦（下一步，非本輪）**：讓路由可被呼叫端覆寫。兩位複審都認為值得做，
但都指出它**不解分佈問題**（adapter 的 `inspect` 只是布林，承載不了判識知識），
故它解的是上表那條可覆寫性不對稱，不是「跨處出現」。
另 `URL_PARAM_PATTERNS` 發生在 `fetchWeb` 最開頭且會遞迴重入，時序上未必能一併下放。
