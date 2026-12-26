//終止camofox server之行程樹後, 遺留之瀏覽器行程之認定
//
//緣由: 關閉分頁後Firefox才新開之內容行程, 可能晚於taskkill列舉行程樹之時點, 主行程結束後它不會自行結束。
//本機可能另有他人之同名行程, 故一律由「本次server之瀏覽器行程」認定, 不以映像名認定。
//兩函數之rows皆為wsemi之execProcessList之結果


//瀏覽器行程之映像名
let BROWSER_NAME = 'camoufox.exe'


let _isBrowser = (p) => p.name.toLowerCase() === BROWSER_NAME


//p是否為parent之子行程; Windows於父行程結束後仍保留其識別碼, 而識別碼會重用, 故另以起始時刻確認子不早於父,
//任一方之起始時刻不明(null)者不算
let _isChildOf = (p, parent) => p.ppid === parent.pid && p.startMs !== null && parent.startMs !== null && p.startMs >= parent.startMs


/**
 * 由server行程往下找出其瀏覽器行程，即其子孫中映像名為camoufox者
 *
 * Windows上實際為三層：server起一個啟動行程，它再起主行程，內容行程皆為主行程之子行程(實測)。
 * 行程清單分不出何者為主行程，故三層皆列；會再起camoufox者只有前兩層，列入內容行程不影響findOrphans之結果
 *
 * @param {Array} rows 輸入行程清單陣列，每項含pid、ppid、name、startMs
 * @param {Integer} serverPid 輸入server之行程識別碼整數
 * @returns {Array} 回傳瀏覽器行程陣列，每項為rows之元素，由上層至下層排列，找不到者為空陣列
 * @example
 *
 * import { findBrowsers } from './src/camofoxOrphans.mjs'
 *
 * console.log(findBrowsers([
 *     { pid: 10, ppid: 1, name: 'node.exe', startMs: 100 },
 *     { pid: 20, ppid: 10, name: 'camoufox.exe', startMs: 200 },
 *     { pid: 30, ppid: 20, name: 'camoufox.exe', startMs: 300 },
 *     { pid: 40, ppid: 99, name: 'camoufox.exe', startMs: 300 },
 * ], 10).map((v) => v.pid))
 * // => [ 20, 30 ]
 *
 */
function findBrowsers(rows, serverPid) {
    let found = []
    let queue = rows.filter((p) => p.pid === serverPid)
    let rest = rows.filter((p) => p.pid !== serverPid)

    //已走訪者自rest移除, 每個行程至多走訪一次, 故不論清單內容為何皆會結束
    while (queue.length > 0) {
        let parent = queue.shift()
        let children = rest.filter((p) => _isChildOf(p, parent))
        rest = rest.filter((p) => !children.includes(p))
        found.push(...children)
        queue.push(...children)
    }

    return found.filter(_isBrowser)
}


/**
 * 找出瀏覽器行程終止後遺留者：映像名為camoufox、父行程識別碼為原瀏覽器行程之一、起始時刻不早於該父行程，亦不晚於終止之完成
 *
 * 父行程之識別碼已由他行程重用者，分不出子行程屬於何者，一律不列。重用者又已結束而不在清單內時看不出重用，
 * 故另以終止完成之時刻為限：其後才起始者不列(原瀏覽器行程至此應皆已結束，不會再開新行程)
 *
 * @param {Array} rows 輸入終止之後之行程清單陣列，每項含pid、ppid、name、startMs
 * @param {Array} browsers 輸入終止之前由findBrowsers取得之瀏覽器行程陣列
 * @param {Number} killedMs 輸入終止行程樹返回之時刻毫秒時間戳
 * @returns {Array} 回傳遺留行程陣列，每項為rows之元素，沒有者為空陣列
 * @example
 *
 * import { findOrphans } from './src/camofoxOrphans.mjs'
 *
 * console.log(findOrphans([
 *     { pid: 30, ppid: 20, name: 'camoufox.exe', startMs: 300 },
 *     { pid: 40, ppid: 99, name: 'camoufox.exe', startMs: 300 },
 *     { pid: 50, ppid: 20, name: 'camoufox.exe', startMs: 500 },
 * ], [
 *     { pid: 20, ppid: 10, name: 'camoufox.exe', startMs: 200 },
 * ], 400).map((v) => v.pid))
 * // => [ 30 ]
 *
 */
function findOrphans(rows, browsers, killedMs) {
    let isReused = (b) => rows.some((p) => p.pid === b.pid && p.startMs !== b.startMs)
    let parents = browsers.filter((b) => !isReused(b))
    return rows.filter((p) => _isBrowser(p) && p.startMs <= killedMs && parents.some((b) => _isChildOf(p, b)))
}


export { findBrowsers, findOrphans }
