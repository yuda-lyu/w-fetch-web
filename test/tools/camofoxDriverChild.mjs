import { readFileSync } from 'fs'
import { createRequire, registerHooks } from 'module'
import { dirname, join } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'


//於子行程內量測各處所匯入之playwright-core是哪一版(供unit-camofoxDriver以`node <Camofox階之node參數> <本檔>`起)
//
//用法: node [node參數] camofoxDriverChild.mjs <server.js> <其他套件內任一檔>
//輸出: 一列JSON {server,other,camoufox}
//  server、other  以該檔之位置為匯入者, 分別以import與require取playwright-core(含子路徑package.json)之版本;
//                 import以同位置之虛擬模組量測, 不執行該檔(server.js一經匯入即監聽)
//  camoufox       真的匯入camoufox-js(由server.js之位置解析), 記錄其內各檔匯入playwright-core所得之版本
let [fpServer, fpOther] = process.argv.slice(2)
let NAME = 'playwright-core'
let PROBE = 'probe:'


let versionOf = (url) => {
    let fd = dirname(fileURLToPath(url))
    while (true) {
        try {
            let j = JSON.parse(readFileSync(join(fd, 'package.json'), 'utf8'))
            if (j.version) {
                return j.version
            }
        }
        catch (e) {}
        fd = dirname(fd)
    }
}


//較晚註冊者先執行, 故nextResolve之結果已含受測之掛鉤
let seen = []
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier.startsWith(PROBE)) {
            return { url: specifier.slice(PROBE.length) + '?probe', format: 'module', shortCircuit: true }
        }
        let r = nextResolve(specifier, context)
        if (specifier === NAME && !String(context.parentURL).endsWith('?probe')) {
            seen.push(versionOf(r.url))
        }
        return r
    },
    load(url, context, nextLoad) {
        if (url.endsWith('?probe')) {
            let source = [
                `import * as m from '${NAME}'`,
                `import pkg from '${NAME}/package.json' with { type: 'json' }`,
                'export { m, pkg }',
            ].join('\n')
            return { source, format: 'module', shortCircuit: true }
        }
        return nextLoad(url, context)
    },
})


let probe = async (fp) => {
    let esm = await import(PROBE + pathToFileURL(fp).href)
    let req = createRequire(fp)
    return {
        import: [esm.pkg.version, typeof esm.m.firefox?.launch],
        require: [req(NAME + '/package.json').version, versionOf(pathToFileURL(req.resolve(NAME))), typeof req(NAME).firefox?.launch],
    }
}


let server = await probe(fpServer)
let other = await probe(fpOther)
seen.length = 0
let camoufox = await import(pathToFileURL(createRequire(fpServer).resolve('camoufox-js')).href)
process.stdout.write(JSON.stringify({ server, other, camoufox: { versions: seen, launch: typeof camoufox.Camoufox } }) + '\n')
