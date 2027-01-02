# 狀態（現況）

本檔記**現況**：各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證之結果；只記現況，不寫過程（過程見 `sgud/exp/experience.md`，藍圖見 `sgud/rule/rulebook.md`）。
本檔自 2026-11-14 起建立，**只記已當場核實者**；未列之功能其現況以規則帳本與測試為準。

## 版本與相依

| 項目 | 現況 |
|---|---|
| `package.json` 版本 | 1.0.109（2027-01-02 核實）；本檔標「晚於 x.y.z」者為該版之後之改動 |
| `wsemi` | `^1.9.138`（已安裝 1.9.138）；`dayjs` 由 wsemi 提供，本套件不宣告、`src`／`test`／`toolg` 不直接匯入 |
| 瀏覽器啟動 | 一律經 `w-playwright`（`^1.0.23`，`playwright-core` 版本由其決定；帳本 R-PW-ONLY、R-PW-WIRING；經驗八）；關閉以 `wpw.closeBrowser`，10 秒內關不掉者結束其行程（晚於 1.0.109；R-PW-CLOSE） |
| Camofox 階之驅動（晚於 1.0.103） | 自帶別名依賴 `playwright-core-camofox`（`npm:playwright-core@1.63.0`，精確版本），與 `w-playwright` 之版本無關（帳本 R-CAMOFOX-DRIVER） |
| `jsdom` | `^31.3.0`（已安裝 31.3.0；30→31 之逐項差異與判讀見帳本四）。傳遞相依 `parse5` 8.1.1 |
| `@mozilla/readability` | 0.6.0 |
| Node.js 需求 | 隨 `jsdom` 之 `engines`：`^22.22.2 \|\| ^24.15.0 \|\| >=26` |

## 日期與時間字串（`src/fetchedAt.mjs`，帳本 R-DATE-WSEMI）

| 項目 | 現況 |
|---|---|
| `fetchWeb` 之 `fetchedAt` | 取自 wsemi `now2str`（執行環境之本機時間），格式 `YYYY-MM-DD HH:mm:ss`、年份固定 4 位；只讀一次時鐘 |
| 四個抓取器之 `fetchedAt` | 內建 `toISOString`（ISO 8601 UTC 含毫秒）；wsemi 無此格式之函數 |
| 其他日期運算 | 無（`src` 只另有以 `Date.now()` 計經過毫秒與組 session 鍵，非曆法運算） |
| 測試 | `test/unit-fetchedAtContract.test.mjs` 15 案（6 時區子行程、年份至少 4 位、單一時鐘讀值、`fetchWeb` 彙整時取值、單一擁有者盤點）；子行程執行器 `test/tools/fetchedAtRunner.mjs` |
| 年份範圍 | 超出 0000～9999 時 `fetchedAt` 為 `''`、不拋錯（wsemi `now2str` 行為）；`dayjs` 語系外掛不再影響 |
| wsemi 升版之已知差異 | async generator 函數與已撤銷之函數 Proxy 現會通過 adapter／detector 掛點之函數檢核（帳本四之 2026-12-04 列；不另加擋） |

## 呼叫端輸入、診斷輸出與清理（2026-12-05，排程第 896 項）

| 項目 | 現況 |
|---|---|
| opt 讀取 | 一律經 `src/getOpt.mjs`（wsemi `getOptReader`；一般物件、自有屬性、讀取拋錯視為未給；埠號 1～65535）；轉傳用 `copyOpt`，只帶可列舉之字串鍵，讀取拋錯之鍵照帶為存取器（晚於 1.0.109；帳本 R-OPT-READ） |
| 入口「不 reject」 | 網址非字串以 `cstr`；`method` 只認自有鍵；判識器 `message` 拋錯保留命中判定；Camofox `spawn` 失敗回 `camofox-error` |
| 診斷與對外訊息 | 失敗結果之 `url`、`message` 內之網址只留協定、主機、埠與路徑，查詢值與密碼（只有帳號者為其帳號）遮蔽（晚於 1.0.108；`src/maskUrl.mjs`、`src/errText.mjs`；帳本 R-DIAG-MASK）；`useShowLog:false` 及於重試、snapshot、點擊訊息 |
| Camofox | 清理經 `execProcessKillPid`（Windows 隱藏視窗；遺留之瀏覽器行程另以 `execProcessList` 查得後終止）；就緒等待 `waitFun` `timeoutMs`；session 鍵 `genID` |
| 其他改用 wsemi | `pmRetry`（`withRetry`）、`htmlEncode` `onlySymbols`（`src/escHtml.mjs`）、`htmlDecode`（`src/htmlToText.mjs`、`getHtmlTitleText.mjs`）、`j2o`、`cint`、`randomRange`／`randomIntRange`、`iseobj` |
| 測試 | `unit-optContract`、`unit-maskUrl`（16 案）、`unit-diagMask`、`unit-escapeContract`、`api-camofoxAttempt`（假 server 腳本 `test/tools/camofoxScriptServer.mjs`）、`unit-playwrightWiring`（假瀏覽器段）、`unit-runCamofoxAttempt`、`unit-withRetry`、`unit-getOpt` |
| 已知缺口（2026-12-30 主控裁定維持，不修） | ①adapter 自報之 `message` 於結果不遮（只在印出時遮）；②Linux／macOS 上 server 先行結束而遺留之子行程不在清理範圍 |

