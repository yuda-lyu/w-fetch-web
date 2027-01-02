import isestr from 'wsemi/src/isestr.mjs'
import dropNonText from './dropNonText.mjs'


//由回應之位元組決定編碼並解碼: 本模組為此決定之唯一實作
//
//原本: curl之輸出一律以UTF-8解讀
//為何不足: 以Big5、GBK、GB18030、Shift_JIS等編碼之頁面得到亂碼而仍回報成功, 呼叫端無從還原
//現在: 依序以下列來源決定編碼, 皆無或名稱皆不可用者為UTF-8
//      檔首之BOM → 回應標頭之charset → XML宣告之encoding(只限以<?xml起首之內容) → <meta>宣告; BOM恆先, 與瀏覽器相同
//      某來源之名稱不可用(TextDecoder不認得)者視同未宣告, 續看下一個來源;
//      標示為UTF-16而內容以單位元組之'<'起首者(標示有誤)不採用該標示
//安裝方須配合: 檔首之BOM不再出現於html之第一個字元; 自行以他種編碼重新解讀亂碼者應移除該段處理


//尋找<meta>與XML宣告之範圍: 兩者皆須位於文件前段
let HEAD_BYTES = 64 * 1024

//回應標頭或<meta content>內之charset
let RE_CHARSET = /charset\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s;,"']+))/i

//<meta>標籤; 屬性值不收'<'與'>', 使未關閉者很多時處理時間仍與長度成正比
let RE_META = /<meta(?=[\s/])[^<>]*/gi

//標籤內之屬性; 只由屬性名之開頭比對, 理由同上
let RE_ATTR = /(?<=[\s"'/])([^\s"'=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/g

//XML文件之起首; 沒有內容型別標頭時據此認定, 其內文之<meta>字樣為資料而不是宣告
//以<?xml起首而根元素為html者(XHTML)亦同: 沒有標頭者瀏覽器以XML解析, 不看<meta>
let RE_XML_START = /^<(?:\?xml|(?:rss|feed)(?=[\s/>]))/i

//XML宣告之encoding
let RE_XML_DECL = /^<\?xml\s[^<>]*?\bencoding\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')/i


//名稱轉為TextDecoder之編碼名稱, 不認得者回空字串
function _encodingOf(label) {
    try {
        return new TextDecoder(label).encoding
    }
    catch {
        return ''
    }
}


//由檔首之BOM取編碼名稱, 無者回空字串
function _fromBom(buf) {
    if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
        return 'utf-8'
    }
    if (buf[0] === 0xff && buf[1] === 0xfe) {
        return 'utf-16le'
    }
    if (buf[0] === 0xfe && buf[1] === 0xff) {
        return 'utf-16be'
    }
    return ''
}


//由charset之書寫取編碼名稱, 無者或名稱不可用者回空字串
function _fromCharset(s) {
    let m = RE_CHARSET.exec(s)
    return m ? _encodingOf(m[1] ?? m[2] ?? m[3]) : ''
}


//由XML宣告取編碼名稱, 無者或名稱不可用者回空字串
function _fromXmlDecl(head) {
    let m = RE_XML_DECL.exec(head)
    return m ? _encodingOf(m[1] ?? m[2]) : ''
}


//由<meta charset>或<meta http-equiv="Content-Type" content="…charset=…">取編碼名稱, 採第一個可用者
//註解、script與style內者不算; 其他<meta>(如description)之文字恰含charset=者亦不算
function _fromMeta(head) {
    for (let [tag] of dropNonText(head).matchAll(RE_META)) {
        let attrs = new Map()
        for (let m of tag.matchAll(RE_ATTR)) {
            let name = m[1].toLowerCase()
            if (!attrs.has(name)) {
                attrs.set(name, m[2] ?? m[3] ?? m[4])
            }
        }
        let encoding = ''
        if (attrs.has('charset')) {
            encoding = _encodingOf(attrs.get('charset'))
        }
        else if (/^\s*content-type\s*$/i.test(attrs.get('http-equiv') ?? '')) {
            encoding = _fromCharset(attrs.get('content') ?? '')
        }
        if (encoding !== '') {
            return encoding
        }
    }
    return ''
}


/**
 * 將網頁或XML之回應位元組解碼為字串
 *
 * 依序以檔首之BOM、回應標頭之charset、XML宣告（只限以<?xml起首者）、<meta>宣告決定編碼；
 * 皆無或名稱皆不可用者為UTF-8。標示為UTF-16而內容以單位元組之'<'起首者不採用該標示。
 * <meta>只在標頭之內容型別為HTML，或沒有內容型別而內容不以<?xml、<rss、<feed起首（XML）時才看，範圍為前64KB；以大括號或中括號起首（JSON）者一律不看。
 * 不符所採編碼之位元組解為U+FFFD，不拋錯
 *
 * @param {Uint8Array} buf 輸入回應內容之位元組，可為Buffer
 * @param {String} [contentType=''] 輸入回應標頭Content-Type之值字串，預設''
 * @returns {String} 回傳解碼後字串，不含所採編碼之BOM
 * @example
 *
 * import decodeHtml from './src/decodeHtml.mjs'
 *
 * let big5 = Buffer.from([0x3c, 0x70, 0x3e, 0xa4, 0xa4, 0xa4, 0xe5, 0x3c, 0x2f, 0x70, 0x3e])
 * console.log(decodeHtml(big5, 'text/html; charset=big5'))
 * // => '<p>中文</p>'
 *
 * console.log(decodeHtml(Buffer.from('<meta charset="utf-8"><p>中文</p>')))
 * // => '<meta charset="utf-8"><p>中文</p>'
 *
 */
function decodeHtml(buf, contentType = '') {

    let type = isestr(contentType) ? contentType : ''

    //宣告皆以ASCII書寫, 以單位元組編碼讀前段即可辨認; 檔首之BOM與空白不計
    let head = Buffer.from(buf.buffer, buf.byteOffset, Math.min(buf.length, HEAD_BYTES)).toString('latin1').replace(/^(?:\xef\xbb\xbf)?\s*/, '')

    //<meta>只對HTML有意義: JSON之字串與訂閱源之內文可含整份HTML, 其內之宣告不是這份回應的
    let isHtml = (type === '' ? !RE_XML_START.test(head) : /html/i.test(type)) && !/^[{[]/.test(head)

    let sources = [
        () => _fromBom(buf),
        () => _fromCharset(type),
        () => _fromXmlDecl(head),
        () => (isHtml ? _fromMeta(head) : ''),
    ]

    //以單位元組之'<'起首者不可能是UTF-16
    let isSingleByte = /^<[^\0]/.test(head)

    for (let source of sources) {
        let encoding = source()
        if (encoding !== '' && !(isSingleByte && encoding.startsWith('utf-16'))) {
            return new TextDecoder(encoding).decode(buf)
        }
    }
    return new TextDecoder('utf-8').decode(buf)
}


export default decodeHtml
