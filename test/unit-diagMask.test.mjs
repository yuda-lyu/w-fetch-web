import './tools/noBrowser.mjs'
import assert from 'assert'
import fetchWeb from '../src/fetchWeb.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'
import inspectHtml from '../src/inspectHtml.mjs'
import { fetchMsn } from '../src/fetchMsn.mjs'
import useServer from './tools/useServer.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'


//診斷輸出與對外訊息之憑證遮罩(網址帳密、token等查詢參數、curl錯誤所帶之整行命令)、
//例外值取訊息不拋錯, 以及useShowLog:false之過程訊息。
//抓取一律用本機伺服器或替身抓取器, 不連外部網站、不啟動瀏覽器; Playwright兩階之同類案例見unit-playwrightWiring


let URL_T = 'https://example.invalid/a'
let CRED = 'https://u:pw-secret1@h.invalid/p?token=tk-secret1'
let CRED_MASKED = 'https://***@h.invalid/p?token=***'

//過程訊息(console與stderr)之網址只留協定、主機、埠與路徑(src/logText.mjs)
let CRED_LOG = 'https://h.invalid/p'


let hasSecret = (s) => /secret\d/.test(String(s))
let hasSecretOrQuery = (s) => /secret\d|token/.test(String(s))


//攔截console與stderr之全部輸出
let capture = async (fn) => {
    let out = []
    let origs = { log: console.log, warn: console.warn, error: console.error }
    let origWrite = process.stderr.write
    let add = (...a) => {
        out.push(a.join(' '))
    }
    console.log = add
    console.warn = add
    console.error = add
    process.stderr.write = (s) => {
        out.push(String(s))
        return true
    }
    let r
    try {
        r = await fn()
    }
    finally {
        Object.assign(console, origs)
        process.stderr.write = origWrite
    }
    return { r, out: out.join('\n') }
}


let okResult = (url, extra = {}) => ({ status: 'success', url, html: htmlArticle, htmlLength: htmlArticle.length, contentKind: 'raw', httpCode: 200, method: 'curl', fetchedAt: 'x', attempts: 1, ...extra })


//curl抓取器一律拋出err之opt
let throwing = (err) => ({
    _fetchers: {
        curl: async () => {
            throw err
        },
    },
})


describe('例外值取訊息', function() {

    let run = (adapters, extra = {}) => fetchWeb(URL_T, { useShowLog: false, adapters, _fetchers: { curl: async () => okResult(URL_T) }, method: 'curl', ...extra })
    let thrower = () => {
        throw Object.create(null)
    }

    it('adapter.match拋出無原型物件時回adapter-error而非reject', async function() {
        let t = await run([{ id: 'a', match: thrower, parse: () => ({}) }])
        let r = [t.status, t.reason, t.message]
        let rr = ['error', 'adapter-error', 'adapter a match error: {}']
        assert.strict.deepEqual(r, rr)
    })

    it('adapter.parse拋出無原型物件時回parse-error', async function() {
        let t = await run([{ id: 'a', match: /example/, parse: thrower }])
        let r = [t.status, t.reason, t.message]
        let rr = ['error', 'parse-error', 'adapter a parse error: {}']
        assert.strict.deepEqual(r, rr)
    })

    it('adapter.fetch拋出無原型物件時回adapter-fetch-error', async function() {
        let t = await run([{ id: 'a', match: /example/, fetch: thrower }])
        let r = [t.status, t.reason, t.message]
        let rr = ['error', 'adapter-fetch-error', 'adapter a fetch error: {}']
        assert.strict.deepEqual(r, rr)
    })

    it('判識器拋出無原型物件時略過該項, inspectHtml不拋錯', async function() {
        let { r: t } = await capture(() => inspectHtml(htmlArticle, { detectors: [{ id: 'd1', type: 'captcha', message: 'x', test: thrower }] }))
        let r = t.pass
        let rr = true
        assert.strict.deepEqual(r, rr)
    })

    it('判識器之message函數拋錯時仍依test之判定擋下, 訊息用固定退路, 不reject', async function() {
        let message = () => {
            throw new Error('bad ' + CRED)
        }
        let detectors = [{ id: 'd2', type: 'captcha', message, test: () => true }]
        let { r: t, out } = await capture(() => fetchWeb(URL_T, { method: 'curl', detectors, _fetchers: { curl: async () => okResult(URL_T) } }))
        let r = [t.status, t.reason, t.message, out.includes('detector d2 message error: bad ' + CRED_LOG), hasSecretOrQuery(out)]
        let rr = ['error', 'captcha', 'detector d2 matched', true, false]
        assert.strict.deepEqual(r, rr, out)
    })

    it('訊息為空之Error以固定退路字樣取代', async function() {
        let t = await fetchMsn(URL_T, throwing(new Error('')), { id: 'AA1' })
        let r = t.message
        let rr = 'msn api: unknown error'
        assert.strict.deepEqual(r, rr)
    })

})


