# 規則帳本：編號規則（R-*）

索引見`rulebook.md`.

**R-OPT-READ（呼叫端 opt 一律經 `src/getOpt.mjs`；2026-12-05）**

- 讀鍵用 `getOptBool／PInt／P0Int／Port／Str／Arr／Obj／Fun`（內部為 wsemi `getOptReader`：一般物件、自有屬性、讀取拋錯視為未給、`debug` 警告）；轉傳複本用 `copyOpt`，**不得** `opt.x`、`opt?.x`、`{ ...opt }`。埠號用 `getOptPort`（1～65535），其餘整數類上限為計時器上限。
- 盤點：`rg -n "opt\??\.[A-Za-z_]+|\.\.\.opt\b" src` 扣除註解／JSDoc／訊息字串只餘 1 行（`runCamofoxAttempt` 之 `_fetchTimeout` 內部 fetch 設定，非呼叫端 opt）。
- 值須另行檢核者（目前只有 `opt.headers`）用 `getOptChecked(opt, 鍵, 預設值, 檢核函數, 說明)`：不符即整個選項視為未給，`debug` 警告只印固定詞彙，不含使用端所給之鍵名與值。
- 不在範圍：使用端掛點物件（adapter、判識器）之屬性讀取——見 R-HOOK-READ。
- 守門：`test/unit-getOpt`、`unit-optContract`、`api-camofoxAttempt` 之 port 接線案。

**R-DIAG-MASK（含憑證之路徑輸出前遮罩；2026-12-05，使用端裁示只修含憑證之路徑）**

- 範圍：網址帳密與 `password／token／secret／api_key` 類鍵值（wsemi `maskDiagText` 內建樣式，不另加清單）；curl 錯誤含整行命令、Playwright 導航錯誤含網址、轉址提取與內網複驗之網址、重試退避訊息、例外訊息。
- 例外值轉訊息一律 `src/errText.mjs`（wsemi `getErrorMessage`＋固定退路＋`maskDiagText`），不寫 `err.message || String(err)`。
- 不遮：結果之 `url`／`finalUrl` 資料欄；adapter 自報之 `message`（`adapterContract` 保留原值；只在印出時遮）；`key=`、`sig=` 等非內建鍵名。
- 盤點：`rg -n "\.message \|\| String|String\(err\)" src` 只得 `errText.mjs` 之註解；`rg -n "errText\((err|lastErr)\)" src` 得 12 站；`rg -n "maskDiagText\(" src` 得 6（含 `errText` 本體）；`rg -n "console\.(log|warn|error)\(|process\.stderr\.write\(" src` 扣除 JSDoc 範例之活站點須逐一判定「遮罩／固定詞彙」（現 17 站，2026-12-24 逐一核對）。自訂標頭之值不屬遮罩可辨識者：curl 階以標準輸入傳入，使其不出現於命令列與錯誤訊息。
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
- 守門：`test/unit-hookNoReject.test.mjs`（整條管線，54 案）、`unit-adapterContract`／`unit-detectorContract`／`unit-findAdapter`／`unit-fetchContract`（契約模組，含各欄只讀一次、讀序短路、`this`、快照不隨改寫而變）、`unit-hookReadOwner`（結構：站點全集、舊寫法不回流，附掃描器自測）。手寫變異 M6–M15、M17–M20 見經驗十四；機械變異（mutcheck，對相對 HEAD 之改動行）涵蓋 `adapterContract`、`constants`、`detectorContract`、`fetchContract`、`fetchWeb`、`finalizeResult`、`findAdapter`、`inspectHtml` 八檔 369 項，殺 360，餘 8 項為等價（各附可重跑之自訂變異與哨兵）與 1 項「同步懸置」（`readDetectors` 迴圈條件反向使清單長度為 0 時同步無窮迴圈，無法轉紅案，經驗十四）。

**R-CAMOFOX-ENV（本套件起第三方 server 時之環境預設；2026-12-13，排程第 910 項）**

