# 規則帳本

本檔為特有之規則帳本,為要求程式碼須長成什麼樣,包含軸、單一擁有者、已知限制、破壞性變更紀錄,由agent自行編列、擴充與維護.

2026-12-24 起依類型分檔，本檔只留索引；節號（〇～五）與條號（R-*）不變，他處所引之「帳本第 N 節」「帳本 R-某條」依下表找檔。

| 檔 | 內容 | 節或條號 |
|---|---|---|
| `rulebook_inventory.md` | 盤點指令與現值；改動涉及某條規則時，動工前後各跑一次 | 盤點指令表 |
| `rulebook_rules.md` | 編號規則 | R-OPT-READ、R-DIAG-MASK、R-DATE-WSEMI、R-TEST-BROWSER、R-ALLOW-HEADED、R-HOOK-READ、R-CAMOFOX-ENV、R-CAMOFOX-DRIVER（Camofox 階之專用驅動）、R-CAMOFOX-WHOLE（Camofox 階之分段取完、時限與遺留行程）、R-ADDR-GUARD（位址檢查）、R-TITLE-TEXT（標題文字）、R-LINEAR-SCAN（線性掃描） |
| `rulebook_axes.md` | 輸入空間之軸、新增擴充點時必問之閘門清單、軸間耦合 | 〇 |
| `rulebook_owners.md` | 單一擁有者、跨模組耦合、曾分裂之紀錄與 C1 之裁決 | 一、二 |
| `rulebook_limits.md` | 已知限制與刻意不修 | 三 |
| `rulebook_breaking.md` | 破壞性變更紀錄 | 四 |
| `rulebook_testing.md` | 驗證慣例、改動範圍 → 測試檔 | 五 |
