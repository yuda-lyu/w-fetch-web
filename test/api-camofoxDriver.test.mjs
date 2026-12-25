import './tools/browserGuard.mjs'
import './tools/noDns.mjs'
import assert from 'assert/strict'
import { spawnSync } from 'child_process'
import fs from 'fs'
import Module, { createRequire, isBuiltin } from 'module'
import net from 'net'
import path from 'path'
import { pathToFileURL } from 'url'
import waitFun from 'wsemi/src/waitFun.mjs'
import resolveCamofoxDriver from '../src/resolveCamofoxDriver.mjs'
import resolveCamofoxServer from '../src/resolveCamofoxServer.mjs'
import { REASONS } from '../src/constants.mjs'
import camofoxDriverApp, { TREE_VERSION } from './tools/camofoxDriverApp.mjs'
import { isCI, camofoxInstalled, testCamofox } from './tools/env.mjs'
import { importsOf } from './tools/importGraph.mjs'
import serverForTest, { MARKER } from './tools/serverForTest.mjs'


//規則R-CAMOFOX-DRIVER: Camofox階只於其server行程內, 把@askjo/camofox-browser與camoufox-js所匯入之playwright-core
//改為本套件自帶之專用版本; 其他模組、呼叫端之行程、呼叫端已設之NODE_OPTIONS不受影響; 專用版本不可用時不起server。
//
//前段以假的使用端專案(test/tools/camofoxDriverApp.mjs)走完整之fetchWebByCamofox: 模組解析、起子行程、HTTP皆為真,
//只有瀏覽器與各套件內容為假; 中段以已安裝之真套件於子行程量測各處匯入所得之版本。兩者皆不啟動瀏覽器。
//末段為明示開啟(WFETCHWEB_TEST_CAMOFOX=1)才跑之實測: 真的起camofox server與Camoufox(無頭), 只抓本機頁面,
//其一先於設定檔存入localStorage: 還原它須攔截請求, 所送欄位多於只抓一頁者


//資料夾名含空白、中文、#、%: 掛鉤檔與驅動之位置以網址傳給子行程, 任一處未編碼即找不到
let FD_TMP = path.resolve('./test/_tmp/camofoxDriver')
let FD_APP = path.join(FD_TMP, '使用 端 #1 %20')

let VERSION = '1.63.0'
let NEW = [`import:${VERSION}`, `sub:${VERSION}`, `require:${VERSION}`, `sub:${VERSION}`]
let OLD = [`import:${TREE_VERSION}`, `sub:${TREE_VERSION}`, `require:${TREE_VERSION}`, `sub:${TREE_VERSION}`]


let freePort = () => new Promise((resolve) => {
    let s = net.createServer()
    s.listen(0, '127.0.0.1', () => {
        let port = s.address().port
        s.close(() => resolve(port))
    })
})


//以指定環境變數執行fn, 結束後還原
let withEnv = async (vars, fn) => {
    let old = {}
    for (let k of Object.keys(vars)) {
        old[k] = process.env[k]
        process.env[k] = vars[k]
    }
    try {
        return await fn()
    }
    finally {
        for (let k of Object.keys(old)) {
            if (old[k] === undefined) {
                delete process.env[k]
            }
            else {
                process.env[k] = old[k]
            }
        }
    }
}