## 掛點讀取契約與 camofox server 環境（2026-12-13，排程第 910 項；帳本 R-HOOK-READ、R-CAMOFOX-ENV）

| 項目 | 現況 |
|---|---|
| 使用端掛點物件之讀取 | adapter 條目、`opt.adapters`／`opt.detectors` 陣列、判識器、`parse` 回傳值、`fetch`／抓取器回傳值之欄位，只在契約模組讀一次成快照（`adapterContract` 之 `readAdapter`／`readAdapterFlags`／`readAdapterList`／`normalizeParsed`、`detectorContract` 之 `readDetector`／`readDetectors`、`fetchContract` 之 `runFetchSafely`），下游只讀快照；函數欄以 `Reflect.apply(f, 使用端原物件, args)` 包裝 |
| 讀取拋錯之去處 | adapter 或其陣列→`adapter-error`（固定詞彙、不發請求）；判識器→略過該項並警告；`parse` 回傳值→`parse-error`；`fetch` 回傳值→`adapter-fetch-error`；內建抓取器位置→`fetcher-error`；`fetchWeb` 不 reject |
| 其他 | 判識器 `test` 回傳 Promise 者略過該項並警告；失敗 `message` 非字串者正規化；`meta.httpCode` 已傳入 `adapter.parse`；判識器 `message`／`test` 之 `this` 為使用端原物件（原為正規化複本） |
| camofox server 環境 | 本套件起 server 時當機回報預設關（`CAMOFOX_CRASH_REPORT_ENABLED=false`；呼叫端行程之同名變數經 wsemi `cbol` 判為 `true` 才傳 `true`）；綁定位址預設 `127.0.0.1`（呼叫端已設 `CAMOFOX_BIND_HOST` 者以該值傳）；連線主機隨綁定位址（`buildBaseUrl`：預設連 `127.0.0.1`、萬用位址連 `localhost`、IPv6 字面加方括號、其餘連該位址）；單次請求之上限預設 60 秒（晚於 1.0.104；呼叫端已設 `HANDLER_TIMEOUT_MS` 者以該值傳）；不改寫呼叫端 `process.env` |
| 測試 | `unit-hookNoReject`（54 案）、`unit-adapterContract`（60）／`unit-detectorContract`（56）／`unit-findAdapter`（41）／`unit-fetchContract`（35，契約模組）、`unit-hookReadOwner`（19 案，結構守門）、`api-camofoxAttempt`（25 案，假 server 子行程回報實收環境）；工具 `test/tools/hostile.mjs`（取值器替身）；機械變異（mutcheck）src 八檔 369 項殺 360、餘 8 等價與 1 同步懸置，`runCamofoxAttempt.mjs` 43 項全殺 |
| 範圍外（已知未修） | `getOptArr` 把「整個已撤銷之 Proxy 作為 `opt.adapters`／`opt.detectors`」視為未給（R-OPT-READ 之既有語意）；`isValidAdapter`／`isValidDetector`／`normalizeDetector` 保留為對外 API，下游不再呼叫 |

## Camofox 階之專用驅動（2026-12-25，晚於 1.0.103；帳本 R-CAMOFOX-DRIVER）

