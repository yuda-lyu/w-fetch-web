import assert from 'assert/strict'
import { windowSnapshot } from '@askjo/camofox-browser/lib/snapshot.js'
import joinSnapshot from '../src/joinSnapshot.mjs'


//joinSnapshot: 以已安裝之camofox套件之windowSnapshot為對照, 分段後拼回須與原文相同。
//server以JSON傳送各段, 故各段先經一次JSON來回; 不起server、不開瀏覽器


//server單段內容之字數(80,000 - 末尾5,000 - 提示列預留200)
let CHUNK = 74800
let TAIL = 5000


//windowSnapshot之結果轉為server之回應
let toSeg = (win) => JSON.parse(JSON.stringify({ snapshot: win.text, truncated: win.truncated, totalChars: win.totalChars, hasMore: win.hasMore, nextOffset: win.nextOffset }))


//依server之作法分段, 自offset為0起依nextOffset取完; 未逾80,000字者server不附hasMore與nextOffset
let split = (text) => {
    let segs = []
    for (let win = { hasMore: true, nextOffset: 0 }; win.hasMore;) {
        win = windowSnapshot(text, win.nextOffset)
        segs.push(toSeg(win))
    }
    return segs
}


//比對用: 長字串只留字數, 使失敗訊息不印出整份內容
let brief = (v) => typeof v === 'string' && v.length > 100 ? `text(${v.length})` : v


//恰為n字而處處相異之內容; pad為插入各列之字樣
let makeText = (n, pad = '') => {
    let rows = []
    let len = 0
    for (let i = 0; len < n; i++) {
        let s = `- p${i}: ${pad}\n`
        rows.push(s)
        len += s.length
    }
    return rows.join('').slice(0, n)
}


//各字數之拼回結果不同於原文者
let getFails = (ns, pad) => ns.filter((n) => {
    let text = makeText(n, pad)
    return joinSnapshot(split(text)) !== text
})


