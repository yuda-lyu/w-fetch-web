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
//  logFile     逐列寫入收到之請求{method,url,body}
//  hang        GET /tabs收到後不回應(模擬server已監聽但卡住)
//  createError POST /tabs回{error:<此字串>}
//  snapshot    GET snapshot之回應物件
//  snapshots   依序回傳之GET snapshot回應陣列(用盡沿用最後一個), 優先於snapshot
//  host        指定監聽位址(未給則不指定, 涵蓋127.0.0.1與::1)
//  hostFile    逐列寫入收到之請求所帶之Host標頭(即受測物連線所用之主機與埠), 供驗證連線位址
//  envFile    啟動時把本行程所收到之環境變數寫入該檔{crash,port,bind}(未設者為null):
//              crash=CAMOFOX_CRASH_REPORT_ENABLED, port=CAMOFOX_PORT, bind=CAMOFOX_BIND_HOST,
//              供驗證受測物交給camofox server之環境(當機回報開關、綁定位址)。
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
    }))
}


let send = (res, obj) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(obj))
}


let nSnapshot = 0


let server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => {
        body += d
    })
    req.on('end', () => {
        let pathname = (req.url || '').split('?')[0]
        if (mode.logFile) {
            fs.appendFileSync(mode.logFile, JSON.stringify({ method: req.method, url: pathname, body }) + '\n')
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
            send(res, mode.createError ? { error: mode.createError } : { tabId: 'tab-s' })
            return
        }
        if (req.method === 'GET' && pathname.endsWith('/snapshot')) {
            let list = mode.snapshots || []
            let one = list[Math.min(nSnapshot, list.length - 1)]
            nSnapshot += 1
            send(res, one || mode.snapshot || { totalChars: 300, snapshot: '- paragraph: ' + 'x'.repeat(300) })
            return
        }
        send(res, { ok: true })
    })
})


//預設不指定host, 同時涵蓋localhost解析為127.0.0.1與::1; mode.host指定時只綁該位址
//(供驗證受測物連線所用之主機: 同埠另有他人綁在::1之server時, 連到localhost者會連到他人之server)
server.listen(Number(process.env.CAMOFOX_PORT), mode.host || undefined)
