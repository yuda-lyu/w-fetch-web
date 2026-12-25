import { createRequire } from 'module'
import { join } from 'path'
import { pathToFileURL } from 'url'


//Camofox階專用之驅動: package.json以別名依賴playwright-core-camofox安裝之playwright-core, 版本須與此處相同
//(由unit-camofoxDriverProtocol守門; 升版前先確認該檔全綠, 它比對新版所送之協定欄位是否為Camoufox所收)
let DRIVER_PACKAGE = 'playwright-core-camofox'
let DRIVER_NAME = 'playwright-core'
let DRIVER_VERSION = '1.63.0'

//於camofox server行程內改換驅動之掛鉤檔, 隨套件發布於src
let HOOK_FILE = 'camofoxDriverHook.mjs'


//依序嘗試各[起點, 模組], 回傳第一個解析得到之絕對路徑, 皆無則回null; 起點為null者略過
function findFirst(targets) {
    for (let [from, id] of targets) {
        try {
            return createRequire(from).resolve(id)
        }
        catch {}
    }
    return null
}


//由使用端cwd找到之本套件之package.json: 本階所用之套件皆為本套件之依賴, pnpm與巢狀安裝等不攤平之佈局只有由它之位置才找得到
function findSelf() {
    return findFirst([[join(process.cwd(), 'index.js'), 'w-fetch-web/package.json']])
}


function _readPackage(fp) {
    try {
        return createRequire(fp)(fp) || {}
    }
    catch {
        return {}
    }
}


/**
 * 取得起Camofox server時使其改用專用驅動所需之node參數
 *
 * 該階自帶專用之playwright-core（別名依賴playwright-core-camofox），不使用依賴樹中由w-playwright決定版本者：
 * 新版Playwright會多送Camoufox不收之協定欄位而使該階失敗。改換只發生於camofox server之行程內，見camofoxDriverHook；
 * 以node參數而非環境變數NODE_OPTIONS傳入，故呼叫端已設之NODE_OPTIONS照常生效、不被覆蓋。
 *
 * 專用驅動未安裝或版本不符時回報不可用，不改用依賴樹中之他版。
 * 尋找次序：先由本模組位置；其後供打包後之執行環境使用，由使用端cwd找到之w-fetch-web，末為使用端cwd
 *
 * @returns {Object} 回傳結果物件，可用時為{ok:true,nodeArgs}，nodeArgs為須置於server.js之前之node參數陣列；不可用時為{ok:false,message}
 * @example
 *
 * import resolveCamofoxDriver from './src/resolveCamofoxDriver.mjs'
 *
 * console.log(resolveCamofoxDriver())
 * // => { ok: true, nodeArgs: ['--import', 'file:///D:/my-proj/node_modules/w-fetch-web/src/camofoxDriverHook.mjs?driver=file%3A%2F%2F...'] }
 *
 */
function resolveCamofoxDriver() {
    let here = import.meta.url
    let cwd = join(process.cwd(), 'index.js')
    let fail = (msg) => ({ ok: false, message: msg + ' (reinstall w-fetch-web)' })

    //self, 先於使用端cwd: 執行檔在使用端專案之外而其根層另有同名不同版者時, 仍取得本套件自己之依賴
    let self = findSelf()

    //fpPackage, 專用驅動之package.json
    let fpPackage = findFirst([here, self, cwd].map((from) => [from, DRIVER_PACKAGE + '/package.json']))
    if (fpPackage === null) {
        return fail(`${DRIVER_PACKAGE} not installed`)
    }

    //check version
    let { name, version } = _readPackage(fpPackage)
    if (name !== DRIVER_NAME || version !== DRIVER_VERSION) {
        return fail(`${DRIVER_PACKAGE} must be ${DRIVER_NAME}@${DRIVER_VERSION} but found ${name}@${version}`)
    }

    //fpHook, 掛鉤檔: 由src執行者在同資料夾, 由dist執行者在相鄰之src
    let fpHook = findFirst([[here, './' + HOOK_FILE], [here, '../src/' + HOOK_FILE], [self, './src/' + HOOK_FILE]])
    if (fpHook === null) {
        return fail(`${HOOK_FILE} not found`)
    }

    //以網址傳入, 路徑含空白、中文、#、%時才不會被誤解
    let url = pathToFileURL(fpHook)
    url.searchParams.set('driver', pathToFileURL(fpPackage).href)

    return { ok: true, nodeArgs: ['--import', url.href] }
}


export { DRIVER_PACKAGE, DRIVER_VERSION, findFirst, findSelf }
export default resolveCamofoxDriver