| 項目 | 現況 |
|---|---|
| 改換方式 | `fetchWebByCamofox` 經 `resolveCamofoxDriver` 取得 node 參數，`runCamofoxAttempt` 起 server 時置於 `server.js` 之前；`camofoxDriverHook.mjs` 只於該子行程內把 `@askjo/camofox-browser` 與 `camoufox-js` 所匯入之 `playwright-core` 改為別名者（`import`、`require`、子路徑）；`NODE_OPTIONS` 不動。掛鉤檔只匯入 Node 內建模組 |
| 尋找次序 | 驅動：本套件之位置 → 由工作目錄找到之 `w-fetch-web` 之位置 → 工作目錄；掛鉤檔：同資料夾 → 相鄰之 `src/` → 由工作目錄找到之 `w-fetch-web` 之 `src/`。`server.js`：同驅動。自行打包之使用端，攤平、pnpm、巢狀三種佈局皆可用 |
| 不可用時 | 別名未安裝、名稱或版本不符、掛鉤檔不在者回 `camofox-not-found`、`E_NOT_INSTALLED`，不起 server |
| 升版守門 | `test/unit-camofoxDriverProtocol.test.mjs`：靜態比對別名版本所送之方法與欄位是否為 Camoufox 135.0.1 所收（固定之參數表 `test/tools/camoufoxProtocol-135.0.1.json`），本機裝有 Camoufox 者另與其比對。已知不收而抓取一頁時用不到者 6 項、缺少之必要欄位 1 項，各附理由 |
| 比對結果 | 1.60.0、1.63.0 可用，profile 內含 localStorage 者亦可還原；1.64.0 還原該種 profile 時失敗（帳本三〈Camofox 階所用之驅動不收之功能〉）；1.65.0～1.66.1 會多送該階用得到之欄位，不可升至該範圍（以真 Camoufox 135.0.1 實測：前三者與 1.65.2、1.66.1） |
| 測試 | `api-camofoxDriver`（11 案，其中 2 案須 `WFETCHWEB_TEST_CAMOFOX=1`）、`unit-camofoxDriverProtocol`（8 案） |

## Camofox 階之分段取完、時限與遺留行程（2026-12-26，晚於 1.0.104；帳本 R-CAMOFOX-WHOLE）

| 項目 | 現況 |
|---|---|
| 大頁面 | 逾 80,000 字之 snapshot 逐段取完並拼回（`src/joinSnapshot.mjs`），至多 70 段；各段須與由總字數推得之該段逐字相符，末尾與第一段者比對；頁面於取用期間改變者由第一段重取一次；未取完者 `camofox-error`、可重試，不回傳部分內容。不分段者亦核對字數與 `truncated` |
| 時限 | 建立分頁 60 秒、其餘請求 15 秒；單次嘗試之總時限為放寬前各步上限之和（`_getTotalMs`），用盡後不再送請求。server 自身之 30 秒上限由本套件代設為 60 秒（`HANDLER_TIMEOUT_MS`；帳本 R-CAMOFOX-ENV 之 3） |
| 失敗歸因 | `camofox-empty` 只用於確有取得 snapshot 而字數不足者，`retryable: false`；沒有取得 snapshot 者為 `camofox-error`，可重試 |
| 遺留行程 | 只在 Windows：終止行程樹之後再查一次，只終止本次 server 之瀏覽器所遺留者，且起始時刻不晚於終止行程樹返回之時刻（`src/camofoxOrphans.mjs`）；每次嘗試約多 2 秒。server 已自行結束者不終止任何行程，其瀏覽器行程不另清理。Linux、macOS 未做亦未驗 |
| 測試 | `unit-joinSnapshot`（13 案）、`unit-camofoxOrphans`（23 案）、`api-camofoxSession`（33 案）、`api-fetchWebByCamofoxFlow`（10 案，重試次數） |

## 禁止升級至有頭階（`opt.allowHeaded`，帳本 R-ALLOW-HEADED；2026-12-09，排程第 1049 項、Gitea #324）

| 項目 | 現況 |
|---|---|
| 選項 | `fetchWeb` 之 `opt.allowHeaded`（Boolean，預設 `true`＝既有行為）；經 `getOptBool` 讀，給了而非布林者視為未給（字串 `'false'` 亦得 `true`） |
| `false` 之效果 | `buildPlan` 自 5 條含有頭階之路徑（一般階梯、`requiresHeaded`、JS 轉址、SPA、指定 `playwright-headed`）剔除該階，其餘階次序不變；`skips` 回報原位；`runPlan` 於階梯走到原位時於 `attempts` 留 `{ method:'playwright-headed', status:'skipped', reason:'headed-not-allowed', message }`（前階已成功或 adapter 收攤者不出現） |
| 指定 `playwright-headed` ＋ `false` | 不啟動任何瀏覽器，`status:'error'`、`reason:'headed-not-allowed'`、`attempts` 為該略過列；**例外**：命中 adapter 之 fetch 階照常先行——其成功即回成功結果、其 `fallback:false` 收攤者回其自報之 `reason`（無略過列）、其失敗而續走者才有略過列（三者皆有測試） |
| 失敗歸因值域 | 25（新增 `headed-not-allowed`）；`attempts` 之 `status` 值域 4（新增 `skipped`，只在 `allowHeaded:false` 時出現） |
| 不涵蓋 | Camofox 階（server 以無頭啟動）；直接呼叫之 `fetchWebByPlaywrightHead`（明確要求有頭，不經計畫） |
| 測試 | `test/unit-allowHeaded.test.mjs`（`buildPlan` 5 路徑 × 2 值之計畫鍵序列與略過資料、純資料、`fetchWeb` 以 `_fetchers` 替身驗有頭階呼叫次數／`attempts`／camofox 照常／`true` 與未給行為不變、矛盾組合、adapter 組合、非布林、過程訊息）；不啟動瀏覽器、不連網 |

