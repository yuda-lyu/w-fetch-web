//瀏覽器啟動失敗之代碼(w-playwright之err.code)是否為確定性拒絕：本清單為其唯一擁有者，不對外匯出
//
//原本: 一律重試至多6次。為何不足: 環境變數、版本、參數等問題再試一次結果相同，只是讓呼叫端多等
//現在: 列於此者不重試；E_LAUNCH、E_LAUNCH_TIMEOUT、E_LAUNCH_HOOK可能是一時之狀況，照舊重試
//安裝方須配合: 無；失敗結果之launchCode即為該代碼
//
//E_BROWSER_MISSING為預先涵蓋，現行無從觸發：本套件固定channel:'chrome'，而w-playwright只對受管瀏覽器缺檔
//回此代碼，未安裝Google Chrome者得E_LAUNCH而仍會重試
let FATAL_CODES = Object.freeze(['E_ENV', 'E_PW_VERSION', 'E_LOGON_GUARD', 'E_BROWSER_MISSING', 'E_ARG'])


/**
 * 判斷瀏覽器啟動失敗之代碼是否為再試結果相同之確定性拒絕
 *
 * @param {*} code 輸入代碼，非字串者回傳false
 * @returns {Boolean} 回傳判斷布林值
 * @example
 *
 * import isFatalLaunchCode from './src/isFatalLaunchCode.mjs'
 *
 * console.log(isFatalLaunchCode('E_ENV'), isFatalLaunchCode('E_LAUNCH'))
 * // => true false
 *
 */
function isFatalLaunchCode(code) {
    return FATAL_CODES.includes(code)
}


export default isFatalLaunchCode
