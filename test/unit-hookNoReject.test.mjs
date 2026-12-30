import './tools/noBrowser.mjs'
import assert from 'assert'
import fetchWeb from '../src/fetchWeb.mjs'
import inspectHtml from '../src/inspectHtml.mjs'
import { htmlArticle } from './tools/serverForTest.mjs'
import { BOOM, throwingGetter, flipGetter } from './tools/hostile.mjs'


//使用端掛點物件(adapter、判識器、抓取器之回傳值)之讀取拋錯與非預期值不使fetchWeb reject。
//
//依據: fetchWeb、inspectHtml之JSDoc「本函數不會reject」; 使用端物件之欄位於契約模組讀一次成快照
//(adapterContract之readAdapter、detectorContract之readDetector、fetchContract之runFetchSafely)。
//
//被fake掉者: 抓取一律以opt._fetchers之假函數回傳本機HTML(method:'curl', 網址為.invalid), 不連網、不起瀏覽器;
//「取值器拋錯」以Object.defineProperty之getter製造(真實情境為使用端之Proxy、類別getter等);
//真實部分: 整條fetchWeb管線(挑選、抓取、判識、解析、歸因)皆為真實程式
//
//註: 本檔之失敗訊息只含本檔自訂之固定字樣, 不內插被測值(被測值可能為不可讀之物件)


let URL_T = 'https://probe.invalid/a'
let BODY = 'z'.repeat(120)


//網址之抓取結果(與diagMask之okResult同形)
let okResult = (url) => ({ status: 'success', url, html: htmlArticle, htmlLength: htmlArticle.length, contentKind: 'raw', httpCode: 200, method: 'curl', fetchedAt: 'x', attempts: 1 })


//最小合法adapter(命中本檔網址、parse回足量正文)
let okParse = () => ({ success: true, title: 't', content: BODY })
let mkAdapter = (extra = {}) => ({ id: 'a', match: /probe\.invalid/, parse: okParse, ...extra })


//(throwingGetter、flipGetter、BOOM取自./tools/hostile.mjs)


