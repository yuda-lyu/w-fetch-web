import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import { createRequire } from 'module'
import { pathToFileURL } from 'url'
import { judgeLaunch, isShellLaunch } from './tools/browserGuard.mjs'
import { importsOf, closureOf } from './tools/importGraph.mjs'


//守門: 預設跑法不得啟動安裝版或完整版之Chrome／Edge／Chromium(緣由與機制見test/tools/browserGuard.mjs)
//
//本檔不啟動任何瀏覽器: 行為案於子行程跑mocha, 目標皆為不存在或空的假執行檔, 或在啟動之前即被拒;
//子行程另把系統Chrome之搜尋路徑指到不存在處, 守門即使失效也啟動不了安裝版


let FD_TMP = path.resolve('./test/_tmp/browserGuard')
let FP_MOCHA = createRequire(import.meta.url).resolve('mocha/bin/mocha.js')


describe('browserGuard之判定', function() {

    let CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    let SHELL = 'C:\\Users\\u\\AppData\\Local\\ms-playwright\\chromium_headless_shell-1255\\chrome-headless-shell-win64\\chrome-headless-shell.exe'
    let FULL = 'C:\\Users\\u\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe'
    let EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    let off = { realChrome: false, realChromeHeaded: false, chromePath: '' }
    let headless = { realChrome: true, realChromeHeaded: false, chromePath: CHROME }
    let headed = { realChrome: true, realChromeHeaded: true, chromePath: CHROME }
    let judge = (f, a, ctx) => judgeLaunch(f, a, ctx) === '' ? 'allow' : 'block'

    it('預設只放行headless shell與非瀏覽器之行程', function() {
        let r = [
            judge(SHELL, ['--headless'], off),
            judge('/ms/chromium_headless_shell-1255/chrome-linux/headless_shell', [], off),
            judge('curl', [], off),
            judge(process.execPath, [], off),
            judge('C:\\tools\\chrome-launcher.js', [], off),
            judge(CHROME, ['--headless=new'], off),
            judge(`"${CHROME}"`, ['--headless'], off),
            judge(FULL, ['--headless'], off),
            judge(EDGE, ['--headless'], off),
            judge('/opt/google/chrome/chrome', ['--headless'], off),
            judge('google-chrome-stable', [], off),
            judge('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [], off),
        ]
        let rr = ['allow', 'allow', 'allow', 'allow', 'allow', 'block', 'block', 'block', 'block', 'block', 'block', 'block']
        assert.strict.deepEqual(r, rr)
    })

    it('明示開啟只放行安裝版Google Chrome: 無頭須帶--headless, 有頭須另開; Edge與完整版Chromium恆擋', function() {
        let r = [
            judge(CHROME, ['--headless'], headless),
            judge(CHROME.toLowerCase(), ['--headless=new'], headless),
            judge(CHROME, ['--no-sandbox'], headless),
            judge(CHROME, ['--no-sandbox'], headed),
            judge(FULL, ['--headless'], headed),
            judge(EDGE, ['--headless'], headed),
            judge(CHROME, ['--headless'], { ...headed, chromePath: '' }),
        ]
        let rr = ['allow', 'allow', 'block', 'allow', 'block', 'block', 'block']
        assert.strict.deepEqual(r, rr)
    })

    it('啟動選項只在無頭且未指定channel與執行檔時視為headless shell', function() {
        let r = [
            isShellLaunch({ headless: true }),
            isShellLaunch({ headless: true, channel: undefined, executablePath: undefined }),
            isShellLaunch({ headless: true, channel: 'chrome' }),
            isShellLaunch({ headless: true, channel: 'chromium' }),
            isShellLaunch({ headless: false }),
            isShellLaunch({ headless: true, executablePath: CHROME }),
            isShellLaunch(undefined),
        ]
        let rr = [true, true, false, false, false, false, false]
        assert.strict.deepEqual(r, rr)
    })

})


//子行程之環境: 清掉明示開關, 並使系統Chrome／Edge找不到(第二道安全); extra.PROGRAMFILES可指到放假安裝版之夾。
//Windows建立64位元子行程時以ProgramW6432覆蓋ProgramFiles, 兩者須一併指定, 否則指定無效
let childEnv = (extra = {}) => {
    let env = { ...process.env }
    delete env.WFETCHWEB_REAL_CHROME
    delete env.WFETCHWEB_REAL_CHROME_HEADED
    for (let k of Object.keys(env)) {
        if (/^(LOCALAPPDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMW6432|HOMEDRIVE)$/i.test(k)) {
            delete env[k]
        }
    }
    let none = path.join(FD_TMP, 'no-installed-browser')
    let { PROGRAMFILES: fdPf = none, ...rest } = extra
    return { ...env, 'LOCALAPPDATA': none, 'PROGRAMFILES': fdPf, 'ProgramW6432': fdPf, 'PROGRAMFILES(X86)': none, 'HOMEDRIVE': 'Q:', ...rest }
}


//假的安裝版Google Chrome(Windows之路徑形狀, 空檔), 回傳{fdPf,fp}
let makeFakeChrome = () => {
    let fdPf = path.join(FD_TMP, 'fake-programfiles')
    let fp = path.join(fdPf, 'Google', 'Chrome', 'Application', 'chrome.exe')
    fs.mkdirSync(path.dirname(fp), { recursive: true })
    fs.writeFileSync(fp, '')
    return { fdPf, fp }
}


describe('browserGuard之開關', function() {

    this.timeout(60000)

    it('只認字串1; 有頭須兩者同開', function() {
        let url = pathToFileURL(path.resolve('test/tools/env.mjs')).href
        let read = (extra) => {
            let r = spawnSync(process.execPath, ['--input-type=module', '-e', `let m = await import(${JSON.stringify(url)}); process.stdout.write(JSON.stringify([m.realChrome, m.realChromeHeaded]))`], { env: childEnv(extra), encoding: 'utf8', windowsHide: true, timeout: 30000 })
            assert.strict.equal(r.status, 0, r.stderr)
            return JSON.parse(r.stdout)
        }
        let r = [
            read({}),
            read({ WFETCHWEB_REAL_CHROME: '1' }),
            read({ WFETCHWEB_REAL_CHROME: 'true' }),
            read({ WFETCHWEB_REAL_CHROME_HEADED: '1' }),
            read({ WFETCHWEB_REAL_CHROME: '1', WFETCHWEB_REAL_CHROME_HEADED: '1' }),
            read({ WFETCHWEB_REAL_CHROME: '1', WFETCHWEB_REAL_CHROME_HEADED: '0' }),
        ]
        let rr = [[false, false], [true, false], [false, false], [false, false], [true, true], [true, false]]
        assert.strict.deepEqual(r, rr)
    })

})


//於子行程以mocha跑一支暫時之spec, 回傳{status,out}
let runSpec = (name, body, opt = {}) => {
    let fp = path.join(FD_TMP, name + '.spec.mjs')
    fs.mkdirSync(FD_TMP, { recursive: true })
    fs.writeFileSync(fp, body)
    let mode = opt.parallel ? '--parallel' : '--no-parallel'
    let r = spawnSync(process.execPath, [FP_MOCHA, mode, path.relative('.', fp).replaceAll('\\', '/'), '--reporter', 'dot', '--timeout', '60000'], {
        env: childEnv(opt.env),
        encoding: 'utf8',
        windowsHide: true,
        timeout: 120000,
    })
    return { status: r.status, out: String(r.stdout) + String(r.stderr) }
}


let judgeRun = (r) => [r.status !== 0, /Uncaught Error: \[test\/tools\/browserGuard\]/.test(r.out)]


describe('browserGuard之行為(子行程)', function() {

    this.timeout(180000)

    after(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true })
        try {
            fs.rmdirSync(path.dirname(FD_TMP))
        }
        catch (e) {}
    })

    //產品之抓取函數把啟動錯誤吞成playwright-error, 案本身的斷言成立; 守門仍須使整次執行失敗
    let SPEC_PRODUCT = `import assert from 'assert'
import fetchWebByPlaywrightHeadless from '../../../src/fetchWebByPlaywrightHeadless.mjs'
import '../../tools/noBrowser.mjs'

describe('fixture', function() {
    it('product swallows the refused launch', async function() {
        let t = await fetchWebByPlaywrightHeadless('http://127.0.0.1:1/x', { maxRetries: 0, useShowLog: false })
        assert.strict.equal(t.status, 'error')
    })
})
`

    it('子行程之第二道安全有效: 解析不到系統安裝版, 指定假安裝版時解析到假檔', function() {
        if (process.platform !== 'win32') {
            //非Windows之channel路徑固定於系統位置, 無法以環境變數改指
            this.skip()
        }
        let fake = makeFakeChrome()
        let url = pathToFileURL(createRequire(import.meta.url).resolve('w-playwright')).href
        let find = (extra) => {
            let r = spawnSync(process.execPath, ['--input-type=module', '-e', `let w = (await import(${JSON.stringify(url)})).default; process.stdout.write(w.findSystemChrome({ channel: 'chrome' }))`], { env: childEnv(extra), encoding: 'utf8', windowsHide: true, timeout: 30000 })
            assert.strict.equal(r.status, 0, r.stderr)
            return r.stdout
        }
        let r = [find({}), find({ PROGRAMFILES: fake.fdPf })]
        let rr = ['', fake.fp]
        assert.strict.deepEqual(r, rr)
    })

    it('產品試圖啟動安裝版(channel=chrome)而被拒絕替身攔下時, 整次執行失敗', function() {
        let r = [judgeRun(runSpec('product', SPEC_PRODUCT)), judgeRun(runSpec('productParallel', SPEC_PRODUCT, { parallel: true }))]
        assert.strict.deepEqual(r, [[true, true], [true, true]])
    })

    it('直接spawn安裝版瀏覽器之執行檔並吞掉錯誤時, 整次執行失敗', function() {
        let body = `import { spawn } from 'child_process'
import '../../tools/noBrowser.mjs'

describe('fixture', function() {
    it('direct spawn', function() {
        try {
            spawn('C:/__none__/Google/Chrome/Application/chrome.exe', ['--headless'])
        }
        catch (e) {}
    })
})
`
        assert.strict.deepEqual(judgeRun(runSpec('direct', body)), [true, true])
    })

    it('以shell選項給整條指令字串啟動安裝版時, 整次執行失敗', function() {
        let body = `import { spawnSync } from 'child_process'
import '../../tools/noBrowser.mjs'

describe('fixture', function() {
    it('spawn through shell', function() {
        try {
            spawnSync('"C:/__none__/Google/Chrome/Application/chrome.exe" --headless', { shell: true, windowsHide: true })
        }
        catch (e) {}
    })
})
`
        assert.strict.deepEqual(judgeRun(runSpec('shell', body)), [true, true])
    })

    it('經w-playwright真啟動路徑(替身呼叫next)啟動安裝版時, 整次執行失敗', function() {
        //假的安裝版: 空檔chrome.exe, Playwright確認存在後即spawn, 守門攔在行程層; 守門失效時空檔也跑不起來。
        //走channel='chrome'(產品同一路徑)而非executablePath——前者曾使守門以nextTick拋出之例外丟失而照樣通過;
        //非Windows之channel路徑固定於系統位置, 無法以假檔替換, 改以executablePath
        let fake = makeFakeChrome()
        let launchOpt = process.platform === 'win32' ? { headless: true, channel: 'chrome' } : { headless: true, executablePath: fake.fp }
        let body = `import wpw from 'w-playwright'
import '../../tools/noBrowser.mjs'

describe('fixture', function() {
    it('launch through next', async function() {
        let restore = wpw.setBrowserTypeForTest({ launch: async (merged, next) => next() })
        try {
            await wpw.launchChromium(${JSON.stringify(launchOpt)})
        }
        catch (e) {}
        finally {
            restore()
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
    })
})
`
        assert.strict.deepEqual(judgeRun(runSpec('next', body, { env: { PROGRAMFILES: fake.fdPf } })), [true, true])
    })

    it('對照: 起一般行程之案照常通過', function() {
        let body = `import assert from 'assert'
import { execFileSync } from 'child_process'
import '../../tools/noBrowser.mjs'

describe('fixture', function() {
    it('spawn node', function() {
        assert.strict.equal(execFileSync(process.execPath, ['-e', 'process.stdout.write("ok")'], { encoding: 'utf8', windowsHide: true }), 'ok')
    })
})
`
        let r = runSpec('control', body)
        assert.strict.equal(r.status, 0, r.out)
    })

    it('promisify(execFile)之回傳形狀不因守門而改變', async function() {
        let { execFile } = await import('child_process')
        let { promisify } = await import('util')
        let t = await promisify(execFile)(process.execPath, ['-e', 'process.stdout.write("ok")'], { windowsHide: true })
        assert.strict.deepEqual([t.stdout, t.stderr], ['ok', ''])
    })

})


