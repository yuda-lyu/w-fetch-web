# 規則帳本

本檔為特有之規則帳本,為要求程式碼須長成什麼樣,包含軸、單一擁有者、已知限制、破壞性變更紀錄,由agent自行編列、擴充與維護.

**盤點指令**（改動涉及某條規則時，動工前跑一次對照數字，改完再跑一次並於回報附輸出）：

| 規則 | 指令 | 現值 |
|---|---|---|
| 站台特化知識之分佈 | `node test/tools/auditSiteRules.mjs`（含掃描範圍自檢，漏掃即非零離開碼） | 站台全集 15、跨處出現 **3**（google／msn／weixin）。msn 已自 inspectHtml 移除（其真殼頁由 empty 接住），但新增為內建 fetch adapter（`defaultAdapters`＋`fetchMsn`），故仍跨處——路由與取得是兩種知識。跨處**不是缺陷**，理由見二之「C1 之裁決」 |
| HTTP 狀態檢核之抓取器涵蓋 | `grep -c "checkHttpStatus" src/fetchWebByCurl.mjs src/runPlaywright.mjs` | 各 1；camofox 取不到狀態碼（見三） |
| 判識器數 | `grep -c "type: DETECT" src/inspectHtml.mjs` 減 2（非成員：空字串入口、pass 出口） | 18 |
| 判識型別數 | `grep -c "^let DETECT_" src/constants.mjs` | 5 |
| 抓取方法數 | `grep -c "^let METHOD_" src/constants.mjs` 減 1（`METHOD_AUTO` 為輸入選項非方法名） | 5（含 `adapter`） |
| 使用端擴充點之錯誤邊界 | `ls src/*Contract.mjs` | 3：`adapterContract`／`detectorContract`／`fetchContract` |
| 掛點物件只在契約模組讀取（R-HOOK-READ） | `npx mocha --no-parallel test/unit-hookReadOwner.test.mjs`（含掃描器自測）；`rg -n "\b(isValidAdapter\|isValidDetector\|normalizeDetector\|isearr)\b" src --glob '!adapterContract.mjs' --glob '!detectorContract.mjs'`（扣註解後須 0） | 選項鍵 `'adapters'`／`'detectors'` 讀取站點 3（`fetchWeb` 1、`inspectHtml` 1、`runPlan` 1〔只轉交〕）；`runFetchSafely(` 2（`runPlan`）；`adapter.parse(` 1（`parseArticle`，回傳值只交 `normalizeParsed`）；`isearr` 於 `src` 為 0 |
| Camofox server 環境預設（R-CAMOFOX-ENV） | `rg -n "spawn\(" src`；`npx mocha --no-parallel test/api-camofoxAttempt.test.mjs` | 起第三方 server 之站點 1（`runCamofoxAttempt.mjs` 之 `spawn('node', [cfg.camofoxServer])`），環境一律經 `buildServerEnv`；api-camofoxAttempt 23 案 |
| 盤點腳本自檢之有效性 | `npx mocha test/unit-auditSelfCheck.test.mjs` | 5 條全綠；**逐一移除每個 SOURCES 條目都必須被抓到** |
| 失敗歸因數 | `node -e "import('./src/constants.mjs').then(m=>console.log(Object.keys(m.REASONS).length))"` | 25（2026-12-09 加 `headed-not-allowed`） |
| `routeByUrl` 之 pattern 組數 | `grep -c "_PATTERNS = \[" src/routeByUrl.mjs` | 5 |
| `runPlan` 單階管線之出口數與 adapterId 展開點 | `grep -c "return done(" src/runPlan.mjs`；`grep -c "\.\.\.stamp" src/runPlan.mjs` | 5（4 個失敗出口＋1 個成功出口）皆經 `done()`；`...stamp` 只出現 2 次（`done` 內對紀錄與結果各展開一次）。此前以 `rec: { method, ...stamp` 計數，只數得到已套者，新出口漏套時照樣回 5（複審指出） |
| Chromium 系之啟動一律經 w-playwright（w-playwright 帳本 R-PW-ONLY） | ``rg -n --glob '*.{mjs,js}' --glob '!**/node_modules/**' --glob '!**/dist/**' "(from\s+\|import\(\s*\|require\(\s*)['\"\`]playwright(-core)?['\"\`/]" .``；`rg -n --glob '**/package.json' --glob '!**/node_modules/**' '"playwright(-core)?"\s*:' .`；防空集合：同一正則對 w-playwright 之 `src/_pw.mjs` 須命中 | 0／0（2026-11-13 遷移後；`src`、`test`、`toolg`、根目錄腳本、含動態 import）。`dist/` 於發布時重產，不在範圍 |
| 可達瀏覽器之測試檔皆裝基底拒絕替身 | `npx mocha --no-parallel test/unit-browserGuard.test.mjs`（「接線盤點」諸案：以匯入封閉集取代原 `rg` 指令；2026-12-04 起） | 25 檔（2026-12-09 以 `test/tools/importGraph.mjs` 之 `closureOf` 實算）：20 檔直接匯入 `noBrowser`（19 個測試檔＋工具 `fetchedAtRunner`〔動態匯入〕）、5 個需瀏覽器之測試檔經 `sharedChrome`。本欄舊值「21 檔：16＋5」於本輪前已過時（本輪新增之 `unit-allowHeaded` 為其中 1 檔）。新增者未加即判紅 |
| 瀏覽器啟動點全集（R-PW-WIRING） | `rg -n "wpw\.(launchChromium\|launchChromiumPersistent)\(" src` | 1：`src/runPlaywright.mjs` 之 `_runOnce`（無頭、有頭兩階以 `cfg.launch` 區分）。接線測試 `unit-playwrightWiring` 逐階斷言；逐點變異（改回不經 wpw 之寫法）見經驗八 |
| 含有頭階（`headed`）之計畫站點全集與其准否剔除（R-ALLOW-HEADED） | `rg -c "'headed'" src/buildPlan.mjs`（得 7 行：4 個計畫站點＋`STEPS` 之鍵 1＋`METHOD_OPTIONS` 之值 1＋JSDoc 範例 1，後三者不是計畫站點）；`rg -n "pick\(\[[^]]*'headed'" src/buildPlan.mjs`（計畫站點）；`rg -n "headed" src --glob '!buildPlan.mjs' --glob '!fetchWeb*.mjs' -l`（其餘觸及有頭階之檔）；`rg -n "allowHeaded" src` | 計畫站點 **4**（`requiresHeaded`、`requiresJsRedirect`、`requiresHeadless`、階梯）＋指定 `method:'playwright-headed'` 經 `METHOD_OPTIONS` 之 1 處＝**5 條路徑**，皆經同一個 `pick`，剔除只在 `pick` 內（`allowHeaded` 之程式讀寫只在 `fetchWeb.mjs` 之 `getOptBool` 與 `buildPlan.mjs` 之參數；`runPlan.mjs`、`constants.mjs` 之命中僅為註解與 `reason` 字串，`runPlan` 不讀該值）。`requiresCamofox`、指定 `curl`／`playwright`／`camofox` 不含有頭階（不適用）。守門 `test/unit-allowHeaded.test.mjs` 逐站點斷言計畫鍵序列與逐站點變異（見該檔頭） |
| jsdom 使用站點全集與其接線（R-JSDOM-QUIET：解析不執行 script、不載子資源、不寫呼叫端 console） | `rg -c "new JSDOM\(" src`；`rg -c "new VirtualConsole\(\)" src`；`rg -c "^\s*(runScripts\|resources\|pretendToBeVisual)\s*:" src`（防空集合：把 `src/parseArticle.mjs` 之 `virtualConsole` 選項去掉之副本，第二條須減為 0） | 1／1／0（2026-11-14，jsdom 31.0.0；站點為 `src/parseArticle.mjs` 之 `new JSDOM`）。接線測試 `unit-parseArticle` 之「src內jsdom使用站點之接線」兩案由程式碼取得站點全集、逐點斷言（新增站點先紅）；逐點變異（去掉 `virtualConsole`；加 `resources:'usable'`）見經驗九。**日後若為任一站點設 `runScripts`／`resources`，須重新決定哪些 jsdomError 要轉印，並重跑經驗九之等價比對** |

**R-OPT-READ（呼叫端 opt 一律經 `src/getOpt.mjs`；2026-12-05）**