- 動機：`@askjo/camofox-browser` 以 `CAMOFOX_CRASH_REPORT_ENABLED !== 'false'` 判定當機回報為**開啟**（含未設、空字串、`'FALSE'`、`'0'`），server 當機時把錯誤文字與環境資訊（可能含內網主機名、本機路徑）送往第三方端點；`CAMOFOX_BIND_HOST` 未設時 `listen` 不指定位址而綁全部介面，且未設存取金鑰時無驗證，抓取期間同網段可驅動本機瀏覽器。兩者皆「呼叫端不知有此開關、預設即外送／開放」之靜默行為。**機制歸套件、要不要外送歸呼叫端**（`CLAUDE.md` 原則一）。
- 規則（單一擁有者 `runCamofoxAttempt.mjs` 之 `buildServerEnv`）：
  1. 當機回報預設關：傳 `CAMOFOX_CRASH_REPORT_ENABLED=false`；只有**呼叫端行程**之同名環境變數經 wsemi `cbol` 判為 `true`（去前後空白之小寫 `true`）才傳 `'true'`；`''`、`'FALSE'`、`'TRUE'`、`'0'`、`'1'`、`'yes'` 皆傳 `'false'`。`CAMOFOX_CRASH_REPORT_URL` 等其餘變數原樣帶入。
  2. 綁定位址預設 `127.0.0.1`：呼叫端行程未設或僅空白時傳 `CAMOFOX_BIND_HOST=127.0.0.1`，已設者（去前後空白後非空）以該值傳、不覆蓋。連線之 base 隨 server 實際綁定之位址（單一擁有者 `buildBaseUrl(env, port)`，讀 `buildServerEnv` 所組環境中之 `CAMOFOX_BIND_HOST`）：預設之 `127.0.0.1` 連 `127.0.0.1`（不經 `localhost`，以免同埠另有他人綁在 `::1` 時被帶走）；萬用位址（`0.0.0.0`、`::`、`[::]`）連 `localhost`；IPv6 字面加方括號（`::1`→`[::1]`）；其餘（`localhost`、具體 IPv4、主機名）連該位址本身。**判準是「server 綁在哪就連哪」**——此前使用端自設具體位址（如區網之具體 IPv4、`127.0.0.2`）時仍連 `localhost`，server 只綁該位址而連不到，整個階被判失敗（2026-12-13 外審指出，原註解與 README 只寫「使用端自設者連 `localhost`」，未涵蓋此情形）。
  3. server 單次請求之上限預設 60 秒：呼叫端行程未設 `HANDLER_TIMEOUT_MS` 或僅空白時傳 `HANDLER_TIMEOUT_MS=60000`，值取自本套件建立分頁之上限 `CREATE_TIMEOUT_MS`（同一常數，不另寫數字）；已設者原樣傳。server 未設時為 30 秒，先於本套件之 60 秒而回錯誤，使放寬無效。
  4. 不改寫呼叫端之 `process.env`（只作用於本次起之 server 行程）；Windows 環境變數不分大小寫：讀取走 `process.env`（不分大小寫），寫入前於展開後之複本刪同名異大小寫鍵（`_setEnvKey`），避免 server 收到兩個同名鍵。
- 站點全集：本套件起第三方 server 行程之站點只有 `runCamofoxAttempt.mjs` 之 `spawn('node', [...cfg.nodeArgs, cfg.camofoxServer])`（`rg -n "spawn\(" src`＝1）；curl 與 Playwright 啟動不屬此規則（Playwright 經 `w-playwright`，見 R-TEST-BROWSER）。
- 測試夾具：假 server 一律綁 `127.0.0.1`（`test/tools/camofoxServerFake.mjs`，並於 `CAMOFOX_BIND_HOST` 設為他值時拋錯，使夾具與產品之綁定同向）；`test/tools/camofoxScriptServer.mjs` 之 `envFile`／`host` 模式回報 server 實收之環境與綁定位址，`hostFile` 模式逐列記錄各請求所帶之 `Host` 標頭（＝本套件實際連線所用之主機與埠）。Windows 上「未指定位址之 listener 不擋後起之 `127.0.0.1` 同埠 listener」，故昔日以占埠假 server 阻擋真 server 之寫法在綁定改變後失效，見經驗十四。
- 守門：`test/api-camofoxAttempt.test.mjs`「server環境之當機回報開關與綁定位址」16 案（含 `HANDLER_TIMEOUT_MS` 2 案；假 server 子行程回報實收環境；`buildServerEnv` 表列；win32 小寫鍵；`process.env` 未被改寫；`::1` 誘餌 server 證明 base 為 `127.0.0.1`；`buildBaseUrl` 表列，並以夾具記錄之 `Host` 標頭驗預設、萬用位址、具體位址、IPv6 各情形；win32 大小寫鍵去重）。手寫變異 M1–M5、M16 見經驗十四；機械變異（mutcheck）對 `runCamofoxAttempt.mjs` 改動行 43 項全殺。

