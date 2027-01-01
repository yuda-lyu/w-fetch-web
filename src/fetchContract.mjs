import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import cstr from 'wsemi/src/cstr.mjs'
import errText from './errText.mjs'


//抓取端之契約：本模組為其唯一事實來源
//
//對稱性補完：本套件原有兩個使用端擴充點各自有完整的檢核與錯誤邊界——
//adapter之parse由adapterContract把關、判識器由detectorContract把關——
//**抓取這一端卻沒有**。四個內建抓取器不拋錯故不出事，但：
//  一、opt._fetchers是文件化的測試接縫，接的就是呼叫端寫的函數
//  二、adapter之fetch掛點接上後，抓取器就是呼叫端程式碼
//
//實測三條路徑（改動前）：
//  抓取器拋錯      → fetchWeb **reject**，違反其JSDoc明載之「本函數不會reject」
//  抓取器reject    → 同上
//  回傳非物件      → status:'error' reason:'unknown'，歸因不實（它不是「無上游歸因」，是壞掉）
//
//依全域§8第四類契約缺陷（有A→B無B→A：兩個擴充點有邊界，第三個沒有），不需已被觀察即應修
//
//── 抓取器之輸出契約 ──
//  status    'success'或'error'; adapter之fetch另可為'skip'。其餘值不合契約
//  成功時 html 須為非空字串（否則後續判識與解析拿到的不是HTML）
//  失敗時 reason/message 保留其自述值
//  其餘欄位（method、snapshot、contentKind）由既有之adapt投影，本模組不重複處置
//
//── 錯誤邊界 ──
//  拋錯、reject、回傳非物件、status不在值域、成功卻無html → 一律轉為結構化失敗結果，絕不外洩為reject
//
//── 讀取契約：回傳值之欄位於本模組讀一次成一般物件，下游只讀該物件 ──
//原本: 回傳物件原樣交給下游，adapt、runPlan各處各讀一次其欄位(status、html、method、reason、message、httpCode…)，
//      欄位為取值器(拋錯、或兩次讀取得不同值)時使fetchWeb reject；失敗之message為Symbol或無原型物件時，
//      於字串串接處拋TypeError而使fetchWeb reject
//為何不足: 與adapterContract同型——檢查之值不等於使用之值，且每個使用處都得自帶錯誤邊界
//現在: 於錯誤邊界內把回傳值讀成一般物件(依status只讀該分支用得到之欄位：成功讀html、method、snapshot、
//      contentKind、finalUrl、httpCode；skip只讀status；其餘讀reason、method、message、finalUrl、launchCode)，再交checkFetched檢核；
//      讀取拋錯回報為失敗(message為固定詞彙，不附取值器之錯誤文字)；失敗之message非字串且非undefined、null者，
//      數字與Symbol轉為字串，其餘改為固定詞彙，故下游一律拿到字串或undefined
//安裝方須配合: 以非字串message傳資料者改用reason；回傳值之欄位須能安全讀取


/**
 * 檢核抓取器之回傳值是否符合輸出契約
 *
 * 不合契約者轉為結構化失敗結果而非拋錯，使fetchWeb之「不會reject」契約於任何抓取器實作下皆成立
 *
 * @param {*} r 輸入抓取器之回傳值
 * @param {String} reason 輸入不合契約時採用之失敗歸因字串
 * @param {String} pre 輸入錯誤訊息前綴字串
 * @returns {Object|null} 合契約時回傳null，不合時回傳{status:'error',reason,message}
 * @example
 *
 * import { checkFetched } from './src/fetchContract.mjs'
 *
 * console.log(checkFetched({ status: 'success', html: '<p>a</p>' }, 'fetcher-error', 'curl '))
 * // => null
 *
 * console.log(checkFetched('oops', 'fetcher-error', 'curl '))
 * // => { status: 'error', reason: 'fetcher-error', message: 'curl returned invalid result' }
 *
 */
function checkFetched(r, reason, pre) {

    if (!isobj(r)) {
        return { status: 'error', reason, message: pre + 'returned invalid result' }
    }

    //自稱失敗或不適用者, 其形狀由既有之summarizeFail處置
    if (r.status === 'error' || r.status === 'skip') {
        return null
    }

    //原本: status非'success'者一律當成自稱失敗
    //為何不足: 缺漏或拼錯之status與「正常之失敗」無從區分, adapter之fetch寫錯時靜默改用爬蟲
    //現在: 值域外之status為不合契約(adapter者回adapter-fetch-error而停止)
    //安裝方須配合: adapter之fetch回傳之status須恰為'success'、'error'或'skip'
    if (r.status !== 'success') {
        return { status: 'error', reason, message: pre + 'returned invalid status' }
    }

    if (!isestr(r.html)) {
        return { status: 'error', reason, message: pre + 'returned success without html string' }
    }

    return null
}


//把抓取器之回傳值讀成一般物件, 依status只讀該分支用得到之欄位(各欄只讀一次)
//成功: html、method、snapshot、contentKind、finalUrl、httpCode(httpCode供parse掛點之meta使用)
//skip: 只有status(adapter之fetch回'skip'者, 由runPlan改寫為固定結果)
//其餘: reason、method、message、finalUrl(因走到內網而擋下者)、launchCode(瀏覽器或server於本機起不來者)
function _readFetched(r) {
    let status = r.status
    if (status === 'success') {
        return {
            status,
            html: r.html,
            method: r.method,
            snapshot: r.snapshot,
            contentKind: r.contentKind,
            finalUrl: r.finalUrl,
            httpCode: r.httpCode,
        }
    }
    if (status === 'skip') {
        return { status }
    }
    return { status, reason: r.reason, method: r.method, message: r.message, finalUrl: r.finalUrl, launchCode: r.launchCode }
}


/**
 * 以錯誤邊界執行抓取函數，確保其拋錯或reject不外洩
 *
 * @param {Function} fn 輸入抓取async函數
 * @param {String} url 輸入待抓取網址字串
 * @param {Object} opt 輸入轉傳給抓取函數之設定物件
 * @param {String} reason 輸入失敗時採用之歸因字串
 * @param {String} pre 輸入錯誤訊息前綴字串
 * @returns {Promise} 回傳Promise，resolve回傳抓取器之結果物件或結構化失敗結果，本函數不會reject
 */
async function runFetchSafely(fn, url, opt, reason, pre) {

    let r
    try {
        r = await fn(url, opt)
    }
    catch (err) {

        //await同時涵蓋同步拋錯與async reject
        return { status: 'error', reason, message: pre + 'error: ' + errText(err, url) }
    }

    //回傳值之欄位只在此讀一次(讀取契約); 非物件者留給checkFetched判為無效
    let snap = r
    if (isobj(r)) {
        try {
            snap = _readFetched(r)
        }
        catch {
            return { status: 'error', reason, message: pre + 'returned unreadable result' }
        }
    }

    let bad = checkFetched(snap, reason, pre)
    if (bad) {
        return bad
    }

    //失敗結果之message於下游供字串串接與遮罩, 須為字串或未給
    if (snap.status !== 'success' && snap.status !== 'skip') {
        let m = snap.message
        if (m !== undefined && m !== null && !isstr(m)) {
            snap.message = cstr(m) || pre + 'returned non-string message'
        }
    }

    return snap
}


export {
    checkFetched,
    runFetchSafely
}
