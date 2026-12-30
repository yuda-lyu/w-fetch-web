import './tools/noBrowser.mjs'
import assert from 'assert'
import { checkFetched, runFetchSafely } from '../src/fetchContract.mjs'
import { adapt } from '../src/finalizeResult.mjs'
import fetchWeb from '../src/fetchWeb.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'
import { throwingGetter, flipGetter, countingGetter } from './tools/hostile.mjs'


//抓取端之契約(fetchContract)之單元測試。
//端到端(經fetchWeb與runPlan)之行為另見unit-hookNoReject.test.mjs之「掛點回傳值」組。
//
//被fake掉者: 無(checkFetched與runFetchSafely為真實程式); 「抓取函數」為本檔自訂之假函數,
//其回傳值(含取值器拋錯之物件)模擬使用端之opt._fetchers或adapter.fetch之回傳。
//註: 回傳值可能為取值器物件者, 斷言只比對runFetchSafely回傳之一般物件


let PRE = 'curl '
let REASON = 'fetcher-error'
let HTML = '<p>' + 'x'.repeat(20) + '</p>'


//以假抓取函數跑runFetchSafely; 先斷言未reject(固定訊息)
let run = async (fn) => {
    let t = null
    let rejected = false
    try {
        t = await runFetchSafely(fn, 'https://probe.invalid/a', { k: 1 }, REASON, PRE)
    }
    catch {
        rejected = true
    }
    assert.ok(!rejected, 'runFetchSafely rejected')
    return t
}


describe('checkFetched', function() {

    it('非物件之回傳值: 回error與invalid result之訊息', function() {
        let r = [null, undefined, 'oops', 5].map((v) => checkFetched(v, REASON, PRE))
        let rr = Array(4).fill({ status: 'error', reason: REASON, message: 'curl returned invalid result' })
        assert.strict.deepEqual(r, rr)
    })

    it('已撤銷之Proxy(任何讀取皆拋錯): 視為非物件, 回invalid result且不拋錯', function() {
        let { proxy, revoke } = Proxy.revocable({}, {})
        revoke()
        let r = checkFetched(proxy, REASON, PRE)
        let rr = { status: 'error', reason: REASON, message: 'curl returned invalid result' }
        assert.strict.deepEqual(r, rr)
    })

    it('自稱成功卻無非空html字串: 回error與success without html之訊息', function() {
        let r = [undefined, null, '', 5, {}].map((v) => checkFetched({ status: 'success', html: v }, REASON, PRE))
        let rr = Array(5).fill({ status: 'error', reason: REASON, message: 'curl returned success without html string' })
        assert.strict.deepEqual(r, rr)
    })

    it('成功且html為非空字串: 合契約回null', function() {
        let r = checkFetched({ status: 'success', html: HTML }, REASON, PRE)
        let rr = null
        assert.strict.deepEqual(r, rr)
    })

    it('自稱失敗或skip者不檢核(其形狀由既有之summarizeFail處置): 回null', function() {
        let r = [
            checkFetched({ status: 'error', reason: 'x' }, REASON, PRE),
            checkFetched({ status: 'skip' }, REASON, PRE),
        ]
        let rr = [null, null]
        assert.strict.deepEqual(r, rr)
    })

    //README〈站台註冊〉: fetch之回傳不合契約者回adapter-fetch-error而停止
    it('status非success、error、skip者(含缺漏、大小寫不同與非字串): 回error與invalid status之訊息', function() {
        let r = [{}, { html: HTML }, { status: 'ok', html: HTML }, { status: 'Success', html: HTML }, { status: '', html: HTML }, { status: true, html: HTML }, { status: null }]
            .map((v) => checkFetched(v, REASON, PRE))
        let rr = Array(7).fill({ status: 'error', reason: REASON, message: 'curl returned invalid status' })
        assert.strict.deepEqual(r, rr)
    })

})


