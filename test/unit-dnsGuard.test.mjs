import { judgeCurl } from './tools/noDns.mjs'
import './tools/browserGuard.mjs'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import { createRequire } from 'module'
import { closureOf } from './tools/importGraph.mjs'


//守門: 測試不得查真實DNS、不得連往本機以外(緣由與機制見test/tools/noDns.mjs)
//
//行為案於子行程跑mocha: 目標主機名皆為.invalid、位址皆為文件用網段, 守門即使失效也連不到任何人


let FD_TMP = path.resolve('./test/_tmp/dnsGuard')
let FP_MOCHA = createRequire(import.meta.url).resolve('mocha/bin/mocha.js')


describe('noDns之curl判定', function() {

    let judge = (args, env = {}) => judgeCurl(args, env) === '' ? 'allow' : 'block'

    it('只放行連往本機者: 字面位址、所釘位址、代理', function() {
        let px = { http_proxy: 'http://127.0.0.1:9/' }
        let r = [
            judge(['http://127.0.0.1:1/a']),
            judge(['http://localhost:1/a']),
            judge(['http://[::1]:1/a']),
            judge(['--resolve', 'a.invalid:80:127.0.0.1', 'http://a.invalid/']),
            judge(['--resolve', '+-a.invalid:80:127.0.0.1,[::1]', 'http://-a.invalid/']),
            judge(['http://a.invalid/'], px),
            judge(['--noproxy', '', 'http://a.invalid/'], { ...px, no_proxy: '*' }),
            judge(['https://a.invalid/'], { all_proxy: 'http://localhost:9/' }),

            judge(['http://a.invalid/']),
            judge(['http://192.0.2.1/']),
            judge(['--resolve', 'a.invalid:80:127.0.0.1,192.0.2.1', 'http://a.invalid/']),
            judge(['https://a.invalid/'], px),
            judge(['http://a.invalid/'], { ...px, no_proxy: '*' }),
            judge(['http://a.invalid/'], { http_proxy: 'http://192.0.2.1:9/' }),
        ]
        let rr = [...Array(8).fill('allow'), ...Array(6).fill('block')]
        assert.strict.deepEqual(r, rr)
    })

})


describe('noDns之行為(子行程)', function() {

    this.timeout(180000)

    after(function() {
        fs.rmSync(FD_TMP, { recursive: true, force: true })
        try {
            fs.rmdirSync(path.dirname(FD_TMP))
        }
        catch (e) {}
    })

    //於子行程以mocha跑一支暫時之spec, 回傳[整次執行失敗, 失敗原因為本守門]
    let runSpec = (name, title, lines) => {
        let fp = path.join(FD_TMP, name + '.spec.mjs')
        fs.mkdirSync(FD_TMP, { recursive: true })
        fs.writeFileSync(fp, [
            'import \'../../tools/noDns.mjs\'',
            'import assert from \'assert\'',
            'import fetchWebByCurl from \'../../../src/fetchWebByCurl.mjs\'',
            'import fetchWebByCamofox from \'../../../src/fetchWebByCamofox.mjs\'',
            '',
            `it('${title}', async function() {`,
            ...lines.map((v) => '    ' + v),
            '})',
            '',
        ].join('\n'))
        let env = { ...process.env }
        for (let k of Object.keys(env)) {
            if (/^(https?|all|no)_proxy$/i.test(k)) {
                delete env[k]
            }
        }
        let r = spawnSync(process.execPath, [FP_MOCHA, '--no-parallel', path.relative('.', fp).replaceAll('\\', '/'), '--reporter', 'dot', '--timeout', '60000'], {
            env,
            encoding: 'utf8',
            windowsHide: true,
            timeout: 120000,
        })
        let out = String(r.stdout) + String(r.stderr)
        return [r.status !== 0, /Uncaught Error: \[test\/tools\/noDns\]/.test(out)]
    }

    it('產品查真實DNS而把錯誤轉為失敗結果時, 整次執行仍失敗', function() {
        let r = runSpec('lookup', 'swallowed', [
            'let t = await fetchWebByCurl(\'http://a.invalid/\', { maxRetries: 0, useShowLog: false })',
            'assert.strict.equal(t.status, \'error\')',
        ])
        assert.strict.deepEqual(r, [true, true])
    })

    it('產品以curl連往本機以外時, 整次執行失敗', function() {
        let r = runSpec('curl', 'swallowed', [
            'let _lookup = async () => [{ address: \'192.0.2.1\', family: 4 }]',
            'let t = await fetchWebByCurl(\'http://a.invalid/\', { maxRetries: 0, useShowLog: false, timeoutMs: 1000, _lookup })',
            'assert.strict.equal(t.status, \'error\')',
        ])
        assert.strict.deepEqual(r, [true, true])
    })

    it('本行程直接連往本機以外時, 整次執行失敗', function() {
        let r = runSpec('connect', 'swallowed', [
            'await fetch(\'http://192.0.2.1/\', { signal: AbortSignal.timeout(1000) }).catch(() => {})',
        ])
        assert.strict.deepEqual(r, [true, true])
    })

    it('對照: 給了_lookup且只連本機者照常通過', function() {
        let r = runSpec('control', 'control', [
            'let _lookup = async () => [{ address: \'127.0.0.1\', family: 4 }]',
            'let t = await fetchWebByCurl(\'http://a.invalid:1/\', { maxRetries: 0, useShowLog: false, timeoutMs: 1000, _lookup })',
            'assert.strict.equal(t.reason, \'curl-error\')',
            'await fetch(\'http://127.0.0.1:1/\', { signal: AbortSignal.timeout(1000) }).catch(() => {})',
        ])
        assert.strict.deepEqual(r, [false, false])
    })

})


describe('noDns之接線盤點', function() {

    let listMjs = (fd) => fs.readdirSync(fd).filter((v) => v.endsWith('.mjs')).map((v) => `${fd}/${v}`)

    it('凡可達位址檢查(匯入封閉集含src/addressGuard.mjs)之測試檔與工具, 皆含noDns', function() {
        let files = [...listMjs('test').filter((v) => v.endsWith('.test.mjs')), ...listMjs('test/tools')]
        let reach = files.filter((f) => closureOf(f).includes('src/addressGuard.mjs'))
        let r = reach.filter((f) => !closureOf(f).includes('test/tools/noDns.mjs'))

        //已知正例, 範圍壞掉(例如擷取失效)時不會以空清單通過
        assert.strict.deepEqual([reach.includes('test/unit-runCamofoxAttempt.test.mjs'), reach.includes('test/tools/fetchedAtRunner.mjs'), reach.length >= 25], [true, true, true])
        assert.strict.deepEqual(r, [])
    })

    it('src內查DNS之處只有測試接縫一處', function() {
        let r = listMjs('src').filter((f) => /\bdns\b\s*\.|from\s+'(node:)?dns(\/promises)?'/.test(fs.readFileSync(f, 'utf8')))
        assert.strict.deepEqual(r, ['src/fetcherSeam.mjs'])
    })

})
