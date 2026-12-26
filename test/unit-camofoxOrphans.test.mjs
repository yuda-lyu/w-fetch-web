import './tools/browserGuard.mjs'
import './tools/noDns.mjs'
import assert from 'assert/strict'
import { spawn } from 'child_process'
import delay from 'wsemi/src/delay.mjs'
import { findBrowsers, findOrphans } from '../src/camofoxOrphans.mjs'
import { killProcessTree } from '../src/runCamofoxAttempt.mjs'


//終止行程樹後遺留之瀏覽器行程之認定, 以及killProcessTree據以清理之流程。
//行程清單與終止函數皆為替身, 不查詢亦不終止任何真實行程; 真子行程之案見api-camofoxSession


let p = (pid, ppid, startMs, name = 'camoufox.exe') => ({ pid, ppid, name, startMs, memBytes: 1, cpuMs: 1 })
let pids = (rows) => rows.map((v) => v.pid)


//層次同真Camoufox(實測): server(10)起啟動行程(19), 它起主行程(20), 內容行程31、32由主行程起;
//另有他人之主行程(50)與其內容行程(51), 以及父行程早已結束者(61)
let SERVER = p(10, 1, 100, 'node.exe')
let LAUNCHER = p(19, 10, 190)
let MAIN = p(20, 19, 200)
let OTHERS = [p(50, 1, 50), p(51, 50, 60), p(61, 60, 70)]
let BEFORE = [...OTHERS, p(31, 20, 300), p(32, 20, 310), MAIN, LAUNCHER, SERVER]

//終止行程樹返回之時刻, 晚於上列各行程
let KILLED = 1000


describe('findBrowsers', function() {

    it('取server子孫中之camoufox(啟動行程、主行程、內容行程), 由上層至下層; 他人之同名行程不取', function() {
        assert.deepEqual(pids(findBrowsers(BEFORE, 10)), [19, 20, 31, 32])
        assert.equal(findBrowsers(BEFORE, 10)[1], MAIN)
    })

    it('瀏覽器不直接在server之下、或不只一個者皆找得到; 其間非camoufox者不列', function() {
        let rows = [SERVER, p(11, 10, 110, 'cmd.exe'), p(12, 11, 120, 'node.exe'), p(21, 12, 210), p(33, 21, 330), p(20, 10, 200)]
        assert.deepEqual(pids(findBrowsers(rows, 10)), [20, 21, 33])
    })

    it('映像名不分大小寫, 須完全相同', function() {
        let rows = [SERVER, p(20, 10, 200, 'Camoufox.EXE'), p(21, 10, 200, 'camoufox.exe.bak'), p(22, 10, 200, 'mycamoufox.exe'), p(23, 10, 200, 'firefox.exe')]
        assert.deepEqual(pids(findBrowsers(rows, 10)), [20])
    })

    it('子行程之起始時刻早於父行程者不是其子行程(父之識別碼已重用); 相同時刻者算', function() {
        let rows = [SERVER, p(20, 10, 99), p(21, 10, 100)]
        assert.deepEqual(pids(findBrowsers(rows, 10)), [21])
    })

    it('任一方之起始時刻不明者不算', function() {
        assert.deepEqual(findBrowsers([SERVER, p(20, 10, null)], 10), [])
        assert.deepEqual(findBrowsers([p(10, 1, null, 'node.exe'), LAUNCHER], 10), [])
    })

    it('清單為空、無server、server無子行程者為空陣列; 識別碼互為父子者不致無窮迴圈, 識別碼重複列出者其子行程只列一次', function() {
        assert.deepEqual(findBrowsers([], 10), [])
        assert.deepEqual(findBrowsers([MAIN], 10), [])
        assert.deepEqual(findBrowsers([SERVER, ...OTHERS], 10), [])
        assert.deepEqual(findBrowsers([p(10, 11, 100, 'node.exe'), p(11, 10, 100, 'node.exe')], 10), [])
        assert.deepEqual(pids(findBrowsers([SERVER, LAUNCHER, { ...LAUNCHER }, MAIN], 10)), [19, 19, 20])
    })

})