describe('status不合契約時之後續', function() {

    //被替身取代之部分: 四個抓取器(只計次, 皆回可解析之頁面)
    let runWeb = async (fetched, extra = {}) => {
        let used = []
        let mk = (method) => async (url) => {
            used.push(method)
            return { status: 'success', url, html: htmlArticle, contentKind: 'raw', httpCode: 200, method, attempts: 1 }
        }
        let _fetchers = { curl: mk('curl'), playwrightHeadless: mk('playwright-headless'), playwrightHead: mk('playwright-headed'), camofox: mk('camofox') }
        let adapters = [{ id: 'a', match: /example/, fetch: async () => fetched, ...extra }]
        let t = await fetchWeb('https://example.invalid/a', { adapters, useShowLog: false, _fetchers })
        return [t.status, t.reason, t.message, used]
    }

    it('adapter之fetch: 回adapter-fetch-error而停止, 不論fallback為何皆不改用爬蟲', async function() {
        let r = [
            await runWeb({ html: htmlArticle }),
            await runWeb({ status: 'ok', html: htmlArticle }, { fallback: true }),
            await runWeb({ status: 'ok', html: htmlArticle }, { fallback: false }),
        ]
        let rr = Array(3).fill(['error', 'adapter-fetch-error', 'adapter a fetch returned invalid status', []])
        assert.strict.deepEqual(r, rr)
    })

    it('對照: skip改用爬蟲, error依fallback', async function() {
        let r = [
            await runWeb({ status: 'skip' }),
            await runWeb({ status: 'error', reason: 'x', message: 'm' }),
            await runWeb({ status: 'error', reason: 'x', message: 'm' }, { fallback: false }),
        ].map((v) => [v[0], v[3]])
        let rr = [['success', ['curl']], ['success', ['curl']], ['error', []]]
        assert.strict.deepEqual(r, rr)
    })

    it('抓取器: 該階記為失敗並續行下一階', async function() {
        let ok = async (url) => ({ status: 'success', url, html: htmlArticle, contentKind: 'raw', httpCode: 200, method: 'playwright-headless', attempts: 1 })
        let t = await fetchWeb('https://example.invalid/a', { useShowLog: false, _fetchers: { curl: async () => ({ html: htmlArticle }), playwrightHeadless: ok } })
        let r = [t.status, t.method, t.attempts.map((v) => [v.status, v.reason, v.message])[0]]
        let rr = ['success', 'playwright-headless', ['failed', 'fetcher-error', 'curl returned invalid status']]
        assert.strict.deepEqual(r, rr)
    })

})