describe('憑證遮罩: 對外訊息', function() {

    it('curl失敗之message含整行命令, 其中之帳密與token遮罩; url欄不改', async function() {
        this.timeout(30000)
        let url = 'http://u:pw-secret1@127.0.0.1:1/a?token=tk-secret1&x=1'
        let t = await fetchWebByCurl(url, { maxRetries: 0, timeoutMs: 5000, useShowLog: false })
        let r = [t.reason, t.url, t.message.includes('Command failed'), t.message.includes('token=***&x=1'), t.message.includes('http://***@127.0.0.1:1/'), hasSecret(t.message)]
        let rr = ['curl-error', url, true, true, true, false]
        assert.strict.deepEqual(r, rr, t.message)
    })

    it('抓取器拋錯(fetchContract)之message遮罩', async function() {
        let t = await fetchWeb(URL_T, { method: 'curl', useShowLog: false, ...throwing(new Error('connect ' + CRED)) })
        let r = [t.reason, t.message]
        let rr = ['fetcher-error', 'curl error: connect ' + CRED_MASKED]
        assert.strict.deepEqual(r, rr)
    })

    it('msn內容API之抓取器拋錯時message遮罩', async function() {
        let t = await fetchMsn(URL_T, throwing(new Error('connect ' + CRED)), { id: 'AA1' })
        let r = t.message
        let rr = 'msn api: connect ' + CRED_MASKED
        assert.strict.deepEqual(r, rr)
    })

    it('adapter.match與parse之例外訊息遮罩, 過程訊息之網址不含帳密與查詢參數', async function() {
        let boom = () => {
            throw new Error('bad ' + CRED)
        }
        let fetchers = { curl: async () => okResult(URL_T) }
        let a = await capture(() => fetchWeb(URL_T, { method: 'curl', _fetchers: fetchers, adapters: [{ id: 'm', match: boom, parse: () => ({}) }] }))
        let b = await capture(() => fetchWeb(URL_T, { method: 'curl', _fetchers: fetchers, adapters: [{ id: 'p', match: /example/, parse: boom }] }))
        let r = [a.r.message, a.out.includes('adapter m match error: bad ' + CRED_LOG), hasSecretOrQuery(a.out), b.r.message, hasSecretOrQuery(b.out)]
        let rr = ['adapter m match error: bad ' + CRED_MASKED, true, false, 'adapter p parse error: bad ' + CRED_MASKED, false]
        assert.strict.deepEqual(r, rr, a.out + b.out)
    })

    it('推導網址解析至內網之message遮罩', async function() {
        let t = await fetchWeb(URL_T, { method: 'curl', useShowLog: false, _depth: 1, _fetchers: { curl: async () => okResult(URL_T, { finalUrl: 'http://127.0.0.1/x?token=tk-secret1' }) } })
        let r = [t.reason, t.message]
        let rr = ['internal-address', 'derived fetch resolved to an internal address: http://127.0.0.1/x?token=***']
        assert.strict.deepEqual(r, rr)
    })

    it('adapter自報之失敗訊息於結果保留原值, 過程訊息之網址不含帳密與查詢參數', async function() {
        let adapters = [{ id: 'a', match: /example/, fallback: false, fetch: async () => ({ status: 'error', reason: 'x', message: 'no ' + CRED }) }]
        let none = async () => ({ status: 'error', reason: 'x', message: 'ladder' })
        let { r: t, out } = await capture(() => fetchWeb(URL_T, { adapters, _fetchers: { curl: none, playwrightHeadless: none, playwrightHead: none, camofox: none } }))
        let r = [t.message, out.includes('adapter fetch failed: no ' + CRED_LOG), hasSecretOrQuery(out)]
        let rr = ['no ' + CRED, true, false]
        assert.strict.deepEqual(r, rr, out)
    })

})