**R-CAMOFOX-DRIVER（Camofox 階自帶專用之 playwright-core；2026-12-25）**

- 動機：Camoufox 逐一檢核每個協定請求，多一個不認得之欄位即整個請求拒收。該階之 server 原使用依賴樹中由 `w-playwright` 決定版本之 `playwright-core`，後者一升版即可能使該階全數失敗，且只表現為開分頁或取 snapshot 失敗，看不出原因。兩者之升版節奏不同，故分開釘住。
- 規則：
  1. 驅動為別名依賴 `playwright-core-camofox`（`npm:playwright-core@<精確版本>`），不寫範圍。版本於 `package.json` 與 `resolveCamofoxDriver.mjs` 之 `DRIVER_VERSION` 各一處，兩者與已安裝者須一致（守門見下）。
  2. 只在 server 之子行程內改用：起該行程時以 node 參數 `--import` 載入 `camofoxDriverHook.mjs`，不動 `NODE_OPTIONS`，故呼叫端已設者照常生效；本套件其他模組不得匯入該掛鉤檔（匯入即對當時之行程生效）。**掛鉤檔只匯入 Node 內建模組，不匯入 wsemi**：server 行程只保證該檔與驅動存在；使用端自行打包者，wsemi 已併入其執行檔而可能不在 `node_modules`，一經匯入 server 即起不來，使用端只得到 `E_START_TIMEOUT`。
  3. 只改換 `@askjo/camofox-browser` 與 `camoufox-js` 內之模組所匯入之 `playwright-core`（含子路徑；`import` 與 `require` 皆然），依匯入者所屬套件之 `package.json` 名稱判定，不看路徑字樣。只用 Node 之 `module.registerHooks`。
  4. 掛鉤檔與驅動之位置一律以 `file:` 網址傳遞；路徑含空白、中文、`#`、`%` 者皆須可用。兩者與 `@askjo/camofox-browser` 之 `server.js`（`resolveCamofoxServer`）先由本套件之位置尋找，再由工作目錄尋找（打包後之執行檔不在套件內）。由工作目錄尋找時，以該處找到之 `w-fetch-web` 之位置為先（pnpm、巢狀安裝等不攤平之佈局，只有由它之位置才找得到；執行檔在使用端專案之外而根層另有同名不同版者亦不取），其次才為工作目錄本身。尋找次序之函數 `findFirst`、`findSelf` 只在 `resolveCamofoxDriver.mjs` 一處，兩者共用。
  5. 驅動未安裝、名稱或版本不符、掛鉤檔不在者，回 `camofox-not-found`、`E_NOT_INSTALLED`，不起 server，訊息寫明所需與所得；**不得改用依賴樹中之他版**。
  6. 升版前先使 `unit-camofoxDriverProtocol` 全綠：新增之「不收欄位」先判何時送出，server 抓取一頁會用到者不可升版，用不到者列入該檔之 `KNOWN` 並寫理由；再以 `WFETCHWEB_TEST_CAMOFOX=1` 實際抓取（本機頁面，及還原含 localStorage 之 profile，各一案）。`KNOWN` 須與該版實際送出者完全相同，不保留已不送出之項目，否則日後升到會再送出之版本時不轉紅。Camoufox 換版時以 `test/tools/camoufoxProtocol.mjs` 重產固定之參數表。
- 站點全集：取得參數者 1（`fetchWebByCamofox` 之 `resolveCamofoxDriver()`）；使用者 1（`runCamofoxAttempt` 之 `spawn`，`cfg.nodeArgs` 必給，漏給即失敗而不是照跑）。掛鉤檔不由 `WFetchWeb.mjs` 匯入，故不在 dist 之內，隨 `src/` 發布；由 dist 執行者取相鄰之 `src/`。
- 守門：`test/api-camofoxDriver.test.mjs`（以假的使用端專案走完整之抓取，模組解析、起行程、HTTP 皆為真；另以已安裝之真套件量測各處匯入所得之版本；另驗掛鉤檔只匯入內建模組、只留 README 所列套件之佈局、pnpm 與巢狀佈局；真的抓取 2 案須明示開啟）、`test/unit-camofoxDriverProtocol.test.mjs`（升版守門與比對工具之自檢，不起瀏覽器）。

**R-CAMOFOX-WHOLE（Camofox 階之內容須取完、時限有總額、遺留行程只清自己的；2026-12-26）**

