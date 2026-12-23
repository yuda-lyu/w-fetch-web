import { LOOKUP_PUBLIC as _lookup } from './tools/noDns.mjs'
import assert from 'assert'
import { killProcessTree } from '../src/runCamofoxAttempt.mjs'
import fetchWebByCamofox from '../src/fetchWebByCamofox.mjs'
import camofoxServerFake from './tools/camofoxServerFake.mjs'
import { isCI, camofoxInstalled } from './tools/env.mjs'


//以stub模擬子行程與終止行程樹之函數(deps.killTree), 不終止任何真實行程;
//真行程樹之終止與taskkill之windowsHide由api-camofoxAttempt以真子行程驗之
let mkProc = (pid = 1234, killed = false) => {
    let calls = []
    return {
        pid,
        killed,
        calls,
        kill: (sig) => {
            calls.push(['proc.kill', sig])
        },
    }
}


describe('killProcessTree', function() {

    it('以子行程之pid終止整棵樹, 子指令逾時5秒', async function() {
        let got = []
        let proc = mkProc(4321)
        await killProcessTree(proc, {
            killTree: async (pid, opt) => {
                got.push([pid, opt])
            },
        })
        let r = [got, proc.calls]
        let rr = [[[4321, { timeout: 5000 }]], []]
        assert.strict.deepEqual(r, rr)
    })

    it('終止行程樹失敗時退回只殺直接子行程', async function() {
        let proc = mkProc(4321)
        await killProcessTree(proc, {
            killTree: async () => {
                return Promise.reject('pid[4321] kill failed: x')
            },
        })
        let r = proc.calls
        let rr = [['proc.kill', 'SIGTERM']]
        assert.strict.deepEqual(r, rr)
    })

    it('proc為空或已終止時不做任何事', async function() {
        let proc = mkProc(4321, true)
        let got = []
        let deps = { killTree: async () => got.push('x') }
        await killProcessTree(null, deps)
        await killProcessTree(proc, deps)
        let r = [got, proc.calls]
        let rr = [[], []]
        assert.strict.deepEqual(r, rr)
    })

})


describe('單次嘗試之資源釋放時序', function() {

    before(function() {
        if (!camofoxInstalled || isCI) {
            this.skip()
        }
    })

    it('重試前server已被關閉, 退避期間不再佔用該埠', async function() {
        this.timeout(180000)

        //以失敗之假server驅動重試; 於每次退避開始時檢查該埠是否仍被本次spawn之server佔用。
        //舊實作把清理放在呼叫端迴圈之finally, 而finally晚於catch內之await delay,
        //故退避的3至15秒期間server仍存活。本測試鎖住「清理早於退避」
        let fake = await camofoxServerFake({ failCreate: true })
        let t = null
        try {
            t = await fetchWebByCamofox('https://mp.weixin.qq.com/s/abc', {
                _lookup,
                port: fake.port,
                maxRetries: 1,
                serverStartTimeoutMs: 8000,
            })
        }
        finally {
            await fake.close()
        }

        //兩次嘗試皆完整走完並各自清理, 故POST /tabs剛好兩次
        let nCreate = fake.requests.filter((s) => s === 'POST /tabs').length
        let r = [t.status, t.attempts, nCreate]
        let rr = ['error', 2, 2]
        assert.strict.deepEqual(r, rr)
    })

})

