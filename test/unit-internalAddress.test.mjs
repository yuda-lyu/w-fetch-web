import './tools/noBrowser.mjs'
import assert from 'assert'
import fetchWeb from '../src/fetchWeb.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'


//fetchWeb對內網位址之處置, 與失敗結果之finalUrl、launchCode兩欄之傳遞
//
//被fake掉者: 四個抓取函數(opt._fetchers)。各抓取器自身之位址檢查見unit-addressGuard、unit-browserAddress、
//api-curlRedirect、api-camofoxAddress; 本檔驗其結果到達attempts與頂層之情形


let KEYS = ['curl', 'playwrightHeadless', 'playwrightHead', 'camofox']
let METHODS = ['curl', 'playwright-headless', 'playwright-headed', 'camofox']
let URL_T = 'https://example.com/article'
let INTERNAL = 'http://169.254.169.254/latest/?token=abc'


//四個假抓取函數: outs為{鍵:結果}, 未列者為一般失敗; counts回各函數之呼叫次數
let mk = (outs = {}) => {
    let calls = Object.fromEntries(KEYS.map((k) => [k, []]))
    let fetchers = Object.fromEntries(KEYS.map((k, i) => [k, async (url) => {
        calls[k].push(url)
        return { method: METHODS[i], ...(outs[k] || { status: 'error', reason: 'http-error', message: 'HTTP 500' }) }
    }]))
    return { fetchers, calls, counts: () => KEYS.map((k) => calls[k].length) }
}
let run = (url, m, opt = {}) => fetchWeb(url, { useShowLog: false, _fetchers: m.fetchers, ...opt })


describe('轉址服務所帶之目標為內網', function() {

    let wraps = {
        linkedin: (v) => 'https://www.linkedin.com/redir/redirect?url=' + encodeURIComponent(v),
        youtube: (v) => 'https://www.youtube.com/redirect?q=' + encodeURIComponent(v),
    }

    for (let [name, wrap] of Object.entries(wraps)) {

        it(`${name}: 直接失敗, 不發任何請求, 亦不改以原網址抓取`, async function() {
            let r = []
            for (let v of ['http://127.0.0.1/a', 'http://localhost./a?token=abc12345', 'http://[::1]/a']) {
                let m = mk()
                let t = await run(wrap(v), m)
                r.push([t.status, t.reason, t.message, t.url === wrap(v), t.attempts, 'finalUrl' in t, m.counts()])
            }
            let rr = ['http://127.0.0.1/a', 'http://localhost./a?token=***', 'http://[::1]/a']
                .map((v) => ['error', 'internal-address', 'redirect target is an internal address: ' + v, true, [], false, [0, 0, 0, 0]])
            assert.strict.deepEqual(r, rr)
        })

        it(`${name}: 解不出網址之目標仍為invalid-url; 公開目標照常抓取`, async function() {
            let m1 = mk()
            let t1 = await run(wrap('%'), m1)
            let m2 = mk({ curl: { status: 'success', html: htmlArticle } })
            let t2 = await run(wrap(URL_T), m2)
            let r = [[t1.reason, t1.url, m1.counts()], [t2.status, t2.url, m2.calls.curl]]
            let rr = [['invalid-url', '%', [0, 0, 0, 0]], ['success', URL_T, [URL_T]]]
            assert.strict.deepEqual(r, rr)
        })

    }

    it('只在auto模式提取; 指定方法者以原網址抓取', async function() {
        let m = mk({ curl: { status: 'success', html: htmlArticle } })
        let u = wraps.linkedin('http://127.0.0.1/a')
        let t = await run(u, m, { method: 'curl' })
        assert.strict.deepEqual([t.status, m.calls.curl], ['success', [u]])
    })

})


