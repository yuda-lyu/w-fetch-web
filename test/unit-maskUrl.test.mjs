import './tools/noBrowser.mjs'
import assert from 'assert/strict'
import http from 'http'
import wpw from 'w-playwright'
import maskUrl, { maskUrlsIn, maskUrlText } from '../src/maskUrl.mjs'
import errText from '../src/errText.mjs'
import fetchWeb from '../src/fetchWeb.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'
import fetchWebByPlaywrightHeadless from '../src/fetchWebByPlaywrightHeadless.mjs'
import fetchWebByPlaywrightHead from '../src/fetchWebByPlaywrightHead.mjs'
import fetchWebByCamofox from '../src/fetchWebByCamofox.mjs'
import useServer from './tools/useServer.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'
import leakForms from './tools/leakForms.mjs'


//失敗結果之網址去除查詢參數、片段與帳密(src/maskUrl.mjs; 規則見sgud/rule之R-DIAG-MASK): 各階與fetchWeb一致;
//查詢值與帳密於inspect、JSON、message皆查不到(原字串與百分比編碼), 主機與路徑仍可辨認。成功結果之url不變
//伺服器只綁127.0.0.1; 瀏覽器為替身


//假權杖: 含須編碼之字元; 參數名一者在憑證名稱之內(sig), 一者不在(pq)
let T1 = 'Zx9/Qm+7Lk=Wv2'
let T2 = 'Hy6Tn4Rb8Kd'
let PW = 'Vb3:Gf/8Jm'
let UK = 'Uk5Pw7Sd2Lc'
let FR = 'Fr4Gm9Ts1Qz'
let MARKS = [T1, T2, PW, UK, FR]
let QS = `sig=${encodeURIComponent(T1)}&pq=${T2}#${FR}`
let noLeak = (v, what) => assert.deepEqual(leakForms(v, MARKS), [], what)


//沒有服務之本機埠(取得後即關閉)
async function deadPort() {
    let s = http.createServer()
    await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve))
    let { port } = s.address()
    await new Promise((resolve) => s.close(resolve))
    return port
}


//以假瀏覽器執行fn: goto為假page之導航函數
let withFakeBrowser = async (goto, fn) => {
    let page = { addInitScript: async () => {}, goto, waitForTimeout: async () => {} }
    let restore = wpw.setBrowserTypeForTest({ launch: async () => ({ newPage: async () => page, close: async () => {} }) })
    try {
        return await fn()
    }
    finally {
        restore()
    }
}


describe('maskUrl', function() {

    it('只留協定、主機、埠與路徑; 沒有查詢參數、片段與帳密者原樣', function() {
        let cases = [
            ['https://u:pw@example.com:8443/a/b.html?id=7&sig=x#top', 'https://example.com:8443/a/b.html'],
            ['https://u@example.com/a', 'https://example.com/a'],
            ['http://example.com/a#b', 'http://example.com/a'],
            ['https://example.com?id=7', 'https://example.com/'],
            ['https://example.com/@user/a?b', 'https://example.com/@user/a'],
            ['https://example.com/@user/a', 'https://example.com/@user/a'],
            ['https://Example.com', 'https://Example.com'],
            ['https://example.com/中文 a', 'https://example.com/中文 a'],
            ['%', '%'],
            ['abc', 'abc'],
            ['', ''],
        ]
        assert.deepEqual(cases.map(([u]) => [u, maskUrl(u)]), cases)
    })

    it('無法解析或非http(s)而含查詢參數、片段、帳密者不輸出其內容', function() {
        let r = [maskUrl('http://h.invalid:99999/a?id=7'), maskUrl('ftp://u:pw@h.invalid/a'), maskUrl('a?id=7')]
        assert.deepEqual(r, ['(invalid-url)', 'ftp:', '(invalid-url)'])
    })

    it('maskUrlsIn: 文字內各網址分別處置, 其餘文字不變', function() {
        let r = maskUrlsIn('GET "https://u:pw@a.example/x?i=1" → http://b.example/y#z, https:c.example/w?q <http://d.example/v> i=1')
        assert.equal(r, 'GET "https://a.example/x" → http://b.example/y https://c.example/w <http://d.example/v> i=1')
    })

    it('maskUrlText: 該網址之查詢值與帳密單獨出現者亦遮蔽, 主機與路徑保留', function() {
        let url = `https://usr:${encodeURIComponent(PW)}@h.example/p/a?${QS}`
        let s = `h.example/p/a: ${T1}|${encodeURIComponent(T1)}|${T2}|${PW} at ${url}`
        assert.equal(maskUrlText(s, url), 'h.example/p/a: ***|***|***|*** at https://h.example/p/a')
        assert.equal(maskUrlText(`bad ${UK} at h.example`, `https://${UK}@h.example/a`), 'bad *** at h.example')

        //沒有帳密之網址, 其主機、埠與路徑單獨出現者保留
        assert.equal(maskUrlText(`connect h.example:8443 /p/a ${T2}`, `https://h.example:8443/p/a?v=${T2}`), 'connect h.example:8443 /p/a ***')

        //帳號: 編碼形與解碼形、無法解碼者; 有密碼者單獨之帳號不是憑證
        assert.equal(maskUrlText('a k9%40x2 k9@x2 b', 'https://k9%40x2@h.example/a'), 'a *** *** b')
        assert.equal(maskUrlText('a k9%zzx2 b', 'https://k9%zzx2@h.example/a'), 'a *** b')
        assert.equal(maskUrlText('login k9x2 rejected', 'https://k9x2:pw77@h.example/a'), 'login k9x2 rejected')
    })

    it('maskUrlText與errText未給網址者只處理文字內之網址與憑證樣式', function() {
        let r = [maskUrlText('a https://h.example/p?i=user-7 user-7'), errText(new Error('a https://h.example/p?i=user-7 user-7 token=abc12345'))]
        assert.deepEqual(r, ['a https://h.example/p user-7', 'a https://h.example/p user-7 token=***'])
    })

    it('errText: 給網址者其查詢值亦遮蔽', function() {
        assert.equal(errText(new Error('no user-7'), 'https://h.example/p?i=user-7'), 'no ***')
    })

})