- 讀鍵用 `getOptBool／PInt／P0Int／Port／Str／Arr／Obj／Fun`（內部為 wsemi `getOptReader`：一般物件、自有屬性、讀取拋錯視為未給、`debug` 警告）；轉傳複本用 `copyOpt`，**不得** `opt.x`、`opt?.x`、`{ ...opt }`。埠號用 `getOptPort`（1～65535），其餘整數類上限為計時器上限。
- 盤點：`rg -n "opt\??\.[A-Za-z_]+|\.\.\.opt\b" src` 扣除註解／JSDoc 只餘 1 行（`runCamofoxAttempt` 之 `_fetchTimeout` 內部 fetch 設定，非呼叫端 opt）。
- 不在範圍：使用端掛點物件（adapter、判識器）之屬性讀取——見 R-HOOK-READ。
- 守門：`test/unit-getOpt`、`unit-optContract`、`api-camofoxAttempt` 之 port 接線案。

**R-DIAG-MASK（含憑證之路徑輸出前遮罩；2026-12-05，使用端裁示只修含憑證之路徑）**

- 範圍：網址帳密與 `password／token／secret／api_key` 類鍵值（wsemi `maskDiagText` 內建樣式，不另加清單）；curl 錯誤含整行命令、Playwright 導航錯誤含網址、轉址提取與內網複驗之網址、重試退避訊息、例外訊息。
- 例外值轉訊息一律 `src/errText.mjs`（wsemi `getErrorMessage`＋固定退路＋`maskDiagText`），不寫 `err.message || String(err)`。
- 不遮：結果之 `url`／`finalUrl` 資料欄；adapter 自報之 `message`（`adapterContract` 保留原值；只在印出時遮）；`key=`、`sig=` 等非內建鍵名。
- 盤點：`rg -n "\.message \|\| String|String\(err\)" src` 只得 `errText.mjs` 之註解；`rg -n "errText\((err|lastErr)\)" src` 得 10 站；`rg -n "maskDiagText\(" src` 得 6（含 `errText` 本體）；`rg -n "console\.(log|warn|error)\(|process\.stderr\.write\(" src` 扣除 JSDoc 範例之活站點須逐一判定「遮罩／固定詞彙」（現 10 站）。
- 守門：`test/unit-diagMask`、`unit-playwrightWiring`（假瀏覽器段）、`api-camofoxAttempt`。

**R-DATE-WSEMI（日期處理用 wsemi，不自寫曆法運算；2026-12-04）**

- 本地時間字串取自 wsemi（`now2str`），不以 `getFullYear`／`getMonth`／`padStart` 等自行組字；時間戳之擁有者仍只有 `src/fetchedAt.mjs`。
- wsemi 無對應格式者（ISO 8601 UTC 含毫秒）用內建 `toISOString`。
- 本套件不宣告 `dayjs`（由 `wsemi` 之相依提供），亦不直接匯入。
- 盤點：`rg -l "\b(toISOString|toLocale(Date|Time)?String|DateTimeFormat|getFullYear|getMonth|getDate|getHours|getMinutes|getSeconds|dayjs|now2str|now2strp|nowms2str|nowms2strp|nowDay2str|genClockTZ)\b" src` 只得 `src/fetchedAt.mjs`；`rg -n "from ['\"]dayjs" src test toolg` 與 `rg -n "\"dayjs\"" package.json` 皆 0 行。守門：`test/unit-fetchedAtContract.test.mjs`「src內不得有第二處時間戳實作」（以同一組識別字比對 `src` 含子資料夾之 `.mjs`／`.js`／`.cjs`，命中清單恰為本模組；含註解中之字樣，寧可多報）與「fetchedAt.mjs不以本地欄位自行組字」。
- 語意：`fetchedAt`（`fetchWeb`）為**執行環境之本機時間**，隨主機時區是刻意的契約；測試以 node 子行程之 `env.TZ` 指定時區並斷言 `getTimezoneOffset()` 已生效（不用 shell 之 `TZ=` 前綴）。取值時機之測試比牆鐘字面值，不把無偏移之字串解析回時刻（夏令回撥之重複時段會解錯）。
- `now2str` 自 wsemi 1.9.98 起不經 `dayjs`（原「使用端啟用 `preParsePostFormat` 外掛時數字隨語系」之限制已消除）；年份超出 0000～9999 時回 `''`，`fetchedAtLocal` 亦回 `''`、不拋錯（本函數在彙整結果時呼叫，拋錯即使 `fetchWeb` reject）。

**R-TEST-BROWSER（預設測試不得啟動安裝版或完整版瀏覽器；2026-12-04）**

- `npm test` 預設只可啟動 Playwright 受管之 headless shell；安裝版 Chrome／Edge、完整版 Chromium 一律不啟動（Windows 上每啟動一個此類根行程即累積一次錯誤密碼登入，10 分鐘 10 次鎖帳號；發布與連動流程直接跑 `npm test`）。
- 安裝版只在明示開啟時啟動：`WFETCHWEB_REAL_CHROME=1`（無頭）、再加 `WFETCHWEB_REAL_CHROME_HEADED=1`（有頭）；只認 `'1'`。Edge 與完整版 Chromium 恆不放行。
- 產品之瀏覽器選取（`cfg.launch` 之 `channel`、`headless`）不因測試改動；引擎替換只在 `test/tools/sharedChrome.mjs` 之替身內。
- 守門兩層（`test/tools/browserGuard.mjs`，經 `noBrowser` 匯入生效）：行程層攔 `child_process`（含 `shell` 指令字串）；拒絕替身遇非 headless shell 之啟動要求。兩者皆另以 `setImmediate` 拋未捕捉例外使當前案例失敗（`nextTick` 於 Playwright 啟動路徑內會丟失，見經驗十一）。
- 接線盤點（`test/unit-browserGuard.test.mjs`）：匯入封閉集到 `src/runPlaywright.mjs` 之測試檔與工具含 `noBrowser`；匯入 `child_process` 之測試檔含 `browserGuard`；`setBrowserTypeForTest` 只在 `noBrowser`、`sharedChrome`、`unit-playwrightWiring`；測試不呼叫 `launchChromium`、`test`／`src` 不直接匯入 `playwright`／`puppeteer`。
- 測試中以子行程驗「解析不到安裝版」時，`PROGRAMFILES` 須與 `ProgramW6432` 一併指定（Windows 以後者覆蓋前者）。

**R-ALLOW-HEADED（`opt.allowHeaded`：呼叫端可禁止升到 Playwright 有頭階；2026-12-09，排程第 1049 項、Gitea #324 之使用端需求）**

- 動機：無人值守之呼叫（子代理、排程）以 `method:'auto'`（含四條網域分流）遇 403／挑戰頁即升到 `playwright-headed`，於使用者桌面開出可見之瀏覽器視窗；原先無「不准升到有頭」之選項，呼叫端亦無法在不重寫網域分流之下排除該階（指定單一 `method` 會同時失去分流與轉址旗標）。**機制歸套件、要不要有頭歸呼叫端**（`CLAUDE.md` 原則一）。
- 規則：
  1. `opt.allowHeaded`（Boolean，預設 `true`＝既有行為）由 `fetchWeb` 經 `getOptBool` 讀一次；給了而非布林者視為未給、採 `true`（與既有布林選項一致，主控跨套件規格〈輸入參數之檢測機制〉K3；本鍵不屬該規格 §4 之 K3 例外鍵）。
  2. `false` 時 `buildPlan(url, method, doInspect, hasFetchAdapter, allowHeaded)` 自**全部**含 `headed` 之計畫剔除該階，其餘階之次序不變（剔除只在 `pick`，單一擁有者）。計畫仍是純資料：`allowHeaded` 以參數傳入，`buildPlan` 不捕捉 opt、不讀共享狀態；被剔除之階以 `skips: [{ at, rec }]` 回報（`at`＝該階原位在剔除後計畫中之索引）。
  3. 被剔除之階於結果之 `attempts` 留一列 `{ method: 'playwright-headed', status: 'skipped', reason: 'headed-not-allowed', message }`，由 `runPlan` 於輪到原位時推入（**只在階梯實際走到該階之位置時出現**；前一階已成功、或 adapter 收攤而未續走者不出現）。`status` 值域由三種增為四種（第四種只在 `allowHeaded:false` 時出現，既有呼叫端不受影響）。
  4. 明給 `method:'playwright-headed'` 而 `allowHeaded:false`：兩者矛盾以禁止為準——不啟動任何瀏覽器，回 `status:'error'`、`reason:'headed-not-allowed'`、`attempts` 為該略過列，不 reject。**例外為命中之 adapter 之 fetch 階**：它照常先行（`opt.method` 本不影響 adapter，見 `fetchWeb` JSDoc；adapter 不是瀏覽器，禁止未被違反），故 adapter 成功即回其成功結果；adapter 宣告 `fallback:false` 而收攤者回該 adapter 自報之 `reason`、無略過列；adapter 失敗而續走者才輪到略過列（頂層 `reason` 為 `headed-not-allowed`）。三種皆有測試鎖住。
  5. 本鍵之 log：`allowHeaded:false` 時網域分流之說明文字不得宣稱「跳到 playwright-headed」（`requiresHeaded` 分流）；階梯跳過有頭階時印一行略過訊息（受 `useShowLog` 控制）。`allowHeaded` 未給或 `true` 時計畫、`attempts`、log 文字逐字不變。
  6. 不在範圍：Camofox 階（其 server 以無頭啟動）；使用端直接呼叫之 `fetchWebByPlaywrightHead`（那是明確要求有頭之呼叫，不經計畫）。
