# 狀態（現況）

本檔記**現況**：各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證之結果；只記現況，不寫過程（過程見 `sgud/exp/experience.md`，藍圖見 `sgud/rule/rulebook.md`）。
本檔自 2026-11-14 起建立，**只記已當場核實者**；未列之功能其現況以規則帳本與測試為準。

## 版本與相依

| 項目 | 現況 |
|---|---|
| `package.json` 版本 | 1.0.93（2026-12-13 核實；`package-lock.json` 根之 `version` 為 1.0.92，落後一版，本輪未動） |
| `wsemi` | `^1.9.112`（已安裝 1.9.112）；`dayjs` 由 wsemi 提供，本套件不宣告、`src`／`test`／`toolg` 不直接匯入 |
| 瀏覽器啟動 | 一律經 `w-playwright`（帳本 R-PW-ONLY、R-PW-WIRING；經驗八） |
| `jsdom` | 31.0.0（宣告 `^31.0.0`；2026-11-14 由 30.1.3 升級，帳本四有逐項差異與判讀）。傳遞相依：`parse5` 8.1.0、新增 `bcp-47`／`bcp-47-match`／`parse5-parser-stream`(8.1.0) |
| `@mozilla/readability` | 0.6.0 |
| Node.js 需求 | 隨 `jsdom` 之 `engines`：`^22.22.2 \|\| ^24.15.0 \|\| >=26`（與 30.1.3 相同） |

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
| opt 讀取 | 一律經 `src/getOpt.mjs`（wsemi `getOptReader`；一般物件、自有屬性、讀取拋錯視為未給；埠號 1～65535）；轉傳用 `copyOpt`（帳本 R-OPT-READ） |
| 入口「不 reject」 | 網址非字串以 `cstr`；`method` 只認自有鍵；判識器 `message` 拋錯保留命中判定；Camofox `spawn` 失敗回 `camofox-error` |
| 診斷與對外訊息 | 含憑證之路徑遮罩（`src/errText.mjs`＋`maskDiagText`；帳本 R-DIAG-MASK）；`useShowLog:false` 及於重試、snapshot、點擊訊息 |
| Camofox | 清理經 `execProcessKillPid`（Windows 隱藏視窗）；就緒等待 `waitFun` `timeoutMs`；session 鍵 `genID` |
| 其他改用 wsemi | `pmRetry`（`withRetry`）、`htmlEncode` `onlySymbols`（`src/escHtml.mjs`，合成內容判識前以 `unescQuotes` 還原引號）、`j2o`、`cint`、`randomRange`／`randomIntRange`、`iseobj` |
| 測試 | `unit-optContract`、`unit-diagMask`、`unit-escapeContract`、`api-camofoxAttempt`（假 server 腳本 `test/tools/camofoxScriptServer.mjs`）、`unit-playwrightWiring`（假瀏覽器段）、`unit-runCamofoxAttempt`、`unit-withRetry`、`unit-getOpt` |
| 已知缺口（未修，待裁示） | ①（已於 2026-12-13 修，見下節）；②adapter 自報之 `message` 於結果不遮（只在印出時遮）；③百分比編碼之查詢參數名、`key=`／`sig=` 等不遮；④（已於 2026-12-13 修，見下節）；⑤Linux／macOS 上 server 先行結束而遺留之子行程不在清理範圍 |

## 掛點讀取契約與 camofox server 環境（2026-12-13，排程第 910 項；帳本 R-HOOK-READ、R-CAMOFOX-ENV）

| 項目 | 現況 |
|---|---|
| 使用端掛點物件之讀取 | adapter 條目、`opt.adapters`／`opt.detectors` 陣列、判識器、`parse` 回傳值、`fetch`／抓取器回傳值之欄位，只在契約模組讀一次成快照（`adapterContract` 之 `readAdapter`／`readAdapterFlags`／`readAdapterList`／`normalizeParsed`、`detectorContract` 之 `readDetector`／`readDetectors`、`fetchContract` 之 `runFetchSafely`），下游只讀快照；函數欄以 `Reflect.apply(f, 使用端原物件, args)` 包裝 |
| 讀取拋錯之去處 | adapter 或其陣列→`adapter-error`（固定詞彙、不發請求）；判識器→略過該項並警告；`parse` 回傳值→`parse-error`；`fetch` 回傳值→`adapter-fetch-error`；內建抓取器位置→`fetcher-error`；`fetchWeb` 不 reject |
| 其他 | 判識器 `test` 回傳 Promise 者略過該項並警告；失敗 `message` 非字串者正規化；`meta.httpCode` 已傳入 `adapter.parse`；判識器 `message`／`test` 之 `this` 為使用端原物件（原為正規化複本） |
| camofox server 環境 | 本套件起 server 時當機回報預設關（`CAMOFOX_CRASH_REPORT_ENABLED=false`；呼叫端行程之同名變數經 wsemi `cbol` 判為 `true` 才傳 `true`）；綁定位址預設 `127.0.0.1`（呼叫端已設 `CAMOFOX_BIND_HOST` 者以該值傳）；連線主機隨綁定位址（`buildBaseUrl`：預設連 `127.0.0.1`、萬用位址連 `localhost`、IPv6 字面加方括號、其餘連該位址）；不改寫呼叫端 `process.env` |
| 測試 | `unit-hookNoReject`（54 案）、`unit-adapterContract`（60）／`unit-detectorContract`（56）／`unit-findAdapter`（41）／`unit-fetchContract`（35，契約模組）、`unit-hookReadOwner`（19 案，結構守門）、`api-camofoxAttempt`（23 案，假 server 子行程回報實收環境）；工具 `test/tools/hostile.mjs`（取值器替身）；手寫變異 M1–M20（M9c 為備援，單獨移除存活，成對移除 M9e 即紅）；機械變異（mutcheck）src 八檔 369 項殺 360、餘 8 等價與 1 同步懸置，`runCamofoxAttempt.mjs` 43 項全殺 |
| 範圍外（已知未修） | `getOptArr` 把「整個已撤銷之 Proxy 作為 `opt.adapters`／`opt.detectors`」視為未給（R-OPT-READ 之既有語意）；`isValidAdapter`／`isValidDetector`／`normalizeDetector` 保留為對外 API，下游不再呼叫 |
| 未發布 | 本輪未提交、未發布、未改 `version`／相依；`dist` 於發布時重產 |

