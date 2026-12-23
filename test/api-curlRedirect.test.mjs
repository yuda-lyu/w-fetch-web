import './tools/noBrowser.mjs'
import assert from 'assert'
import childProcess from 'child_process'
import fs from 'fs'
import net from 'net'
import path from 'path'
import util from 'util'
import { syncBuiltinESMExports } from 'module'
import fetchWeb from '../src/fetchWeb.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'
import { withProxyEnv, withPathFirst, listCurls, withServer, withRawServer, pageOf, sendPage, sendRedirect } from './tools/netEnv.mjs'


//curl階以真curl對本機伺服器之行為: 一個網址恰一個請求、逐跳轉址、帳密與自訂標頭之送出範圍、總時限、代理
//
//被fake掉者只有DNS(opt._lookup); 規則表之各格見unit-addressGuard


let SECRET = 'INTERNAL-SECRET-TOKEN'
let PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }]
let LOCAL = async () => [{ address: '127.0.0.1', family: 4 }]
let FAIL = async () => {
    throw new Error('ENOTFOUND')
}
let get = (url, opt = {}) => withProxyEnv(opt.vars || {}, () => fetchWebByCurl(url, { maxRetries: 0, useShowLog: false, timeoutMs: 10000, ...opt }))
let sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let FD_TMP = path.resolve('./test/_tmp/curlRedirect')


describe('curl階: 網址與請求一一對應', function() {

    this.timeout(60000)

    it('含方括號、大括號、中文、空白之網址各恰一個請求, 路徑為正規化後者', async function() {
        await withServer((q, s) => sendPage(s), async (svr) => {
            let r = []
            for (let p of ['/x?a[0]=1', '/g/[1-3]?a={x,y}', '/中文?q=測 試']) {
                let t = await get(svr.base + p)
                r.push([t.status, t.url === svr.base + p, t.finalUrl === svr.base + p, svr.urls.splice(0)])
            }
            let rr = [
                ['success', true, true, ['/x?a[0]=1']],
                ['success', true, true, ['/g/[1-3]?a={x,y}']],
                ['success', true, true, ['/%E4%B8%AD%E6%96%87?q=%E6%B8%AC%20%E8%A9%A6']],
            ]
            assert.strict.deepEqual(r, rr)
        })
    })

    it('連線對象為new URL()所解出之主機: 其餘寫法不使curl連往別處', async function() {
        await withServer((q, s) => sendPage(s, SECRET), async (svr) => {
            let t = await get(`http://a.invalid\\@127.0.0.1:${svr.port}/leak`, { _lookup: FAIL })
            let r = [t.status, t.message, svr.urls]
            let rr = ['error', 'could not resolve host', []]
            assert.strict.deepEqual(r, rr)
        })
    })

    it('轉址服務之參數目標同理: 本機伺服器收到0個請求, 結果不含其內容', async function() {
        await withServer((q, s) => sendPage(s, SECRET), async (svr) => {
            let target = `http://a.invalid\\@127.0.0.1:${svr.port}/leak`
            let fail = (method) => async () => ({ method, status: 'error', reason: 'playwright-error', message: 'x' })
            let _fetchers = { playwrightHeadless: fail('playwright-headless'), playwrightHead: fail('playwright-headed'), camofox: fail('camofox') }
            let t = await withProxyEnv({}, () => fetchWeb('https://www.linkedin.com/redir/redirect?url=' + encodeURIComponent(target), { useShowLog: false, maxRetries: 0, _lookup: FAIL, _fetchers }))
            let r = [t.status, JSON.stringify(t).includes(SECRET), svr.urls]
            let rr = ['error', false, []]
            assert.strict.deepEqual(r, rr)
        })
    })

})


