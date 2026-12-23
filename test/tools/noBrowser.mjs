//匯入即安裝斷網守門(DNS、curl、本行程之連線), 見test/tools/noDns.mjs; 須先於產品模組載入
import './noDns.mjs'
import wpw from 'w-playwright'
//匯入即安裝行程層守門(child_process), 見test/tools/browserGuard.mjs
import { isShellLaunch, reportInstalledLaunch } from './browserGuard.mjs'


//測試行程之基底替身: 拒絕一切未經test/tools/sharedChrome.mjs之真瀏覽器啟動
/*
 * 本模組於載入時即以w-playwright之setBrowserTypeForTest安裝一個「一律拒絕」之替身, 且永不還原。
 * w-playwright之替身為堆疊(最後設定且未還原者生效): sharedChrome與接線測試之替身疊在其上,
 * 它們還原後即回到本基底, 故下列情形皆被拒而不會真啟動:
 * ① 不該啟動瀏覽器之測試檔, 因curl等前階意外失敗而升級至瀏覽器階(auto模式);
 * ② 案例逾時後, mocha已執行after還原替身, 但尚未結束之抓取或其重試才呼叫啟動。
 * 拒絕即拋錯(經w-playwright轉為E_LAUNCH, 抓取函數回playwright-error), 並於stderr留一行以便查明。
 * 被拒者若要求的不是headless shell(產品一律指定channel='chrome'), 另使目前之案例失敗(reportInstalledLaunch):
 * 抓取函數會吞掉拒絕, 只靠拒絕時試圖啟動安裝版之案例可以照樣全綠。
 *
 * 凡匯入可達src/runPlaywright.mjs之模組(runPlaywright、fetchWebByPlaywrightHeadless、fetchWebByPlaywrightHead、
 * runPlan、fetchWeb、WFetchWeb)之測試檔, 皆須匯入本模組(盤點由test/unit-browserGuard.test.mjs)
 */
let nRefused = 0

let refuse = (kind, opt) => {
    nRefused += 1
    process.stderr.write(`[test/tools/noBrowser] refused real browser ${kind} (not via sharedChrome)\n`)
    if (!isShellLaunch(opt)) {
        reportInstalledLaunch(`${kind} channel=${opt?.channel} headless=${opt?.headless}`)
    }
    throw new Error('real browser launch refused in tests: use test/tools/sharedChrome.mjs')
}

wpw.setBrowserTypeForTest({
    launch: async (merged) => refuse('launch', merged),
    launchPersistentContext: async (userDataDir, merged) => refuse('launchPersistentContext', merged),
})


/**
 * 取得本行程被基底替身拒絕之啟動次數
 *
 * @returns {Integer} 回傳被拒次數整數
 */
function getRefusedCount() {
    return nRefused
}


export default getRefusedCount