describe('Camofox階之專用驅動(假的使用端專案)', function() {

    this.timeout(60000)

    let n = 0
    before(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true })
    })
    after(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
        try {
            fs.rmdirSync(path.dirname(FD_TMP))
        }
        catch (e) {}
    })

    //以NODE_OPTIONS預載fp(併於已設者之後)
    let preload = (fp) => [process.env.NODE_OPTIONS, `--import=${pathToFileURL(fp).href}`].filter(Boolean).join(' ')

    //造一個專案並以其內之w-fetch-web抓取一次; report為假server所回報各處匯入所得, 未起server者starts為0
    let run = async (driver, act = (fn) => fn()) => {
        n += 1
        let app = camofoxDriverApp(path.join(FD_APP, String(n)), driver)
        let { default: fetchWebByCamofox } = await import(pathToFileURL(path.join(app.fdSelf, 'src/fetchWebByCamofox.mjs')).href)
        let port = await freePort()
        let t = await act(() => fetchWebByCamofox('http://127.0.0.1:1/page', { port, maxRetries: 0, snapshotRetries: 0, serverStartTimeoutMs: 20000, useShowLog: false }), app)
        let fpLog = path.join(app.fdServer, 'started.log')
        let starts = fs.existsSync(fpLog) ? fs.readFileSync(fpLog, 'utf8').length : 0
        let { pad, ...report } = t.snapshot ? JSON.parse(t.snapshot) : {}
        return { t, app, starts, report }
    }

    it('server與camoufox-js取得專用版本(import、require、子路徑), 其他套件與呼叫端之行程仍為依賴樹中之版本', async function() {
        let { t, app, starts, report } = await run()
        assert.deepEqual([t.status, starts], ['success', 1], JSON.stringify(t))
        assert.deepEqual([report.server, report.camoufox, report.other], [`import:${VERSION}`, NEW, OLD])

        //呼叫端之行程(即本行程): 抓取之後才載入者亦不受影響, 且未因此多出NODE_OPTIONS
        let here = await import(pathToFileURL(app.fpOther).href)
        assert.deepEqual([here.ids, report.nodeOptions], [OLD, process.env.NODE_OPTIONS ?? null])
    })

    it('呼叫端已設之NODE_OPTIONS原樣傳入且照常生效', async function() {
        let fp = path.join(FD_TMP, 'preload.mjs')
        fs.mkdirSync(FD_TMP, { recursive: true })
        fs.writeFileSync(fp, 'globalThis.__preload = \'mine\'\n')
        let NODE_OPTIONS = preload(fp)
        let { report } = await run(undefined, (fn) => withEnv({ NODE_OPTIONS }, fn))
        assert.deepEqual([report.nodeOptions, report.preload, report.server, report.camoufox, report.other], [NODE_OPTIONS, 'mine', `import:${VERSION}`, NEW, OLD])
    })

    it('掛鉤檔只匯入Node內建模組', function() {
        let ids = importsOf(fs.readFileSync('src/camofoxDriverHook.mjs', 'utf8'))
        assert.deepEqual([ids.length > 0, ids.filter((id) => !isBuiltin(id))], [true, []])
    })

    it('自行打包而node_modules內只留README所列之套件(沒有wsemi)者, server行程仍載入掛鉤檔並取得專用版本', async function() {

        //專案位於本套件內, 向上會找到wsemi等全部套件, 故預載一檔使server行程內凡解析到該專案以外者皆視為找不到;
        //該檔與掛鉤檔同資料夾, 其匯入wsemi之結果由假server回報(preload), 證明掛鉤檔所在之處確實取不到
        let { t, starts, report } = await run(undefined, (fn, app) => {
            let fp = path.join(app.fdSelf, 'src/isolate.mjs')
            fs.writeFileSync(fp, [
                'import { registerHooks } from \'module\'',
                'let fdApp = new URL(\'../../../\', import.meta.url).href',
                'registerHooks({',
                '    resolve(specifier, context, nextResolve) {',
                '        let r = nextResolve(specifier, context)',
                '        if (!r.url.startsWith(\'node:\') && !r.url.startsWith(fdApp)) {',
                '            throw Object.assign(new Error(specifier), { code: \'ERR_MODULE_NOT_FOUND\' })',
                '        }',
                '        return r',
                '    },',
                '})',
                'globalThis.__preload = await import(\'wsemi/src/fsReadJson.mjs\').then(() => \'found\', (err) => err.code)',
            ].join('\n'))
            return withEnv({ NODE_OPTIONS: preload(fp) }, fn)
        })
        assert.deepEqual([t.status, starts], ['success', 1], JSON.stringify(t))
        assert.deepEqual([report.preload, report.server, report.camoufox, report.other], ['ERR_MODULE_NOT_FOUND', `import:${VERSION}`, NEW, OLD])
    })

    it('專用驅動之版本或名稱不符者回報camofox-not-found, 不起server, 訊息寫明所需與所得', async function() {
        let cases = [{ name: 'playwright-core', version: '1.65.2' }, { name: 'playwright-core', version: '1.64.0' }, { name: 'playwright', version: VERSION }]
        for (let c of cases) {
            let { t, starts } = await run(c)
            let r = [t.status, t.reason, t.launchCode, t.attempts, t.message, starts]
            let rr = ['error', 'camofox-not-found', 'E_NOT_INSTALLED', 0, `playwright-core-camofox must be playwright-core@${VERSION} but found ${c.name}@${c.version} (reinstall w-fetch-web)`, 0]
            assert.deepEqual(r, rr)
        }
        assert.match(REASONS['camofox-not-found'], /專用之playwright-core/)
    })

    it('專用驅動未安裝者回報camofox-not-found, 不起server', async function() {

        //專案位於本套件內, 向上會找到真的專用驅動, 故以替換模組解析視為未安裝
        let without = async (fn) => {
            let orig = Module._resolveFilename
            Module._resolveFilename = function(req, ...rest) {
                if (String(req).startsWith('playwright-core-camofox')) {
                    throw new Error('not installed')
                }
                return orig.call(this, req, ...rest)
            }
            try {
                return await fn()
            }
            finally {
                Module._resolveFilename = orig
            }
        }
        let { t, starts } = await run(null, without)
        let r = [t.status, t.reason, t.launchCode, t.attempts, t.message, starts]
        let rr = ['error', 'camofox-not-found', 'E_NOT_INSTALLED', 0, 'playwright-core-camofox not installed (reinstall w-fetch-web)', 0]
        assert.deepEqual(r, rr)
    })

    //於子行程以指定之工作目錄執行置於fd之resolveCamofoxDriver與resolveCamofoxServer複本, 回傳所取得之[掛鉤檔, 驅動]; server為true時回傳server.js之位置
    //isolated: 專案位於本套件內, 向上會找到本套件之真驅動, 故只認工作目錄內者, 視同專案與打包後之執行檔皆不在本套件內
    let resolveAt = (fd, cwd, isolated = false, server = false) => {
        fs.mkdirSync(fd, { recursive: true })
        for (let v of ['resolveCamofoxDriver.mjs', 'resolveCamofoxServer.mjs']) {
            fs.copyFileSync(`src/${v}`, path.join(fd, v))
        }
        fs.writeFileSync(path.join(fd, 'run.mjs'), [
            'import Module from \'module\'',
            'import path from \'path\'',
            `import f from './${server ? 'resolveCamofoxServer' : 'resolveCamofoxDriver'}.mjs'`,
            'let orig = Module._resolveFilename',
            'Module._resolveFilename = function(req, ...rest) {',
            '    let fp = orig.call(this, req, ...rest)',
            `    if (${isolated} && /^(playwright-core-camofox|@askjo)/.test(req) && !fp.startsWith(process.cwd() + path.sep)) {`,
            '        throw new Error(\'not installed\')',
            '    }',
            '    return fp',
            '}',
            'process.stdout.write(JSON.stringify(f()))',
        ].join('\n'))
        let r = spawnSync(process.execPath, [path.join(fd, 'run.mjs')], { cwd, encoding: 'utf8', windowsHide: true, timeout: 30000 })
        assert.equal(r.status, 0, r.stderr)
        let t = JSON.parse(r.stdout)
        if (server) {
            return t
        }
        return t.ok ? [t.nodeArgs[1].split('?')[0], new URL(t.nodeArgs[1]).searchParams.get('driver')] : t.message
    }

    //node_modules夾fdN內之w-fetch-web與其專用驅動, 形式同resolveAt之回傳
    let placesIn = (fdN) => ['w-fetch-web/src/camofoxDriverHook.mjs', 'playwright-core-camofox/package.json'].map((v) => pathToFileURL(path.join(fdN, v)).href)

    it('由dist執行者取得相鄰src之掛鉤檔; 打包至他處執行者由工作目錄取得; 皆無者回報不可用', function() {
        let fdApp = path.join(FD_APP, 'layout')
        let app = camofoxDriverApp(fdApp)
        let expected = placesIn(path.join(fdApp, 'node_modules'))

        //dist與src相鄰; 工作目錄為另一專案, 其內亦有w-fetch-web與驅動
        let fdOther = path.join(FD_APP, 'other')
        camofoxDriverApp(fdOther)
        assert.deepEqual(resolveAt(path.join(app.fdSelf, 'dist'), fdOther), expected)

        //打包後之執行檔不在套件內, 工作目錄為使用端專案
        assert.deepEqual(resolveAt(path.join(FD_TMP, 'bundled'), fdApp, true), expected)

        //本套件不在工作目錄之下(例如以連結安裝), 而驅動裝於使用端專案之根層
        let fdLinked = path.join(FD_TMP, 'linked')
        let fdOnly = path.join(FD_APP, 'only')
        let name = 'node_modules/playwright-core-camofox'
        fs.cpSync(path.join(app.fdSelf, 'src'), path.join(fdLinked, 'src'), { recursive: true })
        fs.cpSync(path.join(fdApp, name), path.join(fdOnly, name), { recursive: true })
        let r = resolveAt(path.join(fdLinked, 'dist'), fdOnly, true)
        assert.deepEqual(r, [path.join(fdLinked, 'src/camofoxDriverHook.mjs'), path.join(fdOnly, name, 'package.json')].map((v) => pathToFileURL(v).href))

        //掛鉤檔不在(例如自行打包時漏帶)
        assert.equal(resolveAt(path.join(FD_TMP, 'bundled'), FD_TMP), 'camofoxDriverHook.mjs not found (reinstall w-fetch-web)')
    })

    it('打包至他處執行而使用端以pnpm安裝者: 驅動不在根層, 由工作目錄找到之w-fetch-web之位置取得; 根層另有他版者亦不取', function() {

        //pnpm之佈局: 套件與其依賴同在.pnpm內之一個node_modules夾, 根層只有使用端直接依賴者之連結
        let fdApp = path.join(FD_APP, 'pnpm')
        let fdStore = path.join(fdApp, 'node_modules/.pnpm/w-fetch-web@1.0.0')
        let app = camofoxDriverApp(fdStore)
        fs.symlinkSync(app.fdSelf, path.join(fdApp, 'node_modules/w-fetch-web'), 'junction')
        let expected = placesIn(path.join(fdStore, 'node_modules'))
        assert.deepEqual(resolveAt(path.join(FD_TMP, 'bundled'), fdApp, true), expected)

        //根層之同名套件屬使用端或他套件所有
        let fdRoot = path.join(fdApp, 'node_modules/playwright-core-camofox')
        fs.mkdirSync(fdRoot)
        fs.writeFileSync(path.join(fdRoot, 'package.json'), JSON.stringify({ name: 'playwright-core', version: '1.64.0' }))
        assert.deepEqual(resolveAt(path.join(FD_TMP, 'bundled'), fdApp, true), expected)
    })

    it('打包至他處執行者: server.js由工作目錄找到之w-fetch-web之位置取得(pnpm、巢狀安裝), 其次為工作目錄; 皆無者為null', function() {
        let id = '@askjo/camofox-browser/server.js'
        let bundled = path.join(FD_TMP, 'bundled')
        let put = (fdN) => {
            fs.mkdirSync(path.join(fdN, path.dirname(id)), { recursive: true })
            fs.writeFileSync(path.join(fdN, path.dirname(id), 'package.json'), '{"name":"@askjo/camofox-browser","version":"1.0.0"}')
            fs.writeFileSync(path.join(fdN, id), '')
            return path.join(fdN, id)
        }
        let self = (fdN) => {
            fs.mkdirSync(path.join(fdN, 'w-fetch-web'), { recursive: true })
            fs.writeFileSync(path.join(fdN, 'w-fetch-web/package.json'), '{"name":"w-fetch-web","version":"1.0.0"}')
            return path.join(fdN, 'w-fetch-web')
        }

        //pnpm: 本套件與其依賴同在.pnpm內之一個node_modules夾, 根層只有本套件之連結
        let fdPnpm = path.join(FD_APP, 'server-pnpm')
        let fdStore = path.join(fdPnpm, 'node_modules/.pnpm/w-fetch-web@1.0.0/node_modules')
        let fpStore = put(fdStore)
        fs.symlinkSync(self(fdStore), path.join(fdPnpm, 'node_modules/w-fetch-web'), 'junction')
        assert.equal(resolveAt(bundled, fdPnpm, true, true), fpStore)

        //巢狀: 在本套件自己之node_modules內; 根層另有一份者仍取本套件之依賴
        let fdNested = path.join(FD_APP, 'server-nested')
        let fpNested = put(path.join(self(path.join(fdNested, 'node_modules')), 'node_modules'))
        assert.equal(resolveAt(bundled, fdNested, true, true), fpNested)
        put(path.join(fdNested, 'node_modules'))
        assert.equal(resolveAt(bundled, fdNested, true, true), fpNested)

        //工作目錄內沒有本套件而有server者
        let fdRoot = path.join(FD_APP, 'server-root')
        let fpRoot = put(path.join(fdRoot, 'node_modules'))
        assert.equal(resolveAt(bundled, fdRoot, true, true), fpRoot)

        let fdNone = path.join(FD_APP, 'server-none')
        fs.mkdirSync(fdNone, { recursive: true })
        assert.equal(resolveAt(bundled, fdNone, true, true), null)
    })

})


