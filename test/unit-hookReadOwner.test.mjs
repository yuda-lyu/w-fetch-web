import assert from 'assert'
import fs from 'fs'
import path from 'path'


//規則R-HOOK-READ之守門測試: 使用端掛點物件(adapter、判識器、抓取器與parse之回傳值)之欄位與陣列,
//只在契約模組(adapterContract、detectorContract、fetchContract)讀取, 下游只讀其回傳之快照。
//行為面(讀取拋錯不reject、各欄只讀一次、this保持)由unit-hookNoReject與各契約之單元測試負責;
//本檔守「結構」: 有人在下游新增一處直接讀使用端陣列、或繞過契約模組之呼叫時, 即使行為測試因取值器
//不在其輸入內而全綠, 本檔亦轉紅。
//
//掃描器: 專案無直接相依之JS解析器, 依skill role-coder-for-test §11.1之替代條件, 改為
//「去除註解後以識別字／字面值比對」。已知盲點(寫在此而非靜默忽略):
//  一、以字串拼接組出之識別字(如 'is' + 'ValidAdapter') 比對不到
//  二、字串內出現之同名識別字會被計入(偏向多報, 不會漏報)
//  三、含引號字元之正規式字面值(如 /['"]/ ) 會使去註解狀態機誤判字串區間; 以下「已知正例」之各項
//      固定釘住, 掃描器誤判時它們會先轉紅
//盲點寫法各有一個自測案(見「掃描器自測」)


//去除註解: 狀態機, 保留字串與模板字串內之 // 與 /* (如網址)
function stripComments(t) {
    let out = ''
    let i = 0
    let n = t.length
    let q = ''
    while (i < n) {
        let c = t[i]
        let d = t[i + 1]
        if (q) {
            out += c
            if (c === '\\') {
                out += d === undefined ? '' : d
                i += 2
                continue
            }
            if (c === q) {
                q = ''
            }
            i += 1
            continue
        }
        if (c === '/' && d === '/') {
            while (i < n && t[i] !== '\n') {
                i += 1
            }
            continue
        }
        if (c === '/' && d === '*') {
            let e = t.indexOf('*/', i + 2)
            i = e < 0 ? n : e + 2
            out += ' '
            continue
        }
        if (c === '\'' || c === '"' || c === '`') {
            q = c
        }
        out += c
        i += 1
    }
    return out
}


//計數: re須帶g旗標
let count = (code, re) => (code.match(re) || []).length


let SRC_DIR = 'src'
let code = {}