- 站點全集與盤點：見上方盤點指令表之「含有頭階之計畫站點全集」列；5 條路徑（一般階梯、`requiresHeaded`、JS 轉址、SPA、指定 `playwright-headed`）。新增任一含 `headed` 之計畫路徑時，須經同一個 `pick`。
- 守門：`test/unit-allowHeaded.test.mjs`（`buildPlan` 5 路徑 × 2 值之計畫鍵序列與略過資料；`fetchWeb` 以 `_fetchers` 替身驗 `playwrightHead` 呼叫次數、`attempts`、camofox 照常、`true`／未給與修改前逐字相同、矛盾組合、非布林之處置）。

**R-HOOK-READ（使用端掛點物件之欄位只在契約模組讀一次成快照，下游只讀快照；2026-12-13，排程第 910 項）**

- 動機：adapter 條目、`opt.adapters`／`opt.detectors` 陣列、判識器、`parse`／`fetch`／抓取器之回傳值皆為使用端物件，其欄位可為取值器（Proxy、類別 getter），疊代器亦可拋錯。此前檢核（`isValidAdapter`）、挑選（`findAdapter`）、取用（`runPlan`、`parseArticle`）各讀一次同一欄位——「檢查之值」不等於「使用之值」，且每個使用處都得自帶錯誤邊界，漏一處即使 `fetchWeb` reject（違反其「不會 reject」之契約；`useDefaultAdapters:false` 時陣列讀取拋錯更被視為空陣列而靜默改走預設解析）。
- 規則：
  1. 讀取者唯一：adapter 條目 `adapterContract.readAdapter`（讀序 id、match、parse、fetch，合法才續讀）與 `readAdapterFlags`（命中後才讀 inspect、fallback）；`opt.adapters` 陣列 `readAdapterList`；判識器 `detectorContract.readDetector`／`readDetectors`（讀序 type、message、test、evidence、id；逐項隔離）；`parse` 回傳值 `normalizeParsed`；`fetch`／抓取器回傳值 `fetchContract.runFetchSafely`（依 status 只讀該分支用得到之欄位）。每欄只讀一次。
  2. 快照之函數欄為 `Reflect.apply(f, 使用端原物件, args)` 之包裝：物件字面量以 `this` 取其他欄位、類別實例之私有欄位與私有方法照常可用；RegExp 之 `match` 保留原實例。
  3. 讀取拋錯一律回報、不 reject：adapter 或其陣列→`adapter-error`（`attempts` 為 `[]`，不發請求）；判識器→只略過該項並（`useShowLog` 開啟時）警告指出索引與欄位；`parse` 回傳值→`parse-error`；`fetch` 回傳值→`adapter-fetch-error`（不落回）；內建抓取器位置→`fetcher-error`。訊息一律固定詞彙（`invalid opt.adapters[i].key: must be a readable value`、`invalid opt.adapters: must be a readable array`、`invalid opt.detectors…`、`<前綴>returned unreadable result`），**不附取值器之錯誤文字、不回顯值**（跨套件規格 V19、V20）。
  4. 失敗結果之 `message` 非字串且非 `undefined`／`null` 者：數字與 Symbol 轉字串，其餘改固定詞彙；判識器 `message` 函數回傳非字串者改 `'detector <id> matched'`；判識器 `test` 回傳 Promise 者標記已處理、略過該項並警告。
  5. 下游模組不得再呼叫 `isValidAdapter`／`isValidDetector`／`normalizeDetector`／`isearr`（保留為對外 API 與讀取契約之投影；`isearr` 會吞讀取錯誤回 false，A10 之成因），不得直接索引、展開、遍歷傳入之使用端陣列。
  6. 快照之壽命：adapter 與其陣列於每次 `fetchWeb` 呼叫讀一次（階梯升級跨多階共用）；**判識器於每次 `inspectHtml` 呼叫（階梯每一階各一次）各讀一次**，故同一次 `fetchWeb` 內，判識器欄位於階間被使用端改寫時，後一階讀到新值（單次 `inspectHtml` 內不變）。`opt.adapters` 陣列以展開（疊代器）讀取，`opt.detectors` 陣列只以索引逐項讀取（不使用疊代器；README 判識器節只述索引與欄位之讀取拋錯）。
- 站點全集（來源→讀取者→下游讀快照者）：`opt.adapters`→`fetchWeb`（`getOptArr` 後交 `readAdapterList`）→`findAdapter`（再讀一次為備援，兩者互為備援，單獨移除其一變異存活、成對移除即紅，見經驗十四）→`runPlan`、`parseArticle`、`fetchWeb`（`hit.adapter.fetch` 之 `isfun`）；`opt.detectors`→`inspectHtml`（`readDetectors(getOptArr(opt,'detectors',[]))`；`runPlan` 只轉交）；`parse` 回傳值→`parseArticle`→`normalizeParsed`；`fetch`／抓取器回傳值→`runPlan` 2 站→`runFetchSafely`。
- 範圍外（已知，未修）：`getOptArr` 把「整個已撤銷之 Proxy 作為 `opt.adapters`／`opt.detectors`」視為未給（讀取拋錯＝未給，屬 R-OPT-READ 之既有語意，不報錯亦不警告）。
- 破壞性之處（已列 README〈Breaking changes〉）：掛點執行中改寫自身欄位者不再生效；判識器 `message`／`test` 之 `this` 由正規化複本改為使用端原物件；失敗 `message` 非字串之正規化；`test` 須同步。
- 守門：`test/unit-hookNoReject.test.mjs`（整條管線，54 案）、`unit-adapterContract`／`unit-detectorContract`／`unit-findAdapter`／`unit-fetchContract`（契約模組，含各欄只讀一次、讀序短路、`this`、快照不隨改寫而變）、`unit-hookReadOwner`（結構：站點全集、舊寫法不回流，附掃描器自測）。手寫變異 M6–M15、M17–M20 見經驗十四；機械變異（mutcheck，對相對 HEAD 之改動行）涵蓋 `adapterContract`、`constants`、`detectorContract`、`fetchContract`、`fetchWeb`、`finalizeResult`、`findAdapter`、`inspectHtml` 八檔 369 項，殺 360，餘 8 項為等價（各附可重跑之自訂變異與哨兵）與 1 項「同步懸置」（`readDetectors` 迴圈條件反向使清單長度為 0 時同步無窮迴圈，無法轉紅案，經驗十四）。

**R-CAMOFOX-ENV（本套件起第三方 server 時之環境預設；2026-12-13，排程第 910 項）**

