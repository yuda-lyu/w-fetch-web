//測試檔之相對匯入封閉集(供test/unit-browserGuard.test.mjs盤點守門之接線)
//
//以文字擷取匯入路徑, 非語法解析(本套件無直接相依之JS解析器): 先去除區塊註解與整行註解, 再取
//行首之import／export…from(含跨行之具名清單)與任意位置之import('…')。只展開相對路徑, bare匯入記名不展開。
//盲點: 以字串拼接組出之動態匯入路徑看不到; 字串內之import('…')字樣會被計入(偏向多算)
import fs from 'fs'
import path from 'path'


let reStatic = /^[ \t]*(?:import|export)\s+(?:[\w*\s{},$]*?\sfrom\s*)?['"]([^'"\n]+)['"]/gm
let reDynamic = /\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g


let stripComments = (t) => t
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')


/**
 * 取出原始碼字串中之匯入路徑
 *
 * @param {String} text 輸入原始碼字串
 * @returns {Array} 回傳匯入路徑字串陣列
 */
function importsOf(text) {
    let t = stripComments(text)
    return [...t.matchAll(reStatic), ...t.matchAll(reDynamic)].map((m) => m[1])
}


/**
 * 由一檔展開其相對匯入之封閉集
 *
 * @param {String} file 輸入起點檔路徑(相對目前工作目錄)
 * @returns {Array} 回傳封閉集內各檔之相對路徑(以/分隔), 含起點
 */
function closureOf(file) {
    let seen = new Set()
    let queue = [path.resolve(file)]
    while (queue.length > 0) {
        let p = queue.pop()
        if (seen.has(p) || !fs.existsSync(p)) {
            continue
        }
        seen.add(p)
        for (let s of importsOf(fs.readFileSync(p, 'utf8'))) {
            if (s.startsWith('.')) {
                queue.push(path.resolve(path.dirname(p), s))
            }
        }
    }
    return [...seen].map((v) => path.relative('.', v).replaceAll('\\', '/'))
}


export { importsOf, closureOf }
