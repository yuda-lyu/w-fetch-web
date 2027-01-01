import './tools/browserGuard.mjs'
import './tools/noDns.mjs'
import assert from 'assert/strict'
import { spawn } from 'child_process'
import fs from 'fs'
import net from 'net'
import path from 'path'
import delay from 'wsemi/src/delay.mjs'
import isPidAlive from 'wsemi/src/isPidAlive.mjs'
import execProcessKillPid from 'wsemi/src/execProcessKillPid.mjs'
import runCamofoxAttempt, { killProcessTree } from '../src/runCamofoxAttempt.mjs'
import fakeCamoufoxExe from './tools/fakeCamoufoxExe.mjs'


//runCamofoxAttempt: 大頁面分段取完、各請求之上限與單次嘗試之總時限、終止行程樹後遺留之瀏覽器行程。
//
//受測物起的server以test/tools/camofoxScriptServer.mjs代替(真子行程、真HTTP、真行程樹終止), 不啟動任何瀏覽器。
//被fake掉者: 擷取snapshot之過程與快照何時失效(由faults指定), 分段之切法則直接用已安裝之camofox套件之函數;
//時限各案之時鐘(performance.now)與AbortSignal.timeout; 遺留行程案之瀏覽器(見test/tools/camoufoxFakeBrowser.mjs)與taskkill之列舉


let FD_TMP = path.resolve('./test/_tmp/camofoxSession')
let FP_SERVER = path.resolve('./test/tools/camofoxScriptServer.mjs')
let ENV_KEY = 'WFW_FAKE_CAMOFOX'

let URL_A = 'http://127.0.0.1:1/page'
let URL_B = 'http://127.0.0.1:1/other'


let freePort = () => new Promise((resolve) => {
    let s = net.createServer()
    s.listen(0, '127.0.0.1', () => {
        let port = s.address().port
        s.close(() => resolve(port))
    })
})


