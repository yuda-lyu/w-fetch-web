import './tools/browserGuard.mjs'
import { LOOKUP_PUBLIC as _lookup } from './tools/noDns.mjs'
import assert from 'assert'
import childProcess from 'child_process'
import fs from 'fs'
import http from 'http'
import net from 'net'
import path from 'path'
import util from 'util'
import { syncBuiltinESMExports } from 'module'
import isPidAlive from 'wsemi/src/isPidAlive.mjs'
import runCamofoxAttempt from '../src/runCamofoxAttempt.mjs'
import * as camofoxAttempt from '../src/runCamofoxAttempt.mjs'
import fetchWebByCamofox from '../src/fetchWebByCamofox.mjs'
import withCamofoxFake from './tools/withCamofoxFake.mjs'
import { isCI, camofoxInstalled } from './tools/env.mjs'


//runCamofoxAttempt之清理、就緒探測、請求內容與過程訊息。
//受測物起的server以test/tools/camofoxScriptServer.mjs代替(真子行程、真HTTP、真行程樹終止), 不啟動任何瀏覽器;
//末段另以假server(withCamofoxFake)走fetchWebByCamofox之接線, 其依賴已安裝之camofox套件(同api-fetchWebByCamofoxFlow)


let FD_TMP = path.resolve('./test/_tmp/camofoxAttempt')
let FP_SERVER = path.resolve('./test/tools/camofoxScriptServer.mjs')
let ENV_KEY = 'WFW_FAKE_CAMOFOX'


//取得一個可用埠
let freePort = () => new Promise((resolve) => {
    let s = net.createServer()
    s.listen(0, () => {
        let port = s.address().port
        s.close(() => resolve(port))
    })
})


//以指定模式跑一次單次嘗試
let runAttempt = async (mode, cfg = {}) => {
    process.env[ENV_KEY] = JSON.stringify(mode)
    try {
        return await runCamofoxAttempt('http://127.0.0.1:1/page', {
            camofoxServer: FP_SERVER,
            nodeArgs: [],
            port: await freePort(),
            serverStartTimeoutMs: 15000,
            snapshotRetries: 0,
            snapshotWaitMs: 10,
            snapshotMinChars: 50,
            ...cfg,
        })
    }
    finally {
        delete process.env[ENV_KEY]
    }
}


//記錄本行程對taskkill之呼叫(不改變其行為)
let spyTaskkill = () => {
    let calls = []
    let origs = {}
    for (let name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
        let orig = childProcess[name]
        origs[name] = orig
        let wrapped = function(file, ...rest) {
            if (/taskkill/i.test(String(file))) {
                let o = rest.find((a) => a !== null && typeof a === 'object' && !Array.isArray(a)) || {}
                calls.push({ name, windowsHide: o.windowsHide === true })
            }
            return orig.apply(this, [file, ...rest])
        }
        if (orig[util.promisify.custom]) {
            wrapped[util.promisify.custom] = orig[util.promisify.custom]
        }
        childProcess[name] = wrapped
    }
    syncBuiltinESMExports()
    return {
        calls,
        restore: () => {
            Object.assign(childProcess, origs)
            syncBuiltinESMExports()
        },
    }
}


//攔截stderr
let captureStderr = async (fn) => {
    let out = []
    let orig = process.stderr.write
    process.stderr.write = (s) => {
        out.push(String(s))
        return true
    }
    try {
        await fn()
    }
    finally {
        process.stderr.write = orig
    }
    return out.join('')
}


