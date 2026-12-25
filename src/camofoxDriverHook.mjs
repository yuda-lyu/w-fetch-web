//Camofox階專用驅動之模組解析掛鉤：由camofox server之行程以node --import載入，本套件其他模組不可匯入本檔
//
//原本: camofox server與camoufox-js所匯入之playwright-core取自依賴樹，與兩個Playwright階同一版本
//為何不足: 該版本隨w-playwright升級；新版會多送Camoufox不收之協定欄位，使該階於開分頁或取snapshot時失敗
//現在: 只於該server行程內，把這兩個套件所匯入之playwright-core改為本套件自帶之playwright-core-camofox；
//     其他模組之匯入、呼叫端之行程、兩個Playwright階皆不受影響
//安裝方須配合: 無；驅動之位置由resolveCamofoxDriver決定，經本檔網址之driver參數(驅動之package.json網址)傳入
//
//本檔只可匯入Node內建模組，不匯入wsemi: server行程只保證本檔與驅動存在。使用端自行打包時，node_modules內可能只留
//README〈Camofox driver〉所列之套件，wsemi已併入使用端之執行檔而不在其中；一經匯入，server即起不來，而使用端只得到啟動逾時
import { readFileSync } from 'fs'
import { createRequire, registerHooks } from 'module'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'


//改換對象: 這些套件內之模組所匯入之playwright-core(含其子路徑)
let DRIVER_NAME = 'playwright-core'
let CLIENTS = ['@askjo/camofox-browser', 'camoufox-js']

let driverUrl = new URL(import.meta.url).searchParams.get('driver')
let driverRequire = createRequire(driverUrl)


//讀取package.json之name, 無此檔、無法解析或無name者為空字串
function _readName(fp) {
    try {
        return JSON.parse(readFileSync(fp, 'utf8')).name || ''
    }
    catch {
        return ''
    }
}


//模組所屬之套件名: 由所在資料夾向上取第一個有name之package.json(不看路徑字樣, 故以連結安裝者亦可)
function _getPackageName(url) {
    if (!String(url).startsWith('file:')) {
        return ''
    }
    let fd = dirname(fileURLToPath(url))
    while (true) {
        let name = _readName(join(fd, 'package.json'))
        if (name) {
            return name
        }
        let fdUp = dirname(fd)
        if (fdUp === fd) {
            return ''
        }
        fd = fdUp
    }
}


registerHooks({
    resolve(specifier, context, nextResolve) {
        let isDriver = specifier === DRIVER_NAME || specifier.startsWith(DRIVER_NAME + '/')
        if (!isDriver || !CLIENTS.includes(_getPackageName(context.parentURL))) {
            return nextResolve(specifier, context)
        }

        //import: 改由驅動自己之位置解析, 依套件之自我參照得到驅動本身
        if (context.conditions.includes('import')) {
            return nextResolve(specifier, { ...context, parentURL: driverUrl })
        }

        //require: 預設解析不理會改寫之parentURL, 須先解析為絕對路徑
        return nextResolve(driverRequire.resolve(specifier), context)
    },
})
