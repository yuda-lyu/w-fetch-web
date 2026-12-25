import fs from 'fs'
import path from 'path'
import vm from 'vm'
import zlib from 'zlib'


//Camoufox瀏覽器之協定參數表: 由其安裝目錄之omni.ja讀出, 供比對Camofox階專用驅動所送之欄位
//
//Playwright以Firefox之juggler協定驅動Camoufox; 瀏覽器端逐一檢核每個請求之參數, 多一個未列之欄位即整個請求被拒。
//其定義在瀏覽器內之chrome/juggler/content/protocol/Protocol.js(只有資料, 以型別函數之替身執行即得欄位名)
//
//固定之參數表camoufoxProtocol-<版本>.json由本檔產出, 使未安裝Camoufox之環境亦可比對; 換用新版Camoufox時重產(只讀瀏覽器, 不啟動它):
//  node test/tools/camoufoxProtocol.mjs <omni.ja之路徑> <輸出之json路徑>


let ENTRY = 'chrome/juggler/content/protocol/Protocol.js'


//由zip(omni.ja)取出一個檔; 中央目錄可能位於檔首, 故一律依結尾記錄所載之位置讀
function readEntry(buf, name) {
    let e = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    let n = e < 0 ? 0 : buf.readUInt16LE(e + 10)
    let p = e < 0 ? 0 : buf.readUInt32LE(e + 16)
    for (let i = 0; i < n; i++) {
        let nameLen = buf.readUInt16LE(p + 28)
        if (buf.toString('utf8', p + 46, p + 46 + nameLen) === name) {
            let at = buf.readUInt32LE(p + 42)
            let start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28)
            let raw = buf.subarray(start, start + buf.readUInt32LE(p + 20))
            return (buf.readUInt16LE(p + 10) === 8 ? zlib.inflateRawSync(raw) : raw).toString('utf8')
        }
        p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
    }
    throw new Error(`no ${name} in the archive`)
}


//型別函數之替身: 只留下結構。葉為1, 陣列為[元素], 可省略者以Opt包住(寫入時鍵名加?)
class Opt {
    constructor(v) {
        this.v = v
    }
}
let types = {
    String: 1,
    Number: 1,
    Boolean: 1,
    Null: 1,
    Undefined: 1,
    Any: 1,
    Enum: () => 1,
    Nullable: (v) => v,
    Optional: (v) => new Opt(v),
    Array: (v) => [v],
    Recursive: () => 1,
}


let plain = (v) => {
    if (Array.isArray(v)) {
        return [plain(v[0])]
    }
    if (v && typeof v === 'object') {
        return Object.fromEntries(Object.entries(v).map(([k, u]) => u instanceof Opt ? [k + '?', plain(u.v)] : [k, plain(u)]))
    }
    return 1
}


/**
 * 由Camoufox之omni.ja讀出各協定方法之參數表
 *
 * @param {String} fp 輸入omni.ja之路徑字串
 * @returns {Object} 回傳物件, 鍵為方法全名(如'Page.navigate'), 值為參數表: 鍵為欄位名(可省略者加?), 值為1(不再細分)、物件或[元素]
 */
function readCamoufoxProtocol(fp) {
    let code = readEntry(fs.readFileSync(fp), ENTRY)
    let sandbox = { ChromeUtils: { import: () => ({ t: types, checkScheme: () => true }) } }
    vm.runInNewContext(code, sandbox, { timeout: 10000 })
    let r = {}
    for (let [domain, d] of Object.entries(sandbox.protocol.domains)) {
        for (let [name, m] of Object.entries(d.methods)) {
            r[`${domain}.${name}`] = plain(m.params || {})
        }
    }
    return r
}


export default readCamoufoxProtocol


if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
    let r = readCamoufoxProtocol(process.argv[2])
    let lines = Object.keys(r).sort().map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(r[k])}`)
    fs.writeFileSync(process.argv[3], `{\n${lines.join(',\n')}\n}\n`)
    console.log(`methods=${lines.length}`)
}
