import fs from 'fs'
import http from 'http'
import net from 'net'
import path from 'path'
import { spawnSync } from 'child_process'


//位址檢查與逐跳抓取之測試共用: 代理環境變數、本機伺服器、可用之curl


let RE_PROXY_ENV = /^(https?|all|no)_proxy$/i


//於fn執行期間改寫process.env之指定鍵, 結束後還原; drop為須先移除之鍵之比對式
let withEnv = async (drop, vars, fn) => {
    let saved = Object.entries(process.env).filter(([k]) => drop.test(k))
    for (let [k] of saved) {
        delete process.env[k]
    }
    Object.assign(process.env, vars)
    try {
        return await fn()
    }
    finally {
        for (let k of Object.keys(vars)) {
            delete process.env[k]
        }
        Object.assign(process.env, Object.fromEntries(saved))
    }
}


/**
 * 以指定之代理環境變數執行fn，結束後還原；執行環境原有之代理設定於期間內一律移除
 *
 * @param {Object} vars 輸入環境變數物件，{}代表無代理
 * @param {Function} fn 輸入測試主體async函數
 * @returns {Promise} 回傳Promise，resolve回傳fn之回傳值
 */
let withProxyEnv = (vars, fn) => withEnv(RE_PROXY_ENV, vars, fn)


/**
 * 以指定資料夾為PATH之首執行fn，使產品起到該資料夾內之curl
 *
 * @param {String} fd 輸入資料夾路徑
 * @param {Function} fn 輸入測試主體async函數
 * @returns {Promise} 回傳Promise，resolve回傳fn之回傳值
 */
let withPathFirst = (fd, fn) => withEnv(/^path$/i, { PATH: fd + path.delimiter + process.env.PATH }, fn)


/**
 * 列出本機可用而版本相異之curl
 *
 * @returns {Array} 回傳[{fd,version}]，fd為所在資料夾
 */
let listCurls = () => {
    let name = process.platform === 'win32' ? 'curl.exe' : 'curl'
    let fds = String(process.env.PATH).split(path.delimiter)
    if (process.env.SystemRoot) {
        fds.push(path.join(process.env.SystemRoot, 'System32'))
    }
    let out = []
    for (let fd of fds) {
        let fp = path.join(fd, name)
        if (fd === '' || !fs.existsSync(fp)) {
            continue
        }
        let version = String(spawnSync(fp, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 10000 }).stdout).split(' ')[1]
        if (version && !out.some((v) => v.version === version)) {
            out.push({ fd, version })
        }
    }
    return out
}


/**
 * 起一個本機HTTP伺服器，執行fn後必定關閉
 *
 * @param {Function} handler 輸入請求處理函數，簽章為(req,res,svr)
 * @param {Function} fn 輸入測試主體async函數，簽章為(svr)；svr為{port,base,urls,headers}，urls與headers依序記錄收到之請求
 * @returns {Promise} 回傳Promise，resolve回傳fn之回傳值
 */
let withServer = async (handler, fn) => {
    let svr = { urls: [], headers: [] }
    let server = http.createServer((req, res) => {
        svr.urls.push(req.url)
        svr.headers.push(req.headers)
        handler(req, res, svr)
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    svr.port = server.address().port
    svr.base = 'http://127.0.0.1:' + svr.port
    try {
        return await fn(svr)
    }
    finally {
        server.closeAllConnections()
        await new Promise((resolve) => server.close(resolve))
    }
}


/**
 * 起一個本機TCP伺服器，由測試逐位元組回應，供重現http模組送不出之不合規格回應；執行fn後必定關閉
 *
 * @param {Function} respond 輸入回應函數，簽章為(path,sock)，每收到一個請求標頭呼叫一次
 * @param {Function} fn 輸入測試主體async函數，簽章為(svr)；svr為{port,base,urls}，urls依序記錄收到之請求
 * @returns {Promise} 回傳Promise，resolve回傳fn之回傳值
 */
let withRawServer = async (respond, fn) => {
    let svr = { urls: [] }
    let socks = new Set()
    let server = net.createServer((sock) => {
        socks.add(sock)
        sock.on('close', () => socks.delete(sock))

        //用戶端先行斷線時寫入會得錯誤, 為預期情形
        sock.on('error', () => {})
        let buf = ''
        sock.on('data', (d) => {
            buf += d.toString('latin1')
            for (let i = buf.indexOf('\r\n\r\n'); i >= 0; i = buf.indexOf('\r\n\r\n')) {
                let url = buf.split(' ')[1]
                buf = buf.slice(i + 4)
                svr.urls.push(url)
                respond(url, sock)
            }
        })
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    svr.port = server.address().port
    svr.base = 'http://127.0.0.1:' + svr.port
    try {
        return await fn(svr)
    }
    finally {
        for (let sock of socks) {
            sock.destroy()
        }
        await new Promise((resolve) => server.close(resolve))
    }
}


//足以通過長度檢核之內容頁
let pageOf = (mark) => '<!DOCTYPE html><html><head><title>t</title></head><body><p>' + (mark + ' ').repeat(40) + '</p></body></html>'


let sendPage = (res, mark = 'body', code = 200) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(pageOf(mark))
}


let sendRedirect = (res, location, code = 302) => {
    res.writeHead(code, { Location: location })
    res.end()
}


export {
    withProxyEnv,
    withPathFirst,
    listCurls,
    withServer,
    withRawServer,
    pageOf,
    sendPage,
    sendRedirect
}
