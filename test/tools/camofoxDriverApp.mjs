import fs from 'fs'
import path from 'path'


//假的使用端專案: 供測試Camofox階專用驅動之改換(resolveCamofoxDriver、camofoxDriverHook與其接線)
//
//於指定資料夾造出:
//  node_modules/w-fetch-web/src         本套件src之複本(受測物)
//  node_modules/playwright-core         依賴樹中之版本(TREE_VERSION), 名稱與exports形狀同真者
//  node_modules/playwright-core-camofox 專用驅動, 名稱與版本由參數指定
//  node_modules/@askjo/camofox-browser  假server.js: 真的監聽CAMOFOX_PORT, snapshot內容為各處所匯入之playwright-core版本
//  node_modules/camoufox-js             各以import與require匯入playwright-core
//  node_modules/other-lib               既非camofox亦非camoufox之套件, 各以import與require匯入playwright-core
//
//被fake掉者: 瀏覽器、真的playwright-core與camofox server; 模組解析、起子行程、HTTP皆為真。
//套件之其他依賴(wsemi)由本套件之node_modules向上解析, 故該資料夾須在本套件內


let TREE_VERSION = '9.9.9'


let write = (fp, lines) => {
    fs.mkdirSync(path.dirname(fp), { recursive: true })
    fs.writeFileSync(fp, Array.isArray(lines) ? lines.join('\n') + '\n' : JSON.stringify(lines))
}


//假的playwright-core
let writeDriver = (fd, { name, version }) => {
    write(path.join(fd, 'package.json'), {
        name,
        version,
        exports: { '.': { import: './index.mjs', require: './index.js' }, './package.json': './package.json', './lib/sub': './lib/sub.js' },
    })
    write(path.join(fd, 'index.mjs'), [`export let id = 'import:${version}'`])
    write(path.join(fd, 'index.js'), [`module.exports = { id: 'require:${version}' }`])
    write(path.join(fd, 'lib/sub.js'), [`module.exports = { id: 'sub:${version}' }`])
}


//各以import與require匯入playwright-core之套件; ids為其所得
let writeClient = (fd, name) => {
    write(path.join(fd, 'package.json'), { name, version: '1.0.0', type: 'module', main: 'dist/index.js' })
    write(path.join(fd, 'dist/package.json'), { type: 'module' })
    write(path.join(fd, 'dist/index.js'), [
        'import { createRequire } from \'module\'',
        'import { id } from \'playwright-core\'',
        'import sub from \'playwright-core/lib/sub\'',
        'export let ids = [id, sub.id, createRequire(import.meta.url)(\'playwright-core\').id, createRequire(import.meta.url)(\'./cjs/common.cjs\').id]',
    ])

    //所在資料夾無package.json, 上一層者無name: 套件名須再向上找
    write(path.join(fd, 'dist/cjs/common.cjs'), ['module.exports = require(\'playwright-core/lib/sub\')'])
}


/**
 * 造出假的使用端專案
 *
 * @param {String} fd 輸入專案根資料夾, 須在本套件內
 * @param {Object} [driver={name:'playwright-core',version:'1.63.0'}] 輸入專用驅動之package.json名稱與版本, 給null代表不安裝
 * @returns {Object} 回傳{fdSelf,fdServer,fpOther}, 依序為w-fetch-web複本、假camofox套件之資料夾、other-lib之進入檔
 */
function camofoxDriverApp(fd, driver = { name: 'playwright-core', version: '1.63.0' }) {
    let fdN = path.join(fd, 'node_modules')
    let fdSelf = path.join(fdN, 'w-fetch-web')
    let fdServer = path.join(fdN, '@askjo/camofox-browser')

    fs.cpSync('src', path.join(fdSelf, 'src'), { recursive: true })
    fs.copyFileSync('package.json', path.join(fdSelf, 'package.json'))
    writeDriver(path.join(fdN, 'playwright-core'), { name: 'playwright-core', version: TREE_VERSION })
    if (driver) {
        writeDriver(path.join(fdN, 'playwright-core-camofox'), driver)
    }
    writeClient(path.join(fdN, 'camoufox-js'), 'camoufox-js')
    writeClient(path.join(fdN, 'other-lib'), 'other-lib')

    write(path.join(fdServer, 'package.json'), { name: '@askjo/camofox-browser', version: '1.0.0', type: 'module', main: 'server.js' })
    write(path.join(fdServer, 'server.js'), [
        'import fs from \'fs\'',
        'import http from \'http\'',
        'import { id } from \'playwright-core\'',
        'import { ids as camoufox } from \'camoufox-js\'',
        'import { ids as other } from \'other-lib\'',

        //安全網: 受測物未清理時不留孤兒
        'setTimeout(() => process.exit(0), 60000)',
        'fs.appendFileSync(\'started.log\', \'x\')',
        'let report = { server: id, camoufox, other, nodeOptions: process.env.NODE_OPTIONS ?? null, preload: globalThis.__preload ?? null, pad: \'x\'.repeat(300) }',
        'http.createServer((req, res) => {',
        '    let snapshot = JSON.stringify(report)',
        '    let one = { tabId: \'t\', totalChars: snapshot.length, snapshot }',
        '    res.setHeader(\'Content-Type\', \'application/json\')',
        '    req.resume()',
        '    res.end(JSON.stringify(one))',
        '}).listen(Number(process.env.CAMOFOX_PORT), process.env.CAMOFOX_BIND_HOST)',
    ])

    return { fdSelf, fdServer, fpOther: path.join(fdN, 'other-lib/dist/index.js') }
}


export { TREE_VERSION }
export default camofoxDriverApp
