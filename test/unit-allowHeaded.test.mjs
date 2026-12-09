import assert from 'assert'
import map from 'lodash-es/map.js'
import fetchWeb from '../src/fetchWeb.mjs'
import buildPlan from '../src/buildPlan.mjs'
import './tools/noBrowser.mjs'
import { htmlArticle, htmlChallenge } from './tools/serverForTest.mjs'


//opt.allowHeaded: 呼叫端可禁止階梯升級到Playwright有頭階(規則帳本R-ALLOW-HEADED)。
//
//規格來源(使用端需求, Gitea #324; 主控裁定):
//  1. allowHeaded預設true=既有行為; false時method:'auto'之全部計畫(含四條網域分流)剔除headed階, 其餘階次序不變
//  2. 被剔除之階須在結果之attempts留一列可辨識之紀錄, 讓呼叫端知道還有可升之階
//  3. 明給method:'playwright-headed'而allowHeaded:false: 不啟動、回失敗結果(reason可辨識)、不reject
//  4. 給了而非布林者之處置與既有布林選項一致(視為未給)
//  5. 計畫仍為純資料: buildPlan以參數接收, 不捕捉opt
//  6. allowHeaded未給或true時之一切行為(計畫、attempts、log文字)不得改變
//
//全部以opt._fetchers替身驅動, 不啟動任何瀏覽器、不連網。
//替身所代表之真實情境: curl與headless回Cloudflare挑戰頁(被判captcha)、有頭階若被呼叫則回得到正文、
//camofox階回得到正文——即「有頭階是唯一會在使用者桌面開出視窗、且本可由下一階取代」之情境;
//真實之有頭瀏覽器行為(開窗、點擊驗證)不在本檔驗證範圍


let SKIP_MSG = 'playwright-headed skipped: opt.allowHeaded is false'
let skipRec = () => ({ method: 'playwright-headed', status: 'skipped', reason: 'headed-not-allowed', message: SKIP_MSG })

//五條含有頭階之路徑(規則帳本R-ALLOW-HEADED之站點全集), 外加四條不含有頭階之對照(PATHS_NO_HEADED)
//[名稱, 網址, method, true時鍵序列, false時鍵序列, 略過列位置(null表無), 轉址旗標初值]
let PATHS = [
    ['一般階梯', 'https://example.com/a', 'auto', ['curl', 'headless', 'headed', 'camofox'], ['curl', 'headless', 'camofox'], 2, false],
    ['headed網域', 'https://www.wsj.com/articles/abc', 'auto', ['headed', 'camofox'], ['camofox'], 0, false],
    ['JS轉址網域', 'https://news.google.com/read/CBMi', 'auto', ['headless', 'headed', 'camofox'], ['headless', 'camofox'], 1, true],
    ['SPA網域', 'https://www.msn.com/a', 'auto', ['headless', 'headed', 'camofox'], ['headless', 'camofox'], 1, false],
    ['指定playwright-headed', 'https://example.com/a', 'playwright-headed', ['headed'], [], 0, false],
]
let PATHS_NO_HEADED = [
    ['camofox網域', 'https://mp.weixin.qq.com/s/a', 'auto', ['camofox']],
    ['指定curl', 'https://example.com/a', 'curl', ['curl']],
    ['指定playwright', 'https://example.com/a', 'playwright', ['headless']],
    ['指定camofox', 'https://example.com/a', 'camofox', ['camofox']],
]
let keysOf = (t) => map(t.plan, (s) => s.key)


