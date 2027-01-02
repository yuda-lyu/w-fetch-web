import './tools/noBrowser.mjs'
import assert from 'assert'
import estimateVisibleText from '../src/estimateVisibleText.mjs'
import extractHtmlTitle from '../src/extractHtmlTitle.mjs'
import inspectHtml from '../src/inspectHtml.mjs'
import snapshotToHtml from '../src/snapshotToHtml.mjs'
import { estimateNesting } from '../src/nestingDepth.mjs'
import decodeHtml from '../src/decodeHtml.mjs'
import logText from '../src/logText.mjs'
import { defaultAdapters } from '../src/fetchWeb.mjs'


//對整份網頁內容作比對之各站點, 處理時間須與輸入長度成正比: 比對皆為同步執行, 超線性者會停住呼叫端之行程
//
//上限10秒為絕對值而非比值: 線性者於此量級至多約1.5秒(機器滿載時量得), 平方以上者以分鐘計, 兩者相差兩個數量級
//量的是本行程所用之CPU時間而非經過時間: 他程式搶占CPU時經過時間隨之變長, 線性者亦會誤判


let LIMIT_MS = 10000
let timed = (fn) => {
    let t0 = process.cpuUsage()
    fn()
    let { user, system } = process.cpuUsage(t0)
    return (user + system) / 1000
}


//單一片段重複之次數; 修前紅之證明以環境變數調低(修前之超線性者於原次數下跑不完)
let N = Number(process.env.WFETCHWEB_SCAN_REPEAT) || 400000


//各站點與其比對對象之片段
let [gelonghui, bloomberg] = defaultAdapters.map((v) => v.parse)
let URL_ANY = 'https://example.com/'
let HTML_PIECES = ['<script>', '<style>', '<', '<1', '</', '<body>', '<!--', '<!-->', '<!-- -->', '<!-- <script>', '<style-', '</body>', '<meta http-equiv="refresh" ', '<meta http-equiv="refresh" content="300;url=/a">', '<noscript>', '<noscript><meta http-equiv="refresh" content="0;url=/a">', '<title ', '<title>', '&#160;', '&shy;', ' ', '\n', '<div>', '<p ', '</script', '<svg><a/>', '<svg>', '</svg ', '="', '</p>']
let SITES = [
    ['estimateVisibleText', estimateVisibleText, HTML_PIECES],
    ['inspectHtml', inspectHtml, HTML_PIECES],
    ['extractHtmlTitle', (html) => extractHtmlTitle(html, ['Bloomberg']), [...HTML_PIECES, '<title>-', '<title> - ', '</title', '<title></titl', '<title><svg>', '<svg></svg><title>']],
    ['estimateNesting', (html) => estimateNesting(html, Infinity), [...HTML_PIECES, '<b><p>', '<i><td>', '<table><tr><td>', '</div>', '<svg>']],
    ['parseBloomberg', (html) => bloomberg(html, URL_ANY), [...HTML_PIECES, '<script id="__NEXT_DATA__" ', '<script id="__NEXT_DATA__">']],
    ['parseGelonghui', (html) => gelonghui(html, URL_ANY), [...HTML_PIECES, 'articleDetail:{', 'articleDetail:{content:"', 'content:"', '\\']],
    ['snapshotToHtml', (s) => snapshotToHtml(s, 't'), ['- paragraph: ', '- text: "', '- strong: a ', '- heading "', '  ', '\n', '"', '[level=1]', '- text: a' + ' '.repeat(3)]],

    //編碼之判定只看前64KB, 故不受長度影響; 其內之比對仍須為線性
    ['decodeHtml', (s) => decodeHtml(Buffer.from(s)), [...HTML_PIECES, '<meta ', '<meta a', '<meta charset=', '<meta charset="', '<meta charset="x">', '<meta http-equiv="content-type" content="charset=', '<?xml ', '<?xml encoding=', '<?xml encoding="', 'a=', 'a']],
    ['decodeHtml(內容型別)', (s) => decodeHtml(Buffer.from('a'), s), ['charset', 'charset=', 'charset="', 'charset = ', ' ']],
    ['logText', logText, ['http:', 'https://a/?', 'https://a/?b ', 'https://u@', '?', '#', 'token=', ' ']],
]


