import './tools/noBrowser.mjs'
import assert from 'assert/strict'
import decodeHtml from '../src/decodeHtml.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'
import fetchWeb from '../src/fetchWeb.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'


//回應位元組之編碼判定(src/decodeHtml.mjs)
//
//各編碼之位元組以十六進位寫死(取自各編碼之對照表), 不由TextDecoder反推, 否則期望值與被測物同源。
//位元組經真curl取得之案例見api-fetchWebByCurl


//ASCII字串與十六進位位元組交錯組成Buffer: 偶數位為字串, 奇數位為十六進位
let mk = (...parts) => Buffer.concat(parts.map((v, i) => Buffer.from(v, i % 2 === 0 ? 'latin1' : 'hex')))


//[編碼名稱, 位元組, 文字]
let TEXTS = [
    ['big5', 'a4a4a4e5', '中文'],
    ['gbk', 'd6d0cec4', '中文'],
    ['gb2312', 'd6d0cec4', '中文'],
    ['gb18030', '95328236d6d0', '\u{20000}中'],
    ['shift_jis', '93fa967b', '日本'],
    ['euc-jp', 'c6fccbdc', '日本'],
    ['euc-kr', 'c7d1b1db', '한글'],
    ['windows-1252', 'e9', 'é'],
    ['utf-8', 'e4b8ade69687', '中文'],
]