describe('findOrphans', function() {

    it('只取父行程為原瀏覽器行程之一、映像名為camoufox、起始時刻不早於該父行程者', function() {
        let rows = [
            ...OTHERS,
            p(33, 20, 200),
            p(34, 20, 400),
            p(35, 20, 199),
            p(36, 20, null),
            p(37, 20, 400, 'node.exe'),
            p(38, 10, 400),
        ]
        assert.deepEqual(pids(findOrphans(rows, [MAIN], KILLED)), [33, 34])
    })

    it('起始時刻晚於終止行程樹返回之時刻者不列(父行程之識別碼可能已由他行程重用而該行程又已結束); 相同時刻者列', function() {
        let rows = [p(33, 20, 499), p(34, 20, 500), p(35, 20, 501)]
        assert.deepEqual(pids(findOrphans(rows, [MAIN], 500)), [33, 34])
    })

    it('父行程之識別碼已由他行程重用者一律不列; 父行程仍在者照列', function() {
        let orphan = p(34, 20, 400)
        assert.deepEqual(findOrphans([p(20, 1, 350, 'notepad.exe'), orphan], [MAIN], KILLED), [])
        assert.deepEqual(findOrphans([MAIN, orphan], [MAIN], KILLED), [orphan])
    })

    it('不只一個瀏覽器行程者各自認定; 沒有瀏覽器行程或清單為空者為空陣列', function() {
        let other = p(21, 10, 500)
        let rows = [p(34, 20, 400), p(35, 21, 400), p(36, 21, 600)]
        assert.deepEqual(pids(findOrphans(rows, [MAIN, other], KILLED)), [34, 36])
        assert.deepEqual(findOrphans(rows, [], KILLED), [])
        assert.deepEqual(findOrphans([], [MAIN], KILLED), [])
    })

})