describe('掃描時間與輸入長度成正比', function() {

    this.timeout(300000)

    for (let [name, fn, pieces] of SITES) {
        it(`${name}: 各片段重複, CPU時間不逾上限`, function() {
            let slow = []
            for (let v of pieces) {

                //片段含多個標籤者依標籤數折減, 使各片段之標籤總數相同
                let html = v.repeat(Math.ceil(N / Math.max(1, v.split('<').length - 1)))
                let ms = timed(() => fn(html))

                if (ms > LIMIT_MS) {
                    slow.push([v, Math.round(ms)])
                }
            }
            assert.strict.deepEqual(slow, [])
        })
    }

    //逐一往外找界線者, 每個<li>都要走過全部外層
    it('巢狀估算: 外層區塊很多而其內有大量li、dd、td者亦同', function() {
        let slow = []
        for (let v of ['<li>a', '<dd>a', '<td>a', '<li><div>a', '<button>a']) {
            for (let outer of [990, 20000]) {
                let html = '<div>'.repeat(outer) + v.repeat(N * 0.75)
                let ms = timed(() => estimateNesting(html, Infinity))
                if (ms > LIMIT_MS) {
                    slow.push([v, outer, Math.round(ms)])
                }
            }
        }
        assert.strict.deepEqual(slow, [])
    })

    it('meta refresh之標籤內含大量空白者亦同', function() {
        let sp = ' '.repeat(N)
        let slow = []
        for (let v of [`content=${sp}`, `content=${sp}"${sp}x`, `content${sp}`, `content="${sp}`, `${sp}url=${'\\'.repeat(N)}`]) {
            let html = `<meta http-equiv="refresh" url=/a ${v}>`
            let ms = timed(() => inspectHtml(html))
            if (ms > LIMIT_MS) {
                slow.push([v.replace(/( |\\)+/g, '$1'), Math.round(ms)])
            }
        }
        assert.strict.deepEqual(slow, [])
    })

    it('標題文字極長而含大量<、標籤與svg者亦同, 且全部取得', function() {
        let slow = []
        for (let v of ['<', '<b>', '</b>', '</titl', '<svg>', '<title>', '<svg></svg>']) {
            let text = v.repeat(N)
            let t = ''
            let ms = timed(() => {
                t = extractHtmlTitle('<title>' + text + '</title>')
            })
            if (ms > LIMIT_MS || t !== text) {
                slow.push([v, Math.round(ms), t.length])
            }
        }
        assert.strict.deepEqual(slow, [])
    })

    it('格隆匯state內文含大量未關閉標籤者亦同', function() {
        let html = '<title>t - 格隆匯</title>articleDetail:{id:1,content:"' + 'z'.repeat(60) + '<'.repeat(N) + '"}'
        let ms = timed(() => gelonghui(html, URL_ANY))
        assert.strict.equal(ms <= LIMIT_MS, true, String(ms))
    })

    //\r與U+2028不被比對式之.接受, 使整式必然失敗: 其前之空白若與.同在一式, 失敗時逐格重試
    it('snapshot單行內含大量連續空白者亦同, 其後為\\r或U+2028者亦然', function() {
        let slow = []
        let LS = String.fromCharCode(0x2028)
        for (let v of ['strong: ', 'emphasis: ', 'text: ', 'text: "', 'paragraph: ', 'listitem: ', 'heading "', 'img "', 'option "', '']) {
            for (let tail of ['a%b', '%a\rb', `%a${LS}b`, '%"\rb', '\r%b']) {
                let ms = timed(() => snapshotToHtml('- ' + v + tail.replace('%', ' '.repeat(N)), 't'))
                if (ms > LIMIT_MS) {
                    slow.push([v, JSON.stringify(tail), Math.round(ms)])
                }
            }
        }
        assert.strict.deepEqual(slow, [])
    })

})


