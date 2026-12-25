import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
import { pathToFileURL } from 'url'
import { DRIVER_PACKAGE, DRIVER_VERSION } from '../src/resolveCamofoxDriver.mjs'
import resolveCamofoxServer from '../src/resolveCamofoxServer.mjs'
import readCamoufoxProtocol from './tools/camoufoxProtocol.mjs'
import compareProtocol, { readFirefoxCode } from './tools/driverProtocol.mjs'


//規則R-CAMOFOX-DRIVER之升版守門: Camofox階專用驅動所送之協定欄位, 除下列已知而該階用不到者外, 皆須為Camoufox所收。
//
//升版(改package.json之playwright-core-camofox)時本檔即轉紅者, 該版會多送Camoufox不收之欄位: 先判該欄位於何時送出,
//camofox server用得到者(開瀏覽器、建立context、開分頁、換頁、執行腳本、取snapshot)不可升版; 用不到者列入KNOWN並寫明理由,
//再以WFETCHWEB_TEST_CAMOFOX=1實際抓取一次。固定之參數表取自Camoufox 135.0.1, 產法見test/tools/camoufoxProtocol.mjs


//Camoufox不收而仍會送出者, 及其何時送出(camofox server抓取一頁時皆不經過)
//1.64.0另送Network.setRequestInterception之bypassServiceWorker: profile內存有localStorage時, 還原須攔截請求而於開分頁時失敗, 故不可列入
let KNOWN = {
    'Browser.setDefaultViewport.viewport.isMobile': '建立context時指定viewport才送; server建立供抓取之context一律用viewport:null',
    'Browser.setDefaultViewport.viewport.screenSize': '同上',
    'Browser.setHTTPCredentials.credentials (not an object)': 'context指定httpCredentials才送陣列, 未指定者送null; server不指定',
    'Page.setEmulatedMedia.contrast': '呼叫page.emulateMedia即送, 未指定contrast者亦送no-preference; server與camoufox-js皆不呼叫',
    'Page.setViewportSize.isMobile': '呼叫page.setViewportSize才送; 只有server之viewport端點用到, 本套件不呼叫該端點',
    'Page.setViewportSize.screenSize': '同上',
}
let KNOWN_MISSING = {
    'Page.screencastFrameAck.screencastId': '錄製畫面才送, 且失敗不影響其他請求; server不錄製',
}

//推不出內容而未比對之欄位: 皆為使用者輸入或參數轉手, 欄位名由呼叫端決定
let KNOWN_OPAQUE = [
    'Browser.grantPermissions.permissions',
    'Browser.setCookies.cookies',
    'Browser.setExtraHTTPHeaders.headers',
    'Browser.setGeolocationOverride.geolocation',
    'Network.fulfillInterceptedRequest.headers',
    'Network.resumeInterceptedRequest.headers',
    'Network.setExtraHTTPHeaders.headers',
    'Page.screenshot.clip',
    'Page.scrollIntoViewIfNeeded.rect',
    'Page.setFileInputFiles.files',
    'Page.setViewportSize.viewportSize',
]

let sorted = (o) => Object.keys(o).sort()
let require = createRequire(import.meta.url)
let fpDriver = require.resolve(DRIVER_PACKAGE + '/package.json')
let protocol = JSON.parse(fs.readFileSync('test/tools/camoufoxProtocol-135.0.1.json', 'utf8'))


describe('Camofox階之專用驅動與Camoufox之協定相容', function() {

    this.timeout(60000)

    let compared
    before(function() {
        compared = compareProtocol(readFirefoxCode(path.dirname(fpDriver)), protocol)
    })

    it('package.json之別名、程式所要求之版本、已安裝者三處一致, 且為精確版本', function() {
        let pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
        let { name, version } = JSON.parse(fs.readFileSync(fpDriver, 'utf8'))
        assert.match(DRIVER_VERSION, /^\d+\.\d+\.\d+$/)
        assert.deepEqual([pkg.dependencies[DRIVER_PACKAGE], name, version], [`npm:playwright-core@${DRIVER_VERSION}`, 'playwright-core', DRIVER_VERSION])
    })

    it('所送之方法與欄位皆為Camoufox所收, 已知而用不到者除外', function() {
        assert.deepEqual(compared.unknown, sorted(KNOWN))
    })

    it('Camoufox之必要欄位皆有送, 已知而用不到者除外', function() {
        assert.deepEqual(compared.missing, sorted(KNOWN_MISSING))
    })

    it('比對確有涵蓋: 方法數與關鍵方法、未比對之欄位皆為已知', function() {
        let KEYS = [
            'Browser.enable', 'Browser.createBrowserContext', 'Browser.setDownloadOptions', 'Browser.newPage',
            'Page.navigate', 'Page.adoptNode', 'Page.close', 'Runtime.evaluate', 'Runtime.callFunction',
        ]
        let r = [compared.methods.length >= 70, KEYS.filter((k) => !compared.methods.includes(k)), compared.opaque, compared.dynamic]
        assert.deepEqual(r, [true, [], KNOWN_OPAQUE, 2], String(compared.methods.length))
    })

    it('本機已安裝之Camoufox(可能為他版)亦收: 不收者皆在已知之內', async function() {
        let fpServer = resolveCamofoxServer()
        let fpJar = null
        try {
            let { INSTALL_DIR } = await import(pathToFileURL(createRequire(fpServer).resolve('camoufox-js/dist/pkgman.js')).href)
            fpJar = ['omni.ja', 'Camoufox.app/Contents/Resources/omni.ja'].map((v) => path.join(INSTALL_DIR, v)).find((v) => fs.existsSync(v))
        }
        catch (e) {}
        if (!fpJar) {
            this.skip()
        }
        let t = compareProtocol(readFirefoxCode(path.dirname(fpDriver)), readCamoufoxProtocol(fpJar))
        assert.deepEqual([t.unknown.filter((v) => !(v in KNOWN)), t.missing.filter((v) => !(v in KNOWN_MISSING))], [[], []])
    })

})