## Readability 解析路徑（`src/parseArticle.mjs`）

| 項目 | 現況 |
|---|---|
| jsdom 使用站點 | 全專案一處：`parseArticle.mjs` 之 `new JSDOM(html, { url, virtualConsole })`；未設 `runScripts`／`resources` → 不執行 script、不載子資源、不發請求（帳本 R-JSDOM-QUIET） |
| 對呼叫端 console | 靜音（`new VirtualConsole()`）：jsdom 31 起畸形 CSS 會對預設 console 印「Could not parse CSS stylesheet」，已隔絕 |
| 對外結果之已知差異（相對 jsdom 30.x） | `style="DISPLAY:NONE"` 等屬性名大寫之 inline style 判為隱藏（與瀏覽器一致），README〈Breaking changes〉已載明 |
| 測試 | `test/unit-parseArticle.test.mjs` 46 案（不對外取資源、script 不執行、inline style 隱藏判定 18 列、不寫 console、錯誤邊界與輸入形態 15 列、title、站點接線 2 案）；另有多檔經 `parseArticle` 走到 Readability 路徑 |
| 巢狀上限（晚於 1.0.102） | 建 DOM 前估算超過 1000 層、或建 DOM 後量得超過 256 層者回 `parse-error`、`page nesting too deep`（`src/nestingDepth.mjs`；帳本 R-LINEAR-SCAN；測試 `unit-nestingDepth`）；adapter 之 `parse` 不受限 |

## 位址檢查、標題與文字、失敗歸因（2026-12-24，晚於 1.0.102；帳本 R-ADDR-GUARD、R-TITLE-TEXT、R-LINEAR-SCAN）

| 項目 | 現況 |
|---|---|
| 位址檢查 | 起點由呼叫端給定且本身在內網者不設限，其餘不得走到內網（`src/addressGuard.mjs`；網段與後綴在 `src/isInternalHost.mjs`）。curl 階逐跳查 DNS、釘住、至多 20 跳，收到轉址即結束該次請求而不讀其內容；瀏覽器各階查起點與最終網址。擋下者 `internal-address`，不重試、不升級；`finalUrl` 與 `url` 相同時頂層省略 |
| 名稱查不到 | 呼叫端給定之起點查詢逾時者，curl 階由 curl 自行查詢（不釘住、其後設限）；明確查無此名者失敗。查不到仍會續行者至多等 3 秒，單次嘗試內同一主機名不重查；查得者一律重查 |
| `198.18.0.0/15` | 由 DNS 查得者不算內網（透明代理之 fake-ip）；網址直接寫者仍算 |
| `finalUrl` | 一律不含帳密（`src/dropUrlAuth.mjs`）；curl 階無轉址者為輸入原樣 |
| 已知限制 | 瀏覽器各階不檢查途中轉址與子資源；經代理而本機查不到名稱者、起點查詢逾時者只判字面；DNS 混有內網與公開位址者，curl 階於無轉址時通過、有轉址時擋下，瀏覽器各階一律擋下；大量並行時之名稱查詢受 `UV_THREADPOOL_SIZE` 限制（帳本三） |
| 標題與文字 | 標題只經 `getHtmlTitleText`（取到 `</title` 為止，其間之 `<` 照留；沒有結束標籤者取到第一個 `<` 之前；晚於 1.0.109）、剝站名只經 `extractHtmlTitle`、片段轉純文字只經 `htmlToText`、去除註解與 script、style 只經 `dropNonText`；可見字數不計格式字元；對整份內容之比對皆為線性，逐站量測於 `unit-linearScan` |
| meta refresh | 不在 `<noscript>` 內且延遲不超過 10 秒者判為 `redirect`；其餘只在幾乎無正文時判；註解內者不計。內建判識器 19 條 |
| 失敗歸因與選項 | `launchCode`（本機起不了瀏覽器或 server；Camofox server 起得來而其瀏覽器起不來者無此欄，`message` 以 `tab creation failed` 起首，但該字樣亦可能為目標網站或網路之問題，須看其後之文字，判讀表見 README〈launchCode〉）；curl 階收過狀態碼之失敗結果一律帶 `httpCode`；確定性之啟動拒絕只嘗試 1 次（`isFatalLaunchCode`）；`opt.headers`（只及於 curl 階，只送往與起點同來源之各跳） |
| 測試守門 | `test/tools/noDns.mjs`：測試不得查真實 DNS、不得連往本機以外；接線盤點於 `unit-dnsGuard` |
| 測試 | `unit-dropUrlAuth`、`unit-isInternalHost`、`unit-addressGuard`、`unit-browserAddress`、`api-camofoxAddress`、`api-curlRedirect`、`unit-internalAddress`、`unit-customHeaders`、`unit-dnsGuard`、`unit-navigateWithRedirectWait`、`unit-estimateVisibleText`、`unit-inspectHtml`、`unit-htmlTitle`、`unit-linearScan`、`unit-nestingDepth` |
| 待辦 | w-playwright 提供「啟動拒絕可否重試」之判斷函數後，刪除自寫之代碼清單（回饋第 26 列）；wsemi 收「字面是否為內網」後改用（回饋第 28 列） |

