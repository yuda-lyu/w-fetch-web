import assert from 'assert/strict'
import { RAW_TEXT, readTag, nextTag, rawTextEnd } from '../src/scanTags.mjs'
import estimateVisibleText from '../src/estimateVisibleText.mjs'


//標籤掃描(src/scanTags.mjs)與其使用處之<body>切取(src/estimateVisibleText.mjs)
//巢狀層數估算對各種輸入之結果見unit-nestingDepth


describe('scanTags', function() {

    it('nextTag略過註解、非標籤之<與引號內之>', function() {
        let s = 'a<1 < <!-- <x> --><!--><P title="1>0" b=\'>\'>c</P >'
        let a = nextTag(s, 0)
        let b = nextTag(s, a.end + 1)
        let r = [a.name, a.isClose, s.slice(a.start, a.end + 1), b.name, b.isClose, s.slice(b.start, b.end + 1), nextTag(s, b.end + 1)]
        let rr = ['p', false, '<P title="1>0" b=\'>\'>', 'p', true, '</P >', null]
        assert.deepEqual(r, rr)
    })

    //引號只在等號之後才開始一個屬性值, 其間可有空白; 他處之引號為一般字元
    it('nextTag之標籤結尾: 等號與引號之間可有空白, 不在等號之後之引號不成對', function() {
        let cases = ['<p title= ">">', '<p a"b>c">', '<p a=b"c>d">', '<p title=\'a">\'>', '<br/>', '<<p>', '</ p>']
        let r = cases.map((s) => {
            let t = nextTag(s, 0)
            return t && [t.name, s.slice(t.start, t.end + 1)]
        })
        let rr = [['p', '<p title= ">">'], ['p', '<p a"b>'], ['p', '<p a=b"c>'], ['p', '<p title=\'a">\'>'], ['br', '<br/>'], ['p', '<p>'], null]
        assert.deepEqual(r, rr)
    })

    it('標籤或註解未結束者回null', function() {
        let r = ['<p', '<p title="a>', '<!-- <p>', '', 'abc'].map((v) => nextTag(v, 0))
        let rr = [null, null, null, null, null]
        assert.deepEqual(r, rr)
    })

    it('readTag: 指定位置之標籤; 未結束者end為-1, 其後非字母者回null', function() {
        let r = ['<P title="1>0">', '</b >', '<p', '<a b="', '< b>', '<>', '<!-- <x> -->', '</>', '<1>'].map((v) => readTag(v, 0))
        let rr = [
            { name: 'p', isClose: false, start: 0, end: 14 },
            { name: 'b', isClose: true, start: 0, end: 4 },
            { name: 'p', isClose: false, start: 0, end: -1 },
            { name: 'a', isClose: false, start: 0, end: -1 },
            null, null, null, null, null,
        ]
        assert.deepEqual(r, rr)
    })

    it('rawTextEnd為同名結束標籤之名稱之後, 不分大小寫; 未關閉與plaintext回-1', function() {
        let s = '<script>a</scripts></SCRIPT >'
        let r = [rawTextEnd(s, 'script', 8), rawTextEnd('<title>a', 'title', 7), rawTextEnd('<plaintext></plaintext>', 'plaintext', 11), RAW_TEXT.has('noscript')]
        let rr = [s.length - 2, -1, -1, false]
        assert.deepEqual(r, rr)
    })

})


describe('estimateVisibleText: <body>之辨認', function() {

    let NAV = '選單文字'
    let doc = (before, after = '') => '<html><head>' + before + '</head><body class="a"><p>正文</p>' + after + '</body></html>'

    it('註解、script、style、textarea與屬性值內之<body>不算', function() {
        let cases = [
            doc('<!-- <body> ' + NAV + ' -->'),
            doc('<script>document.write("<body>' + NAV + '")</script>'),
            doc('<style>/* <body> ' + NAV + ' */</style>'),
            doc('<title><body>' + NAV + '</title>'),
            doc('<meta content="<body>' + NAV + '">'),
        ]
        let r = cases.map(estimateVisibleText)
        let rr = cases.map(() => '正文')
        assert.deepEqual(r, rr)
    })

    it('註解與script內之</body>不使其後之正文消失', function() {
        let cases = ['<!-- </body> -->', '<script>var a="</body>"</script>', '<a title="</body>"></a>']
        let r = cases.map((v) => estimateVisibleText('<body><p>前</p>' + v + '<p>後</p>')).map((v) => v[0] + v.at(-1))
        let rr = cases.map(() => '前後')
        assert.deepEqual(r, rr)
    })

})