- 動機：`@askjo/camofox-browser` 以 `CAMOFOX_CRASH_REPORT_ENABLED !== 'false'` 判定當機回報為**開啟**（含未設、空字串、`'FALSE'`、`'0'`），server 當機時把錯誤文字與環境資訊（可能含內網主機名、本機路徑）送往第三方端點；`CAMOFOX_BIND_HOST` 未設時 `listen` 不指定位址而綁全部介面，且未設存取金鑰時無驗證，抓取期間同網段可驅動本機瀏覽器。兩者皆「呼叫端不知有此開關、預設即外送／開放」之靜默行為。**機制歸套件、要不要外送歸呼叫端**（`CLAUDE.md` 原則一）。
- 規則（單一擁有者 `runCamofoxAttempt.mjs` 之 `buildServerEnv`）：
  1. 當機回報預設關：傳 `CAMOFOX_CRASH_REPORT_ENABLED=false`；只有**呼叫端行程**之同名環境變數經 wsemi `cbol` 判為 `true`（去前後空白之小寫 `true`）才傳 `'true'`；`''`、`'FALSE'`、`'TRUE'`、`'0'`、`'1'`、`'yes'` 皆傳 `'false'`。`CAMOFOX_CRASH_REPORT_URL` 等其餘變數原樣帶入。
  2. 綁定位址預設 `127.0.0.1`：呼叫端行程未設或僅空白時傳 `CAMOFOX_BIND_HOST=127.0.0.1`，已設者（去前後空白後非空）以該值傳、不覆蓋。連線之 base 隨 server 實際綁定之位址（單一擁有者 `buildBaseUrl(env, port)`，讀 `buildServerEnv` 所組環境中之 `CAMOFOX_BIND_HOST`）：預設之 `127.0.0.1` 連 `127.0.0.1`（不經 `localhost`，以免同埠另有他人綁在 `::1` 時被帶走）；萬用位址（`0.0.0.0`、`::`、`[::]`）連 `localhost`；IPv6 字面加方括號（`::1`→`[::1]`）；其餘（`localhost`、具體 IPv4、主機名）連該位址本身。**判準是「server 綁在哪就連哪」**——此前使用端自設具體位址（如區網之具體 IPv4、`127.0.0.2`）時仍連 `localhost`，server 只綁該位址而連不到，整個階被判失敗（2026-12-13 外審指出，原註解與 README 只寫「使用端自設者連 `localhost`」，未涵蓋此情形）。
  3. 不改寫呼叫端之 `process.env`（只作用於本次起之 server 行程）；Windows 環境變數不分大小寫：讀取走 `process.env`（不分大小寫），寫入前於展開後之複本刪同名異大小寫鍵（`_setEnvKey`），避免 server 收到兩個同名鍵。
- 站點全集：本套件起第三方 server 行程之站點只有 `runCamofoxAttempt.mjs` 之 `spawn('node', [cfg.camofoxServer])`（`rg -n "spawn\(" src`＝1）；curl 與 Playwright 啟動不屬此規則（Playwright 經 `w-playwright`，見 R-TEST-BROWSER）。
- 測試夾具：假 server 一律綁 `127.0.0.1`（`test/tools/camofoxServerFake.mjs`，並於 `CAMOFOX_BIND_HOST` 設為他值時拋錯，使夾具與產品之綁定同向）；`test/tools/camofoxScriptServer.mjs` 之 `envFile`／`host` 模式回報 server 實收之環境與綁定位址，`hostFile` 模式逐列記錄各請求所帶之 `Host` 標頭（＝本套件實際連線所用之主機與埠）。Windows 上「未指定位址之 listener 不擋後起之 `127.0.0.1` 同埠 listener」，故昔日以占埠假 server 阻擋真 server 之寫法在綁定改變後失效，見經驗十四。
- 守門：`test/api-camofoxAttempt.test.mjs`「server環境之當機回報開關與綁定位址」14 案（假 server 子行程回報實收環境；`buildServerEnv` 表列；win32 小寫鍵；`process.env` 未被改寫；`::1` 誘餌 server 證明 base 為 `127.0.0.1`；`buildBaseUrl` 表列，並以夾具記錄之 `Host` 標頭驗預設、萬用位址、具體位址、IPv6 各情形；win32 大小寫鍵去重）。手寫變異 M1–M5、M16 見經驗十四；機械變異（mutcheck）對 `runCamofoxAttempt.mjs` 改動行 43 項全殺。

## 〇、輸入空間之軸（建表與審查的起點）

凡要對本套件建笛卡兒表（全域 §2.1 第 3 條），軸取自下表；**成員數以 grep 自碼取得，不憑記憶**。

| 軸 | 成員 | 取得方式 |
|---|---|---|
| 抓取方法 | 5：curl／playwright-headless／playwright-headed／camofox／adapter | `constants.mjs` 之 `METHOD_*`（`adapter` 為使用端 fetch 掛點所取得，不對應任何內建抓取器） |
| adapter 掛點 | 3：fetch／inspect／parse | `adapterContract.mjs` 之輸入契約；三者各自獨立可只註冊其一 |
| 內容形態 | 2：`raw`／`synthesized` | `extractPageContent` 三出口、`snapshotToHtml` 恆為合成 |
| 判識器 | 18 | `inspectHtml.mjs` 之 `DETECTORS`（grep `type: DETECT` 得 20，扣除非成員 2 處） |
| 判識器來源 | 2：內建／使用端註冊（`opt.detectors`） | `inspectHtml` 合併清單處 |
| 判識型別 | 5：pass／captcha／verify／redirect／empty | `constants.mjs` 之 `DETECT_*`；使用端可註冊者為其中 4 種（不含 pass） |
| 證據形態 | 2：structural／semantic | `DETECTORS` 各項之 `evidence` |
| 證據強度 | 2：strong／weak | `DETECTORS` 各項之 `strength`；**僅內建有此軸**，使用端判識器不受內容量閘門管轄 |
| 失敗歸因 | 25 | `constants.mjs` 之 `REASONS`（含四種判識型別——它們經 `reason: inspection.type` 流入同一欄位） |
| 有頭階之准否（`opt.allowHeaded`） | 2：`true`（預設，既有行為）／`false`（剔除有頭階）；非布林視為未給 | `fetchWeb.mjs` 之 `getOptBool(opt, 'allowHeaded', true)`；與抓取方法軸（指定 `playwright-headed`）、網域分流軸（5 條計畫路徑）交叉，見 R-ALLOW-HEADED |
| `attempts` 紀錄之 `status` | 4：`success`／`failed`／`blocked`／`skipped`（只在 `allowHeaded:false` 之有頭階略過列出現） | `finalizeResult.summarizeFail`、`runPlan._runStep`、`buildPlan.pick` 之 `skips` |
| 站台特化規則 | `routeByUrl` 5 組（11 條）＋ `inspectHtml` 3 條 ＋ `defaultAdapters` 3 個（gelonghui／bloomberg／msn）＋ `fetchMsn` 1 份 | 以 `auditSiteRules` 盤點；`inspectHtml` 側原為 5 條，站台名 msn／google news 已自 `WRAPPER_TITLES` 移除 |
| 內建 adapter 清單之取捨 | 3：可逐站覆寫／整份停用（`useDefaultAdapters:false`）／剔除某一個（停用後以匯出之 `defaultAdapters` 過濾） | `fetchWeb.mjs` 組合 adapters 處 |
| 解析路徑 | 3：Readability／內建 adapter／使用端 adapter | `parseArticle` ＋ `findAdapter` |
| 重試結果 | 3：成功／可重試失敗／不可重試失敗 | `withRetry` 之 `retryable` |
| 選項邊界 | 型別不符／0／負數／十進位數字字串／十六進位等／Infinity／超過計時器上限／超出埠號範圍／包裝物件 | `getOpt.mjs`（`getOptReader`：`use:'timer'`／`'port'`） |
| opt 本身與取值 | 未給／一般物件（含無原型）／類別實例與繼承鍵／已撤銷之 Proxy／取值器拋錯 | `getOpt.mjs` 與 `unit-optContract` |
| 執行環境 | Chrome 有無／camofox 有無／CI／有頭可用／瀏覽器引擎（headless shell 或明示之安裝版） | `test/tools/env.mjs`＋`hasChrome`（2026-11-13 起以 `wpw.findSystemChrome` 只判存在，不啟動瀏覽器；只在明示用安裝版時查） |
| 瀏覽器啟動之拒絕（經 w-playwright） | 5：正常／`PWDEBUG` 為 inspector 值（E_ENV）／`SELENIUM_REMOTE_URL` 有值（E_ENV）／`playwright-core` 版本≠內附表（E_PW_VERSION）／`W_PLAYWRIGHT_LOGON_GUARD` 開且錯誤密碼次數≥1（E_LOGON_GUARD） | w-playwright README〈API〉之 code 表；本套件一律經 `_runOnce` 之 catch 轉為 `playwright-error`（仍依 `maxRetries` 重試） |

**新增擴充點時必問的閘門清單**（新掛點會不會被既有閘門變成 no-op；已踩過三次，見經驗七）：

