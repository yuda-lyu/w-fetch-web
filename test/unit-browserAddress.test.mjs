import './tools/noBrowser.mjs'
import assert from 'assert'
import wpw from 'w-playwright'
import isFatalLaunchCode from '../src/isFatalLaunchCode.mjs'
import fetchWebByPlaywrightHeadless from '../src/fetchWebByPlaywrightHeadless.mjs'
import fetchWebByPlaywrightHead from '../src/fetchWebByPlaywrightHead.mjs'
import { withProxyEnv, pageOf } from './tools/netEnv.mjs'


//Playwright兩階: 位址檢查於各時點之接線、啟動失敗之代碼與重試
//
//被fake掉者: 瀏覽器(w-playwright之替身)與DNS(opt._lookup); 規則表之各格見unit-addressGuard


let INTERNAL = 'http://169.254.169.254/latest/?token=abc'
let INTERNAL_MASKED = 'http://169.254.169.254/latest/?token=***'
let PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }]
let LOCAL = async () => [{ address: '10.0.0.1', family: 4 }]
let FETCHERS = [['無頭', fetchWebByPlaywrightHeadless], ['有頭', fetchWebByPlaywrightHead]]


//以假瀏覽器抓取一次; urls為各次page.url()之回傳(用盡沿用最後一個, 函數者呼叫之)
let run = async (fetcher, { urls = ['https://example.com/a'], status = 200, goto = null, content = null, opt = {} } = {}) => {
    let rec = { launch: 0, close: 0, url: 0, goto: 0 }
    let page = {
        addInitScript: async () => {},
        goto: async () => {
            rec.goto += 1
            if (goto) {
                goto()
            }
            return { status: () => status }
        },
        waitForTimeout: async () => {},
        waitForLoadState: async () => {},
        locator: () => ({ first: () => ({ count: async () => 0, boundingBox: async () => null }) }),
        frames: () => [],
        viewportSize: () => ({ width: 1280, height: 720 }),
        content: async () => {
            if (content) {
                content()
            }
            return pageOf('real text.')
        },
        title: async () => 't',
        url: () => {
            let v = urls[Math.min(rec.url, urls.length - 1)]
            rec.url += 1
            return typeof v === 'function' ? v() : v
        },
    }
    let restore = wpw.setBrowserTypeForTest({
        launch: async () => {
            rec.launch += 1
            return {
                newPage: async () => page,
                close: async () => {
                    rec.close += 1
                },
            }
        },
    })
    try {

        //以屬性描述併入: 展開({...opt})會先執行取值器, 量不到受測函數之讀取次數
        let o = Object.defineProperties(
            { maxRetries: 1, useShowLog: false, postNavigationWaitMs: 0, _lookup: PUBLIC },
            Object.getOwnPropertyDescriptors(opt)
        )
        let t = await fetcher('https://example.com/a', o)
        return { t, rec }
    }
    finally {
        restore()
    }
}
let boom = () => {
    throw new Error('nav timeout')
}


