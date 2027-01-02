import assert from 'assert'
import wpw from 'w-playwright'
import fetchWebByPlaywrightHeadless from '../src/fetchWebByPlaywrightHeadless.mjs'
import fetchWebByPlaywrightHead from '../src/fetchWebByPlaywrightHead.mjs'
import fetchWeb from '../src/fetchWeb.mjs'
import { VERIFY_SELECTORS, CF_FRAME_HOST } from '../src/challengeResources.mjs'
import guardFacts from './tools/guardFacts.mjs'
import './tools/noBrowser.mjs'


//接線測試: 本套件之瀏覽器啟動一律經 w-playwright(其規則帳本 R-PW-WIRING;設計 §5.1 本套件之列)
//
//本套件之啟動點全集只有一處: src/runPlaywright.mjs 之 _runOnce(無頭與有頭兩階以 cfg.launch 區分),
//fetchWeb 之 'playwright'、'playwright-headed' 兩法亦經由它。故本檔對兩階各自斷言其送出之選項含守門。
//
//被替身取代之部分: w-playwright 之 BrowserType(真 Playwright 之 chromium)。替身收到的是 w-playwright
//合併後之選項(含環境、版本、登入守門之前置檢查), 替身不呼叫 next(), 故本檔不啟動任何瀏覽器;
//替身拋錯使單次嘗試在導航前結束。真啟動之路徑(next())由 test/tools/sharedChrome.mjs 於 api- 檔走過


let FAKE_ERR = 'pm-wiring-fake-launch'


//以替身記錄每次啟動收到之合併後選項; 替身一律拋錯, 不啟動瀏覽器
function useFakeBrowserType() {
    let calls = []
    let restore = null
    before(function() {
        restore = wpw.setBrowserTypeForTest({
            launch: async (merged) => {
                calls.push(merged)
                throw new Error(FAKE_ERR)
            },
        })
    })
    after(function() {
        if (restore) {
            restore()
            restore = null
        }
    })
    return {
        calls,
        reset: () => {
            calls.length = 0
        },
    }
}


