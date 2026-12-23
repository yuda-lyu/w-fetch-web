import './tools/noBrowser.mjs'
import assert from 'assert'
import getCustomHeaders from '../src/customHeaders.mjs'
import { fetchMsn } from '../src/fetchMsn.mjs'


//opt.headers之值域: 任一名稱或值不合者整個選項視為未給, 警告只含固定詞彙


//執行fn並收集其警告
let capture = (fn) => {
    let out = []
    let origWrite = process.stderr.write
    let origWarn = console.warn
    process.stderr.write = (s) => {
        out.push(String(s))
        return true
    }
    console.warn = (...a) => out.push(a.join(' '))
    try {
        return { r: fn(), out: out.join('\n') }
    }
    finally {
        process.stderr.write = origWrite
        console.warn = origWarn
    }
}


describe('opt.headers之值域', function() {

    it('合格者依給定次序回傳, 值去頭尾空白', function() {
        let r = getCustomHeaders({ headers: { 'X-Api-Key': '  abc\t', 'x_y-1': 'a\tb ~!', '9a': '0' } })
        let rr = [['X-Api-Key', 'abc'], ['x_y-1', 'a\tb ~!'], ['9a', '0']]
        assert.strict.deepEqual(r, rr)
    })

    it('未給、undefined、null、空物件皆為不加標頭且不警告', function() {
        let { r, out } = capture(() => [
            getCustomHeaders(undefined),
            getCustomHeaders({ debug: true }),
            getCustomHeaders({ debug: true, headers: undefined }),
            getCustomHeaders({ debug: true, headers: null }),
            getCustomHeaders({ debug: true, headers: {} }),
        ])
        assert.strict.deepEqual([r, out], [[[], [], [], [], []], ''])
    })

    //每一無效類: 混入一個合格者, 確認整個選項視為未給而非挑出合格者
    let bads = {
        '陣列': [['X-A', 'b']],
        '字串': 'X-A: b',
        '數字': 1,
        '函數': () => {},
        '類別實例': new Map([['X-A', 'b']]),
        '名稱為空字串': { '': 'b' },
        '名稱含空白': { 'X A': 'b' },
        '名稱含冒號': { 'X-A:': 'b' },
        '名稱以@起頭': { '@file': 'b' },
        '名稱以連字號起頭': { '-X': 'b' },
        '名稱含換行': { 'X-A\r\nX-B': 'b' },
        '名稱非ASCII': { '標頭': 'b' },
        '值為空字串': { 'X-A': '' },
        '值為純空白': { 'X-A': ' \t ' },
        '值為數字': { 'X-A': 1 },
        '值為null': { 'X-A': null },
        '值為undefined': { 'X-A': undefined },
        '值為陣列': { 'X-A': ['b'] },
        '值含CR': { 'X-A': 'b\rc' },
        '值含LF': { 'X-A': 'b\nX-B: c' },
        '值以LF結尾': { 'X-A': 'b\n' },
        '值含NUL': { 'X-A': 'b\u0000c' },
        '值含DEL': { 'X-A': 'b\u007f' },
        '值非ASCII': { 'X-A': '中文' },
        '兩名稱僅大小寫不同': { 'X-A': 'b', 'x-a': 'c' },
        ...Object.fromEntries(['Host', 'Content-Length', 'Transfer-Encoding', 'Connection', 'TE', 'Trailer', 'Upgrade', 'Expect', 'Accept-Encoding'].map((v) => ['保留名稱' + v, { [v]: 'b' }])),
        '保留名稱大小寫不同': { 'hOST': 'b' },
        '讀取即拋錯': {
            get 'X-A'() {
                throw new Error('x-secret1')
            },
        },
    }

    let mix = (bad) => Object.prototype.toString.call(bad) === '[object Object]' && !(bad instanceof Map)
        ? Object.defineProperties({ 'X-Good': 'good-secret1' }, Object.getOwnPropertyDescriptors(bad))
        : bad

    for (let [name, bad] of Object.entries(bads)) {
        it(`${name}: 整個選項視為未給`, function() {
            let r = [getCustomHeaders({ headers: bad }), getCustomHeaders({ headers: mix(bad) })]
            assert.strict.deepEqual(r, [[], []])
        })
    }

    it('debug時以固定詞彙警告, 不含名稱與值', function() {
        //同一選項之警告每行程只輸出一次(getOptReader), 故全部無效類於同一案內餵入
        let msgs = []
        let { out } = capture(() => {
            for (let bad of Object.values(bads)) {
                getCustomHeaders({ headers: mix(bad), debug: true, funLog: (m) => msgs.push(m) })
            }
        })
        let rr = ['[w-fetch-web] invalid opt.headers: must be a plain object of valid header names and values, using default no extra headers']
        assert.strict.deepEqual([msgs, out], [rr, ''])
    })

    it('未給debug時不警告', function() {
        let { out } = capture(() => getCustomHeaders({ headers: { Host: 'b' } }))
        assert.strict.equal(out, '')
    })

    it('內建msn之API請求不帶自訂標頭, 其餘選項照轉傳', async function() {
        let got = null
        let curl = async (url, opt) => {
            got = opt
            return { status: 'success', html: JSON.stringify({ title: 't', body: '<p>b</p>' }) }
        }
        let opt = { headers: { 'X-Api-Key': 'k' }, timeoutMs: 1234, _fetchers: { curl } }
        await fetchMsn('https://www.msn.com/a', opt, { id: 'AA1' })
        let r = [getCustomHeaders(got), got.timeoutMs, opt.headers]
        let rr = [[], 1234, { 'X-Api-Key': 'k' }]
        assert.strict.deepEqual(r, rr)
    })

})