## 禁止升級至有頭階（`opt.allowHeaded`，帳本 R-ALLOW-HEADED；2026-12-09，排程第 1049 項、Gitea #324）

| 項目 | 現況 |
|---|---|
| 選項 | `fetchWeb` 之 `opt.allowHeaded`（Boolean，預設 `true`＝既有行為）；經 `getOptBool` 讀，給了而非布林者視為未給（字串 `'false'` 亦得 `true`） |
| `false` 之效果 | `buildPlan` 自 5 條含有頭階之路徑（一般階梯、`requiresHeaded`、JS 轉址、SPA、指定 `playwright-headed`）剔除該階，其餘階次序不變；`skips` 回報原位；`runPlan` 於階梯走到原位時於 `attempts` 留 `{ method:'playwright-headed', status:'skipped', reason:'headed-not-allowed', message }`（前階已成功或 adapter 收攤者不出現） |
| 指定 `playwright-headed` ＋ `false` | 不啟動任何瀏覽器，`status:'error'`、`reason:'headed-not-allowed'`、`attempts` 為該略過列；**例外**：命中 adapter 之 fetch 階照常先行——其成功即回成功結果、其 `fallback:false` 收攤者回其自報之 `reason`（無略過列）、其失敗而續走者才有略過列（三者皆有測試） |
| 失敗歸因值域 | 25（新增 `headed-not-allowed`）；`attempts` 之 `status` 值域 4（新增 `skipped`，只在 `allowHeaded:false` 時出現） |
| 不涵蓋 | Camofox 階（server 以無頭啟動）；直接呼叫之 `fetchWebByPlaywrightHead`（明確要求有頭，不經計畫） |
| 測試 | `test/unit-allowHeaded.test.mjs`（`buildPlan` 5 路徑 × 2 值之計畫鍵序列與略過資料、純資料、`fetchWeb` 以 `_fetchers` 替身驗有頭階呼叫次數／`attempts`／camofox 照常／`true` 與未給行為不變、矛盾組合、adapter 組合、非布林、過程訊息）；不啟動瀏覽器、不連網 |
| 未發布 | 本輪未提交、未發布、未改 `version`；`dist` 於發布時重產 |

## Readability 解析路徑（`src/parseArticle.mjs`）

| 項目 | 現況 |
|---|---|
| jsdom 使用站點 | 全專案一處：`parseArticle.mjs` 之 `new JSDOM(html, { url, virtualConsole })`；未設 `runScripts`／`resources` → 不執行 script、不載子資源、不發請求（帳本 R-JSDOM-QUIET） |
| 對呼叫端 console | 靜音（`new VirtualConsole()`）：jsdom 31 起畸形 CSS 會對預設 console 印「Could not parse CSS stylesheet」，已隔絕 |
| 對外結果之已知差異（相對 jsdom 30.x） | `style="DISPLAY:NONE"` 等屬性名大寫之 inline style 現判為隱藏（與瀏覽器一致），README 已載明 |
| 測試 | `test/unit-parseArticle.test.mjs` 46 案（不對外取資源、script 不執行、inline style 隱藏判定 18 列、不寫 console、錯誤邊界與輸入形態 15 列、title、站點接線 2 案）；另有多檔經 `parseArticle` 走到 Readability 路徑 |
| 已知缺口（未修） | `parseArticle` 對深層巢狀頁面無守門：Readability 耗時超線性（800 層約 1.5 秒、1600 層約 14.6 秒、3000 層逾 3 分鐘不返回，同步佔滿事件迴圈），與 jsdom 版本無關；**待裁示**（`sgud/feedback/feedback.md` 第 5 列） |

## 需瀏覽器之測試（帳本 R-TEST-BROWSER）

