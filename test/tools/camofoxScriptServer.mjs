import fs from 'fs'
import http from 'http'
import { spawn } from 'child_process'


//假的camofox server腳本: 供runCamofoxAttempt之測試當作cfg.camofoxServer, 由受測物以`node <本檔>`起子行程
//
//與camofoxServerFake(測試行程內之HTTP server)之差別: 本檔就是被起、被終止的那個行程,
//可驗清理(整棵行程樹)與就緒探測之行為; 監聽埠取自受測物帶入之CAMOFOX_PORT
//
//行為由環境變數WFW_FAKE_CAMOFOX(JSON)指定(受測物把process.env原樣帶給子行程):
//  pidFile     另起一個孫行程(模擬server起的瀏覽器)並把{server,child}之pid寫入該檔
//  logFile     逐列寫入收到之請求{method,url,body,query}
//  hang        GET /tabs收到後不回應(模擬server已監聽但卡住)
//  createError POST /tabs回{error:<此字串>}
//  createDelayMs 收到POST /tabs後延遲此毫秒才回應
//  snapshot    GET snapshot之回應物件
//  snapshots   依序回傳之GET snapshot回應陣列(用盡沿用最後一個), 優先於snapshot
//  pages       [{file,url}]: 依真server之作法分段回應GET snapshot, 優先於snapshots。offset為0者重新擷取
//              (第n次擷取之內容取自第n項之檔案, 用盡沿用最後一項), 大於0者自最近一次擷取之內容切出;
//              切法直接用已安裝之camofox套件之windowSnapshot
//  faults      {<第幾個offset大於0之請求, 自1起>:<狀況>}, 與pages併用: 'drop'毀斷連線; 'error'同真server之分頁不存在(404與JSON);
//              'text'回非JSON之內容; 'status'回應如常而狀態碼為500; 物件則併入該段之回應;
//              'renew'同真server之快照失效(不理會offset而重新擷取, 回第一段);
//              'overwrite'同真server之較早而逾時之擷取此時才完成(快照換成下一次擷取之內容, 仍依offset切出)
//  firstFaults {<第幾個offset為0之請求, 自1起>:<狀況>}, 同faults之'drop'、'error'、'text'、'status'與物件
//  closeFault  關閉分頁(DELETE)之狀況: 'drop'毀斷連線; 數字則延遲此毫秒才回應
//  host        指定監聽位址(未給則不指定, 涵蓋127.0.0.1與::1)
//  hostFile    逐列寫入收到之請求所帶之Host標頭(即受測物連線所用之主機與埠), 供驗證連線位址
//  exitCode    啟動後隨即結束(不監聽), 數字為離開碼, 字串為訊號名稱
//  envFile    啟動時把本行程之執行檔execPath與所收到之環境變數寫入該檔{crash,port,bind,handler}(未設者為null):
//              crash=CAMOFOX_CRASH_REPORT_ENABLED, port=CAMOFOX_PORT, bind=CAMOFOX_BIND_HOST, handler=HANDLER_TIMEOUT_MS,
//              供驗證受測物交給camofox server之環境(當機回報開關、綁定位址、單次請求之上限)。
//              被fake掉者: camofox server對這些環境變數之實際處置(本檔只記錄收到之值, 不實作其行為)
//
//安全網: 本行程與孫行程皆於90秒後自行結束, 受測物未清理時(變異、缺陷)不留孤兒
let mode = JSON.parse(process.env.WFW_FAKE_CAMOFOX || '{}')
let LIFE_MS = 90000
setTimeout(() => process.exit(0), LIFE_MS)


if (mode.pidFile) {
    //須detached: Windows上libuv把非detached之子行程放進隨父行程結束之job, 只終止本行程也會帶走它,
    //如此則驗不出「是否終止整棵樹」。detached者仍以本行程為父, 行程樹終止(taskkill /T、ps之ppid)找得到
    let child = spawn(process.execPath, ['-e', `setTimeout(() => {}, ${LIFE_MS})`], { stdio: 'ignore', windowsHide: true, detached: true })
    child.unref()
    fs.writeFileSync(mode.pidFile, JSON.stringify({ server: process.pid, child: child.pid }))
}


