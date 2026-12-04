# 狀態（現況）

本檔記**現況**：各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證之結果；只記現況，不寫過程（過程見 `sgud/exp/experience.md`，藍圖見 `sgud/rule/rulebook.md`）。
本檔自 2026-11-14 起建立，**只記已當場核實者**；未列之功能其現況以規則帳本與測試為準。

## 版本與相依

| 項目 | 現況 |
|---|---|
| `package.json` 版本 | 1.0.81（`package-lock.json` 根之 `version` 亦為 1.0.81，2026-12-05 由 `npm i` 同步） |
| `wsemi` | `^1.9.102`（2026-12-05 由 1.9.97 升級）；`dayjs` 由 wsemi 提供，本套件不宣告、`src`／`test`／`toolg` 不直接匯入 |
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
| 已知缺口（未修，待裁示） | ①使用端 adapter／判識器物件之屬性讀取拋錯、陣列疊代拋錯仍使 `fetchWeb` reject；②adapter 自報之 `message` 於結果不遮（只在印出時遮）；③百分比編碼之查詢參數名、`key=`／`sig=` 等不遮；④camofox 之當機遙測預設開啟，套件不代關（安裝方設 `CAMOFOX_CRASH_REPORT_ENABLED=false`）；⑤Linux／macOS 上 server 先行結束而遺留之子行程不在清理範圍 |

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

- 2026-12-05（排程第 896 項；`wsemi` 1.9.102）：`npm test`（經測試鎖，另掛離線守門預載）**670 passing／2 pending／0 failing**；pending 同前（camofox 環境相依 2 案）。終版連跑 5 次（含 `npm pack` 解開之目錄 1 次）皆同，新增與改動之 5 個測試檔連跑 20 次皆過；守門 0 筆非本機連線。瀏覽器只起 headless shell 與測試替身。本輪未建置 `dist`（以暫存建置冒煙），未提交、未發布。
- 2026-12-04：`npm test`（不加任何預載擋法，經測試鎖）**604 passing／2 pending／0 failing**；pending 為 camofox 環境相依 2 案。瀏覽器行程只起 headless shell，安裝版 0 次，跑前跑後 Windows 錯誤密碼次數皆 0。
- 2026-11-14：`WFETCHWEB_SKIP_HEADED=1 npm test`（經測試鎖）**570 passing／11 pending／0 failing**（修前同法 524／11／0，差 46＝`unit-parseArticle` 新增案；pending 名單修前修後逐項相同）。有頭檔 `api-fetchWebByPlaywrightHeadFlow` 依規範略過，**該檔未跑**。跑前、跑後讀 Windows 錯誤密碼次數皆 0。
- 排程第 846 項之成果已提交（`c5a5bc2`）。