describe('Camofox階之專用驅動(已安裝之真套件)', function() {

    this.timeout(60000)

    before(function() {
        if (!camofoxInstalled || isCI) {
            this.skip()
        }
    })

    let installed = (name) => JSON.parse(fs.readFileSync(`node_modules/${name}/package.json`, 'utf8')).version

    it('server.js與camoufox-js之匯入皆為專用版本, w-playwright之匯入仍為其自己之版本; 未帶參數者皆為依賴樹中之版本', function() {
        let fpServer = resolveCamofoxServer()
        let fpOther = createRequire(import.meta.url).resolve('w-playwright/src/_pw.mjs')
        let measure = (nodeArgs) => {
            let r = spawnSync('node', [...nodeArgs, 'test/tools/camofoxDriverChild.mjs', fpServer, fpOther], { encoding: 'utf8', windowsHide: true, timeout: 60000 })
            assert.equal(r.status, 0, r.stderr)
            return JSON.parse(r.stdout)
        }
        let all = (v) => ({ import: [v, 'function'], require: [v, v, 'function'] })

        let tree = createRequire(fpOther)('playwright-core/package.json').version
        let driver = installed('playwright-core-camofox')
        let r = measure(resolveCamofoxDriver().nodeArgs)
        assert.deepEqual([r.server, r.other, [...new Set(r.camoufox.versions)], r.camoufox.launch], [all(driver), all(tree), [driver], 'function'])

        //對照: 兩者確為不同版本, 且改換確由該參數造成
        let b = measure([])
        assert.notEqual(driver, tree)
        assert.deepEqual([[...new Set(b.camoufox.versions)].includes(driver), b.server.import[0] === driver], [false, false])
    })

})