describe('失敗結果之網址: 各階', function() {

    this.timeout(60000)

    let svr = useServer()
    let port = 0
    before(async function() {
        port = await deadPort()
    })

    let opt = { maxRetries: 0, timeoutMs: 5000, useShowLog: false, _lookup: async () => [{ address: '93.184.216.34', family: 4 }] }

    it('curl: 404、連線被拒、帳號與密碼、只有帳號', async function() {
        let host = () => `127.0.0.1:${svr.port}`
        let cases = [
            [`http://${host()}/nope/a.html?${QS}`, `http://${host()}/nope/a.html`, 'http-error', /404/],
            [`http://127.0.0.1:${port}/p/a.html?${QS}`, `http://127.0.0.1:${port}/p/a.html`, 'curl-error', /127\.0\.0\.1/],
            [`http://usr:${encodeURIComponent(PW)}@127.0.0.1:${port}/p/a.html?${QS}`, `http://127.0.0.1:${port}/p/a.html`, 'curl-error', /127\.0\.0\.1/],
            [`http://${UK}@127.0.0.1:${port}/p/a.html`, `http://127.0.0.1:${port}/p/a.html`, 'curl-error', /127\.0\.0\.1/],
        ]
        for (let [url, masked, reason, re] of cases) {
            for (let t of [await fetchWebByCurl(url, opt), await fetchWeb(url, { ...opt, method: 'curl' })]) {
                assert.deepEqual([t.status, t.reason, t.url], ['error', reason, masked])
                assert.match(t.message, re)
                noLeak(t, masked)
            }
        }
    })

    it('curl: 例外訊息內單獨出現之查詢值亦遮蔽', async function() {
        let _execCurl = async () => {
            throw new Error(`curl: bad value ${T2}`)
        }
        let t = await fetchWebByCurl(`http://h.example/p/a.html?${QS}`, { ...opt, _execCurl })
        assert.deepEqual([t.reason, t.url, t.message], ['curl-error', 'http://h.example/p/a.html', 'curl: bad value ***'])
        noLeak(t, 'curl')
    })

    it('curl: 成功者之url為原輸入', async function() {
        let url = svr.url('/article') + `?pq=${T2}`
        let t = await fetchWebByCurl(url, opt)
        assert.deepEqual([t.status, t.url], ['success', url])
    })

    it('Playwright兩階: 導航錯誤與HTTP狀態碼', async function() {
        let url = `https://usr:${encodeURIComponent(PW)}@h.invalid/p/a.html?${QS}`
        let boom = async () => {
            throw new Error(`page.goto: net::ERR_X at ${url} (${T1}|${T2})`)
        }
        for (let fetcher of [fetchWebByPlaywrightHeadless, fetchWebByPlaywrightHead]) {
            let a = await withFakeBrowser(boom, () => fetcher(url, opt))
            assert.deepEqual([a.status, a.reason, a.url, a.message], ['error', 'playwright-error', 'https://h.invalid/p/a.html', 'page.goto: net::ERR_X at https://h.invalid/p/a.html (***|***)'])
            noLeak(a, fetcher.name)
            let b = await withFakeBrowser(async () => ({ status: () => 404 }), () => fetcher(url, opt))
            assert.deepEqual([b.status, b.url], ['error', 'https://h.invalid/p/a.html'])
            noLeak(b, fetcher.name)
        }
    })

    it('Playwright: 瀏覽器起不來之訊息', async function() {
        let url = `https://h.invalid/p/a.html?${QS}`
        let restore = wpw.setBrowserTypeForTest({
            launch: async () => {
                throw new Error(`no browser for ${url} (${T2})`)
            },
        })
        try {
            let t = await fetchWebByPlaywrightHeadless(url, opt)
            assert.deepEqual([t.status, t.url], ['error', 'https://h.invalid/p/a.html'])
            noLeak(t)
        }
        finally {
            restore()
        }
    })

    it('無效之網址: 各階與fetchWeb一致', async function() {
        for (let url of [`ftp://usr:${encodeURIComponent(PW)}@h.invalid/a?${QS}`, `http://h.invalid:99999/a?${QS}`]) {
            for (let fetcher of [fetchWebByCurl, fetchWebByPlaywrightHeadless, fetchWebByPlaywrightHead, fetchWebByCamofox, fetchWeb]) {
                let t = await fetcher(url, opt)
                assert.deepEqual([t.status, t.reason, t.url], ['error', 'invalid-url', url.startsWith('ftp') ? 'ftp:' : '(invalid-url)'], fetcher.name)
                noLeak(t, fetcher.name)
            }
        }
    })

})