describe('decodeHtml', function() {

    it('依回應標頭之charset解碼, 名稱不分大小寫, 可帶引號', function() {
        let r = TEXTS.flatMap(([name, hex]) => [
            decodeHtml(mk('<p>', hex, '</p>'), 'text/html; charset=' + name),
            decodeHtml(mk('<p>', hex, '</p>'), 'text/html;charset="' + name.toUpperCase() + '"'),
            decodeHtml(mk('<p>', hex, '</p>'), 'text/html; charset = \'' + name + '\''),
        ])
        let rr = TEXTS.flatMap(([, , text]) => Array(3).fill('<p>' + text + '</p>'))
        assert.deepEqual(r, rr)
    })

    it('標頭未給charset者依<meta charset>或http-equiv宣告解碼', function() {
        let r = TEXTS.flatMap(([name, hex]) => [
            decodeHtml(mk('<meta charset="' + name + '"><p>', hex, '</p>'), 'text/html'),
            decodeHtml(mk('<META content="text/html; charset=' + name + '" http-equiv=\'Content-Type\'/><p>', hex, '</p>')),
            decodeHtml(mk('<meta charset=' + name + '><p>', hex, '</p>')),
            decodeHtml(mk('<meta charset=\'' + name + '\' charset="ibm866"><p>', hex, '</p>')),
        ]).map((v) => v.replace(/^<meta[^>]*>/i, ''))
        let rr = TEXTS.flatMap(([, , text]) => Array(4).fill('<p>' + text + '</p>'))
        assert.deepEqual(r, rr)
    })

    it('標頭與<meta>不一致者以標頭為準; 標頭與BOM不一致者以BOM為準', function() {
        let r = [
            decodeHtml(mk('<meta charset="gbk"><p>', 'a4a4a4e5', '</p>'), 'text/html; charset=big5'),
            decodeHtml(mk('', 'efbbbf', '<p>', 'e4b8ad', '</p>'), 'text/html; charset=windows-1252'),
        ]
        let rr = ['<meta charset="gbk"><p>中文</p>', '<p>中</p>']
        assert.deepEqual(r, rr)
    })

    it('檔首之BOM先於<meta>, 且不留在結果', function() {
        let r = [
            decodeHtml(mk('', 'efbbbf', '<meta charset="big5"><p>', 'e4b8ade69687', '</p>'), 'text/html'),
            decodeHtml(mk('', 'efbbbf', '<p>', 'e4b8ade69687', '</p>'), 'text/html; charset=utf-8'),
            decodeHtml(mk('', 'fffe3c0070003e002d4e'), 'text/html'),
            decodeHtml(mk('', 'feff003c0070003e4e2d')),
        ]
        let rr = ['<meta charset="big5"><p>中文</p>', '<p>中文</p>', '<p>中', '<p>中']
        assert.deepEqual(r, rr)
    })

    it('檔首只有一部分與BOM相同者不算BOM', function() {
        let r = ['efbb41', 'ef41bf', '41bbbf', 'ef4141', 'ff41', '41fe', 'fe41', '41ff'].map((v) => decodeHtml(mk('', v, '<meta charset="big5"><p>', 'a4a4a4e5', '</p>'), 'text/html').slice(-9))
        let rr = Array(8).fill('<p>中文</p>')
        assert.deepEqual(r, rr)
    })

    it('沒有宣告, 或各處名稱皆不可用者為UTF-8; 標頭之名稱不可用而<meta>可用者採<meta>', function() {
        let r = [
            decodeHtml(mk('<p>', 'e4b8ade69687', '</p>')),
            decodeHtml(mk('<p>', 'e4b8ade69687', '</p>'), 'text/html; charset=none'),
            decodeHtml(mk('<meta charset="x-unknown"><p>', 'e4b8ade69687', '</p>'), 'text/html; charset='),
            decodeHtml(mk('<meta charset="big5"><p>', 'a4a4a4e5', '</p>'), 'text/html; charset=none').slice(-9),
            decodeHtml(mk('<p>', 'e4b8ade69687', '</p>'), null),
            decodeHtml(Buffer.alloc(0), 'text/html; charset=big5'),
        ]
        let rr = ['<p>中文</p>', '<p>中文</p>', '<meta charset="x-unknown"><p>中文</p>', '<p>中文</p>', '<p>中文</p>', '']
        assert.deepEqual(r, rr)
    })

    it('註解、script與style內之<meta>, 以及其他<meta>之文字恰含charset=者不算宣告', function() {
        let heads = [
            '<!-- <meta charset="big5"> -->',
            '<script>var a=\'<meta charset="big5">\'</script>',
            '<style>/* <meta charset="big5"> */</style>',
            '<meta name="description" content="charset=big5">',
            '<meta data-charset="big5">',
        ]
        let r = heads.map((v) => decodeHtml(mk(v + '<p>', 'e4b8ade69687', '</p>'), 'text/html').slice(v.length))
        let rr = heads.map(() => '<p>中文</p>')
        assert.deepEqual(r, rr)
    })

    it('首個<meta>之名稱不可用者續看下一個; 逾前64KB者不看, 恰在其內者照看', function() {
        let meta = '<meta charset="big5">'
        let far = '<p>' + 'x'.repeat(64 * 1024) + '</p>' + meta
        let near = 'x'.repeat(64 * 1024 - meta.length) + meta
        let r = [
            decodeHtml(mk('<meta charset="nope">' + meta + '<p>', 'a4a4a4e5', '</p>')).slice(-9),
            decodeHtml(mk(far + '<p>', 'e4b8ade69687', '</p>')).slice(-9),
            decodeHtml(mk(near + '<p>', 'a4a4a4e5', '</p>')).slice(-9),
        ]
        let rr = ['<p>中文</p>', '<p>中文</p>', '<p>中文</p>']
        assert.deepEqual(r, rr)
    })

    it('JSON與非HTML之內容不看<meta>', function() {
        let html = '<meta charset=\'big5\'>'
        let r = [
            decodeHtml(mk('{"body":"' + html + '","t":"', 'e4b8ad', '"}')),
            decodeHtml(mk('{"body":"' + html + '","t":"', 'e4b8ad', '"}'), 'application/json'),
            decodeHtml(mk('[{"body":"' + html + '","t":"', 'e4b8ad', '"}]')),
            decodeHtml(mk('a <meta charset="big5"> ', 'e4b8ad', ''), 'text/plain'),
        ]
        let rr = ['{"body":"' + html + '","t":"中"}', '{"body":"' + html + '","t":"中"}', '[{"body":"' + html + '","t":"中"}]', 'a <meta charset="big5"> 中']
        assert.deepEqual(r, rr)
    })

    describe('沒有內容型別標頭之XML: 內文之<meta>字樣為資料', function() {

        let item = (meta) => `<item><description><![CDATA[${meta}]]></description></item><p>`

        //[編碼, 位元組, 起首, 內文所含之<meta>]
        let FEEDS = [
            ['big5', 'a4a4a4e5', '<?xml version="1.0" encoding="big5"?><rss version="2.0">', '<meta charset="gbk">'],
            ['gbk', 'd6d0cec4', '<?xml version="1.0" encoding="gbk"?><rss version="2.0">', '<meta charset="big5">'],
            ['utf-8', 'e4b8ade69687', '<?xml version="1.0"?><rss version="2.0">', '<meta charset="big5">'],
            ['utf-8', 'e4b8ade69687', '<?xml version="1.0" encoding="none"?><rss>', '<meta charset="gbk">'],
            ['utf-8', 'e4b8ade69687', '<?xml-stylesheet href="a.css"?><rss>', '<meta charset="gbk">'],
            ['utf-8', 'e4b8ade69687', '<rss version="2.0">', '<meta charset="gbk">'],
            ['utf-8', 'e4b8ade69687', '<rss>', '<meta charset="big5">'],
            ['utf-8', 'e4b8ade69687', '<feed\nxmlns="http://www.w3.org/2005/Atom">', '<meta http-equiv="Content-Type" content="text/html; charset=big5">'],
            ['utf-8', 'e4b8ade69687', '<?xml version="1.0"?>\n<feed>', '<meta charset="shift_jis">'],
        ]

        it('Big5、GBK與UTF-8之訂閱源皆得原文, 前有空白或UTF-8之BOM者亦同', function() {
            let r = FEEDS.flatMap(([name, hex, head, meta]) => [
                decodeHtml(mk(head + item(meta), hex, '</p>')).slice(-9),
                decodeHtml(mk(' \r\n\t' + head + item(meta), hex, '</p>'), '').slice(-9),
                ...(name === 'utf-8' ? [decodeHtml(mk('', 'efbbbf', '\n' + head + item(meta), hex, '</p>')).slice(-9)] : []),
            ])
            let rr = Array(FEEDS.length * 2 + 7).fill('<p>中文</p>')
            assert.deepEqual(r, rr)
        })

        //無頭Chromium對沒有內容型別標頭而以<?xml起首者以XML解析, 編碼為UTF-8, 不看<meta>
        it('以<?xml起首而根元素為html者亦不看<meta>', function() {
            let doctype = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "a.dtd">'
            let head = '<?xml version="1.0"?>' + doctype + '<html xmlns="http://www.w3.org/1999/xhtml"><meta http-equiv="Content-Type" content="text/html; charset=big5"/><p>'
            let r = [
                decodeHtml(mk(head, 'e4b8ade69687', '</p>')).slice(-9),
                decodeHtml(mk(head.replace('?>', ' encoding="big5"?>'), 'a4a4a4e5', '</p>')).slice(-9),
            ]
            let rr = ['<p>中文</p>', '<p>中文</p>']
            assert.deepEqual(r, rr)
        })

        it('其餘內容與標頭為HTML者照看<meta>', function() {
            let meta = '<meta charset="big5"><p>'
            let r = [
                ...['', '<html>', '<!doctype html><html>', '<feed-reader>', '<rss-list>', '<p>a <rss></p>', '<xml>'].map((v) => decodeHtml(mk(v + meta, 'a4a4a4e5', '</p>'))),
                ...['<?xml version="1.0"?><html>', '<rss>', '<feed>'].map((v) => decodeHtml(mk(v + meta, 'a4a4a4e5', '</p>'), 'text/html')),
            ].map((v) => v.slice(-9))
            let rr = Array(10).fill('<p>中文</p>')
            assert.deepEqual(r, rr)
        })

    })

    it('標示為UTF-16而內容以單位元組之<起首者不採用該標示', function() {
        let xml = '<?xml version="1.0" encoding="utf-16"?><a>'
        let r = [
            decodeHtml(mk('<p>', 'e4b8ad', '</p>'), 'text/html; charset=utf-16'),
            decodeHtml(mk('<meta charset="utf-16le"><p>', 'e4b8ad', '</p>')).slice(-8),
            decodeHtml(mk(xml, 'e4b8ad', '</a>'), 'text/xml').slice(xml.length),
            decodeHtml(mk('', '3c0070003e002d4e'), 'text/html; charset=utf-16le'),
        ]
        let rr = ['<p>中</p>', '<p>中</p>', '中</a>', '<p>中']
        assert.deepEqual(r, rr)
    })

    describe('以<?xml起首之內容', function() {

        let decl = (name) => `<?xml version="1.0" encoding=${name}?><t>`
        let bodyOf = (s) => s.replace(/^[^?]*\?xml[^?]*\?><t>/, '')

        it('無標頭charset者依XML宣告之encoding', function() {
            let r = TEXTS.flatMap(([name, hex]) => [
                bodyOf(decodeHtml(mk(decl('"' + name + '"'), hex, '</t>'), 'application/rss+xml')),
                bodyOf(decodeHtml(mk(' \n' + decl('\'' + name + '\''), hex, '</t>'))),
            ])
            let rr = TEXTS.flatMap(([, , text]) => Array(2).fill(text + '</t>'))
            assert.deepEqual(r, rr)
        })

        it('次序為BOM、回應標頭、XML宣告、<meta>', function() {
            let r = [
                decodeHtml(mk('', 'efbbbf', decl('"gbk"'), 'e4b8ade69687', '</t>'), 'text/xml; charset=big5'),
                decodeHtml(mk(decl('"gbk"'), 'a4a4a4e5', '</t>'), 'text/xml; charset=big5'),
                decodeHtml(mk(decl('"gbk"'), 'd6d0cec4', '</t>'), 'text/xml; charset=none'),
                decodeHtml(mk(decl('"none"'), 'e4b8ade69687', '</t>'), 'text/xml'),
                decodeHtml(mk(decl('"big5"') + '<meta charset="gbk"/>', 'a4a4a4e5', '</t>'), 'text/html'),
            ].map(bodyOf)
            let rr = [...Array(4).fill('中文</t>'), '<meta charset="gbk"/>中文</t>']
            assert.deepEqual(r, rr)
        })

        it('XHTML之XML宣告無encoding者看<meta>; 訂閱源內文之<meta>不看', function() {
            let head = '<?xml version="1.0"?>'
            let r = [
                decodeHtml(mk(head + '<html><meta charset="big5"/><p>', 'a4a4a4e5', '</p>'), 'text/html').slice(-9),
                decodeHtml(mk(head + '<rss><![CDATA[<meta charset="big5">]]><p>', 'e4b8ade69687', '</p>'), 'application/rss+xml').slice(-9),
            ]
            let rr = ['<p>中文</p>', '<p>中文</p>']
            assert.deepEqual(r, rr)
        })

    })

    it('不屬所採編碼之位元組為U+FFFD, 不拋錯', function() {
        let r = decodeHtml(mk('<p>a', 'ff', 'b</p>'))
        let rr = '<p>a\ufffdb</p>'
        assert.equal(r, rr)
    })

    it('以Uint8Array及Buffer之片段給定者, 只解該片段', function() {
        let all = mk('zz<p>', 'a4a4a4e5', '</p>zz')
        let part = new Uint8Array(all.buffer, all.byteOffset + 2, all.length - 4)
        let r = decodeHtml(part, 'text/html; charset=big5')
        let rr = '<p>中文</p>'
        assert.equal(r, rr)
    })

})


