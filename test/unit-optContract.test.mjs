import './tools/noBrowser.mjs'
import assert from 'assert'
import * as getOpt from '../src/getOpt.mjs'
import fetcherOf from '../src/fetcherSeam.mjs'
import fetchWeb from '../src/fetchWeb.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'
import fetchWebByPlaywrightHeadless from '../src/fetchWebByPlaywrightHeadless.mjs'
import inspectHtml from '../src/inspectHtml.mjs'
import getUrlErrorResult from '../src/getUrlErrorResult.mjs'
import useServer from './tools/useServer.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'


//opt之讀取契約(getOptReader: 一般物件、只讀自有屬性、讀取拋錯視為未給)與「公開函數不reject」之入口行為。
//抓取一律以opt._fetchers替身或本機測試伺服器進行, 不連外部網站、不啟動瀏覽器


let URL_T = 'https://example.invalid/a'


//回傳成功文章頁之替身抓取器, 並記錄收到之opt
let mkFake = (method, seen) => async (url, opt) => {
    seen.push({ url, opt })
    return { status: 'success', url, html: htmlArticle, htmlLength: htmlArticle.length, contentKind: 'raw', httpCode: 200, method, fetchedAt: 'x', attempts: 1 }
}


//讀取即拋錯之自有可列舉屬性
let withThrowing = (base, key) => {
    Object.defineProperty(base, key, {
        enumerable: true,
        get() {
            throw new Error('getter boom ' + key)
        },
    })
    return base
}


describe('網址非字串時之結果(cstr)', function() {

    it('Object.create(null)不使fetchWeb reject, url欄為空字串', async function() {
        let t = await fetchWeb(Object.create(null), { useShowLog: false })
        let r = [t.status, t.reason, t.url]
        let rr = ['error', 'invalid-url', '']
        assert.strict.deepEqual(r, rr)
    })

    it('數字轉為字串, 其餘非字串值之url欄為空字串', function() {
        let r = [null, undefined, true, {}, [], 123].map((v) => getUrlErrorResult(v, 'curl', 'now').url)
        let rr = ['', '', '', '', '', '123']
        assert.strict.deepEqual(r, rr)
    })

})


describe('opt之收拒', function() {

    it('十六進位寫法之數字字串視為未給', function() {
        let r = [getOpt.getOptPInt({ v: '0x10' }, 'v', 99), getOpt.getOptP0Int({ v: '0b11' }, 'v', 5)]
        let rr = [99, 5]
        assert.strict.deepEqual(r, rr)
    })

    it('埠號只收1至65535之整數', function() {
        assert.strictEqual(typeof getOpt.getOptPort, 'function')
        let r = [1, 65535, '19377', 0, 65536, 70000, -1, 1.5].map((v) => getOpt.getOptPort({ v }, 'v', 7))
        let rr = [1, 65535, 19377, 7, 7, 7, 7, 7]
        assert.strict.deepEqual(r, rr)
    })

    it('只讀一般物件之自有屬性: 類別實例、繼承鍵與包裝物件視為未給', function() {
        class Opt {
            constructor() {
                this.v = 'x'
            }
        }
        let r = [
            getOpt.getOptStr(new Opt(), 'v', 'd'),
            getOpt.getOptStr(Object.create({ v: 'x' }), 'v', 'd'),
            getOpt.getOptStr(Object.assign(Object.create(null), { v: 'x' }), 'v', 'd'),
            getOpt.getOptBool({ v: Object(false) }, 'v', true), //布林之包裝物件
            getOpt.getOptPInt({ v: Object(3) }, 'v', 99), //數字之包裝物件
        ]
        let rr = ['d', 'd', 'x', true, 99]
        assert.strict.deepEqual(r, rr)
    })

    it('讀取拋錯之鍵取預設, 不拋錯', function() {
        let r = [
            getOpt.getOptBool(withThrowing({}, 'v'), 'v', true),
            getOpt.getOptPInt(withThrowing({}, 'v'), 'v', 99),
            getOpt.getOptStr(withThrowing({}, 'v'), 'v', 'd'),
            getOpt.getOptArr(withThrowing({}, 'v'), 'v', ['d']),
        ]
        let rr = [true, 99, 'd', ['d']]
        assert.strict.deepEqual(r, rr)
    })

    it('opt.debug為true時以固定詞彙警告, 不帶傳入之值', function() {
        let msgs = []
        getOpt.getOptPInt({ v: 'SECRET-VALUE', debug: true, funLog: (m) => msgs.push(m) }, 'v', 99)
        let r = [msgs.length, msgs[0]?.startsWith('[w-fetch-web] invalid opt.v:'), msgs.some((m) => m.includes('SECRET-VALUE'))]
        let rr = [1, true, false]
        assert.strict.deepEqual(r, rr)
    })

})


