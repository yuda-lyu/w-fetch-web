import './tools/noDns.mjs'
import assert from 'assert'
import snapshotToHtml from '../src/snapshotToHtml.mjs'
import { snapshotToHtml as reExported } from '../src/fetchWebByCamofox.mjs'
import estimateVisibleText from '../src/estimateVisibleText.mjs'
import inspectHtml from '../src/inspectHtml.mjs'


//依實作組出預期HTML外殼
let wrap = (title, inner) => {
    return '<!DOCTYPE html><html><head><title>' + title + '</title></head>' +
        '<body><article><h1>' + title + '</h1>\n' + inner + '</article></body></html>'
}


describe('snapshotToHtml', function() {

    it('各類語意元素轉為對應HTML標籤, 連結與結構容器標記跳過', function() {
        let snapshot = [
            '- heading "Title A" [level=2]',
            '- paragraph: hello world',
            '- listitem: item one',
            '- strong: bold text',
            '- emphasis: em text',
            '- text: "some text"',
            '- img "alt text"',
            '- link "click me"',
            '- /url: https://a.com/',
            '- button "OK"',
            '- navigation',
            '- plain line here',
        ].join('\n')
        let r = snapshotToHtml(snapshot, 'Title A')
        let rr = wrap('Title A', [
            '<h2>Title A</h2>',
            '<p>hello world</p>',
            '<li>item one</li>',
            '<strong>bold text</strong>',
            '<em>em text</em>',
            '<span>some text</span>',
            '<img alt="alt text">',
            '<p>plain line here</p>',
        ].join('\n'))
        assert.strict.deepEqual(r, rr)
    })

    it('內文與標題之HTML特殊字元皆轉義', function() {
        let r = snapshotToHtml('- paragraph: a<b>&c', 'x&y')
        let rr = wrap('x&amp;y', '<p>a&lt;b&gt;&amp;c</p>')
        assert.strict.deepEqual(r, rr)
    })

    it('外層引號只在整段由一對同種引號包住時去除, 文字自身之引號照留', function() {
        let cases = [
            ['- text: "abc"', 'abc'],
            ['- text: \'abc\'', 'abc'],
            ['- text: He said "yes"', 'He said "yes"'],
            ['- text: "Yes" he said', '"Yes" he said'],
            ['- text: "a" and "b"', '"a" and "b"'],
            ['- text: \'90s music', '\'90s music'],
            ['- text: "abc\'', '"abc\''],
            ['- text: "say \\"hi\\" now"', 'say "hi" now'],
            ['- paragraph: "abc: def"', 'abc: def'],
            ['- listitem: "- abc"', '- abc'],
            ['- paragraph: He said "yes"', 'He said "yes"'],
            ['- text: "abc\\"', '"abc\\"'],
            ['- strong: 5"', '5"'],
            ['- emphasis: "x', '"x'],
            ['- He said "yes"', 'He said "yes"'],
            ['- "plain"', 'plain'],
            ['- \'90s music', '\'90s music'],
            ['- text: "', '"'],
            ['- text: 上海自來水來自海上', '上海自來水來自海上'],
            ['- text:abc', 'abc'],
            ['- 一般文字 [e12]', '一般文字'],
        ]
        let r = cases.map(([line]) => /<(p|li|span|strong|em)>(.*)<\/\1>/.exec(snapshotToHtml(line, 'T'))[2])
        let rr = cases.map(([, text]) => text.replaceAll('"', '&quot;').replaceAll('\'', '&apos;'))
        assert.strict.deepEqual(r, rr)
    })

    //產生端(Playwright之accessibility snapshot): 文字需外包引號時為二位x碼, 名稱一律為JSON字串
    it('雙引號內之跳脫還原: 文字與heading、img、option之名稱; 未外包引號者之反斜線為文字本身', function() {
        let cases = [
            ['- text: "a: \\"b\\""', '<span>a: "b"</span>'],
            ['- paragraph: "\\"Yes\\" he said"', '<p>"Yes" he said</p>'],
            ['- listitem: "c:\\\\dir: x"', '<li>c:\\dir: x</li>'],
            ['- strong: "\\\\\\"n"', '<strong>\\"n</strong>'],
            ['- emphasis: "a: \\x85b\\u4e2d\\tc"', '<em>a: \u0085b中\tc</em>'],
            ['- paragraph: "a:\\nb"', '<p>a:\nb</p>'],
            ['- text: "a: \\b\\f\\r."', '<span>a: \b\f\r.</span>'],
            ['- text: a\u2028b', ''], //文字含行分隔字元者不收; 還原跳脫所得者屬於文字
            ['- text: "a: \\q\\x8"', '<span>a: \\q\\x8</span>'],
            ['- text: c:\\new "x"', '<span>c:\\new "x"</span>'],
            ['- text: \'a\\nb\'', '<span>a\\nb</span>'],
            ['- "a \\"b\\""', '<p>a "b"</p>'],
            ['- heading "a \\"b\\"" [level=2]', '<h2>a "b"</h2>'],
            ['- \'heading "a: \\"b\\" c" [level=3]\':', '<h3>a: "b" c</h3>'],
            ['- img "a \\"b\\" c"', '<img alt="a "b" c">'],
            ['- img "a\\\\" [ref=e1]', '<img alt="a\\">'],
            ['- img "a" "b"', '<img alt="a">'],
            ['- option "a \\"b\\" c" [selected]', '<p>a "b" c</p>'],
            ['- img "\\"', ''],
        ]
        let r = cases.map(([line]) => [line, snapshotToHtml(line, 'T').replace(/^.*?<h1>T<\/h1>\n|<\/article>.*$/gs, '').replaceAll('&quot;', '"')])
        assert.strict.deepEqual(r, cases)
    })

    it('整鍵加引號之結構標記仍略過', function() {
        let r = snapshotToHtml('- \'link "a: b" [e1]\'\n- "button \\"x\\""\n- \'navigation "n: 1"\':', 'T')
        let rr = wrap('T', '')
        assert.strict.deepEqual(r, rr)
    })

    it('無內容之行皆略過', function() {
        let r = snapshotToHtml('- paragraph\n- listitem\n   \n- text: ""\n- strong: \'\'\n', 'T')
        let rr = wrap('T', '')
        assert.strict.deepEqual(r, rr)
    })

    it('option標記(微信附註)轉為段落', function() {
        let r = snapshotToHtml('- option "本文為作者個人觀點"\n- \'option "另一則附註"', 'T')
        let rr = wrap('T', '<p>本文為作者個人觀點</p>\n<p>另一則附註</p>')
        assert.strict.deepEqual(r, rr)
    })

    it('非字串輸入視為空字串', function() {
        let r = [
            snapshotToHtml(null),
            snapshotToHtml(undefined, null),
            snapshotToHtml(123, 456),
        ]
        let rr = [
            wrap('', ''),
            wrap('', ''),
            wrap('', ''),
        ]
        assert.strict.deepEqual(r, rr)
    })

})


