# 規則帳本：輸入空間之軸

索引見`rulebook.md`.

## 〇、輸入空間之軸（建表與審查的起點）

凡要對本套件建笛卡兒表（全域 §2.1 第 3 條），軸取自下表；**成員數以 grep 自碼取得，不憑記憶**。

| 軸 | 成員 | 取得方式 |
|---|---|---|
| 抓取方法 | 5：curl／playwright-headless／playwright-headed／camofox／adapter | `constants.mjs` 之 `METHOD_*`（`adapter` 為使用端 fetch 掛點所取得，不對應任何內建抓取器） |
| adapter 掛點 | 3：fetch／inspect／parse | `adapterContract.mjs` 之輸入契約；三者各自獨立可只註冊其一 |
| 內容形態 | 2：`raw`／`synthesized` | `extractPageContent` 三出口、`snapshotToHtml` 恆為合成 |
| 判識器 | 19 | `inspectHtml.mjs` 之 `DETECTORS`（grep `type: DETECT` 得 21，扣除非成員 2 處） |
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
| 瀏覽器啟動之拒絕（經 w-playwright） | 5：正常／`PWDEBUG` 為 inspector 值（E_ENV）／`SELENIUM_REMOTE_URL` 有值（E_ENV）／`playwright-core` 版本≠內附表（E_PW_VERSION）／`W_PLAYWRIGHT_LOGON_GUARD` 開且錯誤密碼次數≥1（E_LOGON_GUARD） | w-playwright README〈API〉之 code 表；本套件一律經 `_runOnce` 之 catch 轉為 `playwright-error` 並帶 `launchCode`；確定性之拒絕（`isFatalLaunchCode`）只嘗試 1 次，其餘依 `maxRetries` 重試 |
| 網址來源 | 2：呼叫端給定／套件推導（`opt._depth` 大於 0） | `addressGuard.isDerivedFetch`；決定位址檢查之寬嚴與自訂標頭是否送出 |
| 主機名之解析結果 | 7：字面內網／字面公開／DNS 全為內網／DNS 混合／DNS 全為公開／查不到／查詢逾時（與查不到之差別只及於 curl 階呼叫端給定之起點）；另 `198.18.0.0/15` 依來自字面或 DNS 而異 | `addressGuard` 之規則表；與網址來源、步驟（起點、其後）、抓取器、代理四軸交叉，見 `unit-addressGuard` 之 240＋480 格（前六種）；查詢逾時與 `198.18.0.0/15` 另立案 |
| 代理（只及於 curl 階之續行與釘住） | 2：對該跳適用／不適用（依協定與 `no_proxy`） | `fetchWebByCurl`；瀏覽器各階不因此軸而異 |
| meta refresh | 位置 4（一般／`<noscript>` 內／`<script>` 字串內／註解內）× 延遲（不超過、超過 `REDIRECT_WAIT_MS`、解不出）× 正文（有／幾乎無）× 屬性順序 2 | `inspectHtml` 之 `_judgeRefresh`；見 `unit-inspectHtml` |
| 轉址回應之內容 | 正常／長度不符／無長度不關連線／壞壓縮／壞 chunked／過大／連線重置 | 收到轉址即結束，不讀內容；見 `api-curlRedirect` |
| 轉址之去向 | 5：同來源／跨來源公開／內網／非 http、https／解不出網址；另有次數上限 | `fetchWebByCurl` 之逐跳迴圈 |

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