describe('R-HOOK-READ: 掛點物件只在契約模組讀取', function() {

    before(function() {
        for (let fn of fs.readdirSync(SRC_DIR).filter((v) => v.endsWith('.mjs'))) {
            code[fn] = stripComments(fs.readFileSync(path.join(SRC_DIR, fn), 'utf8'))
        }
    })

    describe('已知正例(掃描範圍與掃描器本身有效)', function() {

        it('src內之模組檔數合理, 且各契約模組與下游之已知寫法掃得到', function() {
            let r = [
                Object.keys(code).length >= 30,
                count(code['fetchWeb.mjs'], /\breadAdapterList\(/g) >= 1,
                count(code['findAdapter.mjs'], /\breadAdapter\(/g) >= 1,
                count(code['inspectHtml.mjs'], /\breadDetectors\(/g) >= 1,
                count(code['runPlan.mjs'], /\brunFetchSafely\(/g) >= 1,
                count(code['parseArticle.mjs'], /\bnormalizeParsed\(/g) >= 1,
            ]
            let rr = [true, true, true, true, true, true]
            assert.strict.deepEqual(r, rr)
        })

        it('註解內之寫法不被計入(去註解有效): adapterContract檔頭提及isValidAdapter之說明不在其程式碼之外', function() {

            //adapterContract檔頭註解寫了「由isValidAdapter把關」, 去註解後其識別字只剩函數定義與匯出各一
            let r = count(code['adapterContract.mjs'], /\bisValidAdapter\b/g)
            let rr = 2
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('規則一: 使用端陣列選項只在擁有者讀取, 且一律交契約模組', function() {

        it("選項鍵'adapters'、'detectors'之讀取站點全集(檔 → 次數)", function() {
            let r = {}
            for (let [fn, c] of Object.entries(code)) {
                let a = count(c, /['"`]adapters['"`]/g)
                let d = count(c, /['"`]detectors['"`]/g)
                if (a + d > 0) {
                    r[fn] = { adapters: a, detectors: d }
                }
            }

            //fetchWeb: 讀adapters後交readAdapterList; inspectHtml: 讀detectors後交readDetectors;
            //runPlan: 只把detectors原樣轉交inspectHtml(該處不讀其欄位)
            let rr = {
                'fetchWeb.mjs': { adapters: 1, detectors: 0 },
                'inspectHtml.mjs': { adapters: 0, detectors: 1 },
                'runPlan.mjs': { adapters: 0, detectors: 1 },
            }
            assert.strict.deepEqual(r, rr)
        })

        it('fetchWeb: 讀得之使用端陣列只交給readAdapterList, 不另行展開或索引', function() {
            let c = code['fetchWeb.mjs']
            let r = [
                count(c, /\breadAdapterList\(optAdapters\)/g),
                count(c, /\boptAdapters\s*(\[|\.)|\bof\s+optAdapters\b|\.\.\.\s*optAdapters\b/g),
            ]
            let rr = [1, 0]
            assert.strict.deepEqual(r, rr)
        })

        it('findAdapter: 陣列只經readAdapterList讀成複本, 不直接索引、展開或遍歷傳入之adapters', function() {
            let c = code['findAdapter.mjs']
            let r = [
                count(c, /\breadAdapterList\(adapters\)/g),
                count(c, /\badapters\s*(\[|\.)|\b(of|in)\s+adapters\b|\.\.\.\s*adapters\b/g),
            ]
            let rr = [1, 0]
            assert.strict.deepEqual(r, rr)
        })

        it('inspectHtml: 使用端判識器陣列讀出後立即交readDetectors', function() {
            let r = count(code['inspectHtml.mjs'], /\breadDetectors\(getOptArr\(opt, 'detectors', \[\]\)\)/g)
            let rr = 1
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('規則二: 下游不使用「先檢核、各處再讀」之舊寫法', function() {

        it('isValidAdapter、isValidDetector、normalizeDetector、isearr只出現在其定義模組', function() {

            //這三個檢核函數保留為對外API(其他套件匯入); 下游模組若再呼叫它們, 即回到
            //「檢查之值與使用之值分兩次讀取」之舊形狀。isearr則是會吞讀取錯誤回false之舊陣列檢查
            let owners = { 'adapterContract.mjs': true, 'detectorContract.mjs': true }
            let r = Object.keys(code).filter((fn) => !owners[fn] && /\b(isValidAdapter|isValidDetector|normalizeDetector|isearr)\b/.test(code[fn]))
            let rr = []
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('規則三: 掛點之呼叫與回傳值一律經契約模組', function() {

        it('runPlan: 抓取函數(adapter.fetch與內建抓取器)各只經runFetchSafely呼叫一次, 無其他直接呼叫', function() {
            let c = code['runPlan.mjs']
            let r = [
                count(c, /\brunFetchSafely\(/g),
                count(c, /\.fetch\(/g),
            ]

            //兩處runFetchSafely: adapter階與內建四階; .fetch( 只有包在runFetchSafely內之 ad.fetch
            let rr = [2, 1]
            assert.strict.deepEqual(r, rr)
        })

        it('parseArticle: adapter.parse只呼叫一次, 回傳值只交normalizeParsed, 不直接讀其欄位', function() {
            let c = code['parseArticle.mjs']
            let r = [
                count(c, /\badapter\.parse\(/g),
                count(c, /\bnormalizeParsed\(parsed, pre\)/g),
                count(c, /\bparsed\s*(\?\.|\.|\[)/g),
            ]
            let rr = [1, 1, 0]
            assert.strict.deepEqual(r, rr)
        })

    })

    describe('規則四: findAdapter之命中結果只含快照', function() {

        it('hit回傳之adapter為readAdapterFlags之快照, 非使用端原條目', function() {
            let c = code['findAdapter.mjs']
            let r = [
                count(c, /type: 'hit', adapter: f\.adapter,/g),
                count(c, /\badapter:\s*(entry|rl\.list\[i\])\b/g),
                count(c, /\breadAdapterFlags\(entry, adapter\)/g),
            ]
            let rr = [1, 0, 1]
            assert.strict.deepEqual(r, rr)
        })

    })

})


describe('R-HOOK-READ掃描器自測(盲點寫法各有正例)', function() {

    it('去註解: 整行、行尾、區塊(跨行)註解皆去除', function() {
        let t = '//整行 isValidAdapter\nlet a = 1 //行尾 isValidAdapter\n/* 區塊\n isValidAdapter */ let b = 2\n'
        let r = /isValidAdapter/.test(stripComments(t))
        let rr = false
        assert.strict.deepEqual(r, rr)
    })

    it('去註解: 字串內之//與/*保留(網址不被當成註解), 其後之程式碼仍保留', function() {
        let t = 'let u = \'https://a.com/x\'; let s = "/* not comment */"; isValidAdapter(u)\n'
        let c = stripComments(t)
        let r = [c.includes('https://a.com/x'), c.includes('/* not comment */'), /isValidAdapter\(/.test(c)]
        let rr = [true, true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('去註解: 註解內之單引號不開啟字串區間(中文註解常含撇號)', function() {
        let t = '//don\'t isValidAdapter\nisValidDetector(x)\n'
        let c = stripComments(t)
        let r = [/isValidAdapter/.test(c), /isValidDetector\(x\)/.test(c)]
        let rr = [false, true]
        assert.strict.deepEqual(r, rr)
    })

    it('去註解: 模板字串內之//保留, 跳脫之引號不結束字串', function() {
        let t = 'let a = `x // y`; let b = \'it\\\'s // z\'; isearr(a)\n'
        let c = stripComments(t)
        let r = [c.includes('x // y'), c.includes('it\\\'s // z'), /isearr\(a\)/.test(c)]
        let rr = [true, true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('識別字掃描: 別名宣告(let g = isValidAdapter)亦被抓到, 偏向多報', function() {
        let c = stripComments('let g = isValidAdapter\n')
        let r = /\b(isValidAdapter|isValidDetector|normalizeDetector|isearr)\b/.test(c)
        let rr = true
        assert.strict.deepEqual(r, rr)
    })

    it('識別字掃描: 中括號字串存取(x[\'isValidAdapter\'])亦被抓到', function() {
        let c = stripComments('let g = x[\'isValidAdapter\']\n')
        let r = /\b(isValidAdapter|isValidDetector|normalizeDetector|isearr)\b/.test(c)
        let rr = true
        assert.strict.deepEqual(r, rr)
    })

    it('陣列直接展開或索引: 規則一之正規式抓得到 ...optAdapters、optAdapters[0]、optAdapters.map', function() {
        let re = /\boptAdapters\s*(\[|\.)|\bof\s+optAdapters\b|\.\.\.\s*optAdapters\b/g
        let r = ['[...optAdapters]', 'optAdapters[0]', 'optAdapters.map(f)', 'for (let a of optAdapters) {}'].map((v) => count(v, re))
        let rr = [1, 1, 1, 1]
        assert.strict.deepEqual(r, rr)
    })

    it('陣列直接展開或索引: 傳入函數呼叫readAdapterList(optAdapters)不被誤抓', function() {
        let re = /\boptAdapters\s*(\[|\.)|\bof\s+optAdapters\b|\.\.\.\s*optAdapters\b/g
        let r = count('let readList = readAdapterList(optAdapters)', re)
        let rr = 0
        assert.strict.deepEqual(r, rr)
    })

    it('回傳值直接讀欄位: parsed.success、parsed?.content、parsed[\'x\']皆被抓到, normalizeParsed(parsed, pre)不被誤抓', function() {
        let re = /\bparsed\s*(\?\.|\.|\[)/g
        let r = ['parsed.success', 'parsed?.content', 'parsed[\'x\']', 'return normalizeParsed(parsed, pre)'].map((v) => count(v, re))
        let rr = [1, 1, 1, 0]
        assert.strict.deepEqual(r, rr)
    })

})