| 閘門 | 對新掛點的影響 |
|---|---|
| 內容量閘門（`SPARSE_VISIBLE_MAX`） | 會。判識器機制曾因此在其唯一動機情境下失效 |
| `opt.parse` | 會。曾使 `adapter.inspect` 完全不生效 |
| `opt.method` | 會。若拿它閘 `adapter.fetch`，註冊了也不會跑 |
| `opt.inspect` | 會。是判識這件事的總開關 |
| `step.inspect`（camofox 曾為 false） | 會。該階曾把攔阻頁樣板當文章回傳 |
| `adapter.inspect` | 會。曾一併關掉**呼叫端自己註冊的** detectors，違反 `detectorContract` 的明文保證 |
| 內容量閘門（對**內建**判識器） | 會，但**下判斷前必須先量真實頁面**。曾據一個錯誤數字（「真殼頁 1822 字」，實際 /read/ 殼頁為 0、首頁 724~775）把 Google News 判識器改標 strong，使真實 /topics/ 頁由 success 變 error。**強度與粒度必須一起調**，且兩者都要有量測值 |

判準：**閘門的軸與被閘的軸必須是同一個**，不是的話就是借來的權威。

**已知的軸間耦合**（列表時不可當成獨立軸）：

- 內容形態 × 證據形態：合成內容只比對 semantic 類，structural 類的證據已被剝除
- 判識器來源 × 內容量閘門：閘門只管內建的弱判準。使用端註冊者一律比對——閘門是為了保護套件
  對全世界頁面所下的猜測，而呼叫端是因為內建漏判了他實際遇到的頁面才註冊；且該機制的動機情境
  （長篇非英語攔阻頁）依定義就在閘門之上，套了等於讓它在唯一動機情境下必然無效
- 內容形態 × 內容量門檻：合成與否由 `SHADOW_VISIBLE_THRESHOLD` 決定，與 `EMPTY_VISIBLE_MAX` 必須同值
- 抓取方法 × 判識：四階**一律**做判識。camofox 階原為 `inspect:false`，其兩條理由皆已不成立（見 buildPlan 檔頭）
- 判識型別 × 後續行為：判為 `redirect` 會令後續 Playwright 階改以等待轉址方式抓取
- 解析路徑 × 階梯：adapter 解析失敗**會繼續升級階梯**（換抓取器可能得到不同 html），但**不退回 Readability**；
  命中之**具 fetch 掛點**的 adapter 宣告 `fallback:false` 時其 adapter 階**不續走**——涵蓋該階受 fallback 管的三個失敗出口（fetch／判識／解析），見一之 `_mayEscalate`；
  只有 parse 掛點者沒有 adapter 階，此欄對其無作用（已文件化）
- adapter 階之失敗出口 × `fallback`：三個出口一體適用。曾只在 fetch 出口生效（另兩個無條件續走），由安裝方提案發現；
  結構性原因是三個出口各自手寫尾段，去留決定沒有單一擁有者
- 去留決定 × reason 之來源：去留依**出口**（stage）判斷，不依 reason 字串——fetch 與 parse 出口的 reason 是呼叫端自由值。
  本輪第一版以 reason 反推出口，呼叫端自報保留名即改寫去留（雙複審各自以替身重現）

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
| 抓取端契約 | `src/fetchContract.mjs` | 抓取器之輸出檢核與錯誤邊界；對四個內建抓取器與 adapter 之 fetch 一視同仁 |
| 測試接縫（`opt._fetchers`）之取用規則 | `src/fetcherSeam.mjs` | 原寫在 `runPlan` 內；內建 msn adapter 之 fetch 亦經同一接縫呼叫 curl，故抽出，不在 adapter 內手寫第二份 |
| msn 之網址比對與內容 API 端點 | `src/fetchMsn.mjs` | `defaultAdapters` 只登記 `{id, match, fetch, inspect, fallback}`；站台知識本體在此檔（已列入 `auditSiteRules` 之 SOURCES）。收 `ar-`（文章）與 `vi-`（影片，逐字稿），語系固定 en-us（11 種語系實測回應相同） |
| 某階失敗後是否續走 | `src/runPlan.mjs` 之 `_mayEscalate` | 四個失敗出口皆諮詢此一函數；決定表以**出口**為鍵：guard 否、非 adapter 階 是、fetch 出口之契約錯誤 否、fetch 出口之 skip 是、其餘依 `wantsFallback`。此前只有 fetch 出口諮詢 `fallback`；本輪第一版以 reason 字串反推出口，呼叫端自報保留名即改寫去留（雙複審抓到） |
| adapter 階紀錄與結果之 `adapterId` | `src/runPlan.mjs` 之 `_runStep` 的 `done()` | 一次決定、單一展開點；各出口只描述自己特有的欄位，漏帶在語法上不可能。此前四處手寫、第五處（內網複驗）漏寫；本輪第一版改為五處各自展開 `...stamp`，複審以突變測試證實拿掉其中一處無測試會紅。收攤時頂層之 `adapterId` 由 `runPlan` 自紀錄帶入、`finalize` 錯誤分支輸出 |
| 單階管線（抓取→內網複驗→判識→解析） | `src/runPlan.mjs` 之 `_runStep` | 只回報 `{stage, rec, parsed, redirectHint}`，不做去留決定；`runPlan` 迴圈只剩推入紀錄、記錄訊息、更新轉址旗標、問 `_mayEscalate` |
| 內建 adapter 清單之組合 | `src/fetchWeb.mjs` 之 `useDefaultAdapters` 處 | 前置 `opt.adapters`、依旗標決定是否附加內建；剔除單一內建由呼叫端以匯出之 `defaultAdapters` 過濾 |
| HTTP 請求身分 | `src/requestIdentity.mjs` | curl 帶預設、瀏覽器只帶明確指定者（理由見該檔） |
| 挑戰元件特徵 | `src/challengeResources.mjs` | 判識器與有頭模式點擊共用；後者由前者衍生。三大 CAPTCHA（reCAPTCHA／hCaptcha／Turnstile）皆須涵蓋。**含 managed challenge 之 frame host 與 Turnstile 容器選擇器**——這兩項曾是該知識的第三份手寫複本，留在 `fetchWebByPlaywrightHead` 內，而本檔第 1 行自稱單一擁有者 |
| SSRF 之目標位址檢核 | `src/isInternalHost.mjs` | 只把關**套件自行推導**之網址（轉址參數提取），不把關呼叫端給定者——後者是呼叫端的決定 |
| HTTP 狀態之失敗判準與可重試性 | `src/httpStatus.mjs` | 四個抓取器共用；此前只寫在 `fetchWebByCurl` 內，playwright 兩階完全看不到狀態碼 |
| adapter 之挑選時機 | `src/fetchWeb.mjs` 之 `findAdapter` 呼叫處 | 計畫產生前一次；只取決於網址，與抓回之 HTML 無關。內容可能來自轉址後的別站，故 `parse` 另收 `meta.finalUrl` 供其自行判斷 |
| 轉址旗標之最終值 | `src/runPlan.mjs` 之 `_runFetcher` | 取「計畫判定」與「呼叫端指定」之聯集，不是覆寫 |
| 判識豁免之站台範圍 | adapter 之 `inspect` 欄（契約見 `adapterContract`） | 只做關不做開；`opt.inspect` 位階較高 |
| 重試骨架與退避訊息 | `src/withRetry.mjs` | 迴圈本身經 wsemi `pmRetry`；本檔只宣告次數、退避、何時重試與訊息 |
| 呼叫端 opt 之讀取與轉傳複本 | `src/getOpt.mjs` | R-OPT-READ |
| 例外值轉對外訊息（取訊息＋遮罩） | `src/errText.mjs` | R-DIAG-MASK |
| 合成 HTML 之符號轉義 | `src/escHtml.mjs` | `snapshotToHtml`、`extractPageContent`、`fetchMsn` 共用；`useNamedReferences` 使 `estimateVisibleText` 以一字計撇號 |
| Camofox 行程樹終止與就緒等待 | `src/runCamofoxAttempt.mjs`（wsemi `execProcessKillPid`、`waitFun` `timeoutMs`） | 不自寫 `taskkill`／行程群組訊號／輪詢迴圈 |
| 抓取器註冊表 | `src/runPlan.mjs` 之 `FETCHER_BY_KEY` | 四套命名的唯一交會點 |
| 有頭階之准否剔除與其略過紀錄之內容 | `src/buildPlan.mjs` 之 `pick` | 5 條含有頭階之計畫路徑皆經此；`runPlan` 只依 `skips` 之 `at` 於原位推入紀錄，不判斷「為何略過」。`reason`／`message` 於此一處決定（R-ALLOW-HEADED） |
| 測試環境開關 | `test/tools/env.mjs` | `hasChrome` 例外，留在自己的檔（理由見該檔）。含 `WFETCHWEB_REAL_CHROME`、`WFETCHWEB_REAL_CHROME_HEADED`（R-TEST-BROWSER） |
| 測試不得啟動安裝版瀏覽器之守門 | `test/tools/browserGuard.mjs` | 判定（`judgeLaunch`、`isShellLaunch`）與回報（使案例失敗）一處決定；`noBrowser` 匯入即生效 |
| 瀏覽器之啟動（參數合併、守門、Playwright 版本） | 自有套件 `w-playwright`（`wpw.launchChromium`） | 本套件只決定 `cfg.launch`（各階之 headless／channel／args），唯一啟動點為 `src/runPlaywright.mjs` 之 `_runOnce`；不直接依賴 `playwright`／`playwright-core`（版本由 w-playwright 精確釘定） |
| 測試之真瀏覽器共用（每檔至多啟動一次）與引擎選擇 | `test/tools/sharedChrome.mjs` | 以 `wpw.setBrowserTypeForTest` 使同檔之全部嘗試共用一個瀏覽器行程；引擎預設 headless shell（`engineOf`），明示開啟才原樣啟動安裝版；備妥瀏覽器（`prepareBrowser`，缺 headless shell 時下載一次）與各檔之啟動以跨行程鎖（`test/_tmp/sharedChrome/launch.lock`）依序進行；被替身取代之部分寫於該檔 |
| 測試中禁止未經共用之真啟動 | `test/tools/noBrowser.mjs` | 載入即安裝且永不還原之基底替身（一律拒絕；要求非 headless shell 者另使案例失敗）；`sharedChrome`／接線測試之替身疊其上，還原後回到它——擋住 auto 模式意外升級與逾時後殘存之重試（外審 terra #1、#2） |
| 測試之守門判讀（恰一串、居末、含守門與預設清單） | `test/tools/guardFacts.mjs` | 接線測試與各真 Chrome 檔之「至多一次」案共用 |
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

