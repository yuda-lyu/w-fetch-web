import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { isValidAdapter, meetsMinContent, normalizeParsed } from '../src/adapterContract.mjs'
import * as contract from '../src/adapterContract.mjs'
import { throwingGetter, flipGetter, countingGetter } from './tools/hostile.mjs'


//adapter契約之單元測試。
//端對端行為另見 api-adapterContract.test.mjs(R01-R07回歸), 該檔由fetchWeb驅動;
//本檔直接測契約模組本身, 並守住「契約只有一處實作」


describe('isValidAdapter', function() {

    it('形狀完整者為合法', function() {
        let r = [
            isValidAdapter({ id: 'a', match: /x/, parse: () => ({}) }),
            isValidAdapter({ id: 'a', match: () => true, parse: async () => ({}) }),
        ]
        let rr = [true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('非物件、缺id、match型別不符、缺parse皆為不合法', function() {
        let r = [
            isValidAdapter(null),
            isValidAdapter('x'),
            isValidAdapter({ match: /x/, parse: () => ({}) }),
            isValidAdapter({ id: '', match: /x/, parse: () => ({}) }),
            isValidAdapter({ id: 'a', match: 'x', parse: () => ({}) }),
            isValidAdapter({ id: 'a', match: /x/ }),
            isValidAdapter({ id: 'a', match: /x/, parse: 'f' }),
        ]
        let rr = [false, false, false, false, false, false, false]
        assert.strict.deepEqual(r, rr)
    })

})


describe('meetsMinContent', function() {

    it('門檻為50字, 邊界為達標', function() {
        let r = [
            meetsMinContent('x'.repeat(49)),
            meetsMinContent('x'.repeat(50)),
            meetsMinContent(''),
        ]
        let rr = [false, true, false]
        assert.strict.deepEqual(r, rr)
    })

})


describe('normalizeParsed', function() {

    let ok = 'x'.repeat(60)

    it('非物件回parse-error', function() {
        let r = [normalizeParsed(null, 'p ').reason, normalizeParsed('x', 'p ').reason]
        let rr = ['parse-error', 'parse-error']
        assert.strict.deepEqual(r, rr)
    })

    it('success非嚴格布林一律回parse-error', function() {
        let r = ['true', 1, 'false', 0, null, undefined, {}].map((v) => {
            return normalizeParsed({ success: v, content: ok }, 'p ').reason
        })
        let rr = Array(7).fill('parse-error')
        assert.strict.deepEqual(r, rr)
    })

    it('各失敗路徑回完整形狀{success:false,reason,message}(JSDoc所載之內部結構; 訊息為固定字樣)', function() {
        let r = [
            normalizeParsed(null, 'p '),
            normalizeParsed({ success: 'true', content: ok }, 'p '),
            normalizeParsed({ success: true, content: 'x'.repeat(49) }, 'p '),
        ]
        let rr = [
            { success: false, reason: 'parse-error', message: 'p returned invalid result' },
            { success: false, reason: 'parse-error', message: 'p returned non-boolean success' },
            { success: false, reason: 'empty-content', message: 'p content too short (49 chars)' },
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('失敗時保留adapter自述之reason與message', function() {
        let t = normalizeParsed({ success: false, reason: 'paywall', message: '需訂閱' }, 'p ')
        let r = [t.success, t.reason, t.message]
        let rr = [false, 'paywall', '需訂閱']
        assert.strict.deepEqual(r, rr)
    })

    it('失敗但未自述時給預設reason', function() {
        let t = normalizeParsed({ success: false }, 'p ')
        let r = [t.reason, t.message]
        let rr = ['adapter-parse-failed', 'p parse failed']
        assert.strict.deepEqual(r, rr)
    })

    it('內容未達門檻時回empty-content', function() {
        let r = [
            normalizeParsed({ success: true, content: 'x'.repeat(49) }, 'p ').reason,
            normalizeParsed({ success: true }, 'p ').reason,
        ]
        let rr = ['empty-content', 'empty-content']
        assert.strict.deepEqual(r, rr)
    })

    it('成功時只投影白名單四欄, 保留欄位一律不採用', function() {
        let t = normalizeParsed({
            success: true,
            title: 't',
            content: ok,
            contentLength: 99999,
            html: '<p>x</p>',
            method: 'hacked',
            snapshot: 's',
        }, 'p ')
        let r = [Object.keys(t).sort(), t.contentLength]
        let rr = [['content', 'contentLength', 'success', 'title'], ok.length]
        assert.strict.deepEqual(r, rr)
    })

    it('title非字串時取空字串', function() {
        let r = normalizeParsed({ success: true, title: 123, content: ok }, 'p ').title
        let rr = ''
        assert.strict.deepEqual(r, rr)
    })

})


//以下為「讀取契約」之測試(使用端物件之欄位於契約模組讀一次成快照, 下游只讀快照)。
//新增之匯出一律經命名空間contract取用: 修前版無此匯出時, 各案成為斷言失敗而非整檔載入失敗。
//註: 欄位為取值器者, 斷言只比對契約模組回傳之一般物件, 不把使用端物件放進斷言之實際值(其可能不可讀)

//最小合法條目之工廠(每案各自建立, 不共用以免互相改寫)
let mkEntry = (extra = {}) => ({ id: 'a', match: /x/, parse: () => 'P', ...extra })


describe('adapter讀取契約: 新增之匯出', function() {

    it('adapterReadMessage、readAdapter、readAdapterFlags、readAdapterList皆為函數匯出', function() {
        let r = ['adapterReadMessage', 'readAdapter', 'readAdapterFlags', 'readAdapterList'].map((k) => typeof contract[k])
        let rr = ['function', 'function', 'function', 'function']
        assert.strict.deepEqual(r, rr)
    })

})


describe('adapterReadMessage', function() {

    it('未給索引: 整個opt.adapters讀不到', function() {
        let r = contract.adapterReadMessage()
        let rr = 'invalid opt.adapters: must be a readable array'
        assert.strict.deepEqual(r, rr)
    })

    it('給索引與欄位名: 指出opt.adapters[i].key, 索引0不被當成未給', function() {
        let r = [contract.adapterReadMessage(0, 'id'), contract.adapterReadMessage(2, 'match')]
        let rr = [
            'invalid opt.adapters[0].id: must be a readable value',
            'invalid opt.adapters[2].match: must be a readable value',
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('欄位名為空: 整個條目讀不到, 訊息不帶.key', function() {
        let r = contract.adapterReadMessage(3, '')
        let rr = 'invalid opt.adapters[3]: must be a readable value'
        assert.strict.deepEqual(r, rr)
    })

})


describe('readAdapter', function() {

    it('合法條目回ok, 快照只含id、match、parse、fetch四欄', function() {
        let t = contract.readAdapter(mkEntry())
        let r = [t.type, Object.keys(t.adapter).sort(), t.adapter.id]
        let rr = ['ok', ['fetch', 'id', 'match', 'parse'], 'a']
        assert.strict.deepEqual(r, rr)
    })

    it('RegExp之match保留原實例, 函數之match改為包裝函數且回傳值相同', function() {
        let re = /x/
        let f = (u) => 'M:' + u
        let a = contract.readAdapter(mkEntry({ match: re })).adapter
        let b = contract.readAdapter(mkEntry({ match: f })).adapter
        let r = [a.match === re, b.match === f, b.match('u')]
        let rr = [true, false, 'M:u']
        assert.strict.deepEqual(r, rr)
    })

    it('只給fetch(無parse)亦合法, 未給之函數欄為undefined', function() {
        let t = contract.readAdapter({ id: 'a', match: /x/, fetch: () => 'F' })
        let r = [t.type, t.adapter.parse, t.adapter.fetch()]
        let rr = ['ok', undefined, 'F']
        assert.strict.deepEqual(r, rr)
    })

    it('不合法者回invalid: 非物件(含undefined, 即陣列空洞與越界索引所得之值)、缺id、match型別不符、parse與fetch皆缺', function() {
        let r = [
            null,
            undefined,
            'x',
            123,
            { match: /x/, parse: () => 1 },
            { id: '', match: /x/, parse: () => 1 },
            { id: 123, match: /x/, parse: () => 1 },
            { id: 'a', parse: () => 1 },
            { id: 'a', match: 'x', parse: () => 1 },
            { id: 'a', match: /x/ },
            { id: 'a', match: /x/, parse: 'f', fetch: 1 },
        ].map((v) => contract.readAdapter(v))
        let rr = Array(11).fill({ type: 'invalid' })
        assert.strict.deepEqual(r, rr)
    })

    for (let key of ['id', 'match', 'parse', 'fetch']) {
        it(`${key}之取值器拋錯: 回unreadable並指出欄位名, 不拋錯`, function() {

            //parse與fetch其一拋錯時, 另一個維持合法, 以排除「因缺欄而invalid」之解釋
            let e = throwingGetter({ id: 'a', match: /x/, parse: () => 1, fetch: () => 2 }, key)
            let t = null
            let thrown = false
            try {
                t = contract.readAdapter(e)
            }
            catch {
                thrown = true
            }
            assert.ok(!thrown, 'readAdapter threw')
            let r = [t.type, t.key]
            let rr = ['unreadable', key]
            assert.strict.deepEqual(r, rr)
        })
    }

    it('讀取有短路: id已不合法時不再讀match(其取值器不被觸發)', function() {
        let { obj, count } = countingGetter({ id: '', parse: () => 1 }, 'match', /x/)
        let t = contract.readAdapter(obj)
        let r = [t, count()]
        let rr = [{ type: 'invalid' }, 0]
        assert.strict.deepEqual(r, rr)
    })

    it('各欄恰讀一次(檢查之值即使用之值)', function() {
        let e = {}
        let cs = ['id', 'match', 'parse', 'fetch'].map((k) => {
            let v = { id: 'a', match: /x/, parse: () => 1, fetch: () => 2 }[k]
            return countingGetter(e, k, v).count
        })
        contract.readAdapter(e)
        let r = cs.map((c) => c())
        let rr = [1, 1, 1, 1]
        assert.strict.deepEqual(r, rr)
    })

    it('取值器第二次讀取會變(拋錯)者: 快照取第一次之值, 不受影響', function() {
        let e = flipGetter(mkEntry(), 'id', 'first', () => {
            throw new Error('second read')
        })
        let t = contract.readAdapter(e)
        let r = [t.type, t.adapter.id]
        let rr = ['ok', 'first']
        assert.strict.deepEqual(r, rr)
    })

    it('快照不隨使用端物件其後之改寫而變(欄位與函數欄皆是)', function() {
        let e = mkEntry({ id: 'old', parse: () => 'old-parse' })
        let s = contract.readAdapter(e).adapter
        e.id = 'new'
        e.parse = () => 'new-parse'
        let r = [s.id, s.parse()]
        let rr = ['old', 'old-parse']
        assert.strict.deepEqual(r, rr)
    })

    it('函數欄之包裝以使用端原物件為this, 並轉傳引數與回傳值(物件字面量)', function() {
        let e = {
            id: 'lit',
            tag: 'T',
            pat: /abc/,
            match(u) {
                return this.pat.test(u)
            },
            parse(...args) {
                return [this.tag, ...args]
            },
            fetch() {
                return this.tag
            },
        }
        let s = contract.readAdapter(e).adapter
        let r = [s.match('xabcx'), s.match('zzz'), s.parse(1, 2), s.fetch()]
        let rr = [true, false, ['T', 1, 2], 'T']
        assert.strict.deepEqual(r, rr)
    })

    it('函數欄之包裝以原物件為this(類別實例, 含私有欄位與私有方法)', function() {
        class Ad {
            #tag = 'P'
            id = 'cls'
            #inner() {
                return this.#tag + '!'
            }

            match() {
                return this.#inner() === 'P!'
            }

            parse() {
                return this.#tag
            }
        }
        let s = contract.readAdapter(new Ad()).adapter
        let r = [s.match(), s.parse()]
        let rr = [true, 'P']
        assert.strict.deepEqual(r, rr)
    })

})


describe('readAdapterFlags', function() {

    it('回傳併入inspect與fallback之新快照, 不改寫傳入之快照', function() {
        let e = mkEntry({ inspect: false, fallback: false })
        let s = contract.readAdapter(e).adapter
        let t = contract.readAdapterFlags(e, s)
        let r = [t.type, t.adapter.inspect, t.adapter.fallback, t.adapter !== s, 'inspect' in s, 'fallback' in s]
        let rr = ['ok', false, false, true, false, false]
        assert.strict.deepEqual(r, rr)
    })

    it('保留傳入快照之id、match、parse、fetch(同一引用)', function() {
        let e = mkEntry({ fetch: () => 'F' })
        let s = contract.readAdapter(e).adapter
        let a = contract.readAdapterFlags(e, s).adapter
        let r = [a.id === s.id, a.match === s.match, a.parse === s.parse, a.fetch === s.fetch]
        let rr = [true, true, true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('旗標值原樣保留不正規化(嚴格判定由wantsInspect與wantsFallback負責), 未給者為undefined', function() {
        let e1 = mkEntry({ inspect: 0, fallback: 'false' })
        let e2 = mkEntry()
        let a1 = contract.readAdapterFlags(e1, contract.readAdapter(e1).adapter).adapter
        let a2 = contract.readAdapterFlags(e2, contract.readAdapter(e2).adapter).adapter
        let r = [a1.inspect, a1.fallback, a2.inspect, a2.fallback]
        let rr = [0, 'false', undefined, undefined]
        assert.strict.deepEqual(r, rr)
    })

    for (let key of ['inspect', 'fallback']) {
        it(`${key}之取值器拋錯: 回unreadable並指出欄位名, 不拋錯`, function() {
            let e = throwingGetter(mkEntry(), key)
            let s = contract.readAdapter(e).adapter
            let t = null
            let thrown = false
            try {
                t = contract.readAdapterFlags(e, s)
            }
            catch {
                thrown = true
            }
            assert.ok(!thrown, 'readAdapterFlags threw')
            let r = [t.type, t.key]
            let rr = ['unreadable', key]
            assert.strict.deepEqual(r, rr)
        })
    }

    it('readAdapter本身不讀inspect與fallback(只在命中後才讀)', function() {
        let e = mkEntry()
        let ci = countingGetter(e, 'inspect', false)
        let cf = countingGetter(e, 'fallback', false)
        contract.readAdapter(e)
        let r = [ci.count(), cf.count()]
        let rr = [0, 0]
        assert.strict.deepEqual(r, rr)
    })

    it('inspect與fallback各恰讀一次', function() {
        let e = mkEntry()
        let ci = countingGetter(e, 'inspect', false)
        let cf = countingGetter(e, 'fallback', false)
        contract.readAdapterFlags(e, contract.readAdapter(e).adapter)
        let r = [ci.count(), cf.count()]
        let rr = [1, 1]
        assert.strict.deepEqual(r, rr)
    })

})


describe('readAdapterList', function() {

    it('陣列回新建之一般陣列複本, 其後對原陣列之改動不影響複本', function() {
        let a = mkEntry()
        let src = [a, 1]
        let t = contract.readAdapterList(src)
        src.push('late')
        src[0] = null
        let r = [t.type, t.list.length, t.list[0] === a, t.list !== src]
        let rr = ['ok', 2, true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('非陣列視為空陣列(ok)', function() {
        let r = [null, undefined, 'abc', 5, { 0: mkEntry(), length: 1 }].map((v) => contract.readAdapterList(v))
        let rr = Array(5).fill({ type: 'ok', list: [] })
        assert.strict.deepEqual(r, rr)
    })

    it('索引取值器拋錯: 回unreadable而非視為空陣列', function() {
        let src = [mkEntry(), mkEntry()]
        throwingGetter(src, '1')
        let r = contract.readAdapterList(src)
        let rr = { type: 'unreadable' }
        assert.strict.deepEqual(r, rr)
    })

    it('疊代器拋錯: 回unreadable', function() {
        let src = [mkEntry()]
        src[Symbol.iterator] = function() {
            throw new Error('iter')
        }
        let r = contract.readAdapterList(src)
        let rr = { type: 'unreadable' }
        assert.strict.deepEqual(r, rr)
    })

    it('Proxy陣列之length取值拋錯: 回unreadable', function() {
        let src = new Proxy([mkEntry()], {
            get(target, prop, receiver) {
                if (prop === 'length') {
                    throw new Error('len')
                }
                return Reflect.get(target, prop, receiver)
            },
        })
        let r = contract.readAdapterList(src)
        let rr = { type: 'unreadable' }
        assert.strict.deepEqual(r, rr)
    })

    it('已撤銷之Proxy(Array.isArray本身即拋錯): 回unreadable, 不拋錯', function() {
        let { proxy, revoke } = Proxy.revocable([mkEntry()], {})
        revoke()
        let t = null
        let thrown = false
        try {
            t = contract.readAdapterList(proxy)
        }
        catch {
            thrown = true
        }
        assert.ok(!thrown, 'readAdapterList threw')
        let r = t
        let rr = { type: 'unreadable' }
        assert.strict.deepEqual(r, rr)
    })

})


describe('isValidAdapter: 欄位讀取拋錯', function() {

    for (let key of ['id', 'match', 'parse', 'fetch']) {
        it(`${key}之取值器拋錯: 回false, 不拋錯`, function() {
            let e = throwingGetter({ id: 'a', match: /x/, parse: () => 1, fetch: () => 2 }, key)
            let v = null
            let thrown = false
            try {
                v = isValidAdapter(e)
            }
            catch {
                thrown = true
            }
            assert.ok(!thrown, 'isValidAdapter threw')
            assert.ok(v === false, 'isValidAdapter returned non-false')
        })
    }

    it('回傳型別仍為布林(簽章不變): 合法true、不合法false', function() {
        let r = [isValidAdapter(mkEntry()), isValidAdapter({ id: 'a' })]
        let rr = [true, false]
        assert.strict.deepEqual(r, rr)
    })

})


describe('normalizeParsed: 欄位只讀一次且納入錯誤邊界', function() {

    let ok = 'x'.repeat(60)
    let unreadable = { success: false, reason: 'parse-error', message: 'p returned unreadable result' }

    for (let key of ['success', 'content', 'title']) {
        it(`成功路徑之${key}取值器拋錯: 回parse-error與固定詞彙`, function() {
            let p = throwingGetter({ success: true, title: 't', content: ok }, key)
            let r = normalizeParsed(p, 'p ')
            let rr = unreadable
            assert.strict.deepEqual(r, rr)
        })
    }

    for (let key of ['reason', 'message']) {
        it(`失敗路徑之${key}取值器拋錯: 回parse-error與固定詞彙`, function() {
            let p = throwingGetter({ success: false, reason: 'r', message: 'm' }, key)
            let r = normalizeParsed(p, 'p ')
            let rr = unreadable
            assert.strict.deepEqual(r, rr)
        })
    }

    it('固定詞彙不附取值器之錯誤文字', function() {
        let p = throwingGetter({ success: true, content: ok }, 'content')
        let r = normalizeParsed(p, 'p ').message.includes('boom')
        let rr = false
        assert.strict.deepEqual(r, rr)
    })

    it('success只讀一次: 第二次讀取會拋錯者仍依第一次之true判為成功', function() {
        let p = flipGetter({ title: 't', content: ok }, 'success', true, () => {
            throw new Error('second read')
        })
        let t = normalizeParsed(p, 'p ')
        let r = [t.success, t.title, t.contentLength]
        let rr = [true, 't', ok.length]
        assert.strict.deepEqual(r, rr)
    })

    it('成功路徑各欄恰讀一次(success、content、title), 且不讀失敗路徑之reason與message', function() {
        let p = {}
        let cs = {
            success: countingGetter(p, 'success', true),
            content: countingGetter(p, 'content', ok),
            title: countingGetter(p, 'title', 't'),
            reason: countingGetter(p, 'reason', 'r'),
            message: countingGetter(p, 'message', 'm'),
        }
        normalizeParsed(p, 'p ')
        let r = Object.keys(cs).map((k) => cs[k].count())
        let rr = [1, 1, 1, 0, 0]
        assert.strict.deepEqual(r, rr)
    })

    it('失敗路徑各欄恰讀一次(success、reason、message), 且不讀content與title', function() {
        let p = {}
        let cs = {
            success: countingGetter(p, 'success', false),
            reason: countingGetter(p, 'reason', 'r'),
            message: countingGetter(p, 'message', 'm'),
            content: countingGetter(p, 'content', ok),
            title: countingGetter(p, 'title', 't'),
        }
        normalizeParsed(p, 'p ')
        let r = Object.keys(cs).map((k) => cs[k].count())
        let rr = [1, 1, 1, 0, 0]
        assert.strict.deepEqual(r, rr)
    })

    it('reason與message為Symbol等非字串: 退回預設, 不拋錯', function() {
        let t = normalizeParsed({ success: false, reason: Symbol('r'), message: Symbol('m') }, 'p ')
        let r = [t.reason, t.message]
        let rr = ['adapter-parse-failed', 'p parse failed']
        assert.strict.deepEqual(r, rr)
    })

    it('已撤銷之Proxy作為回傳值: 不拋錯, 回parse-error', function() {
        let { proxy, revoke } = Proxy.revocable({ success: true, content: ok }, {})
        revoke()
        let t = null
        let thrown = false
        try {
            t = normalizeParsed(proxy, 'p ')
        }
        catch {
            thrown = true
        }
        assert.ok(!thrown, 'normalizeParsed threw')
        assert.ok(t.success === false && t.reason === 'parse-error', 'normalizeParsed returned non parse-error')
    })

})


describe('契約之單一擁有者', function() {

    it('src內不得有第二處最低字數門檻比較', function() {

        //MIN_CONTENT只應被adapterContract消費; 其餘檔案一律呼叫meetsMinContent,
        //否則adapter路徑與Readability路徑會各自演化而分歧。
        //整行註解不計(與unit-reasons同一理由: 假陽性會逼人改寫註解去閃避守門, 等於讓守門壓抑說明)——
        //此前連註解一起比對, 再以檔名豁免inspectHtml, 是同一問題的個案處置; 本輪即因一句註解提及該名而紅
        let codeOf = (t) => t.split('\n').filter((line) => {
            let s = line.trim()
            return !s.startsWith('//') && !s.startsWith('*')
        }).join('\n')
        let hits = fs.readdirSync('src')
            .filter((v) => v.endsWith('.mjs') && v !== 'adapterContract.mjs' && v !== 'constants.mjs')
            .filter((v) => codeOf(fs.readFileSync(path.join('src', v), 'utf8')).includes('MIN_CONTENT'))
        let r = hits
        let rr = []
        assert.strict.deepEqual(r, rr)
    })

    it('src內不得有第二處adapter形狀檢核', function() {

        //以「檢核adapter.id或adapter.parse之型別」為特徵——那是輸入契約專屬之動作。
        //注意findAdapter仍有instanceof RegExp, 但那是**分派**(決定走RegExp或函數比對路徑),
        //不是檢核, 故不以該字串為判準
        let hits = fs.readdirSync('src')
            .filter((v) => v.endsWith('.mjs') && v !== 'adapterContract.mjs')
            .filter((v) => {
                let t = fs.readFileSync(path.join('src', v), 'utf8')
                return t.includes('isestr(adapter.id)') || t.includes('isfun(adapter.parse)')
            })
        let r = hits
        let rr = []
        assert.strict.deepEqual(r, rr)
    })

})
