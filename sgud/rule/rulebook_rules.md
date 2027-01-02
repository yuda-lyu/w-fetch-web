# 規則帳本：編號規則（R-*）

索引見`rulebook.md`.

**R-OPT-READ（呼叫端 opt 一律經 `src/getOpt.mjs`；2026-12-05）**

- 讀鍵用 `getOptBool／PInt／P0Int／Port／Str／Arr／Obj／Fun`（內部為 wsemi `getOptReader`：一般物件、自有屬性、讀取拋錯視為未給、`debug` 警告）；轉傳複本用 `copyOpt`，**不得** `opt.x`、`opt?.x`、`{ ...opt }`。埠號用 `getOptPort`（1～65535），其餘整數類上限為計時器上限。
- `copyOpt` 以 wsemi 之 `rd.pick` 取快照（2027-01-02）：只帶可列舉之自有字串鍵；讀取拋錯之鍵照帶為會拋錯之存取器（下層以本模組讀取者視為未給），其餘鍵不受影響。鍵自行逐一列舉而不用 `rd.rest`：後者以 `Object.keys` 列舉，代理物件任一鍵之屬性描述讀取拋錯時得不到任何鍵，`allowHeaded: false` 等有效之選項會於轉址後失去。wsemi 改為逐鍵處置後即可改用 `rd.rest` 並刪去 `_enumKeys`。複本含存取器者不可再以展開合併，須用 `Object.assign` 且先去除要覆寫之鍵。
- 盤點：`rg -n "opt\??\.[A-Za-z_]+|\.\.\.opt\b" src` 扣除註解／JSDoc／訊息字串只餘 1 行（`runCamofoxAttempt` 之 `_fetchTimeout` 內部 fetch 設定，非呼叫端 opt）。
- 值須另行檢核者（目前只有 `opt.headers`）用 `getOptChecked(opt, 鍵, 預設值, 檢核函數, 說明)`：不符即整個選項視為未給，`debug` 警告只印固定詞彙，不含使用端所給之鍵名與值。
- 不在範圍：使用端掛點物件（adapter、判識器）之屬性讀取——見 R-HOOK-READ。
- 守門：`test/unit-getOpt`、`unit-optContract`、`api-camofoxAttempt` 之 port 接線案。

**R-DIAG-MASK（含憑證之路徑輸出前遮罩；2026-12-05，使用端裁示只修含憑證之路徑）**