## 三、已知限制與刻意不修

| 項目 | 狀態 |
|---|---|
| **camofox 不可並發** | 固定埠 19377，就緒探測不驗證 server 身分。已文件化於 `fetchWebByCamofox`／`fetchWeb` JSDoc 與 README；需並行時須給不同 `port` |
| 2 個 pending 測試 | camofox 未安裝分支（已安裝機器不適用）、真實瀏覽器測試（需 `WFETCHWEB_TEST_CAMOFOX=1`），皆為環境相依 |
| `postNavigationWaitMs` 兩階不同值 | headless 3000／headed 5000，差異自初版即存在且未見記錄，兩數字未經量測；已於註解標明而非編造理由 |
| Linux `killProcessTree` | 經 `execProcessKillPid`（ps 之 ppid 樹、SIGKILL），本套件未在真 Linux 主機執行過；server 先行結束而子孫已改掛他行程者不在樹內 |
| 遮罩之涵蓋 | R-DIAG-MASK 之外之查詢參數名（`key`、`sig` 等）、百分比編碼之巢狀網址（`url=https%3A%2F%2Fu%3Apw%40…`）不遮；wsemi 無 opt 增鍵名之外之簡便宣告法，需要時以 `opt.patterns` 另議 |
| **camofox 階取不到 HTTP 狀態** | 其 snapshot 回應無目標頁之狀態碼（但**有** `url`，故 `finalUrl` 四階皆可填）。故四階中僅此階無 HTTP 狀態檢核——限制來自上游 API 而非本套件疏漏 |
| playwright 之狀態檢核只看首次導航 | 頁面內 JS 轉址後之最終頁狀態不在該 Response 內。要涵蓋須掛 `page.on('response')` 逐一比對，成本與收益不成比例，暫不做 |
| **不追蹤內容的最終網址** | curl 帶 `-L`、`navigateWithRedirectWait` 刻意等網址離開原 host，但兩者回傳之 `url` 皆為請求值（`page.url()` 全專案只出現於一則 JSDoc 範例）。複審指出這已在傷害既有的以網址為鍵者（adapter 可能被餵到別站的 HTML、JSDOM base url 錯），且是任何「以網址為鍵」方案的硬前置。**取得方式不難（curl `%{url_effective}`、`page.url()`），本輪未做是因排序在四個必修缺陷之後** |
| SSRF 檢核擋不住 DNS rebinding | `isInternalHost` 只看字面主機名；公開網域名解析到私有位址者看不出來。要擋須解析 DNS 並釘住位址後再連線，而連線由 curl 與 playwright 執行，非本套件直接控制 |
| `parse-error` 混用「parse 拋錯」與「回傳形狀錯誤」 | 後者（非物件、`success` 非布林）多為確定性程式錯，對任何 html 都一樣錯，卻與拋錯同樣續走階梯（`fallback` 預設下至多白走三次瀏覽器）。要區分須新增 reason 值（值域變更），複審 A 提出，**另案待決** |
| `isValidAdapter` 接受 `{fetch: fn, parse: 'oops'}` | 只要求 fetch 與 parse 至少一個是函數；型別錯的另一個被靜默忽略（parseArticle 走 Readability、fetchWeb 不插 adapter 階）。屬「有 prop 卻無效」，複審 A 提出，**另案待決** |
| `fallback` 對只有 parse 掛點之 adapter 無作用 | 沒有 fetch 掛點就沒有 adapter 階；其 parse 失敗恆續走（換抓取器可能得到不同 html）。已於 adapterContract／README 文件化並有測試釘住；要讓它生效屬新語意（「我的 parse 失敗時別再換爬法」），未有需求前不做 |
| 未執行的 43 行 | 20 行瀏覽器內 callback（結構性不可測）、16 行環境相依、其餘為錯誤邊界 |

## 四、破壞性變更紀錄