describe('掃描改寫後之判定', function() {

    let isRefresh = (tag) => inspectHtml('<html><head>' + tag + '</head><body><p>' + 'word '.repeat(300) + '</p></body></html>').message === 'meta refresh redirect'

    it('meta refresh: 原可命中之寫法不變, 屬性順序不拘', function() {
        let tags = [
            '<meta http-equiv="refresh" content="0;url=https://a.com/">',
            '<meta http-equiv=\'refresh\' content=\'0;url=/x\'>',
            '<meta http-equiv="refresh" content="0; URL=\'https://a.com/\'">',
            '<META HTTP-EQUIV="REFRESH" CONTENT="0;URL=https://a.com/"/>',
            '<meta name="x" http-equiv="refresh" content="5;\nurl=https://a.com/">',
            '<meta content="0;url=https://a.com/" http-equiv="refresh">',
        ]
        let r = tags.map(isRefresh)
        let rr = tags.map(() => true)
        assert.strict.deepEqual(r, rr)
    })

    it('meta refresh: 無目標、空目標、兩屬性分屬不同標籤者不命中', function() {
        let tags = [
            '<meta http-equiv="refresh" content="30">',
            '<meta http-equiv="refresh" content="0;url=">',
            '<meta http-equiv="refresh" content="0;url=\'\'">',
            '<meta http-equiv="refresh" content="0;url=\\">',
            '<meta http-equiv="refresh" content="30"><meta property="og:url" content="url=https://a.com/">',
            '<meta http-equiv="content-type" content="url=https://a.com/">',
            '<p>http-equiv="refresh" url=https://a.com/</p>',
        ]
        let r = tags.map(isRefresh)
        let rr = tags.map(() => false)
        assert.strict.deepEqual(r, rr)
    })

    it('可見文字: 實體還原後計字, 未成標籤之小於符號保留', function() {
        let cases = [
            ['<body>' + '&#160;'.repeat(100) + '</body>', ''],
            ['<body>' + '&#x4e2d;'.repeat(100) + '</body>', '中'.repeat(100)],
            ['&#x4e2d;'.repeat(3), '中中中'],
            ['<body><p>1 < 2</p></body>', '1 '],
            ['<body><p>a</p>1 < 2</body>', 'a1 < 2'],
            ['1 < 2', '1 < 2'],
            ['<body>A&amp;B &lt;b&gt; it&apos;s</body>', 'A&B <b> it\'s'],
        ].map(([html, want]) => [html, want.trim()])
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('可見文字: script與style未關閉者視為直到結尾; body取第一個開標籤至最後一個結束標籤', function() {
        let cases = [
            ['<body>a<script>b', 'a'],
            ['<body>a<style>b</body>', 'a'],
            ['<body>a<script>b</script >c</body>', 'ac'],
            ['<body>a<SCRIPT src="x">b</SCRIPT>c</body>', 'ac'],
            ['<body>a<script>b</style>c</script>d</body>', 'ad'],
            ['x<body class="k">a</body>b</body>c', 'ab'],
            ['x<body>a', 'xa'],
            ['a</body>b', 'ab'],
            ['</body><body>a', 'a'],
            ['a<body', 'a<body'],
        ]
        let r = cases.map(([html]) => [html, estimateVisibleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('Bloomberg之資料區塊: 屬性順序與引號不拘, 未關閉者視為無資料', function() {
        let data = JSON.stringify({ props: { pageProps: { story: { headline: 'H', body: { content: [{ type: 'paragraph', content: [{ value: 'z'.repeat(80) }] }] } } } } })
        let tags = [
            '<script id="__NEXT_DATA__" type="application/json">' + data + '</script>',
            '<script type="application/json" id=\'__NEXT_DATA__\' crossorigin>' + data + '</script>',
            '<script>var a=1</script><script id="__NEXT_DATA__">' + data + '</script><script>x</script>',
            '<script id="__NEXT_DATA__">' + data,
            '<script id="other">' + data + '</script>',
        ]
        let r = tags.map((v) => bloomberg(v, URL_ANY)).map((t) => [t.success, t.title || t.message])
        let rr = [[true, 'H'], [true, 'H'], [true, 'H'], [false, 'bloomberg: no __NEXT_DATA__'], [false, 'bloomberg: no __NEXT_DATA__']]
        assert.strict.deepEqual(r, rr)
    })

    it('格隆匯內文之具名與數字實體還原為原字元', function() {
        let html = '<title>t - 格隆匯</title>articleDetail:{id:1,content:"<p>A&amp;B it&#39;s&nbsp;ok&#x4e2d;</p> <b>' + 'z'.repeat(60) + '</b>"}'
        let t = gelonghui(html, URL_ANY)
        let r = [t.success, t.content.slice(0, -60)]
        let rr = [true, 'A&B it\'s ok中 ']
        assert.strict.deepEqual(r, rr)
    })

    //外層引號只在首尾同種成對時去除; 只有一側者為內文本身之引號, 照留
    it('snapshot之「角色: 文字」各式: 引號、空白與換行字元之處置', function() {
        let LS = String.fromCharCode(0x2028)
        let cases = [
            ['paragraph: a "b"', '<p>a &quot;b&quot;</p>'],
            ['paragraph:a', '<p>a</p>'],
            ['paragraph', ''],
            ['paragraph:', ''],
            ['paragraph: a\rb', ''],
            ['paragraph: \r' + LS + 'b', '<p>b</p>'],
            ['listitem:  a', '<li>a</li>'],
            ['listitem', ''],
            ['strong: "a"', '<strong>a</strong>'],
            ['strong: a"', '<strong>a&quot;</strong>'],
            ['strong: "', '<strong>&quot;</strong>'],
            ['strong: a' + LS + 'b', ''],
            ['emphasis: "a b', '<em>&quot;a b</em>'],
            ['text: ""a""', '<span>&quot;&quot;a&quot;&quot;</span>'],
            ['text:', ''],
        ]
        let r = cases.map(([line]) => [line, snapshotToHtml('- ' + line, 't').replace(/^.*<h1>t<\/h1>\n?|<\/article>.*$/gs, '')])
        assert.strict.deepEqual(r, cases)
    })

    it('snapshot之標題取第一個層級1之heading; 內文尾端空白不留', async function() {
        let r = snapshotToHtml('- strong: "a"  \n- emphasis: b\t\n- text: "c d" ', 't').replace(/^.*<h1>t<\/h1>/s, '').replaceAll('\n', '')
        let rr = '<strong>a</strong><em>b</em><span>c d</span></article></body></html>'
        assert.strict.deepEqual(r, rr)
    })

})
