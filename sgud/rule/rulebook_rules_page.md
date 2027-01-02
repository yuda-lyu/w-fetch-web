# 規則帳本:編號規則（位址檢查與頁面內容）

本檔由 `rulebook_rules.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

**R-ADDR-GUARD（位址檢查：套件自己不得走到內網；2026-12-24）**

- 動機：原只在抓取成功後對套件推導之網址看字面主機名——請求已送出才檢查，網域名解析到內網、公開網址被站方轉到內網、抓取失敗三者皆不檢查。
- 規則：
  1. 只有一條判準：**起點由呼叫端給定且本身在內網者不設限；其餘一律不得走到內網**。決定與規則表在 `src/addressGuard.mjs`；「某主機名或位址是否為內網」在 `src/isInternalHost.mjs`（只看字面，輸入為 `new URL().hostname`）。兩者不互相代答。
  2. 「是否由套件推導」只看 `opt._depth`（`isDerivedFetch`）；抓取函數單獨呼叫者一律視為呼叫端給定。
     **由套件組出或取出之網址一律標為推導**（`_depth` 至少為 1），不論其主機是否固定：現有 2 處，`fetchWeb`（轉址參數之目標，遞迴時加 1）與 `fetchMsn`（內容 API；已在推導中者沿用其層數）。新增以套件自行組出之網址發請求者，須同此標明。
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
     標題內容取到 `</title` 為止（不分大小寫，其後為空白、`/`、`>`），其間之 `<` 與標籤字樣照留為文字，與 HTML 對 `<title>` 之規定相同；`</titles>` 不算結束。沒有結束標籤者只取到第一個 `<` 之前（2027-01-02）。
     略過 `<svg>` 須與找標題同一次走訪並於第一個標題即停：先整份去除 svg 者，標題內之 `<svg` 字樣會使其後全部失去。
  2. 剝除站名只經 `src/extractHtmlTitle.mjs`，站名由各解析器列舉，有「空白-空白」者自最後一個截斷；沒有者只剝**結尾**之「-站名」（連字號後可有空白）。內文之連字號不作為截斷處。
  3. HTML 片段轉純文字只經 `src/htmlToText.mjs`（剝標籤後還原實體）；`estimateVisibleText` 與 `parseGelonghui` 共用。標籤之結尾以 `scanTags` 之 `readTag` 判定（引號內之 `>` 不算），不以 `<[^>]+>` 比對；標籤至結尾未關閉者自該處起改以後者去除，不丟文字亦不重掃。
  4. 對整份 HTML 判讀文字、標題、meta refresh 前，先經 `src/dropNonText.mjs` 去除註解與 script、style：於同一比對式內先出現者先成立（註解內之 `<script>` 不算標籤，script、textarea、title 內之 `<!--` 不算註解；後二者只為此而比對，本身保留），註解以 `-->` 或 `--!>` 結束，未關閉者視為直到結尾；`estimateNesting` 之略過註解為同一規則；不得各自以比對式去除其一。
  5. meta refresh 分強弱（`inspectHtml` 之 `_judgeRefresh`）：不在 `<noscript>`、`<script>` 內且延遲不超過 `REDIRECT_WAIT_MS` 者為強；其餘為弱，受內容量閘門管轄（以 `document.write` 寫出者由此仍認得殼頁）。
  6. 可見字數不計格式字元（`\p{Cf}`，如零寬空白）。
  7. 由原始 HTML 找標籤（取其位置，或計其層數）只經 `src/scanTags.mjs`：略過註解與屬性值內者；內容為純文字之元素（`RAW_TEXT`）由使用處以 `rawTextEnd` 跳過。不得以字串搜尋標籤名（`estimateVisibleText` 原以此找 `<body>`，註解或 script 內提到者即切錯）。
- 站點全集：`inspectHtml`（判識用標題）、`extractHtmlTitle`→`parseBloomberg`、`parseGelonghui`。不適用：`parseArticle` 之標題取自 Readability；`fetchWebByCamofox` 之標題取自 snapshot 之層級 1 heading；`extractPageContent`、`fetchMsn`、`snapshotToHtml` 為**組出** `<title>`（經 `escHtml`），不是讀取。
- 使用 `dropNonText` 之站點 4：`estimateVisibleText`、`getHtmlTitleText`、`inspectHtml`、`decodeHtml`（找 `<meta>` 宣告）。使用 `scanTags` 之站點 3：`estimateVisibleText`、`nestingDepth`、`htmlToText`。
- 守門：`test/unit-htmlTitle.test.mjs`、`unit-estimateVisibleText`、`unit-inspectHtml`、`unit-linearScan`。

**R-LINEAR-SCAN（線性掃描：對整份網頁內容之比對，時間須與長度成正比；2026-12-24）**

- 動機：比對式皆同步執行，超線性者會停住呼叫端之整個行程，任何逾時設定都不生效；網頁內容不由呼叫端控制。
- 規則：
  1. 對整份 HTML、snapshot、內嵌資料之比對式，不得有「起點數 × 每起點掃描長度」同時隨輸入增長之寫法。慣用之改法：起點之後以 `[^<>]*` 限在單一標籤內；結束標籤缺席者一次吃到結尾；多屬性不拘順序者用先行斷言；先以 `search`／`lastIndexOf` 切出範圍再比對。
  2. 尾端空白不以 `\s*` 接在惰性量詞之後，改先 `trim()`；開頭空白亦不與其後之 `.*` 同在一式（後接 `.` 不收之字元時整式失敗而逐格重試），改取冒號後之內容 `trimStart()` 後再比對。
  3. 解析所費時間隨巢狀層數增長者設上限：`parseArticle` 於建 DOM 前以 `estimateNesting` 估算（寧可低估，超過 1000 即失敗）、建 DOM 後以 `getDomDepth` 量測（超過 256 即失敗），回 `parse-error`、`page nesting too deep`。數值之擁有者為 `parseArticle`，走訪方法在 `src/nestingDepth.mjs`。adapter 之 `parse` 不受此限（使用端之程式碼）。
  4. 逐標籤處理者，每個標籤所費時間不得隨外層層數增長：各類界線之位置另存堆疊，直接取其最後一個，不往回找。
- 站點全集（皆於 `unit-linearScan` 逐站量測）：`estimateVisibleText`、`inspectHtml`、`extractHtmlTitle`、`estimateNesting`、`parseBloomberg`、`parseGelonghui`、`snapshotToHtml`、`decodeHtml`（內容、內容型別各一）、`logText`（`htmlToText` 經 `estimateVisibleText` 與 `parseGelonghui` 量測）。於頁面內執行之 `getDeepText` 另於 `unit-getDeepText` 量測。經檢視為線性而未改寫：`fetchWebByCamofox` 之 heading 比對（以行首錨定）、`parseGelonghui` 之 content 比對與跳脫還原、各處 `\s+` 收斂。只比對網址者（`routeByUrl`、`fetchMsn`、`defaultAdapters`）輸入短且以行首錨定，不列。`findAdapter` 之 RegExp 為使用端所給，不在本套件之責。
- 新增比對式時：於 `unit-linearScan` 之 `SITES` 加該站點與其片段（片段取比對式之各段字面，含只有開頭而無結尾者）。
- 守門：`test/unit-linearScan.test.mjs`、`unit-nestingDepth.test.mjs`。

**R-DECODE（回應之編碼：只由 `src/decodeHtml.mjs` 決定；2026-12-30）**

- 動機：curl 之輸出原一律以 UTF-8 解讀，以他種編碼之頁面得到亂碼而仍回報成功，呼叫端無從還原。瀏覽器各階由瀏覽器解碼，不在此列。
- 規則：
  1. curl 階取位元組（`encoding: 'buffer'`），內容型別由 `--write-out` 之 `%{content_type}` 取得，尾端兩行亦由位元組切出；解碼前不得把內容轉為字串。
  2. 次序為檔首之 BOM、回應標頭之 `charset`、XML 宣告（只限以 `<?xml` 起首者）、`<meta>`。某來源之名稱 `TextDecoder` 不認得者視同未宣告而續看下一個；皆無者為 UTF-8。
     BOM 恆先，與瀏覽器及 WHATWG 之規則相同（2026-12-30 主控裁定）：BOM 是內容自身之位元組，標頭常由伺服器設定統一送出。
  3. `<meta>` 只在標頭未給內容型別或其為 HTML、且內容不以大括號或中括號起首時才看；註解、script、style 內者不算；只看前 64 KB。
     標頭未給內容型別而內容（略過 BOM 與空白）以 `<?xml`、`<rss`、`<feed` 起首者為 XML，不看 `<meta>`：訂閱源之內文常帶 `<meta charset>` 字樣，那是資料。XHTML（`<?xml` 起首而根為 `html`）亦同：Chromium 161 對沒有標頭而以 `<?xml` 起首者判為 `text/xml`，沒有 XML 宣告編碼時以 UTF-8 解讀，不看 `<meta>`（2027-01-02 以受管之無頭 Chromium 實測 10 種回應）。標頭為 HTML 者照看，與瀏覽器相同。
  4. 標示為 UTF-16 而內容以單位元組之 `<` 起首者，不採用該標示。
  5. 不屬所採編碼之位元組解為 U+FFFD，不拋錯，亦不因此改判失敗（見三）。
- 站點全集：1（`fetchWebByCurl` 之 `_runOnce`）。新增不經瀏覽器之抓取方式者須同經此模組。
- 守門：`test/unit-decodeHtml.test.mjs`、`unit-addressGuard`（`--write-out` 與取位元組之接線）、`api-fetchWebByCurl`（真 curl、逐位元組之本機伺服器）、`unit-linearScan`。

**R-RULE-URL（站台規則比對之網址：一律經 `src/ruleUrl.mjs`；2026-12-30）**

- 動機：規則原比對呼叫端給的原字串，前後空白、主機大寫、省略雙斜線、帶帳密等書寫皆抓得到卻對不上規則，該站台之專屬處理靜默失效。
- 規則：
  1. 內建之規則（`routeByUrl` 五組、`fetchMsn.matchMsn`）只比對 `ruleUrl(url)`；使用端以 RegExp 給之 `match`（`findAdapter`）比對原字串與 `ruleUrl(url)`，任一命中即算，使既有寫法不失效；函數式 `match` 收原字串。
  2. `ruleUrl` 只供比對；送出請求與寫入結果之網址不變。
  3. 轉址參數之值只解碼一次；解一次後仍不是絕對網址、再解一次才是者（雙重編碼）才解第二次（`routeByUrl` 之 `_decodeTarget`）。目標之百分比編碼屬目標自己。
- 站點全集：`rg -n "ruleUrl\(" src` 扣除本體與註解得 4（`routeByUrl` 2、`fetchMsn` 1、`findAdapter` 1）；`rg -n "decodeURIComponent" src` 得 1。
- 守門：`test/unit-ruleUrl.test.mjs`。

**R-DEEP-TEXT（頁面內取文字：走訪全部子節點；2026-12-30）**

- 動機：原只走訪子元素，與子元素並列之文字整段遺失，各元素之文字直接相接。
- 規則：於頁面內取得穿透 Shadow DOM 之文字只經 `src/getDeepText.mjs`。它被轉為原始碼送入瀏覽器，故函數內不得引用外部名稱；有 `shadowRoot` 者取其內容，插槽取放入之節點（沒有者取預設內容），未放入插槽者不取，故內容不重複；區塊邊界換行、表格同列各格以空白相隔；不顯示之元素照取。
- 站點全集：1（`extractPageContent` 之 `page.evaluate(getDeepText)`）。
- 守門：`test/unit-getDeepText.test.mjs`（jsdom）、`api-fetchWebByPlaywrightHeadless`（真瀏覽器）。