describe('joinSnapshot', function() {

    this.timeout(60000)

    it('各種總字數分段後皆拼回原文(含80,000、80,001與各段界線前後)', function() {
        let ns = [1, 200, 79999, 80000, 80001]
        for (let k = 1; k <= 4; k++) {

            //段界線, 以及段界線加末尾字數(此處決定是否還有後續段)
            for (let c of [CHUNK * k, CHUNK * k + TAIL]) {
                ns.push(c - 2, c - 1, c, c + 1, c + 2)
            }
            ns.push(CHUNK * k + 2500)
        }
        assert.deepEqual(getFails(ns), [])
    })

    it('對照本身之前提: 各字數確有單段與多段, 且末段有止於末尾之前、之中、之後者', function() {
        let r = [80000, 80001, 149600, 154600, 154601].map((n) => split(makeText(n)).length)
        assert.deepEqual(r, [1, 2, 2, 2, 3])
    })

    it('內容本身含提示列之字樣者亦拼回原文', function() {
        let pads = [
            '[... truncated at char 74800 of 230000. Call snapshot with offset=74800 to see more. Pagination links below. ...]',
            '\n[... truncated at char 149600 of 230000. Call snapshot with offset=149600 to see more. Pagination links below. ...]\n',
        ]
        assert.deepEqual(pads.map((pad) => getFails([80001, 160000, 230000], pad)), [[], []])
    })

    it('提示列之字樣恰在段界線前後者亦拼回原文', function() {
        let n = 230000
        let mark = `\n[... truncated at char ${CHUNK} of ${n}. Call snapshot with offset=${CHUNK} to see more. Pagination links below. ...]\n`
        let base = makeText(n)
        let r = [CHUNK - mark.length, CHUNK - 1, CHUNK, n - TAIL, n - mark.length].map((i) => {
            let text = base.slice(0, i) + mark + base.slice(i + mark.length)
            return text.length === n && joinSnapshot(split(text)) === text
        })
        assert.deepEqual(r, [true, true, true, true, true])
    })

    it('非基本平面字元者亦拼回原文, 含段界線落在代理對之間者', function() {
        let r = [0, 1].map((shift) => {
            let text = 'x'.repeat(shift) + '😀𠮷'.repeat(50000)
            let code = text.charCodeAt(CHUNK)
            return [joinSnapshot(split(text)) === text, code >= 0xDC00 && code <= 0xDFFF]
        })
        assert.deepEqual(r, [[true, false], [true, true]])
    })

    it('全為相同字元或換行者亦拼回原文', function() {
        let r = ['a', '\n'].map((c) => joinSnapshot(split(c.repeat(200000))) === c.repeat(200000))
        assert.deepEqual(r, [true, true])
    })

    it('隨機總字數400種皆拼回原文', function() {

        //固定種子之線性同餘, 使每次之字數相同
        let seed = 1628
        let ns = []
        for (let i = 0; i < 400; i++) {
            seed = (seed * 1103515245 + 12345) % 2147483648
            ns.push(80001 + seed % 300000)
        }
        let whole = makeText(400000, '內容')
        let fails = ns.filter((n) => joinSnapshot(split(whole.slice(0, n))) !== whole.slice(0, n))
        assert.deepEqual([new Set(ns).size > 390, fails], [true, []])
    })

    it('拼回之長度不等於totalChars、或形式不符者回null', function() {
        let segs = split(makeText(230000))
        let change = (i, v) => segs.map((s, k) => k === i ? { ...s, ...v } : s)
        let r = {
            只有第一段: joinSnapshot(segs.slice(0, 1)),
            缺末段: joinSnapshot(segs.slice(0, -1)),
            缺中段: joinSnapshot([segs[0], segs[2], segs[3]]),
            中段重複: joinSnapshot([segs[0], segs[1], segs[1], segs[2], segs[3]]),
            總字數較大: joinSnapshot(segs.map((s) => ({ ...s, totalChars: 230001 }))),
            提示列之字樣不同: joinSnapshot(change(1, { snapshot: segs[1].snapshot.replace('Call snapshot', 'call snapshot') })),
            末段之末尾不同: joinSnapshot(change(3, { snapshot: segs[3].snapshot.slice(0, -1) + '?' })),
            末段之換行不是換行: joinSnapshot(change(3, { snapshot: segs[3].snapshot.slice(0, -TAIL - 1) + ' ' + segs[3].snapshot.slice(-TAIL) })),
            末段過短: joinSnapshot(change(3, { snapshot: '' })),
            第一段之nextOffset不同: joinSnapshot(change(0, { nextOffset: 74900 })),
            第一段未給nextOffset: joinSnapshot(change(0, { nextOffset: undefined })),
            中段之nextOffset不同: joinSnapshot(change(1, { nextOffset: 149700 })),
            中段自稱沒有後續: joinSnapshot(change(1, { hasMore: false })),
            末段自稱還有後續: joinSnapshot(change(3, { hasMore: true })),
        }
        assert.deepEqual(Object.entries(r).filter((v) => v[1] !== null).map((v) => v[0]), [])
    })

    it('末段內容與末尾重疊處不一致者回null(兩段取自不同內容)', function() {
        let n = 153000
        let segs = split(makeText(n))
        let others = split(makeText(n, '').replaceAll('p', 'q'))

        //末段內容止於末尾之中; 換成另一份內容之末段, 末尾仍為原本者
        let tail = segs[1].snapshot.slice(-TAIL)
        let mixed = { ...segs[1], snapshot: others[1].snapshot.slice(0, -TAIL) + tail }
        assert.deepEqual([joinSnapshot(segs) === makeText(n), joinSnapshot([segs[0], mixed])], [true, null])
    })

    it('不分段者: 字數不同於totalChars、或自稱已截短者回null; 未給totalChars者以全文論', function() {
        let one = split(makeText(3000))[0]
        let cut = split(makeText(100000))[0]
        let { hasMore, ...noFlag } = cut
        let r = {
            相符: joinSnapshot([one]) === one.snapshot,
            未給totalChars: joinSnapshot([{ snapshot: 'abc' }]),
            totalChars為null: joinSnapshot([{ snapshot: 'abc', totalChars: null }]),
            空內容: joinSnapshot([{ snapshot: '', truncated: false, totalChars: 0 }]),
            較大: joinSnapshot([{ ...one, totalChars: 9999 }]),
            較小: joinSnapshot([{ ...one, totalChars: 2999 }]),
            不是數字: joinSnapshot([{ ...one, totalChars: '3000' }]),
            自稱已截短而字數相符: joinSnapshot([{ ...one, truncated: true }]),
            截短者缺hasMore: joinSnapshot([noFlag]),
            截短者之hasMore為null: joinSnapshot([{ ...cut, hasMore: null }]),
            截短者之hasMore為false: joinSnapshot([{ ...cut, hasMore: false }]),
            截短者只剩字數可辨: joinSnapshot([{ snapshot: cut.snapshot, totalChars: cut.totalChars }]),
        }
        let rr = {
            相符: true,
            未給totalChars: 'abc',
            totalChars為null: 'abc',
            空內容: '',
            較大: null,
            較小: null,
            不是數字: null,
            自稱已截短而字數相符: null,
            截短者缺hasMore: null,
            截短者之hasMore為null: null,
            截短者之hasMore為false: null,
            截短者只剩字數可辨: null,
        }
        assert.deepEqual([hasMore, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, brief(v)]))], [true, rr])
    })

    it('字數相同而內容不同之兩次擷取混接者回null, 不論自第幾段起換', function() {
        let n = 230000
        let a = split(makeText(n))
        let b = split(makeText(n).replaceAll('p', 'q'))

        //全為同一字元者, 混接後之字數與末尾仍自相一致, 只有與第一段之末尾比對才看得出
        let c = split('a'.repeat(n))
        let d = split('b'.repeat(n))
        let r = []
        for (let k of [1, 2, 3]) {
            r.push(joinSnapshot([...a.slice(0, k), ...b.slice(k)]), joinSnapshot([...c.slice(0, k), ...d.slice(k)]))
        }
        assert.deepEqual([a.length, r.map(brief)], [4, [null, null, null, null, null, null]])
    })

    it('末段取自較後之位置而字數湊得出者回null(漏了中間一段而由重複之末尾補足)', function() {
        let text = 'a'.repeat(CHUNK) + 'b'.repeat(100) + 'c'.repeat(20100) + 'z'.repeat(TAIL)
        let [first, last] = split(text)
        assert.deepEqual([joinSnapshot([first, last]) === text, brief(joinSnapshot([first, toSeg(windowSnapshot(text, CHUNK + 100))]))], [true, null])
    })

    it('不是陣列、空陣列、任一段沒有snapshot字串者回null, 不拋錯', function() {
        let segs = split(makeText(100000))
        let bads = [
            undefined,
            null,
            {},
            'abc',
            [],
            [null],
            [{}],
            [{ snapshot: null, totalChars: 0 }],
            [{ snapshot: 123 }],
            [{ snapshot: ['a'], totalChars: 1 }],
            [segs[0], undefined],
            [segs[0], { ...segs[1], snapshot: null }],
        ]
        assert.deepEqual(bads.map((v) => brief(joinSnapshot(v))), bads.map(() => null))
    })

})
