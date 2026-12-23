import './tools/noDns.mjs'
import assert from 'assert'
import { JSDOM } from 'jsdom'
import snapshotToHtml from '../src/snapshotToHtml.mjs'
import extractPageContent from '../src/extractPageContent.mjs'
import estimateVisibleText from '../src/estimateVisibleText.mjs'
import inspectHtml from '../src/inspectHtml.mjs'
import parseGelonghui from '../src/parseGelonghui.mjs'
import { fetchMsn } from '../src/fetchMsn.mjs'


//合成HTML之符號轉義與格隆匯state字串之反轉義


//反斜線(以字元碼組字, 避免來源字面之跳脫混淆)
let BS = String.fromCharCode(92)

//五種符號與一段中文
let SYM = `a&b<c>d"e'f\`g 中文`

//wsemi htmlEncode(onlySymbols)之具名實體形式
let SYM_ENC = 'a&amp;b&lt;c&gt;d&quot;e&apos;f&grave;g 中文'


describe('合成HTML之符號轉義', function() {

    it('snapshotToHtml之內文與標題只轉義符號, 中文原樣', function() {
        let r = snapshotToHtml('- paragraph: ' + SYM, SYM)
        let rr = '<!DOCTYPE html><html><head><title>' + SYM_ENC + '</title></head>' +
            '<body><article><h1>' + SYM_ENC + '</h1>\n<p>' + SYM_ENC + '</p></article></body></html>'
        assert.strict.deepEqual(r, rr)
    })

    it('實體經HTML解析後還原為原文(Readability取到之文字不變)', function() {
        let text = `He said "yes" & 'no' with \`tick\` <b>`
        let doc = new JSDOM(snapshotToHtml('- paragraph: ' + text, 'T')).window.document
        let r = doc.querySelector('p').textContent
        let rr = text
        assert.strict.deepEqual(r, rr)
    })

    it('轉義後之撇號於可見字數估算仍計一字(不膨脹)', function() {
        let html = snapshotToHtml(`- paragraph: you're we're they're`, '')
        let r = estimateVisibleText(html)
        let rr = `you're we're they're`
        assert.strict.deepEqual(r, rr)
    })

    it('合成內容判識之可見字數不因符號轉義而改變(引號、撇號、重音符計為一字)', function() {

        //標題為轉址字樣時, 弱判準以可見字數500為閘門: 原文500字者應通過
        let page = (body) => snapshotToHtml('- paragraph: ' + body, 'Loading')
        let body = '"' + 'a'.repeat(488) + ' " ' + `'` + ' `'
        let html = page(body)
        let lenRaw = estimateVisibleText(page(body).replace(/&quot;/g, '"').replace(/&apos;/g, `'`).replace(/&grave;/g, '`')).length
        let seen = []
        let test = (c) => {
            seen.push(c.visible.length)
            return false
        }
        let detectors = [{ type: 'captcha', message: 'x', test }]
        let t = inspectHtml(html, { contentKind: 'synthesized', detectors })
        let r = [seen[0], t.type]
        let rr = [lenRaw, 'pass']
        assert.strict.deepEqual(r, rr)
    })

    it('原始文件之實體還原為原字元後計字', function() {
        let seen = []
        let test = (c) => {
            seen.push(c.visible)
            return false
        }
        inspectHtml('<html><body><p>a&quot;b</p></body></html>', { detectors: [{ type: 'captcha', message: 'x', test }] })
        let r = seen[0]
        let rr = 'a"b'
        assert.strict.deepEqual(r, rr)
    })

    it('extractPageContent之Shadow DOM合成文件只轉義符號', async function() {
        let page = {
            content: async () => '<html><body></body></html>',
            evaluate: async () => SYM + '\n' + 'z'.repeat(60),
            title: async () => SYM,
        }
        let t = await extractPageContent(page)
        let r = [t.contentKind, t.html]
        let rr = ['synthesized', '<!DOCTYPE html><html><head><title>' + SYM_ENC + '</title></head><body><article><p>' + SYM_ENC + '</p>\n<p>' + 'z'.repeat(60) + '</p></article></body></html>']
        assert.strict.deepEqual(r, rr)
    })

    it('msn重組文件之標題只轉義符號', async function() {
        let curl = async () => ({ status: 'success', html: JSON.stringify({ title: SYM, body: '<p>b</p>' }) })
        let t = await fetchMsn('https://example.invalid/a', { _fetchers: { curl } }, { id: 'AA1' })
        let r = t.html
        let rr = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + SYM_ENC + '</title></head><body><article><h1>' + SYM_ENC + '</h1><p>b</p></article></body></html>'
        assert.strict.deepEqual(r, rr)
    })

})


describe('格隆匯state字串之反轉義', function() {

    let run = (literal) => {
        let html = '<html><head><title>t - 格隆匯</title></head><body><script>window.__NUXT__={state:{' +
            'articleDetail:{id:1,content:"' + literal + 'z'.repeat(60) + '"}}}</script></body></html>'
        let t = parseGelonghui(html, 'https://www.gelonghui.com/p/1')
        return t.content.slice(0, -60)
    }

    it('反斜線反斜線n為字面之反斜線與n, 不是換行', function() {
        let r = run('C:' + BS + BS + 'new ')
        let rr = 'C:' + BS + 'new '
        assert.strict.deepEqual(r, rr)
    })

    it('反斜線反斜線u0041為字面之反斜線與u0041, 不再解碼', function() {
        let r = run('x' + BS + BS + 'u0041 ')
        let rr = 'x' + BS + 'u0041 '
        assert.strict.deepEqual(r, rr)
    })

    it('u跳脫解出之反斜線不與其後字元再組跳脫', function() {
        let r = run('x' + BS + 'u005Cn ')
        let rr = 'x' + BS + 'n '
        assert.strict.deepEqual(r, rr)
    })

    it('單一跳脫照舊: 換行、雙引號、反斜線、u碼', function() {
        let r = run('a' + BS + 'nb' + BS + '"c' + BS + BS + 'd' + BS + 'u4e2d ')
        let rr = 'a b"c' + BS + 'd中 '
        assert.strict.deepEqual(r, rr)
    })

})