## 編碼、站台規則之網址、內文文字、過程訊息與重試延遲（2026-12-30，晚於 1.0.107；帳本 R-DECODE、R-RULE-URL、R-DEEP-TEXT、R-CAMOFOX-START）

| 項目 | 現況 |
|---|---|
| curl 階之編碼 | 取位元組後由 `src/decodeHtml.mjs` 決定：依序為 BOM、回應標頭、XML 宣告（只限以 `<?xml` 起首者）、`<meta>`（只限 HTML；沒有內容型別標頭而以 `<?xml`、`<rss`、`<feed` 起首者不看，晚於 1.0.109）。名稱不可用者續看下一來源，皆無者 UTF-8。不猜測編碼；解碼後仍有大量 U+FFFD 者照樣回傳（帳本三） |
| 站台規則之比對 | adapter、`route`、內建站台判定一律以 `src/ruleUrl.mjs` 之正規化網址比對（前後空白、主機大小寫、`https:x`）；正規式規則另以原字串再試一次，任一命中即算。跳轉網址之目標只解一次，確為雙重編碼者才解第二次 |
| 推導之網址 | 由套件自行組出之網址（含 MSN 內容 API、跳轉目標）皆標為推導，走同一位址檢查，不得指向內部網路 |
| 瀏覽器階之文字 | `src/getDeepText.mjs` 走訪 `childNodes`，區塊邊界留分隔、插槽內容只取一次；略過 `script`、`style`、`noscript` 與非 HTML 元素（`svg`、`math`），不顯示之元素照取 |
| 標籤掃描 | `src/scanTags.mjs`：可見字數與巢狀估算略過註解、`script`、`style` 與屬性值內者 |
| 過程訊息 | 一律經 `src/logText.mjs`：網址只留協定、主機、埠與路徑；失敗結果之 `url`、`message` 自晚於 1.0.108 起亦同，成功結果不變 |
| 重試延遲 | `opt.baseDelayMs`、`opt.maxDelayMs`（四個抓取器皆收；`getRetryWaitMs.mjs` 之 `readRetryDelays`）；未給者 3～15 秒 |
| 時限 | curl 階之 `timeoutMs` 原值傳給 curl，不足 1 秒者以 1 秒計；Playwright 階於轉址完成後仍等 `postNavigationWaitMs` |
| Camofox server 之起動 | 以 `process.execPath` 起動（執行檔不是 node 者用 `PATH` 內之 `node`）；就緒前結束或起不來者帶 `E_SPAWN`、只試 1 次；逾時未就緒者帶 `E_START_TIMEOUT`、照常重試 |
| 巢狀估算不用 parse5 | 已量測：一般文章慢 4～8 倍，未關閉之格式標籤 2,000 個（33KB）須 2.2 秒；估算與實際層數之誤差見帳本三 |
| 測試 | `unit-decodeHtml`（19 案）、`unit-ruleUrl`（11）、`unit-getDeepText`（11）、`unit-scanTags`（7）、`unit-logText`（3）；接線案在 `unit-diagMask`、`unit-addressGuard`、`unit-playwrightWiring`、`unit-builtinAdapterMsn`、`api-fetchWebByCurl`、`api-camofoxAttempt`、`api-camofoxAddress` |
| 已知缺口（未修） | snapshot 以單引號包住之列，其內 `''` 不還原（帳本三）；宣告之編碼與內容不符者不改判，由使用端以 `opt.detectors` 處置（README〈Encoding〉） |

## 需瀏覽器之測試（帳本 R-TEST-BROWSER）