describe('失敗結果之網址: fetchWeb', function() {

    let url = `https://usr:${encodeURIComponent(PW)}@h.invalid/p/a.html?${QS}`
    let masked = 'https://h.invalid/p/a.html'
    let text = `bad ${url} (${T1}|${encodeURIComponent(T1)}|${T2})`
    let textMasked = `bad ${masked} (***|***|***)`
    let boom = () => {
        throw new Error(text)
    }
    let html = async (u) => ({ status: 'success', url: u, html: htmlArticle, httpCode: 200, method: 'curl' })
    let run = (o) => fetchWeb(url, { method: 'curl', useShowLog: false, ...o })

    it('抓取器、adapter各掛點之例外: url、message與attempts', async function() {
        let cases = [
            [{ _fetchers: { curl: boom } }, `curl error: ${textMasked}`],
            [{ _fetchers: { curl: html }, adapters: [{ id: 'a', match: boom, parse: () => ({}) }] }, `adapter a match error: ${textMasked}`],
            [{ _fetchers: { curl: html }, adapters: [{ id: 'a', match: /h\.invalid/, parse: boom }] }, `adapter a parse error: ${textMasked}`],
            [{ _fetchers: { curl: html }, adapters: [{ id: 'a', match: /h\.invalid/, fallback: false, fetch: boom }] }, `adapter a fetch error: ${textMasked}`],
        ]
        for (let [o, message] of cases) {
            let t = await run(o)
            assert.deepEqual([t.status, t.url, t.message], ['error', masked, message])
            noLeak(t, message)
        }
    })

    it('階梯耗盡: 各階紀錄亦同', async function() {
        let fail = async (u) => {
            throw new Error(`no ${u} ${T2}`)
        }
        let t = await fetchWeb(url, { useShowLog: false, _fetchers: { curl: fail, playwrightHeadless: fail, playwrightHead: fail, camofox: fail } })
        assert.deepEqual([t.status, t.url, t.attempts.length], ['error', masked, 4])
        assert.equal(t.attempts.every((v) => v.message.endsWith(`no ${masked} ***`)), true, JSON.stringify(t.attempts))
        noLeak(t)
    })

    it('成功者之url與finalUrl不變', async function() {
        let finalUrl = `https://f.invalid/z?pq=${T2}`
        let t = await run({ _fetchers: { curl: async (u) => ({ ...await html(u), finalUrl }) } })
        assert.deepEqual([t.status, t.url, t.finalUrl], ['success', url, finalUrl])
    })

    //README: 認可該位址者以finalUrl || url再呼叫一次, 故兩者之一須為完整之內網網址
    it('轉址服務所帶目標之主機名指向內網者: url為去除後之目標, 另帶完整之finalUrl; 目標沒有查詢參數者不帶', async function() {
        let r = []
        for (let target of [`https://pub.invalid/a?pq=${T2}`, 'https://pub.invalid/a']) {
            let curl = async (u) => ({ status: 'error', reason: 'internal-address', message: 'x', finalUrl: u })
            let t = await fetchWeb('https://www.linkedin.com/redir/redirect?url=' + encodeURIComponent(target), { useShowLog: false, _fetchers: { curl, playwrightHeadless: curl, playwrightHead: curl, camofox: curl } })
            r.push([t.reason, t.url, t.finalUrl, (t.finalUrl || t.url) === target])
        }
        assert.deepEqual(r, [['internal-address', 'https://pub.invalid/a', `https://pub.invalid/a?pq=${T2}`, true], ['internal-address', 'https://pub.invalid/a', undefined, true]])
    })

    //失敗結果之finalUrl供呼叫端再抓一次之用(README), 故為完整網址
    it('因走到內網而擋下者: url與message去除, finalUrl為完整之內網網址', async function() {
        let finalUrl = `http://10.0.0.1/z?pq=${T2}`
        let t = await run({ _depth: 1, _fetchers: { curl: async (u) => ({ ...await html(u), finalUrl }) } })
        assert.deepEqual([t.reason, t.url, t.message, t.finalUrl], ['internal-address', masked, 'derived fetch resolved to an internal address: http://10.0.0.1/z', finalUrl])
        noLeak({ ...t, finalUrl: '' })
    })

})
