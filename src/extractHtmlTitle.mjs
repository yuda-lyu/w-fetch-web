import getHtmlTitleText from './getHtmlTitleText.mjs'


/**
 * 由網頁HTML取出標題，並剝除尾端之站名
 *
 * 兩側有空白之連字號（「標題 - 站名」）取最後一個之前段；沒有此形式時，只在結尾為「-站名」（連字號後可有空白）且站名列於siteNames者才剝除。
 *
 * 原本: 自最後一個連字號起一律剝除
 * 為何不足: 標題本身含連字號者（COVID-19、US-China）被截斷，且無從分辨
 * 安裝方須配合: 以本套件所得標題比對者，含連字號之標題現為完整標題
 *
 * @param {String} html 輸入網頁HTML字串
 * @param {Array} [siteNames=[]] 輸入該站台之站名字串陣列，不分大小寫，由各站台解析器自帶，預設[]
 * @returns {String} 回傳標題字串，取不到時回傳空字串
 * @example
 *
 * import extractHtmlTitle from './src/extractHtmlTitle.mjs'
 *
 * console.log(extractHtmlTitle('<html><head><title>流動性溢價的真相 - 格隆匯</title></head></html>'))
 * // => '流動性溢價的真相'
 *
 * console.log(extractHtmlTitle('<title>US-China Talks-Bloomberg</title>', ['Bloomberg']))
 * // => 'US-China Talks'
 *
 */
function extractHtmlTitle(html, siteNames = []) {

    let title = getHtmlTitleText(html)

    //標題已去頭尾空白, 前後各補一格, 使連字號位於首尾者亦視為兩側有空白
    let i = (' ' + title + ' ').lastIndexOf(' - ')
    if (i >= 0) {
        return title.slice(0, i).trim()
    }

    let head = siteNames
        .filter((v) => title.slice(-v.length).toLowerCase() === v.toLowerCase())
        .map((v) => title.slice(0, -v.length).trim())
        .find((v) => v.endsWith('-'))
    return head ? head.slice(0, -1).trim() : title
}


export default extractHtmlTitle