describe('snapshotToHtml之相容匯出', function() {

    it('由fetchWebByCamofox re-export者與獨立模組為同一函式', function() {
        let r = reExported === snapshotToHtml
        let rr = true
        assert.strict.deepEqual(r, rr)
    })

})


describe('兩種合成物之形狀差異', function() {

    //本套件有兩處會合成內容, 且形狀不同——差異剛好落在判識器讀得到的欄位上:
    //  snapshotToHtml(camofox)      標題同時放進<title>與<body><h1>, 故**計入**可見文字
    //  extractPageContent(playwright) 標題只放進<head><title>, 故**不計入**可見文字
    //
    //兩者都以contentKind='synthesized'交給inspectHtml, 但看可見文字的判識器
    //(platform wrapper與empty)對同一份內容會得到不同結果。
    //**camofox階現已做判識**(該階原為inspect:false, 其兩條理由皆不成立故已收斂),
    //故此差異是現行的行為分歧而非潛在的: 同一份內容經camofox取得者, 其標題會被計入可見文字,
    //於閘門邊界上可能與playwright側判定相反。本測試在於使該差異可見而非讓它靜默生效
    it('camofox合成物之標題計入可見文字, playwright合成物則否', function() {
        let title = 'Access Denied'
        let body = 'hello world'
        let camofox = snapshotToHtml('- paragraph: ' + body, title)
        let playwright = '<!DOCTYPE html><html><head><title>' + title + '</title></head><body><article><p>' + body + '</p></article></body></html>'
        let r = [estimateVisibleText(camofox), estimateVisibleText(playwright)]
        let rr = ['Access Denied hello world', 'hello world']
        assert.strict.deepEqual(r, rr)
    })

    it('內容量落在閘門邊界時, 兩種合成物之判定確實相反', function() {

        //body取497字: playwright側之可見文字即497(低於SPARSE_VISIBLE_MAX之500),
        //camofox側因標題與空白亦計入而成為505(高於閘門)。
        //於是同一份內容, 一邊被判為wrapper殼頁而升級, 另一邊被當成正常內容放行。
        //
        //標題原用'MSN', 該條目已自WRAPPER_TITLES移除(實測其真殼頁由empty接住,
        //留著只換來MSNBC那種跨站誤判), 故改用仍在清單內的通用載入詞
        let title = 'Loading'
        let body = 'x'.repeat(497)
        let camofox = snapshotToHtml('- paragraph: ' + body, title)
        let playwright = '<!DOCTYPE html><html><head><title>' + title + '</title></head><body><article><p>' + body + '</p></article></body></html>'
        let opt = { contentKind: 'synthesized' }
        let r = [
            estimateVisibleText(playwright).length,
            inspectHtml(playwright, opt).type,
            estimateVisibleText(camofox).length,
            inspectHtml(camofox, opt).type,
        ]
        let rr = [497, 'redirect', 505, 'pass']
        assert.strict.deepEqual(r, rr)
    })

})