describe('宣告之編碼與內容不符', function() {

    //README〈已知限制〉所給之作法; 被替身取代之部分: curl與無頭兩階之抓取器
    it('以detectors註冊「U+FFFD過多」之判識器者, auto升級至下一階', async function() {
        let broken = decodeHtml(mk('<title>t</title><p>', 'a4a4a4e5'.repeat(200), '</p>'), 'text/html; charset=utf-8')
        let ok = (method, html) => async (url) => ({ status: 'success', url, html, contentKind: 'raw', httpCode: 200, method, attempts: 1 })
        let _fetchers = { curl: ok('curl', broken), playwrightHeadless: ok('playwright-headless', htmlArticle) }
        let test = (c) => c.visible.split('\ufffd').length > c.visible.length / 10
        let detectors = [{ id: 'mojibake', type: 'empty', message: 'too many U+FFFD', test }]
        let t = await fetchWeb('https://example.invalid/a', { useShowLog: false, _fetchers, detectors })
        let r = [t.status, t.method, t.attempts.map((v) => [v.method, v.status, v.message])[0]]
        let rr = ['success', 'playwright-headless', ['curl', 'blocked', 'too many U+FFFD']]
        assert.deepEqual(r, rr)
    })

})


describe('fetchWebByCurl之輸出解讀', function() {

    //被替身取代之部分: curl行程(opt._execCurl), 其stdout為內容位元組加尾端兩行
    let run = async (body, contentType, tail = '\n\tcontent-type:' + contentType + '\n200') => {
        let _execCurl = async () => ({ stdout: Buffer.concat([body, Buffer.from(tail)]) })
        return fetchWebByCurl('http://127.0.0.1/x', { maxRetries: 0, useShowLog: false, _execCurl })
    }
    let pad = 'x'.repeat(200)

    it('依內容型別解碼; htmlLength為解碼後之長度', async function() {
        let t = await run(mk('<p>' + pad, 'a4a4a4e5', '</p>'), 'text/html; charset=big5')
        let r = [t.status, t.httpCode, t.html, t.htmlLength]
        let rr = ['success', 200, '<p>' + pad + '中文</p>', pad.length + 9]
        assert.deepEqual(r, rr)
    })

    //Shift_JIS等編碼之第二位元組可為0x5C等ASCII值, 換行(0x0A)則不在其內, 故可由尾端找換行
    it('尾端兩行由位元組切出, 內容之換行與空白照留', async function() {
        let t = await run(mk('\n<p>' + pad, '955c5c', '</p>\n\n \n'), 'text/html; charset=shift_jis')
        let r = t.html
        let rr = '\n<p>' + pad + '表\\</p>\n\n \n'
        assert.equal(r, rr)
    })

    it('回應沒有內容型別者照<meta>或UTF-8', async function() {
        let body = mk('<meta charset="gbk"><p>' + pad, 'd6d0cec4', '</p>')

        //後者為curl之輸出不含內容型別一欄者
        let ts = [await run(body, ''), await run(body, '', '\n\n200')]
        let r = ts.map((t) => [t.status, t.html.slice(-6)])
        let rr = [['success', '中文</p>'], ['success', '中文</p>']]
        assert.deepEqual(r, rr)
    })

})
