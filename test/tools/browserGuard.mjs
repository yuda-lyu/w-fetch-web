import childProcess from 'child_process'
import { syncBuiltinESMExports } from 'module'
import path from 'path'
import util from 'util'
import wpw from 'w-playwright'
import { realChrome, realChromeHeaded } from './env.mjs'


//守門: 測試行程不得啟動安裝版或完整版之Chrome／Edge／Chromium(預設), 試圖啟動即使目前之案例失敗
/*
 * 緣由: Windows上Chromium 153起每啟動一個瀏覽器根行程即以無效密碼替目前使用者呼叫一次LogonUser,
 * 10分鐘內10次即鎖住帳號。放行者只有Playwright受管之headless shell(另一個執行檔名, 不觸發)。
 *
 * 攔截點在行程層(child_process之spawn、spawnSync、execFile、execFileSync、exec、execSync), 故不論經w-playwright、
 * Playwright或測試自行起行程皆擋得到; 由test/tools/noBrowser.mjs匯入而生效(每行程一次), 故凡匯入noBrowser
 * 或sharedChrome之測試檔皆受守(接線由test/unit-browserGuard.test.mjs盤點)。
 *
 * 違規時除同步拋錯拒絕該次啟動外, 另以setImmediate拋出未捕捉例外: 產品之抓取函數會把啟動錯誤吞成playwright-error,
 * 只靠同步拋錯測試照樣可以全綠; mocha把未捕捉例外判給目前之案例, 整次執行以非0結束(序列與--parallel皆然)。
 *
 * 明示開啟(test/tools/env.mjs): WFETCHWEB_REAL_CHROME=1時放行「帶--headless之安裝版Google Chrome」,
 * 再加WFETCHWEB_REAL_CHROME_HEADED=1時放行其有頭啟動; Edge與完整版Chromium恆不放行。
 *
 * 範圍: 只守本行程直接起之行程; 受測物另起之子行程(如camofox server)不在內, 其瀏覽器為Camoufox, 非Chrome／Edge
 */


//reBrowserExe, 瀏覽器執行檔名(headless shell之chrome-headless-shell、headless_shell另名, 不在其內)
let reBrowserExe = /^(chrome|chromium|chromium-browser|google-chrome|google-chrome-stable|google chrome|google chrome for testing|msedge|microsoft-edge|microsoft edge)(\.exe)?$/i


let normPath = (p) => path.resolve(p).replaceAll('\\', '/').toLowerCase()


/**
 * 判定一次行程啟動是否為不得啟動之瀏覽器
 *
 * @param {String} file 輸入執行檔路徑或名稱
 * @param {Array} args 輸入引數陣列, 非陣列視為無引數
 * @param {Object} ctx 輸入{realChrome,realChromeHeaded,chromePath}, chromePath為安裝版Google Chrome之路徑(無則'')
 * @returns {String} 回傳''代表放行, 否則回傳被擋之執行檔名
 */
function judgeLaunch(file, args, ctx) {
    let f = typeof file === 'string' ? file.replace(/^"(.*)"$/, '$1') : ''
    let base = f.split(/[\\/]/).pop()
    if (!reBrowserExe.test(base)) {
        return ''
    }
    if (ctx.realChrome === true && ctx.chromePath && normPath(f) === normPath(ctx.chromePath)) {
        let headless = Array.isArray(args) && args.some((a) => /^--headless(=|$)/.test(String(a)))
        if (headless || ctx.realChromeHeaded === true) {
            return ''
        }
    }
    return base
}


/**
 * 啟動選項是否只會啟動headless shell(無頭、未指定channel與執行檔)
 *
 * @param {Object} opt 輸入w-playwright合併後之啟動選項
 * @returns {Boolean} 回傳判斷布林值
 */
function isShellLaunch(opt) {
    return !!opt && opt.headless !== false && !opt.channel && !opt.executablePath
}


/**
 * 回報一次試圖啟動安裝版或完整版瀏覽器(寫stderr), 並使目前之案例失敗
 *
 * @param {String} what 輸入被擋之說明字串
 * @returns {Error} 回傳錯誤物件, 呼叫端另行同步拋出以拒絕本次啟動
 */
function reportInstalledLaunch(what) {
    let err = new Error(`[test/tools/browserGuard] tests must not launch an installed or full browser (${what}). ` +
        `Set WFETCHWEB_REAL_CHROME=1 (headed also WFETCHWEB_REAL_CHROME_HEADED=1) to run with installed Google Chrome.`)
    process.stderr.write(err.message + '\n')
    //須用setImmediate: 於Playwright之啟動路徑內以process.nextTick拋出時, 回呼有執行但uncaughtException未發出,
    //案例照樣通過(實測); setImmediate之拋出由事件迴圈頂層發出, mocha收得到
    setImmediate(() => {
        throw err
    })
    return err
}


let context = () => ({
    realChrome,
    realChromeHeaded,
    chromePath: realChrome ? wpw.findSystemChrome({ channel: 'chrome' }) : '',
})


//由各函數之引數取出[執行檔, 引數陣列]; exec類(及給了shell選項者)之指令字串取第一段為執行檔
let pickCommand = (a) => {
    let parts = String(a[0]).trim().match(/"[^"]*"|\S+/g) || ['']
    return [parts[0].replace(/^"(.*)"$/, '$1'), parts.slice(1)]
}
let pickFile = (a) => {
    let args = Array.isArray(a[1]) ? a[1] : []
    let opt = Array.isArray(a[1]) ? a[2] : a[1]
    if (opt && typeof opt === 'object' && opt.shell) {
        return pickCommand([[a[0], ...args].join(' ')])
    }
    return [a[0], args]
}


let guardFn = (name, pick) => {
    let orig = childProcess[name]
    let check = (a) => {
        let [file, args] = pick(a)
        let hit = judgeLaunch(file, args, context())
        if (hit) {
            throw reportInstalledLaunch(`${name} ${hit}`)
        }
    }
    let wrapped = function(...a) {
        check(a)
        return orig.apply(this, a)
    }
    //execFile與exec帶有util.promisify之自訂實作(回傳{stdout,stderr}), 須一併包裝, 否則promisify後之回傳形狀改變
    let custom = orig[util.promisify.custom]
    if (custom) {
        wrapped[util.promisify.custom] = function(...a) {
            check(a)
            return custom.apply(this, a)
        }
    }
    childProcess[name] = wrapped
}


for (let name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
    guardFn(name, pickFile)
}
for (let name of ['exec', 'execSync']) {
    guardFn(name, pickCommand)
}
//使ESM之具名匯入(import { spawn } from 'child_process')亦取得包裝後者
syncBuiltinESMExports()


export {
    judgeLaunch,
    isShellLaunch,
    reportInstalledLaunch
}