describe('抓取結果走到內網', function() {

    it('推導之抓取失敗而最終網址為內網者收攤, 不續走其餘各階, 結果不含狀態碼', async function() {
        let r = []
        for (let reason of ['http-error', 'playwright-error']) {
            let m = mk({ curl: { status: 'error', reason, message: 'HTTP 404', httpCode: 404, finalUrl: INTERNAL } })
            let t = await run(URL_T, m, { _depth: 1 })
            r.push([t.reason, t.message, t.finalUrl, JSON.stringify(t).includes('404'), t.attempts, m.counts()])
        }
        let message = 'derived fetch resolved to an internal address: http://169.254.169.254/latest/?token=***'
        let rec = { method: 'curl', status: 'blocked', type: 'empty', reason: 'internal-address', message }
        assert.strict.deepEqual(r, Array(2).fill(['internal-address', message, INTERNAL, false, [rec], [1, 0, 0, 0]]))
    })

    it('各內建階回報internal-address者即收攤, 頂層帶finalUrl, attempts該列不帶', async function() {
        let r = []
        for (let i = 0; i < KEYS.length; i++) {
            let m = mk({ [KEYS[i]]: { status: 'error', reason: 'internal-address', message: 'm', finalUrl: INTERNAL } })
            let t = await run(URL_T, m)
            r.push([t.status, t.reason, t.message, t.finalUrl, t.attempts.length, t.attempts.at(-1), m.counts()])
        }
        let rr = KEYS.map((k, i) => ['error', 'internal-address', 'm', INTERNAL, i + 1,
            { method: METHODS[i], status: 'blocked', type: 'empty', reason: 'internal-address', message: 'm' },
            KEYS.map((v, j) => j <= i ? 1 : 0)])
        assert.strict.deepEqual(r, rr)
    })

    it('finalUrl與url相同者不輸出; 其他失敗之最終網址不輸出', async function() {
        let m1 = mk({ curl: { status: 'error', reason: 'internal-address', message: 'm', finalUrl: URL_T } })
        let t1 = await run(URL_T, m1)
        let m2 = mk({ camofox: { status: 'error', reason: 'http-error', message: 'HTTP 500', finalUrl: 'https://example.com/b' } })
        let t2 = await run(URL_T, m2)
        assert.strict.deepEqual([t1.reason, 'finalUrl' in t1, t2.reason, 'finalUrl' in t2], ['internal-address', false, 'http-error', false])
    })

    it('呼叫端給定者, adapter之fetch所報之最終網址不判; 自報internal-address者依fallback', async function() {
        let mkAd = (out) => ({ id: 'x', match: () => ({ hit: true }), fetch: async () => out, parse: () => ({ success: true, title: 't', content: 'c'.repeat(80) }) })
        let m1 = mk()
        let t1 = await run(URL_T, m1, { adapters: [mkAd({ status: 'success', html: htmlArticle, finalUrl: INTERNAL })] })
        let m2 = mk({ curl: { status: 'success', html: htmlArticle } })
        let t2 = await run(URL_T, m2, { adapters: [{ ...mkAd({ status: 'error', reason: 'internal-address', message: 'm' }), fallback: true }] })
        assert.strict.deepEqual(
            [[t1.status, t1.finalUrl, m1.counts()], [t2.status, t2.attempts.map((v) => [v.status, v.reason]), m2.counts()]],
            [['success', INTERNAL, [0, 0, 0, 0]], ['success', [['failed', 'internal-address'], ['success', undefined]], [1, 0, 0, 0]]])
    })

})


describe('launchCode之傳遞', function() {

    let launch = (code) => ({ status: 'error', reason: 'playwright-error', message: 'x', launchCode: code })

    it('該階之attempts列帶出; 最後一階為此類者頂層亦帶', async function() {
        let m = mk({ playwrightHeadless: launch('E_LAUNCH'), camofox: { status: 'error', reason: 'camofox-not-found', message: 'x', launchCode: 'E_NOT_INSTALLED' } })
        let t = await run(URL_T, m)
        let r = [t.attempts.map((v) => ['launchCode' in v, v.launchCode]), t.reason, t.launchCode]
        let rr = [[[false, undefined], [true, 'E_LAUNCH'], [false, undefined], [true, 'E_NOT_INSTALLED']], 'camofox-not-found', 'E_NOT_INSTALLED']
        assert.strict.deepEqual(r, rr)
    })

    it('最後一階非啟動問題者頂層無此鍵; 皆無啟動問題者各列亦無', async function() {
        let a = await run(URL_T, mk({ playwrightHeadless: launch('E_ENV') }))
        let b = await run(URL_T, mk())
        let r = [a.attempts[1].launchCode, 'launchCode' in a, 'launchCode' in b, b.attempts.some((v) => 'launchCode' in v)]
        assert.strict.deepEqual(r, ['E_ENV', false, false, false])
    })

    it('指定方法之單階失敗者頂層帶出', async function() {
        let t = await run(URL_T, mk({ playwrightHead: launch('E_LAUNCH_TIMEOUT') }), { method: 'playwright-headed' })
        assert.strict.deepEqual([t.reason, t.launchCode, t.attempts[0].launchCode], ['playwright-error', 'E_LAUNCH_TIMEOUT', 'E_LAUNCH_TIMEOUT'])
    })

    it('adapter之fetch自報者不採用', async function() {
        let ad = { id: 'x', match: () => ({ hit: true }), fetch: async () => launch('E_ENV'), fallback: false }
        let t = await run(URL_T, mk(), { adapters: [ad] })
        assert.strict.deepEqual([t.reason, t.adapterId, 'launchCode' in t, 'launchCode' in t.attempts[0]], ['playwright-error', 'x', false, false])
    })

})