describe('Camofox階之專用驅動(真的抓取)', function() {

    this.timeout(300000)

    let svr = null
    before(async function() {
        if (!camofoxInstalled || !testCamofox) {
            this.skip()
        }
        svr = await serverForTest()
    })
    after(async function() {
        if (svr) {
            await svr.close()
        }

        //機器忙碌時, 瀏覽器於清理後近一分鐘才放開設定檔(實測), 故等到刪得掉為止; 刪得掉亦表示沒有殘留之瀏覽器
        let removed = () => {
            try {
                fs.rmSync(FD_TMP, { recursive: true, force: true })
                return !fs.existsSync(FD_TMP)
            }
            catch {
                return false
            }
        }
        await waitFun(removed, { timeoutMs: 180000, attemptNum: 1000 })
    })

    //server之設定檔、暫存與瀏覽器設定檔一律置於測試暫存夾(其預設為家目錄與系統暫存夾), 並免下載附加元件
    let vars = () => {
        let fd = (name) => {
            let p = path.join(FD_TMP, 'real', name)
            fs.mkdirSync(p, { recursive: true })
            return p
        }
        return {
            TEMP: fd('temp'),
            TMP: fd('temp'),
            CAMOFOX_PROFILE_DIR: fd('profiles'),
            CAMOFOX_COOKIES_DIR: fd('cookies'),
            CAMOFOX_UPLOADS_DIR: fd('uploads'),
            CAMOFOX_TRACES_DIR: fd('traces'),
            CAMOFOX_DISABLE_DEFAULT_ADDONS: '1',
        }
    }

    it('開分頁、導航、取snapshot皆成功, 內容為該頁之正文', async function() {
        let { default: fetchWebByCamofox } = await import('../src/fetchWebByCamofox.mjs')
        let url = svr.url('/article')
        let port = await freePort()

        //首個分頁須等瀏覽器開好, 機器忙碌時可能逾時, 故照常重試; 協定不相容者每次皆失敗, 重試不會變綠
        let t = await withEnv(vars(), () => fetchWebByCamofox(url, { port, maxRetries: 2 }))
        assert.deepEqual([t.status, t.finalUrl, t.html?.includes(MARKER)], ['success', url, true], JSON.stringify(t))
    })

    it('設定檔內已存有含localStorage之狀態者亦可開分頁, 且頁面讀得到該值', async function() {
        let { default: fetchWebByCamofox } = await import('../src/fetchWebByCamofox.mjs')
        let { getUserPersistencePaths } = await import(pathToFileURL(path.join(path.dirname(resolveCamofoxServer()), 'lib/persistence.js')).href)
        let url = svr.url('/storage')
        let port = await freePort()
        let env = vars()

        //server以其收到之userId決定存放位置, 開分頁前還原之
        let { userDir, storageStatePath } = getUserPersistencePaths(env.CAMOFOX_PROFILE_DIR, 'fetchWebByCamofox')
        fs.mkdirSync(userDir, { recursive: true })
        fs.writeFileSync(storageStatePath, JSON.stringify({ cookies: [], origins: [{ origin: new URL(url).origin, localStorage: [{ name: 'k', value: 'saved-value' }] }] }))

        //還原須另開一頁, 比只抓一頁者久: 機器忙碌時可能每次皆逾本套件對server之請求上限(message為aborted due to timeout), 屬時限不足;
        //驅動不相容者message含Error setting storage state與不收之欄位名
        let t = await withEnv(env, () => fetchWebByCamofox(url, { port, maxRetries: 2 }))
        assert.deepEqual([t.status, t.html?.includes('stored: saved-value')], ['success', true], JSON.stringify(t))
    })

})