describe('協定比對工具之自檢', function() {

    let scheme = {
        'Browser.newPage': { 'browserContextId?': 1 },
        'Browser.setDownloadOptions': { 'browserContextId?': 1, 'downloadOptions': { 'behavior?': 1, 'downloadsDir?': 1 } },
        'Runtime.evaluate': { 'executionContextId': 1, 'expression': 1, 'returnByValue?': 1 },
        'Browser.setCookies': { cookies: [{ 'name': 1, 'url?': 1 }] },
    }
    let run = (...lines) => {
        let { unknown, missing, opaque, dynamic } = compareProtocol(lines.join('\n'), scheme)
        return [unknown, missing, opaque, dynamic]
    }

    it('多出之欄位: 直接、經變數、經展開、經函數回傳、巢狀與陣列內者皆可見', function() {
        let r = [
            run('s.send("Browser.newPage", { browserContextId, background: true })'),
            run('let downloadOptions = { behavior: "deny", legacyInterceptor: true }', 's.send("Browser.setDownloadOptions", { browserContextId, downloadOptions })'),
            run('let more = { userGesture: true }', 's.sendMayFail("Runtime.evaluate", { executionContextId, expression, ...more })'),
            run('function f() {', 'return { userGesture: x }', '}', 's.sendEvenAfterCrash("Runtime.evaluate", { executionContextId, expression, ...f() })'),
            run('s.send("Browser.setDownloadOptions", { downloadOptions: a ? { behavior: "saveToDisk", extra: 1 } : null })'),
            run('s.send("Browser.setCookies", { cookies: list.map((c) => ({ name: c.name, partition: c.p })) })'),
        ]
        let rr = [
            ['Browser.newPage.background'],
            ['Browser.setDownloadOptions.downloadOptions.legacyInterceptor'],
            ['Runtime.evaluate.userGesture'],
            ['Runtime.evaluate.userGesture'],
            ['Browser.setDownloadOptions.downloadOptions.extra'],
            ['Browser.setCookies.cookies[].partition'],
        ].map((v) => [v, [], [], 0])
        assert.deepEqual(r, rr)
    })

    it('不認得之方法、缺少之必要欄位、型別不符者', function() {
        let r = [
            run('s.send("Browser.setIsolatedWorldExtendedPrincipal", { enabled: true })'),
            run('s.send("Runtime.evaluate", { expression })'),
            run('s.send("Runtime.evaluate")'),
            run('s.send("Browser.setDownloadOptions", { downloadOptions: [1] })'),
        ]
        let rr = [
            [['Browser.setIsolatedWorldExtendedPrincipal'], [], [], 0],
            [[], ['Runtime.evaluate.executionContextId'], [], 0],
            [[], ['Runtime.evaluate.executionContextId', 'Runtime.evaluate.expression'], [], 0],
            [['Browser.setDownloadOptions.downloadOptions (not an object)'], [], [], 0],
        ]
        assert.deepEqual(r, rr)
    })

    it('相容者不誤報: 值為undefined之欄位不送出; 推不出者與變數方法名另列而不當成通過', function() {
        let r = [
            run('s.send("Browser.newPage", { browserContextId, background: void 0 })', 's.send("Browser.newPage")'),
            run('s.send("Browser.setDownloadOptions", { downloadOptions: options.download })'),
            run('s.send(method, params)', 'transport.send(message)'),
        ]
        let rr = [[[], [], [], 0], [[], [], ['Browser.setDownloadOptions.downloadOptions'], 0], [[], [], [], 1]]
        assert.deepEqual(r, rr)
    })

})