| 項目 | 現況 |
|---|---|
| 預設引擎 | Playwright 受管之 headless shell（缺檔時 `ensureChromium()` 下載一次）；有頭抓取器之案例亦同，不開視窗 |
| 安裝版 Chrome | 明示開啟：`WFETCHWEB_REAL_CHROME=1`（無頭）、再加 `WFETCHWEB_REAL_CHROME_HEADED=1`（有頭）。原 `WFETCHWEB_SKIP_HEADED` 已移除 |
| 守門 | `test/tools/browserGuard.mjs`＋`noBrowser.mjs`；測試 `test/unit-browserGuard.test.mjs` |
| 已知限制 | 守門只守測試行程直接起之行程；經 `cmd /c …` 等包裝再起瀏覽器、受測物另起之子行程（camofox server 起 Camoufox）不在內 |
| 未驗 | 明示開啟安裝版 Chrome 之跑法，本機自 2026-12-04 起未實跑（本機規範不得啟動安裝版） |

## 最近一次驗證

- 2027-01-02（同上一輪，另加瀏覽器關閉之時限，R-PW-CLOSE）：全套（`npm test`）**1416 passing／5 pending／0 failing**；新增 5 案中，關閉不返回與先取識別碼兩類對改前之檔轉紅。
- 2027-01-02（fw2151，晚於 1.0.109，標題之結尾、沒有內容型別標頭之 XML 之編碼、轉傳之 `opt`、單行化改用共用函數；node v26.15.1、`wsemi` 1.9.138）：全套（`npm test`，經測試鎖）**1411 passing／5 pending／0 failing**，pending 名單同前一次。
  同一批輸入以改前、改後之 `src` 對拍：標題 30,015 筆中不同者皆為「標題內含 `<` 而有結束標籤」，編碼 49,980 筆中不同者皆為「沒有標頭之 XML 而內文有 `<meta>`」，取文、可見字數與彭博解析 108,032 筆全同；標題另與 DOM 比對 2,000 筆全同。改動行之機械變異 75 個，補案後全殺。
  未驗：真 Camofox 與安裝版 Chrome（本輪不啟動）。
- 2027-01-01（fw2095，晚於 1.0.108，失敗結果之網址遮蔽、snapshot 之跳脫還原、屬性值含 `>` 之標籤；node v26、`wsemi` 1.9.135）：全套（以 `--parallel` 跑 `test/*.test.mjs`，經測試鎖）**1400 passing／5 pending／0 failing**，pending 名單同前一次。
  同一批輸入以改前、改後之 `src` 對拍：不含上列情形之頁面、標籤與快照逐值相同；抓取結果 45 筆中 9 筆只差遮蔽。 mutcheck 改動行之變異除 9 個為無窮迴圈而逾時、12 個等價外,存活者補案後全殺;未完成者為 `src/fetchWebByCamofox.mjs` 與 `src/runCamofoxAttempt.mjs` 一組:30 個中跑 8 個,`src/fetchWebByCamofox.mjs:179` 之後備值存活 2 個待處置,其餘 22 個未跑.
  未驗：真 Camofox 與安裝版 Chrome（本輪不啟動）。
- 2026-12-30（wf1891，晚於 1.0.107，兩件外審 14 條與重試延遲、XML 宣告之修正；node v26.15.1、`wsemi` 1.9.132）：全套（`npm test`，經測試鎖）**1371 passing／5 pending／0 failing**；pending 為前次之 4 案，另加 `api-camofoxAttempt`「server被訊號終止者…」（Windows 沒有訊號）。
  同一批輸入以改前、改後之 `src` 對拍 71,792 筆，不同者只有 `snapshotToHtml` 之外層引號（刻意修正）。逐項改回 46 處皆轉紅；改動行之機械變異（部分檔為抽樣）存活者皆已補案而轉為被殺，或列為等價。
  打包與 JSDoc 各試產一次於暫存夾，無錯誤；以試產之產物實跑 Big5 頁面、重試延遲、過程訊息與 shadow root 取文，皆符合。`dist/`、`docs/` 未更新。
  未驗：真 Camofox 與安裝版 Chrome（本輪不啟動）；Camofox 階之各案皆以假 server 驗。
  驗收補正後再跑全套，案數同上（改寫 2 案）：BOM 恆先於標頭，XML 宣告只對 `<?xml` 開頭之內容且先於 `<meta>`；兩項次序各改回一次皆轉紅。以真 Chromium 為對照隨機 1,400 頁：編碼宣告正確者全部相同；相異者只有宣告與內容不符之頁，與 Node 之 `big5` 不含香港增補字集（帳本〈已知限制〉）。
