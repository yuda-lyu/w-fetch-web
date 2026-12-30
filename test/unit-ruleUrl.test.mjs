import './tools/noBrowser.mjs'
import assert from 'assert/strict'
import ruleUrl from '../src/ruleUrl.mjs'
import { requiresHeaded, requiresCamofox, requiresJsRedirect, requiresHeadless, readRedirectTarget } from '../src/routeByUrl.mjs'
import { matchMsn } from '../src/fetchMsn.mjs'
import findAdapter from '../src/findAdapter.mjs'
import fetchWeb, { defaultAdapters } from '../src/fetchWeb.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'


//站台規則之比對對象: 有效而少見之網址書寫須與一般書寫得到同一結果(src/ruleUrl.mjs)
//各書寫皆為new URL()與curl、瀏覽器所接受者


//同一網址之各種有效書寫; host與rest分開給定, 使路徑之大小寫不受影響
let variants = (host, rest) => [
    `https://${host}${rest}`,
    ` https://${host}${rest}`,
    `\n\thttps://${host}${rest} `,
    `HTTPS://${host}${rest}`,
    `https://${host.toUpperCase()}${rest}`,
    `https:${host}${rest}`,
    `https:/${host}${rest}`,
    `https://${host}:443${rest}`,
    `https://${host}.${rest}`,
    `https://u:pw@${host}${rest}`,
]


describe('ruleUrl', function() {

    it('各種有效書寫皆得到同一字串; 路徑與查詢參數之大小寫照留', function() {
        let r = variants('www.example.com', '/A/b?C=d#E').map(ruleUrl)
        let rr = r.map(() => 'https://www.example.com/A/b?C=d#E')
        assert.deepEqual(r, rr)
    })

    it('解不出網址者與非預設埠照原樣', function() {
        let list = ['abc', '', '/a/b', 'http://example.com:8080/a']
        let r = list.map(ruleUrl)
        let rr = list
        assert.deepEqual(r, rr)
    })

})


describe('站台規則對各種有效書寫一致', function() {

    //[名稱, 判定函數, 主機, 其餘]
    let RULES = [
        ['requiresHeaded', requiresHeaded, 'www.wsj.com', '/articles/a'],
        ['requiresCamofox', requiresCamofox, 'mp.weixin.qq.com', '/s/a'],
        ['requiresJsRedirect', requiresJsRedirect, 'news.google.com', '/articles/a'],
        ['requiresHeadless', requiresHeadless, 'www.msn.com', '/en-us/a'],
        ['matchMsn', (v) => matchMsn(v)?.id === 'AA2bZm9d', 'www.msn.com', '/zh-tw/news/other/x/ar-AA2bZm9d'],
        ['readRedirectTarget', (v) => readRedirectTarget(v)?.url === 'https://a.com/b', 'www.linkedin.com', '/redir/redirect?url=https%3A%2F%2Fa.com%2Fb'],
    ]
    for (let [name, fn, host, rest] of RULES) {
        it(name, function() {
            let list = variants(host, rest)
            let r = list.filter((v) => !fn(v))
            let rr = []
            assert.deepEqual(r, rr)
        })
    }

    it('內建與使用端以RegExp登記之adapter', async function() {
        let own = { id: 'own', match: /^https:\/\/www\.example\.com\/a/, parse: () => null }
        let cases = [
            ...variants('www.gelonghui.com', '/p/1').map((v) => [v, 'gelonghui']),
            ...variants('www.bloomberg.com', '/news/articles/a').map((v) => [v, 'bloomberg']),
            ...variants('www.msn.com', '/zh-tw/news/other/x/ar-AA2bZm9d').map((v) => [v, 'msn']),
            ...variants('www.example.com', '/a').map((v) => [v, 'own']),
        ]
        let r = []
        for (let [url] of cases) {
            let t = await findAdapter(url, [own, ...defaultAdapters])
            r.push([url, t.adapter?.id])
        }
        assert.deepEqual(r, cases)
    })

    it('使用端之RegExp針對原字串所寫者仍命中; 函數式match照收原字串', async function() {
        let seen = []
        let raw = { id: 'raw', match: /^HTTPS:/, parse: () => null }
        let fn = {
            id: 'fn',
            match: (u) => {
                seen.push(u)
                return false
            },
            parse: () => null,
        }
        let t = await findAdapter('HTTPS://Example.com/', [fn, raw])
        let r = [t.adapter.id, seen]
        let rr = ['raw', ['HTTPS://Example.com/']]
        assert.deepEqual(r, rr)
    })

    it('路徑或帳密內出現站台名稱者仍不命中', function() {
        let list = ['https://evil.test/https://www.wsj.com/', 'https://www.wsj.com@evil.test/', 'https://www.wsj.com:pw@evil.test/a']
        let r = list.map(requiresHeaded)
        let rr = list.map(() => false)
        assert.deepEqual(r, rr)
    })

    //被替身取代之部分: 四個抓取器(只記錄是否被呼叫)
    it('經fetchWeb: 須有頭模式之站台以大寫主機書寫時, 仍由有頭階起手', async function() {
        let used = []
        let mk = (method) => async (url) => {
            used.push(method)
            return { status: 'success', url, html: htmlArticle, contentKind: 'raw', httpCode: 200, method, attempts: 1 }
        }
        let _fetchers = { curl: mk('curl'), playwrightHeadless: mk('playwright-headless'), playwrightHead: mk('playwright-headed'), camofox: mk('camofox') }
        await fetchWeb(' https://WWW.WSJ.com/articles/a', { useShowLog: false, _fetchers })
        let r = used
        let rr = ['playwright-headed']
        assert.deepEqual(r, rr)
    })

})


describe('轉址目標之解碼次數', function() {

    let via = (value) => readRedirectTarget('https://www.linkedin.com/redir/redirect?url=' + value)?.url

    it('只解一次: 目標網址自身之百分比編碼照留', function() {
        let list = [
            'https://a.com/s?q=R%26D&x=1',
            'https://a.com/s?q=a%23b',
            'https://a.com/a%2Fb',
            'https://a.com/s?u=https%3A%2F%2Fb.com%2F%3Fc%3D1',
            'https://a.com/100%25',
        ]
        let r = list.map((v) => via(encodeURIComponent(v)))
        let rr = list
        assert.deepEqual(r, rr)
    })

    it('雙重編碼者(解一次後仍不是絕對網址)解第二次, 其後不再解', function() {
        let list = ['https://a.com/b', 'https://a.com/s?q=R%26D']
        let r = list.map((v) => via(encodeURIComponent(encodeURIComponent(v))))
        let rr = list
        assert.deepEqual(r, rr)
    })

    it('解兩次仍不是絕對網址者回第一次之結果', function() {
        let r = [via('abc%2520d'), via('%25')]
        let rr = ['abc%20d', '%']
        assert.deepEqual(r, rr)
    })

    it('雙重編碼之內網目標仍回internal', function() {
        let r = readRedirectTarget('https://www.linkedin.com/redir/redirect?url=' + encodeURIComponent(encodeURIComponent('http://127.0.0.1/a')))
        let rr = { type: 'internal', url: 'http://127.0.0.1/a' }
        assert.deepEqual(r, rr)
    })

})
