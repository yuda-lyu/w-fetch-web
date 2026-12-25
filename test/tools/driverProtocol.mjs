import fs from 'fs'
import path from 'path'
import { parse } from 'acorn'


//比對一版playwright-core對Firefox所送之協定請求是否為Camoufox所收(靜態, 不起瀏覽器)
//
//playwright-core於lib/coreBundle.js內以`<session>.send('方法', {欄位…})`送出請求; 本檔以語法樹取出每個請求之欄位名,
//逐一對照Camoufox之參數表(test/tools/camoufoxProtocol.mjs)。瀏覽器端對多出之欄位、不認得之方法、缺少之必要欄位一律拒收。
//
//推得到之寫法: 物件與陣列字面值、展開、三元與邏輯運算、同段內之變數與函數(取其回傳)、.map(箭頭函數直接回傳物件);
//值為undefined者不計(序列化後不存在)。推不出者(函數參數、屬性存取、直接賦值所得)列入opaque, 不當成通過;
//以變數為方法名之呼叫計入dynamic。解析器為acorn(由自有套件w-package-tools帶入)


let FD_FIREFOX = 'packages/playwright-core/src/server/firefox/'
let SENDERS = ['send', 'sendMayFail', 'sendEvenAfterCrash']


/**
 * 取出playwright-core驅動Firefox之程式碼
 *
 * @param {String} fdPkg 輸入playwright-core之套件資料夾字串
 * @returns {String} 回傳程式碼字串, 版面改變而找不到者為空字串
 */
function readFirefoxCode(fdPkg) {
    let text = fs.readFileSync(path.join(fdPkg, 'lib/coreBundle.js'), 'utf8')
    return text.split(/\n(?=\/\/ packages\/)/).filter((s) => s.startsWith('// ' + FD_FIREFOX)).join('\n')
}


//走訪語法樹, scopes為由外至內之各層作用域(名稱→宣告之值)
function walk(node, scopes, visit) {
    if (!node || typeof node.type !== 'string') {
        return
    }
    let own = scopes
    if (['Program', 'BlockStatement'].includes(node.type)) {
        let names = new Map()
        for (let s of node.body) {
            if (s.type === 'FunctionDeclaration') {
                names.set(s.id.name, s)
            }
            if (s.type === 'VariableDeclaration') {
                for (let d of s.declarations) {
                    if (d.id.type === 'Identifier' && d.init) {
                        names.set(d.id.name, d.init)
                    }
                }
            }
        }
        own = [...scopes, names]
    }
    visit(node, own)
    for (let k of Object.keys(node)) {
        for (let c of [node[k]].flat()) {
            walk(c, own, visit)
        }
    }
}


let isUndef = (n) => (n.type === 'UnaryExpression' && n.operator === 'void') || (n.type === 'Identifier' && n.name === 'undefined')
let isNull = (n) => n.type === 'Literal' && n.value === null


//由運算式推得可能之物件或陣列字面值; 推不出者回null
function shapesOf(node, scopes, depth = 0) {
    if (depth > 8) {
        return null
    }
    let next = (n, s = scopes) => shapesOf(n, s, depth + 1)
    let all = (ns) => {
        let rs = ns.filter((n) => !isUndef(n) && !isNull(n)).map((n) => next(n))
        return rs.includes(null) ? null : rs.flat()
    }
    if (node.type === 'ObjectExpression' || node.type === 'ArrayExpression') {
        return [{ node, scopes }]
    }
    if (node.type === 'ConditionalExpression') {
        return all([node.consequent, node.alternate])
    }
    if (node.type === 'LogicalExpression') {
        return all(node.operator === '&&' ? [node.right] : [node.left, node.right])
    }
    if (node.type === 'Identifier') {
        let i = scopes.findLastIndex((m) => m.has(node.name))
        return i < 0 ? null : next(scopes[i].get(node.name), scopes.slice(0, i + 1))
    }
    //陣列.map(箭頭函數直接回傳物件): 視為該物件之陣列
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.property.name === 'map') {
        let body = node.arguments[0]?.body
        return body && body.type !== 'BlockStatement' ? [{ node: { type: 'ArrayExpression', elements: [body] }, scopes }] : null
    }
    //呼叫同段內之函數: 取其回傳之物件
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
        let i = scopes.findLastIndex((m) => m.has(node.callee.name))
        let f = i < 0 ? null : scopes[i].get(node.callee.name)
        if (f?.type !== 'FunctionDeclaration') {
            return null
        }
        let rs = f.body.body.filter((s) => s.type === 'ReturnStatement').map((s) => next(s.argument, scopes.slice(0, i + 1)))
        return rs.length === 0 || rs.includes(null) ? null : rs.flat()
    }
    return null
}