describe('curl階: 子行程', function() {

    this.timeout(60000)

    after(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true })
        try {
            fs.rmdirSync(path.dirname(FD_TMP))
        }
        catch (e) {}
    })

    it('超過1MB之內容完整取得', async function() {
        let html = '<!DOCTYPE html><title>t</title><p>' + '內文'.repeat(600000) + '</p>'
        await withServer((q, s) => s.end(html), async (svr) => {
            let t = await get(svr.base + '/big')
            assert.strict.deepEqual([t.status, t.html === html], ['success', true])
        })
    })

    it('curl不讀標準輸入即結束時, 以curl-error失敗而不成為未捕捉例外', async function() {

        //以一執行即結束之程式充當curl; 標頭值大於管線緩衝, 使寫入必然遇到已關閉之管線
        fs.mkdirSync(FD_TMP, { recursive: true })
        if (process.platform === 'win32') {
            fs.copyFileSync(path.join(process.env.SystemRoot, 'System32/whoami.exe'), path.join(FD_TMP, 'curl.exe'))
        }
        else {
            fs.copyFileSync('/bin/false', path.join(FD_TMP, 'curl'))
        }
        let t = await withPathFirst(FD_TMP, () => get('http://127.0.0.1:1/a', { headers: { 'X-Big': 'k'.repeat(1024 * 1024) } }))
        await sleep(200)
        assert.strict.deepEqual([t.status, t.reason, t.message.includes('kkkk')], ['error', 'curl-error', false])
    })

    it('行程起不來而沒有stdin時, 以原錯誤失敗而不成為未處理之拒絕', async function() {

        //部分平台於行程起不來時child.stdin為undefined; 替換execFile後重新載入產品以重現
        let orig = childProcess.execFile
        let n = 0
        let fake = () => {}
        fake[util.promisify.custom] = () => {
            n += 1
            let pm = Promise.reject(Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' }))
            return Object.assign(pm, { child: { stdin: undefined } })
        }
        let t
        childProcess.execFile = fake
        syncBuiltinESMExports()
        try {
            let mod = await import('../src/fetchWebByCurl.mjs?noStdin')
            t = await withProxyEnv({}, () => mod.default('http://127.0.0.1:1/a', { headers: { 'X-A': 'b' }, maxRetries: 0, useShowLog: false }))
        }
        finally {
            childProcess.execFile = orig
            syncBuiltinESMExports()
        }
        await sleep(20)
        assert.strict.deepEqual([t.status, t.reason, t.message, n], ['error', 'curl-error', 'spawn UNKNOWN', 1])
    })

})


//轉址回應之內容對抓取沒有用處, 其內容寫壞者不得使整次抓取失敗。本機各版curl各跑一次
describe('curl階: 轉址回應之內容不合規格', function() {

    this.timeout(120000)

    let HEAD = 'HTTP/1.1 302 Found\r\nLocation: /end\r\nContent-Type: text/html\r\n'
    let BIG = Buffer.alloc(11 * 1024 * 1024, 'x') //超過單次抓取之輸出上限10MB
    let cases = {
        '內容比宣告之長度短': (s) => s.end(HEAD + 'Content-Length: 500\r\nConnection: close\r\n\r\n<html>moved</html>'),
        '宣告長度而無內容': (s) => s.end(HEAD + 'Content-Length: 154\r\nConnection: close\r\n\r\n'),
        '未宣告長度且不關連線': (s) => s.write(HEAD + '\r\n'),
        '宣告關閉而遲不關閉': (s) => s.write(HEAD + 'Connection: close\r\n\r\n<html>'),
        '宣告gzip而內容不是': (s) => s.write(HEAD + 'Content-Encoding: gzip\r\nContent-Length: 18\r\n\r\n<html>moved</html>'),
        '不認得之Content-Encoding': (s) => s.write(HEAD + 'Content-Encoding: utf-8\r\nContent-Length: 18\r\n\r\n<html>moved</html>'),
        'chunked之格式不符': (s) => s.end(HEAD + 'Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n<html>moved</html>'),
        'chunked未結束': (s) => s.end(HEAD + 'Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n5\r\nhello\r\n'),
        '內容過大, 宣告長度': (s) => {
            s.write(HEAD + 'Content-Length: ' + BIG.length + '\r\n\r\n')
            s.write(BIG)
        },
        '內容過大, 以關閉連線為界': (s) => {
            s.write(HEAD + 'Connection: close\r\n\r\n')
            s.end(BIG)
        },
        '內容中途連線重置': (s) => {
            s.write(HEAD + 'Connection: close\r\n\r\n<html>')
            setTimeout(() => s.resetAndDestroy(), 50)
        },
    }
    let sendEnd = (s) => {
        let body = pageOf('END')
        s.end('HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nConnection: close\r\nContent-Length: ' + body.length + '\r\n\r\n' + body)
    }

    for (let { fd, version } of listCurls()) {
        it(`curl ${version}: ${Object.keys(cases).length}種皆跟隨成功, 恰兩個請求`, async function() {
            let r = {}
            for (let [k, respond] of Object.entries(cases)) {
                r[k] = await withPathFirst(fd, () => withRawServer((url, s) => (url === '/end' ? sendEnd(s) : respond(s)), async (svr) => {
                    let t = await get(svr.base + '/a', { timeoutMs: 3000 })
                    return [t.status, t.message, t.html?.includes('END'), svr.urls]
                }))
            }
            let rr = Object.fromEntries(Object.keys(cases).map((k) => [k, ['success', undefined, true, ['/a', '/end']]]))
            assert.strict.deepEqual(r, rr)
        })
    }

})


