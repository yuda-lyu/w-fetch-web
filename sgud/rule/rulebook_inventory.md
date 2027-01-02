# 規則帳本：盤點指令

索引見`rulebook.md`.

**盤點指令**（改動涉及某條規則時，動工前跑一次對照數字，改完再跑一次並於回報附輸出）：

| 規則 | 指令 | 現值 |
|---|---|---|
| 站台特化知識之分佈 | `node test/tools/auditSiteRules.mjs`（含掃描範圍自檢，漏掃即非零離開碼） | 站台全集 15、跨處出現 **3**（google／msn／weixin）。msn 已自 inspectHtml 移除（其真殼頁由 empty 接住），但新增為內建 fetch adapter（`defaultAdapters`＋`fetchMsn`），故仍跨處——路由與取得是兩種知識。跨處**不是缺陷**，理由見二之「C1 之裁決」 |
| HTTP 狀態檢核之抓取器涵蓋 | `grep -c "checkHttpStatus" src/fetchWebByCurl.mjs src/runPlaywright.mjs` | 各 2 行（匯入 1、呼叫 1）；camofox 取不到狀態碼（見三） |
| 判識器數 | `grep -c "type: DETECT" src/inspectHtml.mjs` 減 2（非成員：空字串入口、pass 出口） | 19（meta refresh 分強弱兩條，訊息相同） |
| 判識型別數 | `grep -c "^let DETECT_" src/constants.mjs` | 5 |
| 抓取方法數 | `grep -c "^let METHOD_" src/constants.mjs` 減 1（`METHOD_AUTO` 為輸入選項非方法名） | 5（含 `adapter`） |
| 使用端擴充點之錯誤邊界 | `ls src/*Contract.mjs` | 3：`adapterContract`／`detectorContract`／`fetchContract` |
| 掛點物件只在契約模組讀取（R-HOOK-READ） | `npx mocha --no-parallel test/unit-hookReadOwner.test.mjs`（含掃描器自測）；`rg -n "\b(isValidAdapter\|isValidDetector\|normalizeDetector\|isearr)\b" src --glob '!adapterContract.mjs' --glob '!detectorContract.mjs'`（扣註解後須 0） | 選項鍵 `'adapters'`／`'detectors'` 讀取站點 3（`fetchWeb` 1、`inspectHtml` 1、`runPlan` 1〔只轉交〕）；`runFetchSafely(` 2（`runPlan`）；`adapter.parse(` 1（`parseArticle`，回傳值只交 `normalizeParsed`）；`isearr` 於 `src` 為 0 |
| Camofox server 環境預設（R-CAMOFOX-ENV） | `rg -n "spawn\(" src`；`npx mocha --no-parallel test/api-camofoxAttempt.test.mjs` | 起第三方 server 之站點 1（`runCamofoxAttempt.mjs` 之 `spawn(getNodePath(), [...cfg.nodeArgs, cfg.camofoxServer])`），環境一律經 `buildServerEnv`，執行檔經 `getNodePath`（R-CAMOFOX-START） |
| Camofox 階之專用驅動（R-CAMOFOX-DRIVER） | `rg -n "nodeArgs\|camofoxDriverHook\|playwright-core-camofox" src package.json`；`npx mocha --no-parallel test/unit-camofoxDriverProtocol.test.mjs test/api-camofoxDriver.test.mjs` | 版本 1.63.0；取得 1（`fetchWebByCamofox`）、使用 1（`runCamofoxAttempt`）；匯入掛鉤檔者 0；掛鉤檔所匯入之非 Node 內建模組 0。已知不收而用不到之欄位 6、缺少之必要欄位 1 |
| Camofox 階之請求與清理（R-CAMOFOX-WHOLE） | `rg -n "request\(\|_fetchTimeout\(" src/runCamofoxAttempt.mjs`；`rg -n "truncated at char" src`（扣註解）；`rg -n "deps\.\w+ \|\| execProcess" src` | 請求 5 列：經 `request` 者 3、`request` 本體 1、就緒探測 1（另有 `_fetchTimeout` 本體 1 列）；提示列之字樣 1（`joinSnapshot`）；行程查詢 1、終止函數 1（皆在 `runCamofoxAttempt`） |
| 盤點腳本自檢之有效性 | `npx mocha test/unit-auditSelfCheck.test.mjs` | 5 條全綠；**逐一移除每個 SOURCES 條目都必須被抓到** |
| 失敗歸因數 | `node -e "import('./src/constants.mjs').then(m=>console.log(Object.keys(m.REASONS).length))"` | 25（2026-12-09 加 `headed-not-allowed`） |
| `routeByUrl` 之 pattern 組數 | `grep -c "_PATTERNS = \[" src/routeByUrl.mjs` | 5 |
| `runPlan` 單階管線之出口數與 adapterId 展開點 | `grep -c "return done(" src/runPlan.mjs`；`grep -c "\.\.\.stamp" src/runPlan.mjs` | 5（4 個失敗出口＋1 個成功出口）皆經 `done()`；`...stamp` 只出現 2 次（`done` 內對紀錄與結果各展開一次）。此前以 `rec: { method, ...stamp` 計數，只數得到已套者，新出口漏套時照樣回 5（複審指出） |
| Chromium 系之啟動一律經 w-playwright（w-playwright 帳本 R-PW-ONLY） | ``rg -n --glob '*.{mjs,js}' --glob '!**/node_modules/**' --glob '!**/dist/**' "(from\s+\|import\(\s*\|require\(\s*)['\"\`]playwright(-core)?['\"\`/]" .``；`rg -n --glob '**/package.json' --glob '!**/node_modules/**' '"playwright(-core)?"\s*:' .`；防空集合：同一正則對 w-playwright 之 `src/_pw.mjs` 須命中 | 0／0（別名 `playwright-core-camofox` 不在此列，見 R-CAMOFOX-DRIVER；2026-11-13 遷移後；`src`、`test`、`toolg`、根目錄腳本、含動態 import）。`dist/` 於發布時重產，不在範圍 |
| 可達瀏覽器之測試檔皆裝基底拒絕替身 | `npx mocha --no-parallel test/unit-browserGuard.test.mjs`（「接線盤點」諸案：以匯入封閉集取代原 `rg` 指令；2026-12-04 起） | 33 檔（2026-12-24 以 `test/tools/importGraph.mjs` 之 `closureOf` 實算）：28 檔直接匯入 `noBrowser`（27 個測試檔＋工具 `fetchedAtRunner`〔動態匯入〕）、5 個需瀏覽器之測試檔經 `sharedChrome`。新增者未加即判紅 |
| 瀏覽器啟動點全集（R-PW-WIRING） | `rg -n "wpw\.(launchChromium\|launchChromiumPersistent)\(" src` | 1：`src/runPlaywright.mjs` 之 `_runOnce`（無頭、有頭兩階以 `cfg.launch` 區分）。接線測試 `unit-playwrightWiring` 逐階斷言；逐點變異（改回不經 wpw 之寫法）見經驗八 |
| 瀏覽器關閉點全集（R-PW-CLOSE） | `rg -n "wpw\.closeBrowser\(" src`；`rg -n "^\s*(await )?browser\.close\(" src`（扣 JSDoc 範例） | 1／0：`src/runPlaywright.mjs` 之 `_runOnce` |
| 含有頭階（`headed`）之計畫站點全集與其准否剔除（R-ALLOW-HEADED） | `rg -c "'headed'" src/buildPlan.mjs`（得 7 行：4 個計畫站點＋`STEPS` 之鍵 1＋`METHOD_OPTIONS` 之值 1＋JSDoc 範例 1，後三者不是計畫站點）；`rg -n "pick\(\[[^]]*'headed'" src/buildPlan.mjs`（計畫站點）；`rg -n "headed" src --glob '!buildPlan.mjs' --glob '!fetchWeb*.mjs' -l`（其餘觸及有頭階之檔）；`rg -n "allowHeaded" src` | 計畫站點 **4**（`requiresHeaded`、`requiresJsRedirect`、`requiresHeadless`、階梯）＋指定 `method:'playwright-headed'` 經 `METHOD_OPTIONS` 之 1 處＝**5 條路徑**，皆經同一個 `pick`，剔除只在 `pick` 內（`allowHeaded` 之程式讀寫只在 `fetchWeb.mjs` 之 `getOptBool` 與 `buildPlan.mjs` 之參數；`runPlan.mjs`、`constants.mjs` 之命中僅為註解與 `reason` 字串，`runPlan` 不讀該值）。`requiresCamofox`、指定 `curl`／`playwright`／`camofox` 不含有頭階（不適用）。守門 `test/unit-allowHeaded.test.mjs` 逐站點斷言計畫鍵序列與逐站點變異（見該檔頭） |
| jsdom 使用站點全集與其接線（R-JSDOM-QUIET：解析不執行 script、不載子資源、不寫呼叫端 console） | `rg -c "new JSDOM\(" src`；`rg -c "new VirtualConsole\(\)" src`；`rg -c "^\s*(runScripts\|resources\|pretendToBeVisual)\s*:" src`（防空集合：把 `src/parseArticle.mjs` 之 `virtualConsole` 選項去掉之副本，第二條須減為 0） | 1／1／0（2026-11-14，jsdom 31.0.0；站點為 `src/parseArticle.mjs` 之 `new JSDOM`）。接線測試 `unit-parseArticle` 之「src內jsdom使用站點之接線」兩案由程式碼取得站點全集、逐點斷言（新增站點先紅）；逐點變異（去掉 `virtualConsole`；加 `resources:'usable'`）見經驗九。**日後若為任一站點設 `runScripts`／`resources`，須重新決定哪些 jsdomError 要轉印，並重跑經驗九之等價比對** |
| 位址檢查之接線（R-ADDR-GUARD） | `rg -n "createAddressGuard\(\|createBrowserAddressGuard\(" src --glob '!addressGuard.mjs'`；`rg -n "isInternalHost\(\|isInternalUrl\(" src`（扣註解） | 建立檢查者 3：`fetchWebByCurl`、`runPlaywright`（無頭、有頭共用）、`runCamofoxAttempt`；只看字面者 2：`routeByUrl` 之 `readRedirectTarget`、`runPlan` 之推導複驗。其餘命中皆在 `addressGuard`／`isInternalHost` 本體 |
| 查 DNS 之站點（R-ADDR-GUARD） | `npx mocha --no-parallel test/unit-dnsGuard.test.mjs`（「接線盤點」兩案） | `src` 內 1 處（`fetcherSeam.lookupOf`）；可達 `addressGuard` 之測試檔與工具 42 檔皆含 `noDns`（37 檔經 `noBrowser` 或 `sharedChrome`，5 檔直接匯入） |
| 去除註解與 script、style（R-TITLE-TEXT 之 4） | `rg -n "dropNonText\(" src`（扣註解與函數本體）；`rg -n "<script\|<style\|<!--" src`（扣註解；比對式除 `dropNonText` 外只餘取出特定資料區塊者） | 使用者 4：`estimateVisibleText`、`getHtmlTitleText`、`inspectHtml`（2 處：強弱各一）、`decodeHtml`；`scanTags` 另有 `RE_COMMENT`（同一規則之逐處比對） |
| 由原始 HTML 找標籤（R-TITLE-TEXT 之 7） | `rg -n "nextTag\(\|rawTextEnd\(" src`（扣本體與註解） | 使用者 2：`estimateVisibleText`、`nestingDepth` |
| 回應之編碼（R-DECODE） | `rg -n "decodeHtml\(\|TextDecoder\|encoding: '" src`（扣註解） | 解碼 1 處（`fetchWebByCurl`）；`TextDecoder` 只在 `decodeHtml`；`encoding:` 1 處，為 `'buffer'` |
| 規則比對之網址（R-RULE-URL） | `rg -n "ruleUrl\(" src`（扣本體與註解）；`rg -n "\.test\(url\)\|url\.match\(" src` | 使用者 4：`routeByUrl` 2、`fetchMsn` 1、`findAdapter` 1；直接比對原字串者只有 `findAdapter`（與 `ruleUrl` 並用） |
| 由套件推導之網址標層數（R-ADDR-GUARD 之 2） | `rg -n "_depth" src`（扣註解） | 標明者 2：`fetchWeb`（遞迴）、`fetchMsn`（內容 API） |
| 重試延遲之讀取 | `rg -n "readRetryDelays\(opt\)" src`（扣註解與本體） | 3：`fetchWebByCurl`、`runPlaywright`（無頭、有頭共用）、`fetchWebByCamofox`；與 `withRetry(` 之呼叫站點數相同 |
| 對外 `finalUrl` 去帳密（R-ADDR-GUARD 之 6） | `rg -n "finalUrl:" src`（扣註解與 `opt`、`meta` 之轉傳） | 產生 `finalUrl` 之站點 5，皆經 `dropUrlAuth`：`fetchWebByCurl` 2（成功、擋下）、`runPlaywright` 1、`runCamofoxAttempt` 1、`addressGuard.createBrowserAddressGuard` 1；其餘為轉傳 |
| 標題文字之取得（R-TITLE-TEXT） | `rg -n "getHtmlTitleText\(\|extractHtmlTitle\(" src`（扣註解與函數本體）；`rg -n "<title" src`（扣註解與組出 HTML 之三處後，比對式須只在 `getHtmlTitleText`） | 取 `<title>` 者 2：`inspectHtml`（判識）、`extractHtmlTitle`（剝站名）；後者之使用者 2：`parseBloomberg`、`parseGelonghui` |
| 對整份內容之比對（R-LINEAR-SCAN） | `npx mocha --no-parallel test/unit-linearScan.test.mjs`；`rg -n "\.(match\|matchAll\|replace\|search)\(/\|/i?\.test\(c\.html\)" src`（扣註解，逐一對照站點全集） | 量測之站點 9（見規則；`decodeHtml` 以內容、內容型別各量一次）；`parseArticle` 之巢狀上限 1 處 |