describe('browserGuard之接線盤點', function() {

    let listMjs = (fd) => fs.readdirSync(fd).filter((v) => v.endsWith('.mjs')).map((v) => `${fd}/${v}`)
    let tests = () => listMjs('test').filter((v) => v.endsWith('.test.mjs'))
    let tools = () => listMjs('test/tools')

    it('匯入擷取涵蓋跨行、export from、動態匯入, 不計註解中之匯入', function() {
        let src = [
            'import a from \'./a.mjs\'',
            'import {',
            '    b,',
            '} from \'./b.mjs\'',
            'import \'./c.mjs\'',
            'export { d } from \'./d.mjs\'',
            'let e = await import(\'./e.mjs\')',
            '//import \'./x1.mjs\'',
            '/* import \'./x2.mjs\' */',
        ].join('\n')
        assert.strict.deepEqual(importsOf(src).sort(), ['./a.mjs', './b.mjs', './c.mjs', './d.mjs', './e.mjs'])
    })

    it('凡可經產品啟動瀏覽器(匯入封閉集含src/runPlaywright.mjs)之測試檔與工具, 皆含noBrowser', function() {
        let reach = [...tests(), ...tools()].filter((f) => closureOf(f).includes('src/runPlaywright.mjs'))
        let r = reach.filter((f) => !closureOf(f).includes('test/tools/noBrowser.mjs'))
        //已知正例, 範圍壞掉(例如擷取失效)時不會以空清單通過
        assert.strict.deepEqual([reach.includes('test/unit-escalation.test.mjs'), reach.includes('test/tools/fetchedAtRunner.mjs'), reach.length >= 20], [true, true, true])
        assert.strict.deepEqual(r, [])
    })

    it('自行起行程(匯入child_process)之測試檔, 匯入封閉集含browserGuard', function() {
        //兩支守門為攔截而匯入child_process, 本身不起行程
        let guards = ['test/tools/browserGuard.mjs', 'test/tools/noDns.mjs']
        let usesCp = (f) => closureOf(f)
            .filter((p) => p.startsWith('test/') && !guards.includes(p))
            .some((p) => importsOf(fs.readFileSync(p, 'utf8')).some((s) => /^(node:)?child_process$/.test(s)))
        let users = tests().filter(usesCp)
        let r = users.filter((f) => !closureOf(f).includes('test/tools/browserGuard.mjs'))
        assert.strict.equal(users.includes('test/unit-fetchedAtContract.test.mjs'), true)
        assert.strict.deepEqual(r, [])
    })

    it('替身接縫與瀏覽器啟動只在已知之處; test與src不直接匯入playwright或puppeteer', function() {
        let self = 'test/unit-browserGuard.test.mjs'
        let files = [...tests(), ...tools()].filter((f) => f !== self)
        let hit = (re) => files.filter((f) => re.test(fs.readFileSync(f, 'utf8'))).sort()
        let seam = hit(/\bsetBrowserTypeForTest\s*\(/)
        let launch = hit(/\blaunchChromium(Persistent)?\s*\(/)
        let direct = [...files, ...listMjs('src')].filter((f) => importsOf(fs.readFileSync(f, 'utf8')).some((s) => /^(playwright|playwright-core|puppeteer|puppeteer-core)(\/|$)/.test(s)))
        assert.strict.deepEqual(seam, ['test/tools/noBrowser.mjs', 'test/tools/sharedChrome.mjs', 'test/unit-addressGuard.test.mjs', 'test/unit-browserAddress.test.mjs', 'test/unit-maskUrl.test.mjs', 'test/unit-playwrightWiring.test.mjs'])
        assert.strict.deepEqual(launch, [])
        assert.strict.deepEqual(direct, [])
    })

})