describe('runFetchSafely: 錯誤邊界', function() {

    it('抓取函數以(url, opt)呼叫, 成功時回傳其結果', async function() {
        let got = null
        let t = await run(async (u, o) => {
            got = [u, o]
            return { status: 'success', html: HTML }
        })
        let r = [got, t.status, t.html]
        let rr = [['https://probe.invalid/a', { k: 1 }], 'success', HTML]
        assert.strict.deepEqual(r, rr)
    })

    it('同步拋錯與async reject皆轉為結構化失敗, 不reject', async function() {
        let t1 = await run(() => {
            throw new Error('sync boom')
        })
        let t2 = await run(async () => {
            throw new Error('async boom')
        })
        let r = [t1, t2]
        let rr = [
            { status: 'error', reason: REASON, message: 'curl error: sync boom' },
            { status: 'error', reason: REASON, message: 'curl error: async boom' },
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('回傳非物件: 轉為invalid result之失敗', async function() {
        let r = []
        for (let v of [null, undefined, 'oops', 5]) {
            r.push(await run(async () => v))
        }
        let rr = Array(4).fill({ status: 'error', reason: REASON, message: 'curl returned invalid result' })
        assert.strict.deepEqual(r, rr)
    })

    it('成功卻無html: 轉為success without html之失敗', async function() {
        let t = await run(async () => ({ status: 'success', html: '' }))
        let r = t
        let rr = { status: 'error', reason: REASON, message: 'curl returned success without html string' }
        assert.strict.deepEqual(r, rr)
    })

    //await回傳值時引擎會讀其then, 已撤銷之Proxy於此即拋錯, 故走拋錯之邊界(訊息為引擎之固定文字, 前綴為本模組所加)
    it('回傳已撤銷之Proxy(async或同步函數皆然): 轉為結構化失敗, 不reject', async function() {
        let { proxy, revoke } = Proxy.revocable({}, {})
        revoke()
        let t1 = await run(async () => proxy)
        let t2 = await run(() => proxy)
        let r = [t1, t2].map((t) => [t.status, t.reason, t.message.startsWith('curl error: ')])
        let rr = Array(2).fill(['error', REASON, true])
        assert.strict.deepEqual(r, rr)
    })

})


describe('runFetchSafely: 回傳值之欄位讀成一般物件(讀取契約)', function() {

    it('成功: 只含status、html、method、snapshot、contentKind、finalUrl、httpCode七欄(他欄不帶出)', async function() {
        let t = await run(async () => ({
            status: 'success',
            html: HTML,
            method: 'curl',
            snapshot: 's',
            contentKind: 'raw',
            finalUrl: 'https://probe.invalid/b',
            httpCode: 203,
            url: 'u',
            htmlLength: 1,
            attempts: 2,
            extra: 'x',
        }))
        let r = t
        let rr = {
            status: 'success',
            html: HTML,
            method: 'curl',
            snapshot: 's',
            contentKind: 'raw',
            finalUrl: 'https://probe.invalid/b',
            httpCode: 203,
        }
        assert.strict.deepEqual(r, rr)
    })

    it('skip: 只含status', async function() {
        let t = await run(async () => ({ status: 'skip', reason: 'r', message: 'm', html: HTML }))
        let r = t
        let rr = { status: 'skip' }
        assert.strict.deepEqual(r, rr)
    })

    it('失敗: 只含status、reason、method、message、finalUrl、launchCode六欄', async function() {
        let r = [
            await run(async () => ({ status: 'error', reason: 'rs', method: 'curl', message: 'ms', html: HTML, httpCode: 500 })),
            await run(async () => ({ status: 'error', reason: 'rs', method: 'curl', message: 'ms', finalUrl: 'https://probe.invalid/b', launchCode: 'E_ENV', extra: 'x' })),
        ]
        let rr = [
            { status: 'error', reason: 'rs', method: 'curl', message: 'ms', finalUrl: undefined, launchCode: undefined },
            { status: 'error', reason: 'rs', method: 'curl', message: 'ms', finalUrl: 'https://probe.invalid/b', launchCode: 'E_ENV' },
        ]
        assert.strict.deepEqual(r, rr)
    })

    for (let key of ['status', 'html', 'method', 'snapshot', 'contentKind', 'finalUrl', 'httpCode']) {
        it(`成功路徑之${key}取值器拋錯: 轉為unreadable result之失敗`, async function() {
            let o = throwingGetter({ status: 'success', html: HTML, method: 'curl' }, key)
            let t = await run(async () => o)
            let r = t
            let rr = { status: 'error', reason: REASON, message: 'curl returned unreadable result' }
            assert.strict.deepEqual(r, rr)
        })
    }

    for (let key of ['reason', 'method', 'message', 'finalUrl', 'launchCode']) {
        it(`失敗路徑之${key}取值器拋錯: 轉為unreadable result之失敗`, async function() {
            let o = throwingGetter({ status: 'error', reason: 'rs', method: 'curl', message: 'ms' }, key)
            let t = await run(async () => o)
            let r = t
            let rr = { status: 'error', reason: REASON, message: 'curl returned unreadable result' }
            assert.strict.deepEqual(r, rr)
        })
    }

    it('不讀該分支用不到之欄位: 成功結果上拋錯之reason/message/url取值器不被觸發', async function() {
        let o = { status: 'success', html: HTML }
        throwingGetter(o, 'reason')
        throwingGetter(o, 'message')
        throwingGetter(o, 'url')
        let t = await run(async () => o)
        let r = [t.status, t.html]
        let rr = ['success', HTML]
        assert.strict.deepEqual(r, rr)
    })

    it('skip結果上拋錯之html/message取值器不被觸發', async function() {
        let o = { status: 'skip' }
        throwingGetter(o, 'html')
        throwingGetter(o, 'message')
        let t = await run(async () => o)
        let r = t
        let rr = { status: 'skip' }
        assert.strict.deepEqual(r, rr)
    })

    it('成功路徑之各欄恰讀一次(status、html、method、snapshot、contentKind、finalUrl、httpCode)', async function() {
        let o = {}
        let cs = [
            countingGetter(o, 'status', 'success'),
            countingGetter(o, 'html', HTML),
            countingGetter(o, 'method', 'curl'),
            countingGetter(o, 'snapshot', 's'),
            countingGetter(o, 'contentKind', 'raw'),
            countingGetter(o, 'finalUrl', 'https://probe.invalid/b'),
            countingGetter(o, 'httpCode', 200),
        ]
        await run(async () => o)
        let r = cs.map((c) => c.count())
        let rr = [1, 1, 1, 1, 1, 1, 1]
        assert.strict.deepEqual(r, rr)
    })

    it('失敗路徑之各欄恰讀一次(status、reason、method、message)', async function() {
        let o = {}
        let cs = [
            countingGetter(o, 'status', 'error'),
            countingGetter(o, 'reason', 'rs'),
            countingGetter(o, 'method', 'curl'),
            countingGetter(o, 'message', 'ms'),
        ]
        await run(async () => o)
        let r = cs.map((c) => c.count())
        let rr = [1, 1, 1, 1]
        assert.strict.deepEqual(r, rr)
    })

    it('第二次讀取會拋錯之取值器: 依第一次讀到之值為準(html與status)', async function() {
        let o = {}
        flipGetter(o, 'status', 'success', () => {
            throw new Error('second read')
        })
        flipGetter(o, 'html', HTML, () => {
            throw new Error('second read')
        })
        let t = await run(async () => o)
        let r = [t.status, t.html]
        let rr = ['success', HTML]
        assert.strict.deepEqual(r, rr)
    })

    it('回傳後使用端改寫原物件, 已回傳之結果不變(結果為一般物件而非原物件)', async function() {
        let o = { status: 'success', html: HTML, httpCode: 200 }
        let t = await run(async () => o)
        o.html = 'changed'
        o.httpCode = 500
        let r = [t !== o, t.html, t.httpCode]
        let rr = [true, HTML, 200]
        assert.strict.deepEqual(r, rr)
    })

})


describe('runFetchSafely: 失敗結果之message一律為字串或未給', function() {

    let failWith = async (message) => {
        let t = await run(async () => ({ status: 'error', reason: 'rs', message }))
        return t
    }

    it('字串、undefined、null原樣保留', async function() {
        let r = []
        for (let v of ['ms', '', undefined, null]) {
            r.push((await failWith(v)).message)
        }
        let rr = ['ms', '', undefined, null]
        assert.strict.deepEqual(r, rr)
    })

    it('數字與Symbol轉為字串', async function() {
        let r = [(await failWith(42)).message, (await failWith(Symbol('m'))).message]
        let rr = ['42', 'Symbol(m)']
        assert.strict.deepEqual(r, rr)
    })

    it('其餘(無原型物件、一般物件、布林、函數)改為固定詞彙, 不拋錯', async function() {
        let nullProto = Object.create(null)
        let r = []
        for (let v of [nullProto, { a: 1 }, true, () => 1]) {
            r.push((await failWith(v)).message)
        }
        let rr = Array(4).fill(PRE + 'returned non-string message')
        assert.strict.deepEqual(r, rr)
    })

    it('成功結果不處置message(只處置失敗)', async function() {
        let t = await run(async () => ({ status: 'success', html: HTML, message: 5 }))
        let r = Object.prototype.hasOwnProperty.call(t, 'message')
        let rr = false
        assert.strict.deepEqual(r, rr)
    })

})


//runFetchSafely回傳之快照交由adapt投影為內部結構(下游唯一入口); 欄位須全數列入白名單, 否則於此被靜默丟棄
describe('adapt: 抓取結果投影為內部結構', function() {

    it('成功: html、method、snapshot、contentKind、finalUrl、httpCode皆帶出(他欄不帶出)', function() {
        let r = adapt({
            status: 'success',
            html: HTML,
            method: 'curl',
            snapshot: 's',
            contentKind: 'synthesized',
            finalUrl: 'https://probe.invalid/b',
            httpCode: 203,
            extra: 'x',
        })
        let rr = {
            success: true,
            html: HTML,
            method: 'curl',
            snapshot: 's',
            contentKind: 'synthesized',
            finalUrl: 'https://probe.invalid/b',
            httpCode: 203,
        }
        assert.strict.deepEqual(r, rr)
    })

    it('失敗: success為false, 未給reason時為unknown, method、message、finalUrl、launchCode帶出', function() {
        let r = [
            adapt({ status: 'error', reason: 'rs', method: 'curl', message: 'ms', finalUrl: 'https://probe.invalid/b', launchCode: 'E_ENV', extra: 'x' }),
            adapt({ status: 'error', method: 'curl', message: 'ms' }),
        ]
        let rr = [
            { success: false, method: 'curl', reason: 'rs', message: 'ms', finalUrl: 'https://probe.invalid/b', launchCode: 'E_ENV' },
            { success: false, method: 'curl', reason: 'unknown', message: 'ms', finalUrl: undefined, launchCode: undefined },
        ]
        assert.strict.deepEqual(r, rr)
    })

})