- 範圍：網址帳密與 `password／token／secret／api_key` 類鍵值（wsemi `maskDiagText` 內建樣式，不另加清單）；curl 錯誤含整行命令、Playwright 導航錯誤含網址、轉址提取與內網複驗之網址、重試退避訊息、例外訊息。
- 例外值轉訊息一律 `src/errText.mjs`（wsemi `getErrorMessage`＋固定退路＋`maskUrlText`），不寫 `err.message || String(err)`；知道該次網址者一律給第 2 參數。
- **失敗結果之 `url`、`message` 不帶出網址之查詢參數、`#` 片段與帳密**（2027-01-01）：`url` 一律經 `src/maskUrl.mjs` 之 `maskUrl`（只留協定、主機、埠與路徑；沒有這三者之網址原樣；不為 http(s) 者只留協定，無法解析者為 `(invalid-url)`）；`message` 內之網址亦同，該次網址之查詢值與密碼（只有帳號者為其帳號）單獨出現者（原字串與百分比編碼）以 `***` 取代（`maskUrlText`），主機與路徑保留。樣式與秘密清單一律取自 wsemi（`maskDiagHttpUrl`、`getDiagSecrets`、`maskDiagText`），不自寫，亦不以參數名是否像憑證決定。各階與 `fetchWeb` 一致；`fetchWeb` 以原網址續走階梯，只在組出失敗結果時去除。成功結果不動。
- 失敗結果之 `finalUrl`（只有 `internal-address`）維持完整內網網址（去除帳密）：README 所載「以 `finalUrl || url` 再呼叫一次」靠它。省略與否以**輸出之** `url` 比較，不以原網址比較；否則目標帶查詢參數時兩欄都不完整。
- **過程訊息（console、stderr）一律經 `src/logText.mjs`**（2026-12-30）：文字內之 http(s) 網址只留協定、主機、埠與路徑，查詢參數與 `#` 片段整段不輸出，其餘文字照原遮罩。理由：查詢參數之名稱無從列盡，未列名者（識別碼、簽章、信箱）會完整寫入紀錄。結果之欄位不受影響；內容只由固定詞彙組成之訊息不必經過。
- 不遮：成功結果之 `url`、`finalUrl`；`internal-address` 之 `finalUrl`；adapter 自報之 `message`（`adapterContract` 保留原值；只在印出時處理）。
- 盤點：`rg -n "\.message \|\| String|String\(err\)" src` 只得 `errText.mjs` 之註解；`rg -n "errText\((err|lastErr)" src` 扣除本體得 14 站（`fetchContract`、`fetchMsn`、`fetchWebByCurl`、`findAdapter` 各 1，`inspectHtml`、`parseArticle`、`runPlaywright` 各 2，`runCamofoxAttempt` 4），其中只有 `inspectHtml` 之 2 站不給網址（只印出，另經 `logText`）；`rg -n "maskDiagText\(" src` 得 3（`maskUrl`、`logText` 本體，`addressGuard`）；`rg -n "url: maskUrl\(url\)" src` 得 6（四個抓取器共 4、`finalizeResult`、`getUrlErrorResult` 各 1，其中 `fetchWebByCamofox` 2、`runPlaywright` 為兩個 Playwright 階共用）；`rg -n "logText\(" src` 扣除本體與註解得 7 站（`fetchWeb` 3、`inspectHtml` 2、`runPlan` 1、`withRetry` 1）；`rg -n "console\.(log|warn|error)\(|process\.stderr\.write\(" src` 扣除 JSDoc 範例之活站點須逐一判定「經 `logText`／固定詞彙」（現 15 站：前者 7、後者 8，2026-12-30 逐一核對）。自訂標頭之值不屬遮罩可辨識者：curl 階以標準輸入傳入，使其不出現於命令列與錯誤訊息。
- 守門：`test/unit-maskUrl`、`unit-diagMask`、`unit-logText`、`unit-playwrightWiring`（假瀏覽器段）、`api-camofoxAttempt`。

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
- 接線盤點（`test/unit-browserGuard.test.mjs`）：匯入封閉集到 `src/runPlaywright.mjs` 之測試檔與工具含 `noBrowser`；匯入 `child_process` 之測試檔含 `browserGuard`；`setBrowserTypeForTest` 只在 `noBrowser`、`sharedChrome`、`unit-playwrightWiring`、`unit-addressGuard`、`unit-browserAddress`（另 `unit-browserGuard` 自測）；測試不呼叫 `launchChromium`、`test`／`src` 不直接匯入 `playwright`／`puppeteer`。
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
- 守門：`test/unit-hookNoReject.test.mjs`（整條管線，54 案）、`unit-adapterContract`／`unit-detectorContract`／`unit-findAdapter`／`unit-fetchContract`（契約模組，含各欄只讀一次、讀序短路、`this`、快照不隨改寫而變）、`unit-hookReadOwner`（結構：站點全集、舊寫法不回流，附掃描器自測）。機械變異（mutcheck，對相對 HEAD 之改動行）涵蓋 `adapterContract`、`constants`、`detectorContract`、`fetchContract`、`fetchWeb`、`finalizeResult`、`findAdapter`、`inspectHtml` 八檔 369 項，殺 360，餘 8 項為等價（各附可重跑之自訂變異與哨兵）與 1 項「同步懸置」（`readDetectors` 迴圈條件反向使清單長度為 0 時同步無窮迴圈，無法轉紅案，經驗十四）。

本檔於 2026-12-30 續拆為 `rulebook_rules.md`(本檔)、`rulebook_rules_camofox.md`、`rulebook_rules_page.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.