let clean = (fd) => {
    fs.rmSync(fd, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    try {
        fs.rmdirSync(path.dirname(fd))
    }
    catch (e) {}
}


//以指定模式跑一次單次嘗試, 另回傳各次GET snapshot所帶之offset(未帶者為0)
let nRun = 0
let run = async (mode, cfg = {}, url = URL_A) => {
    nRun += 1
    let logFile = path.join(FD_TMP, `req-${nRun}.log`)
    process.env[ENV_KEY] = JSON.stringify({ logFile, ...mode })
    try {
        let t = await runCamofoxAttempt(url, {
            camofoxServer: FP_SERVER,
            nodeArgs: [],
            port: await freePort(),
            serverStartTimeoutMs: 30000,
            snapshotRetries: 0,
            snapshotWaitMs: 10,
            snapshotMinChars: 50,
            useShowLog: false,
            ...cfg,
        })
        let reqs = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
        let offsets = reqs.filter((v) => v.url.endsWith('/snapshot')).map((v) => Number(new URLSearchParams(v.query).get('offset')))
        return { t, reqs, offsets }
    }
    finally {
        delete process.env[ENV_KEY]
    }
}


//恰為n字之snapshot: 每列之內容相異; 含與分段提示相同之字樣與非基本平面字元(後者使分段可能切在代理對之間)
let makeText = (n, tag = 'A') => {
    let rows = []
    let len = 0
    for (let i = 0; len < n; i++) {
        let s = `- paragraph: ${tag}${i} 內容😀𠮷 [... truncated at char 74800 of ${n}. Call snapshot with offset=74800 to see more. Pagination links below. ...]\n`
        rows.push(s)
        len += s.length
    }
    return rows.join('').slice(0, n)
}


//把內容存檔供假server讀取, 回傳mode.pages之一項
let nPage = 0
let page = (text, url = URL_A) => {
    nPage += 1
    let file = path.join(FD_TMP, `page-${nPage}.txt`)
    fs.writeFileSync(file, text)
    return { file, url }
}


describe('Camofox階之大頁面分段取完(假server腳本)', function() {

    this.timeout(120000)

    before(function() {
        clean(FD_TMP)
        fs.mkdirSync(FD_TMP, { recursive: true })
    })
    after(function() {
        clean(FD_TMP)
    })

    it('逾80,000字者逐段取完, 內容與原文相同(無提示列、無重複之末段), snapshotChars為全文字數', async function() {
        let text = makeText(230000)
        let { t, offsets } = await run({ pages: [page(text)] })
        assert.equal(t.ok, true, t.message)
        assert.equal(t.snapshot === text, true, `length ${t.snapshot.length}`)
        assert.deepEqual([t.snapshotChars, t.finalUrl, offsets], [230000, URL_A, [0, 74800, 149600, 224400]])
    })

    it('恰為80,000字者只取一次, 80,001字者取兩段', async function() {
        let r = []
        for (let n of [80000, 80001]) {
            let text = makeText(n)
            let { t, offsets } = await run({ pages: [page(text)] })
            r.push([t.snapshot === text, t.snapshotChars, offsets])
        }
        assert.deepEqual(r, [[true, 80000, [0]], [true, 80001, [0, 74800]]])
    })

    it('5,000,000字者取完; 段數逾上限者不當成完整結果, 且不再重取', async function() {
        let text = makeText(5000000)
        let a = await run({ pages: [page(text)] })
        assert.deepEqual([a.t.ok, a.t.snapshot === text, a.offsets.length], [true, true, 67])

        let b = await run({ pages: [page(makeText(5400000))] })
        assert.deepEqual([b.t.ok, b.t.reason, b.t.retryable, b.offsets.length], [false, 'camofox-error', undefined, 70])
        assert.equal(b.t.message, 'camofox snapshot incomplete, content not fully retrieved: more than 70 segments')
    })

    //快照失效之各種表現: 皆由第一段重取一次, 結果為第二次擷取之內容
    //renew為真server之作法: 快照已不在時不理會offset而重新擷取, 回第一段; 字數與網址可與先前相同
    //overwrite為較早而逾時之擷取此時才完成, 其快照取代了第一段所屬者
    //前四者於該段即看得出而不再取其後各段, 末兩項須取完才看得出
    let stales = [
        ['網址改變', { 1: { url: URL_B } }, 230000, [0, 74800, 0, 74800, 149600, 224400]],
        ['總字數改變', { 1: { totalChars: 230001 } }, 230000, [0, 74800, 0, 74800, 149600, 224400]],
        ['快照失效而server重新擷取(字數與網址皆相同)', { 1: 'renew' }, 230000, [0, 74800, 0, 74800, 149600, 224400]],
        ['快照失效發生於末段(字數與網址皆相同)', { 1: 'renew' }, 100000, [0, 74800, 0, 74800]],
        ['後續段之內容拼不回原文', { 2: { snapshot: '- paragraph: x' } }, 230000, [0, 74800, 149600, 224400, 0, 74800, 149600, 224400]],
        ['快照已換成另一次擷取之內容(字數與網址皆相同, 仍依offset回應)', { 1: 'overwrite' }, 230000, [0, 74800, 149600, 224400, 0, 74800, 149600, 224400]],
    ]
    for (let [name, faults, n, reads] of stales) {
        it(`取後續段時${name}者, 由第一段重取一次`, async function() {
            let again = makeText(n, 'B')
            let { t, offsets } = await run({ pages: [page(makeText(n)), page(again)], faults })
            assert.equal(t.ok, true, t.message)
            assert.equal(t.snapshot === again, true, t.snapshot.slice(0, 80))
            assert.deepEqual([offsets, t.snapshotChars, t.finalUrl], [reads, n, URL_A])
        })
    }

    it('回應之字數與所稱者不同而又未標示還有後續者, 不當成全文: 重取一次, 仍不符者為可重試之失敗', async function() {
        let text = makeText(3000)
        let r = []
        for (let bad of [{ totalChars: 9999 }, { truncated: true }]) {
            let a = await run({ pages: [page(text)], firstFaults: { 1: bad } })
            let b = await run({ pages: [page(text)], firstFaults: { 1: bad, 2: bad } })
            r.push([a.t.ok, a.t.snapshot === text, a.t.snapshotChars, a.offsets], [b.t, b.offsets])
        }
        let one = [
            [true, true, 3000, [0, 0]],
            [{ ok: false, reason: 'camofox-error', message: 'camofox snapshot incomplete, content not fully retrieved: page changed while being read' }, [0, 0]],
        ]
        assert.deepEqual(r, [...one, ...one])
    })

    it('重取後字數不足80,000者, 以該次之內容為結果', async function() {
        let small = makeText(3000, 'B')
        let { t, offsets } = await run({ pages: [page(makeText(150000)), page(small, URL_B)], faults: { 1: { url: URL_B } } })
        assert.deepEqual([t.ok, t.snapshot === small, t.snapshotChars, t.finalUrl, offsets], [true, true, 3000, URL_B, [0, 74800, 0]])
    })

    it('重取一次仍不一致者為可重試之失敗, 訊息寫明內容未取完', async function() {
        let { t, offsets } = await run({ pages: [page(makeText(150000))], faults: { 1: { url: URL_B }, 2: { url: URL_B } } })
        assert.deepEqual(t, { ok: false, reason: 'camofox-error', message: 'camofox snapshot incomplete, content not fully retrieved: page changed while being read' })
        assert.deepEqual(offsets, [0, 74800, 0, 74800])
    })

    it('由第一段重取而未取得者(斷線、分頁已不存在、非JSON、狀態碼非2xx、沒有snapshot字串)為可重試之失敗, 訊息寫明內容未取完', async function() {
        let head = 'camofox snapshot incomplete, content not fully retrieved: '
        let r = []
        for (let fault of ['drop', 'error', 'text', 'status', { snapshot: null }]) {
            let { t, offsets } = await run({ pages: [page(makeText(150000))], faults: { 1: { url: URL_B } }, firstFaults: { 2: fault } })
            r.push([t.ok, t.reason, t.retryable, String(t.message).replace(/fetch failed.*$/, 'fetch failed'), offsets])
        }
        let one = (why) => [false, 'camofox-error', undefined, head + why, [0, 74800, 0]]
        let none = one('no snapshot in response')
        assert.deepEqual(r, [one('fetch failed'), none, none, none, none])
    })

    it('由第一段重取而未取得者, 不報為前一輪之舊錯誤', async function() {
        let { t, offsets } = await run({ pages: [page(makeText(150000))], faults: { 1: { url: URL_B } }, firstFaults: { 1: 'drop', 3: 'text', 4: 'text' } }, { snapshotRetries: 1 })
        assert.deepEqual(t, { ok: false, reason: 'camofox-error', message: 'camofox snapshot incomplete, content not fully retrieved: no snapshot in response' })
        assert.deepEqual(offsets, [0, 0, 74800, 0, 0])
    })

    it('由第一段重取而未取得者, 不沿用前次之第一段', async function() {

        //過程訊息之字數亦不得沿用前次者
        let logs = []
        let orig = process.stderr.write
        process.stderr.write = (s) => logs.push(s)
        let r = null
        try {
            r = await run({ pages: [page(makeText(150000))], faults: { 1: { url: URL_B } }, firstFaults: { 2: 'drop', 3: 'drop' } }, { snapshotRetries: 1, useShowLog: true })
        }
        finally {
            process.stderr.write = orig
        }
        let { t, offsets } = r
        assert.deepEqual([t.ok, t.reason, t.retryable, offsets], [false, 'camofox-error', undefined, [0, 74800, 0, 0]], t.message)
        assert.deepEqual(logs, ['[fetchWebByCamofox] snapshot 1 only 0 chars, waiting 10ms...\n'])
    })

    it('第一段曾得非JSON之回應而其後斷線者, 以請求失敗回報', async function() {
        let { t, offsets } = await run({ pages: [page(makeText(3000))], firstFaults: { 1: 'text', 2: 'drop' } }, { snapshotRetries: 1 })
        assert.deepEqual([t.ok, t.reason, t.message.startsWith('snapshot request failed: fetch failed'), offsets], [false, 'camofox-error', true, [0, 0]], t.message)
    })

    //camofox-empty不重試(FW12), 故只用於最後一次確有取得snapshot而字數不足者; 沒有取得者不得報為camofox-empty, 否則server一時之錯誤亦不再重試
    it('第一段未取得者為可重試之camofox-error, 不論先前有無取得字數不足之內容; 最後一次確有取得而字數不足者為不重試之camofox-empty', async function() {
        let thin = page('- paragraph: a')
        let r = []
        for (let firstFaults of [{ 1: 'error', 2: 'error' }, { 1: 'text', 2: 'text' }, { 1: 'status', 2: 'status' }, { 1: { snapshot: null }, 2: { snapshot: null } }, { 2: 'error' }, { 2: 'drop' }, { 1: 'drop' }, {}]) {
            let { t, offsets } = await run({ pages: [thin], firstFaults }, { snapshotRetries: 1 })
            r.push([t.ok, t.reason, t.retryable, String(t.message).replace(/fetch failed.*$/, 'fetch failed'), offsets.length])
        }
        let failed = (why) => [false, 'camofox-error', undefined, 'snapshot request failed: ' + why, 2]
        let empty = [false, 'camofox-empty', false, 'camofox snapshot empty (14 chars)', 2]
        let none = 'no snapshot in response'
        assert.deepEqual(r, [failed(none), failed(none), failed(none), failed(none), failed(none), failed('fetch failed'), empty, empty])
    })

    it('內容達最低字數而未達足夠字數者, 其後之重取斷線仍以已取得之內容為結果', async function() {
        let text = makeText(120)
        let { t, offsets } = await run({ pages: [page(text)], firstFaults: { 2: 'drop' } }, { snapshotRetries: 1 })
        assert.deepEqual([t.ok, t.snapshot === text, t.snapshotChars, offsets], [true, true, 120, [0, 0]], t.message)
    })

    it('各錯誤出口之訊息: 所抓網址之查詢值單獨出現者亦遮蔽', async function() {
        let orig = globalThis.fetch
        let withFetch = async (isHit, fn) => {
            globalThis.fetch = async (u, ...rest) => {
                if (String(u).includes('/snapshot') && isHit(String(u))) {
                    throw new Error('read user-7')
                }
                return orig(u, ...rest)
            }
            try {
                return (await fn()).t.message
            }
            finally {
                globalThis.fetch = orig
            }
        }
        let url = URL_A + '?id=user-7'
        let r = [
            await withFetch((u) => !u.includes('offset='), () => run({ pages: [page('- paragraph: a', url)] }, {}, url)),
            await withFetch((u) => u.includes('offset='), () => run({ pages: [page(makeText(90000), url)] }, {}, url)),

            //server行程起不來之兩途徑(error事件、同步拋出): 以其訊息內必有之字樣為查詢值
            (await run({}, { camofoxServer: path.join(FD_TMP, 'none', 'server.js') }, URL_A + '?id=ENOENT')).t.message.replace(/(failed: spawn ).* /, '$1<node> '),
            /Received|\*\*\*/.exec((await run({}, { camofoxServer: 'a\0b' }, URL_A + '?id=Received')).t.message)?.[0],
        ]
        assert.deepEqual(r, [
            'snapshot request failed: read ***',
            'camofox snapshot incomplete, content not fully retrieved: read ***',
            'camofox server spawn failed: spawn <node> ***',
            '***',
        ])
    })

    it('任一段取不到者為可重試之失敗, 不重取第一段', async function() {
        let text = makeText(230000)
        let a = await run({ pages: [page(text)], faults: { 2: 'drop' } })
        let b = await run({ pages: [page(text)], faults: { 2: 'error' } })
        let c = await run({ pages: [page(text)], faults: { 2: 'text' } })
        let d = await run({ pages: [page(text)], faults: { 2: 'status' } })
        let e = await run({ pages: [page(text)], faults: { 2: { snapshot: null } } })
        let head = 'camofox snapshot incomplete, content not fully retrieved: '
        assert.deepEqual([a.t.ok, a.t.reason, a.t.retryable, a.t.message.startsWith(head + 'fetch failed'), a.offsets], [false, 'camofox-error', undefined, true, [0, 74800, 149600]], a.t.message)
        for (let v of [b, c, d, e]) {
            assert.deepEqual([v.t, v.offsets], [{ ok: false, reason: 'camofox-error', message: head + 'segment at 149600 unavailable' }, [0, 74800, 149600]])
        }
    })

    it('第一段之位址即指向內網者擋下, 不取其後各段', async function() {
        let start = 'https://a.invalid/page'
        let inner = 'http://169.254.169.254/latest'
        let _lookup = async () => [{ address: '93.184.216.34', family: 4 }]
        let { t, offsets } = await run({ pages: [page(makeText(150000), inner)] }, { opt: { _lookup } }, start)
        assert.deepEqual([t.ok, t.reason, t.retryable, t.finalUrl, offsets], [false, 'internal-address', false, inner, [0]])
    })

    it('後續段之位址指向內網者即擋下, 不重試亦不重取', async function() {
        let start = 'https://a.invalid/page'
        let inner = 'http://169.254.169.254/latest'
        let _lookup = async () => [{ address: '93.184.216.34', family: 4 }]
        let { t, offsets } = await run({ pages: [page(makeText(150000), start)], faults: { 1: { url: inner } } }, { opt: { _lookup } }, start)
        assert.deepEqual([t.ok, t.reason, t.retryable, t.finalUrl, offsets], [false, 'internal-address', false, inner, [0, 74800]])
    })

    it('每一段皆重查主機名, 其中一段改答內網即擋下', async function() {
        let start = 'https://a.invalid/page'

        //起點、第一段、第二段各查一次, 第三段改答內網
        let n = 0
        let _lookup = async () => {
            n += 1
            return [{ address: n < 4 ? '93.184.216.34' : '10.0.0.1', family: 4 }]
        }
        let { t, offsets } = await run({ pages: [page(makeText(230000), start)] }, { opt: { _lookup } }, start)
        assert.deepEqual([t.reason, t.finalUrl, offsets], ['internal-address', start, [0, 74800, 149600]])
    })

})


describe('Camofox階之各請求上限與單次嘗試之總時限(假server腳本)', function() {

    this.timeout(60000)

    let restore = () => {}
    before(function() {
        clean(FD_TMP)
        fs.mkdirSync(FD_TMP, { recursive: true })
    })
    after(function() {
        clean(FD_TMP)
    })
    afterEach(function() {
        restore()
    })

    //記錄各請求之方法、路徑與上限; 時鐘固定, 只由onRequest撥動(回傳要前進之毫秒); scale為實際計時之縮小倍率
    let spy = (onRequest = () => 0, scale = 1) => {
        let calls = []
        let now = 1000
        let ms = null
        let origTimeout = AbortSignal.timeout
        let origFetch = globalThis.fetch
        AbortSignal.timeout = (n) => {
            ms = n
            return origTimeout.call(AbortSignal, Math.ceil(n / scale))
        }
        globalThis.fetch = (url, opt) => {
            let u = new URL(url)
            let key = (opt.method || 'GET') + ' ' + u.pathname.replace(/^\/tabs\/[^/]+/, '/tab') + (u.searchParams.has('offset') ? '+' : '')
            calls.push([key, ms])
            now += onRequest(key)
            return origFetch(url, opt)
        }
        performance.now = () => now
        restore = () => {
            AbortSignal.timeout = origTimeout
            globalThis.fetch = origFetch
            delete performance.now
            restore = () => {}
        }

        //就緒探測之次數不定, 只留一列
        return () => calls.filter((v, i) => i === 0 || v[0] !== 'GET /tabs')
    }

    it('建立分頁之請求上限60秒, 其餘(就緒探測、取snapshot各段、關閉分頁)為15秒', async function() {
        let get = spy()
        let { t } = await run({ pages: [page(makeText(100000))] }, { snapshotRetries: 3, snapshotWaitMs: 5000 })
        assert.equal(t.ok, true, t.message)
        assert.deepEqual(get(), [['GET /tabs', 15000], ['POST /tabs', 60000], ['GET /tab/snapshot', 15000], ['GET /tab/snapshot+', 15000], ['DELETE /tab', 15000]])
    })

    it('字數不足而重取者, 兩次請求至少相隔snapshotWaitMs', async function() {

        //只斷言下限: 機器忙碌只會使間隔更長
        let ts = []
        spy((key) => {
            if (key === 'GET /tab/snapshot') {
                ts.push(Date.now())
            }
            return 0
        })
        let { t } = await run({ firstFaults: { 1: 'error' }, pages: [page(makeText(3000))] }, { snapshotRetries: 1, snapshotWaitMs: 2000 })
        assert.deepEqual([t.ok, ts.length, ts[1] - ts[0] >= 1950], [true, 2, true], `gap ${ts[1] - ts[0]}`)
    })

    it('關閉分頁之請求有回應後才終止server; 該請求失敗者不影響已取得之結果', async function() {
        spy()
        let done = []
        let inner = globalThis.fetch
        globalThis.fetch = async (url, opt) => {
            let res = await inner(url, opt)
            if (opt.method === 'DELETE') {
                done.push(res.status)
            }
            return res
        }
        let a = await run({ closeFault: 4000 })
        assert.deepEqual([a.t.ok, done], [true, [200]])
        let b = await run({ closeFault: 'drop' })
        assert.deepEqual([b.t.ok, done], [true, [200]], b.t.message)
    })

    it('建立分頁逾15秒而未達60秒者仍成功(計時縮小為十分之一)', async function() {
        spy(undefined, 10)
        let { t } = await run({ createDelayMs: 3000 })
        assert.deepEqual([t.ok, t.message], [true, undefined])
    })

    it('單次嘗試之總時限為原各步上限之和(建立分頁以15秒計), 建立分頁多用之時間由其後各請求扣除', async function() {

        //2000 + 15000×2(建立、關閉分頁) + (15000+1000)×3(取snapshot與查主機名) + 100×2(重取間隔) = 80200
        let get = spy((key) => key === 'POST /tabs' ? 75000 : 0)
        let { t } = await run({}, { serverStartTimeoutMs: 2000, navTimeout: 1000, snapshotRetries: 2, snapshotWaitMs: 100 })
        assert.equal(t.ok, true, t.message)

        //取snapshot者另留出其後查主機名之1000毫秒
        assert.deepEqual(get().slice(1), [['POST /tabs', 60000], ['GET /tab/snapshot', 4200], ['DELETE /tab', 5200]])
    })

    it('剩餘時間只夠查主機名者, 不送取snapshot之請求, 回可重試之失敗; 關閉分頁仍用其餘之時間', async function() {

        //總時限為2000 + 15000×2 + (15000+1000) = 48000, 建立分頁後餘1000或1001
        let r = []
        for (let ms of [47000, 46999]) {
            let get = spy((key) => key === 'POST /tabs' ? ms : 0)
            let { t } = await run({}, { serverStartTimeoutMs: 2000, navTimeout: 1000 })
            r.push([t.ok, t.reason, t.retryable, ms === 47000 ? t.message : '', get().slice(1)])
            restore()
        }

        //餘1001者上限只有1毫秒, 與本機之回應何者先到不定, 只驗有送出
        assert.deepEqual(r[0], [false, 'camofox-error', undefined, 'snapshot request failed: time limit of this attempt reached', [['POST /tabs', 48000], ['DELETE /tab', 1000]]])
        assert.deepEqual(r[1][4], [['POST /tabs', 48000], ['GET /tab/snapshot', 1], ['DELETE /tab', 1001]])
    })

    it('總時限不足60秒者, 建立分頁以總時限為上限', async function() {
        let get = spy()
        await run({}, { serverStartTimeoutMs: 5000, navTimeout: 1000 })
        assert.deepEqual(get()[1], ['POST /tabs', 51000])
    })

    it('未給navTimeout者以15秒計', async function() {

        //總時限為5000 + 15000×2 + (15000+navTimeout); 建立分頁用48000、取snapshot用5000後, 關閉分頁之上限即navTimeout - 3000, 逐毫秒可辨
        let r = []
        for (let cfg of [{}, { navTimeout: 15000 }, { navTimeout: 14999 }]) {
            let get = spy((key) => ({ 'POST /tabs': 48000, 'GET /tab/snapshot': 5000 })[key] || 0)
            let { t } = await run({}, { serverStartTimeoutMs: 5000, ...cfg })
            r.push([t.ok, ...get().slice(1)])
            restore()
        }
        let one = (ms) => [true, ['POST /tabs', 60000], ['GET /tab/snapshot', 2000], ['DELETE /tab', ms]]
        assert.deepEqual(r, [one(12000), one(12000), one(11999)])
    })

    it('總時限用盡後不送任何請求, 亦不等待重取間隔', async function() {

        //重取間隔大於本案之時限, 照等者即逾時
        this.timeout(30000)
        let r = []
        for (let key of ['POST /tabs', 'GET /tab/snapshot']) {
            let logs = []
            let get = spy((k) => k === key ? 1e9 : 0)
            let orig = process.stderr.write
            process.stderr.write = (s) => logs.push(s)
            let v = null
            try {
                v = await run({ pages: [page('- paragraph: a')] }, { snapshotRetries: 2, snapshotWaitMs: 35000, useShowLog: true })
            }
            finally {
                process.stderr.write = orig
            }
            r.push([v.t, get().slice(2).map((c) => c[0]), logs.length])
            restore()
        }

        //後者先取得字數不足之內容, 其後未能再取, 不得視為內容確實不足
        let fail = { ok: false, reason: 'camofox-error', message: 'snapshot request failed: time limit of this attempt reached' }
        assert.deepEqual(r, [[fail, [], 0], [fail, ['GET /tab/snapshot'], 1]])
    })

    it('取後續段時總時限用盡者不送其請求, 回可重試之失敗', async function() {
        let get = spy((key) => key === 'GET /tab/snapshot' ? 1e9 : 0)
        let { t } = await run({ pages: [page(makeText(100000))] })
        assert.deepEqual([t, get().slice(2).map((v) => v[0])], [
            { ok: false, reason: 'camofox-error', message: 'camofox snapshot incomplete, content not fully retrieved: time limit of this attempt reached' },
            ['GET /tab/snapshot'],
        ])
    })

})


describe('終止行程樹後遺留之瀏覽器行程(只在Windows)', function() {

    this.timeout(60000)

    //本案所起之各行程, 結束時一律終止
    let procs = []
    let logFile = path.join(FD_TMP, 'browser.log')
    let rows = () => fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter((l) => l.endsWith('}')).map((l) => JSON.parse(l)) : []

    //等到成立為止, 逾時回false
    let until = async (fun, ms = 20000) => {
        for (let t = Date.now(); !fun(); await delay(20)) {
            if (Date.now() - t > ms) {
                return false
            }
        }
        return true
    }

    before(function() {
        if (process.platform !== 'win32') {
            this.skip()
        }
        clean(FD_TMP)
        fs.mkdirSync(FD_TMP, { recursive: true })
    })
    after(async function() {
        for (let pid of [...procs.map((v) => v.pid), ...rows().map((v) => v.pid)].filter((v) => isPidAlive(v))) {
            process.kill(pid)
        }
        clean(FD_TMP)
    })

    it('列舉行程樹之後才新開之內容行程亦已終止; 他人之同名行程不受影響', async function() {
        let exe = fakeCamoufoxExe(FD_TMP)

        //映像名相同而父行程為本測試行程者
        let other = spawn(exe.lite, ['-n', '60', '127.0.0.1'], { stdio: 'ignore', windowsHide: true })
        let server = spawn(process.execPath, [path.resolve('./test/tools/camoufoxFakeBrowser.mjs'), 'server', exe.main, exe.lite, logFile], { stdio: 'ignore', windowsHide: true })
        procs.push(other, server)
        assert.equal(await until(() => rows().length === 4), true, 'browser not ready')

        //taskkill先列舉整棵樹再逐一終止: 於兩者之間令主行程另開一個內容行程, 使「偶爾」成為必然;
        //行程清單之查詢與遺留者之終止皆為真
        await killProcessTree(server, {
            killTree: async (pid, opt) => {
                if (pid !== server.pid) {
                    return execProcessKillPid(pid, opt)
                }
                let listed = [pid, ...rows().map((v) => v.pid)]
                fs.writeFileSync(logFile + '.open', '')
                await until(() => rows().length === 5)
                for (let v of listed.reverse()) {
                    process.kill(v)
                }
            },
        })

        assert.deepEqual(rows().map((v) => v.role), ['launcher', 'main', 'content', 'content', 'late'])
        let isAllDead = await until(() => rows().every((v) => !isPidAlive(v.pid)), 3000)
        let left = rows().filter((v) => isPidAlive(v.pid)).map((v) => v.role)
        assert.deepEqual([isAllDead, left, isPidAlive(other.pid)], [true, [], true])
    })

})