describe('runCamofoxAttempt之清理與行為(假server腳本)', function() {

    this.timeout(120000)

    before(function() {
        fs.mkdirSync(FD_TMP, { recursive: true })
    })

    after(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true })
    })

    it('回傳前整棵行程樹(server與其子行程)皆已終止', async function() {
        let pidFile = path.join(FD_TMP, 'pids-tree.json')
        let t = await runAttempt({ pidFile })
        let p = JSON.parse(fs.readFileSync(pidFile, 'utf8'))
        let r = [t.ok, isPidAlive(p.server), isPidAlive(p.child)]
        let rr = [true, false, false]
        assert.strict.deepEqual(r, rr)
    })

    it('清理所起之taskkill帶windowsHide(無主控台之背景行程呼叫時不閃出視窗)', async function() {
        if (process.platform !== 'win32') {
            this.skip()
        }
        let spy = spyTaskkill()
        try {
            await runAttempt({})
        }
        finally {
            spy.restore()
        }
        let r = [spy.calls.length > 0, spy.calls.every((c) => c.windowsHide)]
        let rr = [true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('就緒探測之請求卡住時, 於serverStartTimeoutMs到時即回, 不等單次請求之15秒上限', async function() {
        let logFile = path.join(FD_TMP, 'req-hang.log')
        let t0 = Date.now()
        let t = await runAttempt({ hang: true, logFile }, { serverStartTimeoutMs: 3000 })
        let ms = Date.now() - t0

        //須確有探測請求到達並被扣住, 否則「連不上」亦會於期限回報而驗不到本性質
        let got = fs.existsSync(logFile) && fs.readFileSync(logFile, 'utf8').includes('"method":"GET","url":"/tabs"')
        let r = [got, t.ok, t.reason, t.message.includes('failed to start'), ms < 9000]
        let rr = [true, false, 'camofox-error', true, true]
        assert.strict.deepEqual(r, rr, `elapsed ${ms}ms`)
    })

    it('spawn失敗(工作目錄不存在)時回camofox-error且不重試, 不成為未處理之error事件', async function() {
        let t0 = Date.now()
        let t = await runAttempt({}, { serverStartTimeoutMs: 30000, camofoxServer: path.join(FD_TMP, 'none', 'server.js') })
        let ms = Date.now() - t0
        let r = [t.ok, t.reason, /^camofox server spawn failed: .*ENOENT/.test(t.message), t.launchCode, t.retryable, ms < 20000]
        let rr = [false, 'camofox-error', true, 'E_SPAWN', false, true]
        assert.strict.deepEqual(r, rr, `${t.message} elapsed ${ms}ms`)
    })

    it('PATH上沒有node時仍以目前行程之node起server', async function() {
        let envFile = path.join(FD_TMP, 'exec-path.json')
        let pathOld = process.env.PATH
        process.env.PATH = ''
        let t
        try {
            t = await runAttempt({ envFile })
        }
        finally {
            process.env.PATH = pathOld
        }
        let r = [t.ok, t.message, JSON.parse(fs.readFileSync(envFile, 'utf8')).execPath]
        let rr = [true, undefined, process.execPath]
        assert.strict.deepEqual(r, rr)
    })

    it('目前行程非由node執行檔執行者(Electron、打包成單一執行檔), 改以PATH上之node', function() {
        let paths = [
            'C:\\Program Files\\nodejs\\node.exe', '/usr/local/bin/node', '/usr/bin/nodejs', 'D:/x/NODE.EXE',
            'C:\\apps\\my-node.exe', 'C:\\apps\\electron.exe', '/opt/app/mynode', '/opt/node/app', '/opt/app/node.app',
        ]
        let r = paths.map((v) => camofoxAttempt.getNodePath(v))
        let rr = [...paths.slice(0, 4), 'node', 'node', 'node', 'node', 'node']
        assert.strict.deepEqual(r, rr)
    })

    it('server起動後隨即結束者即刻回報離開碼, 不等serverStartTimeoutMs, 亦不重試', async function() {
        let r = []
        for (let exitCode of [3, 0]) {
            let t0 = Date.now()
            let t = await runAttempt({ exitCode }, { serverStartTimeoutMs: 30000 })
            r.push([t, Date.now() - t0 < 20000])
        }
        let rr = [3, 0].map((v) => [{ ok: false, retryable: false, reason: 'camofox-error', message: `camofox server exited during startup (exit code ${v})`, launchCode: 'E_SPAWN' }, true])
        assert.strict.deepEqual(r, rr)
    })

    //就緒之探測請求本身有15秒上限: 只靠下一次探測才得知行程已不在者, 須等到該上限
    it('行程起不來或已自行結束者, 該埠之探測請求卡住時亦即刻回報', async function() {
        let port = await freePort()
        let svr = http.createServer(() => {})
        await new Promise((resolve) => svr.listen(port, '127.0.0.1', resolve))
        let r = []
        try {
            for (let [mode, cfg] of [[{}, { camofoxServer: path.join(FD_TMP, 'none', 'server.js') }], [{ exitCode: 3 }, {}]]) {
                let t0 = Date.now()
                let t = await runAttempt(mode, { port, serverStartTimeoutMs: 60000, ...cfg })
                r.push([t.launchCode, t.retryable, Date.now() - t0 < 10000])
            }
        }
        finally {
            svr.closeAllConnections()
            await new Promise((resolve) => svr.close(resolve))
        }
        assert.strict.deepEqual(r, [['E_SPAWN', false, true], ['E_SPAWN', false, true]])
    })

    it('行程已結束者回傳後不再探測該埠', async function() {
        let port = await freePort()
        let n = 0
        let svr = http.createServer((req, res) => {
            n += 1
            res.writeHead(503)
            res.end()
        })
        await new Promise((resolve) => svr.listen(port, '127.0.0.1', resolve))
        let t
        let nEnd
        try {
            t = await runAttempt({ exitCode: 3 }, { port, serverStartTimeoutMs: 60000 })
            nEnd = n

            //探測之間隔為0.3秒, 未停止者此期間約再探測6次; 容許回傳當下尚在途中之1次
            await new Promise((resolve) => setTimeout(resolve, 2000))
        }
        finally {
            await new Promise((resolve) => svr.close(resolve))
        }
        assert.strict.deepEqual([t.launchCode, nEnd > 0, n - nEnd <= 1], ['E_SPAWN', true, true], String([nEnd, n]))
    })

    it('server被訊號終止者回報訊號名稱', async function() {
        if (process.platform === 'win32') {

            //Windows沒有訊號: 自行終止者得離開碼1
            this.skip()
        }
        let t = await runAttempt({ exitCode: 'SIGKILL' }, { serverStartTimeoutMs: 60000 })
        assert.strict.deepEqual([t.message, t.retryable], ['camofox server exited during startup (signal SIGKILL)', false])
    })

    it('本次起之server因埠被占用而結束, 而該埠已有可用之server者照常進行', async function() {
        let port = await freePort()
        let snapshot = '- paragraph: ' + 'y'.repeat(300)
        let svr = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify(req.method === 'POST' ? { tabId: 't1' } : { snapshot, totalChars: snapshot.length }))
        })
        await new Promise((resolve) => svr.listen(port, '127.0.0.1', resolve))
        let t
        try {
            t = await runAttempt({ exitCode: 1 }, { port })
        }
        finally {
            await new Promise((resolve) => svr.close(resolve))
        }
        assert.strict.deepEqual([t.ok, t.snapshot === snapshot], [true, true])
    })

    it('server未報totalChars者以取得內容之長度計字數', async function() {
        let long = '- paragraph: ' + 'x'.repeat(300)
        let short = '- paragraph: a'
        let a = await runAttempt({ snapshot: { snapshot: long } }, { snapshotRetries: 1 })
        let b = await runAttempt({ snapshot: { snapshot: short } })
        let c = await runAttempt({ snapshot: { snapshot: long, totalChars: null } })
        let r = [[a.ok, a.snapshot === long, a.snapshotChars], [b.ok, b.reason, b.message, b.retryable], [c.ok, c.snapshotChars]]
        let rr = [[true, true, long.length], [false, 'camofox-empty', `camofox snapshot empty (${short.length} chars)`, false], [true, long.length]]
        assert.strict.deepEqual(r, rr)
    })

    it('內容恰為最低有效字數者算取得, 少一字者不算', async function() {
        let r = []
        for (let n of [50, 49]) {
            let t = await runAttempt({ snapshot: { snapshot: '- paragraph: '.padEnd(n, 'a') } })
            r.push([t.ok, t.snapshotChars, t.reason])
        }
        assert.strict.deepEqual(r, [[true, 50, undefined], [false, undefined, 'camofox-empty']])
    })

    it('server未報totalChars而內容已足量者不重取', async function() {
        let logFile = path.join(FD_TMP, 'req-nototal.log')
        await runAttempt({ logFile, snapshot: { snapshot: '- paragraph: ' + 'x'.repeat(300) } }, { snapshotRetries: 3 })
        let n = fs.readFileSync(logFile, 'utf8').split('\n').filter((l) => l.includes('/snapshot')).length
        assert.strict.deepEqual(n, 1)
    })

    it('所報totalChars與內容長度不符者為未取完, 可重試, 不論所報之值大小', async function() {
        let long = '- paragraph: ' + 'x'.repeat(300)
        let r = []
        for (let totalChars of [0, 10, 999]) {
            let t = await runAttempt({ snapshot: { snapshot: long, totalChars } })
            r.push([t.ok, t.reason, t.message, t.retryable])
        }
        let one = [false, 'camofox-error', 'camofox snapshot incomplete, content not fully retrieved: page changed while being read', undefined]
        assert.strict.deepEqual(r, [one, one, one])
    })

    it('每次嘗試之sessionKey相異(同一毫秒內亦不重複)', async function() {
        let logFile = path.join(FD_TMP, 'req-session.log')
        await runAttempt({ logFile })
        await runAttempt({ logFile })
        let keys = fs.readFileSync(logFile, 'utf8').trim().split('\n')
            .map((l) => JSON.parse(l))
            .filter((v) => v.method === 'POST' && v.url === '/tabs')
            .map((v) => JSON.parse(v.body).sessionKey)
        let r = [keys.length, new Set(keys).size, keys.every((k) => /^s-[0-9A-Za-z]{32}$/.test(k))]
        let rr = [2, 2, true]
        assert.strict.deepEqual(r, rr, JSON.stringify(keys))
    })

    it('useShowLog:false時snapshot重取訊息不輸出, 未給時照舊輸出', async function() {
        let thin = { totalChars: 14, snapshot: '- paragraph: a' }
        let off = await captureStderr(() => runAttempt({ snapshot: thin }, { snapshotRetries: 1, useShowLog: false }))
        let on = await captureStderr(() => runAttempt({ snapshot: thin }, { snapshotRetries: 1 }))
        let none = await captureStderr(() => runAttempt({ snapshot: { ok: true } }, { snapshotRetries: 1 }))
        let r = [off.includes('[fetchWebByCamofox]'), on.includes('[fetchWebByCamofox] snapshot 1 only 14 chars'), none.includes('[fetchWebByCamofox] snapshot 1 only 0 chars')]
        let rr = [false, true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('server回報之錯誤含憑證時, 對外訊息遮罩後回傳', async function() {
        let t = await runAttempt({ createError: 'cannot open https://u:pw1234@h.example/a?token=abc12345' })
        let r = [t.reason, t.message]
        let rr = ['camofox-error', 'tab creation failed: cannot open https://***@h.example/a?token=***']
        assert.strict.deepEqual(r, rr)
    })

})


//本套件起camofox server時交給它之環境(當機回報開關、綁定位址)。
//被fake掉者: camofox server對這些環境變數之實際處置(以camofoxScriptServer之envFile記錄其收到之值;
//camofox對'false'才關閉回報、未設綁定位址即綁全部介面, 本檔不驗證, 依其原始碼所述);
//真實部分: 真子行程、真環境變數傳遞、真HTTP連線
describe('server環境之當機回報開關與綁定位址(假server腳本)', function() {

    this.timeout(120000)

    //每案先存後刪相關環境變數(test/tools/env.mjs於匯入時已把回報開關設為'false', 不刪則修前亦綠), finally還原
    let ENV_KEYS = ['CAMOFOX_CRASH_REPORT_ENABLED', 'camofox_crash_report_enabled', 'CAMOFOX_BIND_HOST', 'camofox_bind_host', 'camofox_port', 'HANDLER_TIMEOUT_MS', 'handler_timeout_ms', 'WFW_ENV_PASS_PROBE']
    let saved = null

    let stashEnv = () => {
        saved = {}
        for (let k of ENV_KEYS) {
            saved[k] = Object.prototype.hasOwnProperty.call(process.env, k) ? process.env[k] : undefined
            delete process.env[k]
        }
    }

    let restoreEnv = () => {
        for (let k of ENV_KEYS) {
            delete process.env[k]
        }
        for (let k of ENV_KEYS) {
            if (saved[k] !== undefined) {
                process.env[k] = saved[k]
            }
        }
        saved = null
    }

    //跑一次嘗試並讀回server收到之環境
    let runEnv = async (name, cfg = {}) => {
        let envFile = path.join(FD_TMP, name + '.json')
        let port = await freePort()
        let t = await runAttempt({ envFile }, { port, ...cfg })
        assert.ok(t.ok, 'attempt failed: ' + t.reason + ' ' + t.message)
        assert.ok(fs.existsSync(envFile), 'envFile not written')
        return { got: JSON.parse(fs.readFileSync(envFile, 'utf8')), port }
    }

    //本機能否於指定位址監聽(測試機無IPv6或不收127.0.0.2時略過相關案)
    let canBind = (host) => new Promise((resolve) => {
        let s = net.createServer()
        s.once('error', () => resolve(false))
        s.listen(0, host, () => s.close(() => resolve(true)))
    })

    //以呼叫端之綁定位址環境變數(bindEnv, undefined為不設)跑一次嘗試, 回傳server收到之Host標頭(去重)
    //server監聽位址由listenHost決定(被fake掉者: 真server依CAMOFOX_BIND_HOST綁定, 本檔之假server腳本不讀它)
    let runHost = async (name, bindEnv, listenHost) => {
        let hostFile = path.join(FD_TMP, name + '.txt')
        let port = await freePort()
        if (bindEnv !== undefined) {
            process.env.CAMOFOX_BIND_HOST = bindEnv
        }
        let t = await runAttempt({ hostFile, host: listenHost }, { port, serverStartTimeoutMs: 8000 })
        assert.ok(t.ok, 'attempt failed: ' + t.reason + ' ' + t.message)
        let hosts = [...new Set(fs.readFileSync(hostFile, 'utf8').trim().split('\n'))]
        return { hosts, port }
    }

    before(function() {
        fs.mkdirSync(FD_TMP, { recursive: true })
    })

    after(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true })
    })

    beforeEach(function() {
        stashEnv()
    })

    afterEach(function() {
        restoreEnv()
    })

    it('呼叫端未設回報開關時, server收到false', async function() {
        let { got, port } = await runEnv('crash-unset')
        let r = [got.crash, got.port]
        let rr = ['false', String(port)]
        assert.strict.deepEqual(r, rr)
    })

    it('呼叫端設為true時, server收到true', async function() {
        process.env.CAMOFOX_CRASH_REPORT_ENABLED = 'true'
        let { got } = await runEnv('crash-true')
        let r = got.crash
        let rr = 'true'
        assert.strict.deepEqual(r, rr)
    })

    it('buildServerEnv: 非true之值一律傳false, 只有去空白後為true者傳true, 其餘環境變數照帶', function() {
        assert.ok(typeof camofoxAttempt.buildServerEnv === 'function', 'buildServerEnv is not exported')
        process.env.WFW_ENV_PASS_PROBE = 'probe-value'
        let rows = [['', 'false'], ['FALSE', 'false'], ['TRUE', 'false'], ['0', 'false'], ['1', 'false'], ['yes', 'false'], ['false', 'false'], ['true', 'true'], [' true ', 'true']]
        let r = []
        for (let [v] of rows) {
            process.env.CAMOFOX_CRASH_REPORT_ENABLED = v
            r.push(camofoxAttempt.buildServerEnv(8123).CAMOFOX_CRASH_REPORT_ENABLED)
        }
        let rr = rows.map((v) => v[1])
        assert.strict.deepEqual(r, rr)
        let env = camofoxAttempt.buildServerEnv(8123)
        let r2 = [env.CAMOFOX_PORT, env.WFW_ENV_PASS_PROBE]
        let rr2 = ['8123', 'probe-value']
        assert.strict.deepEqual(r2, rr2)
    })

    it('僅以小寫名稱設為true時仍傳true(Windows之環境變數不分大小寫; 只在win32斷言)', async function() {
        if (process.platform !== 'win32') {
            this.skip()
        }
        process.env.camofox_crash_report_enabled = 'true'
        let { got } = await runEnv('crash-lower')
        let r = got.crash
        let rr = 'true'
        assert.strict.deepEqual(r, rr)
    })

    it('不改寫呼叫端之process.env', async function() {
        await runEnv('crash-env-intact')
        let r = [process.env.CAMOFOX_CRASH_REPORT_ENABLED, process.env.CAMOFOX_BIND_HOST]
        let rr = [undefined, undefined]
        assert.strict.deepEqual(r, rr)
    })

    it('呼叫端未設綁定位址(或僅空白)時, server收到127.0.0.1', async function() {
        let a = await runEnv('bind-unset')
        process.env.CAMOFOX_BIND_HOST = '  '
        let b = await runEnv('bind-blank')
        let r = [a.got.bind, b.got.bind]
        let rr = ['127.0.0.1', '127.0.0.1']
        assert.strict.deepEqual(r, rr)
    })

    it('呼叫端自設綁定位址時原樣傳(不覆蓋)', async function() {
        process.env.CAMOFOX_BIND_HOST = '0.0.0.0'
        let { got } = await runEnv('bind-user')
        let r = got.bind
        let rr = '0.0.0.0'
        assert.strict.deepEqual(r, rr)
    })

    it('呼叫端未設HANDLER_TIMEOUT_MS(或僅空白)時, server收到60000(同本套件建立分頁之上限); 已設者原樣傳', async function() {
        let r = []
        for (let [name, v] of [['unset', undefined], ['blank', '  '], ['user', '45000'], ['odd', ' abc ']]) {
            if (v !== undefined) {
                process.env.HANDLER_TIMEOUT_MS = v
            }
            r.push((await runEnv('handler-' + name)).got.handler)
        }
        assert.strict.deepEqual([r, process.env.HANDLER_TIMEOUT_MS], [['60000', '60000', '45000', ' abc '], ' abc '])
    })

    it('buildServerEnv(Windows): 以小寫名稱設HANDLER_TIMEOUT_MS者視為已設(只在win32斷言)', function() {
        if (process.platform !== 'win32') {
            this.skip()
        }
        process.env.handler_timeout_ms = '45000'
        let env = camofoxAttempt.buildServerEnv(8123)
        let r = Object.keys(env).filter((k) => k.toUpperCase() === 'HANDLER_TIMEOUT_MS').map((k) => env[k])
        assert.strict.deepEqual(r, ['45000'])
    })

    it('buildServerEnv(Windows): 以不同大小寫名稱設定者, 傳給server之環境各名稱只留一鍵且值為本套件所定(只在win32斷言)', function() {
        if (process.platform !== 'win32') {
            this.skip()
        }
        process.env.camofox_crash_report_enabled = 'true'
        process.env.camofox_bind_host = ' 10.0.0.9 '
        process.env.camofox_port = '1'
        let env = camofoxAttempt.buildServerEnv(8123)
        let pick = (name) => Object.keys(env).filter((k) => k.toUpperCase() === name).map((k) => [k, env[k]])
        let r = [pick('CAMOFOX_CRASH_REPORT_ENABLED'), pick('CAMOFOX_BIND_HOST'), pick('CAMOFOX_PORT')]
        let rr = [
            [['CAMOFOX_CRASH_REPORT_ENABLED', 'true']],
            [['CAMOFOX_BIND_HOST', '10.0.0.9']],
            [['CAMOFOX_PORT', '8123']],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('buildBaseUrl: 連線主機隨綁定位址(未設或萬用位址連localhost, IPv6字面加方括號, 具體位址原樣)', function() {
        assert.ok(typeof camofoxAttempt.buildBaseUrl === 'function', 'buildBaseUrl is not exported')
        let rows = [
            [undefined, 'localhost'],
            ['', 'localhost'],
            ['  ', 'localhost'],
            ['127.0.0.1', '127.0.0.1'],
            ['localhost', 'localhost'],
            ['0.0.0.0', 'localhost'],
            ['::', 'localhost'],
            ['[::]', 'localhost'],
            ['::1', '[::1]'],
            ['[::1]', '[::1]'],
            ['fe80::1', '[fe80::1]'],
            ['192.168.1.5', '192.168.1.5'],
            ['camofox.internal', 'camofox.internal'],
            [' 192.168.1.5 ', '192.168.1.5'],
        ]
        let r = rows.map(([v]) => camofoxAttempt.buildBaseUrl({ CAMOFOX_BIND_HOST: v }, 8123))
        let rr = rows.map(([, h]) => 'http://' + h + ':8123')
        assert.strict.deepEqual(r, rr)
    })

    it('未設綁定位址時連線所用之Host標頭為127.0.0.1:埠', async function() {
        let { hosts, port } = await runHost('host-default', undefined, '127.0.0.1')
        let r = hosts
        let rr = ['127.0.0.1:' + port]
        assert.strict.deepEqual(r, rr)
    })

    it('呼叫端自設萬用位址時連localhost(server綁全部介面)', async function() {
        let { hosts, port } = await runHost('host-wildcard', '0.0.0.0', undefined)
        let r = hosts
        let rr = ['localhost:' + port]
        assert.strict.deepEqual(r, rr)
    })

    it('呼叫端自設具體位址時連該位址(server只綁該位址, localhost連不到)', async function() {
        if (!(await canBind('127.0.0.2'))) {
            this.skip()
        }
        let { hosts, port } = await runHost('host-specific', '127.0.0.2', '127.0.0.2')
        let r = hosts
        let rr = ['127.0.0.2:' + port]
        assert.strict.deepEqual(r, rr)
    })

    it('呼叫端自設IPv6位址時連該位址(加方括號)', async function() {
        if (!(await canBind('::1'))) {
            this.skip()
        }
        let { hosts, port } = await runHost('host-ipv6', '::1', '::1')
        let r = hosts
        let rr = ['[::1]:' + port]
        assert.strict.deepEqual(r, rr)
    })

    it('本套件代設綁定位址時連127.0.0.1而非localhost(同埠另有他人綁在::1之server時不被帶走)', async function() {
        let port = await freePort()
        let decoyHits = 0
        let decoy = http.createServer((req, res) => {
            decoyHits += 1
            res.writeHead(500)
            res.end('decoy')
        })
        let bound = await new Promise((resolve) => {
            decoy.once('error', () => resolve(false))
            decoy.listen(port, '::1', () => resolve(true))
        })
        if (!bound) {
            this.skip()
        }
        try {
            let t = await runAttempt({ host: '127.0.0.1' }, { port, serverStartTimeoutMs: 8000 })
            let r = [t.ok, decoyHits]
            let rr = [true, 0]
            assert.strict.deepEqual(r, rr, t.ok ? '' : t.reason + ' ' + t.message)
        }
        finally {
            await new Promise((resolve) => decoy.close(resolve))
        }
    })

})


describe('fetchWebByCamofox之接線(假server)', function() {

    this.timeout(180000)

    before(function() {
        if (!camofoxInstalled || isCI) {
            this.skip()
        }
    })

    it('useShowLog:false時重試退避與snapshot重取訊息皆不輸出', async function() {
        let out = await captureStderr(async () => {
            await withCamofoxFake({ failCreate: true }, async (fake) => {
                await fetchWebByCamofox('https://mp.weixin.qq.com/s/abc', { _lookup, port: fake.port, maxRetries: 1, serverStartTimeoutMs: 10000, useShowLog: false })
            })
            await withCamofoxFake({ snapshots: [{ totalChars: 14, snapshot: '- paragraph: a' }] }, async (fake) => {
                await fetchWebByCamofox('https://mp.weixin.qq.com/s/abc', { _lookup, port: fake.port, maxRetries: 0, serverStartTimeoutMs: 10000, snapshotRetries: 1, snapshotWaitMs: 10, useShowLog: false })
            })
        })
        let r = out.includes('[fetchWebByCamofox]')
        let rr = false
        assert.strict.deepEqual(r, rr, out)
    })

    it('超出埠號範圍之port視為未給, 改用預設埠19377', async function() {

        //假server綁在預設埠; port:70000若原樣使用, 連線網址無效而回camofox-error
        await withCamofoxFake({ snapshots: [{ totalChars: 313, snapshot: '- paragraph: ' + 'y'.repeat(300) }], port: 19377 }, async () => {
            let t = await fetchWebByCamofox('https://mp.weixin.qq.com/s/abc', { _lookup, port: 70000, maxRetries: 0, serverStartTimeoutMs: 3000, useShowLog: false })
            let r = [t.status, t.reason]
            let rr = ['success', undefined]
            assert.strict.deepEqual(r, rr)
        })
    })

})
