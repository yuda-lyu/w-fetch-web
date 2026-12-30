import assert from 'assert/strict'
import logText from '../src/logText.mjs'


//過程訊息之文字處理(src/logText.mjs); 各輸出站點之接線見unit-diagMask與unit-playwrightWiring


describe('logText', function() {

    it('網址只留協定、主機、埠與路徑', function() {
        let cases = [
            ['HTTP 503 https://example.com/a/b?id=7&sig=xyz#top', 'HTTP 503 https://example.com/a/b'],
            ['a http://u:pw@example.com:8080/p?x=1 b', 'a http://example.com:8080/p b'],
            ['https://example.com/a#/route/1', 'https://example.com/a'],
            ['https:example.com/a?b=1', 'https://example.com/a'],
            ['HTTPS://Example.com/A?b=1', 'https://example.com/A'],
            ['"https://example.com/a?b=1"', '"https://example.com/a"'],
            ['<https://example.com/a?b=1>', '<https://example.com/a>'],
            ['x https://a.com/1?b=1 y http://b.com/2?c=2', 'x https://a.com/1 y http://b.com/2'],
            ['https://example.com/it\'s?b=1', 'https://example.com/it\'s'],
        ]
        let r = cases.map(([v]) => logText(v))
        let rr = cases.map(([, v]) => v)
        assert.deepEqual(r, rr)
    })

    it('不含帳密、查詢參數與片段之網址, 以及一般文字照原樣', function() {
        let list = ['HTTP 503 https://example.com/a/b', 'https://example.com', 'timeout? retry #2 a@b', '']
        let r = list.map(logText)
        let rr = list
        assert.deepEqual(r, rr)
    })

    it('網址以外之憑證照樣遮罩', function() {
        let r = logText('failed: token=tk-secret1&x=1').includes('secret1')
        let rr = false
        assert.equal(r, rr)
    })

})
