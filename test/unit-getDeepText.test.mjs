import assert from 'assert/strict'
import { JSDOM } from 'jsdom'
import getDeepText from '../src/getDeepText.mjs'


//穿透Shadow DOM之文字取得(src/getDeepText.mjs)
//
//函數以原始碼字串送入jsdom之視窗執行, 與page.evaluate同樣取不到模組範圍之名稱。
//被取代之部分: 瀏覽器之版面引擎(jsdom只有預設樣式表之display與white-space); 真瀏覽器之案例見api-fetchWebByPlaywrightHeadless


//以body之HTML與各元素之shadow內容執行; shadows為{選擇器: HTML}。頁面帶標題, 其文字不在body內, 任何一案皆不得取到
let run = (body, shadows = {}) => {
    let { window } = new JSDOM('<!DOCTYPE html><html><head><title>頁面標題</title></head><body>' + body + '</body></html>', { runScripts: 'outside-only' })
    for (let [sel, html] of Object.entries(shadows)) {
        window.document.querySelector(sel).attachShadow({ mode: 'open' }).innerHTML = html
    }
    return window.eval('(' + getDeepText.toString() + ')()')
}


describe('getDeepText', function() {

    it('與子元素並列之文字不遺失', function() {
        let r = run('<x-a></x-a>', { 'x-a': '<p>甲<b>乙</b>丙<a href="#">丁</a>戊</p>' })
        let rr = '甲乙丙丁戊'
        assert.equal(r, rr)
    })

    it('區塊之間換行, 行內元素之間不加分隔', function() {
        let r = run('<x-a></x-a>', { 'x-a': '<h1>標題</h1><p>一 <i>二</i></p><div><div>三</div>四<br>五</div><ul><li>六</li><li>七</li></ul>' })
        let rr = '標題\n一 二\n三\n四\n五\n六\n七'
        assert.equal(r, rr)
    })

    it('空白比照畫面收成一格, 行首與行尾不留; 不換行空白照留', function() {
        let r = run('<x-a></x-a>', { 'x-a': '\n  <p>\n  a \n\t b<b> c</b> <i> d </i>\n</p>  \n <p> e\u00a0f </p>' })
        let rr = 'a b c d\ne\u00a0f'
        assert.equal(r, rr)
    })

    it('pre之換行與空白照留; 其尾端已有換行者不再加一個', function() {
        let r = [
            run('<x-a></x-a>', { 'x-a': '<p>a</p><pre>b\n  c</pre><p>d</p>' }),
            run('<pre>a\n</pre>b<pre>c </pre><b> d</b>'),
        ]
        let rr = ['a\nb\n  c\nd', 'a\nb\nc \nd']
        assert.deepEqual(r, rr)
    })

    it('是否換行依計算樣式之display, 是否保留空白依white-space, 皆不依標籤名', function() {
        let ws = (v) => run('<p>a</p><div style="white-space:' + v + '">b\n  <b>c</b></div>d')
        let r = [
            run('a<span style="display:block">b</span>c<p style="display:contents">d</p>e<b style="display:inline-block">f</b>g<i style="display:ruby">h</i>i'),
            ...['pre', 'pre-wrap', 'pre-line', 'break-spaces', 'nowrap'].map(ws),
        ]
        let kept = 'a\nb\n  c\nd'
        let rr = ['a\nb\ncdefghi', kept, kept, kept, kept, 'a\nb c\nd']
        assert.deepEqual(r, rr)
    })

    it('表格同列各格以空白相隔, 各列換行; 格之前後為行內文字者亦相隔', function() {
        let r = [
            run('<x-a></x-a>', { 'x-a': '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>' }),
            run('c<span style="display:table-cell">d</span>e'),
        ]
        let rr = ['a b\nc d', 'c d e']
        assert.deepEqual(r, rr)
    })

    it('插槽: 放入之節點取一次且在插槽之位置; 未放入者取預設內容; 沒有對應插槽之節點不取', function() {
        let r = run(
            '<x-a><p slot="b">乙</p>甲<p slot="none">不顯示</p></x-a>',
            { 'x-a': '<h1>首</h1><slot></slot><p>中</p><slot name="b"></slot><slot name="c"><p>預設</p></slot>' }
        )
        let rr = '首\n甲\n中\n乙\n預設'
        assert.equal(r, rr)
    })

    it('巢狀之shadowRoot與層層轉放之插槽只取一次', function() {
        let { window } = new JSDOM('<!DOCTYPE html><body><x-a>文</x-a></body>', { runScripts: 'outside-only' })
        let a = window.document.querySelector('x-a').attachShadow({ mode: 'open' })
        a.innerHTML = '<x-b><slot></slot></x-b>'
        a.querySelector('x-b').attachShadow({ mode: 'open' }).innerHTML = '<p>前</p><p><slot></slot></p><p>後</p>'
        let r = window.eval('(' + getDeepText.toString() + ')()')
        let rr = '前\n文\n後'
        assert.equal(r, rr)
    })

    it('script、style、noscript與svg之內容不取; 不顯示之元素照取', function() {
        let r = run('<x-a></x-a>', { 'x-a': '<style>p{}</style><script>var a</script><noscript>n</noscript><svg><title>圖</title><text>t</text></svg><!-- c --><p hidden>藏</p><p>文</p>' })
        let rr = '藏\n文'
        assert.equal(r, rr)
    })

    it('沒有文字者回空字串', function() {
        let r = [run(''), run('<x-a> </x-a>', { 'x-a': ' <p> </p>' })]
        let rr = ['', '']
        assert.deepEqual(r, rr)
    })

    //原則: 處理時間與內容長度成正比(R-LINEAR-SCAN); 上限為絕對值, 平方以上者遠逾之
    it('大量段落之處理時間不隨已取得之長度增加', function() {
        this.timeout(60000)
        let { window } = new JSDOM('<!DOCTYPE html><body></body>', { runScripts: 'outside-only' })
        let doc = window.document
        window.getComputedStyle = () => ({ display: 'block', whiteSpace: 'normal' })
        for (let i = 0; i < 20000; i++) {
            let p = doc.createElement('p')
            p.textContent = 'x'.repeat(200)
            doc.body.append(p)
        }
        let t0 = process.cpuUsage()
        let n = window.eval('(' + getDeepText.toString() + ')()').length
        let { user, system } = process.cpuUsage(t0)
        let r = [n, (user + system) / 1000 < 10000]
        let rr = [20000 * 201 - 1, true]
        assert.deepEqual(r, rr)
    })

})