if (mode.envFile) {
    fs.writeFileSync(mode.envFile, JSON.stringify({
        crash: process.env.CAMOFOX_CRASH_REPORT_ENABLED ?? null,
        port: process.env.CAMOFOX_PORT ?? null,
        bind: process.env.CAMOFOX_BIND_HOST ?? null,
        handler: process.env.HANDLER_TIMEOUT_MS ?? null,
        execPath: process.execPath,
    }))
}


if (mode.exitCode !== undefined) {
    if (typeof mode.exitCode === 'string') {
        process.kill(process.pid, mode.exitCode)
    }
    process.exit(mode.exitCode)
}


let send = (res, obj, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(obj))
}


let nSnapshot = 0


//分段回應(mode.pages), 對應真server之GET /tabs/:tabId/snapshot
let windowSnapshot = mode.pages ? (await import('@askjo/camofox-browser/lib/snapshot.js')).windowSnapshot : null
let nCapture = 0
let nFirst = 0
let nRest = 0
let last = null
let sendPage = (req, res) => {
    let offset = parseInt(new URL(req.url, 'http://127.0.0.1').searchParams.get('offset')) || 0
    let fault = null
    if (offset > 0) {
        nRest += 1
        fault = mode.faults?.[nRest]
    }
    else {
        nFirst += 1
        fault = mode.firstFaults?.[nFirst]
    }
    if (fault === 'drop') {
        req.socket.destroy()
        return
    }
    if (fault === 'error') {
        send(res, { error: 'Tab not found' }, 404)
        return
    }
    if (fault === 'text') {
        res.end('Bad Gateway')
        return
    }
    if (offset === 0 || fault === 'renew' || fault === 'overwrite') {
        let page = mode.pages[Math.min(nCapture, mode.pages.length - 1)]
        nCapture += 1
        last = { url: page.url, text: fs.readFileSync(page.file, 'utf8') }
    }
    if (fault === 'renew') {
        offset = 0
    }
    let win = windowSnapshot(last.text, offset)
    send(res, { url: last.url, snapshot: win.text, truncated: win.truncated, totalChars: win.totalChars, hasMore: win.hasMore, nextOffset: win.nextOffset, ...(typeof fault === 'object' ? fault : {}) }, fault === 'status' ? 500 : 200)
}


let server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => {
        body += d
    })
    req.on('end', () => {
        let pathname = (req.url || '').split('?')[0]
        if (mode.logFile) {
            fs.appendFileSync(mode.logFile, JSON.stringify({ method: req.method, url: pathname, body, query: (req.url || '').split('?')[1] || '' }) + '\n')
        }
        if (mode.hostFile) {
            fs.appendFileSync(mode.hostFile, String(req.headers.host) + '\n')
        }
        if (req.method === 'GET' && pathname === '/tabs') {
            if (mode.hang) {
                return
            }
            send(res, [])
            return
        }
        if (req.method === 'POST' && pathname === '/tabs') {
            setTimeout(() => {
                send(res, mode.createError ? { error: mode.createError } : { tabId: 'tab-s' })
            }, mode.createDelayMs || 0)
            return
        }
        if (req.method === 'DELETE' && mode.closeFault) {
            if (mode.closeFault === 'drop') {
                req.socket.destroy()
                return
            }
            setTimeout(() => send(res, { ok: true }), mode.closeFault)
            return
        }
        if (req.method === 'GET' && pathname.endsWith('/snapshot')) {
            if (mode.pages) {
                sendPage(req, res)
                return
            }
            let list = mode.snapshots || []
            let one = list[Math.min(nSnapshot, list.length - 1)]
            nSnapshot += 1
            send(res, one || mode.snapshot || { totalChars: 313, snapshot: '- paragraph: ' + 'x'.repeat(300) })
            return
        }
        send(res, { ok: true })
    })
})


//預設不指定host, 同時涵蓋localhost解析為127.0.0.1與::1; mode.host指定時只綁該位址
//(供驗證受測物連線所用之主機: 同埠另有他人綁在::1之server時, 連到localhost者會連到他人之server)
server.listen(Number(process.env.CAMOFOX_PORT), mode.host || undefined)