| 時點 | 變更 | 理由 |
|---|---|---|
| R7 | `attempts` 成功紀錄之 `contentLength` 改名 `htmlLength` | 與頂層 `contentLength`（正文長度）同名不同義 |
| 第四輪 | `custom-parser-miss` → `adapter-parse-miss` | `custom parser` 為 adapter 機制之前的舊稱；且需與 `adapter-parse-failed` 區分語意 |
| D4 | `invalid-method` 之訊息補上 `'auto'` | 原訊息列舉合法值時漏掉 `'auto'`——它既合法又是預設值。安裝方若曾以字串全等比對該訊息需改；改為比對 `reason === 'invalid-method'` 即不受影響 |
| P0 | adapter 之 `match` 拋錯改為**抓取前**回報，`attempts` 由 4 筆變 0 筆 | 原本錯誤在解析階才浮現，而解析失敗會續下一階，於是整條階梯 4 次網路抓取全部跑完、每階得到同一個錯誤。安裝方若曾讀 `attempts[0]` 取此類失敗之細節需改讀頂層 `reason`／`message`（兩者值不變）。與 `invalid-url`／`invalid-method` 之形狀就此一致 |
| — | playwright 兩階新增 HTTP 狀態檢核 | 同一個回 4xx／5xx 的網址，此前 curl 回 `error`／`http-error` 而 playwright 回 **`success` 並帶回錯誤頁 HTML**（實測）。安裝方若原本在 playwright 階拿到站台 404 頁的內容並自行處理，現在會改收到 `reason:'http-error'`。這正是要消除的靜默出錯：錯誤頁多半有完整版面與大量文字，不會被 `empty` 攔下，呼叫端無從察覺拿到的是錯誤頁 |
| — | playwright 兩階之結果新增 `httpCode` 欄 | 純新增欄位，與 curl 階之結果同形。curl 自初版即有此欄，playwright 沒有 |
| — | `waitForRedirect` 改為聯集而非覆寫 | 呼叫端傳 `true` 此前被靜默丟棄（實測抓取器實收 `false`），而它是 `fetchWebByPlaywrightHeadless` 之公開選項。安裝方若倚賴「傳了也沒用」之現況（不太可能）才會受影響 |
| — | camofox 階改為做判識 | 該階原 `inspect:false`，其兩條理由現皆不成立（「合成內容」已被 `contentKind` 取代、「末階無可升級」與 `method:'curl'` 單階矛盾）。實測四階皆取回同一份 Cloudflare 挑戰頁時，camofox 階把樣板當文章回傳。安裝方若原本會在該階拿到攔阻頁內容並自行處理，現在改收到 `reason:'captcha'` |
| — | `REASONS` 補上 `captcha`／`verify`／`redirect`／`empty` | 此四值呼叫端本來就收得到（`reason: inspection.type`），但不在自稱「完整值域」的表內，依 README 寫的分支會落到 default。純補登記，行為不變 |
| — | `parse:false` 時仍解析 adapter | 此前 `parse:false` 即不挑 adapter，於是其 `inspect` 宣告形同不存在（實測 `match` 呼叫次數 0、白跑四階）。安裝方若在 `parse:false` 下註冊了會拋錯 `match` 的 adapter，現在會新收到 `adapter-error` |
| P1 | 新增 `METHOD_ADAPTER='adapter'` 與 `adapterId` 欄 | `method` 是呼叫端據以分支的公開列舉，新增值屬破壞性變更。理由夠格：內容來源確實不是本套件任一抓取器，沿用四值之一即為不實回報；而呼叫端因此獲得「以自有來源取得內容、同時沿用套件之判識與歸因」這個原本拿不到的能力。安裝方若有 `switch(method)` 需加一分支 |
| P1 | 抓取器之錯誤邊界 | 抓取器拋錯此前會使 `fetchWeb` **reject**，違反其 JSDoc 明載之「本函數不會 reject」。現轉為 `reason:'fetcher-error'`。安裝方若對 `_fetchers` 測試接縫寫過 try/catch，該 catch 不再被觸發 |
| — | 結果新增 `finalUrl` 欄、`parse` 新增第四參數 `meta` | 皆為純新增。`url` 語意不動（本套件最後實際發出請求的網址），`finalUrl` 為內容實際來源，兩者相同時不輸出。理由：此前 adapter 收到「A 站的網址配 B 站的內容」（實測），Readability 之 JSDOM base url 亦錯 |
| — | `WRAPPER_TITLES` 移除 `msn`／`google news`，比對改前綴 | 實測 MSN 真殼頁 title 完全相等於 `"MSN"`、visible=0、35786 bytes，`empty` 本來就接得住；Google News 中文標題為「Google 新聞」，該條目根本認不得。留著的淨效果只有「MSNBC 被判成 MSN 殼頁」這種跨站誤判，且 msn 被歸錯類（SPA 卻判 `redirect`）使有頭階空等轉址 20 秒。安裝方若倚賴 msn 殼頁回 `reason:'redirect'`，現改回 `'empty'` |
| — | 內建 adapter 新增 `msn`（fetch 掛點、`fallback:false`） | msn 文章頁（`/ar-`）改經內容 API 取得。此前預設路徑實測三層全滅、每篇白耗 43 秒；改後 12/12 真實文章成功、每篇約 0.2 秒。安裝方若已自行註冊 msn adapter：其排在內建之前，**行為不變**，可視需要移除自己的那份；若要維持舊行為，傳 `useDefaultAdapters:false` 或以 `defaultAdapters.filter` 剔除 `msn` |
| — | 新增 `opt.useDefaultAdapters`（預設 `true`） | 純新增。此前內建清單恆被附加、無法停用或剔除，只能以回 `status:'skip'` 之假 fetch 搶先命中來繞過 |
| — | 推導而來之抓取新增 `internal-address` 歸因 | 轉址參數提取所得之網址（`_depth>0`），抓取後若解析至內網位址即回此歸因而不交出內容。呼叫端明確給定之網址不受影響 |
| — | `fallback:false` 改為涵蓋**整個 adapter 階** | 此前只擋 fetch 失敗；fetch 成功後被判識擋下或解析未取得足量正文時仍續走其餘各階（auto 下為三層瀏覽器），且最終歸因被末階蓋掉。以真實 msn 影片頁重現：逐字稿 31 字 → 應回 `empty-content`，實回 `camofox-empty` 且白耗 43 秒。安裝方唯一受影響的情況是倚賴「宣告了 `fallback:false` 但判識擋下後仍落回」——那正是被消除的靜默出錯，不成立。安裝方若曾在 adapter 內自行檢查正文下限以繞過此缺口（提案方即如此），現可移除 |
| — | 內建 msn adapter：改收 `/vi-` 影片頁、語系固定 en-us、加 `inspect:false`、不再以 `type` 白名單擋 | vi 以 6 篇真實影片頁實測（`type:'video'`、body 為逐字稿）；11 種語系路徑回應完全相同而不合法語系回 400，取網址語系只多一個失敗點；`inspect:false` 之理由見 `defaultAdapters.mjs`（API 組出之 HTML 來源已知，內建判識對它只有誤判一個方向，圖多字少者已以替身重現被判 `empty`）。match 要求內容段之前至少一段路徑：語系代碼 ar-ae／ar-sa／vi-vn 本身以 ar-／vi- 開頭，否則其首頁會被當成內容頁（複審以真實網址抓到）。安裝方若倚賴 vi 網址走瀏覽器階梯（該路徑對 ar 實測成功率 0，vi 未另量），可以 `useDefaultAdapters:false` 或自行註冊同網域 adapter 覆寫 |
| 2026-11-13（排程第 442 項） | 瀏覽器改經 w-playwright 啟動；移除 `playwright` 依賴 | 原本直接以 playwright 之 `chromium.launch` 啟動；Windows 上 Chromium 153 起每啟動一個根行程即以無效密碼呼叫一次 `LogonUser`，10 分鐘 10 次即鎖帳號，而本套件每次嘗試各啟動一次（預設至多 6 次），屬「會靜默出錯」之行為（使用者帳號被鎖、抓取端毫無徵兆）。新行為：每次啟動恰一串 `--disable-features`（含 `AutofillAiWalletPrivatePasses`）；`PWDEBUG`（inspector 值）／`SELENIUM_REMOTE_URL`／版本不符／登入守門拒絕時回 `playwright-error`；**啟動失敗之 `message` 改為 w-playwright 之固定詞彙**（不含 Playwright 原錯誤之命令列與路徑）。安裝方須配合：仍須安裝 Google Chrome；若曾以 `message` 字串判斷啟動失敗之細節需改讀 `reason`；勿另裝 `playwright`。實際引擎版本不變（遷移前 `playwright@1.64.1` 帶巢狀之 `playwright-core@1.64.1`；頂層 1.65.0 為 camofox 之相依，未被本套件之啟動使用） |
| — | 於 adapter 階收攤之失敗結果，頂層新增 `adapterId` | 純新增。`fetchWeb` JSDoc 此前即宣稱「紀錄與頂層皆另帶」，但 `finalize` 之錯誤分支未輸出（複審指出）；可收攤之出口由一個增為三個後，只讀頂層的呼叫端須知道是哪一個 adapter 決定的。落回後階梯耗盡者不帶 |
| 2026-11-14（jd-fw2） | `jsdom` 由 `^30.1.3` 升至 `31.0.0`（major）；`parseArticle` 之 `new JSDOM` 改傳不轉印之 `virtualConsole` | 依使用者 2026-11-09 之升級原則（新版滿冷卻期且調研無疑慮即升，破壞性更新連動調適）。**等價比對**（88 個輸入：既有測試輸入 12、合成 script／style／style 屬性／大型／畸形 66〔含 13 種邊界輸入〕、真實頁面 10；修前＝HEAD 之 src 加鎖定樹 jsdom 30.1.3，修後＝31.0.0）：`parseArticle` 對外輸出（success／reason／message／title／content）差 **1／88**——`style="DISPLAY:NONE"`（屬性名大寫）此前被判無效而元素「可見」，31 起正確判為隱藏，Readability（只讀 `node.style.display/visibility`）據此少取該區塊，**與瀏覽器一致，屬解析改善，不調適**，已寫入 README 並以測試鎖定；其餘 87 項輸出逐字相同。**須調適者 1 項**：31 起每個無法解析之樣式表經預設 virtualConsole 在呼叫端 `console.error` 印一行「Could not parse CSS stylesheet」（30.x 靜默；實測一個括號不成對、宣告未結束之樣式表，每解析一次印 4 行），故改傳 `new VirtualConsole()`，行為回到升級前，安裝方不需配合。**未造成差異之 31 破壞性變更**：①解析改非同步、遇阻塞式 script 暫停——本套件未設 `runScripts`／`resources`，84 個可建構之輸入皆同步時與 settle 後元素數相同、零請求、阻塞點之後內容完整（建構子返回時 `document.readyState` 由 `loading` 變 `interactive`，無人讀取）；②CSS 引擎重寫之 computed style 差異——Readability 不呼叫 `getComputedStyle`；③canvas 後端改 `@napi-rs/canvas`——本套件不用。**連帶之傳遞相依**：parse5 8.0.1→8.1.0 使序列化時屬性值內之 `<`／`>` 轉義為 `&lt;`／`&gt;`（4／88 之 DOM 序列化位元組不同、1 個頁面之 Readability `content` HTML 不同）；`parseArticle` 只回傳 `textContent` 衍生之 `content`，故無外部影響。詳見經驗九 |
| 2026-12-04（排程第 846 項） | `wsemi` 升至 `^1.9.97`；`fetchWeb` 之 `fetchedAt` 改取自 wsemi `now2str` | 日期處理用 wsemi 之日期函數、不自寫曆法運算（跨套件裁示，R-DATE-WSEMI）。格式與時區語意不變（本機時間 `YYYY-MM-DD HH:mm:ss`）。可觀察差異：①本機時鐘之年份未滿 1000 時現左補零至 4 位（原不補）；②使用端若於共用之 `dayjs` 啟用 `preParsePostFormat` 並設阿拉伯等語系，`fetchedAt` 之數字隨語系（原恆為 ASCII）；③隨 wsemi 升版，`isfun` 改以 `typeof` 判定，async generator 函數與已撤銷之函數 Proxy 現會通過 adapter／detector 掛點之函數檢核（此前拒收），async generator 當 `match` 時回傳之產生器物件恆為真值、對任何網址皆命中；依跨套件裁示不在本套件加擋。安裝方須配合：勿以 async generator 函數作掛點；以字串解析 `fetchedAt` 且設有上述 dayjs 外掛者須自行處理在地化數字 |

