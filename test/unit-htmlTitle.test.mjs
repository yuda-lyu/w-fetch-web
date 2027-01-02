import './tools/noBrowser.mjs'
import assert from 'assert'
import { JSDOM } from 'jsdom'
import getHtmlTitleText from '../src/getHtmlTitleText.mjs'
import extractHtmlTitle from '../src/extractHtmlTitle.mjs'
import inspectHtml from '../src/inspectHtml.mjs'
import fetchWeb from '../src/fetchWeb.mjs'
import { htmlGelonghui, htmlBloomberg } from './tools/fixtures.mjs'


//<title>文字之取得與站名之剝除


let BLOOMBERG = ['Bloomberg']
let GELONGHUI = ['格隆匯', '格隆汇']
let wrap = (title) => title.startsWith('<') ? title : '<title>' + title + '</title>'


describe('標題文字', function() {

    it('帶屬性、大寫、含換行與實體之<title>皆取得還原後之文字; 無標題回空字串', function() {
        let cases = [
            ['<title>abc</title>', 'abc'],
            ['<TITLE data-rh="true" lang="en">abc</TITLE>', 'abc'],
            ['<title\nlang="en">abc</title>', 'abc'],
            ['<title>\n  a\n\t b  </title>', 'a b'],
            ['<title>A&amp;B &#39;x&#x27; &quot;y&quot;</title>', 'A&B \'x\' "y"'],
            ['<title>Just&nbsp;a&nbsp;moment...</title>', 'Just a moment...'],
            ['<title>first</title><title>second</title>', 'first'],
            ['<title>未關閉', '未關閉'],
            ['<title></title>', ''],
            ['<titlebar>abc</titlebar>', ''],
            ['<p>abc</p>', ''],
            ['', ''],
        ]
        let r = cases.map(([html]) => [html, getHtmlTitleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('註解、script、style、svg內之<title>不是頁面標題; svg以外找不到時才取svg內者', function() {
        let cases = [
            ['<!-- <title>Old</title> --><title>real</title>', 'real'],
            ['<!--><title>real</title>', 'real'],
            ['<script>var t = "<title>tpl</title>"</script><title>real</title>', 'real'],
            ['<style>/*<title>css</title>*/</style><title>real</title>', 'real'],
            ['<svg><title id="i">icon</title></svg><title>real</title>', 'real'],
            ['<svg viewBox="0 0 1 1"><g><title>icon</title></g></svg ><title data-x="1">real</title>', 'real'],
            ['<svg-icon><title>real</title></svg-icon>', 'real'],
            ['<svg><title></title></svg><title></title><p>', ''],

            //svg未關閉者連同其後之標題一併去除, 退回未去除者之第一個
            ['<svg><title>icon</title>', 'icon'],
            ['<title>real</title><svg><title>icon</title>', 'real'],
            ['<svg/><title>real</title>', 'real'],
            ['<script><title>tpl</title>', ''],
        ]
        let r = cases.map(([html]) => [html, getHtmlTitleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    //<title>之內容為純文字: '<'與標籤皆為標題文字, 註解與svg之寫法亦同。預期值另與DOM之標題比對, 不只取自本套件
    it('標題內之<與標籤文字照留, 讀到結束標籤為止', function() {
        let cases = [
            ['<title>if a < b</title>', 'if a < b'],
            ['<title>a<b</title>', 'a<b'],
            ['<title>Use <b>bold</b> text</title>', 'Use <b>bold</b> text'],
            ['<title><b>x</b></title>', '<b>x</b>'],
            ['<title>a <br/>\n b &lt;i&gt; &amp; c</title>', 'a <br/> b <i> & c'],
            ['<title>a <!-- b --> c</title>', 'a <!-- b --> c'],
            ['<title>use <script> here</title><script>var a="<title>x</title>"</script>', 'use <script> here'],
            ['<title>a </titles> b</title>', 'a </titles> b'],
            ['<title>a < b</title><title>second</title>', 'a < b'],

            //結束標籤不分大小寫, 名稱後可有空白
            ['<title>a < b</TITLE>c', 'a < b'],
            ['<title>a < b</title \n>c', 'a < b'],
            ['<title>a < b</Title\t>c</title>', 'a < b'],

            //標題文字內之<svg>不是圖形
            ['<title>how <svg> works</title>', 'how <svg> works'],
            ['<title>a <svg></svg> b</title><title>second</title>', 'a <svg></svg> b'],
            ['<svg><title>icon</title></svg><title>c <svg> < d</title>', 'c <svg> < d'],
        ]
        let r = cases.map(([html]) => [html, getHtmlTitleText(html)])
        assert.strict.deepEqual(r, cases)

        let rDom = cases.map(([html]) => [html, new JSDOM(html).window.document.title])
        assert.strict.deepEqual(rDom, cases)
    })

    it('只有svg內有標題者, 亦讀到結束標籤為止', function() {
        let cases = [
            ['<svg><title>i < j</title></svg><p>a</p>', 'i < j'],
            ['<svg><title>i < j</title></svg><svg><title>k</title></svg>', 'i < j'],
        ]
        let r = cases.map(([html]) => [html, getHtmlTitleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('沒有結束標籤者只讀到第一個<; 其間之svg不計', function() {
        let cases = [
            ['<title>未關閉<p>內文</p>', '未關閉'],
            ['<title>a</titles', 'a'],
            ['<title>a</title', 'a'],
            ['<title>a<svg><path/></svg>b<p>c', 'ab'],
            ['<svg><title>icon</title></svg><title>real<p>c', 'real'],
            ['<title>first<title>second', 'first'],
        ]
        let r = cases.map(([html]) => [html, getHtmlTitleText(html)])
        assert.strict.deepEqual(r, cases)
    })

    it('註解與svg內之挑戰頁標題不使正常頁面被判為攔阻', function() {
        let page = (head) => '<html><head>' + head + '<title>Weekly Notes</title></head><body><p>' + 'plain words here. '.repeat(40) + '</p></body></html>'
        let r = ['<!-- <title>Just a moment...</title> -->', '<svg><title id="i">Access denied icon</title></svg>'].map((v) => inspectHtml(page(v)).type)
        let rr = ['pass', 'pass']
        assert.strict.deepEqual(r, rr)
    })

    it('剝除尾端站名之對照表', function() {
        let cases = [
            ['流動性溢價的真相 - 格隆匯', GELONGHUI, '流動性溢價的真相'],
            ['流動性溢價的真相-格隆汇', GELONGHUI, '流動性溢價的真相'],
            ['流動性溢價的真相-格隆匯', GELONGHUI, '流動性溢價的真相'],
            ['COVID-19 cases rise', BLOOMBERG, 'COVID-19 cases rise'],
            ['US-China Trade Talks Resume', BLOOMBERG, 'US-China Trade Talks Resume'],
            ['US-China Trade Talks Resume - Bloomberg', BLOOMBERG, 'US-China Trade Talks Resume'],
            ['US-China Trade Talks Resume-bloomberg', BLOOMBERG, 'US-China Trade Talks Resume'],
            ['Fed Holds - BNN-Bloomberg', BLOOMBERG, 'Fed Holds'],
            ['<title data-rh="true">Fed Holds - Bloomberg', BLOOMBERG, 'Fed Holds'],
            ['A&amp;B Corp &#39;up&#39; - Bloomberg', BLOOMBERG, 'A&B Corp \'up\''],
            ['Fed\n Holds \n- Bloomberg', BLOOMBERG, 'Fed Holds'],
            ['Fed Holds | Bloomberg', BLOOMBERG, 'Fed Holds | Bloomberg'],
            ['Yields < 4% - Bloomberg', BLOOMBERG, 'Yields < 4%'],
            ['A - B - Bloomberg', BLOOMBERG, 'A - B'],
            ['- Bloomberg', BLOOMBERG, ''],
            ['', BLOOMBERG, ''],
            ['<titlebar>Fed - Bloomberg', BLOOMBERG, ''],

            //未給站名者只剝「空白-空白」
            ['Fed Holds-Bloomberg', undefined, 'Fed Holds-Bloomberg'],
            ['Fed Holds - Bloomberg', undefined, 'Fed Holds'],

            //連字號與站名之間有空白者亦剝除
            ['流動性溢價的真相- 格隆匯', GELONGHUI, '流動性溢價的真相'],
            ['Fed Holds-  Bloomberg', BLOOMBERG, 'Fed Holds'],
            ['US-China Talks- BLOOMBERG', BLOOMBERG, 'US-China Talks'],
            ['Fed Holds- Reuters', BLOOMBERG, 'Fed Holds- Reuters'],
            ['-Bloomberg', BLOOMBERG, ''],

            //站名須居尾端且前有連字號
            ['Bloomberg-Fed Holds', BLOOMBERG, 'Bloomberg-Fed Holds'],
            ['Fed Holds Bloomberg', BLOOMBERG, 'Fed Holds Bloomberg'],
        ]
        let r = cases.map(([title, siteNames]) => [title, siteNames, extractHtmlTitle(wrap(title), siteNames)])
        assert.strict.deepEqual(r, cases)
    })

    it('挑戰頁標題帶屬性或以實體書寫者, 與無屬性者同樣判為captcha', function() {
        let page = (title) => '<html><head>' + title + '</head><body><p>' + 'please wait. '.repeat(5) + '</p></body></html>'
        let titles = [
            '<title>Just a moment...</title>',
            '<title data-x="1">Just a moment...</title>',
            '<title lang="en">Access Denied</title>',
            '<title>Just&nbsp;a&nbsp;moment...</title>',
            '<title>\n Just a moment... \n</title>',
        ]
        let r = titles.map((v) => inspectHtml(page(v)).type)
        let rr = titles.map(() => 'captcha')
        assert.strict.deepEqual(r, rr)

        //對照: 一般標題不受影響
        assert.strict.equal(inspectHtml(page('<title data-x="1">Weekly Notes</title>')).type, 'pass')
    })

    it('經fetchWeb之格隆匯與Bloomberg標題', async function() {
        let run = (url, html) => fetchWeb(url, { useShowLog: false, maxRetries: 0, method: 'curl', _fetchers: { curl: async () => ({ method: 'curl', status: 'success', html }) } })
        let retitle = (html, title) => html.replace(/<title>[^<]*/, '<title data-rh="true">' + title)
        let g = await run('https://www.gelonghui.com/p/1', retitle(htmlGelonghui('articleDetail'), 'US-China之A&amp;B-格隆汇'))
        let b = await run('https://www.bloomberg.com/news/articles/2026-01-01/a', retitle(htmlBloomberg({ headline: null, body: { content: [{ type: 'paragraph', content: [{ type: 'text', value: 'z'.repeat(80) }] }] } }), 'COVID-19 A&amp;B - Bloomberg'))
        let r = [g.status, g.title, b.status, b.title]
        let rr = ['success', 'US-China之A&B', 'success', 'COVID-19 A&B']
        assert.strict.deepEqual(r, rr)
    })

})
