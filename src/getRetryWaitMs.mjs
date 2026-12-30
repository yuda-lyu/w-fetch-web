import ispint from 'wsemi/src/ispint.mjs'
import { getOptPInt } from './getOpt.mjs'


//重試政策: 本模組為其單一擁有者
//預設重試次數(含初始共執行DEFAULT_MAX_RETRIES+1次)
let DEFAULT_MAX_RETRIES = 5

//線性退避之初始與上限毫秒之預設值
let INITIAL_WAIT_MS = 3000
let MAX_WAIT_MS = 15000


/**
 * 由設定物件讀取退避之基數與上限毫秒，供四個抓取器共用
 *
 * @param {Object} opt 輸入設定物件
 * @param {Integer} [opt.baseDelayMs=3000] 輸入退避之基數毫秒正整數，預設3000
 * @param {Integer} [opt.maxDelayMs=15000] 輸入退避之上限毫秒正整數，預設15000
 * @returns {Object} 回傳{baseDelayMs,maxDelayMs}
 * @example
 *
 * import { readRetryDelays } from './src/getRetryWaitMs.mjs'
 *
 * console.log(readRetryDelays({ baseDelayMs: 200 }))
 * // => { baseDelayMs: 200, maxDelayMs: 15000 }
 *
 */
function readRetryDelays(opt) {
    return {
        baseDelayMs: getOptPInt(opt, 'baseDelayMs', INITIAL_WAIT_MS),
        maxDelayMs: getOptPInt(opt, 'maxDelayMs', MAX_WAIT_MS),
    }
}


/**
 * 取得重試前之線性退避等待毫秒
 *
 * 第n次失敗後等待n倍之基數，不超過上限；預設為3000、6000、9000、12000、15000、15000...
 *
 * @param {Integer} attempt 輸入第幾次嘗試之正整數，由1起算
 * @param {Object} [delays={}] 輸入readRetryDelays之回傳物件，預設{}
 * @param {Integer} [delays.baseDelayMs=3000] 輸入基數毫秒正整數，預設3000
 * @param {Integer} [delays.maxDelayMs=15000] 輸入上限毫秒正整數，預設15000
 * @returns {Integer} 回傳等待毫秒整數
 * @example
 *
 * import getRetryWaitMs from './src/getRetryWaitMs.mjs'
 *
 * console.log(getRetryWaitMs(1), getRetryWaitMs(2), getRetryWaitMs(5), getRetryWaitMs(99))
 * // => 3000 6000 15000 15000
 *
 * console.log(getRetryWaitMs(1, { baseDelayMs: 200, maxDelayMs: 500 }), getRetryWaitMs(3, { baseDelayMs: 200, maxDelayMs: 500 }))
 * // => 200 500
 *
 */
function getRetryWaitMs(attempt, { baseDelayMs = INITIAL_WAIT_MS, maxDelayMs = MAX_WAIT_MS } = {}) {

    //attempt由1起算, 0不在契約內。此處須用ispint而非isp0int——
    //isp0int允許0會使getRetryWaitMs(0)回0, 若日後共用retry runner採零起算即成熱迴圈
    let n = ispint(attempt) ? attempt : 1

    return Math.min(baseDelayMs * n, maxDelayMs)
}


export { DEFAULT_MAX_RETRIES, readRetryDelays }
export default getRetryWaitMs
