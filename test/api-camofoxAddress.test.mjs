import './tools/browserGuard.mjs'
import './tools/noDns.mjs'
import assert from 'assert'
import fs from 'fs'
import Module from 'module'
import net from 'net'
import path from 'path'
import runCamofoxAttempt from '../src/runCamofoxAttempt.mjs'
import fetchWebByCamofox from '../src/fetchWebByCamofox.mjs'
import withCamofoxFake from './tools/withCamofoxFake.mjs'
import { withProxyEnv } from './tools/netEnv.mjs'
import { isCI, camofoxInstalled } from './tools/env.mjs'


//Camofox階: 位址檢查於起server前與每次取得snapshot後之接線, 以及本機啟動失敗之代碼
//
//前段以test/tools/camofoxScriptServer.mjs代替camofox server(真子行程、真HTTP); 後段經fetchWebByCamofox,
//以假server先佔住該埠, 真camofox server因埠被占而立即結束。皆不啟動瀏覽器。
//被fake掉者: camofox server(snapshot回應之url欄依其原始碼為分頁當前網址)與DNS(opt._lookup);
//規則表之各格見unit-addressGuard


let FD_TMP = path.resolve('./test/_tmp/camofoxAddress')
let FP_SERVER = path.resolve('./test/tools/camofoxScriptServer.mjs')
let ENV_KEY = 'WFW_FAKE_CAMOFOX'

let URL_T = 'https://a.invalid/page'
let INTERNAL = 'http://169.254.169.254/latest/?token=abc'
let INTERNAL_MASKED = 'http://169.254.169.254/latest/'
let PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }]
let LOCAL = async () => [{ address: '10.0.0.1', family: 4 }]

let TEXT = '- paragraph: ' + 'x'.repeat(300)
let THIN = '- paragraph: a'
let ok = (url) => ({ totalChars: TEXT.length, snapshot: TEXT, ...(url === undefined ? {} : { url }) })
let thin = (url) => ({ totalChars: THIN.length, snapshot: THIN, ...(url === undefined ? {} : { url }) })


let freePort = () => new Promise((resolve) => {
    let s = net.createServer()
    s.listen(0, '127.0.0.1', () => {
        let port = s.address().port
        s.close(() => resolve(port))
    })
})