- 2026-12-26（晚於 1.0.104，外審後之末輪修正；node v26.15.1、`wsemi` 1.9.127）：全套（`npm test`，經測試鎖）**1279 passing／4 pending／0 failing**；pending 名單同前一次。`api-camofoxSession` 另連跑 3 次皆 33 案全過。
  分段拼接以已安裝之 `windowSnapshot` 為對照，隨機 1,500 種字數（1 至 98 萬字，內容含代理對、自帶提示列字樣者）逐字相同，隨機取一段刪去一字者皆回 `null`；不逾 80,000 字之 10 種情形，改前改後之結果與請求次數相同，只有字數不足者多帶 `retryable: false`。逐點改回 38 處（其中 3 處於兩層測試各驗一次，共 41 次）皆轉紅。以真 Camoufox（無頭）只抓本機頁面：20 段與 4,200 段之頁面皆取得全部段落，跑前跑後 `camoufox.exe` 之行程數相同。打包與 JSDoc 各試產一次於暫存夾，無錯誤；`dist/`、`docs/` 未更新。
- 2026-12-26（晚於 1.0.104；node v26.15.1、`wsemi` 1.9.127）：全套（`npm test`，經測試鎖）**1259 passing／4 pending／0 failing**；pending 名單同前一次，其中須明示開啟之實測 2 案另以 `WFETCHWEB_TEST_CAMOFOX=1` 單跑 `api-camofoxDriver`，12 案皆過。
  以真 Camoufox（無頭）只抓本機頁面：4,200 段之頁面取得全部段落，與 curl、Playwright 無頭階相同；不逾 80,000 字之三種頁面，改前改後逐欄相同。改動行之機械變異存活者皆已補案（重跑轉為被殺）或列為等價；補案為全套之後在 `unit-joinSnapshot`、`unit-camofoxOrphans` 各加一句斷言，該兩檔另跑 27 案皆過。打包與 JSDoc 各試產一次於暫存夾，無錯誤；`dist/`、`docs/` 未更新。
- 2026-12-26（晚於 1.0.103，發布前；node v26.15.1、`wsemi` 1.9.127）：全套（`npm test`，經測試鎖）**1207 passing／4 pending／0 failing**；pending 為須明示開啟之實測 2 案與 `unit-fetchWebByCamofox` 之環境相依 2 案。須起真 camofox server 之 7 案與 `api-fetchWebByCamofoxFlow` 皆已跑到。
  前一次全套有 1 案失敗：`unit-linearScan` 以經過時間 1 秒判定，全機滿載時線性者亦逾時；已確認掃描時間與長度成正比、與 1.0.103 相當，改量 CPU 時間、上限 10 秒，三種超線性之改法皆轉紅。
- 2026-12-25（晚於 1.0.103，Camofox 階之專用驅動，固定於 1.63.0）：單跑受影響之 23 檔，node v26.15.1 合計 **422 passing／11 pending／0 failing**；pending 為以 `CI=true` 略過而須起真 camofox server 者 7 案、須明示開啟之實測 2 案、`unit-fetchWebByCamofox` 之環境相依 2 案。node v24.24.0 單跑 `api-camofoxDriver`、`unit-camofoxDriverProtocol` 亦皆過。
  以真 Camoufox 135.0.1（無頭）只抓本機頁面：抓取一頁成功；還原含 localStorage 之 profile 成功且頁面讀得到所存之值，惟該次把單次請求之上限放寬為 90 秒（開分頁費時 16.8 秒；當時之上限 15 秒不足，已改，見回饋 #43）；1.64.0 還原同一種 profile 時開分頁即被拒。
  程式各項逐項改回皆使對應之案轉紅；三處版本一併改為 1.64.0、1.65.0、1.65.2、1.66.0、1.66.1 者皆使升版守門轉紅。
  打包與 JSDoc 各試產一次於暫存夾，無錯誤；試產之 dist 置於他處而以假 server 驗，攤平與 pnpm 佈局皆取得專用版本。`dist/`、`docs/` 未更新。
- 2026-12-24（晚於 1.0.102，審查後之修正；node v26.15.1）：單跑受影響之 50 個測試檔，合計 **974 passing／9 pending／0 failing**；pending 皆為須起 camofox server 者（該次以 `CI=true` 略過 7 案，另 2 案同前）。curl 相關之 3 檔以 curl 8.18.0、8.23.0 各跑一次皆過。49 項逐項改回皆使對應之案轉紅。
- 2026-12-24（同上，審查前；`wsemi` 1.9.125、`jsdom` 31.3.0）：全套（`mocha --parallel test/*.test.mjs`，經測試鎖）**1136 passing／2 pending／0 failing**；pending 同前（camofox 環境相依 2 案）。紅案皆於修前之 `src` 上轉紅。
  打包與 JSDoc 各試產一次於暫存夾，無錯誤；`dist/`、`docs/` 未更新。
  **待辦：改動行之機械變異尚未跑完**（帳本 R-ADDR-GUARD、R-TITLE-TEXT、R-LINEAR-SCAN 所涉各檔），1,461 個中跑了 478 個；已跑部分之存活者皆已補案或列為等價，補案尚未重跑證實。全套之後另加位址向量 12 列與可見文字 7 列（只動測試檔），下次跑全套時一併驗證。