| 2026-12-05（排程第 896 項） | `wsemi` 升至 `^1.9.102`；opt 讀取改 `getOptReader`（含轉傳複本、埠號範圍）；`url` 欄以 `cstr`；失敗訊息與過程訊息遮憑證；`useShowLog:false` 及於重試層、snapshot 與點擊訊息；Camofox 清理改 `execProcessKillPid`、就緒等待改 `waitFun`；重試迴圈改 `pmRetry`；合成 HTML 轉義改 `htmlEncode`（`onlySymbols`）；格隆匯反轉義順序、`timeoutMs` 大值之 curl 引數與子行程逾時修正；`fetchedAt` 隨 wsemi `now2str` | 逐項「原本／現在／安裝方須配合」見 README〈Breaking changes〉與各改動處註解。理由：自寫寫法有靜默出錯之行為（取值器拋錯使「不 reject」失效、log 洩露網址帳密、`useShowLog:false` 照印、大值逾時立即終止 curl、清理閃出視窗） |
| 2026-12-13（排程第 910 項，fw910） | ①本套件起 camofox server 時，當機回報預設關閉（傳 `CAMOFOX_CRASH_REPORT_ENABLED=false`），呼叫端行程之同名環境變數經 wsemi `cbol` 判為 `true` 才傳 `true`；②本套件起 server 時綁定位址預設 `127.0.0.1`（呼叫端已設 `CAMOFOX_BIND_HOST` 者原樣傳）；③使用端 adapter 物件、`opt.adapters`／`opt.detectors` 陣列、判識器、`parse`／`fetch`／抓取器回傳值之欄位改於契約模組讀一次成快照：讀取拋錯改回報（`adapter-error`／`parse-error`／`adapter-fetch-error`／`fetcher-error` 或略過該判識器並警告），不再使 `fetchWeb` reject；④判識器 `test` 回傳 Promise 者略過該項並警告；⑤失敗結果 `message` 非字串者正規化；⑥修正 `meta.httpCode`（抓取器回報之狀態碼原未傳入 `adapter.parse` 之 `meta`） | 理由：①靜默外送——server 當機時錯誤文字與環境資訊送往第三方端點，呼叫端不知有此開關；②預設綁全部介面且未設金鑰時同網段可驅動本機瀏覽器；③「檢查之值」不等於「使用之值」（檢核與取用各讀一次，取值器第二次拋錯或回不同值即 reject 或靜默改走預設解析）；④未處理之拒絕可使行程終止；⑤非字串 `message` 使下游（遮罩、串接、`useShowLog`）拋錯；⑥呼叫端據此分支之欄位原恆為 `undefined`（實測）。安裝方須配合：欲保留 camofox 當機回報者於呼叫端行程設 `CAMOFOX_CRASH_REPORT_ENABLED=true`；server 須供遠端連線者設 `CAMOFOX_BIND_HOST`；勿於掛點執行中改寫自身欄位期待下游跟著變（讀一次為快照）；判識器之 `message`／`test` 之 `this` 由正規化複本改為使用端原物件；`test` 須同步；失敗結果請讀 `reason` 而非非字串之 `message`。逐項「原本／現在／安裝方須配合」見 README〈Breaking changes〉與各改動處註解；規則見 R-HOOK-READ、R-CAMOFOX-ENV |

## 五、驗證慣例

- 覆蓋率：`npm run cov`。報表分「整行未執行」與「行內分支未覆蓋」——
  兩者混報會把「少一個 `||` fallback」誇大成「整行未測」，曾因此誤判主要業務路徑沒被測到。
- 覆蓋率原始資料須**逐 process 計算後取聯集**：測試會 spawn 子行程，跨份混算會得出錯誤數字。
- 新增 `src/` 模組時一併建同名測試檔；共用核心（被多處 import 者）尤其不可只靠整合測試覆蓋。
- **需瀏覽器之測試**（2026-12-04 起，R-TEST-BROWSER）：需瀏覽器者只有 5 檔——`api-fetchWebByPlaywrightHeadless`、`api-httpStatus`、`api-fetcherRetry`、`api-requestIdentity`、`api-fetchWebByPlaywrightHeadFlow`；每檔經 `sharedChrome` 至多啟動一次並以末案斷言之（含所用引擎）。預設引擎為 headless shell；`WFETCHWEB_REAL_CHROME=1`（有頭另加 `WFETCHWEB_REAL_CHROME_HEADED=1`）改用安裝版 Chrome——明示開啟時跑之前後讀目前使用者之錯誤密碼次數（增加即停）。其餘檔不啟動瀏覽器（以「封鎖 playwright 匯入」之掛鉤實測確認，見經驗八）。
- **改動範圍 → 測試檔**（本套件無 e2e）：瀏覽器啟動（`runPlaywright`、`fetchWebByPlaywright*` 之 `cfg.launch`）→ `unit-playwrightWiring` ＋ 上列 5 檔；`test/tools/sharedChrome.mjs`、`hasChrome.mjs`、`guardFacts.mjs` → 上列 5 檔＋`unit-playwrightWiring`；`test/tools/browserGuard.mjs`、`noBrowser.mjs`、`importGraph.mjs`、`env.mjs` → `unit-browserGuard`＋上列 5 檔＋全部非瀏覽器測試；`jsdom`／`@mozilla/readability` 升版或 `src/parseArticle.mjs` → `unit-parseArticle`＋全部非瀏覽器測試（Readability 路徑被 `api-fetchWeb`、`api-finalUrl`、`unit-escalation`、`unit-fetchWebDispatch` 等多檔經 `parseArticle` 走到），另依經驗九重跑修前／修後等價比對；其餘依上方盤點表各規則之測試；`src/fetchedAt.mjs` → `unit-fetchedAtContract`＋全部非瀏覽器測試；`wsemi` 升版 → 全部非瀏覽器測試，並比對 `src` 匯入之函數於新舊版之相對匯入封閉集（有程式改動者逐一判讀）；`src/getOpt.mjs` → `unit-getOpt`＋`unit-optContract`＋全部非瀏覽器測試；`errText`／遮罩站點 → `unit-diagMask`＋`unit-playwrightWiring`＋`api-camofoxAttempt`；`escHtml`／`parseGelonghui` → `unit-escapeContract`＋`unit-snapshotToHtml`＋`unit-extractPageContent`＋`unit-builtinAdapters`＋`unit-builtinAdapterMsn`；`runCamofoxAttempt` → `unit-runCamofoxAttempt`＋`api-camofoxAttempt`＋`api-fetchWebByCamofoxFlow`；`withRetry` → `unit-withRetry`＋`api-fetcherRetry`。
- **假瀏覽器案例只放在 `unit-playwrightWiring`**（`setBrowserTypeForTest` 之使用者清單由 `unit-browserGuard` 守門）；需「瀏覽器啟動被拒」而不放假瀏覽器者，設 `PWDEBUG` 令 w-playwright 於呼叫 BrowserType 前拒絕。
- **行程樹終止之測試，孫行程須 `detached`**：Windows 上非 detached 之子行程隨父行程結束（libuv job），只殺父行程也會帶走它而驗不出（`test/tools/camofoxScriptServer.mjs`）。
- 派工禁止啟動安裝版瀏覽器時直接跑 `npm test` 即可（2026-12-04 起，R-TEST-BROWSER），不需任何預載擋法，亦不得設上述明示開關。