describe('瀏覽器啟動經w-playwright之接線', function() {

    let fk = useFakeBrowserType()

    beforeEach(function() {
        fk.reset()
    })

    it('無頭階: 送出之選項含守門且保留本階之啟動設定', async function() {
        this.timeout(60000)
        let t = await fetchWebByPlaywrightHeadless('http://127.0.0.1:1/wiring', { maxRetries: 0 })
        let m = fk.calls[0] || {}
        let r = [
            fk.calls.length, //R-PW-WIRING: 替身之呼叫次數>0(未經w-playwright即為0)
            m.headless, //本階之設定: 無頭
            m.channel, //本階之設定: 系統Chrome(README: 須安裝Google Chrome)
            guardFacts(m.args || []), //R-PW-WIRING: args恰一串--disable-features、為最後一個元素、含守門功能與Playwright預設清單
            [t.status, t.reason, t.attempts], //啟動失敗仍依既有契約回playwright-error, 不reject
        ]
        let rr = [
            1,
            true,
            'chrome',
            { nDisable: 1, disableIsLast: true, hasGuard: true, hasAllDefaults: true },
            ['error', 'playwright-error', 1],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('有頭階: 送出之選項含守門且保留本階之啟動設定與反偵測參數', async function() {
        this.timeout(60000)
        let t = await fetchWebByPlaywrightHead('http://127.0.0.1:1/wiring', { maxRetries: 0 })
        let m = fk.calls[0] || {}
        let args = m.args || []
        let r = [
            fk.calls.length, //R-PW-WIRING: 替身之呼叫次數>0
            m.headless, //本階之設定: 有頭
            m.channel, //本階之設定: 系統Chrome
            args.includes('--disable-blink-features=AutomationControlled'), //本階之反偵測參數經合併後仍在(--disable-blink-features非功能開關, 不被吸收)
            guardFacts(args), //R-PW-WIRING: 恰一串、居末、含守門與預設清單
            [t.status, t.reason, t.attempts],
        ]
        let rr = [
            1,
            false,
            'chrome',
            true,
            { nDisable: 1, disableIsLast: true, hasGuard: true, hasAllDefaults: true },
            ['error', 'playwright-error', 1],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('重試之每次嘗試皆經w-playwright啟動', async function() {
        this.timeout(60000)
        //maxRetries=1: 含初始共2次嘗試, 每次嘗試各自啟動瀏覽器(runPlaywright之單次嘗試擁有browser生命週期)
        let t = await fetchWebByPlaywrightHeadless('http://127.0.0.1:1/wiring', { maxRetries: 1 })
        let r = [t.attempts, fk.calls.length, fk.calls.every((m) => guardFacts(m.args || []).hasGuard)]
        let rr = [2, 2, true]
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWeb之playwright與playwright-headed兩法皆經w-playwright', async function() {
        this.timeout(60000)
        let a = await fetchWeb('http://127.0.0.1:1/wiring', { method: 'playwright', maxRetries: 0, useShowLog: false })
        let b = await fetchWeb('http://127.0.0.1:1/wiring', { method: 'playwright-headed', maxRetries: 0, useShowLog: false })
        let r = [
            a.status,
            b.status,
            fk.calls.map((m) => m.headless), //兩法依序為無頭、有頭
            fk.calls.map((m) => guardFacts(m.args || []).disableIsLast && guardFacts(m.args || []).hasGuard),
        ]
        let rr = ['error', 'error', [true, false], [true, true]]
        assert.strict.deepEqual(r, rr)
    })

    it('w-playwright拒絕之環境(PWDEBUG)不呼叫BrowserType, 回playwright-error且訊息為其固定詞彙', async function() {
        this.timeout(60000)
        let k = 'PWDEBUG'
        let had = Object.prototype.hasOwnProperty.call(process.env, k)
        let v0 = process.env[k]
        process.env[k] = '1'
        let t = null
        try {
            t = await fetchWebByPlaywrightHeadless('http://127.0.0.1:1/wiring', { maxRetries: 0 })
        }
        finally {
            if (had) {
                process.env[k] = v0
            }
            else {
                delete process.env[k]
            }
        }
        let r = [
            fk.calls.length, //環境檢查在呼叫BrowserType之前(w-playwright README: 啟動入口之順序)
            [t.status, t.reason, t.attempts],
            t.message, //行為變更: 啟動失敗之message改為w-playwright之固定詞彙(不含Playwright原錯誤之命令列與路徑)
        ]
        let rr = [0, ['error', 'playwright-error', 1], 'unsupported environment: PWDEBUG']
        assert.strict.deepEqual(r, rr)
    })

})


//以假瀏覽器走完抓取流程: 錯誤訊息之憑證遮罩、useShowLog:false之過程訊息、有頭階模擬點擊之值域
//替身之BrowserType回假browser(同為R-TEST-BROWSER之唯一替身接縫), 不啟動任何行程


let CRED = 'https://u:pw-secret1@h.invalid/p?token=tk-secret1'
let CRED_MASKED = 'https://h.invalid/p'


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


//以假瀏覽器執行fn: mkPage回傳假page物件, parts為覆寫假瀏覽器之成員
let withFakeBrowser = async (mkPage, fn, parts = {}) => {
    let restore = wpw.setBrowserTypeForTest({
        launch: async () => ({ newPage: async () => mkPage(), close: async () => {}, ...parts }),
    })
    try {
        return await fn()
    }
    finally {
        restore()
    }
}


//goto即拋錯之假page
let pageGotoThrows = (message) => () => ({
    addInitScript: async () => {},
    goto: async () => {
        throw new Error(message)
    },
    waitForTimeout: async () => {},
})


//帶驗證元件之假page: hit為'iframe'(模式A)、'frame'(managed challenge)或''(無), 記錄滑鼠與等待
//給rec.steps者另記錄導航至取內容之次序; 第一次等待於過完時才記錄, 不等它過完者次序即不同
let htmlFakePage = '<!DOCTYPE html><html><head><title>t</title></head><body><p>' + 'real text. '.repeat(40) + '</p></body></html>'
let pageChallenge = (hit, rec) => () => ({
    addInitScript: async () => {},
    goto: async () => {
        rec.steps?.push('goto')
        return { status: () => 200 }
    },
    waitForURL: async () => {
        rec.steps?.push('waitForURL')
    },
    waitForTimeout: async (ms) => {
        rec.waits.push(ms)
        if (rec.steps && rec.waits.length === 1) {
            await new Promise((resolve) => setTimeout(resolve, 20))
            rec.steps.push('wait')
        }
    },
    waitForLoadState: async () => {
        if (rec.waits.length === 0) {
            rec.steps?.push('waitForLoadState')
        }
    },
    mouse: {
        move: async (x, y) => {
            rec.moves.push([x, y])
        },
        click: async () => {},
    },
    locator: (sel) => ({
        first: () => ({
            count: async () => (hit === 'iframe' && sel === VERIFY_SELECTORS[0] ? 1 : 0),
            boundingBox: async () => ({ x: 10, y: 20, width: 100, height: 40 }),
        }),
    }),
    frames: () => (hit === 'frame' ? [{ url: () => 'https://' + CF_FRAME_HOST + '/x' }] : []),
    viewportSize: () => ({ width: 1280, height: 720 }),
    content: async () => {
        if (rec.steps && rec.steps.at(-1) !== 'content') {
            rec.steps.push('content')
        }
        return htmlFakePage
    },
    url: () => 'http://127.0.0.1:1/x',
    title: async () => 't',
})


describe('假瀏覽器之抓取流程: 遮罩與過程訊息', function() {

    this.timeout(60000)

    it('導航錯誤之message內之網址去除查詢參數與帳密', async function() {
        let t = await withFakeBrowser(pageGotoThrows('page.goto: net::ERR_X at ' + CRED), () => fetchWebByPlaywrightHeadless('http://127.0.0.1:1/x', { maxRetries: 0, useShowLog: false }))
        let r = [t.reason, t.message]
        let rr = ['playwright-error', 'page.goto: net::ERR_X at ' + CRED_MASKED]
        assert.strict.deepEqual(r, rr)
    })

    //過程訊息之網址只留協定、主機、埠與路徑(logText)
    it('重試退避訊息遮罩, 網址不含查詢參數', async function() {
        let { out } = await capture(() => withFakeBrowser(pageGotoThrows('page.goto: net::ERR_X at ' + CRED), () => fetchWebByPlaywrightHeadless('http://127.0.0.1:1/x', { maxRetries: 1 })))
        let r = [out.includes('[fetchWebByPlaywrightHeadless]'), out.includes('at https://h.invalid/p'), /secret\d|token/.test(out)]
        let rr = [true, true, false]
        assert.strict.deepEqual(r, rr, out)
    })

    it('useShowLog:false時重試退避訊息不輸出', async function() {
        let { r: t, out } = await capture(() => withFakeBrowser(pageGotoThrows('boom'), () => fetchWebByPlaywrightHeadless('http://127.0.0.1:1/x', { maxRetries: 1, useShowLog: false })))
        let r = [t.attempts, out]
        let rr = [2, '']
        assert.strict.deepEqual(r, rr)
    })

    //README〈Options for fetchWeb〉: postNavigationWaitMs為導航後之等待, 等待轉址者於轉址完成後亦等
    it('導航後之等待: 一般導航與等待轉址皆依postNavigationWaitMs, 未給者用各階之預設, 0為不等', async function() {
        let r = []
        for (let fetcher of [fetchWebByPlaywrightHeadless, fetchWebByPlaywrightHead]) {
            for (let waitForRedirect of [false, true]) {
                for (let extra of [{ postNavigationWaitMs: 700 }, {}, { postNavigationWaitMs: 0 }]) {
                    let rec = { moves: [], waits: [], steps: [] }
                    let t = await withFakeBrowser(pageChallenge('', rec), () => fetcher('http://127.0.0.1:1/x', { maxRetries: 0, useShowLog: false, waitForRedirect, ...extra }))
                    r.push([t.status, rec.waits[0], rec.steps.join()])
                }
            }
        }
        let plain = 'goto,wait,content'
        let redirect = 'goto,waitForURL,waitForLoadState,wait,content'
        let rr = [3000, 5000].flatMap((def) => [plain, redirect].flatMap((steps) => [700, def, 0].map((ms) => ['success', ms, steps])))
        assert.strict.deepEqual(r, rr)
    })

    //README〈Breaking changes〉晚於1.0.109: 瀏覽器關不掉時仍交回結果; 帳本R-PW-CLOSE
    for (let [label, fetcher] of [['無頭', fetchWebByPlaywrightHeadless], ['有頭', fetchWebByPlaywrightHead]]) {
        for (let [how, close] of [
            ['失敗', async () => {
                throw new Error('close failed')
            }],
            ['不返回', () => new Promise(() => {})],
        ]) {
            it(`${label}階: 瀏覽器關閉${how}時照常交回結果, 抓取失敗者為原本之失敗`, async function() {
                let n = 0
                let parts = {
                    close: () => {
                        n += 1
                        return close()
                    },
                }
                let opt = { maxRetries: 0, useShowLog: false, postNavigationWaitMs: 0 }

                //關閉之時限(10秒)縮短, 其餘計時器照舊
                let kept = globalThis.setTimeout
                globalThis.setTimeout = (fn, ms, ...a) => kept(fn, ms === 10000 ? 30 : ms, ...a)
                try {
                    let a = await withFakeBrowser(pageChallenge('', { moves: [], waits: [] }), () => fetcher('http://127.0.0.1:1/x', opt), parts)
                    let b = await withFakeBrowser(pageGotoThrows('boom'), () => fetcher('http://127.0.0.1:1/x', opt), parts)
                    let r = [a.status, a.html === htmlFakePage, b.status, b.reason, b.message, n]
                    let rr = ['success', true, 'error', 'playwright-error', 'boom', 2]
                    assert.strict.deepEqual(r, rr)
                }
                finally {
                    globalThis.setTimeout = kept
                }
            })
        }
    }

    it('關不掉之瀏覽器以啟動後隨即取得之識別碼結束: 先取識別碼再開頁, 並交給關閉函數', async function() {
        let steps = []
        let given = []
        let orig = wpw.closeBrowser
        wpw.closeBrowser = async (browser, opt) => {
            steps.push('close')
            given.push(opt)
            return 'closed'
        }
        try {
            let parts = {
                newBrowserCDPSession: async () => ({
                    send: async (method) => {
                        steps.push(method)
                        return { processInfo: [{ type: 'GPU', id: 11 }, { type: 'browser', id: 4321 }] }
                    },
                    detach: async () => {},
                }),
            }
            let mkPage = () => {
                steps.push('newPage')
                return pageGotoThrows('boom')()
            }
            await withFakeBrowser(mkPage, () => fetchWebByPlaywrightHeadless('http://127.0.0.1:1/x', { maxRetries: 0, useShowLog: false }), parts)
        }
        finally {
            wpw.closeBrowser = orig
        }
        assert.strict.deepEqual([steps, given], [['SystemInfo.getProcessInfo', 'newPage', 'close'], [{ pid: 4321 }]])
    })

    it('重試之等待依opt.baseDelayMs與opt.maxDelayMs', async function() {
        let { r: t, out } = await capture(() => withFakeBrowser(pageGotoThrows('boom'), () => fetchWebByPlaywrightHeadless('http://127.0.0.1:1/x', { maxRetries: 3, baseDelayMs: 10, maxDelayMs: 25 })))
        let r = [t.attempts, [...out.matchAll(/等 (\d+)ms/g)].map((m) => Number(m[1]))]
        let rr = [4, [10, 20, 25]]
        assert.strict.deepEqual(r, rr)
    })

    for (let [hit, label] of [['iframe', 'clicked verification iframe'], ['frame', 'clicked Cloudflare managed challenge checkbox']]) {

        it(`有頭階點擊驗證元件(${hit}): useShowLog:false不輸出, 未給時照舊輸出`, async function() {
            let rec = { moves: [], waits: [] }
            let off = await capture(() => withFakeBrowser(pageChallenge(hit, rec), () => fetchWebByPlaywrightHead('http://127.0.0.1:1/x', { maxRetries: 0, useShowLog: false })))
            let on = await capture(() => withFakeBrowser(pageChallenge(hit, rec), () => fetchWebByPlaywrightHead('http://127.0.0.1:1/x', { maxRetries: 0 })))
            let r = [off.r.verificationClicked, off.out, on.out.includes('[fetchWebByPlaywrightHead] ' + label)]
            let rr = [true, '', true]
            assert.strict.deepEqual(r, rr)
        })

    }

    //滑鼠起點、中途點抖動與停頓時間之值域(與改用wsemi之randomRange、randomIntRange前相同)
    it('有頭階模擬點擊之起點、中途點數、抖動量與停頓皆在原值域內', async function() {
        let rec = { moves: [], waits: [] }
        let bad = []
        for (let i = 0; i < 40; i++) {
            rec.moves.length = 0
            rec.waits.length = 0
            await withFakeBrowser(pageChallenge('iframe', rec), () => fetchWebByPlaywrightHead('http://127.0.0.1:1/x', { maxRetries: 0, useShowLog: false, postNavigationWaitMs: 0 }))
            let [sx, sy] = rec.moves[0]
            let end = [60, 40] //boundingBox之中心
            let mids = rec.moves.slice(1, -1)
            let steps = mids.length
            if (!(sx >= 100 && sx <= 300 && sy >= 500 && sy <= 600)) {
                bad.push(['start', sx, sy])
            }
            if (!(steps === 2 || steps === 3)) {
                bad.push(['steps', steps])
            }
            mids.forEach(([mx, my], k) => {
                let ratio = (k + 1) / (steps + 1)
                let dx = mx - (sx + (end[0] - sx) * ratio)
                let dy = my - (sy + (end[1] - sy) * ratio)
                if (!(Math.abs(dx) <= 15.000001 && Math.abs(dy) <= 10.000001)) {
                    bad.push(['jitter', dx, dy])
                }
            })
            //waits: [導航後等待, 各中途點停頓..., 點擊前停頓, 點擊後等待]
            let pauses = rec.waits.slice(1, -1)
            let last = pauses.pop()
            if (!(pauses.length === steps && pauses.every((v) => v >= 80 && v <= 200) && last >= 50 && last <= 150)) {
                bad.push(['waits', rec.waits])
            }
        }
        let r = bad
        let rr = []
        assert.strict.deepEqual(r, rr)
    })

})