describe('killProcessTree之清理遺留行程', function() {

    //依序回傳lists各項之清單(為Error者即查詢失敗), 記下查詢與終止之先後; failPids為終止失敗之行程
    let run = async (lists, failPids = [], isWin = true) => {
        let calls = []
        let proc = { pid: 10, killed: false, kill: (sig) => calls.push(['proc.kill', sig]) }
        let n = 0
        await killProcessTree(proc, {
            isWin,
            listProcs: async (opt) => {
                assert.deepEqual(opt, { timeout: 10000 })
                calls.push('list')
                n += 1
                let rows = lists[n - 1]
                if (rows instanceof Error) {
                    return Promise.reject(rows)
                }
                return rows
            },
            killTree: async (pid, opt) => {
                calls.push([pid, opt])
                if (failPids.includes(pid)) {
                    return Promise.reject(new Error('kill failed'))
                }
            },
        })
        return calls
    }

    let TREE = [10, { timeout: 5000 }]

    it('終止前後各查一次, 只終止遺留者, 並帶其起始時刻供核對', async function() {
        let r = await run([BEFORE, [...OTHERS, p(33, 20, 330), p(34, 20, 340)]])
        assert.deepEqual(r, ['list', TREE, 'list', [33, { startMs: 330, timeout: 10000 }], [34, { startMs: 340, timeout: 10000 }]])
    })

    it('終止前只有一個瀏覽器行程者亦再查一次', async function() {
        let r = await run([[SERVER, p(20, 10, 200)], [p(33, 20, 330)]])
        assert.deepEqual(r.map((v) => v[0] === 'l' ? v : v[0]), ['list', 10, 'list', 33])
    })

    it('各遺留者皆終止完成後才結束', async function() {
        let done = []
        let lists = [BEFORE, [p(33, 20, 330), p(34, 20, 340)]]
        await killProcessTree({ pid: 10, killed: false }, {
            isWin: true,
            listProcs: async () => lists.shift(),
            killTree: async (pid) => {
                await delay(10)
                done.push(pid)
            },
        })
        assert.deepEqual(done, [10, 33, 34])
    })

    it('沒有遺留者即不再終止任何行程', async function() {
        assert.deepEqual(await run([BEFORE, OTHERS]), ['list', TREE, 'list'])
    })

    it('終止前查不到瀏覽器行程者不再查詢, 亦不終止其他行程', async function() {
        assert.deepEqual(await run([[SERVER, ...OTHERS], [p(33, 20, 330)]]), ['list', TREE])
    })

    it('非Windows者不查詢行程清單, 亦不終止其他行程', async function() {
        assert.deepEqual(await run([BEFORE, [p(33, 20, 330)]], [], false), [TREE])
    })

    it('任一次查詢失敗者不終止其他行程, 亦不拋錯', async function() {
        assert.deepEqual(await run([new Error('x'), [p(33, 20, 330)]]), ['list', TREE])
        assert.deepEqual(await run([BEFORE, new Error('x')]), ['list', TREE, 'list'])
    })

    it('終止某一遺留者失敗時仍處理其餘, 亦不拋錯', async function() {
        let r = await run([BEFORE, [p(33, 20, 330), p(34, 20, 340)]], [33])
        assert.deepEqual(r.slice(3).map((v) => v[0]), [33, 34])
    })

    it('終止行程樹失敗者退回只終止直接子行程, 其後仍清理遺留者(含未能終止之主行程)', async function() {
        let r = await run([BEFORE, [...OTHERS, MAIN, p(33, 20, 330)]], [10])
        assert.deepEqual(r, ['list', TREE, ['proc.kill', 'SIGTERM'], 'list', [20, { startMs: 200, timeout: 10000 }], [33, { startMs: 330, timeout: 10000 }]])
    })

    it('只終止於終止行程樹返回之前已起始者; 該時刻取自返回當下, 不是終止之前或再查清單之後', async function() {
        let calls = []
        let during = 0
        let lists = [
            () => BEFORE,
            async () => {

                //兩者相隔一段時間, 使返回之時刻與再查清單之時刻不同
                await delay(50)
                return [p(33, 20, during), p(34, 20, Date.now())]
            },
        ]
        await killProcessTree({ pid: 10, killed: false }, {
            isWin: true,
            listProcs: async () => lists.shift()(),
            killTree: async (pid) => {
                calls.push(pid)
                if (pid === 10) {
                    await delay(50)
                    during = Date.now()
                }
            },
        })
        assert.deepEqual(calls, [10, 33])
    })

    it('server已自行結束者(有離開碼或結束訊號)不查詢, 亦不以其識別碼終止任何行程', async function() {
        let r = []
        for (let v of [{ exitCode: 0, signalCode: null }, { exitCode: 1, signalCode: null }, { exitCode: null, signalCode: 'SIGTERM' }]) {
            let calls = []
            await killProcessTree({ pid: 10, killed: false, kill: (sig) => calls.push(['proc.kill', sig]), ...v }, {
                isWin: true,
                listProcs: async () => {
                    calls.push('list')
                    return BEFORE
                },
                killTree: async (pid) => calls.push(pid),
            })
            r.push(calls)
        }
        assert.deepEqual(r, [[], [], []])
    })

    it('查詢行程清單期間server才自行結束者, 亦不以其識別碼終止任何行程(含已查得之瀏覽器行程)', async function() {
        let r = []
        for (let v of [{ exitCode: 0 }, { signalCode: 'SIGKILL' }]) {
            let calls = []
            let proc = { pid: 10, killed: false, exitCode: null, signalCode: null, kill: (sig) => calls.push(['proc.kill', sig]) }
            await killProcessTree(proc, {
                isWin: true,
                listProcs: async () => {
                    calls.push('list')
                    Object.assign(proc, v)
                    return BEFORE
                },
                killTree: async (pid) => calls.push(pid),
            })
            r.push(calls)
        }
        assert.deepEqual(r, [['list'], ['list']])
    })

    it('真子行程自行結束後不終止; 仍在執行者照常終止', async function() {
        let run2 = async (proc) => {
            let calls = []
            await killProcessTree(proc, { isWin: true, listProcs: async () => [], killTree: async (pid) => calls.push(pid === proc.pid) })
            return calls
        }
        let ended = spawn(process.execPath, ['-e', ''], { stdio: 'ignore', windowsHide: true })
        await new Promise((resolve) => ended.once('exit', resolve))
        let alive = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', windowsHide: true })
        try {
            assert.deepEqual([await run2(ended), await run2(alive)], [[], [true]])
        }
        finally {
            alive.kill()
        }
    })

})