describe('Camofox階之位址檢查(單次嘗試, 真子行程)', function() {

    this.timeout(120000)

    before(function() {
        fs.mkdirSync(FD_TMP, { recursive: true })
    })

    after(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true })
        try {
            fs.rmdirSync(path.dirname(FD_TMP))
        }
        catch (e) {}
    })

    //跑一次嘗試, 回傳結果與server收到之請求(未起server者為null)
    let nLog = 0
    let run = async (snapshots, opt = {}, cfg = {}) => {
        nLog += 1
        let logFile = path.join(FD_TMP, `req-${process.pid}-${nLog}.log`)
        process.env[ENV_KEY] = JSON.stringify({ snapshots, logFile })
        try {
            let t = await runCamofoxAttempt(URL_T, {
                opt: { _lookup: PUBLIC, ...opt },
                camofoxServer: FP_SERVER,
                nodeArgs: [],
                port: await freePort(),
                serverStartTimeoutMs: 15000,
                snapshotRetries: 2,
                snapshotWaitMs: 10,
                snapshotMinChars: 50,
                useShowLog: false,
                ...cfg,
            })
            let reqs = fs.existsSync(logFile)
                ? fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((v) => v.method + ' ' + v.url)
                : null
            return { t, reqs }
        }
        finally {
            delete process.env[ENV_KEY]
        }
    }
    let count = (reqs, s) => reqs.filter((v) => v === s).length
    let brief = ({ t, reqs }) => [
        t.ok, t.reason, t.message, t.finalUrl, t.retryable,
        count(reqs, 'POST /tabs'), count(reqs, 'GET /tabs/tab-s/snapshot'), count(reqs, 'DELETE /tabs/tab-s'),
    ]
    let blocked = (nSnap) => [false, 'internal-address', 'redirected to an internal address: ' + INTERNAL_MASKED, INTERNAL, false, 1, nSnap, 1]

    it('頁面停在內網者擋下, 不論字數是否足夠; 不再重取, 分頁照常關閉', async function() {
        let r = [brief(await run([ok(INTERNAL)])), brief(await run([thin(INTERNAL)]))]
        assert.strict.deepEqual(r, [blocked(1), blocked(1)])
    })

    it('重取期間才走到內網者亦擋', async function() {
        let r = brief(await run([thin('https://b.invalid/x'), ok(INTERNAL)]))
        assert.strict.deepEqual(r, blocked(2))
    })

    it('頁面於公開網址, 或server未回網址者照常; 後者以請求網址判', async function() {
        let a = await run([ok('https://b.invalid/x')])
        let b = await run([ok()])
        let c = await run([thin(), thin(), thin()])
        let n = 0
        let d = await run([ok()], {
            _lookup: async () => {
                n += 1
                return n === 1 ? PUBLIC() : LOCAL()
            },
        })
        let r = [[a.t.ok, a.t.finalUrl], [b.t.ok, b.t.finalUrl], [c.t.reason, c.t.finalUrl, count(c.reqs, 'GET /tabs/tab-s/snapshot')], [d.t.reason, d.t.finalUrl]]
        let rr = [[true, 'https://b.invalid/x'], [true, undefined], ['camofox-empty', undefined, 3], ['internal-address', URL_T]]
        assert.strict.deepEqual(r, rr)
    })

    it('推導之目標其名稱指向內網或查不到者, 不起server; 與代理設定無關', async function() {
        let r = []
        for (let vars of [{}, { http_proxy: 'http://127.0.0.1:9/', https_proxy: 'http://127.0.0.1:9/' }]) {
            await withProxyEnv(vars, async () => {
                let a = await run([ok()], { _lookup: LOCAL, _depth: 1 })
                let b = await run([ok()], { _lookup: async () => [], _depth: 1 })
                r.push([a.t.reason, a.t.message, a.t.finalUrl, a.t.retryable, a.reqs], [b.t.reason, b.t.message, 'finalUrl' in b.t, 'launchCode' in b.t, b.t.retryable !== false, b.reqs])
            })
        }
        let one = [
            ['internal-address', 'derived fetch resolved to an internal address: ' + URL_T, URL_T, false, null],
            ['camofox-error', 'could not resolve host', false, false, true, null],
        ]
        assert.strict.deepEqual(r, [...one, ...one])
    })

    it('呼叫端給定而查不到名稱者放行, 由瀏覽器解析; 同一主機於一次嘗試內不重查', async function() {
        let { t } = await run([ok('https://b.invalid/x')], { _lookup: async () => [] })
        assert.strict.deepEqual([t.ok, t.finalUrl], [true, 'https://b.invalid/x'])

        let n = 0
        let _lookup = async () => {
            n += 1
            return []
        }
        let b = await run([thin(URL_T), thin(URL_T), ok(URL_T)], { _lookup })
        assert.strict.deepEqual([b.t.ok, count(b.reqs, 'GET /tabs/tab-s/snapshot'), n], [true, 3, 1])
    })

    it('名稱查詢之最長等待取cfg.navTimeout; 回報之finalUrl不含帳密', async function() {
        let t0 = performance.now()
        let a = await run([ok()], { _depth: 1, _lookup: () => new Promise(() => {}) }, { navTimeout: 100 })
        let ms = performance.now() - t0
        let b = await run([ok('https://u:p@b.invalid/x')])
        let c = await run([ok('http://u:p@10.0.0.1/x')])
        let r = [[a.t.message, a.reqs, ms < 10000], [b.t.ok, b.t.finalUrl], [c.t.reason, c.t.finalUrl]]
        let rr = [['could not resolve host', null, true], [true, 'https://b.invalid/x'], ['internal-address', 'http://10.0.0.1/x']]
        assert.strict.deepEqual(r, rr, String(ms))
    })

    it('spawn同步拋錯者同樣帶E_SPAWN且不重試; 起得來之後才失敗者不帶', async function() {

        //引數含NUL時spawn同步拋出而不經error事件, 與Windows之spawn UNKNOWN同一途徑
        let a = await run([ok()], {}, { camofoxServer: 'a\0b' })
        let b = await run([ok()], { _lookup: async () => [{ address: '93.184.216.34', family: 4 }] }, { snapshotWaitMs: 10, snapshotMinChars: 1e9, snapshotRetries: 0 })
        let r = [[a.t.ok, a.t.reason, a.t.launchCode, a.t.retryable, a.reqs], [b.t.ok, b.t.reason, 'launchCode' in b.t]]
        let rr = [[false, 'camofox-error', 'E_SPAWN', false, null], [false, 'camofox-empty', false]]
        assert.strict.deepEqual(r, rr)
    })

})