for (let [label, fetcher] of FETCHERS) {

    describe(`Playwright${label}階之位址檢查`, function() {

        this.timeout(60000)

        let BLOCKED = ['error', 'internal-address', 'redirected to an internal address: ' + INTERNAL_MASKED, INTERNAL, undefined, 1, 1, 1]
        let brief = ({ t, rec }) => [t.status, t.reason, t.message, t.finalUrl, t.httpCode, t.attempts, rec.launch, rec.close]

        it('導航後停在內網: 先於HTTP狀態擋下, 不重試, 帶finalUrl, 瀏覽器已關閉', async function() {
            let r = [brief(await run(fetcher, { urls: [INTERNAL], status: 404 })), brief(await run(fetcher, { urls: [INTERNAL], status: 500 })), brief(await run(fetcher, { urls: [INTERNAL] }))]
            let rr = [BLOCKED, BLOCKED, BLOCKED]
            assert.strict.deepEqual(r, rr)
        })

        it('取內容期間才導航到內網者亦擋; 回報之finalUrl即所檢查之值', async function() {
            let r = brief(await run(fetcher, { urls: ['https://example.com/a', INTERNAL, 'https://example.com/b'] }))
            assert.strict.deepEqual(r, BLOCKED)
        })

        it('導航拋錯而頁面已在內網者以internal-address回報且不重試', async function() {
            let r = [brief(await run(fetcher, { urls: [INTERNAL], goto: boom })), brief(await run(fetcher, { urls: ['https://example.com/a', INTERNAL], content: boom }))]
            assert.strict.deepEqual(r, [BLOCKED, BLOCKED])
        })

        it('導航拋錯而頁面未在內網者照原錯誤重試', async function() {
            let cases = {
                '空白頁': ['about:blank'],
                '瀏覽器錯誤頁': ['chrome-error://chromewebdata/'],
                '公開網址': ['https://example.com/b'],
                '讀取即拋錯': [boom],
                '非字串': [undefined],
            }
            let r = {}
            for (let [k, urls] of Object.entries(cases)) {
                r[k] = brief(await run(fetcher, { urls, goto: boom }))
            }
            let rr = Object.fromEntries(Object.keys(cases).map((k) => [k, ['error', 'playwright-error', 'nav timeout', undefined, undefined, 2, 2, 2]]))
            assert.strict.deepEqual(r, rr)
        })

        it('導航拋錯而名稱查不到者, 推導與給定皆照原錯誤', async function() {
            let n = 0
            let _lookup = async () => {
                n += 1
                if (n % 2 === 0) {
                    throw new Error('ENOTFOUND')
                }
                return PUBLIC()
            }
            let r = []
            for (let _depth of [0, 1]) {
                let { t } = await run(fetcher, { urls: ['https://other.invalid/b'], goto: boom, opt: { _lookup, _depth, maxRetries: 0 } })
                r.push([t.reason, t.message])
            }
            let rr = [['playwright-error', 'nav timeout'], ['playwright-error', 'nav timeout']]
            assert.strict.deepEqual(r, rr)
        })

        it('推導之目標其名稱指向內網者不啟動瀏覽器, 與代理設定無關', async function() {
            let r = []
            for (let vars of [{}, { http_proxy: 'http://127.0.0.1:9/', https_proxy: 'http://127.0.0.1:9/' }]) {
                let { t, rec } = await withProxyEnv(vars, () => run(fetcher, { opt: { _lookup: LOCAL, _depth: 1 } }))
                r.push([t.reason, t.message, t.finalUrl, t.attempts, rec.launch])
            }
            let rr = r.map(() => ['internal-address', 'derived fetch resolved to an internal address: https://example.com/a', 'https://example.com/a', 1, 0])
            assert.strict.deepEqual(r, rr)
        })

        it('推導之目標查不到名稱者以playwright-error失敗且重試, 不啟動瀏覽器, 不帶launchCode', async function() {
            let { t, rec } = await run(fetcher, { opt: { _lookup: async () => [], _depth: 1 } })
            let r = [t.reason, t.message, t.attempts, rec.launch, 'launchCode' in t, 'finalUrl' in t]
            let rr = ['playwright-error', 'could not resolve host', 2, 0, false, false]
            assert.strict.deepEqual(r, rr)
        })

        it('呼叫端給定而本機查不到名稱者: 同一主機於一次嘗試內只查一次; 查得者導航後逐次重查', async function() {
            let count = async (answer) => {
                let n = 0
                let _lookup = async () => {
                    n += 1
                    return answer()
                }
                let { t } = await run(fetcher, { opt: { _lookup, maxRetries: 0 } })
                return [t.status, n]
            }
            let r = [await count(async () => []), await count(PUBLIC)]
            let rr = [['success', 1], ['success', 3]]
            assert.strict.deepEqual(r, rr)
        })

        it('回報之finalUrl不含帳密: 成功者與擋下者皆然', async function() {
            let a = (await run(fetcher, { urls: ['https://u:p@example.com/b?c=1'] })).t
            let b = (await run(fetcher, { urls: ['http://u:p@10.0.0.1/b'] })).t
            let r = [[a.status, a.finalUrl], [b.reason, b.finalUrl]]
            let rr = [['success', 'https://example.com/b?c=1'], ['internal-address', 'http://10.0.0.1/b']]
            assert.strict.deepEqual(r, rr)
        })

        it('navigationTimeoutMs只讀一次(不隨重試增加), 其值用於名稱查詢', async function() {
            let n = 0
            let opt = {
                get navigationTimeoutMs() {
                    n += 1
                    return n === 1 ? 120 : 60000
                },
                _depth: 1,
                maxRetries: 1,
                _lookup: () => new Promise(() => {}),
            }
            let t0 = performance.now()
            let { t } = await run(fetcher, { opt })
            let ms = performance.now() - t0
            assert.strict.deepEqual([t.message, t.attempts, n, ms < 10000], ['could not resolve host', 2, 1, true], String(ms))
        })

        it('成功與一般失敗之結果不含新欄位', async function() {
            let a = (await run(fetcher)).t
            let b = (await run(fetcher, { status: 404 })).t
            let r = [a.status, 'launchCode' in a, a.finalUrl, b.reason, 'launchCode' in b, 'finalUrl' in b]
            let rr = ['success', false, 'https://example.com/a', 'http-error', false, false]
            assert.strict.deepEqual(r, rr)
        })

    })

    describe(`Playwright${label}階之啟動失敗`, function() {

        this.timeout(120000)

        //以替身拋出指定之錯誤; w-playwright把替身之錯誤轉為E_LAUNCH, 其餘代碼由前置檢查或下方之直接替換產生
        let withLaunchError = async (err, opt = {}) => {
            let orig = wpw.launchChromium
            let n = 0
            wpw.launchChromium = async () => {
                n += 1
                throw err
            }
            try {
                let t = await fetcher('http://127.0.0.1:1/a', { maxRetries: 1, useShowLog: false, ...opt })
                return [t.reason, t.launchCode, t.attempts, n]
            }
            finally {
                wpw.launchChromium = orig
            }
        }
        let withCode = (code) => Object.assign(new Error('x'), { code })

        it('PWDEBUG開啟時嘗試1次並帶E_ENV; 替身拋錯(E_LAUNCH)者照舊重試', async function() {
            let had = Object.hasOwn(process.env, 'PWDEBUG')
            let v0 = process.env.PWDEBUG
            process.env.PWDEBUG = '1'
            let a
            try {
                a = await fetcher('http://127.0.0.1:1/a', { maxRetries: 2, useShowLog: false })
            }
            finally {
                delete process.env.PWDEBUG
                if (had) {
                    process.env.PWDEBUG = v0
                }
            }
            let restore = wpw.setBrowserTypeForTest({ launch: boom })
            let b
            try {
                b = await fetcher('http://127.0.0.1:1/a', { maxRetries: 2, useShowLog: false })
            }
            finally {
                restore()
            }
            let r = [[a.reason, a.launchCode, a.attempts], [b.reason, b.launchCode, b.attempts]]
            let rr = [['playwright-error', 'E_ENV', 1], ['playwright-error', 'E_LAUNCH', 3]]
            assert.strict.deepEqual(r, rr)
        })

        it('代碼原樣帶出; 讀不到或形狀不符者為E_LAUNCH', async function() {
            let throwing = {
                get code() {
                    throw new Error('x')
                },
            }
            let r = [
                await withLaunchError(withCode('E_LOGON_GUARD')),
                await withLaunchError(withCode('E_LAUNCH_TIMEOUT')),
                await withLaunchError(withCode('ENOENT'), { maxRetries: 0 }),
                await withLaunchError(withCode(123), { maxRetries: 0 }),
                await withLaunchError(new Error('x'), { maxRetries: 0 }),
                await withLaunchError(undefined, { maxRetries: 0 }),
                await withLaunchError(throwing, { maxRetries: 0 }),
            ]
            let rr = [
                ['playwright-error', 'E_LOGON_GUARD', 1, 1],
                ['playwright-error', 'E_LAUNCH_TIMEOUT', 2, 2],
                ...Array(5).fill(['playwright-error', 'E_LAUNCH', 1, 1]),
            ]
            assert.strict.deepEqual(r, rr)
        })

    })

}


describe('isFatalLaunchCode', function() {

    it('確定性拒絕之五個代碼為true, 可能為一時狀況之三個為false', function() {
        let r = ['E_ENV', 'E_PW_VERSION', 'E_LOGON_GUARD', 'E_BROWSER_MISSING', 'E_ARG', 'E_LAUNCH', 'E_LAUNCH_TIMEOUT', 'E_LAUNCH_HOOK'].map(isFatalLaunchCode)
        let rr = [true, true, true, true, true, false, false, false]
        assert.strict.deepEqual(r, rr)
    })

    it('非代碼之輸入為false且不拋錯', function() {
        let hostile = {
            get code() {
                throw new Error('x')
            },
            toString() {
                throw new Error('x')
            },
        }
        let r = [undefined, null, '', 'ENV', 'e_env', 1, true, {}, [], ['E_ENV'], hostile].map(isFatalLaunchCode)
        let rr = r.map(() => false)
        assert.strict.deepEqual(r, rr)
    })

})