| 項目 | 現況 |
|---|---|
| 預設引擎 | Playwright 受管之 headless shell（缺檔時 `ensureChromium()` 下載一次）；有頭抓取器之案例亦同，不開視窗 |
| 安裝版 Chrome | 明示開啟：`WFETCHWEB_REAL_CHROME=1`（無頭）、再加 `WFETCHWEB_REAL_CHROME_HEADED=1`（有頭）。原 `WFETCHWEB_SKIP_HEADED` 已移除 |
| 守門 | `test/tools/browserGuard.mjs`＋`noBrowser.mjs`；測試 `test/unit-browserGuard.test.mjs` |
| 已知限制 | 守門只守測試行程直接起之行程；經 `cmd /c …` 等包裝再起瀏覽器、受測物另起之子行程（camofox server 起 Camoufox）不在內 |
| 未驗 | 明示開啟安裝版 Chrome 之跑法，本機自 2026-12-04 起未實跑（本機規範不得啟動安裝版） |

## 最近一次驗證

- 2026-12-13（排程第 910 項，掛點讀取契約與 camofox server 環境）：全套（`test/*.test.mjs`，經測試鎖，載入網路守門預載）並行與循序各一次，皆 **936 tests／934 passing／2 pending／0 failing**（修前同法 910／908／2／0，差 26＝本輪新增案；pending 名單同前：camofox 環境相依 2 案）。把最終版 7 個新增或改動之測試檔放到 HEAD 之 `src`：288 案中 117 綠（掃描器自測、保持行為者）、171 紅（47 為新匯出不存在、115 斷言失敗、9 為例外）、0 逾時。機械變異（mutcheck）：八個 `src` 檔 369 項殺 360、8 項存活皆為等價（各附可重跑之自訂變異，其中 2 項附哨兵計數 0 次）、1 項同步懸置（`readDetectors` 迴圈條件反向）；`runCamofoxAttempt.mjs` 43/43 全殺。守門：0 次違規；瀏覽器只起 Playwright 受管之 headless shell（5 次，皆連回送位址之錯誤案）；連線只到 `127.0.0.1`／`localhost`／`::1`／`127.0.0.2`，無任何外連；既有夾具刻意起真 camofox `server.js` 而以假 server 佔同位址同埠使其 `EADDRINUSE` 退出（16 次，守門記錄、未拒絕；其內無瀏覽器 spawn，僅 yt-dlp 探測 3 次未安裝而失敗），涵蓋限制見經驗十四。外審 2 位（Go 方案 DeepSeek V4.1 Flash）共 13 條，屬實或部分屬實 11、誤報 2；其 #7（連線主機與綁定位址不一致）已修（`buildBaseUrl`）。未提交、未發布、未改 `version`／相依。
- 2026-12-09（排程第 1049 項，`opt.allowHeaded`）：全套（`mocha --parallel test/*.test.mjs`，經測試鎖）**715 passing／2 pending／0 failing**（前次 670＋新檔 45）；pending 名單與前次相同（camofox 環境相依 2 案）。新檔 `unit-allowHeaded` 45 案：修改前之 `src`（HEAD）上 19 passing／26 failing，修改後連跑 10 次皆過；`allowHeaded` 未給或 `true` 時對修改前版本之 936 次組合對拍 0 差異（工具以 5 種變異驗過）；變異檢查（64 變異體）殺 62、存活 2 為等價（`pick` 之 `redirect` 預設值、`getOptBool` 預設值，各有成對移除證據，自訂變異 6/6 殺）。瀏覽器 0 次啟動（測試皆經替身與 `noBrowser`）、不連網。經兩位外審（共 22 條，屬實 6、部分屬實 13、誤報 3）後，改動為測試案名與覆蓋、文件主句（adapter 先行之例外寫入主句）與 README 之 log 文字說明，外審後 `src` 無變動。未提交、未發布、未改 `version`。
- 2026-12-05（排程第 896 項；`wsemi` 1.9.102）：`npm test`（經測試鎖，另掛離線守門預載）**670 passing／2 pending／0 failing**；pending 同前（camofox 環境相依 2 案）。終版連跑 5 次（含 `npm pack` 解開之目錄 1 次）皆同，新增與改動之 5 個測試檔連跑 20 次皆過；守門 0 筆非本機連線。瀏覽器只起 headless shell 與測試替身。本輪未建置 `dist`（以暫存建置冒煙），未提交、未發布。
- 2026-12-04：`npm test`（不加任何預載擋法，經測試鎖）**604 passing／2 pending／0 failing**；pending 為 camofox 環境相依 2 案。瀏覽器行程只起 headless shell，安裝版 0 次，跑前跑後 Windows 錯誤密碼次數皆 0。
- 2026-11-14：`WFETCHWEB_SKIP_HEADED=1 npm test`（經測試鎖）**570 passing／11 pending／0 failing**（修前同法 524／11／0，差 46＝`unit-parseArticle` 新增案；pending 名單修前修後逐項相同）。有頭檔 `api-fetchWebByPlaywrightHeadFlow` 依規範略過，**該檔未跑**。跑前、跑後讀 Windows 錯誤密碼次數皆 0。
- 排程第 846 項之成果已提交（`c5a5bc2`）。