describe('curl階: 逐跳轉址', function() {

    this.timeout(120000)

    it('301、302、307各一跳(含相對路徑)取得內容, finalUrl為最後一跳', async function() {
        let hops = { '/a': [301, '/b/c?x=1'], '/b/c?x=1': [302, 'd'], '/b/d': [307, null] }
        await withServer((q, s, svr) => {
            let h = hops[q.url]
            return h ? sendRedirect(s, h[1] || svr.base + '/end', h[0]) : sendPage(s, 'END')
        }, async (svr) => {
            let t = await get(svr.base + '/a')
            let r = [t.status, t.httpCode, t.html.includes('END'), t.url, t.finalUrl, svr.urls]
            let rr = ['success', 200, true, svr.base + '/a', svr.base + '/end', ['/a', '/b/c?x=1', '/b/d', '/end']]
            assert.strict.deepEqual(r, rr)
        })
    })

    it('20次轉址成功; 21次回too many redirects且只嘗試1次', async function() {
        await withServer((q, s) => {
            let [, n, i] = q.url.split('/').map(Number)
            return i < n ? sendRedirect(s, `/${n}/${i + 1}`) : sendPage(s)
        }, async (svr) => {
            let a = await get(svr.base + '/20/0', { timeoutMs: 40000 })
            let na = svr.urls.splice(0).length
            let b = await get(svr.base + '/21/0', { timeoutMs: 40000, maxRetries: 2 })
            let nb = svr.urls.splice(0).length
            let r = [[a.status, a.finalUrl, na], [b.reason, b.message, b.attempts, nb]]
            let rr = [['success', svr.base + '/20/20', 21], ['curl-error', 'too many redirects (max 20)', 1, 21]]
            assert.strict.deepEqual(r, rr)
        })
    })

    it('轉址至http、https以外者不連線、不重試, 協定大小寫不拘', async function() {
        let nConn = 0
        let ftp = net.createServer((sock) => {
            nConn += 1
            sock.destroy()
        })
        await new Promise((resolve) => ftp.listen(0, '127.0.0.1', resolve))
        try {
            await withServer((q, s) => sendRedirect(s, `${q.url.slice(1)}://127.0.0.1:${ftp.address().port}/x`), async (svr) => {
                let r = []
                for (let protocol of ['ftp', 'FTP', 'gopher']) {
                    let t = await get(svr.base + '/' + protocol, { maxRetries: 2 })
                    r.push([t.reason, t.message, t.attempts])
                }
                let rr = r.map(() => ['curl-error', 'unsupported redirect protocol', 1])
                assert.strict.deepEqual([r, nConn], [rr, 0])
            })
        }
        finally {
            await new Promise((resolve) => ftp.close(resolve))
        }
    })

    it('timeoutMs為整段轉址之總時限: 各跳延遲相加超過者失敗, 未超過者成功', async function() {
        await withServer(async (q, s) => {
            let u = new URL(q.url, 'http://x')
            await sleep(Number(u.searchParams.get('ms')))
            return u.pathname === '/end' ? sendPage(s) : sendRedirect(s, '/end?ms=' + u.searchParams.get('next'))
        }, async (svr) => {
            let cell = async (ms, next) => {
                let t0 = performance.now()
                let t = await get(`${svr.base}/a?ms=${ms}&next=${next}`, { timeoutMs: 2000 })
                return [t.status, t.reason, performance.now() - t0 < 2900]
            }

            //剩餘不足1秒之界線不以真實計時驗(受本機負載左右), 見unit-addressGuard以替身時鐘核對第二跳之--max-time
            let r = [await cell(1300, 1300), await cell(300, 300)]
            let rr = [['error', 'curl-error', true], ['success', undefined, true]]
            assert.strict.deepEqual(r, rr)
        })
    })

    it('起點為字面內網或DNS全為內網者, 轉到另一內網位址照常成功', async function() {
        await withServer((q, s) => sendPage(s, 'OTHER'), async (other) => {
            await withServer((q, s) => sendRedirect(s, other.base + '/y'), async (svr) => {
                let px = { http_proxy: 'http://127.0.0.1:1/', no_proxy: 'in.invalid,127.0.0.1' }
                let a = await get(svr.base + '/x')
                let b = await get(`http://in.invalid:${svr.port}/x`, { _lookup: LOCAL })
                let c = await get(`http://in.invalid:${svr.port}/x`, { _lookup: LOCAL, vars: px })
                let r = [a, b, c].map((t) => [t.status, t.finalUrl])
                let rr = r.map(() => ['success', other.base + '/y'])
                assert.strict.deepEqual(r, rr)
            })
        })
    })

    it('推導之抓取轉到內網者擋下, 不連線、不重試, 帶finalUrl', async function() {
        await withServer((q, s) => sendPage(s, SECRET), async (other) => {
            await withServer((q, s) => sendRedirect(s, `http://127.0.0.1:${other.port}/y`), async (svr) => {

                //起點經本機代理抓取, 使公開之起點由本機應答
                let t = await get('http://pub.invalid/x', { _lookup: PUBLIC, _depth: 1, maxRetries: 2, vars: { http_proxy: svr.base } })
                let r = [t.reason, t.message, t.finalUrl, t.attempts, svr.urls, other.urls]
                let rr = ['internal-address', 'derived fetch resolved to an internal address: ' + other.base + '/y', other.base + '/y', 1, ['http://pub.invalid/x'], []]
                assert.strict.deepEqual(r, rr)
            })
        })
    })

    it('呼叫端給定之公開網址轉到內網者, 經fetchWeb回internal-address, 頂層帶finalUrl而內容不外露', async function() {
        await withServer((q, s) => sendPage(s, SECRET), async (other) => {
            await withServer((q, s) => sendRedirect(s, other.base + '/y'), async (svr) => {
                let opt = { _lookup: PUBLIC, useShowLog: false, maxRetries: 0 }
                let t = await withProxyEnv({ http_proxy: svr.base }, () => fetchWeb('http://pub.invalid/x', opt))
                let n = other.urls.length

                //呼叫端認可該位址者, 以finalUrl再呼叫一次即可取得
                let t2 = await withProxyEnv({}, () => fetchWeb(t.finalUrl, { ...opt, parse: false }))
                let r = [
                    t.status, t.reason, t.message, t.url, t.finalUrl,
                    JSON.stringify(t).includes(SECRET), n,
                    t.attempts.map((v) => [v.method, v.status, v.type, v.reason, 'finalUrl' in v]),
                    t2.status, t2.html?.includes(SECRET),
                ]
                let rr = [
                    'error', 'internal-address', 'redirected to an internal address: ' + other.base + '/y', 'http://pub.invalid/x', other.base + '/y',
                    false, 0,
                    [['curl', 'blocked', 'empty', 'internal-address', false]],
                    'success', true,
                ]
                assert.strict.deepEqual(r, rr)
            })
        })
    })

    it('查不到名稱而有適用代理者, 主機列於no_proxy時請求仍到達代理', async function() {
        await withServer((q, s) => sendPage(s, 'VIA-PROXY'), async (svr) => {
            let r = []
            for (let no_proxy of ['*', 'a.invalid']) {
                let t = await get('http://a.invalid/x', { _lookup: FAIL, vars: { http_proxy: svr.base, no_proxy } })
                r.push([t.status, t.html?.includes('VIA-PROXY'), svr.urls.splice(0)])
            }
            let rr = r.map(() => ['success', true, ['http://a.invalid/x']])
            assert.strict.deepEqual(r, rr)
        })
    })

})


