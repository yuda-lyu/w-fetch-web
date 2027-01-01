import assert from 'assert'
import estimateVisibleText from '../src/estimateVisibleText.mjs'
import dropNonText from '../src/dropNonText.mjs'


describe('estimateVisibleText', function() {

    it('移除標籤後回傳可見文字', function() {
        let r = estimateVisibleText('<html><body><p>abc</p> <p>def</p></body></html>')
        let rr = 'abc def'
        assert.strict.deepEqual(r, rr)
    })

    //標籤結尾依HTML標準: 屬性值引號內之'>'不算; 引號只在等號之後才開始一個屬性值
    it('屬性值含>之標籤整個移除, 其餘屬性不成為文字', function() {
        let cases = [
            ['<body><a title="1 > 0" class="x">abc</a></body>', 'abc'],
            ['<body><a title=\'a>b>c\' id=d>abc</a>def</body>', 'abcdef'],
            ['<body><img alt="a -> b"/>abc<br data-x = ">">def</body>', 'abcdef'],
            ['<body><a title="it\'s > x">abc</a></body>', 'abc'],
            ['<body><p a"b>abc</p><p a=b"c>def</p></body>', 'abcdef'],
            ['<body><button onclick="if (a > 1 && b < 2) { go() }">abc</button></body>', 'abc'],
        ]
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('引號不成對者自該標籤起以其後第一個>為結尾, 其後文字不丟失', function() {
        let cases = [
            ['<div><a title="x>abc</a>def</div>', 'abcdef'],
            ['<div><a title="1>0">ab</a><a title=\'x>cd</a><b title="2>1">ef</b></div>', 'abcd1">ef'],
            ['<p>abc</p><a title="x', 'abc<a title="x'],
        ]
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('不是標籤之<照原方式處置', function() {
        let cases = [
            ['a<>b<c>d', 'a<>bd'],
            ['a < b > c', 'a c'],
            ['<!doctype html><?xml version="1.0"?>a', 'a'],
            ['<<b>a', 'a'],
            ['<!doctype html><a title="1>0">x</a>', 'x'], //其後之標籤仍逐一判定
            ['a<><a title="1>0">x</a>', 'a<>x'],
            ['a<b', 'a<b'],
            ['a < b', 'a < b'],
        ]
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('移除script與style內容', function() {
        let r = estimateVisibleText('<body><script>var a=1</script><style>p{color:red}</style><div>xyz</div></body>')
        let rr = 'xyz'
        assert.strict.deepEqual(r, rr)
    })

    it('僅取body內容, 不計head內文字', function() {
        let r = estimateVisibleText('<html><head><title>ttt</title></head><body><p>bbb</p></body></html>')
        let rr = 'bbb'
        assert.strict.deepEqual(r, rr)
    })

    it('內容為第一個body開標籤之後至最後一個body結束標籤; 兩者不齊或次序顛倒者視為全文', function() {
        let cases = [
            ['<body>a</body>b', 'a'],
            ['x<body class="c">a</body>b</body>c', 'ab'],
            ['<div>a</div></body>b', 'ab'],
            ['x<body>ab', 'xab'],
            ['x</body><body>a', 'xa'],
            ['a<body', 'a<body'],
            ['<body>a<script>b', 'a'],
            ['x<body></body>y', ''],
        ]
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    //註解內之<script>、<style>不算標籤; 標籤名須完整相符, 自訂元素之內容照計
    it('註解與名稱以script、style起首之自訂元素不使正文消失', function() {
        let cases = [
            ['<body><!-- load <script> later --><p>abc</p></body>', 'abc'],
            ['<body><!-- <script src="/old.js"> --><p>abc</p></body>', 'abc'],
            ['<body><!-- see <style> --><p>abc</p></body>', 'abc'],
            ['<body><style-guide><p>abc</p></style-guide></body>', 'abc'],
            ['<body><script-loader></script-loader><p>abc</p><script-block>def</script-block></body>', 'abcdef'],

            //註解提到<script>而其後有真正之script區塊
            ['<body><!-- <script> --><p>abc</p><script>var a=1</script><p>def</p></body>', 'abcdef'],

            //註解內容本身不計, 含角括號亦同
            ['<body><!-- a > b --><p>abc</p><!-- 未關閉 def</body>', 'abc'],

            //HTML標準: 此兩種寫法之註解於'>'即結束
            ['<body><!-->abc</body>', 'abc'],
            ['<body><!--->abc</body>', 'abc'],
            ['<body><!--[if !IE]><!-->abc<!--<![endif]-->def</body>', 'abcdef'],

            //script內之註解起首不算註解
            ['<body><script>"<!--"</script>abc</body>', 'abc'],

            //HTML標準: 註解亦可以'--!>'結束
            ['<body><!-- nav --!>abc</body>', 'abc'],
            ['<body><!-- nav --!>abc<!-- foot -->def</body>', 'abcdef'],

            //textarea內之註解起首不算註解
            ['<body><textarea><!-- paste embed code</textarea><p>abc</p></body>', 'abc'],
        ]
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('不佔版面之格式字元不計, 不論以字元、具名或數字實體書寫; 其間之空白收斂為一格', function() {
        let zw = String.fromCharCode(0x200b)
        let cases = [
            ['<body>' + '&zwnj;&nbsp;'.repeat(100) + '</body>', ''],
            ['<body>' + '&shy;'.repeat(100) + '</body>', ''],
            ['<body>' + '&#8203;'.repeat(100) + '</body>', ''],
            ['<body>' + zw.repeat(100) + '</body>', ''],
            ['<body>a' + zw + 'b ' + zw + ' c&lrm;</body>', 'ab c'],
            ['<body>中&#160;文 a</body>', '中 文 a'],
        ]
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('無body標籤時視為全文', function() {
        let r = estimateVisibleText('<div>abc</div>')
        let rr = 'abc'
        assert.strict.deepEqual(r, rr)
    })

    it('HTML實體與連續空白壓縮為單一空白', function() {
        let r = estimateVisibleText('<body><p>a&nbsp;b</p>   <p>c</p></body>')
        let rr = 'a b c'
        assert.strict.deepEqual(r, rr)
    })

    it('非字串回傳空字串', function() {
        let r = [
            estimateVisibleText(null),
            estimateVisibleText(undefined),
            estimateVisibleText(123),
            estimateVisibleText({}),
        ]
        let rr = ['', '', '', '']
        assert.strict.deepEqual(r, rr)
    })

})


describe('dropNonText', function() {

    it('只去除註解與script、style, 其餘原樣保留', function() {
        let cases = [
            ['', ''],
            ['a<b>c</b>', 'a<b>c</b>'],
            ['a<!--x-->b<SCRIPT src="y">z</script >c<style>p{}</style>d', 'abcd'],
            ['<!----><p>', '<p>'],
            ['a<!-- <script> --><script>x</script>b', 'ab'],
            ['a<script>"</style>"</script>b', 'ab'],
            ['a<script/>b</script>c', 'ac'],
            ['a<script>b', 'a'],
            ['a<!--b', 'a'],
            ['<scripts>a</scripts><stylex>b</stylex>', '<scripts>a</scripts><stylex>b</stylex>'],
            ['<noscript>a</noscript><title>b</title>', '<noscript>a</noscript><title>b</title>'],
            ['a<!-- b --!>c', 'ac'],
            ['a<!--!>b-->c', 'ac'],
            ['<TEXTAREA rows=2><!-- a</TEXTAREA>b<!--c-->', '<TEXTAREA rows=2><!-- a</TEXTAREA>b'],
            ['<title>a <!-- b</title>c<!--d-->', '<title>a <!-- b</title>c'],
            ['<textarea-x><!-- a -->b</textarea-x>', '<textarea-x>b</textarea-x>'],
        ]
        let r = cases.map(([html]) => [html, dropNonText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('第2參數為true時保留script, 註解與style照去', function() {
        let html = 'a<!-- b --><script>"<!-- c"</script><style>d</style><SCRIPT>e</SCRIPT>f'
        assert.strict.equal(dropNonText(html, true), 'a<script>"<!-- c"</script><SCRIPT>e</SCRIPT>f')
        assert.strict.equal(dropNonText(html), 'af')
    })

})
