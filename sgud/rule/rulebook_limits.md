# 規則帳本：已知限制與刻意不修

索引見`rulebook.md`.

## 三、已知限制與刻意不修

| 項目 | 狀態 |
|---|---|
| **camofox 不可並發** | 固定埠 19377，就緒探測不驗證 server 身分。已文件化於 `fetchWebByCamofox`／`fetchWeb` JSDoc 與 README；需並行時須給不同 `port` |
| 4 個 pending 測試 | camofox 未安裝分支（已安裝機器不適用）、實際啟動 Camoufox 者 3 案（需 `WFETCHWEB_TEST_CAMOFOX=1`：`unit-fetchWebByCamofox` 抓外部頁面 1 案、`api-camofoxDriver` 抓本機頁面 2 案），皆為環境相依 |
| `postNavigationWaitMs` 兩階不同值 | headless 3000／headed 5000，差異自初版即存在且未見記錄，兩數字未經量測；已於註解標明而非編造理由 |
| Linux `killProcessTree` | 經 `execProcessKillPid`（ps 之 ppid 樹、SIGKILL），本套件未在真 Linux 主機執行過；server 先行結束而子孫已改掛他行程者不在樹內 |
| 遮罩之涵蓋 | R-DIAG-MASK 之外之查詢參數名（`key`、`sig` 等）、百分比編碼之巢狀網址（`url=https%3A%2F%2Fu%3Apw%40…`）不遮；wsemi 無 opt 增鍵名之外之簡便宣告法，需要時以 `opt.patterns` 另議 |
| **camofox 階取不到 HTTP 狀態** | 其 snapshot 回應無目標頁之狀態碼（但**有** `url`，故 `finalUrl` 四階皆可填）。故四階中僅此階無 HTTP 狀態檢核——限制來自上游 API 而非本套件疏漏 |
| playwright 之狀態檢核只看首次導航 | 頁面內 JS 轉址後之最終頁狀態不在該 Response 內。要涵蓋須掛 `page.on('response')` 逐一比對，成本與收益不成比例，暫不做 |
| 位址檢查於瀏覽器各階之涵蓋 | curl 階已逐跳查 DNS 並釘住（R-ADDR-GUARD；原載「擋不住 DNS rebinding」於 curl 階已不成立）。Playwright、Camofox 之連線由瀏覽器執行，無法釘住，只於導航前查起點、導航後查最終網址：途中經過之轉址、頁面內之子資源請求、兩次解析結果不同者不在涵蓋內 |
| 位址檢查與代理 | 名稱於本機查不到而交由代理解析時，或起點之查詢逾時而由 curl 自行查詢時，只能判字面；以 `.curlrc` 設定之代理本套件無從得知，視為無代理 |
| DNS 混有內網與公開位址之主機 | 由呼叫端給定時視為公開起點：curl 階照常抓取；其後有轉址（含轉到同一主機）者，於 curl 階亦擋下，因每跳各自重查而不沿用已釘住之位址（沿用即放寬防護）。瀏覽器各階於導航後之檢查會擋下，不論有無轉址（無從得知實際連往何者） |
| `198.18.0.0/15` 由 DNS 查得者不擋 | 透明代理之 fake-ip 模式以該網段回答所有主機名，擋下即使該環境之轉址全數失敗；代價是主機名確實指向該測試網段者亦通過。網址直接寫該網段者仍擋 |
| 大量並行抓取時之名稱查詢 | `dns.lookup` 共用 Node 之執行緒池，名額占滿即排隊而逾時。給定之起點逾時者由 curl 自行查詢，其餘仍失敗；調高名額須由使用端於啟動行程前設 `UV_THREADPOOL_SIZE`，本套件不代設 |
| 巢狀之估算與實際層數不盡相同 | `estimateNesting` 不完整重現 HTML 之斷詞與樹建構規則，取捨偏向低估，但不保證不高估：省略結束標籤之常見寫法（表格之格與列、清單項、其內未關閉之區塊、未關閉之 `svg`；不在表格內之格與列整個略過）已依剖析規則處理，未涵蓋之省略寫法累積逾上限者仍可能誤擋。低估而漏過者由建 DOM 後之量測擋下，結果同為 `parse-error`；但建 DOM 本身之耗時不受估算上限約束，仍隨實際層數增加。要完全約束須由 HTML 剖析器計層，另案待決 |
| 屬性值內之 `<!--` 被當成註解起首 | `dropNonText` 不解析屬性：`<input value="<!--">` 之後至下一個 `-->`（沒有則至結尾）之正文不計，可能判為 `empty`。要分辨須逐一解析標籤之屬性，比對式未成對之引號會使耗時超線性；實際頁面少見，不處理 |
| 轉址目標過長者 curl 階失敗 | 網址以命令列引數傳遞，Windows 約逾 3.2 萬字元即起不了 curl；視為確定性失敗而不重試。改由標準輸入傳遞須與自訂標頭共用同一輸入，未有需求前不做（README〈已知限制〉） |
| 大量未關閉之行內標籤層層相套者 | 剖析後即為深層巢狀，回 `parse-error`、`page nesting too deep`，即使版面並不複雜；256 層之上限不因此放寬。須取得者以 `parse:false` 取原始 HTML 或註冊 adapter 之 `parse`（README〈已知限制〉） |
| Camofox 階所用之驅動不收之功能 | 固定之 1.63.0 有 6 項欄位 Camoufox 135.0.1 不收（清單與各自何時送出見 `unit-camofoxDriverProtocol` 之 `KNOWN`），server 抓取一頁時不經過。**不用 1.64.0**：它於攔截請求時多送 1 項不收之欄位，而 server 還原 profile 內含 localStorage 之狀態（`origins` 非空）須攔截請求，開分頁即失敗；1.63.0 可還原（皆為實測）。本套件取完即強制結束 server，不觸發其存檔；server 收到中斷訊號自行收尾時會存檔，故 profile 內可能留有此種狀態 |
| 遺留瀏覽器行程之清理只在 Windows | Linux、macOS 於父行程結束後把子行程改掛他行程，無法以父行程認定；該處沿用終止前列舉子孫之作法 |
| server 於終止之前已自行結束者，其遺留之瀏覽器行程不清理 | 其識別碼可能已由他行程重用，往下找到者不能認定為本次 server 所有（R-CAMOFOX-WHOLE 之 5）；各平台皆然 |
| 終止行程樹期間，瀏覽器行程之識別碼已由他行程重用、該行程又開出他人之 camoufox 並結束者，仍會誤認 | 須全部發生於終止返回之前且兩次清單皆看不到重用者；行程清單無更多可資辨別之欄位。返回之後才發生者已排除 |
| Camofox 階之後續段取自另一次擷取，而網址、總字數、末尾 5,000 字皆與第一段相同、只有中段不同者，看不出 | 回應沒有擷取之識別碼可核對。只在本次先前逾時之擷取於兩段之間才完成而換掉 server 之快照時發生（server 之擷取不排隊）；快照失效而由 server 重新擷取者回第一段，已由 `nextOffset` 與提示列擋下（R-CAMOFOX-WHOLE 之 2） |
| `parse-error` 混用「parse 拋錯」與「回傳形狀錯誤」 | 後者（非物件、`success` 非布林）多為確定性程式錯，對任何 html 都一樣錯，卻與拋錯同樣續走階梯（`fallback` 預設下至多白走三次瀏覽器）。要區分須新增 reason 值（值域變更），複審 A 提出，**另案待決** |
| `isValidAdapter` 接受 `{fetch: fn, parse: 'oops'}` | 只要求 fetch 與 parse 至少一個是函數；型別錯的另一個被靜默忽略（parseArticle 走 Readability、fetchWeb 不插 adapter 階）。屬「有 prop 卻無效」，複審 A 提出，**另案待決** |
| `fallback` 對只有 parse 掛點之 adapter 無作用 | 沒有 fetch 掛點就沒有 adapter 階；其 parse 失敗恆續走（換抓取器可能得到不同 html）。已於 adapterContract／README 文件化並有測試釘住；要讓它生效屬新語意（「我的 parse 失敗時別再換爬法」），未有需求前不做 |
| 未執行的 43 行 | 20 行瀏覽器內 callback（結構性不可測）、16 行環境相依、其餘為錯誤邊界 |