//帳密與自訂標頭之送出範圍; 本機各版curl之redirect_url是否含帳密不一, 故各跑一次
describe('curl階: 帳密與自訂標頭', function() {

    this.timeout(120000)

    let curls = listCurls()

    it('本機至少有一個可用之curl', function() {
        assert.strict.equal(curls.length >= 1, true)
    })

    for (let { fd, version } of curls) {

        it(`curl ${version}: 帳密於同來源之轉址續送, 跨來源不送`, async function() {
            await withPathFirst(fd, () => withServer((q, s) => sendPage(s), async (other) => {
                await withServer((q, s) => q.url === '/a' ? sendRedirect(s, '/b') : sendRedirect(s, other.base + '/c'), async (svr) => {
                    let t = await get(`http://u:p@127.0.0.1:${svr.port}/a`)
                    let r = [t.status, svr.headers.map((h) => h.authorization), other.headers.map((h) => h.authorization), other.urls, t.finalUrl]
                    let auth = 'Basic ' + Buffer.from('u:p').toString('base64')
                    let rr = ['success', [auth, auth], [undefined], ['/c'], other.base + '/c']
                    assert.strict.deepEqual(r, rr)
                })
            }))
        })

        it(`curl ${version}: 帳密於同來源之轉址續送, 而finalUrl不含帳密`, async function() {
            await withPathFirst(fd, () => withServer((q, s) => q.url === '/a' ? sendRedirect(s, '/b') : sendPage(s), async (svr) => {
                let auth = 'Basic ' + Buffer.from('u:p').toString('base64')
                let r = []
                for (let p of ['/a', '/b']) {
                    let t = await get(`http://u:p@127.0.0.1:${svr.port}${p}`)
                    r.push([t.status, t.finalUrl, svr.headers.splice(0).map((h) => h.authorization)])
                }
                let rr = [['success', svr.base + '/b', [auth, auth]], ['success', svr.base + '/b', [auth]]]
                assert.strict.deepEqual(r, rr)
            }))
        })

        it(`curl ${version}: 自訂標頭送達, 與預設同名者只送一個且以自訂者為準, 預設之其餘照送`, async function() {
            await withPathFirst(fd, () => withServer((q, s) => sendPage(s), async (svr) => {
                let headers = { 'X-Api-Key': ' k-secret1 ', 'referer': 'https://r.example/', 'USER-AGENT': 'my-ua' }
                await get(svr.base + '/a', { headers })
                await get(svr.base + '/a')
                let r = svr.headers.map((h) => [h['x-api-key'], h.referer, h['user-agent'], h.accept])
                let rr = [
                    ['k-secret1', 'https://r.example/', 'my-ua', 'text/html,application/xhtml+xml'],
                    [undefined, svr.headers[1].referer, svr.headers[1]['user-agent'], 'text/html,application/xhtml+xml'],
                ]
                assert.strict.deepEqual(r, rr)
                assert.strict.deepEqual([svr.headers[1].referer !== 'https://r.example/', svr.headers[1]['user-agent'].includes('Chrome')], [true, true])
            }))
        })

    }

    it('自訂標頭只送往與起點同來源之各跳; 離開後再轉回亦不送', async function() {
        await withServer((q, s) => sendRedirect(s, q.url.slice(2)), async (other) => {
            await withServer((q, s, svr) => {
                if (q.url === '/a') {
                    return sendRedirect(s, '/b')
                }
                return q.url === '/b' ? sendRedirect(s, other.base + '/?' + svr.base + '/end') : sendPage(s)
            }, async (svr) => {
                let t = await get(svr.base + '/a', { headers: { 'X-Api-Key': 'k' } })
                let r = [t.status, svr.urls, svr.headers.map((h) => h['x-api-key']), other.headers.map((h) => h['x-api-key'])]
                let rr = ['success', ['/a', '/b', '/end'], ['k', 'k', undefined], [undefined]]
                assert.strict.deepEqual(r, rr)
            })
        })
    })

    it('推導之抓取不送自訂標頭; 經fetchWeb之curl階轉傳', async function() {
        await withServer((q, s) => sendPage(s), async (svr) => {
            let headers = { 'X-Api-Key': 'k' }
            await get('http://pub.invalid/a', { headers, _depth: 1, _lookup: PUBLIC, vars: { http_proxy: svr.base } })
            await withProxyEnv({}, () => fetchWeb(svr.base + '/b', { headers, method: 'curl', parse: false, useShowLog: false, maxRetries: 0 }))
            let r = [svr.urls, svr.headers.map((h) => h['x-api-key'])]
            let rr = [['http://pub.invalid/a', '/b'], [undefined, 'k']]
            assert.strict.deepEqual(r, rr)
        })
    })

    it('curl失敗時message與過程訊息不含自訂標頭之值, curl先行結束亦不成為未捕捉例外', async function() {
        let out = []
        let origWrite = process.stderr.write
        let origWarn = console.warn
        process.stderr.write = (s) => {
            out.push(String(s))
            return true
        }
        console.warn = (...a) => out.push(a.join(' '))
        let t
        try {

            //埠0: curl立即失敗而不讀標準輸入
            t = await withProxyEnv({}, () => fetchWebByCurl('http://127.0.0.1:0/a', { headers: { 'X-Api-Key': 'k-secret1' }, maxRetries: 1, timeoutMs: 1000 }))
        }
        finally {
            process.stderr.write = origWrite
            console.warn = origWarn
        }
        let r = [t.reason, t.message.includes('k-secret1'), out.length > 0, out.join('\n').includes('k-secret1'), out.join('\n').includes('X-Api-Key')]
        let rr = ['curl-error', false, true, false, false]
        assert.strict.deepEqual(r, rr, t.message)
    })

})