//攔收console與stderr之全部輸出
let capture = async (fn) => {
    let out = []
    let origs = { log: console.log, warn: console.warn, error: console.error }
    let origWrite = process.stderr.write
    let add = (...a) => {
        out.push(a.map((v) => String(v)).join(' '))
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


//以假curl抓取器跑一次fetchWeb; 先斷言未reject(以固定字樣, 使修前版成為斷言失敗而非崩潰)
let run = async (opt = {}, curl = null) => {
    let calls = 0
    let fetchers = {
        curl: async (u) => {
            calls += 1
            return curl ? curl(u) : okResult(u)
        },
    }
    let rejected = null
    let { r: t, out } = await capture(async () => {
        try {
            return await fetchWeb(URL_T, { method: 'curl', _fetchers: fetchers, ...opt })
        }
        catch (err) {
            rejected = err
            return null
        }
    })
    assert.ok(rejected === null, 'fetchWeb rejected: ' + (rejected && rejected.message ? String(rejected.message).slice(0, 60) : 'non-error'))
    return { t, calls, out }
}


//取結果之[status, reason, message]
let sra = (t) => [t.status, t.reason, t.message]


describe('adapter物件之欄位讀取拋錯 → adapter-error', function() {

    for (let key of ['id', 'match', 'parse', 'fetch', 'inspect', 'fallback']) {
        it(`${key}之取值器拋錯: 回adapter-error, 訊息為固定詞彙, 發請求前即返回`, async function() {

            //parse與fetch至少其一為合法函數, 取值器拋錯者換成getter; id、match、inspect、fallback則於合法adapter上換成getter
            let base = mkAdapter({ fetch: async () => ({ status: 'skip' }) })
            let a = throwingGetter(base, key)
            let { t, calls, out } = await run({ adapters: [a] })
            let r = [sra(t), t.attempts, calls, out.includes(BOOM)]
            let rr = [['error', 'adapter-error', `invalid opt.adapters[0].${key}: must be a readable value`], [], 0, false]
            assert.strict.deepEqual(r, rr)
        })
    }

    it('第二筆adapter之match取值器拋錯: 訊息之索引為其在opt.adapters之位置', async function() {
        let first = mkAdapter({ id: 'first', match: /nomatch\.invalid/ })
        let second = throwingGetter(mkAdapter({ id: 'second' }), 'match')
        let { t } = await run({ adapters: [first, second] })
        let r = sra(t)
        let rr = ['error', 'adapter-error', 'invalid opt.adapters[1].match: must be a readable value']
        assert.strict.deepEqual(r, rr)
    })

    it('檢核後id再讀時拋錯(檢查之值≠使用之值): 以讀一次之id續行, match之錯誤訊息仍帶原id', async function() {
        let match = () => {
            throw new Error(BOOM)
        }
        let a = flipGetter(mkAdapter({ match }), 'id', 'a', function rethrow() {
            throw new Error('second read')
        })
        let { t } = await run({ adapters: [a] })
        let r = sra(t)
        let rr = ['error', 'adapter-error', 'adapter a match error: boom']
        assert.strict.deepEqual(r, rr)
    })

    it('檢核後id再讀時變成Symbol: 以讀一次之id續行, 抓取成功', async function() {
        let a = flipGetter(mkAdapter(), 'id', 'a', Symbol('later'))
        let { t } = await run({ adapters: [a] })
        let r = [t.status, t.title]
        let rr = ['success', 't']
        assert.strict.deepEqual(r, rr)
    })

    it('未命中之adapter其inspect與fallback取值器拋錯: 不受影響(只有命中者才讀)', async function() {
        let skipped = throwingGetter(throwingGetter(mkAdapter({ id: 'skipped', match: /nomatch\.invalid/ }), 'inspect'), 'fallback')
        let { t } = await run({ adapters: [skipped] })
        let r = t.status
        let rr = 'success'
        assert.strict.deepEqual(r, rr)
    })

    it('useShowLog:false時不輸出任何過程訊息, 結果不變', async function() {
        let { t, out } = await run({ adapters: [throwingGetter(mkAdapter(), 'id')], useShowLog: false })
        let r = [sra(t), out.includes('[fetchWeb]')]
        let rr = [['error', 'adapter-error', 'invalid opt.adapters[0].id: must be a readable value'], false]
        assert.strict.deepEqual(r, rr)
    })

})


describe('opt.adapters陣列之讀取拋錯 → adapter-error', function() {

    //索引取值器拋錯之陣列
    let indexThrows = () => {
        let arr = [mkAdapter()]
        Object.defineProperty(arr, 0, {
            get() {
                throw new Error(BOOM)
            },
            enumerable: true,
            configurable: true,
        })
        return arr
    }

    //疊代器拋錯之陣列
    let iteratorThrows = () => {
        let arr = [mkAdapter()]
        arr[Symbol.iterator] = function() {
            throw new Error(BOOM)
        }
        return arr
    }

    let cases = [
        ['索引取值器拋錯', indexThrows, {}],
        ['索引取值器拋錯且useDefaultAdapters:false(修前為靜默改走預設解析而success)', indexThrows, { useDefaultAdapters: false }],
        ['疊代器拋錯', iteratorThrows, {}],
        ['疊代器拋錯且useDefaultAdapters:false', iteratorThrows, { useDefaultAdapters: false }],
    ]
    for (let [name, mk, extra] of cases) {
        it(name, async function() {
            let { t, calls } = await run({ adapters: mk(), ...extra })
            let r = [sra(t), t.attempts, calls]
            let rr = [['error', 'adapter-error', 'invalid opt.adapters: must be a readable array'], [], 0]
            assert.strict.deepEqual(r, rr)
        })
    }

})


describe('adapter物件之this: 方法以使用端原物件為this呼叫', function() {

    it('物件字面量之match、parse以this取其他欄位', async function() {
        let a = {
            id: 'b1',
            re: /probe\.invalid/,
            match(url) {
                return this.re.test(url)
            },
            parse() {
                return this.build()
            },
            build() {
                return { success: true, title: 'lit', content: BODY }
            },
        }
        let { t } = await run({ adapters: [a] })
        let r = [t.status, t.title]
        let rr = ['success', 'lit']
        assert.strict.deepEqual(r, rr)
    })

    it('類別實例(含私有欄位與私有方法)之match、parse、fetch', async function() {
        class Ad {

            #secret = BODY
            id = 'b2'

            #hit(u) {
                return /probe\.invalid/.test(u)
            }

            match(u) {
                return this.#hit(u)
            }

            fetch() {
                return { status: 'success', html: htmlArticle }
            }

            parse() {
                return { success: true, title: 'cls', content: this.#secret }
            }

        }
        let { t, calls } = await run({ adapters: [new Ad()] })
        let r = [t.status, t.title, t.adapterId, calls]
        let rr = ['success', 'cls', 'b2', 0]
        assert.strict.deepEqual(r, rr)
    })

})


describe('判識器之讀取拋錯 → 只略過該項, 其餘判識器照常', function() {

    let good = () => ({ id: 'good', type: 'captcha', message: 'blocked by good', test: () => true })
    let hostile = () => ({ type: 'captcha', message: 'x', test: () => true })

    let cases = [
        ['type之取值器拋錯', () => [throwingGetter(hostile(), 'type'), good()], 'invalid opt.detectors[0].type: must be a readable value — skipped'],
        ['id之取值器拋錯', () => [throwingGetter(hostile(), 'id'), good()], 'invalid opt.detectors[0].id: must be a readable value — skipped'],
        ['message之取值器拋錯', () => [throwingGetter(hostile(), 'message'), good()], 'invalid opt.detectors[0].message: must be a readable value — skipped'],
        ['陣列之索引取值器拋錯', () => {
            let arr = [hostile(), good()]
            Object.defineProperty(arr, 0, {
                get() {
                    throw new Error(BOOM)
                },
                enumerable: true,
                configurable: true,
            })
            return arr
        }, 'invalid opt.detectors[0]: must be a readable value — skipped'],
    ]
    for (let [name, mk, warn] of cases) {
        it(name + ': 其後之判識器仍擋下, 並以警告指出索引與欄位', async function() {
            let { t, out } = await run({ detectors: mk() })
            let r = [sra(t), out.includes(warn), out.includes(BOOM)]
            let rr = [['error', 'captcha', 'blocked by good'], true, false]
            assert.strict.deepEqual(r, rr, out)
        })
    }

    it('陣列本身讀不到(length拋錯): 整批略過並警告, 抓取成功', async function() {
        let list = new Proxy([good()], {
            get(target, key, receiver) {
                if (key === 'length') {
                    throw new Error(BOOM)
                }
                return Reflect.get(target, key, receiver)
            },
        })
        let { t, out } = await run({ detectors: list })
        let r = [t.status, out.includes('invalid opt.detectors: must be a readable array — skipped')]
        let rr = ['success', true]
        assert.strict.deepEqual(r, rr, out)
    })

    it('useShowLog:false時不輸出警告', async function() {
        let { t, out } = await run({ detectors: [throwingGetter(hostile(), 'type'), good()], useShowLog: false })
        let r = [sra(t), out.includes('[inspectHtml]')]
        let rr = [['error', 'captcha', 'blocked by good'], false]
        assert.strict.deepEqual(r, rr)
    })

    it('公開匯出之inspectHtml: 判識器取值器拋錯時不拋錯, 略過該項', function() {
        let r
        try {
            r = inspectHtml(htmlArticle, { detectors: [throwingGetter(hostile(), 'type')], useShowLog: false }).pass
        }
        catch (err) {
            assert.ok(false, 'inspectHtml threw: ' + String(err && err.message).slice(0, 60))
        }
        let rr = true
        assert.strict.deepEqual(r, rr)
    })

})


describe('判識器message函數回傳非字串 → 固定退路訊息', function() {

    let withMessage = (message) => [{ type: 'captcha', message, test: () => true }]

    let cases = [
        ['無原型物件', () => Object.create(null)],
        ['Symbol', () => Symbol('m')],
        ['數字', () => 42],
        ['Promise', () => Promise.resolve('late')],
    ]
    for (let [name, f] of cases) {
        it(name, async function() {
            let { t } = await run({ detectors: withMessage(f) })
            let r = sra(t)
            let rr = ['error', 'captcha', 'detector custom matched']
            assert.strict.deepEqual(r, rr)
        })
    }

    it('useShowLog:false時不輸出警告', async function() {
        let { t, out } = await run({ detectors: withMessage(() => Object.create(null)), useShowLog: false })
        let r = [sra(t), out.includes('[inspectHtml]')]
        let rr = [['error', 'captcha', 'detector custom matched'], false]
        assert.strict.deepEqual(r, rr)
    })

})


//收集案內之unhandledRejection(mocha不把它判為失敗; 同一拒絕可能收到2次, 故去重)
let collectRejections = async (fn) => {
    let got = []
    let on = (reason) => {
        got.push(String(reason && reason.message ? reason.message : 'non-error'))
    }
    process.on('unhandledRejection', on)
    let r
    try {
        r = await fn()

        //讓出事件迴圈, 使未處理之拒絕有機會被偵測
        await new Promise((resolve) => setImmediate(resolve))
        await new Promise((resolve) => setImmediate(resolve))
    }
    finally {
        process.off('unhandledRejection', on)
    }
    return { r, rejections: [...new Set(got)] }
}


describe('判識器test回傳Promise → 略過該項並警告, 不成為未處理之拒絕', function() {

    it('async test(resolve): 不被視為命中, 抓取成功', async function() {
        let { r } = await collectRejections(() => run({ detectors: [{ id: 'asyncResolve', type: 'captcha', message: 'x', test: async () => false }] }))
        let rr = ['success', true]
        let got = [r.t.status, r.out.includes('detector asyncResolve error: test must be synchronous — skipped')]
        assert.strict.deepEqual(got, rr, r.out)
    })

    it('async test(reject): 無未處理之拒絕, 抓取成功', async function() {
        let test = async () => {
            throw new Error('late failure')
        }
        let { r, rejections } = await collectRejections(() => run({ detectors: [{ id: 'asyncReject', type: 'captcha', message: 'x', test }] }))
        let got = [r.t.status, rejections]
        let rr = ['success', []]
        assert.strict.deepEqual(got, rr)
    })

    it('message函數回傳reject之Promise: 無未處理之拒絕', async function() {
        let message = () => Promise.reject(new Error('late message'))
        let { r, rejections } = await collectRejections(() => run({ detectors: [{ type: 'captcha', message, test: () => true }] }))
        let got = [sra(r.t), rejections]
        let rr = [['error', 'captcha', 'detector custom matched'], []]
        assert.strict.deepEqual(got, rr)
    })

})


//判識器執行期錯誤(test拋錯、test回傳Promise、message函數拋錯、message非字串)之過程警告:
//useShowLog未給或true時以警告指出判識器id與原因, false時一律不輸出。
//經公開匯出之inspectHtml直接呼叫(其useShowLog預設為true, 與fetchWeb傳入之值無關), 以capture攔收console
describe('判識器執行期錯誤之過程警告(useShowLog)', function() {

    let throwOf = (message) => () => {
        throw new Error(message)
    }
    let thrower = () => ({ id: 'thrower', type: 'captcha', message: 'x', test: throwOf('tboom') })
    let msgThrower = () => ({ id: 'mthrower', type: 'captcha', test: () => true, message: throwOf('mboom') })
    let nonStr = () => ({ id: 'nonstr', type: 'captcha', test: () => true, message: () => 42 })
    let asyncTest = () => ({ id: 'asyncT', type: 'captcha', message: 'x', test: async () => false })

    //useShowLog為undefined時不帶該鍵(驗預設值)
    let probe = async (det, useShowLog) => {
        let opt = { detectors: [det] }
        if (useShowLog !== undefined) {
            opt.useShowLog = useShowLog
        }
        let { r, out } = await capture(async () => inspectHtml(htmlArticle, opt))
        return { r, out }
    }

    let rows = [
        ['test拋錯', thrower, [true, 'pass', 'ok'], '[inspectHtml] detector thrower error: tboom — skipped'],
        ['test回傳Promise', asyncTest, [true, 'pass', 'ok'], '[inspectHtml] detector asyncT error: test must be synchronous — skipped'],
        ['message函數拋錯', msgThrower, [false, 'captcha', 'detector mthrower matched'], '[inspectHtml] detector mthrower message error: mboom'],
        ['message函數回傳非字串', nonStr, [false, 'captcha', 'detector nonstr matched'], '[inspectHtml] detector nonstr message error: message must be a string'],
    ]
    for (let [name, mk, res, warn] of rows) {
        for (let useShowLog of [undefined, true]) {
            it(`${name}, useShowLog=${useShowLog === undefined ? '未給(預設true)' : 'true'}: 輸出警告, 判識結果照舊`, async function() {
                let { r, out } = await probe(mk(), useShowLog)
                let got = [[r.pass, r.type, r.message], out.includes(warn)]
                let rr = [res, true]
                assert.strict.deepEqual(got, rr, out)
            })
        }
        it(`${name}, useShowLog=false: 不輸出任何警告, 判識結果不變`, async function() {
            let { r, out } = await probe(mk(), false)
            let got = [[r.pass, r.type, r.message], out.includes('[inspectHtml]')]
            let rr = [res, false]
            assert.strict.deepEqual(got, rr, out)
        })
    }

})


describe('掛點回傳值之讀取拋錯與非字串message', function() {

    //回傳值之某欄為取值器
    let hostileObj = (base, key) => throwingGetter({ ...base }, key)

    it('parse回傳值之success取值器拋錯 → parse-error', async function() {
        let a = mkAdapter({ parse: () => hostileObj({ success: true, title: 't', content: BODY }, 'success') })
        let { t } = await run({ adapters: [a] })
        let r = sra(t)
        let rr = ['error', 'parse-error', 'adapter a returned unreadable result']
        assert.strict.deepEqual(r, rr)
    })

    it('parse回傳值之content取值器拋錯 → parse-error', async function() {
        let a = mkAdapter({ parse: () => hostileObj({ success: true, title: 't', content: BODY }, 'content') })
        let { t } = await run({ adapters: [a] })
        let r = sra(t)
        let rr = ['error', 'parse-error', 'adapter a returned unreadable result']
        assert.strict.deepEqual(r, rr)
    })

    it('parse回傳值之reason讀兩次得不同值: 只讀一次', async function() {
        let reads = 0
        let parse = () => {
            let o = { success: false, message: 'm' }
            Object.defineProperty(o, 'reason', {
                get() {
                    reads += 1
                    if (reads > 1) {
                        throw new Error(BOOM)
                    }
                    return 'my-reason'
                },
                enumerable: true,
            })
            return o
        }
        let { t } = await run({ adapters: [mkAdapter({ parse })] })
        let r = [sra(t), reads]
        let rr = [['error', 'my-reason', 'm'], 1]
        assert.strict.deepEqual(r, rr)
    })

    it('adapter.fetch回傳值之status取值器拋錯 → adapter-fetch-error, 不落回(抓取器0次)', async function() {
        let a = mkAdapter({ fetch: async () => hostileObj({ status: 'success', html: htmlArticle }, 'status') })
        let { t, calls } = await run({ adapters: [a] })
        let r = [sra(t), calls]
        let rr = [['error', 'adapter-fetch-error', 'adapter a fetch returned unreadable result'], 0]
        assert.strict.deepEqual(r, rr)
    })

    it('adapter.fetch回傳值之html取值器拋錯 → adapter-fetch-error, 不落回(抓取器0次)', async function() {
        let a = mkAdapter({ fetch: async () => hostileObj({ status: 'success', html: htmlArticle }, 'html') })
        let { t, calls } = await run({ adapters: [a] })
        let r = [sra(t), calls]
        let rr = [['error', 'adapter-fetch-error', 'adapter a fetch returned unreadable result'], 0]
        assert.strict.deepEqual(r, rr)
    })

    it('內建抓取器位置(_fetchers)回傳值之html取值器拋錯 → fetcher-error', async function() {
        let { t } = await run({}, () => hostileObj({ status: 'success', html: htmlArticle }, 'html'))
        let r = sra(t)
        let rr = ['error', 'fetcher-error', 'curl returned unreadable result']
        assert.strict.deepEqual(r, rr)
    })

    it('adapter.fetch回報失敗之message為Symbol: 轉為字串', async function() {
        let a = mkAdapter({ fallback: false, fetch: async () => ({ status: 'error', reason: 'my', message: Symbol('m') }) })
        let { t } = await run({ adapters: [a] })
        let r = sra(t)
        let rr = ['error', 'my', 'Symbol(m)']
        assert.strict.deepEqual(r, rr)
    })

    it('adapter.fetch回報失敗之message為無原型物件: 改為固定詞彙', async function() {
        let a = mkAdapter({ fallback: false, fetch: async () => ({ status: 'error', reason: 'my', message: Object.create(null) }) })
        let { t } = await run({ adapters: [a] })
        let r = sra(t)
        let rr = ['error', 'my', 'adapter a fetch returned non-string message']
        assert.strict.deepEqual(r, rr)
    })

    it('useShowLog:false時, 非字串message之結果亦為字串', async function() {
        let a = mkAdapter({ fallback: false, fetch: async () => ({ status: 'error', reason: 'my', message: Object.create(null) }) })
        let { t } = await run({ adapters: [a], useShowLog: false })
        let r = typeof t.message
        let rr = 'string'
        assert.strict.deepEqual(r, rr)
    })

})


describe('parse掛點之meta.httpCode', function() {

    it('抓取器回報之httpCode帶入adapter.parse之meta', async function() {
        let seen = null
        let parse = (html, url, ctx, meta) => {
            seen = meta
            return okParse()
        }
        let { t } = await run({ adapters: [mkAdapter({ parse })] }, (u) => ({ ...okResult(u), httpCode: 203 }))
        let r = [t.status, seen && seen.httpCode, seen && seen.method]
        let rr = ['success', 203, 'curl']
        assert.strict.deepEqual(r, rr)
    })

})
