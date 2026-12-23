# 規則帳本：驗證慣例

索引見`rulebook.md`.

## 五、驗證慣例

- 覆蓋率：`node test/tools/runCoverage.mjs`。報表分「整行未執行」與「行內分支未覆蓋」——
  兩者混報會把「少一個 `||` fallback」誇大成「整行未測」，曾因此誤判主要業務路徑沒被測到。
- 覆蓋率原始資料須**逐 process 計算後取聯集**：測試會 spawn 子行程，跨份混算會得出錯誤數字。
- 新增 `src/` 模組時一併建同名測試檔；共用核心（被多處 import 者）尤其不可只靠整合測試覆蓋。
- **需瀏覽器之測試**（2026-12-04 起，R-TEST-BROWSER）：需瀏覽器者只有 5 檔——`api-fetchWebByPlaywrightHeadless`、`api-httpStatus`、`api-fetcherRetry`、`api-requestIdentity`、`api-fetchWebByPlaywrightHeadFlow`；每檔經 `sharedChrome` 至多啟動一次並以末案斷言之（含所用引擎）。預設引擎為 headless shell；`WFETCHWEB_REAL_CHROME=1`（有頭另加 `WFETCHWEB_REAL_CHROME_HEADED=1`）改用安裝版 Chrome——明示開啟時跑之前後讀目前使用者之錯誤密碼次數（增加即停）。其餘檔不啟動瀏覽器（以「封鎖 playwright 匯入」之掛鉤實測確認，見經驗八）。
- **改動範圍 → 測試檔**（本套件無 e2e）：瀏覽器啟動（`runPlaywright`、`fetchWebByPlaywright*` 之 `cfg.launch`）→ `unit-playwrightWiring` ＋ 上列 5 檔；`test/tools/sharedChrome.mjs`、`hasChrome.mjs`、`guardFacts.mjs` → 上列 5 檔＋`unit-playwrightWiring`；`test/tools/browserGuard.mjs`、`noBrowser.mjs`、`importGraph.mjs`、`env.mjs` → `unit-browserGuard`＋上列 5 檔＋全部非瀏覽器測試；`jsdom`／`@mozilla/readability` 升版或 `src/parseArticle.mjs` → `unit-parseArticle`＋全部非瀏覽器測試（Readability 路徑被 `api-fetchWeb`、`api-finalUrl`、`unit-escalation`、`unit-fetchWebDispatch` 等多檔經 `parseArticle` 走到），另依經驗九重跑修前／修後等價比對；其餘依 `rulebook_inventory.md` 盤點表各規則之測試；位址檢查（`addressGuard`、`isInternalHost`、`dropUrlAuth`、`fetchWebByCurl`、`customHeaders`）→ `unit-dropUrlAuth`＋`unit-isInternalHost`＋`unit-addressGuard`＋`unit-browserAddress`＋`api-curlRedirect`＋`api-camofoxAddress`＋`unit-internalAddress`＋`unit-customHeaders`＋`unit-dnsGuard`；`navigateWithRedirectWait`、`REDIRECT_WAIT_MS` → `unit-navigateWithRedirectWait`＋`unit-inspectHtml`；標題與文字掃描（`dropNonText`、`getHtmlTitleText`、`extractHtmlTitle`、`htmlToText`、`estimateVisibleText`、`nestingDepth`、`snapshotToHtml`）→ `unit-estimateVisibleText`＋`unit-inspectHtml`＋`unit-snapshotToHtml`＋`unit-htmlTitle`＋`unit-linearScan`＋`unit-nestingDepth`＋`unit-escapeContract`＋`unit-builtinAdapters`；`test/tools/noDns.mjs` → `unit-dnsGuard`＋全部非瀏覽器測試；`src/fetchedAt.mjs` → `unit-fetchedAtContract`＋全部非瀏覽器測試；`wsemi` 升版 → 全部非瀏覽器測試，並比對 `src` 匯入之函數於新舊版之相對匯入封閉集（有程式改動者逐一判讀）；`src/getOpt.mjs` → `unit-getOpt`＋`unit-optContract`＋全部非瀏覽器測試；`errText`／遮罩站點 → `unit-diagMask`＋`unit-playwrightWiring`＋`api-camofoxAttempt`；`escHtml`／`parseGelonghui` → `unit-escapeContract`＋`unit-snapshotToHtml`＋`unit-extractPageContent`＋`unit-builtinAdapters`＋`unit-builtinAdapterMsn`；`runCamofoxAttempt` → `unit-runCamofoxAttempt`＋`api-camofoxAttempt`＋`api-fetchWebByCamofoxFlow`；`withRetry` → `unit-withRetry`＋`api-fetcherRetry`。
- **假瀏覽器案例只放在 `unit-playwrightWiring`、`unit-addressGuard`、`unit-browserAddress`**（`setBrowserTypeForTest` 之使用者清單由 `unit-browserGuard` 守門）；需「瀏覽器啟動被拒」而不放假瀏覽器者，設 `PWDEBUG` 令 w-playwright 於呼叫 BrowserType 前拒絕。
- **行程樹終止之測試，孫行程須 `detached`**：Windows 上非 detached 之子行程隨父行程結束（libuv job），只殺父行程也會帶走它而驗不出（`test/tools/camofoxScriptServer.mjs`）。
- 派工禁止啟動安裝版瀏覽器時直接跑 `npm test` 即可（2026-12-04 起，R-TEST-BROWSER），不需任何預載擋法，亦不得設上述明示開關。
- **對時間之斷言用絕對上限而非比值**（`unit-linearScan`）：線性者與超線性者於所取輸入量相差數個數量級，絕對上限不因執行環境之快慢而誤判；單次超時重量一次取較小者。修前紅之證明以環境變數 `WFETCHWEB_SCAN_REPEAT` 調低重複次數（修前者於原次數跑不完）。
- **curl 之行為須以本機原始伺服器實測**（`test/tools/netEnv.mjs` 之 `withRawServer`，由測試逐位元組決定回應）：以替身回傳 stdout 者驗不出離開碼與轉址內容不良之處置。curl 之版本取自 PATH，一機有多支者換 PATH 首位各跑一次。
- **會查名稱之案一律給 `opt._lookup`**，主機名用 `.invalid` 或文件用網段；漏給者由 `noDns` 擋下並使案例失敗。