describe('讀取拋錯之opt不使公開函數reject', function() {

    let svr = useServer()

    it('fetchWeb自身讀取之鍵', async function() {
        let seen = []
        let opt = withThrowing({ method: 'curl', useShowLog: false, _fetchers: { curl: mkFake('curl', seen) } }, 'parse')
        let t = await fetchWeb(URL_T, opt)
        let r = [t.status, seen.length]
        let rr = ['success', 1]
        assert.strict.deepEqual(r, rr)
    })

    it('轉址參數提取後以複本重走流程(_depth), 讀取拋錯之鍵於下層視為未給, 其餘字串鍵照傳而符號鍵不傳', async function() {
        let seen = []
        let sym = Symbol('k')
        let fs = { curl: mkFake('curl', seen), playwrightHeadless: mkFake('playwright-headless', seen), playwrightHead: mkFake('playwright-headed', seen), camofox: mkFake('camofox', seen) }
        let opt = withThrowing({ useShowLog: false, _fetchers: fs, myKey: 'mine', [sym]: 'sv' }, 'userAgent')
        let t = await fetchWeb('https://www.linkedin.com/redir/redirect?url=' + encodeURIComponent(URL_T), opt)
        let o = seen[0]?.opt || {}
        let r = [t.status, seen[0]?.url, o.myKey, o[sym], o._depth, getOpt.getOptStr(o, 'userAgent', 'def')]
        let rr = ['success', URL_T, 'mine', undefined, 1, 'def']
        assert.strict.deepEqual(r, rr)
    })

    it('playwright階以複本帶入waitForRedirect', async function() {
        let seen = []
        let opt = withThrowing({ method: 'playwright', useShowLog: false, waitForRedirect: true, myKey: 'mine', _fetchers: { playwrightHeadless: mkFake('playwright-headless', seen) } }, 'userAgent')
        let t = await fetchWeb(URL_T, opt)
        let o = seen[0]?.opt || {}
        let r = [t.status, o.waitForRedirect, o.myKey]
        let rr = ['success', true, 'mine']
        assert.strict.deepEqual(r, rr)
    })

    it('runPlan讀取之detectors', async function() {
        let seen = []
        let opt = withThrowing({ method: 'curl', useShowLog: false, _fetchers: { curl: mkFake('curl', seen) } }, 'detectors')
        let t = await fetchWeb(URL_T, opt)
        let r = [t.status, seen.length]
        let rr = ['success', 1]
        assert.strict.deepEqual(r, rr)
    })

    it('使用端之detectors經runPlan仍傳至判識', async function() {
        let seen = []
        let detectors = [{ type: 'captcha', message: 'custom-hit', test: () => true }]
        let t = await fetchWeb(URL_T, { method: 'curl', useShowLog: false, detectors, _fetchers: { curl: mkFake('curl', seen) } })
        let r = [t.status, t.reason, t.message]
        let rr = ['error', 'captcha', 'custom-hit']
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWeb之opt為已撤銷之Proxy時全部取預設', async function() {
        let p = Proxy.revocable({}, {})
        p.revoke()
        let t = await fetchWeb(svr.url('/article'), p.proxy)
        let r = [t.status, t.method]
        let rr = ['success', 'curl']
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWebByCurl', async function() {
        let t = await fetchWebByCurl(svr.url('/article'), withThrowing({ maxRetries: 0 }, 'timeoutMs'))
        let r = [t.status, t.httpCode]
        let rr = ['success', 200]
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWebByPlaywrightHeadless(以PWDEBUG使w-playwright於啟動前拒絕, 不起瀏覽器)', async function() {
        this.timeout(60000)
        let had = Object.prototype.hasOwnProperty.call(process.env, 'PWDEBUG')
        let v0 = process.env.PWDEBUG
        process.env.PWDEBUG = '1'
        let t
        try {
            t = await fetchWebByPlaywrightHeadless('http://127.0.0.1:1/x', withThrowing({ maxRetries: 0, useShowLog: false }, 'navigationTimeoutMs'))
        }
        finally {
            if (had) {
                process.env.PWDEBUG = v0
            }
            else {
                delete process.env.PWDEBUG
            }
        }
        let r = [t.status, t.reason]
        let rr = ['error', 'playwright-error']
        assert.strict.deepEqual(r, rr)
    })

    it('inspectHtml之detectors與contentKind', function() {
        let t = inspectHtml(htmlArticle, withThrowing(withThrowing({}, 'detectors'), 'contentKind'))
        let r = t.pass
        let rr = true
        assert.strict.deepEqual(r, rr)
    })

    it('inspectHtml只讀自有屬性: 繼承之detectors不比對', function() {
        let detectors = [{ type: 'captcha', message: 'inherited-hit', test: () => true }]
        let r = [inspectHtml(htmlArticle, Object.create({ detectors })).pass, inspectHtml(htmlArticle, { detectors }).pass]
        let rr = [true, false]
        assert.strict.deepEqual(r, rr)
    })

    it('測試接縫fetcherOf: _fetchers或其鍵讀取拋錯時用實際抓取器', function() {
        let real = () => 'real'
        let r = [
            fetcherOf(withThrowing({}, '_fetchers'), 'curl', real) === real,
            fetcherOf({ _fetchers: withThrowing({}, 'curl') }, 'curl', real) === real,
        ]
        let rr = [true, true]
        assert.strict.deepEqual(r, rr)
    })

})


