import assert from 'assert'
import includes from 'lodash-es/includes.js'
import fetchWebByPlaywrightHeadless from '../src/fetchWebByPlaywrightHeadless.mjs'
import serverForTest, { MARKER } from './tools/serverForTest.mjs'
import createSharedChrome, { prepareBrowser, PREPARE_TIMEOUT_MS } from './tools/sharedChrome.mjs'
import { isGuarded } from './tools/guardFacts.mjs'
import { realChrome } from './tools/env.mjs'


//本檔之瀏覽器至多啟動一次(預設headless shell, WFETCHWEB_REAL_CHROME=1改用安裝版Chrome):
//全部嘗試共用一個瀏覽器行程, 引擎與被替身取代之部分見test/tools/sharedChrome.mjs
describe('fetchWebByPlaywrightHeadless', function() {

    let svr = null
    let chromeOk = false
    let sc = createSharedChrome()

    before(async function() {
        this.timeout(PREPARE_TIMEOUT_MS)
        svr = await serverForTest()
        chromeOk = await prepareBrowser()
        if (chromeOk) {
            sc.install()
        }
    })

    after(async function() {
        this.timeout(60000)
        await sc.dispose()
        if (svr) {
            await svr.close()
        }
    })

    it('非有效字串網址回傳invalid-url', async function() {
        let r = []
        for (let url of [null, undefined, '', 123, {}]) {
            let t = await fetchWebByPlaywrightHeadless(url)
            r.push([t.status, t.reason, t.method, t.attempts])
        }
        let rr = [
            ['error', 'invalid-url', 'playwright-headless', 0],
            ['error', 'invalid-url', 'playwright-headless', 0],
            ['error', 'invalid-url', 'playwright-headless', 0],
            ['error', 'invalid-url', 'playwright-headless', 0],
            ['error', 'invalid-url', 'playwright-headless', 0],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('非http與https網址回傳invalid-url', async function() {
        let r = []
        for (let url of ['abc', 'ftp://a.com/', 'file:///c:/a.html']) {
            let t = await fetchWebByPlaywrightHeadless(url)
            r.push([t.status, t.reason, t.attempts])
        }
        let rr = [
            ['error', 'invalid-url', 0],
            ['error', 'invalid-url', 0],
            ['error', 'invalid-url', 0],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('抓取正常網頁回傳渲染後HTML', async function() {
        if (!chromeOk) {
            //明示改用安裝版Chrome而本機沒有時略過(預設headless shell取不到即失敗, 不略過)
            this.skip()
        }
        this.timeout(60000)
        let t = await fetchWebByPlaywrightHeadless(svr.url('/article'), { maxRetries: 0, postNavigationWaitMs: 300 })
        let r = [t.status, t.method, t.attempts, includes(t.html, MARKER), includes(t.html, 'W Fetch Web Test Article'), t.htmlLength === t.html.length]
        let rr = ['success', 'playwright-headless', 1, true, true, true]
        assert.strict.deepEqual(r, rr)
    })

    //真瀏覽器之版面(display、white-space、插槽放入之節點); 各種組成之案例見unit-getDeepText
    it('正文位於shadow root之頁面: 並列文字、區塊邊界與插槽內容皆取得', async function() {
        if (!chromeOk) {
            this.skip()
        }
        this.timeout(60000)
        let t = await fetchWebByPlaywrightHeadless(svr.url('/shadow'), { maxRetries: 0, postNavigationWaitMs: 0 })
        let r = [t.status, t.contentKind, [...t.html.matchAll(/<p>([^<]*)<\/p>/g)].map((m) => m[1])]
        let rr = ['success', 'synthesized', ['Shadow heading', 'Before bold middle link after.', 'Slotted author', 'Block caption', 'k v', 'line 1', '  line 2']]
        assert.strict.deepEqual(r, rr)
    })

    it('導航失敗時依maxRetries決定執行次數', async function() {
        if (!chromeOk) {
            this.skip()
        }
        this.timeout(60000)

        //連線不到之埠號, 令導航必然失敗, maxRetries=0代表僅執行1次
        let t = await fetchWebByPlaywrightHeadless('http://127.0.0.1:1/abc', { maxRetries: 0, navigationTimeoutMs: 3000 })
        let r = [t.status, t.reason, t.method, t.attempts]
        let rr = ['error', 'playwright-error', 'playwright-headless', 1]
        assert.strict.deepEqual(r, rr)
    })

    it('本檔之真啟動經w-playwright且至多一次, 送出之選項含守門', function() {
        if (!chromeOk) {
            this.skip()
        }
        //設計§5.2: 每檔最多啟動一次; R-PW-WIRING: 替身之呼叫次數>0、每次送出之args含守門(真啟動即用第一次之選項)
        //須與本檔其他案例同跑: 以--grep只選本案時無抓取, nCall為0而失敗(刻意: 替身未被呼叫即可能是啟動未經w-playwright)
        let r = [sc.nLaunch, sc.nLaunchOk, sc.nCall > 0, sc.launchOpts.every((m) => isGuarded(m.args)), sc.engines]
        let rr = [1, 1, true, true, [realChrome ? 'installed' : 'headless-shell']]
        assert.strict.deepEqual(r, rr)
    })

})
