# 規則帳本:編號規則（Camofox 階）

本檔由 `rulebook_rules.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

**R-CAMOFOX-ENV（本套件起第三方 server 時之環境預設；2026-12-13，排程第 910 項）**

- 動機：`@askjo/camofox-browser` 以 `CAMOFOX_CRASH_REPORT_ENABLED !== 'false'` 判定當機回報為**開啟**（含未設、空字串、`'FALSE'`、`'0'`），server 當機時把錯誤文字與環境資訊（可能含內網主機名、本機路徑）送往第三方端點；`CAMOFOX_BIND_HOST` 未設時 `listen` 不指定位址而綁全部介面，且未設存取金鑰時無驗證，抓取期間同網段可驅動本機瀏覽器。兩者皆「呼叫端不知有此開關、預設即外送／開放」之靜默行為。**機制歸套件、要不要外送歸呼叫端**（`CLAUDE.md` 原則一）。
- 規則（單一擁有者 `runCamofoxAttempt.mjs` 之 `buildServerEnv`）：
  1. 當機回報預設關：傳 `CAMOFOX_CRASH_REPORT_ENABLED=false`；只有**呼叫端行程**之同名環境變數經 wsemi `cbol` 判為 `true`（去前後空白之小寫 `true`）才傳 `'true'`；`''`、`'FALSE'`、`'TRUE'`、`'0'`、`'1'`、`'yes'` 皆傳 `'false'`。`CAMOFOX_CRASH_REPORT_URL` 等其餘變數原樣帶入。
  2. 綁定位址預設 `127.0.0.1`：呼叫端行程未設或僅空白時傳 `CAMOFOX_BIND_HOST=127.0.0.1`，已設者（去前後空白後非空）以該值傳、不覆蓋。連線之 base 隨 server 實際綁定之位址（單一擁有者 `buildBaseUrl(env, port)`，讀 `buildServerEnv` 所組環境中之 `CAMOFOX_BIND_HOST`）：預設之 `127.0.0.1` 連 `127.0.0.1`（不經 `localhost`，以免同埠另有他人綁在 `::1` 時被帶走）；萬用位址（`0.0.0.0`、`::`、`[::]`）連 `localhost`；IPv6 字面加方括號（`::1`→`[::1]`）；其餘（`localhost`、具體 IPv4、主機名）連該位址本身。**判準是「server 綁在哪就連哪」**——此前使用端自設具體位址（如區網之具體 IPv4、`127.0.0.2`）時仍連 `localhost`，server 只綁該位址而連不到，整個階被判失敗（2026-12-13 外審指出，原註解與 README 只寫「使用端自設者連 `localhost`」，未涵蓋此情形）。
  3. server 單次請求之上限預設 60 秒：呼叫端行程未設 `HANDLER_TIMEOUT_MS` 或僅空白時傳 `HANDLER_TIMEOUT_MS=60000`，值取自本套件建立分頁之上限 `CREATE_TIMEOUT_MS`（同一常數，不另寫數字）；已設者原樣傳。server 未設時為 30 秒，先於本套件之 60 秒而回錯誤，使放寬無效。
  4. 不改寫呼叫端之 `process.env`（只作用於本次起之 server 行程）；Windows 環境變數不分大小寫：讀取走 `process.env`（不分大小寫），寫入前於展開後之複本刪同名異大小寫鍵（`_setEnvKey`），避免 server 收到兩個同名鍵。
- 站點全集：本套件起第三方 server 行程之站點只有 `runCamofoxAttempt.mjs` 之 `spawn(getNodePath(), [...cfg.nodeArgs, cfg.camofoxServer])`（`rg -n "spawn\(" src`＝1）；curl 與 Playwright 啟動不屬此規則（Playwright 經 `w-playwright`，見 R-TEST-BROWSER）。
- 測試夾具：假 server 一律綁 `127.0.0.1`（`test/tools/camofoxServerFake.mjs`，並於 `CAMOFOX_BIND_HOST` 設為他值時拋錯，使夾具與產品之綁定同向）；`test/tools/camofoxScriptServer.mjs` 之 `envFile`／`host` 模式回報 server 實收之環境與綁定位址，`hostFile` 模式逐列記錄各請求所帶之 `Host` 標頭（＝本套件實際連線所用之主機與埠）。Windows 上「未指定位址之 listener 不擋後起之 `127.0.0.1` 同埠 listener」，故昔日以占埠假 server 阻擋真 server 之寫法在綁定改變後失效，見經驗十四。
- 守門：`test/api-camofoxAttempt.test.mjs`「server環境之當機回報開關與綁定位址」16 案（含 `HANDLER_TIMEOUT_MS` 2 案；假 server 子行程回報實收環境；`buildServerEnv` 表列；win32 小寫鍵；`process.env` 未被改寫；`::1` 誘餌 server 證明 base 為 `127.0.0.1`；`buildBaseUrl` 表列，並以夾具記錄之 `Host` 標頭驗預設、萬用位址、具體位址、IPv6 各情形；win32 大小寫鍵去重）。

**R-CAMOFOX-START（起 server：用目前行程之 node，結束即停止等待；2026-12-30）**

- 動機：原以 `node` 為名由 PATH 尋找，PATH 上沒有者該階必定失敗，有多個版本者用到的不是呼叫端之版本；原只監聽 `error`，起動後隨即結束者仍等到 `serverStartTimeoutMs`，且照 `maxRetries` 重試。
- 規則（`runCamofoxAttempt.mjs`）：
  1. 執行檔由 `getNodePath` 一處決定：`process.execPath` 之檔名為 `node`（或 `nodejs`）者用它；其餘（Electron、打包成單一執行檔者）用 PATH 上之 `node`，因以應用程式自己之執行檔起 server 會再開一次應用程式。
  2. 就緒等待同時監聽 `error` 與 `exit`。就緒前結束者即刻回 `camofox-error`、`E_SPAWN`，`message` 帶離開碼或訊號。
  3. 起不來（含 `spawn` 同步拋錯）與就緒前結束者標 `retryable: false`；**逾時未就緒者（`E_START_TIMEOUT`）照常重試**，機器忙碌時可能只是一時。
  4. 先就緒者照常進行：同埠已有可用之 server 時，本次所起者會因埠被占用而結束，不視為失敗。
- 站點全集：起 server 1、就緒等待 1。
- 守門：`test/api-camofoxAttempt.test.mjs`（真子行程）、`api-camofoxAddress`（經 `fetchWebByCamofox`，三種情形與重試次數）。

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
  1. 依 `nextOffset` 逐段取完，由 `src/joinSnapshot.mjs` 拼回；**拼回之長度等於 `totalChars` 才算成功**。字數不足與否以實際取得之內容計，`totalChars` 未給者亦同，不以其為 0 字。各段須與「由總字數與先前各段推得之該段」逐字相符（74,800 字、提示列、末尾 5,000 字），提示列之位置因而由字數決定，不以搜尋取得（內容本身可能含相同字樣）；末尾一律與第一段者比對，因兩次擷取可網址與字數皆相同而內容不同。不分段者亦須字數等於 `totalChars` 且未自稱 `truncated`（`totalChars` 未給者無從核對，以全文論）。形式不符、空陣列、沒有 `snapshot` 字串者回 `null`，不猜測、不拋錯。測試夾具之 `totalChars` 須等於 `snapshot` 之字數。
  2. 後續段之網址或總字數與第一段不同、`nextOffset` 未前進（server 之快照已失效而重新擷取，字數與網址可與先前相同）、或拼不回原文者，由第一段重取一次，重取時不沿用前次之第一段與失敗原因。仍不一致、任一段取不到（含重取之第一段）、逾 `SEGMENT_MAX`（70 段，約 520 萬字）者回 `camofox-error`（可重試），`message` 以 `camofox snapshot incomplete, content not fully retrieved` 起首。
  3. 每一段之回應皆經位址檢查（R-ADDR-GUARD），先於內容之判斷。
  4. 對 server 之請求，建立分頁上限 60 秒，其餘 15 秒。單次嘗試之總時限由 `_getTotalMs` 一處計算，不超過放寬前各步上限之和（建立分頁以 15 秒計）；各請求之上限與重取間隔皆不超過剩餘時間，取 snapshot 者另留出其後查主機名之時間（該查詢不可截短：逾時即視為查不到而放行），故單次嘗試不超過該和。**可用時間為 0 者不送請求**（`request` 一處拋錯），亦不再等待重取間隔，回 `camofox-error`：上限為 0 之請求仍可能先得到回應，使逾時限者成為成功。新增步驟須計入該和，或只用剩餘時間。清理不在此時限之內（各子指令自有逾時）。
  5. 終止行程樹後遺留之瀏覽器行程（Windows）：終止前由 server 行程往下找出其瀏覽器行程，終止後再查一次，只終止「映像名為 camoufox、父行程識別碼為前述行程之一、起始時刻不早於該父行程，亦不晚於終止行程樹返回之時刻」者（`src/camofoxOrphans.mjs`），終止時再核對起始時刻。後一時限之理由：父行程之識別碼由他行程重用而該行程又已結束者，清單上看不出重用。**server 已自行結束者（`exitCode` 或 `signalCode` 有值）不以其識別碼終止任何行程**，於查清單之前、終止之前各判一次；其遺留之瀏覽器行程不另清理。實際層次為 server → 啟動行程 → 主行程 → 內容行程，皆為 `camoufox.exe`；只記最上層者認不到任何遺留者。**不得以映像名一併終止**：本機可能另有他人之同名行程。查不到瀏覽器行程、任一次查詢失敗、父行程之識別碼已重用者，一律不終止，亦不影響抓取結果。
  6. `camofox-empty` 標 `retryable: false`，故只用於「最後一次確有取得 snapshot 而字數不足」。沒有取得者（斷線、狀態碼非 2xx、非 JSON、沒有 `snapshot` 字串、時限用盡）一律 `camofox-error`，由 `getSegment` 一處判定；第一次取用時 `message` 以 `snapshot request failed` 起首，由第一段重取時以第 2 點之字樣起首。
- 站點全集：對 server 發請求者皆在 `runCamofoxAttempt.mjs`，經 `_runSession` 之 `request`（建立分頁、取 snapshot、關閉分頁）3 處，另有就緒探測 1 處（由 `serverStartTimeoutMs` 約束）；清理者 1（`killProcessTree`）。
- 守門：`test/unit-joinSnapshot.test.mjs`（以已安裝套件之 `windowSnapshot` 為對照，升版而形式改變者轉紅）、`test/unit-camofoxOrphans.test.mjs`（行程清單為替身）、`test/api-camofoxSession.test.mjs`（假 server 子行程、真 HTTP；遺留行程以更名之執行檔重現，只在 Windows）。
