import './tools/noBrowser.mjs'
import assert from 'assert'
import { mock } from 'node:test'
import wpw from 'w-playwright'
import createAddressGuard, { createBrowserAddressGuard, internalMessage, isInternalUrl } from '../src/addressGuard.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'
import fetchWebByPlaywrightHeadless from '../src/fetchWebByPlaywrightHeadless.mjs'
import fetchWebByPlaywrightHead from '../src/fetchWebByPlaywrightHead.mjs'
import { withProxyEnv, pageOf } from './tools/netEnv.mjs'


//位址檢查之規則表(src/addressGuard.mjs)與兩個抓取器對它之接線
//
//規則: 起點由呼叫端給定且本身在內網者不設限; 其餘一律不得走到內網。
//被fake掉者: DNS(opt._lookup)、curl之執行(opt._execCurl)、瀏覽器(w-playwright之替身)。
//真curl之行為(--resolve、--noproxy、逐跳)見api-curlRedirect, 真行程之Camofox見api-camofoxAddress


//各主機名之查詢結果; 未列者視為查不到而拋錯
let DNS = {
    'in.invalid': ['10.0.0.1', '10.0.0.2'],
    'mix.invalid': ['8.8.8.8', '10.0.0.1'],
    'pub.invalid': ['8.8.8.8', '1.1.1.1'],
    'next-pub.invalid': ['9.9.9.9'],
    'next-in.invalid': ['192.168.0.8'],
}
let mkLookup = () => {
    let calls = []
    let fn = async (hostname) => {
        calls.push(hostname)
        if (!DNS[hostname]) {
            throw new Error('ENOTFOUND')
        }
        return DNS[hostname].map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))
    }
    fn.calls = calls
    return fn
}


//起點與其後網址之各種情形
let STARTS = {
    字面內網: 'http://10.0.0.1/a',
    字面公開: 'http://8.8.8.8/a',
    DNS全內網: 'http://in.invalid/a',
    DNS混合: 'http://mix.invalid/a',
    DNS全公開: 'http://pub.invalid/a',
    DNS失敗: 'http://fail.invalid/a',
}
let NEXTS = {
    無轉址: null,
    轉到公開: 'http://next-pub.invalid/b',
    轉到字面內網: 'http://192.168.0.9/b',
    轉到DNS內網: 'http://next-in.invalid/b',
    轉到DNS失敗: 'http://next-fail.invalid/b',
}

//代理環境: http網址適用者為http_proxy; 列於no_proxy者對本套件而言仍屬適用(由--noproxy ''使curl必經代理)
let PROXIES = {
    無: {},
    協定不符: { https_proxy: 'http://127.0.0.1:9/' },
    適用: { http_proxy: 'http://127.0.0.1:9/' },
    適用而列於no_proxy: { http_proxy: 'http://127.0.0.1:9/', no_proxy: '*' },
}


//期望表: 列為起點, 欄依序為NEXTS各情形
//ok       成功
//擋N      回internal-address, 其前已連線N次
//查N      回could not resolve host, 其前已連線N次
let FREE = ['ok', 'ok', 'ok', 'ok', 'ok']
let BLOCKED = ['擋0', '擋0', '擋0', '擋0', '擋0']
let UNRESOLVED = ['查0', '查0', '查0', '查0', '查0']
let LIMITED = ['ok', 'ok', '擋1', '擋1', '查1']
let LIMITED_LITERAL = ['ok', 'ok', '擋1', '擋1', 'ok'] //查不到名稱時只判字面


describe('位址檢查: curl階之輸入空間', function() {

    let EXPECT = {
        給定: {
            無代理: { 字面內網: FREE, 字面公開: LIMITED, DNS全內網: FREE, DNS混合: LIMITED, DNS全公開: LIMITED, DNS失敗: UNRESOLVED },
            有代理: { 字面內網: FREE, 字面公開: LIMITED_LITERAL, DNS全內網: FREE, DNS混合: LIMITED_LITERAL, DNS全公開: LIMITED_LITERAL, DNS失敗: LIMITED_LITERAL },
        },
        推導: {
            無代理: { 字面內網: BLOCKED, 字面公開: LIMITED, DNS全內網: BLOCKED, DNS混合: BLOCKED, DNS全公開: LIMITED, DNS失敗: UNRESOLVED },
            有代理: { 字面內網: BLOCKED, 字面公開: LIMITED_LITERAL, DNS全內網: BLOCKED, DNS混合: BLOCKED, DNS全公開: LIMITED_LITERAL, DNS失敗: LIMITED_LITERAL },
        },
    }

    let runCell = async (start, next, derived) => {
        let n = 0
        let _execCurl = async () => {
            n += 1
            return next && n === 1 ? { stdout: '\n' + next + '\n302' } : { stdout: pageOf('x') + '\n\n200' }
        }
        let t = await fetchWebByCurl(start, { maxRetries: 0, useShowLog: false, _lookup: mkLookup(), _execCurl, ...(derived ? { _depth: 1 } : {}) })
        if (t.status === 'success') {
            return n === (next ? 2 : 1) ? 'ok' : 'ok但連線' + n + '次'
        }
        if (t.reason === 'internal-address') {
            return '擋' + n
        }
        return t.reason === 'curl-error' && t.message === 'could not resolve host' ? '查' + n : t.reason + ' ' + t.message
    }

    let nCell = 0

    for (let [px, vars] of Object.entries(PROXIES)) {
        for (let src of ['給定', '推導']) {
            it(`代理${px}、起點由${src}: 6種起點 × 5種其後`, async function() {
                let r = {}
                await withProxyEnv(vars, async () => {
                    for (let [k, start] of Object.entries(STARTS)) {
                        r[k] = []
                        for (let next of Object.values(NEXTS)) {
                            r[k].push(await runCell(start, next, src === '推導'))
                            nCell += 1
                        }
                    }
                })
                let rr = EXPECT[src][vars.http_proxy ? '有代理' : '無代理']
                assert.strict.deepEqual(r, rr)
            })
        }
    }

    it('格數核對: 6 × 5 × 2 × 4 = 240', function() {
        assert.strict.equal(nCell, 240)
    })

})