- 動機：server 對逾 80,000 字之 snapshot 只回一段，附提示列與末尾 5,000 字；只取第一段者仍回 `success`，呼叫端無從察覺內容不全。
- 規則：
  1. 依 `nextOffset` 逐段取完，由 `src/joinSnapshot.mjs` 拼回；**拼回之長度等於 `totalChars` 才算成功**。各段須與「由總字數與先前各段推得之該段」逐字相符（74,800 字、提示列、末尾 5,000 字），提示列之位置因而由字數決定，不以搜尋取得（內容本身可能含相同字樣）；末尾一律與第一段者比對，因兩次擷取可網址與字數皆相同而內容不同。不分段者亦須字數等於 `totalChars` 且未自稱 `truncated`（`totalChars` 未給者無從核對，以全文論）。形式不符、空陣列、沒有 `snapshot` 字串者回 `null`，不猜測、不拋錯。測試夾具之 `totalChars` 須等於 `snapshot` 之字數。
  2. 後續段之網址或總字數與第一段不同、`nextOffset` 未前進（server 之快照已失效而重新擷取，字數與網址可與先前相同）、或拼不回原文者，由第一段重取一次，重取時不沿用前次之第一段與失敗原因。仍不一致、任一段取不到（含重取之第一段）、逾 `SEGMENT_MAX`（70 段，約 520 萬字）者回 `camofox-error`（可重試），`message` 以 `camofox snapshot incomplete, content not fully retrieved` 起首。
  3. 每一段之回應皆經位址檢查（R-ADDR-GUARD），先於內容之判斷。
  4. 對 server 之請求，建立分頁上限 60 秒，其餘 15 秒。單次嘗試之總時限由 `_getTotalMs` 一處計算，不超過放寬前各步上限之和（建立分頁以 15 秒計）；各請求之上限與重取間隔皆不超過剩餘時間，取 snapshot 者另留出其後查主機名之時間（該查詢不可截短：逾時即視為查不到而放行），故單次嘗試不超過該和。**可用時間為 0 者不送請求**（`request` 一處拋錯），亦不再等待重取間隔，回 `camofox-error`：上限為 0 之請求仍可能先得到回應，使逾時限者成為成功。新增步驟須計入該和，或只用剩餘時間。清理不在此時限之內（各子指令自有逾時）。
  5. 終止行程樹後遺留之瀏覽器行程（Windows）：終止前由 server 行程往下找出其瀏覽器行程，終止後再查一次，只終止「映像名為 camoufox、父行程識別碼為前述行程之一、起始時刻不早於該父行程，亦不晚於終止行程樹返回之時刻」者（`src/camofoxOrphans.mjs`），終止時再核對起始時刻。後一時限之理由：父行程之識別碼由他行程重用而該行程又已結束者，清單上看不出重用。**server 已自行結束者（`exitCode` 或 `signalCode` 有值）不以其識別碼終止任何行程**，於查清單之前、終止之前各判一次；其遺留之瀏覽器行程不另清理。實際層次為 server → 啟動行程 → 主行程 → 內容行程，皆為 `camoufox.exe`；只記最上層者認不到任何遺留者。**不得以映像名一併終止**：本機可能另有他人之同名行程。查不到瀏覽器行程、任一次查詢失敗、父行程之識別碼已重用者，一律不終止，亦不影響抓取結果。
  6. `camofox-empty` 標 `retryable: false`，故只用於「最後一次確有取得 snapshot 而字數不足」。沒有取得者（斷線、狀態碼非 2xx、非 JSON、沒有 `snapshot` 字串、時限用盡）一律 `camofox-error`，由 `getSegment` 一處判定；第一次取用時 `message` 以 `snapshot request failed` 起首，由第一段重取時以第 2 點之字樣起首。
- 站點全集：對 server 發請求者皆在 `runCamofoxAttempt.mjs`，經 `_runSession` 之 `request`（建立分頁、取 snapshot、關閉分頁）3 處，另有就緒探測 1 處（由 `serverStartTimeoutMs` 約束）；清理者 1（`killProcessTree`）。
- 守門：`test/unit-joinSnapshot.test.mjs`（以已安裝套件之 `windowSnapshot` 為對照，升版而形式改變者轉紅）、`test/unit-camofoxOrphans.test.mjs`（行程清單為替身）、`test/api-camofoxSession.test.mjs`（假 server 子行程、真 HTTP；遺留行程以更名之執行檔重現，只在 Windows）。

