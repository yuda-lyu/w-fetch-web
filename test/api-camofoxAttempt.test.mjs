import './tools/browserGuard.mjs'
import assert from 'assert'
import childProcess from 'child_process'
import fs from 'fs'
import net from 'net'
import path from 'path'
import util from 'util'
import { syncBuiltinESMExports } from 'module'
import isPidAlive from 'wsemi/src/isPidAlive.mjs'
import runCamofoxAttempt from '../src/runCamofoxAttempt.mjs'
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

    it('spawn失敗(找不到node)時回camofox-error, 不成為未處理之error事件', async function() {
        let pathOld = process.env.PATH
        process.env.PATH = ''
        let t
        let t0 = Date.now()
        try {
            t = await runAttempt({}, { serverStartTimeoutMs: 30000 })
        }
        finally {
            process.env.PATH = pathOld
        }
        let ms = Date.now() - t0
        let r = [t.ok, t.reason, t.message.startsWith('camofox server spawn failed: '), ms < 20000]
        let rr = [false, 'camofox-error', true, true]
        assert.strict.deepEqual(r, rr, `${t.message} elapsed ${ms}ms`)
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
        let thin = { totalChars: 10, snapshot: '- paragraph: a' }
        let off = await captureStderr(() => runAttempt({ snapshot: thin }, { snapshotRetries: 1, useShowLog: false }))
        let on = await captureStderr(() => runAttempt({ snapshot: thin }, { snapshotRetries: 1 }))
        let r = [off.includes('[fetchWebByCamofox]'), on.includes('[fetchWebByCamofox] snapshot 1 only 10 chars')]
        let rr = [false, true]
        assert.strict.deepEqual(r, rr)
    })

    it('server回報之錯誤含憑證時, 對外訊息遮罩後回傳', async function() {
        let t = await runAttempt({ createError: 'cannot open https://u:pw1234@h.example/a?token=abc12345' })
        let r = [t.reason, t.message]
        let rr = ['camofox-error', 'tab creation failed: cannot open https://***@h.example/a?token=***']
        assert.strict.deepEqual(r, rr)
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
                await fetchWebByCamofox('https://mp.weixin.qq.com/s/abc', { port: fake.port, maxRetries: 1, serverStartTimeoutMs: 10000, useShowLog: false })
            })
            await withCamofoxFake({ snapshots: [{ totalChars: 10, snapshot: '- paragraph: a' }] }, async (fake) => {
                await fetchWebByCamofox('https://mp.weixin.qq.com/s/abc', { port: fake.port, maxRetries: 0, serverStartTimeoutMs: 10000, snapshotRetries: 1, snapshotWaitMs: 10, useShowLog: false })
            })
        })
        let r = out.includes('[fetchWebByCamofox]')
        let rr = false
        assert.strict.deepEqual(r, rr, out)
    })

    it('超出埠號範圍之port視為未給, 改用預設埠19377', async function() {

        //假server綁在預設埠; port:70000若原樣使用, 連線網址無效而回camofox-error
        await withCamofoxFake({ snapshots: [{ totalChars: 1200, snapshot: '- paragraph: ' + 'y'.repeat(300) }], port: 19377 }, async () => {
            let t = await fetchWebByCamofox('https://mp.weixin.qq.com/s/abc', { port: 70000, maxRetries: 0, serverStartTimeoutMs: 3000, useShowLog: false })
            let r = [t.status, t.reason]
            let rr = ['success', undefined]
            assert.strict.deepEqual(r, rr)
        })
    })

})