//依參數表比對一個值, at為其所在之欄位路徑
function check(node, scopes, scheme, at, out) {
    if (scheme === 1) {
        return
    }
    let shapes = shapesOf(node, scopes)
    if (shapes === null) {
        out.opaque.add(at)
        return
    }
    for (let s of shapes) {
        if (Array.isArray(scheme)) {
            if (s.node.type !== 'ArrayExpression') {
                out.unknown.add(`${at} (not an array)`)
                continue
            }
            for (let e of s.node.elements) {
                check(e.type === 'SpreadElement' ? e.argument : e, s.scopes, e.type === 'SpreadElement' ? scheme : scheme[0], `${at}[]`, out)
            }
            continue
        }
        if (s.node.type !== 'ObjectExpression') {
            out.unknown.add(`${at} (not an object)`)
            continue
        }
        let given = checkProps(s.node, s.scopes, scheme, at, out)
        for (let k of Object.keys(scheme)) {
            if (!k.endsWith('?') && !given.has(k) && !given.has('...')) {
                out.missing.add(`${at}.${k}`)
            }
        }
    }
}


//比對物件之各欄位, 回傳已給之欄位名(含展開進來者; 展開而推不出者以...表示)
function checkProps(obj, scopes, scheme, at, out) {
    let given = new Set()
    for (let p of obj.properties) {
        if (p.type === 'SpreadElement') {
            let shapes = shapesOf(p.argument, scopes)
            if (shapes === null) {
                out.opaque.add(`${at}...`)
                given.add('...')
                continue
            }
            for (let s of shapes) {
                checkProps(s.node, s.scopes, scheme, at, out).forEach((k) => given.add(k))
            }
            continue
        }
        let k = p.key.name ?? p.key.value
        given.add(k)
        if (p.computed) {
            out.opaque.add(`${at}[computed]`)
            continue
        }
        let sub = scheme[k] ?? scheme[k + '?']
        if (sub === undefined) {
            if (!isUndef(p.value)) {
                out.unknown.add(`${at}.${k}`)
            }
            continue
        }
        check(p.value, scopes, sub, `${at}.${k}`, out)
    }
    return given
}


/**
 * 比對程式碼所送之協定請求與Camoufox之參數表
 *
 * @param {String} code 輸入程式碼字串, 由readFirefoxCode取得
 * @param {Object} protocol 輸入參數表, 由readCamoufoxProtocol取得
 * @returns {Object} 回傳{methods,unknown,missing,opaque,dynamic}, 前四者為排序後之字串陣列: 所送之方法、Camoufox不收之方法或欄位、未給之必要欄位、推不出內容而未比對之欄位; dynamic為方法名非字面值之呼叫數
 */
function compareProtocol(code, protocol) {
    let out = { unknown: new Set(), missing: new Set(), opaque: new Set() }
    let methods = new Set()
    let dynamic = 0
    walk(parse(code, { ecmaVersion: 'latest' }), [], (node, scopes) => {
        if (node.type !== 'CallExpression' || !SENDERS.includes(node.callee.property?.name)) {
            return
        }
        let [name, params] = node.arguments
        if (name?.type !== 'Literal') {
            dynamic += node.arguments.length > 1 ? 1 : 0
            return
        }
        methods.add(name.value)
        let scheme = protocol[name.value]
        if (!scheme) {
            out.unknown.add(name.value)
            return
        }
        check(params || { type: 'ObjectExpression', properties: [] }, scopes, scheme, name.value, out)
    })
    return {
        methods: [...methods].sort(),
        unknown: [...out.unknown].sort(),
        missing: [...out.missing].sort(),
        opaque: [...out.opaque].sort(),
        dynamic,
    }
}


export { readFirefoxCode }
export default compareProtocol