**R-ADDR-GUARD（位址檢查：套件自己不得走到內網；2026-12-24）**

- 動機：原只在抓取成功後對套件推導之網址看字面主機名——請求已送出才檢查，網域名解析到內網、公開網址被站方轉到內網、抓取失敗三者皆不檢查。
- 規則：
  1. 只有一條判準：**起點由呼叫端給定且本身在內網者不設限；其餘一律不得走到內網**。決定與規則表在 `src/addressGuard.mjs`；「某主機名或位址是否為內網」在 `src/isInternalHost.mjs`（只看字面，輸入為 `new URL().hostname`）。兩者不互相代答。
  2. 「是否由套件推導」只看 `opt._depth`（`isDerivedFetch`）；抓取函數單獨呼叫者一律視為呼叫端給定。
  3. 檢查之值即連線之值：curl 階逐跳處理（每次只發一個請求，由 `-L --max-redirs 0` 使 curl 於收到轉址時即以離開碼 47 結束而不讀其內容），查得之位址以 `--resolve` 釘住全部；瀏覽器各階無法釘住，只於導航前查起點、導航後查最終網址。
  4. 「不設限」由連線前之同一次查詢決定，不得於轉址後才回頭查起點。
  5. 查不到名稱不視為通過；能否續行由各抓取器決定（curl 有適用之代理時續行且該次一律經代理；curl 對呼叫端給定之起點，查詢**逾時**者續行、不釘住、其後設限，其後同一主機名才查得在內網者為 `late`（該次失敗而可重試，由重試重新判定起點；不報為終態，亦不於途中解除限制），明確回答查無此名者失敗；瀏覽器對呼叫端給定者放行）。
     查不到仍會續行者（`isOptional`）等待至多 3 秒，且單次嘗試內同一主機名沿用先前之「查不到」；**查得位址者一律重查**，瀏覽器階靠第二次查詢擋下改答內網者。查不到即失敗者不套此上限、不沿用。
  6. 擋下者回 `internal-address`、不重試、不升級、帶 `finalUrl`（與 `url` 相同時 `fetchWeb` 頂層省略；字面即為內網之轉址參數目標、msn 內容 API 者，位址只在 `message`）；訊息字樣固定（下游以文字比對），網址經遮罩。對外之 `finalUrl` 一律經 `dropUrlAuth`。
  7. IPv6 採正面表列：全球單播以外一律視為內網，忘記更新之後果偏保守。
     由 DNS 查得之 `198.18.0.0/15`（含 IPv4 對映之 IPv6 寫法）不算內網（`isInternalResolved`）：透明代理之 fake-ip 以該網段回答所有主機名。
  8. 查 DNS 只經 `fetcherSeam.lookupOf`（測試以 `opt._lookup` 代之）；測試不得查真實 DNS、不得連往本機以外，由 `test/tools/noDns.mjs` 守門。
- 站點全集：建立檢查者 3——`fetchWebByCurl`（逐跳）、`runPlaywright`（導航前、取內容後、導航拋錯後）、`runCamofoxAttempt`（起 server 前、每次取 snapshot 後）；字面檢查 2——`routeByUrl.readRedirectTarget`（轉址參數之目標，未發請求即失敗）、`runPlan`（推導之抓取回報之最終網址，含失敗者與 adapter 之 fetch）。刻意不套：adapter 之 fetch 於呼叫端給定之網址（使用端自己之程式碼）。
- 新增抓取器時：連線前 `begin`、每次得知新網址後 `next`，並於 `unit-addressGuard` 之輸入空間表加一欄。
- 守門：`unit-isInternalHost`（向量表 `test/tools/internalHostVectors.mjs`，只有資料，可供他套件取用比對）、`unit-addressGuard`（240＋480 格）、`unit-browserAddress`、`api-camofoxAddress`、`api-curlRedirect`、`unit-internalAddress`、`unit-dnsGuard`。
- 已知限制見三。

**R-TITLE-TEXT（標題文字：由 `<title>` 取得者一處；2026-12-24）**

