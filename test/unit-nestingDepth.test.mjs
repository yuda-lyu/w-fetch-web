import './tools/noBrowser.mjs'
import assert from 'assert'
import { JSDOM } from 'jsdom'
import parseArticle from '../src/parseArticle.mjs'
import fetchWeb from '../src/fetchWeb.mjs'
import { estimateNesting, getDomDepth } from '../src/nestingDepth.mjs'


//解析前之巢狀層數把關: 建DOM前估算(上限1000), 進Readability前量測(上限256)


let URL_ANY = 'https://example.com/a'
let PARA = '<p>' + 'the quick brown fox jumps over the lazy dog, again and again, while the committee reviews the figures. '.repeat(8) + '</p>'
let page = (body) => '<!DOCTYPE html><html><head><title>T</title></head><body>' + body + '</body></html>'
let nest = (n, inner = '', tag = 'div') => `<${tag}>`.repeat(n) + inner + `</${tag}>`.repeat(n)
let depthOf = (body) => getDomDepth(new JSDOM(page(body)).window.document.body, Infinity)
//上限取有限值(大於各案之層數): 掃描位置若不前進而重複計同一標籤, 會超過上限而結束並轉紅, 不致懸置
let estimate = (html, max = 2000) => estimateNesting(html, max)
let TOO_DEEP = { success: false, reason: 'parse-error', message: 'page nesting too deep' }