describe('位址檢查: 瀏覽器階之輸入空間', function() {

    //給定而查不到名稱者只判字面(瀏覽器用系統之代理設定); 推導者以該階之錯誤歸因失敗。
    //給定而DNS混合者: 瀏覽器階不能釘住位址, 導航後以同一主機再判即擋(curl階因已釘住而通過)
    let MIXED = ['擋1', 'ok', '擋1', '擋1', 'ok']
    let EXPECT = {
        給定: { 字面內網: FREE, 字面公開: LIMITED_LITERAL, DNS全內網: FREE, DNS混合: MIXED, DNS全公開: LIMITED_LITERAL, DNS失敗: LIMITED_LITERAL },
        推導: { 字面內網: BLOCKED, 字面公開: LIMITED, DNS全內網: BLOCKED, DNS混合: BLOCKED, DNS全公開: LIMITED, DNS失敗: UNRESOLVED },
    }

    let nCell = 0

    //假瀏覽器: 導航後停在next(無轉址者停在起點), 以啟動次數為連線次數
    let runCell = async (fetcher, start, next, derived) => {
        let n = 0
        let page = {
            addInitScript: async () => {},
            goto: async () => ({ status: () => 200 }),
            waitForTimeout: async () => {},
            waitForLoadState: async () => {},
            locator: () => ({ first: () => ({ count: async () => 0, boundingBox: async () => null }) }),
            frames: () => [],
            viewportSize: () => ({ width: 1280, height: 720 }),
            content: async () => pageOf('real text.'),
            title: async () => 't',
            url: () => next || start,
        }
        let restore = wpw.setBrowserTypeForTest({
            launch: async () => {
                n += 1
                return { newPage: async () => page, close: async () => {} }
            },
        })
        try {
            let t = await fetcher(start, { maxRetries: 0, useShowLog: false, postNavigationWaitMs: 0, _lookup: mkLookup(), ...(derived ? { _depth: 1 } : {}) })
            if (t.status === 'success') {
                return n === 1 ? 'ok' : 'ok但啟動' + n + '次'
            }
            if (t.reason === 'internal-address') {
                return '擋' + n
            }
            return t.reason === 'playwright-error' && t.message === 'could not resolve host' ? '查' + n : t.reason + ' ' + t.message
        }
        finally {
            restore()
        }
    }

    for (let [name, fetcher] of [['無頭', fetchWebByPlaywrightHeadless], ['有頭', fetchWebByPlaywrightHead]]) {
        for (let [px, vars] of Object.entries(PROXIES)) {
            it(`${name}階、代理${px}: 2種來源 × 6種起點 × 5種其後(不因代理而異)`, async function() {
                this.timeout(60000)
                let r = {}
                await withProxyEnv(vars, async () => {
                    for (let src of ['給定', '推導']) {
                        r[src] = {}
                        for (let [k, start] of Object.entries(STARTS)) {
                            r[src][k] = []
                            for (let next of Object.values(NEXTS)) {
                                r[src][k].push(await runCell(fetcher, start, next, src === '推導'))
                                nCell += 1
                            }
                        }
                    }
                })
                assert.strict.deepEqual(r, EXPECT)
            })
        }
    }

    it('格數核對: 2 × 6 × 5 × 2 × 4 = 480', function() {
        assert.strict.equal(nCell, 480)
    })

    //Camofox階與Playwright兩階共用createBrowserAddressGuard, 只差失敗歸因字串; 其接線由api-camofoxAddress以真行程驗
    it('失敗歸因字串由各階給定', async function() {
        let g = createBrowserAddressGuard({ _depth: 1, _lookup: mkLookup() }, 'camofox-error')
        let r = [await g.begin('http://fail.invalid/a'), await g.begin('http://in.invalid/a?token=abc')]
        let rr = [
            { ok: false, reason: 'camofox-error', message: 'could not resolve host' },
            { ok: false, retryable: false, reason: 'internal-address', message: 'derived fetch resolved to an internal address: http://in.invalid/a?token=***', finalUrl: 'http://in.invalid/a?token=abc' },
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('起點以正規化後之網址判別與回報', async function() {
        let g = createBrowserAddressGuard({ _depth: 1 }, 'playwright-error')
        let t = await g.begin('HTTP://127.1/a')
        let r = t.finalUrl
        let rr = 'http://127.0.0.1/a'
        assert.strict.deepEqual(r, rr)
    })

    it('查詢之最長等待取第三個參數(呼叫端已讀出之navigationTimeoutMs), 逾時視為查不到', async function() {
        let _lookup = () => new Promise(() => {})
        let g = createBrowserAddressGuard({ _depth: 1, _lookup }, 'playwright-error', 100)
        let t0 = performance.now()
        let t = await g.begin('http://pub.invalid/a')
        let ms = performance.now() - t0
        let r = [t.message, ms >= 90, ms < 5000]
        let rr = ['could not resolve host', true, true]
        assert.strict.deepEqual(r, rr, String(ms))
    })

})


describe('位址檢查: createAddressGuard', function() {

    it('釘住全部已查得之位址; 字面位址與不設限後之各跳不釘住亦不查詢', async function() {
        let _lookup = mkLookup()
        let a = createAddressGuard({ _lookup })
        let b = createAddressGuard({ _lookup })
        let r = [
            await a.begin('http://pub.invalid/', 1000),
            await a.next('http://next-pub.invalid/', 1000),
            await a.next('http://8.8.8.8/', 1000),
            await b.begin('http://in.invalid/', 1000),
            await b.next('http://next-in.invalid/', 1000),
            _lookup.calls,
        ]
        let rr = [
            { ok: true, addrs: ['8.8.8.8', '1.1.1.1'] },
            { ok: true, addrs: ['9.9.9.9'] },
            { ok: true, addrs: [] },
            { ok: true, addrs: ['10.0.0.1', '10.0.0.2'] },
            { ok: true, addrs: [] },
            ['pub.invalid', 'next-pub.invalid', 'in.invalid'],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('IPv6字面(含方括號)不查詢; 內網者擋', async function() {
        let _lookup = mkLookup()
        let g = createAddressGuard({ _lookup, _depth: 1 })
        let r = [await g.begin('http://[2606:4700:4700::1111]/', 1000), (await g.next('http://[::1]/', 1000)).kind, _lookup.calls]
        let rr = [{ ok: true, addrs: [] }, 'internal', []]
        assert.strict.deepEqual(r, rr)
    })

    it('查詢結果之各種不合: 拋錯(同步與非同步)、空、非陣列、項目無位址、項目非位址, 皆為unresolved', async function() {
        let bads = [
            () => {
                throw new Error('sync')
            },
            async () => {
                throw new Error('async')
            },
            async () => [],
            async () => null,
            async () => ({}),
            async () => 'abc',
            async () => [null],
            async () => [{}],
            async () => [{ address: '8.8.8.8' }, { address: 'x' }],
            async () => [{ address: 123 }],
        ]
        let r = []
        for (let _lookup of bads) {
            r.push(await createAddressGuard({ _lookup }).begin('http://pub.invalid/', 1000))
        }
        let rr = bads.map(() => ({ ok: false, kind: 'unresolved', message: 'could not resolve host' }))
        assert.strict.deepEqual(r, rr)
    })

    //逾時與「查無此名」分開回報: 前者不代表名稱不存在, curl階對呼叫端給定之起點據此續行
    it('查詢逾時者為timeout; 查詢自行以錯誤結束者(含其代碼為ETIMEOUT)為unresolved', async function() {
        let bads = [
            () => new Promise(() => {}),
            async () => {
                throw Object.assign(new Error('x'), { code: 'ENOTFOUND' })
            },
            async () => {
                throw Object.assign(new Error('x'), { code: 'ETIMEOUT' })
            },
            () => Promise.reject(),
        ]
        let r = []
        for (let _lookup of bads) {
            r.push(await createAddressGuard({ _lookup }).begin('http://pub.invalid/', 50))
        }
        let rr = ['timeout', 'unresolved', 'unresolved', 'unresolved'].map((kind) => ({ ok: false, kind, message: 'could not resolve host' }))
        assert.strict.deepEqual(r, rr)
    })

    //以假時鐘量等待上限; 只換setTimeout, 逾時由wsemi之pmTimeout以它計時
    it('查不到仍會續行者(isOptional)至多等3秒, 給定之時限較短者從之; 查不到即失敗者照給定之時限', async function() {

        //回傳[時限前1毫秒是否已結束, 到時限是否已結束]
        let cell = async (ms, isOptional, at) => {
            mock.timers.enable({ apis: ['setTimeout'] })
            try {
                let done = false
                createAddressGuard({ _lookup: () => new Promise(() => {}) }).begin('http://pub.invalid/', ms, isOptional).then(() => {
                    done = true
                })
                let flush = () => new Promise((resolve) => setImmediate(resolve))
                await flush()
                mock.timers.tick(at - 1)
                await flush()
                let before = done
                mock.timers.tick(1)
                await flush()
                return [before, done]
            }
            finally {
                mock.timers.reset()
            }
        }
        let r = [await cell(15000, true, 3000), await cell(200, true, 200), await cell(15000, false, 15000)]
        let rr = [[false, true], [false, true], [false, true]]
        assert.strict.deepEqual(r, rr)
    })

    it('查不到之結果於同一次嘗試內只供isOptional者沿用; 查得者與另一次嘗試皆重查', async function() {
        let _lookup = mkLookup()
        let count = async (steps) => {
            let g = createAddressGuard({ _lookup })
            _lookup.calls.length = 0
            for (let [fn, url, isOptional] of steps) {
                await g[fn](url, 1000, isOptional)
            }
            return _lookup.calls.length
        }
        let fail = 'http://fail.invalid/'
        let pub = 'http://pub.invalid/'
        let r = [
            await count([['begin', fail, true], ['next', fail + 'b', true], ['next', 'https://fail.invalid:8443/', true]]),
            await count([['begin', fail, true], ['next', fail, false], ['next', fail, true]]),
            await count([['begin', pub, true], ['next', fail, true], ['next', 'http://next-fail.invalid/', true]]),
            await count([['begin', pub, true], ['next', pub, true], ['next', pub, true]]),
            await count([['begin', fail, true]]),
        ]
        let rr = [1, 2, 3, 3, 1]
        assert.strict.deepEqual(r, rr)
    })

    it('查不到而沿用者, 其後查得內網之他主機照擋; 沿用之結果與首次相同', async function() {
        let _lookup = mkLookup()
        let g = createAddressGuard({ _lookup })
        let r = [
            await g.begin('http://fail.invalid/', 1000, true),
            await g.next('http://fail.invalid/b', 1000, true),
            (await g.next('http://next-in.invalid/', 1000, true)).kind,
            (await g.next('http://10.0.0.1/', 1000, true)).kind,
        ]
        let miss = { ok: false, kind: 'unresolved', message: 'could not resolve host' }
        assert.strict.deepEqual(r, [miss, miss, 'internal', 'internal'])
    })

    //透明代理之fake-ip模式以198.18.0.0/15回答所有主機名: 由DNS查得者不算內網, 網址直接寫者仍算
    it('DNS查得198.18.0.0/15(含IPv4對映之IPv6寫法)者通過並釘住, 其後照常設限; 混有其他內網者仍擋', async function() {
        let at = (...list) => async () => list.map((address) => ({ address }))
        let r = []
        for (let address of ['198.18.0.23', '198.19.255.255', '::ffff:198.18.0.23', '::ffff:c612:17']) {
            let g = createAddressGuard({ _depth: 1, _lookup: at(address) })
            r.push([await g.begin('http://a.invalid/', 1000), (await g.next('http://b.invalid/', 1000)).ok, (await g.next('http://127.0.0.1/', 1000)).kind])
        }
        let rr = ['198.18.0.23', '198.19.255.255', '::ffff:198.18.0.23', '::ffff:c612:17'].map((v) => [{ ok: true, addrs: [v] }, true, 'internal'])
        assert.strict.deepEqual(r, rr)

        let others = []
        for (let list of [['198.18.0.23', '10.0.0.1'], ['198.17.255.255'], ['198.20.0.0']]) {
            let t = await createAddressGuard({ _depth: 1, _lookup: at(...list) }).begin('http://a.invalid/', 1000)
            others.push(t.ok ? 'ok' : t.kind)
        }
        assert.strict.deepEqual(others, ['internal', 'ok', 'ok'])

        //呼叫端給定之起點不因此解除限制
        let given = createAddressGuard({ _lookup: at('198.18.0.23') })
        await given.begin('http://a.invalid/', 1000)
        assert.strict.equal((await given.next('http://192.168.0.9/', 1000)).kind, 'internal')
    })

    it('網址直接寫198.18.0.0/15之位址者仍為內網', async function() {
        let r = []
        for (let host of ['198.18.0.23', '[::ffff:198.18.0.23]']) {
            let given = createAddressGuard({ _lookup: mkLookup() })
            await given.begin('http://pub.invalid/', 1000)
            r.push((await createAddressGuard({ _depth: 1 }).begin(`http://${host}/`, 1000)).kind, (await given.next(`http://${host}/`, 1000)).kind)
        }
        let rr = ['internal', 'internal', 'internal', 'internal']
        assert.strict.deepEqual(r, rr)
    })

    it('設限後頁面停在非http/https者: 推導擋, 給定放行; 不設限者不判', async function() {
        let _lookup = mkLookup()
        let given = createAddressGuard({ _lookup })
        let derived = createAddressGuard({ _lookup, _depth: 1 })
        let free = createAddressGuard({ _lookup })
        await given.begin('http://pub.invalid/', 1000)
        await derived.begin('http://pub.invalid/', 1000)
        await free.begin('http://127.0.0.1/', 1000)
        let r = [
            (await given.next('about:blank', 1000)).ok,
            (await derived.next('about:blank', 1000)).ok,
            (await free.next('about:blank', 1000)).ok,
            (await given.next('HTTP://127.0.0.1/', 1000)).ok,
        ]
        let rr = [true, false, true, false]
        assert.strict.deepEqual(r, rr)
    })

    it('訊息依來源而異, 網址經遮罩', async function() {
        let _lookup = mkLookup()
        let given = createAddressGuard({ _lookup })
        await given.begin('http://pub.invalid/', 1000)
        let r = [
            (await given.next('http://127.0.0.1/?token=abc', 1000)).message,
            (await createAddressGuard({ _depth: 2 }).begin('http://u:p@127.0.0.1/', 1000)).message,
            internalMessage('target', 'http://127.0.0.1/?token=abc'),
        ]
        let rr = [
            'redirected to an internal address: http://127.0.0.1/?token=***',
            'derived fetch resolved to an internal address: http://***@127.0.0.1/',
            'redirect target is an internal address: http://127.0.0.1/?token=***',
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('isInternalUrl: 解不出主機名者視為內網', function() {
        let r = ['http://example.com/', 'http://127.0.0.1/', 'about:blank', 'abc', '', undefined].map(isInternalUrl)
        let rr = [false, true, true, true, true, true]
        assert.strict.deepEqual(r, rr)
    })

})


describe('位址檢查: curl階之引數', function() {

    //記錄每次執行之引數與選項, 依序回傳stdouts(用盡沿用最後一個)
    let mkExec = (stdouts = [pageOf('x') + '\n\n200']) => {
        let calls = []
        let fn = async (args, execOpt) => {
            calls.push({ args, execOpt })
            return { stdout: stdouts[Math.min(calls.length, stdouts.length) - 1] }
        }
        fn.calls = calls
        return fn
    }
    let argOf = (args, k) => {
        let i = args.indexOf(k)
        return i >= 0 ? args[i + 1] : null
    }
    let run = (url, opt) => withProxyEnv(opt.vars || {}, () => fetchWebByCurl(url, { maxRetries: 0, useShowLog: false, ...opt }))

    //重試之退避由3秒起; 以立即觸發之計時器略過等待, 所涉各案不驗等待時間
    let withoutWait = async (fn) => {
        let orig = globalThis.setTimeout
        globalThis.setTimeout = (f, ms, ...rest) => orig(f, ms >= 3000 && ms <= 15000 ? 0 : ms, ...rest)
        try {
            return await fn()
        }
        finally {
            globalThis.setTimeout = orig
        }
    }
    let at = (...list) => async () => list.map((address) => ({ address }))

    it('--resolve之主機與網址之hostname逐字相同(含尾端點), 埠依協定預設或網址, 位址以逗號相接且IPv6加方括號', async function() {
        let cases = [
            ['http://a.invalid/x', at('8.8.8.8')],
            ['https://a.invalid/x', at('8.8.8.8', '1.1.1.1')],
            ['http://a.invalid.:8080/x', at('8.8.8.8')],
            ['https://a.invalid:8443/x', at('2606:4700:4700::1111', '8.8.8.8')],
            ['http://A.Invalid/x', at('8.8.8.8')],
            ['http://-a.invalid/x', at('8.8.8.8')],
            ['http://in.invalid/x', at('10.0.0.1')],
            ['http://8.8.8.8/x', at('8.8.8.8')],
        ]
        let r = []
        for (let [url, _lookup] of cases) {
            let _execCurl = mkExec()
            await run(url, { _lookup, _execCurl })
            let { args } = _execCurl.calls[0]
            r.push([argOf(args, '--resolve'), args.at(-1), args.includes('--noproxy')])
        }
        let rr = [
            ['a.invalid:80:8.8.8.8', 'http://a.invalid/x', false],
            ['a.invalid:443:8.8.8.8,1.1.1.1', 'https://a.invalid/x', false],
            ['a.invalid.:8080:8.8.8.8', 'http://a.invalid.:8080/x', false],
            ['a.invalid:8443:[2606:4700:4700::1111],8.8.8.8', 'https://a.invalid:8443/x', false],
            ['a.invalid:80:8.8.8.8', 'http://a.invalid/x', false],

            //以'-'起頭之主機名: curl視為移除該筆, 須前置'+'
            ['+-a.invalid:80:8.8.8.8', 'http://-a.invalid/x', false],
            ['in.invalid:80:10.0.0.1', 'http://in.invalid/x', false],
            [null, 'http://8.8.8.8/x', false],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('固定引數: 不展開、收到轉址即結束(不發第二個請求)、只允許http與https; 子行程選項不變', async function() {
        let _execCurl = mkExec()
        await run('http://a.invalid/x', { _lookup: at('8.8.8.8'), _execCurl, timeoutMs: 3000 })
        let { args, execOpt } = _execCurl.calls[0]
        let sec = Number(argOf(args, '--max-time'))
        let r = [
            args.slice(0, 8),
            argOf(args, '--proto'),
            argOf(args, '--write-out'),
            sec > 2 && sec <= 3,
            execOpt.timeout > 7000 && execOpt.timeout <= 8000,
            [execOpt.encoding, execOpt.maxBuffer, execOpt.windowsHide, 'input' in execOpt],

            //-L若無--max-redirs 0相隨, curl會自行跟隨而使中途位址不經檢查
            [argOf(args, '--max-redirs'), args.filter((v) => v === '--max-redirs').length, args.includes('--no-location')],
        ]
        let rr = [
            ['-s', '--compressed', '--globoff', '-L', '--max-redirs', '0', '--proto', '=http,https'],
            '=http,https',
            '\n%{redirect_url}\tcontent-type:%{content_type}\n%{http_code}',
            true,
            true,

            //輸出取位元組, 編碼由decodeHtml決定
            ['buffer', 10 * 1024 * 1024, true, false],
            ['0', 1, false],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('代理環境變數依該跳之協定取用: 適用者查不到名稱仍執行且加空之--noproxy, 不適用者0次執行', async function() {
        let fail = async () => {
            throw new Error('x')
        }
        let px = 'http://127.0.0.1:9/'
        let isWin = process.platform === 'win32'
        let cases = [
            ['http://a.invalid/', {}],
            ['http://a.invalid/', { https_proxy: px }],
            ['https://a.invalid/', { http_proxy: px }],
            ['http://a.invalid/', { http_proxy: '' }],
            ['http://a.invalid/', { http_proxy: px }],
            ['http://a.invalid/', { all_proxy: px }],
            ['http://a.invalid/', { ALL_PROXY: px }],
            ['https://a.invalid/', { https_proxy: px }],
            ['https://a.invalid/', { HTTPS_PROXY: px }],
            ['https://a.invalid/', { all_proxy: px }],
            ['https://a.invalid/', { ALL_PROXY: px }],

            //大寫之HTTP_PROXY: curl只認小寫; Windows之環境變數不分大小寫, 故與小寫同
            ['http://a.invalid/', { HTTP_PROXY: px }],
        ]
        let r = []
        for (let [url, vars] of cases) {
            for (let _depth of [0, 1]) {
                let _execCurl = mkExec()
                let t = await run(url, { _lookup: fail, _execCurl, _depth, vars })
                let args = _execCurl.calls[0]?.args || []
                r.push([_execCurl.calls.length, argOf(args, '--noproxy'), args.includes('--resolve'), t.message])
            }
        }
        let no = [0, null, false, 'could not resolve host']
        let yes = [1, '', false, undefined]
        let rr = [...Array(8).fill(no), ...Array(14).fill(yes), ...Array(2).fill(isWin ? yes : no)]
        assert.strict.deepEqual(r, rr)
    })

    it('查詢失敗之各種形狀, 於無代理與有代理皆依同一處置; 只有逾時不同: 給定之起點由curl自行查詢', async function() {
        let fails = [
            async () => {
                throw new Error('x')
            },
            async () => [],
            async () => ({}),
            () => new Promise(() => {}), //逾時
        ]
        let r = []
        for (let _lookup of fails) {
            for (let vars of [{}, { http_proxy: 'http://127.0.0.1:9/' }]) {
                for (let _depth of [0, 1]) {
                    let _execCurl = mkExec()
                    let t = await run('http://a.invalid/', { _lookup, _execCurl, _depth, vars, timeoutMs: 1000 })
                    r.push([t.status, t.reason, t.message, _execCurl.calls.length])
                }
            }
        }
        let no = ['error', 'curl-error', 'could not resolve host', 0]
        let yes = ['success', undefined, undefined, 1]
        let rr = [...Array(3).fill([no, no, yes, yes]).flat(), yes, no, yes, yes]
        assert.strict.deepEqual(r, rr)
    })

    it('給定之起點查詢逾時: 不釘住亦不指定代理處置, 其後之轉址照公開起點設限; 其後之主機逾時者失敗', async function() {
        let hang = () => new Promise(() => {})
        let cell = async (to, _lookup) => {
            let _execCurl = mkExec(to ? ['\n' + to + '\n302', pageOf('x') + '\n\n200'] : undefined)
            let t = await run('http://a.invalid/x', { _lookup, _execCurl, timeoutMs: 1000 })
            let { args } = _execCurl.calls[0]
            return [t.status, t.reason, t.message, args.includes('--resolve'), args.includes('--noproxy'), args.at(-1), _execCurl.calls.length]
        }
        let first = [false, false, 'http://a.invalid/x']
        let r = [
            await cell(null, hang),
            await cell('http://8.8.8.8/b', hang),
            await cell('http://10.0.0.1/b', hang),
            await cell('http://b.invalid/b', async (h) => (h === 'a.invalid' ? hang() : [{ address: '10.0.0.1' }])),
            await cell('http://b.invalid/b', hang),
        ]
        let rr = [
            ['success', undefined, undefined, ...first, 1],
            ['success', undefined, undefined, ...first, 2],
            ['error', 'internal-address', 'redirected to an internal address: http://10.0.0.1/b', ...first, 1],
            ['error', 'internal-address', 'redirected to an internal address: http://b.invalid/b', ...first, 1],
            ['error', 'curl-error', 'could not resolve host', ...first, 1],
        ]
        assert.strict.deepEqual(r, rr)
    })

    //起點在內網者本不設限; 只因首次查詢逾時而照公開起點設限者, 轉到同一主機時不可報為終態
    it('給定之起點查詢逾時, 其後轉到同一主機而查得在內網者: 該次可重試而失敗, 重試時重新判定起點而成功; 他主機在內網者照擋', async function() {
        let mk = (redirectTo) => {
            let n = 0
            let _lookup = (h) => {
                n += 1
                return n === 1 ? new Promise(() => {}) : Promise.resolve([{ address: '10.0.0.5' }])
            }

            //第一次嘗試之起點, 其後每次嘗試皆為起點轉址再取得內容
            let urls = []
            let _execCurl = async (args) => {
                let url = args.at(-1)
                urls.push(url)
                return { stdout: url.endsWith('/') ? '\n' + redirectTo + '\n302' : pageOf('x') + '\n\n200' }
            }
            return { _lookup, _execCurl, urls }
        }
        let view = (t) => [t.status, t.reason, t.message, t.attempts, t.finalUrl]
        let r = []
        for (let [to, maxRetries] of [['http://wiki.invalid/login', 0], ['http://wiki.invalid/login', 1], ['http://other.invalid/login', 1]]) {
            let { urls, ...opt } = mk(to)
            let t = await withoutWait(() => run('http://wiki.invalid/', { ...opt, maxRetries, timeoutMs: 1000 }))
            r.push([...view(t), urls.length])
        }
        let rr = [
            ['error', 'curl-error', 'start host was resolved too late to be checked', 1, undefined, 1],
            ['success', undefined, undefined, 2, 'http://wiki.invalid/login', 3],
            ['error', 'internal-address', 'redirected to an internal address: http://other.invalid/login', 1, 'http://other.invalid/login', 1],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('命令列過長而起不了curl者不重試, 其他起不來之錯誤照常重試', async function() {
        let r = []
        for (let code of ['ENAMETOOLONG', 'E2BIG', 'EAGAIN']) {
            let n = 0
            let _execCurl = async () => {
                n += 1
                throw Object.assign(new Error('spawn ' + code), { code })
            }
            let t = await withoutWait(() => run('http://8.8.8.8/a', { _execCurl, maxRetries: 2 }))
            r.push([code, t.reason, t.message, t.attempts, n])
        }
        let rr = [
            ['ENAMETOOLONG', 'curl-error', 'spawn ENAMETOOLONG', 1, 1],
            ['E2BIG', 'curl-error', 'spawn E2BIG', 1, 1],
            ['EAGAIN', 'curl-error', 'spawn EAGAIN', 3, 3],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('有適用代理而本機查不到名稱時, 同一主機之多次轉址只查一次; 無代理者逐跳重查', async function() {
        let cell = async (vars, _lookup) => {
            let n = 0
            let fn = async (h) => {
                n += 1
                return _lookup(h, n)
            }
            let _execCurl = mkExec([...[1, 2, 3].map((i) => `\nhttp://a.invalid/${i}\n302`), pageOf('x') + '\n\n200'])
            let t = await run('http://a.invalid/0', { _lookup: fn, _execCurl, vars })
            return [t.status, _execCurl.calls.length, n]
        }
        let fail = async () => []
        let r = [await cell({ http_proxy: 'http://127.0.0.1:9/' }, fail), await cell({ http_proxy: 'http://127.0.0.1:9/' }, at('8.8.8.8')), await cell({}, at('8.8.8.8'))]
        let rr = [['success', 4, 1], ['success', 4, 4], ['success', 4, 4]]
        assert.strict.deepEqual(r, rr)
    })

    it('查不到仍會續行者(有適用代理, 或給定之起點)查詢卡住時只用一半之剩餘時間, 其餘留給抓取', async function() {
        let secs = []
        for (let o of [{ vars: { http_proxy: 'http://127.0.0.1:9/' } }, { vars: { http_proxy: 'http://127.0.0.1:9/' }, _depth: 1 }, {}]) {
            let _execCurl = mkExec()
            await run('http://a.invalid/', { _lookup: () => new Promise(() => {}), _execCurl, timeoutMs: 1000, ...o })
            secs.push(Number(argOf(_execCurl.calls[0].args, '--max-time')))
        }
        let r = secs.map((sec) => sec > 0.2 && sec <= 0.51)
        let rr = [true, true, true]
        assert.strict.deepEqual(r, rr, String(secs))
    })

    it('推導之抓取而名稱指向內網時, 不論代理如何設定皆擋且0次執行', async function() {
        let px = 'http://127.0.0.1:9/'
        let r = []
        for (let vars of [{ https_proxy: px }, { http_proxy: px, no_proxy: 'a.invalid' }, { http_proxy: px }, { all_proxy: px }]) {
            let _execCurl = mkExec()
            let t = await run('http://a.invalid/x', { _lookup: at('10.0.0.1'), _execCurl, _depth: 1, vars, maxRetries: 2 })
            r.push([t.reason, t.message, t.finalUrl, t.attempts, _execCurl.calls.length])
        }
        let rr = r.map(() => ['internal-address', 'derived fetch resolved to an internal address: http://a.invalid/x', 'http://a.invalid/x', 1, 0])
        assert.strict.deepEqual(r, rr)
    })

    it('跳與跳之間已用盡總時限者回redirects exceeded timeoutMs, 可重試', async function() {
        this.timeout(30000)
        let n = 0
        let _execCurl = async () => {
            n += 1
            await new Promise((resolve) => setTimeout(resolve, 1050))
            return { stdout: '\nhttp://8.8.8.8/b\n302' }
        }
        let t = await run('http://8.8.8.8/a', { _execCurl, timeoutMs: 1000, maxRetries: 1 })
        let r = [t.reason, t.message, t.attempts, n]
        let rr = ['curl-error', 'redirects exceeded timeoutMs', 2, 2]
        assert.strict.deepEqual(r, rr)
    })

    //以替身時鐘取代performance.now(), 使界線可精確判定; 名稱查詢之逾時仍用真實計時器
    let withClock = async (f) => {
        let clock = { now: 5000 }
        performance.now = () => clock.now
        try {
            return await f(clock)
        }
        finally {
            delete performance.now
        }
    }

    it('總時限恰剩0毫秒即為用盡, 剩1毫秒仍續抓', async function() {
        let r = []
        for (let used of [999, 1000, 1001]) {
            r.push(await withClock(async (clock) => {
                let n = 0
                let _execCurl = async () => {
                    n += 1
                    clock.now += n === 1 ? used : 0
                    return { stdout: n === 1 ? '\nhttp://8.8.8.8/b\n302' : pageOf('x') + '\n\n200' }
                }
                let t = await run('http://8.8.8.8/a', { _execCurl, timeoutMs: 1000 })
                return [used, t.status, t.message, n]
            }))
        }
        let rr = [
            [999, 'success', undefined, 2],
            [1000, 'error', 'redirects exceeded timeoutMs', 1],
            [1001, 'error', 'redirects exceeded timeoutMs', 1],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('交給curl之時限扣除查名稱用去之時間, 至少1毫秒(0代表不限時); 子行程之時限多5秒且不超過計時上限', async function() {
        let r = []
        for (let [used, timeoutMs] of [[0, 1000], [400, 1000], [1000, 1000], [5000, 1000], [0, 2147483647]]) {
            r.push(await withClock(async (clock) => {
                let _lookup = async () => {
                    clock.now += used
                    return [{ address: '8.8.8.8' }]
                }
                let _execCurl = mkExec()
                await run('http://a.invalid/', { _lookup, _execCurl, timeoutMs })
                let { args, execOpt } = _execCurl.calls[0]
                return [argOf(args, '--max-time'), execOpt.timeout]
            }))
        }
        let rr = [['1', 6000], ['0.6', 5600], ['0.001', 5001], ['0.001', 5001], ['2147482', 2147483647]]
        assert.strict.deepEqual(r, rr)
    })

    //curl各版之redirect_url是否回報目標自帶之帳密不一(8.23.0不回報), 未回報者無從得知, 沿用原帳密
    it('同來源之轉址沿用原帳密, 僅curl之redirect_url有回報帳密時以其為準; 跨來源一律不帶', async function() {
        let r = []
        for (let to of ['http://8.8.8.8/y', 'http://c@8.8.8.8/y', 'http://:d@8.8.8.8/y', 'http://c:d@1.1.1.1/y']) {
            let _execCurl = mkExec(['\n' + to + '\n302', pageOf('x') + '\n\n200'])
            await run('http://a:b@8.8.8.8/x', { _execCurl })
            r.push(_execCurl.calls[1].args.at(-1))
        }
        let rr = ['http://a:b@8.8.8.8/y', 'http://c@8.8.8.8/y', 'http://:d@8.8.8.8/y', 'http://1.1.1.1/y']
        assert.strict.deepEqual(r, rr)
    })

    it('對外之finalUrl一律不含帳密(未轉址、同來源轉址、跨來源轉址); 送給curl之網址照帶', async function() {
        let r = []
        for (let to of [null, 'http://8.8.8.8/y?a=1#b', 'http://c:d@1.1.1.1/y']) {
            let _execCurl = mkExec(to ? ['\n' + to + '\n302', pageOf('x') + '\n\n200'] : undefined)
            let t = await run('http://a:b@8.8.8.8/x', { _execCurl })
            r.push([t.url, t.finalUrl, _execCurl.calls[0].args.at(-1)])
        }
        let sent = 'http://a:b@8.8.8.8/x'
        let rr = [[sent, 'http://8.8.8.8/x', sent], [sent, 'http://8.8.8.8/y?a=1#b', sent], [sent, 'http://1.1.1.1/y', sent]]
        assert.strict.deepEqual(r, rr)

        let t = await run('http://u:p@a.invalid/x', { _lookup: at('10.0.0.1'), _execCurl: mkExec(), _depth: 1 })
        assert.strict.deepEqual([t.reason, t.finalUrl], ['internal-address', 'http://a.invalid/x'])
    })

    it('轉址目標解不出網址者失敗且不重試', async function() {
        let _execCurl = mkExec(['\nhttp://[x\n302'])
        let t = await run('http://8.8.8.8/a', { _execCurl, maxRetries: 2 })
        let r = [t.reason, t.message, t.attempts]
        let rr = ['curl-error', 'invalid redirect url', 1]
        assert.strict.deepEqual(r, rr)
    })

    //真curl以-L --max-redirs 0執行時, 收到轉址即以離開碼47結束, 狀態碼與目標在錯誤之stdout
    it('離開碼47且帶轉址目標者視為收到轉址; 無目標、無stdout或其他離開碼者照原錯誤失敗', async function() {
        let toB = '\nhttp://8.8.8.8/b\n302'
        let cases = [
            [{ code: 47, stdout: toB }, ['success', undefined, 200, 2]],
            [{ code: 47, stdout: '\n\n302' }, ['error', 'boom', undefined, 1]],
            [{ code: 47, stdout: '\nhttp://8.8.8.8/b\n000' }, ['error', 'boom', undefined, 1]],
            [{ code: 47 }, ['error', 'boom', undefined, 1]],
            [{ code: 18, stdout: toB }, ['error', 'boom', undefined, 1]],
            [{ code: 'ENOENT', stdout: toB }, ['error', 'boom', undefined, 1]],
        ]
        let r = []
        for (let [extra] of cases) {
            let n = 0
            let _execCurl = async () => {
                n += 1
                if (n === 1) {
                    throw Object.assign(new Error('boom'), extra)
                }
                return { stdout: pageOf('x') + '\n\n200' }
            }
            let t = await run('http://8.8.8.8/a', { _execCurl })
            r.push([t.status, t.message, t.httpCode, n])
        }
        assert.strict.deepEqual(r, cases.map(([, want]) => want))
    })

    it('收過狀態碼之後以任何原因失敗者皆帶httpCode(最近一次收到者, 含轉址); 從未收到者不帶', async function() {
        let S503 = pageOf('x') + '\n\n503'
        let to = (url) => '\n' + url + '\n302'
        let dns = (list) => {
            let n = 0
            return async () => {
                n += 1
                return list[n - 1] ? [{ address: list[n - 1] }] : []
            }
        }
        let boom = async () => {
            throw new Error('conn')
        }
        let seq = (list) => {
            let n = 0
            return async () => {
                n += 1
                let v = list[Math.min(n, list.length) - 1]
                return typeof v === 'function' ? v() : { stdout: v }
            }
        }
        let cases = {
            '503後查不到名稱': [{ maxRetries: 1, _lookup: dns(['8.8.8.8']), _execCurl: seq([S503]) }, ['could not resolve host', 503]],
            '503後連線失敗': [{ maxRetries: 1, _lookup: at('8.8.8.8'), _execCurl: seq([S503, boom]) }, ['conn', 503]],
            '503後轉到內網': [{ maxRetries: 1, _lookup: at('8.8.8.8'), _execCurl: seq([S503, to('http://10.0.0.1/')]) }, ['redirected to an internal address: http://10.0.0.1/', 302]],
            '轉址後連線失敗': [{ _lookup: at('8.8.8.8'), _execCurl: seq([to('http://a.invalid/b'), boom]) }, ['conn', 302]],
            '轉址後查不到名稱': [{ _lookup: dns(['8.8.8.8']), _execCurl: seq([to('http://a.invalid/b')]) }, ['could not resolve host', 302]],
            '轉址過多': [{ _lookup: at('8.8.8.8'), _execCurl: seq([to('http://a.invalid/b')]) }, ['too many redirects (max 20)', 302]],
            '協定不支援': [{ _lookup: at('8.8.8.8'), _execCurl: seq([to('ftp://a.invalid/b')]) }, ['unsupported redirect protocol', 302]],
            '內容過短': [{ _lookup: at('8.8.8.8'), _execCurl: seq(['x\n\n200']) }, ['response too short (1 chars)', 200]],
            '狀態404': [{ _lookup: at('8.8.8.8'), _execCurl: seq([pageOf('x') + '\n\n404']) }, ['HTTP 404', 404]],
            '從未收到': [{ _lookup: at('8.8.8.8'), _execCurl: boom }, ['conn', undefined]],
            '從未收到而查不到名稱': [{ _lookup: dns([]), _execCurl: boom }, ['could not resolve host', undefined]],
        }
        let r = {}
        await withoutWait(async () => {
            for (let [k, [o]] of Object.entries(cases)) {
                let t = await run('http://a.invalid/x', o)
                r[k] = [t.message, t.httpCode]
            }
        })
        let rr = Object.fromEntries(Object.entries(cases).map(([k, [, want]]) => [k, want]))
        assert.strict.deepEqual(r, rr)
    })

    it('第二跳開始時剩餘不足1秒者, 仍以剩餘之毫秒數抓取(不進位為1秒, 亦不視為不限時)', async function() {
        let r = await withClock(async (clock) => {
            let secs = []
            let _execCurl = async (args) => {
                secs.push(argOf(args, '--max-time'))
                clock.now += secs.length === 1 ? 1300 : 0
                return { stdout: secs.length === 1 ? '\nhttp://8.8.8.8/b\n302' : pageOf('x') + '\n\n200' }
            }
            let t = await run('http://8.8.8.8/a', { _execCurl, timeoutMs: 2000 })
            return [t.status, secs]
        })
        let rr = ['success', ['2', '0.7']]
        assert.strict.deepEqual(r, rr)
    })

    //README〈Options for fetchWeb〉: timeoutMs不足1秒者以1秒計, 其餘照原值傳給curl
    it('時限照所給之毫秒數傳給curl, 不足1秒者以1秒計', async function() {
        let r = await withClock(async () => {
            let secs = []
            for (let timeoutMs of [1, 999, 1000, 1001, 1500, 1999, 2500]) {
                let _execCurl = mkExec()
                await run('http://8.8.8.8/a', { _execCurl, timeoutMs })
                secs.push(argOf(_execCurl.calls[0].args, '--max-time'))
            }
            return secs
        })
        let rr = ['1', '1', '1', '1.001', '1.5', '1.999', '2.5']
        assert.strict.deepEqual(r, rr)
    })

    it('多行內容之換行與首尾空白原樣取回', async function() {
        let html = '\n <p>' + 'x'.repeat(200) + '</p>\n\n<p>b</p>\n200\n \n'
        let t = await run('http://8.8.8.8/a', { _execCurl: mkExec([html + '\n\n200']) })
        let r = [t.status, t.html, t.httpCode]
        let rr = ['success', html, 200]
        assert.strict.deepEqual(r, rr)
    })

    it('沒有內容, 或輸出不足兩行者: 內容計0字, 不當成轉址', async function() {
        let r = []
        for (let stdout of ['\n\n200', '\n302', '302']) {
            let _execCurl = mkExec([stdout])
            let t = await run('http://8.8.8.8/a', { _execCurl })
            r.push([t.reason, t.message, t.httpCode, _execCurl.calls.length])
        }
        let rr = [200, 302, 302].map((httpCode) => ['empty-response', 'response too short (0 chars)', httpCode, 1])
        assert.strict.deepEqual(r, rr)
    })

    it('3xx而無轉址目標、非3xx而有轉址目標者皆為最終回應', async function() {
        let r = []
        for (let stdout of [pageOf('x') + '\n\n300', pageOf('x') + '\nhttp://8.8.8.8/b\n200', pageOf('x') + '\nhttp://8.8.8.8/b\n400']) {
            let _execCurl = mkExec([stdout])
            let t = await run('http://8.8.8.8/a', { _execCurl })
            r.push([t.status, t.httpCode, _execCurl.calls.length])
        }
        let rr = [['success', 300, 1], ['success', 200, 1], ['error', 400, 1]]
        assert.strict.deepEqual(r, rr)
    })

})