describe('opt.method之非支援值', function() {

    it('物件原型之鍵名(constructor、toString等)回invalid-method, 不reject', async function() {
        let seen = []
        let fs = { curl: mkFake('curl', seen) }
        let r = []
        for (let method of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'xxx']) {
            let t = await fetchWeb(URL_T, { method, useShowLog: false, _fetchers: fs })
            r.push([t.status, t.reason])
        }
        let rr = [['error', 'invalid-method'], ['error', 'invalid-method'], ['error', 'invalid-method'], ['error', 'invalid-method'], ['error', 'invalid-method']]
        assert.strict.deepEqual([r, seen.length], [rr, 0])
    })

})


describe('轉傳用之opt複本', function() {

    it('單一鍵之讀取拋錯不影響其餘鍵, 該鍵於下層視為未給', function() {
        let opt = withThrowing({ timeoutMs: 1, useShowLog: false }, 'maxRetries')
        let t = getOpt.copyOpt(opt, { _depth: 1 })
        let r = [getOpt.getOptPInt(t, 'timeoutMs', 9), getOpt.getOptBool(t, 'useShowLog', true), getOpt.getOptP0Int(t, 'maxRetries', 5), t._depth]
        let rr = [1, false, 5, 1]
        assert.strict.deepEqual(r, rr)
    })

    it('覆寫之鍵一律以覆寫值為準, 原值讀取即拋錯者亦同; 覆寫為undefined者視為未給', function() {
        let opt = withThrowing({ a: 1, headers: { x: 'y' } }, '_depth')
        let r = getOpt.copyOpt(opt, { headers: undefined, _depth: 2 })
        let rr = { a: 1, headers: undefined, _depth: 2 }
        assert.strict.deepEqual(r, rr)
    })

    it('得新物件而不改動所給者; 鍵__proto__為自有屬性, 不改原型', function() {
        let opt = JSON.parse('{"a":1,"__proto__":{"b":2}}')
        let t = getOpt.copyOpt(opt, { _depth: 1 })
        let r = [Object.keys(opt), Object.keys(t), Object.getPrototypeOf(t) === Object.prototype, t.b]
        let rr = [['a', '__proto__'], ['a', '__proto__', '_depth'], true, undefined]
        assert.strict.deepEqual(r, rr)
    })

    it('不是一般物件或無法列舉其鍵者, 只含覆寫之鍵', function() {
        let noKeys = new Proxy({ a: 1 }, {
            ownKeys() {
                throw new Error('keys')
            },
        })
        let r = [undefined, null, 'ab', [1], new Map([['a', 1]]), noKeys].map((v) => getOpt.copyOpt(v, { _depth: 1 }))
        let rr = Array(6).fill({ _depth: 1 })
        assert.strict.deepEqual(r, rr)
        assert.strict.deepEqual(getOpt.copyOpt({ a: 1 }), { a: 1 })
    })

    it('單一鍵之描述子讀取拋錯時其餘鍵照帶, 該鍵於下層視為未給', function() {
        let px = new Proxy({ a: 1, b: 2 }, {
            getOwnPropertyDescriptor(t, k) {
                if (k === 'a') {
                    throw new Error('desc')
                }
                return Reflect.getOwnPropertyDescriptor(t, k)
            },
        })
        let t = getOpt.copyOpt(px, { _depth: 1 })
        let r = [getOpt.getOptPInt(t, 'a', 9), getOpt.getOptPInt(t, 'b', 9), t._depth]
        let rr = [9, 2, 1]
        assert.strict.deepEqual(r, rr)

        //該鍵照帶而讀取時拋錯, 不是略去
        assert.strict.deepEqual(Object.keys(t), ['a', 'b', '_depth'])
        assert.throws(() => t.a)
    })

    it('不可列舉之自有鍵與符號鍵不帶(同物件展開之可列舉範圍, 且只收字串鍵)', function() {
        let opt = Object.defineProperty({ a: 1, [Symbol('k')]: 2 }, 'useShowLog', { value: false, enumerable: false })
        let r = Reflect.ownKeys(getOpt.copyOpt(opt))
        let rr = ['a']
        assert.strict.deepEqual(r, rr)
    })

})


describe('計時值上限', function() {

    let svr = useServer()

    it('timeoutMs於計時上限附近時, curl子行程之逾時不溢位(不被立即終止)', async function() {
        let r = []
        for (let timeoutMs of [2147483647, 2147478648]) {
            let t = await fetchWebByCurl(svr.url('/article'), { timeoutMs, maxRetries: 0, useShowLog: false })
            r.push([t.status, t.httpCode])
        }
        let rr = [['success', 200], ['success', 200]]
        assert.strict.deepEqual(r, rr)
    })

})