- 2026-12-13（排程第 910 項，掛點讀取契約與 camofox server 環境）：全套（`test/*.test.mjs`，經測試鎖，載入網路守門預載）並行與循序各一次，皆 **936 tests／934 passing／2 pending／0 failing**（修前同法 910／908／2／0，差 26＝本輪新增案；pending 名單同前：camofox 環境相依 2 案）。把最終版 7 個新增或改動之測試檔放到 HEAD 之 `src`：288 案中 117 綠（掃描器自測、保持行為者）、171 紅（47 為新匯出不存在、115 斷言失敗、9 為例外）、0 逾時。機械變異（mutcheck）：八個 `src` 檔 369 項殺 360、8 項存活皆為等價（各附可重跑之自訂變異，其中 2 項附哨兵計數 0 次）、1 項同步懸置（`readDetectors` 迴圈條件反向）；`runCamofoxAttempt.mjs` 43/43 全殺。守門：0 次違規；瀏覽器只起 Playwright 受管之 headless shell（5 次，皆連回送位址之錯誤案）；連線只到 `127.0.0.1`／`localhost`／`::1`／`127.0.0.2`，無任何外連；既有夾具刻意起真 camofox `server.js` 而以假 server 佔同位址同埠使其 `EADDRINUSE` 退出（16 次，守門記錄、未拒絕；其內無瀏覽器 spawn，僅 yt-dlp 探測 3 次未安裝而失敗），涵蓋限制見經驗十四。外審 2 位（Go 方案 DeepSeek V4.1 Flash）共 13 條，屬實或部分屬實 11、誤報 2；其 #7（連線主機與綁定位址不一致）已修（`buildBaseUrl`）。
- 2026-12-09（排程第 1049 項，`opt.allowHeaded`）：全套（`mocha --parallel test/*.test.mjs`，經測試鎖）**715 passing／2 pending／0 failing**（前次 670＋新檔 45）；pending 名單與前次相同（camofox 環境相依 2 案）。新檔 `unit-allowHeaded` 45 案：修改前之 `src`（HEAD）上 19 passing／26 failing，修改後連跑 10 次皆過；`allowHeaded` 未給或 `true` 時對修改前版本之 936 次組合對拍 0 差異（工具以 5 種變異驗過）；變異檢查（64 變異體）殺 62、存活 2 為等價（`pick` 之 `redirect` 預設值、`getOptBool` 預設值，各有成對移除證據，自訂變異 6/6 殺）。瀏覽器 0 次啟動（測試皆經替身與 `noBrowser`）、不連網。經兩位外審（共 22 條，屬實 6、部分屬實 13、誤報 3）後，改動為測試案名與覆蓋、文件主句（adapter 先行之例外寫入主句）與 README 之 log 文字說明，外審後 `src` 無變動。
- 2026-12-05（排程第 896 項；`wsemi` 1.9.102）：`npm test`（經測試鎖，另掛離線守門預載）**670 passing／2 pending／0 failing**；pending 同前（camofox 環境相依 2 案）。終版連跑 5 次（含 `npm pack` 解開之目錄 1 次）皆同，新增與改動之 5 個測試檔連跑 20 次皆過；守門 0 筆非本機連線。瀏覽器只起 headless shell 與測試替身。本輪未建置 `dist`（以暫存建置冒煙）。
- 2026-12-04：`npm test`（不加任何預載擋法，經測試鎖）**604 passing／2 pending／0 failing**；pending 為 camofox 環境相依 2 案。瀏覽器行程只起 headless shell，安裝版 0 次，跑前跑後 Windows 錯誤密碼次數皆 0。
- 2026-11-14：`WFETCHWEB_SKIP_HEADED=1 npm test`（經測試鎖）**570 passing／11 pending／0 failing**（修前同法 524／11／0，差 46＝`unit-parseArticle` 新增案；pending 名單修前修後逐項相同）。有頭檔 `api-fetchWebByPlaywrightHeadFlow` 依規範略過，**該檔未跑**。跑前、跑後讀 Windows 錯誤密碼次數皆 0。
- 排程第 846 項之成果已提交（`c5a5bc2`）。