describe('巢狀層數之估算', function() {

    it('單一未關閉標籤計1層, 掃到結尾即止', function() {
        let r = estimate('<div>')
        let rr = 1
        assert.strict.deepEqual(r, rr)
    })

    it('成對標籤計1層, 引號內之角括號略過', function() {
        let r = [
            estimate('<div></div>'),
            estimate('<i a="><b>">'),
            estimate('<i a="" b=\'><b>\'>x</i>'),
            estimate('<i a=""><b c="">'),
        ]
        let rr = [1, 1, 1, 2]
        assert.strict.deepEqual(r, rr)
    })

    //各案之前皆先有文字與一個計層之標籤: 若誤從開頭附近續掃, 該標籤會重複計入而不符
    it('標籤、純文字元素、註解未結束者即停止計數', function() {
        let cases = [
            ['aaa<b><i a="x', 1],
            ['aaa<b><i a=x', 1],
            ['aaa<b><i', 1],
            ['aaa<b><script><i>', 1],
            ['aaa<b><plaintext><i>', 1],
            ['aaa<b><!-- <i>', 1],
        ]
        let r = cases.map(([html]) => [html, estimate(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('純文字元素之結束由其開標籤之後找起, 其前之同名結束標籤不算', function() {
        let r = estimate('</title><b><title><b></title><i>')
        let rr = 2
        assert.strict.deepEqual(r, rr)
    })

    it('文字中之小於符號與註解之後照常續掃', function() {
        let cases = [
            ['<b><!--x--><i>', 2],
            ['<!-- <b>', 0],
            ['<b>< 1', 1],
            ['<<b>', 1],
            ['<!----><b>', 1],
            ['--><b><!--x-->', 1],

            //HTML標準: 此兩種寫法之註解於'>'即結束
            ['<!--><b>', 1],
            ['<!---><b>', 1],
        ]
        let r = cases.map(([html]) => [html, estimate(html)])
        assert.strict.deepEqual(r, cases)
    })

    //估算值與jsdom所建之實際層數比對: 不計層之標籤(p、li、td等)使估算不大於實際
    it('一般結構: 註解、純文字元素、無結束標籤者不計; 屬性值內之角括號不影響', function() {
        let cases = [
            ['', 0],
            ['text', 0],
            ['<div></div><div></div>', 1],
            ['<div><section><span>a</span></section></div>', 3],
            ['<!-- <div><div> --><div></div>', 1],
            ['<div><!-- 未關閉 <div><div>', 1],
            ['<!DOCTYPE html><html><head></head><body><div></div></body></html>', 1],
            ['<script>"<div><div>"</script><div></div>', 1],
            ['<style><div></style><textarea><div><div></textarea><title><div></title><div></div>', 1],
            ['<iframe><div><div></iframe><xmp><div></xmp><div></div>', 1],
            ['<script><div><div>', 0],
            ['<script></scripts><div></script><b></b>', 1],
            ['<plaintext><div><div></plaintext><div>', 0],
            ['<br><img><hr><input><div><br></div>', 1],
            ['<div title="a>b<div>"><span></span></div>', 2],
            ['<div title=\'"><div>\'></div>', 1],
            ['<div a="b" c = "<p><div>" ></div>', 1],
            ['<div a=b"<c></div>', 1],
            ['<div title="未關閉><div><div>', 0],
            ['<div', 0],
            ['a < b <1> <div>', 1],
            ['<DIV><Span></SPAN></dIv><b>', 2],
            ['<a><b></b></a><button><i></i></button>', 1],
        ]
        let r = cases.map(([html]) => [html, estimate(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('多餘或不相符之結束標籤不減少層數', function() {
        let n = 50
        let cases = {
            '不相符之結束標籤': '<div></x>'.repeat(n),
            '行內標籤先關閉而區塊未關閉': '<span><div></span>'.repeat(n),
            '多餘之結束標籤': '</div>'.repeat(n) + '<div>'.repeat(n),
            '結束標籤隔著表格': '<div><table><tr><td></div>'.repeat(n),
            'template內之結束標籤': '<div><template></div></template>'.repeat(n),
            'noscript': '<noscript><div>'.repeat(n),
            'template': '<template><div>'.repeat(n),
        }
        let r = Object.entries(cases).map(([k, v]) => [k, estimate(page(v)) >= n])
        let rr = Object.keys(cases).map((k) => [k, true])
        assert.strict.deepEqual(r, rr)

        //對照: 上列中走訪得到者, 實際層數確實達n(noscript、template之內容不在走訪範圍)
        let real = ['不相符之結束標籤', '行內標籤先關閉而區塊未關閉', '多餘之結束標籤', '結束標籤隔著表格'].map((k) => depthOf(cases[k]) >= n)
        assert.strict.deepEqual(real, [true, true, true, true])
    })

    it('各種關閉順序下之層數', function() {
        let n = 40
        let cases = [
            ['先關閉而後再出現之同名結束標籤', '<b></b><div></b>'.repeat(n), n],
            ['同名標籤巢狀後逐一關閉', '<div><div></div></div>'.repeat(n), 2],
            ['表格已關閉', '<div><table></table></div>'.repeat(n), 2],
            ['表格未關閉而其內之行內標籤已關閉', '<div><table><tr><td><b></b></div>'.repeat(n), 2 * n + 1],
            ['巢狀清單內之行內標籤已關閉', '<li><ul><b></b>'.repeat(n), n + 1],
            ['p內之區塊已關閉', '<p><i><div></div>'.repeat(n), 2],
            ['行內標籤關閉時其內之行內標籤隨之結束', '<b><i></b>'.repeat(n), 2],
            ['行內標籤先關閉而區塊未關閉', '<span><div></span>'.repeat(n), n + 1],
            ['同上, 結束標籤多一個', '<span><div></span></span>'.repeat(n), n + 1],
            ['li關閉時其內之區塊隨之結束', '<section><li><div></li></div><b><b>', 3],
            ['區塊關閉時其內之區塊隨之結束', '<div><section></div>'.repeat(n), 2],
            ['先關閉之行內標籤留下之位置', '<span><div></span>'.repeat(3) + '</div>'.repeat(3) + '<b>'.repeat(5), 5],
            ['svg之外之自閉寫法, 其前有已關閉者', '<b></b>' + '<x/>'.repeat(n), n],
            ['svg之外之自閉寫法, 其前有未關閉者', '<b>' + '<x/>'.repeat(n), n + 1],
            ['svg內有已關閉者', '<svg><g></g>' + '<path/>'.repeat(n), 2],
            ['svg內有已關閉之svg', '<svg><svg></svg>' + '<path/>'.repeat(n), 2],
            ['svg內有未關閉者', '<svg><g>' + '<path/>'.repeat(n), 2],
        ]
        let r = cases.map(([name, html]) => [name, estimate(html)])
        let rr = cases.map(([name, , want]) => [name, want])
        assert.strict.deepEqual(r, rr)
    })

    it('結束標籤可省略者不計層, 且使其內未關閉之標籤隨之結束', function() {
        let n = 300
        let rows = {
            '表格列(表格內)': '<table><tr><td><i>a<td><i>b</table>',
            'p': '<p>a',
            'p內未關閉之b': '<p><b>a',
            'li': '<li>a',
            'li內未關閉之i': '<li><i>a',
            'dt與dd': '<dt><i>a<dd><i>b',
            'option': '<option><i>a',
            '標題': '<h2><i>a<h3><i>b',
            'a': '<a><i>x',
        }
        let r = Object.entries(rows).map(([k, v]) => [k, estimate(v.repeat(n)) <= 3])
        let rr = Object.keys(rows).map((k) => [k, true])
        assert.strict.deepEqual(r, rr)

        let cells = {
            'td': '<tr><td><i>a<td><i>b',
            'th與td相間': '<tr><th><i>a<td><i>b',
            'tbody': '<tbody><tr><td><i>a',
        }
        r = Object.entries(cells).map(([k, v]) => [k, estimate('<table>' + v.repeat(n)) <= 3])
        rr = Object.keys(cells).map((k) => [k, true])
        assert.strict.deepEqual(r, rr)
    })

    //HTML標準: 不在表格內之td、tr等開始標籤整個略過, 其內容照常層層相套; 當成結束前一格者會把極深之頁面估成淺層
    it('不在表格內之td、th、tr、tbody、thead、tfoot略過, 不使其前未關閉之區塊結束', function() {
        let n = 40
        let r = ['td', 'th', 'tr', 'tbody', 'thead', 'tfoot'].flatMap((name) => ['div', 'section'].map((block) => {
            let body = `<${name}><${block}>x`.repeat(n)
            return [name, block, estimate(page(body)), depthOf(body)]
        }))
        let rr = r.map(([name, block]) => [name, block, n, n])
        assert.strict.deepEqual(r, rr)

        //template內之格照表格內處理; 表格外之結束標籤不影響層數
        assert.strict.equal(estimate('<template>' + '<tr><td><div>a'.repeat(n) + '</template>') <= 3, true)
        assert.strict.equal(estimate('<div>' + '<td></td>'.repeat(n) + '<p><div>'), 2)
    })

    it('註解以-->或--!>結束, <!-->與<!--->為已結束; 未關閉者直到結尾', function() {
        let cases = [
            ['<!-- a --!><div><div>', 2],
            ['<!-- a --><div>', 1],
            ['<!--><div>', 1],
            ['<!---><div>', 1],
            ['<!--!><div>--><div><div>', 2],
            ['<!--<div><div>', 0],
        ]
        let r = cases.map(([html]) => [html, estimate(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('結束標籤可省略者隔著區塊容器即不視為結束, 其內之層數照計', function() {
        let n = 40
        let r = [
            estimate('<ul><li>'.repeat(n)),
            estimate('<table><tr><td>'.repeat(n)),
            estimate('<ul><li>a</li><li><ul><li>b</ul></ul><div>'),
        ]
        let rr = [n, n, 2]
        assert.strict.deepEqual(r, rr)
    })

    //表格各列、清單各項常同時省略自己與其內區塊之結束標籤; HTML標準於下一格(項)出現時一併結束兩者
    it('格、項、按鈕與其內未關閉之區塊, 於下一個出現時一併結束', function() {
        let n = 300
        let bodies = {
            'td與center': '<table>' + '<tr><TD><CENTER>a<TD><CENTER>b'.repeat(n) + '</table>',
            'td與div': '<table>' + '<tr><td><div align=right>a<td><div>b'.repeat(n) + '</table>',
            'th與section': '<table><tbody>' + '<tr><th><section>a'.repeat(n) + '</table>',
            'tbody': '<table>' + '<tbody><tr><td><ul><li>a'.repeat(n) + '</table>',
            'li與div': '<ul>' + '<li><div>a'.repeat(n) + '</ul>',
            'li與address': '<ul>' + '<li><address><div>a'.repeat(n) + '</ul>',
            'dt、dd與div': '<dl>' + '<dt><div>a<dd><div>b'.repeat(n) + '</dl>',
            'button與div': '<button><div>a'.repeat(n),
        }
        let r = Object.entries(bodies).map(([k, v]) => [k, estimate(page(v)) <= 4, depthOf(v) <= 6])
        let rr = Object.keys(bodies).map((k) => [k, true, true])
        assert.strict.deepEqual(r, rr)
    })

    it('不得隔著之界線仍隔開: 項不隔著div與address以外之區塊結束, 格不隔著內層表格結束', function() {
        let n = 40
        let bodies = {
            'li與section': '<li><section>'.repeat(n),
            'li與巢狀清單': '<li><div><ul>'.repeat(n),
            'dd與blockquote': '<dd><blockquote><div>'.repeat(n),
            'td與內層表格': '<table><tr><td><div>'.repeat(n),
            'p與div': '<div><p><div>'.repeat(n),
        }
        let r = Object.entries(bodies).map(([k, v]) => [k, estimate(page(v)) >= n, depthOf(v) >= n])
        let rr = Object.keys(bodies).map((k) => [k, true, true])
        assert.strict.deepEqual(r, rr)
    })

    //svg、math未關閉而隨外層結束後, 其後之內容須照HTML解讀
    it('svg隨外層一併結束後, 其後之script內容不計, 自閉寫法不成立', function() {
        let n = 60
        let json = '<script type="application/json">["' + '<span>c<\\/span>'.repeat(n) + '"]</script>'
        let r = [
            estimate('<div><svg><g></div>' + json),
            estimate('<div><math></div>' + json),
            estimate('<table><tr><td><svg><td>' + json),
            estimate('<div><svg></div>' + '<x/>'.repeat(n)),
            estimate('<svg>' + '<path/>'.repeat(n) + '<svg></svg>' + '<path/>'.repeat(n)),
        ]
        let rr = [3, 2, 2, n, 2]
        assert.strict.deepEqual(r, rr)
    })

    it('svg與math內之自閉標籤不計, 離開後照計; HTML標籤於其內之自閉寫法不成立', function() {
        let n = 60
        let r = [
            estimate('<svg>' + '<path/>'.repeat(n) + '</svg>'),
            estimate('<svg/>'.repeat(n)),
            estimate('<math>' + '<mi/>'.repeat(n) + '</math>'),
            estimate('<svg></svg>' + '<x/>'.repeat(n)),
            estimate('</svg>'.repeat(3) + '<svg>' + '<g/>'.repeat(n) + '</svg>'),
            estimate('<svg><g><title></title><path/></g></svg>'),
            estimate('<svg>' + '<div/>'.repeat(n)),
            estimate('<svg><style><g/><g/></style></svg>'),
        ]
        let rr = [1, 0, 1, n, 1, 3, n + 1, 2]
        assert.strict.deepEqual(r, rr)
    })

    it('標籤名以任一種空白結束; svg內之行內標籤自閉寫法亦不成立', function() {
        let n = 60
        let r = [
            ...[' ', '\n', '\t', '\r', '\f'].map((c) => estimate(`<br${c}x>`)),
            ...[' ', '\n', '\t', '\r', '\f'].map((c) => estimate(`<i a=${c}"><b>">`)),
            estimate('<svg>' + '<b/>'.repeat(n)),
            estimate('<svg>' + '<var/>'.repeat(n)),
        ]
        let rr = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, n + 1, n + 1]
        assert.strict.deepEqual(r, rr)
    })

    //HTML標準: '<'之後為ASCII字母才是標籤
    it('標籤名首字為52個大小寫字母者皆計; 字碼相鄰之符號與數字者為文字', function() {
        let letters = 'abcdefghijklmnopqrstuvwxyz'
        letters += letters.toUpperCase()
        let r = [
            [...letters].filter((c) => estimate(`<${c}-x>`) !== 1).join(''),
            [...'@[`{09'].filter((c) => estimate(`<${c}-x>`) !== 0).join(''),
        ]
        let rr = ['', '']
        assert.strict.deepEqual(r, rr)
        assert.strict.deepEqual(letters.length, 52)
    })

    it('超過上限即停, 回傳上限加1', function() {
        let r = [estimate('<div>'.repeat(10), 10), estimate('<div>'.repeat(11), 10), estimate('<div>'.repeat(99), 10)]
        let rr = [10, 11, 11]
        assert.strict.deepEqual(r, rr)
    })

})


describe('實際層數之走訪', function() {

    let body = (html) => new JSDOM('<!DOCTYPE html><body>' + html).window.document.body

    it('直接子元素為第1層, 取最深之分支, 文字節點不計', function() {
        let cases = [
            ['', 0],
            ['text', 0],
            ['<p>a</p>', 1],
            ['<p>a</p><div><b><i>x</i></b></div><p>b</p>', 3],
            ['<div><b></b></div><div><b><i></i></b><b></b></div><div></div>', 3],
        ]
        let r = cases.map(([html]) => [html, getDomDepth(body(html), 100)])
        assert.strict.deepEqual(r, cases)
    })

    it('超過上限即停, 回傳上限加1; 無節點者為0', function() {
        let r = [getDomDepth(body(nest(5)), 5), getDomDepth(body(nest(6)), 5), getDomDepth(body(nest(50)), 5), getDomDepth(null, 5)]
        let rr = [5, 6, 6, 0]
        assert.strict.deepEqual(r, rr)
    })

    it('不走到起點之兄弟節點', function() {
        let b = body('<div id="a"><b></b></div><div><p><i><u></u></i></p></div>')
        let r = getDomDepth(b.querySelector('#a'), 100)
        let rr = 1
        assert.strict.deepEqual(r, rr)
    })

})


describe('parseArticle之巢狀上限', function() {

    this.timeout(60000)

    it('實際層數256者照常解析, 257者失敗', async function() {

        //最內層之<p>亦計一層
        let a = await parseArticle(page(nest(255, PARA)), URL_ANY, null)
        let b = await parseArticle(page(nest(256, PARA)), URL_ANY, null)
        let r = [depthOf(nest(255, PARA)), a.success, a.content?.includes('quick brown fox'), depthOf(nest(256, PARA)), b]
        let rr = [256, true, true, 257, TOO_DEEP]
        assert.strict.deepEqual(r, rr)
    })

    it('估算超過1000者於建DOM前即失敗, 1000者走到量測', async function() {

        //以耗時區分兩段: 建DOM前擋下者只作單趟掃描
        let r = []
        for (let n of [1000, 1001, 100000]) {
            r.push([estimate(page(nest(n)), 1000), await parseArticle(page(nest(n)), URL_ANY, null)])
        }
        let rr = [[1000, TOO_DEEP], [1001, TOO_DEEP], [1001, TOO_DEEP]]
        assert.strict.deepEqual(r, rr)
        let t0 = performance.now()
        await parseArticle(page('<div>'.repeat(400000)), URL_ANY, null)
        let ms = performance.now() - t0
        assert.strict.equal(ms < 1000, true, String(ms))
    })

    it('不誤判: 大量未關閉之p、li, 自閉之svg圖形, 未關閉之行內標籤於表格各列', async function() {
        let bodies = {
            '未關閉之p': PARA + '<p>a'.repeat(5000),
            '未關閉之li': PARA + '<ul>' + '<li>a'.repeat(5000) + '</ul>',
            'svg內自閉path': PARA + '<svg>' + '<path d="M0 0"/>'.repeat(5000) + '</svg>',
            '各格一個未關閉之i': PARA + '<table>' + '<tr><td><i class="x"/>a</td></tr>'.repeat(1500) + '</table>',
            '各格一個未關閉之div': PARA + '<table>' + '<tr><td><div align=right>a'.repeat(1500) + '</table>',
            '各項一個未關閉之div': PARA + '<ul>' + '<li><div>a'.repeat(1500) + '</ul>',
            '未關閉之svg隨外層結束': PARA + '<div><svg><g></div><script type="application/json">["' + '<span>c<\\/span>'.repeat(1500) + '"]</script>',
            'br與img': PARA + '<br><img src="a>b">'.repeat(5000),
        }
        let r = {}
        for (let [k, v] of Object.entries(bodies)) {
            r[k] = (await parseArticle(page(v), URL_ANY, null)).success
        }
        let rr = Object.fromEntries(Object.keys(bodies).map((k) => [k, true]))
        assert.strict.deepEqual(r, rr)
    })

    it('adapter之parse不受此限', async function() {
        let adapters = [{ id: 'own', match: () => true, parse: () => ({ success: true, title: 't', content: 'c'.repeat(60) }) }]
        let opt = { useShowLog: false, maxRetries: 0, method: 'curl', inspect: false, _fetchers: { curl: async () => ({ method: 'curl', status: 'success', html: page(nest(2000)) }) } }
        let a = await fetchWeb(URL_ANY, { ...opt, adapters })
        let b = await fetchWeb(URL_ANY, opt)
        let r = [a.status, b.status, b.reason, b.message]
        let rr = ['success', 'error', 'parse-error', 'page nesting too deep']
        assert.strict.deepEqual(r, rr)
    })

})
