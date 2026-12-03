import assert from 'assert'
import includes from 'lodash-es/includes.js'
import fetchWebByPlaywrightHead from '../src/fetchWebByPlaywrightHead.mjs'
import serverForTest, { MARKER } from './tools/serverForTest.mjs'
import createSharedChrome, { prepareBrowser, PREPARE_TIMEOUT_MS } from './tools/sharedChrome.mjs'
import { isGuarded } from './tools/guardFacts.mjs'
import { realChromeHeaded } from './tools/env.mjs'


//有頭抓取器(fetchWebByPlaywrightHead)之完整流程。
//
//預設以headless shell跑(不開視窗): 驗本套件之抓取、驗證元件偵測與點擊、轉址、重試等邏輯, 產品要求之有頭與
//channel='chrome'由test/tools/sharedChrome.mjs取代, 產品實際送出之啟動選項仍以末案斷言。
//以安裝版Google Chrome有頭跑(開實體視窗, 需桌面環境)須同時設WFETCHWEB_REAL_CHROME=1與WFETCHWEB_REAL_CHROME_HEADED=1;
//此時無系統Chrome或Linux無顯示伺服器(DISPLAY、WAYLAND_DISPLAY皆無)則整段略過——此判斷須以有頭進行,
//不可用無頭結果推論(判斷不啟動瀏覽器, 見test/tools/hasChrome.mjs)
//
//本檔之瀏覽器至多啟動一次: 全部嘗試共用一個瀏覽器行程(各嘗試仍各開新context與頁面),
//引擎與被替身取代之部分見test/tools/sharedChrome.mjs


describe('fetchWebByPlaywrightHead完整流程(有頭)', function() {

    let svr = null
    let sc = createSharedChrome()

    before(async function() {
        this.timeout(PREPARE_TIMEOUT_MS)
        if (!await prepareBrowser({ headed: true })) {
            this.skip()
        }
        svr = await serverForTest()
        sc.install()
    })

    after(async function() {
        this.timeout(60000)
        await sc.dispose()
        if (svr) {
            await svr.close()
        }
    })

    it('一般頁面抓取成功且未偵測到驗證元件', async function() {
        this.timeout(120000)
        let t = await fetchWebByPlaywrightHead(svr.url('/article'), { maxRetries: 0, postNavigationWaitMs: 300 })
        let r = [t.status, t.method, t.attempts, t.verificationClicked, includes(t.html, MARKER)]
        let rr = ['success', 'playwright-headed', 1, false, true]
        assert.strict.deepEqual(r, rr)
    })

    it('偵測到驗證iframe時模擬人類滑鼠軌跡點擊(模式A)', async function() {
        this.timeout(180000)
        let t = await fetchWebByPlaywrightHead(svr.url('/cfchallenge'), { maxRetries: 0, postNavigationWaitMs: 300 })
        let r = [t.status, t.verificationClicked, includes(t.html, 'Please verify')]
        let rr = ['success', true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('僅frames之url命中且有容器時, 依容器座標點擊(模式B)', async function() {
        this.timeout(180000)
        let t = await fetchWebByPlaywrightHead(svr.url('/cfmanaged'), { maxRetries: 0, postNavigationWaitMs: 800 })
        let r = [t.status, t.verificationClicked]
        let rr = ['success', true]
        assert.strict.deepEqual(r, rr)
    })

    it('僅frames之url命中且無容器時, 改以視窗比例座標點擊(模式B)', async function() {
        this.timeout(180000)
        let t = await fetchWebByPlaywrightHead(svr.url('/cfmanaged-nobox'), { maxRetries: 0, postNavigationWaitMs: 800 })
        let r = [t.status, t.verificationClicked]
        let rr = ['success', true]
        assert.strict.deepEqual(r, rr)
    })

    it('skipVerificationClick=true時不做偵測與點擊', async function() {
        this.timeout(120000)
        let t = await fetchWebByPlaywrightHead(svr.url('/cfchallenge'), {
            maxRetries: 0,
            postNavigationWaitMs: 300,
            skipVerificationClick: true,
        })
        let r = [t.status, t.verificationClicked]
        let rr = ['success', false]
        assert.strict.deepEqual(r, rr)
    })

    it('waitForRedirect=true時走轉址等待路徑', async function() {
        this.timeout(120000)
        let t = await fetchWebByPlaywrightHead(svr.url('/article'), { maxRetries: 0, waitForRedirect: true })
        let r = [t.status, includes(t.html, MARKER)]
        let rr = ['success', true]
        assert.strict.deepEqual(r, rr)
    })

    it('導航失敗時依maxRetries重試後回playwright-error', async function() {
        this.timeout(180000)
        let t = await fetchWebByPlaywrightHead('http://127.0.0.1:1/x', { maxRetries: 1, navigationTimeoutMs: 2000 })
        let r = [t.status, t.reason, t.attempts]
        let rr = ['error', 'playwright-error', 2]
        assert.strict.deepEqual(r, rr)
    })

    it('各選項為非法值時採預設且仍可抓取', async function() {
        this.timeout(120000)
        let t = await fetchWebByPlaywrightHead(svr.url('/article'), {
            maxRetries: 'abc',
            navigationTimeoutMs: -1,
            postNavigationWaitMs: 'x',
            waitForRedirect: 'yes',
            skipVerificationClick: 1,
        })
        let r = [t.status, includes(t.html, MARKER)]
        let rr = ['success', true]
        assert.strict.deepEqual(r, rr)
    })

    it('本檔之真啟動經w-playwright且至多一次, 送出之選項含守門', function() {
        //設計§5.2: 每檔最多啟動一次; R-PW-WIRING: 替身之呼叫次數>0、每次送出之args含守門且為有頭
        //須與本檔其他案例同跑: 以--grep只選本案時無抓取, nCall為0而失敗(刻意: 替身未被呼叫即可能是啟動未經w-playwright)
        let r = [sc.nLaunch, sc.nLaunchOk, sc.nCall > 0, sc.launchOpts.every((m) => isGuarded(m.args) && m.headless === false), sc.engines]
        let rr = [1, 1, true, true, [realChromeHeaded ? 'installed' : 'headless-shell']]
        assert.strict.deepEqual(r, rr)
    })

})