describe('Camofox階之位址檢查與啟動失敗代碼(經fetchWebByCamofox)', function() {

    this.timeout(120000)

    //把@askjo/camofox-browser視為未安裝(替換模組解析), 於fn期間有效
    let withoutCamofox = async (fn) => {
        let orig = Module._resolveFilename
        Module._resolveFilename = function(req, ...rest) {
            if (String(req).startsWith('@askjo/camofox-browser')) {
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

    it('未安裝者為camofox-not-found, 帶E_NOT_INSTALLED', async function() {
        let t = await withoutCamofox(() => fetchWebByCamofox('https://u:pw@h.invalid/a/b?id=user-7#c', { useShowLog: false }))
        let r = [t.status, t.reason, t.launchCode, t.attempts, t.url]
        assert.strict.deepEqual(r, ['error', 'camofox-not-found', 'E_NOT_INSTALLED', 0, 'https://h.invalid/a/b'])
    })

    //推導之目標查不到名稱者於起server前即失敗, 故不起任何server
    it('navigationTimeoutMs只讀一次(不隨重試增加)並用於名稱查詢', async function() {
        if (!camofoxInstalled) {
            this.skip()
        }
        let n = 0
        let opt = {
            get navigationTimeoutMs() {
                n += 1
                return n === 1 ? 120 : 60000
            },
            _depth: 1,
            maxRetries: 1,
            useShowLog: false,
            _lookup: () => new Promise(() => {}),
        }
        let t0 = performance.now()
        let t = await fetchWebByCamofox(URL_T, opt)
        let ms = performance.now() - t0
        assert.strict.deepEqual([t.reason, t.message, t.attempts, n, ms < 10000], ['camofox-error', 'could not resolve host', 2, 1, true], String(ms))
    })

    //推導之目標查不到名稱者可重試而不起server, 故只看等待
    it('重試之等待依opt.baseDelayMs與opt.maxDelayMs', async function() {
        if (!camofoxInstalled) {
            this.skip()
        }
        let write = process.stderr.write
        let out = ''
        process.stderr.write = (s) => {
            out += String(s)
            return true
        }
        let t
        try {
            t = await fetchWebByCamofox(URL_T, {
                _depth: 1,
                maxRetries: 3,
                baseDelayMs: 10,
                maxDelayMs: 25,
                _lookup: async () => {
                    throw Object.assign(new Error('x'), { code: 'ENOTFOUND' })
                },
            })
        }
        finally {
            process.stderr.write = write
        }
        let r = [t.message, t.attempts, [...out.matchAll(/等 (\d+)ms/g)].map((m) => Number(m[1]))]
        let rr = ['could not resolve host', 4, [10, 20, 25]]
        assert.strict.deepEqual(r, rr)
    })

    describe('假server', function() {

        before(function() {
            if (!camofoxInstalled || isCI) {
                this.skip()
            }
        })

        let run = (fakeOpt, opt = {}) => withCamofoxFake(fakeOpt, async (fake) => {
            let t = await fetchWebByCamofox(URL_T, {
                _lookup: PUBLIC, port: fake.port, maxRetries: 1, snapshotRetries: 1, snapshotWaitMs: 10, serverStartTimeoutMs: 10000, useShowLog: false, ...opt,
            })
            return { t, requests: fake.requests }
        })
        let count = (reqs, s) => reqs.filter((v) => v === s).length

        it('走到內網者只嘗試1次, 結果帶finalUrl而不含內容', async function() {
            let { t, requests } = await run({ snapshots: [thin(INTERNAL)] })
            let r = [t.status, t.reason, t.finalUrl, t.attempts, 'html' in t, 'launchCode' in t, count(requests, 'POST /tabs'), count(requests, 'GET /tabs/tab-1/snapshot'), count(requests, 'DELETE /tabs/tab-1')]
            let rr = ['error', 'internal-address', INTERNAL, 1, false, false, 1, 1, 1]
            assert.strict.deepEqual(r, rr)
        })

        it('推導之目標指向內網者不連server', async function() {
            let { t, requests } = await run({ snapshots: [ok()] }, { _lookup: LOCAL, _depth: 1 })
            assert.strict.deepEqual([t.reason, t.finalUrl, t.attempts, requests], ['internal-address', URL_T, 1, []])
        })

        it('server起不來與就緒前結束者帶E_SPAWN而只試1次, 逾時未就緒者帶E_START_TIMEOUT而重試', async function() {

            //以不存在之node執行檔造出起不來
            let execOld = process.execPath
            process.execPath = path.join(FD_TMP, 'none', 'node.exe')
            let a
            try {
                a = await fetchWebByCamofox(URL_T, { _lookup: PUBLIC, port: await freePort(), maxRetries: 2, serverStartTimeoutMs: 20000, useShowLog: false })
            }
            finally {
                process.execPath = execOld
            }

            //埠已被未就緒之他者占用: 真server起動後因埠被占用而結束
            let b = (await run({ notReady: true }, { maxRetries: 2 })).t

            //時限短於真server起動所需, 故於其結束前即逾時
            let c = (await run({ notReady: true }, { maxRetries: 1, baseDelayMs: 1, serverStartTimeoutMs: 50 })).t

            let r = [
                [a.reason, a.launchCode, a.message.startsWith('camofox server spawn failed: '), a.attempts],
                [b.reason, b.launchCode, b.message, b.attempts],
                [c.reason, c.launchCode, c.message, c.attempts],
            ]
            let rr = [
                ['camofox-error', 'E_SPAWN', true, 1],
                ['camofox-error', 'E_SPAWN', 'camofox server exited during startup (exit code 1)', 1],
                ['camofox-error', 'E_START_TIMEOUT', 'camofox server failed to start within 0.05s', 2],
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('開分頁失敗、snapshot請求失敗、內容為空者不帶launchCode', async function() {
            let r = []
            for (let o of [{ failCreate: true }, { failSnapshot: true }, { snapshots: [thin()] }]) {
                let { t } = await run(o, { maxRetries: 0 })
                r.push([t.reason, 'launchCode' in t, 'finalUrl' in t])
            }
            let rr = [['camofox-error', false, false], ['camofox-error', false, false], ['camofox-empty', false, false]]
            assert.strict.deepEqual(r, rr)
        })

    })

})