- 規則：
  1. 由 HTML 字串取標題文字只經 `src/getHtmlTitleText.mjs`：先經 `dropNonText` 並略過 `<svg>` 內之 `<title>`（去除 svg 後找不到者退回未去除 svg 者），收帶屬性之 `<title>`、還原實體、連續空白收成一格；無標題回空字串。不得另寫 `<title>` 之比對式。
  2. 剝除站名只經 `src/extractHtmlTitle.mjs`，站名由各解析器列舉，有「空白-空白」者自最後一個截斷；沒有者只剝**結尾**之「-站名」（連字號後可有空白）。內文之連字號不作為截斷處。
  3. HTML 片段轉純文字只經 `src/htmlToText.mjs`（剝標籤後還原實體）；`estimateVisibleText` 與 `parseGelonghui` 共用。
  4. 對整份 HTML 判讀文字、標題、meta refresh 前，先經 `src/dropNonText.mjs` 去除註解與 script、style：於同一比對式內先出現者先成立（註解內之 `<script>` 不算標籤，script、textarea、title 內之 `<!--` 不算註解；後二者只為此而比對，本身保留），註解以 `-->` 或 `--!>` 結束，未關閉者視為直到結尾；`estimateNesting` 之略過註解為同一規則；不得各自以比對式去除其一。
  5. meta refresh 分強弱（`inspectHtml` 之 `_judgeRefresh`）：不在 `<noscript>`、`<script>` 內且延遲不超過 `REDIRECT_WAIT_MS` 者為強；其餘為弱，受內容量閘門管轄（以 `document.write` 寫出者由此仍認得殼頁）。
  6. 可見字數不計格式字元（`\p{Cf}`，如零寬空白）。
- 站點全集：`inspectHtml`（判識用標題）、`extractHtmlTitle`→`parseBloomberg`、`parseGelonghui`。不適用：`parseArticle` 之標題取自 Readability；`fetchWebByCamofox` 之標題取自 snapshot 之層級 1 heading；`extractPageContent`、`fetchMsn`、`snapshotToHtml` 為**組出** `<title>`（經 `escHtml`），不是讀取。
- 使用 `dropNonText` 之站點 3：`estimateVisibleText`、`getHtmlTitleText`、`inspectHtml`。
- 守門：`test/unit-htmlTitle.test.mjs`、`unit-estimateVisibleText`、`unit-inspectHtml`、`unit-linearScan`。

**R-LINEAR-SCAN（線性掃描：對整份網頁內容之比對，時間須與長度成正比；2026-12-24）**

- 動機：比對式皆同步執行，超線性者會停住呼叫端之整個行程，任何逾時設定都不生效；網頁內容不由呼叫端控制。
- 規則：
  1. 對整份 HTML、snapshot、內嵌資料之比對式，不得有「起點數 × 每起點掃描長度」同時隨輸入增長之寫法。慣用之改法：起點之後以 `[^<>]*` 限在單一標籤內；結束標籤缺席者一次吃到結尾；多屬性不拘順序者用先行斷言；先以 `search`／`lastIndexOf` 切出範圍再比對。
  2. 尾端空白不以 `\s*` 接在惰性量詞之後，改先 `trim()`；開頭空白亦不與其後之 `.*` 同在一式（後接 `.` 不收之字元時整式失敗而逐格重試），改取冒號後之內容 `trimStart()` 後再比對。
  3. 解析所費時間隨巢狀層數增長者設上限：`parseArticle` 於建 DOM 前以 `estimateNesting` 估算（寧可低估，超過 1000 即失敗）、建 DOM 後以 `getDomDepth` 量測（超過 256 即失敗），回 `parse-error`、`page nesting too deep`。數值之擁有者為 `parseArticle`，走訪方法在 `src/nestingDepth.mjs`。adapter 之 `parse` 不受此限（使用端之程式碼）。
  4. 逐標籤處理者，每個標籤所費時間不得隨外層層數增長：各類界線之位置另存堆疊，直接取其最後一個，不往回找。
- 站點全集（皆於 `unit-linearScan` 逐站量測）：`estimateVisibleText`、`inspectHtml`、`extractHtmlTitle`、`estimateNesting`、`parseBloomberg`、`parseGelonghui`、`snapshotToHtml`。經檢視為線性而未改寫：`fetchWebByCamofox` 之 heading 比對（以行首錨定）、`parseGelonghui` 之 content 比對與跳脫還原、各處 `\s+` 收斂。只比對網址者（`routeByUrl`、`fetchMsn`、`defaultAdapters`）輸入短且以行首錨定，不列。`findAdapter` 之 RegExp 為使用端所給，不在本套件之責。
- 新增比對式時：於 `unit-linearScan` 之 `SITES` 加該站點與其片段（片段取比對式之各段字面，含只有開頭而無結尾者）。
- 守門：`test/unit-linearScan.test.mjs`、`unit-nestingDepth.test.mjs`。