describe('opt.allowHeaded', function() {

    describe('buildPlan: 5條含有頭階之路徑 × allowHeaded', function() {

        it('allowHeaded為true時, 各路徑之計畫鍵序列與略過資料(spec 1: 預設即既有行為)', function() {
            let r = map(PATHS, ([, u, m]) => {
                let t = buildPlan(u, m, true, false, true)
                return [keysOf(t), t.skips]
            })
            let rr = map(PATHS, (p) => [p[3], []])
            assert.strict.deepEqual(r, rr)
        })

        it('allowHeaded未給時等同true(第5參數預設)', function() {
            let r = map(PATHS, ([, u, m]) => buildPlan(u, m, true))
            let rr = map(PATHS, ([, u, m]) => buildPlan(u, m, true, false, true))
            assert.strict.deepEqual(r, rr)
        })

        it('allowHeaded為false時, 各路徑剔除headed階、其餘階次序不變, 並以skips記錄原位(spec 1、2)', function() {
            let r = map(PATHS, ([, u, m]) => {
                let t = buildPlan(u, m, true, false, false)
                return [keysOf(t), t.skips]
            })
            let rr = map(PATHS, (p) => [p[4], [{ at: p[5], rec: skipRec() }]])
            assert.strict.deepEqual(r, rr)
        })

        it('false時計畫內不含任何headed階, 亦無method為playwright-headed之階', function() {
            let bad = []
            for (let [name, u, m] of PATHS) {
                for (let s of buildPlan(u, m, true, true, false).plan) {
                    if (s.key === 'headed' || s.method === 'playwright-headed') {
                        bad.push([name, s.key])
                    }
                }
            }
            let r = bad
            let rr = []
            assert.strict.deepEqual(r, rr)
        })

        it('false時轉址旗標初值不受影響(JS轉址網域仍為true, 其餘false)', function() {
            let r = map(PATHS, ([, u, m]) => buildPlan(u, m, true, false, false).redirect)
            let rr = map(PATHS, (p) => p[6])
            assert.strict.deepEqual(r, rr)
        })

        it('命中adapter之fetch時, adapter階仍在最前, 略過位置順延一格', function() {
            let r = map(PATHS, ([, u, m]) => {
                let t = buildPlan(u, m, true, true, false)
                return [keysOf(t), t.skips[0].at]
            })
            let rr = map(PATHS, (p) => [['adapter', ...p[4]], p[5] + 1])
            assert.strict.deepEqual(r, rr)
        })

        it('不含有頭階之路徑(camofox網域與指定curl、playwright、camofox), allowHeaded不影響計畫且無略過列', function() {
            let r = map(PATHS_NO_HEADED, ([, u, m]) => {
                let a = buildPlan(u, m, true, false, false)
                let b = buildPlan(u, m, true, false, true)
                return [keysOf(a), a.skips, JSON.stringify(a) === JSON.stringify(b)]
            })
            let rr = map(PATHS_NO_HEADED, (p) => [p[3], [], true])
            assert.strict.deepEqual(r, rr)
        })

        it('inspect關閉時: 其餘階之inspect一律false, 略過列內容不變', function() {
            let t = buildPlan('https://example.com/a', 'auto', false, false, false)
            let r = [map(t.plan, (s) => s.inspect), t.skips]
            let rr = [[false, false, false], [{ at: 2, rec: skipRec() }]]
            assert.strict.deepEqual(r, rr)
        })

        it('不合法method於false時仍回同一個error(不因allowHeaded而改變)', function() {
            let a = buildPlan('https://example.com/a', 'nope', true, false, false)
            let b = buildPlan('https://example.com/a', 'nope', true, false, true)
            let r = [a.error === b.error, typeof a.error, a.plan]
            let rr = [true, 'string', undefined]
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('buildPlan: 計畫為純資料(spec 5)', function() {

        it('回傳值可經JSON往返而不變(無函數、無closure)', function() {
            let r = map(PATHS, ([, u, m]) => {
                let t = buildPlan(u, m, true, true, false)
                return JSON.stringify(JSON.parse(JSON.stringify(t))) === JSON.stringify(t)
            })
            let rr = map(PATHS, () => true)
            assert.strict.deepEqual(r, rr)
        })

        it('同參數之重複呼叫結果相同, 且改動前一次之skips不影響下一次(每次產生新物件)', function() {
            let a = buildPlan('https://example.com/a', 'auto', true, false, false)
            a.skips[0].rec.message = 'tampered'
            a.skips[0].at = 99
            a.skips.push({ at: 0, rec: {} })
            let b = buildPlan('https://example.com/a', 'auto', true, false, false)
            let r = [b.skips]
            let rr = [[{ at: 2, rec: skipRec() }]]
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('fetchWeb: 階梯與略過紀錄(以_fetchers替身)', function() {

        let URL_PLAIN = 'https://example.com/article'
        let URL_HEADED = 'https://www.wsj.com/articles/abc'
        let URL_JS = 'https://news.google.com/read/CBMi'
        let URL_SPA = 'https://www.msn.com/a'

        //記錄呼叫之假抓取函數
        let mk = (method, result) => {
            let calls = []
            let fun = async (url, opt) => {
                calls.push({ url, waitForRedirect: opt?.waitForRedirect })
                return { method, ...result }
            }
            fun.calls = calls
            return fun
        }
        let ok = (html) => ({ status: 'success', html })
        let fail = (reason, message) => ({ status: 'error', reason, message })

        //curl與headless回挑戰頁; headed與camofox回正文(有頭階若被呼叫即成功)
        let mkFs = (o = {}) => {
            let fs = {
                curl: mk('curl', o.curl || ok(htmlChallenge)),
                playwrightHeadless: mk('playwright-headless', o.playwrightHeadless || ok(htmlChallenge)),
                playwrightHead: mk('playwright-headed', o.playwrightHead || ok(htmlArticle)),
                camofox: mk('camofox', o.camofox || ok(htmlArticle)),
            }
            fs.counts = () => [fs.curl.calls.length, fs.playwrightHeadless.calls.length, fs.playwrightHead.calls.length, fs.camofox.calls.length]
            return fs
        }
        let run = (url, fs, extra = {}) => fetchWeb(url, { useShowLog: false, _fetchers: fs, ...extra })
        let sig = (t) => map(t.attempts, (a) => [a.method, a.status, a.reason || ''])

        it('false: curl與headless皆挑戰頁時, 有頭階不被呼叫(0次)、camofox照常被呼叫, 略過列在原位', async function() {
            let fs = mkFs()
            let t = await run(URL_PLAIN, fs, { allowHeaded: false })
            let r = [t.status, t.method, fs.counts(), sig(t)]
            let rr = [
                'success',
                'camofox',
                [1, 1, 0, 1],
                [
                    ['curl', 'blocked', 'captcha'],
                    ['playwright-headless', 'blocked', 'captcha'],
                    ['playwright-headed', 'skipped', 'headed-not-allowed'],
                    ['camofox', 'success', ''],
                ],
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 略過列之完整形狀為{method,status,reason,message}且不帶其他欄位', async function() {
            let t = await run(URL_PLAIN, mkFs(), { allowHeaded: false })
            let r = t.attempts[2]
            let rr = skipRec()
            assert.strict.deepEqual(r, rr)
        })

        it('true與未給: 行為與修改前相同——有頭階被呼叫1次而成功、camofox 0次、無略過列', async function() {
            let seen = []
            for (let extra of [{ allowHeaded: true }, {}]) {
                let fs = mkFs()
                let t = await run(URL_PLAIN, fs, extra)
                seen.push([t.status, t.method, fs.counts(), sig(t)])
            }
            let one = [
                'success',
                'playwright-headed',
                [1, 1, 1, 0],
                [
                    ['curl', 'blocked', 'captcha'],
                    ['playwright-headless', 'blocked', 'captcha'],
                    ['playwright-headed', 'success', ''],
                ],
            ]
            let r = seen
            let rr = [one, one]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 全部皆挑戰頁而失敗時, 頂層reason取最後一個真實嘗試(camofox之captcha), 略過列不影響歸因', async function() {

            //有頭階之替身亦回挑戰頁(其語意為「若被呼叫也過不了」), 使「全部皆挑戰頁」名實相符; 其被略過故呼叫0次
            let fs = mkFs({ playwrightHead: ok(htmlChallenge), camofox: ok(htmlChallenge) })
            let t = await run(URL_PLAIN, fs, { allowHeaded: false })
            let r = [t.status, t.reason, fs.counts(), sig(t)]
            let rr = [
                'error',
                'captcha',
                [1, 1, 0, 1],
                [
                    ['curl', 'blocked', 'captcha'],
                    ['playwright-headless', 'blocked', 'captcha'],
                    ['playwright-headed', 'skipped', 'headed-not-allowed'],
                    ['camofox', 'blocked', 'captcha'],
                ],
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 前一階已成功時階梯未走到有頭階之位置, 不產生略過列', async function() {
            let seen = []
            let a = mkFs({ curl: ok(htmlArticle) })
            let ta = await run(URL_PLAIN, a, { allowHeaded: false })
            seen.push([ta.method, a.counts(), sig(ta)])
            let b = mkFs({ playwrightHeadless: ok(htmlArticle) })
            let tb = await run(URL_PLAIN, b, { allowHeaded: false })
            seen.push([tb.method, b.counts(), sig(tb)])
            let r = seen
            let rr = [
                ['curl', [1, 0, 0, 0], [['curl', 'success', '']]],
                ['playwright-headless', [1, 1, 0, 0], [['curl', 'blocked', 'captcha'], ['playwright-headless', 'success', '']]],
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: headed網域(requiresHeaded)直接略過有頭階而升camofox, 略過列在最前', async function() {
            let fs = mkFs()
            let t = await run(URL_HEADED, fs, { allowHeaded: false })
            let r = [t.status, t.method, fs.counts(), sig(t)]
            let rr = [
                'success',
                'camofox',
                [0, 0, 0, 1],
                [
                    ['playwright-headed', 'skipped', 'headed-not-allowed'],
                    ['camofox', 'success', ''],
                ],
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: JS轉址網域與SPA網域, headless後略過有頭階而升camofox', async function() {
            let seen = []
            for (let u of [URL_JS, URL_SPA]) {
                let fs = mkFs()
                let t = await run(u, fs, { allowHeaded: false })
                seen.push([t.method, fs.counts(), sig(t)])
            }
            let one = [
                'camofox',
                [0, 1, 0, 1],
                [
                    ['playwright-headless', 'blocked', 'captcha'],
                    ['playwright-headed', 'skipped', 'headed-not-allowed'],
                    ['camofox', 'success', ''],
                ],
            ]
            let r = seen
            let rr = [one, one]
            assert.strict.deepEqual(r, rr)
        })

        it('true: 含有頭階之三條網域分流(headed網域、JS轉址、SPA)之有頭階皆照常被呼叫(與修改前相同)', async function() {
            let seen = []
            for (let u of [URL_HEADED, URL_JS, URL_SPA]) {
                let fs = mkFs()
                let t = await run(u, fs, { allowHeaded: true })
                seen.push([t.method, fs.counts()])
            }
            let r = seen
            let rr = [
                ['playwright-headed', [0, 0, 1, 0]],
                ['playwright-headed', [0, 1, 1, 0]],
                ['playwright-headed', [0, 1, 1, 0]],
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: JS轉址網域之轉址旗標初值(true)仍傳給headless階(waitForRedirect不受影響)', async function() {
            let fs = mkFs()
            await run(URL_JS, fs, { allowHeaded: false })
            let r = fs.playwrightHeadless.calls.map((c) => c.waitForRedirect)
            let rr = [true]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 一般階梯中curl判為轉址包裝頁後, 後續headless階仍改以等待轉址抓取(執行期之redirectHint傳遞不受影響, 與true相同)', async function() {

            //守住「剔除有頭階不改變runPlan對轉址旗標之傳遞」: 一般階梯之轉址旗標初值為false,
            //只有curl階之判識結果(meta refresh)能使headless階收到true; 其中waitForRedirect一欄於舊版亦成立(本欄為不變式),
            //allowHeaded為false之那一列之method與各階呼叫次數則為舊版所無(舊版仍會升到有頭階)
            let htmlRedirect = '<html><head><meta http-equiv="refresh" content="0;url=https://a.com/b"><title>x</title></head><body></body></html>'
            let seen = []
            for (let allow of [false, true]) {
                let fs = mkFs({ curl: ok(htmlRedirect) })
                let t = await run(URL_PLAIN, fs, { allowHeaded: allow })
                seen.push([t.method, fs.counts(), fs.playwrightHeadless.calls.map((c) => c.waitForRedirect), sig(t)[0]])
            }
            let r = seen
            let rr = [
                ['camofox', [1, 1, 0, 1], [true], ['curl', 'blocked', 'redirect']],
                ['playwright-headed', [1, 1, 1, 0], [true], ['curl', 'blocked', 'redirect']],
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: camofox網域與指定非有頭方法之結果與true相同(無略過列)', async function() {
            let seen = []
            for (let [u, m] of [['https://mp.weixin.qq.com/s/a', 'auto'], [URL_PLAIN, 'curl'], [URL_PLAIN, 'playwright'], [URL_PLAIN, 'camofox']]) {
                let pair = []
                for (let allow of [false, true]) {
                    let fs = mkFs({ curl: ok(htmlArticle), playwrightHeadless: ok(htmlArticle) })
                    let t = await run(u, fs, { method: m, allowHeaded: allow })
                    pair.push([t.status, t.method, fs.counts(), sig(t)])
                }
                seen.push(JSON.stringify(pair[0]) === JSON.stringify(pair[1]))
            }
            let r = seen
            let rr = [true, true, true, true]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 有頭階被略過後, 其餘各階(含camofox)之紀錄逐列與true時相同(四階皆以failed耗盡, 非挑戰頁)', async function() {

            //true時有頭階亦失敗, 使兩種設定皆走滿四個位置; 比對時排除有頭階那一列(true時為真實嘗試, false時為略過列)
            let rows = []
            let totals = []
            for (let allow of [false, true]) {
                let fs = mkFs({
                    curl: fail('http-error', 'HTTP 403'),
                    playwrightHeadless: fail('playwright-error', 'nav failed'),
                    playwrightHead: fail('playwright-error', 'head failed'),
                    camofox: fail('camofox-error', 'cf failed'),
                })
                let t = await run(URL_PLAIN, fs, { allowHeaded: allow })
                rows.push(map(t.attempts.filter((a) => a.method !== 'playwright-headed'), (a) => [a.method, a.status, a.reason, a.message]))
                totals.push([t.attempts.length, t.attempts[2].status])
            }
            let r = [rows[0].length, map(rows[0], (v) => v[3]), rows[0], totals]
            let rr = [3, ['HTTP 403', 'nav failed', 'cf failed'], rows[1], [[4, 'skipped'], [4, 'failed']]]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 轉址參數提取後以複本重走流程時allowHeaded仍帶入', async function() {
            let fs = mkFs()
            let t = await run('https://www.linkedin.com/redir/redirect?url=https%3A%2F%2Fexample.com%2Farticle', fs, { allowHeaded: false })
            let r = [t.url, t.method, fs.counts()]
            let rr = ['https://example.com/article', 'camofox', [1, 1, 0, 1]]
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('fetchWeb: 明給method與allowHeaded矛盾(spec 3)', function() {

        let URL_PLAIN = 'https://example.com/article'
        let mk = (method, result) => {
            let calls = []
            let fun = async () => {
                calls.push(1)
                return { method, ...result }
            }
            fun.calls = calls
            return fun
        }
        let ok = (html) => ({ status: 'success', html })
        let mkFs = () => ({
            curl: mk('curl', ok(htmlArticle)),
            playwrightHeadless: mk('playwright-headless', ok(htmlArticle)),
            playwrightHead: mk('playwright-headed', ok(htmlArticle)),
            camofox: mk('camofox', ok(htmlArticle)),
        })
        let total = (fs) => fs.curl.calls.length + fs.playwrightHeadless.calls.length + fs.playwrightHead.calls.length + fs.camofox.calls.length

        it('method為playwright-headed且allowHeaded為false: 不啟動任何抓取器, 回error與可辨識之reason, 不reject', async function() {
            let fs = mkFs()
            let t = 'no-reject'
            try {
                t = await fetchWeb(URL_PLAIN, { method: 'playwright-headed', allowHeaded: false, useShowLog: false, _fetchers: fs })
            }
            catch (err) {
                t = 'rejected: ' + String(err?.message)
            }
            let r = [t.status, t.reason, t.message, t.attempts, total(fs)]
            let rr = ['error', 'headed-not-allowed', SKIP_MSG, [skipRec()], 0]
            assert.strict.deepEqual(r, rr)
        })

        it('method為playwright-headed且allowHeaded為true或未給: 照常呼叫有頭階(與修改前相同)', async function() {
            let seen = []
            for (let extra of [{ allowHeaded: true }, {}]) {
                let fs = mkFs()
                let t = await fetchWeb(URL_PLAIN, { method: 'playwright-headed', useShowLog: false, _fetchers: fs, ...extra })
                seen.push([t.status, t.method, fs.playwrightHead.calls.length, total(fs), t.attempts.length])
            }
            let r = seen
            let rr = [['success', 'playwright-headed', 1, 1, 1], ['success', 'playwright-headed', 1, 1, 1]]
            assert.strict.deepEqual(r, rr)
        })

        it('矛盾且useShowLog為true時亦不reject, 且有頭抓取器仍為0次', async function() {
            let fs = mkFs()
            let logs = []
            let oLog = console.log
            let oWarn = console.warn
            console.log = (...a) => logs.push(a.join(' '))
            console.warn = (...a) => logs.push(a.join(' '))
            let t
            try {
                t = await fetchWeb(URL_PLAIN, { method: 'playwright-headed', allowHeaded: false, useShowLog: true, _fetchers: fs })
            }
            finally {
                console.log = oLog
                console.warn = oWarn
            }
            let r = [t.status, t.reason, total(fs), logs.some((v) => v.includes('opt.allowHeaded'))]
            let rr = ['error', 'headed-not-allowed', 0, true]
            assert.strict.deepEqual(r, rr)
        })

        //以下adapter案: 命中adapter之fetch時, adapter階先於計畫其餘階(buildPlan之hasFetchAdapter, 既有行為, 與opt.method及allowHeaded皆無關)。
        //故「明給playwright-headed而allowHeaded為false」並非一律回error: adapter成功即回其成功結果(未啟動任何瀏覽器, 禁止未被違反),
        //adapter宣告fallback為false而收攤者回該adapter自報之reason。這三案描述adapter先行之既有契約與禁止之交會,
        //於未實作allowHeaded之舊版上亦為綠(adapter先行本來如此), 其鑑別對象是「剔除有頭階不改變adapter契約」, 非allowHeaded本身。
        //一律關閉內建adapter(useDefaultAdapters:false), 使結果不隨內建清單之增減而變
        let adapterOpt = (extra, adapters) => ({ useShowLog: false, useDefaultAdapters: false, adapters, ...extra })
        let apiOk = [{ id: 'api', match: /example\.com/, fetch: async () => ({ status: 'success', html: htmlArticle }) }]
        let apiFail = [{ id: 'api', match: /example\.com/, fetch: async () => ({ status: 'error', reason: 'http-error', message: 'HTTP 500' }) }]
        let apiFailStop = [{ id: 'api', match: /example\.com/, fallback: false, fetch: async () => ({ status: 'error', reason: 'http-error', message: 'HTTP 500' }) }]

        it('命中adapter之fetch且成功: adapter照常先行(opt.method本不影響adapter), 有頭階仍為0次', async function() {
            let fs = mkFs()
            let t = await fetchWeb(URL_PLAIN, { ...adapterOpt({ method: 'playwright-headed', allowHeaded: false }, apiOk), _fetchers: fs })
            let r = [t.status, t.method, t.attempts.map((a) => a.method + ':' + a.status), total(fs)]
            let rr = ['success', 'adapter', ['adapter:success'], 0]
            assert.strict.deepEqual(r, rr)
        })

        it('命中adapter之fetch但失敗而續走: 其後輪到有頭階之位置時留略過列, 頂層reason為headed-not-allowed', async function() {
            let fs = mkFs()
            let t = await fetchWeb(URL_PLAIN, { ...adapterOpt({ method: 'playwright-headed', allowHeaded: false }, apiFail), _fetchers: fs })
            let r = [t.status, t.reason, t.attempts.map((a) => a.method + ':' + a.status + ':' + (a.reason || '')), total(fs)]
            let rr = ['error', 'headed-not-allowed', ['adapter:failed:http-error', 'playwright-headed:skipped:headed-not-allowed'], 0]
            assert.strict.deepEqual(r, rr)
        })

        it('明給playwright-headed且allowHeaded為false, 命中之adapter宣告fallback為false而收攤: 回該adapter自報之reason, 無略過列, 有頭階0次', async function() {
            let fs = mkFs()
            let t = await fetchWeb(URL_PLAIN, { ...adapterOpt({ method: 'playwright-headed', allowHeaded: false }, apiFailStop), _fetchers: fs })
            let r = [t.status, t.reason, t.attempts.map((a) => a.method + ':' + a.status + ':' + (a.reason || '')), total(fs)]
            let rr = ['error', 'http-error', ['adapter:failed:http-error'], 0]
            assert.strict.deepEqual(r, rr)
        })

        it('allowHeaded為true或未給且命中adapter之fetch失敗而續走: 有頭階照常被呼叫, 無略過列(與修改前相同)', async function() {
            let seen = []
            for (let extra of [{ allowHeaded: true }, {}]) {
                let fs = mkFs()
                fs.curl = mk('curl', ok(htmlChallenge))
                fs.playwrightHeadless = mk('playwright-headless', ok(htmlChallenge))
                let t = await fetchWeb(URL_PLAIN, { ...adapterOpt(extra, apiFail), _fetchers: fs })
                seen.push([t.method, t.attempts.map((a) => a.method + ':' + a.status), fs.playwrightHead.calls.length])
            }
            let one = ['playwright-headed', ['adapter:failed', 'curl:blocked', 'playwright-headless:blocked', 'playwright-headed:success'], 1]
            let r = seen
            let rr = [one, one]
            assert.strict.deepEqual(r, rr)
        })

        it('auto且命中adapter之fetch失敗而續走: 略過列位置在adapter階之後', async function() {
            let fs = mkFs()
            fs.curl = mk('curl', ok(htmlChallenge))
            fs.playwrightHeadless = mk('playwright-headless', ok(htmlChallenge))
            let t = await fetchWeb(URL_PLAIN, { ...adapterOpt({ allowHeaded: false }, apiFail), _fetchers: fs })
            let r = [t.method, t.attempts.map((a) => a.method + ':' + a.status)]
            let rr = ['camofox', ['adapter:failed', 'curl:blocked', 'playwright-headless:blocked', 'playwright-headed:skipped', 'camofox:success']]
            assert.strict.deepEqual(r, rr)
        })

        it('adapter階宣告fallback為false而收攤時, 階梯未續走, 不產生略過列', async function() {
            let fs = mkFs()
            let t = await fetchWeb(URL_PLAIN, { ...adapterOpt({ allowHeaded: false }, apiFailStop), _fetchers: fs })
            let r = [t.status, t.attempts.map((a) => a.method + ':' + a.status), total(fs)]
            let rr = ['error', ['adapter:failed'], 0]
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('fetchWeb: allowHeaded之檢測(spec 4, 與既有布林選項一致)', function() {

        let URL_PLAIN = 'https://example.com/article'
        let mk = (method, result) => {
            let calls = []
            let fun = async () => {
                calls.push(1)
                return { method, ...result }
            }
            fun.calls = calls
            return fun
        }
        let mkFs = () => ({
            curl: mk('curl', { status: 'success', html: htmlChallenge }),
            playwrightHeadless: mk('playwright-headless', { status: 'success', html: htmlChallenge }),
            playwrightHead: mk('playwright-headed', { status: 'success', html: htmlArticle }),
            camofox: mk('camofox', { status: 'success', html: htmlArticle }),
        })

        it('非布林之值(字串、數字、null、物件、陣列、包裝物件、空字串)視為未給而採true: 有頭階被呼叫', async function() {

            //「視為未給」之結果與未給相同, 故此案於未實作allowHeaded之舊版亦綠; 鑑別力來自下一案(真布林false才剔除)
            //與debug案(確實讀取並以固定詞彙警告)

            //字串'false'為truthy之陷阱: 既有布林選項(parse、inspect、useShowLog)亦只收真布林,
            //本鍵與之一致; 呼叫端須傳真布林(README已載明)
            let vals = ['false', 'no', 'n', 0, 1, null, {}, [], Object(false), '', NaN]
            let seen = []
            for (let v of vals) {
                let fs = mkFs()
                let t = await fetchWeb(URL_PLAIN, { allowHeaded: v, useShowLog: false, _fetchers: fs })
                seen.push([t.method, fs.playwrightHead.calls.length])
            }
            let r = seen
            let rr = map(vals, () => ['playwright-headed', 1])
            assert.strict.deepEqual(r, rr)
        })

        it('值為真布林false時才剔除(對照上一條, 證明上一條非因測試夾具不鑑別)', async function() {
            let fs = mkFs()
            let t = await fetchWeb(URL_PLAIN, { allowHeaded: false, useShowLog: false, _fetchers: fs })
            let r = [t.method, fs.playwrightHead.calls.length]
            let rr = ['camofox', 0]
            assert.strict.deepEqual(r, rr)
        })

        it('讀取拋錯之opt鍵(存取器)視為未給, 不使fetchWeb reject; 且該存取器確實被讀取過(證明有讀、非未讀取)', async function() {

            //僅斷言結果為預設(有頭階被呼叫)分不出「讀了而吞錯」與「根本沒讀」, 故另計存取器被讀取之次數
            let reads = 0
            let opt = { useShowLog: false, _fetchers: mkFs() }
            Object.defineProperty(opt, 'allowHeaded', {
                enumerable: true,
                get() {
                    reads++
                    throw new Error('boom')
                },
            })
            let t = await fetchWeb(URL_PLAIN, opt)
            let r = [t.status, t.method, reads >= 1]
            let rr = ['success', 'playwright-headed', true]
            assert.strict.deepEqual(r, rr)
        })

        it('opt.debug為true且給了非布林: 以固定詞彙警告、不帶傳入之值', async function() {
            let msgs = []
            let secret = 'SECRET-VALUE-ALLOWHEADED'
            await fetchWeb(URL_PLAIN, { allowHeaded: secret, debug: true, funLog: (m) => msgs.push(m), useShowLog: false, _fetchers: mkFs() })
            let mine = msgs.filter((m) => m.includes('opt.allowHeaded'))
            let r = [mine.length >= 1, mine[0]?.startsWith('[w-fetch-web] invalid opt.allowHeaded:'), msgs.some((m) => m.includes(secret))]
            let rr = [true, true, false]
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('fetchWeb: 過程訊息(useShowLog)', function() {

        let URL_PLAIN = 'https://example.com/article'
        let URL_HEADED = 'https://www.wsj.com/articles/abc'
        let mk = (method, result) => async () => ({ method, ...result })
        let mkFs = () => ({
            curl: mk('curl', { status: 'success', html: htmlChallenge }),
            playwrightHeadless: mk('playwright-headless', { status: 'success', html: htmlChallenge }),
            playwrightHead: mk('playwright-headed', { status: 'success', html: htmlArticle }),
            camofox: mk('camofox', { status: 'success', html: htmlArticle }),
        })

        //擷取console.log與console.warn之輸出
        let capture = async (url, extra) => {
            let logs = []
            let oLog = console.log
            let oWarn = console.warn
            console.log = (...a) => logs.push(a.join(' '))
            console.warn = (...a) => logs.push(a.join(' '))
            try {
                await fetchWeb(url, { useShowLog: true, _fetchers: mkFs(), ...extra })
            }
            finally {
                console.log = oLog
                console.warn = oWarn
            }
            return logs
        }

        it('true與未給: 過程訊息逐字為修改前之內容(不出現allowHeaded或skipped字樣)', async function() {
            let a = await capture(URL_PLAIN, { allowHeaded: true })
            let b = await capture(URL_PLAIN, {})
            let r = [a, b]
            let want = [
                '[fetchWeb] trying curl ...',
                '[fetchWeb] curl blocked: Cloudflare/anti-bot challenge',
                '[fetchWeb] trying Playwright headless ...',
                '[fetchWeb] Playwright headless blocked: Cloudflare/anti-bot challenge',
                '[fetchWeb] trying Playwright headed ...',
            ]
            let rr = [want, want]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 於輪到有頭階之位置印一行略過訊息, 且不印trying Playwright headed', async function() {
            let a = await capture(URL_PLAIN, { allowHeaded: false })
            let r = a
            let rr = [
                '[fetchWeb] trying curl ...',
                '[fetchWeb] curl blocked: Cloudflare/anti-bot challenge',
                '[fetchWeb] trying Playwright headless ...',
                '[fetchWeb] Playwright headless blocked: Cloudflare/anti-bot challenge',
                '[fetchWeb] ' + SKIP_MSG,
                '[fetchWeb] trying Camofox ...',
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: JS轉址網域與SPA網域之分流說明維持原文(不因剔除有頭階而改寫), 其後接略過訊息', async function() {
            let a = await capture('https://news.google.com/read/CBMi', { allowHeaded: false })
            let b = await capture('https://www.msn.com/a', { allowHeaded: false })
            let r = [a[0], a.includes('[fetchWeb] ' + SKIP_MSG), b[0], b.includes('[fetchWeb] ' + SKIP_MSG)]
            let rr = [
                '[fetchWeb] JS redirect domain, skipping curl ...',
                true,
                '[fetchWeb] headless-required SPA domain, skipping curl ...',
                true,
            ]
            assert.strict.deepEqual(r, rr)
        })

        it('false: 略過訊息走console.log(不走console.warn), 其前之各階失敗訊息仍走console.warn(串流不混)', async function() {
            let rows = []
            let oLog = console.log
            let oWarn = console.warn
            console.log = (...a) => rows.push(['log', a.join(' ')])
            console.warn = (...a) => rows.push(['warn', a.join(' ')])
            try {
                await fetchWeb(URL_PLAIN, { useShowLog: true, allowHeaded: false, _fetchers: mkFs() })
            }
            finally {
                console.log = oLog
                console.warn = oWarn
            }
            let streamsOfSkip = rows.filter(([, v]) => v.includes('opt.allowHeaded')).map(([s]) => s)
            let nWarn = rows.filter(([s]) => s === 'warn').length
            let r = [streamsOfSkip, nWarn]
            let rr = [['log'], 2]
            assert.strict.deepEqual(r, rr)
        })

        it('false且命中adapter之fetch而失敗續走: 略過訊息恰出現1次, 位於headless階失敗訊息之後、trying Camofox之前', async function() {
            let adapters = [{ id: 'api', match: /example\.com/, fetch: async () => ({ status: 'error', reason: 'http-error', message: 'HTTP 500' }) }]
            let a = await capture(URL_PLAIN, { allowHeaded: false, useDefaultAdapters: false, adapters })
            let at = a.indexOf('[fetchWeb] ' + SKIP_MSG)
            let r = [a.filter((v) => v === '[fetchWeb] ' + SKIP_MSG).length, a[at - 1]?.startsWith('[fetchWeb] Playwright headless blocked'), a[at + 1]]
            let rr = [1, true, '[fetchWeb] trying Camofox ...']
            assert.strict.deepEqual(r, rr)
        })

        it('useShowLog為false時, 略過有頭階不輸出任何訊息', async function() {
            let a = await capture(URL_PLAIN, { allowHeaded: false, useShowLog: false })
            let b = await capture(URL_HEADED, { allowHeaded: false, useShowLog: false })
            let c = await capture(URL_PLAIN, { method: 'playwright-headed', allowHeaded: false, useShowLog: false })
            let r = [a, b, c]
            let rr = [[], [], []]
            assert.strict.deepEqual(r, rr)
        })

        it('true: headed網域之分流說明為修改前之原文', async function() {
            let a = await capture(URL_HEADED, { allowHeaded: true })
            let r = a.slice(0, 2)
            let rr = ['[fetchWeb] headed-required domain, jumping to playwright-headed ...', '[fetchWeb] trying Playwright headed ...']
            assert.strict.deepEqual(r, rr)
        })

        it('false: headed網域之分流說明不得宣稱跳到playwright-headed', async function() {
            let a = await capture(URL_HEADED, { allowHeaded: false })
            let r = [a.slice(0, 3), a.some((v) => v.includes('jumping to playwright-headed'))]
            let rr = [
                [
                    '[fetchWeb] headed-required domain, jumping to camofox ...',
                    '[fetchWeb] ' + SKIP_MSG,
                    '[fetchWeb] trying Camofox ...',
                ],
                false,
            ]
            assert.strict.deepEqual(r, rr)
        })

    })

})