describe('憑證遮罩: 過程訊息', function() {

    let svr = useServer()

    it('轉址參數提取之訊息不含目標之帳密與查詢參數', async function() {
        let fake = async (u) => okResult(u)
        let { r: t, out } = await capture(() => fetchWeb('https://www.linkedin.com/redir/redirect?url=' + encodeURIComponent(CRED), { _fetchers: { curl: fake, playwrightHeadless: fake, playwrightHead: fake, camofox: fake } }))
        let r = [t.status, out.includes('redirect param extracted → ' + CRED_LOG), hasSecretOrQuery(out)]
        let rr = ['success', true, false]
        assert.strict.deepEqual(r, rr, out)
    })

    it('轉址目標指向內網而停止之訊息不含目標之帳密與查詢參數; 結果之message照舊', async function() {
        let target = 'http://u:pw-secret1@127.0.0.1/p?token=tk-secret1&id=user-7'
        let none = async () => {
            throw new Error('fetched')
        }
        let { r: t, out } = await capture(() => fetchWeb('https://www.linkedin.com/redir/redirect?url=' + encodeURIComponent(target), { _fetchers: { curl: none, playwrightHeadless: none, playwrightHead: none, camofox: none } }))
        let r = [t.reason, t.message, out.includes('internal address: http://127.0.0.1/p — aborted'), /user-7/.test(out), hasSecretOrQuery(out)]
        let rr = ['internal-address', 'redirect target is an internal address: http://***@127.0.0.1/p?token=***&id=user-7', true, false, false]
        assert.strict.deepEqual(r, rr, out)
    })

    it('抓取器未給失敗訊息者, 過程訊息之該處留空', async function() {
        let { r: t, out } = await capture(() => fetchWeb(URL_T, { method: 'curl', _fetchers: { curl: async () => ({ status: 'error', reason: 'x' }) } }))
        let r = [t.status, out.split('\n').filter((v) => /failed: *$/.test(v)).length]
        let rr = ['error', 1]
        assert.strict.deepEqual(r, rr, out)
    })

    //名稱不在遮罩清單之參數(id)亦不得寫入
    it('curl重試退避訊息之網址只留協定、主機、埠與路徑', async function() {
        this.timeout(30000)
        let { out } = await capture(() => fetchWebByCurl(svr.url('/error500') + '?id=user-7&token=tk-secret1#top', { maxRetries: 1, baseDelayMs: 1 }))
        let r = [out.includes('HTTP 500 ' + svr.url('/error500') + '，等 1ms 後重試 (1/1)'), /user-7|#top/.test(out), hasSecretOrQuery(out)]
        let rr = [true, false, false]
        assert.strict.deepEqual(r, rr, out)
    })

    it('判識器拋錯之警告不含網址之帳密與查詢參數', async function() {
        let test = () => {
            throw new Error('lookup ' + CRED)
        }
        let { out } = await capture(() => inspectHtml(htmlArticle, { detectors: [{ id: 'd1', type: 'captcha', message: 'x', test }] }))
        let r = [out.includes('detector d1 error: lookup ' + CRED_LOG), hasSecretOrQuery(out)]
        let rr = [true, false]
        assert.strict.deepEqual(r, rr, out)
    })

})


describe('useShowLog:false之過程訊息', function() {

    let svr = useServer()

    it('curl重試退避訊息不輸出', async function() {
        this.timeout(30000)
        let { r: t, out } = await capture(() => fetchWebByCurl(svr.url('/count500'), { maxRetries: 1, useShowLog: false }))
        let r = [t.attempts, out]
        let rr = [2, '']
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWeb之整次呼叫不輸出(含抓取器之重試)', async function() {
        this.timeout(30000)
        let { r: t, out } = await capture(() => fetchWeb(svr.url('/count500'), { method: 'curl', maxRetries: 1, useShowLog: false }))
        let r = [t.attempts.length, out]
        let rr = [1, '']
        assert.strict.deepEqual(r, rr)
    })

})
