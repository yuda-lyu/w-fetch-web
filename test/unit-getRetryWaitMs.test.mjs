import './tools/noDns.mjs'
import assert from 'assert'
import map from 'lodash-es/map.js'
import getRetryWaitMs, { readRetryDelays } from '../src/getRetryWaitMs.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'


describe('getRetryWaitMs', function() {

    it('依次數線性遞增, 上限15000', function() {
        let r = map([1, 2, 3, 4, 5, 6, 99], (v) => getRetryWaitMs(v))
        let rr = [3000, 6000, 9000, 12000, 15000, 15000, 15000]
        assert.strict.deepEqual(r, rr)
    })

    it('非正整數回傳初始等待毫秒', function() {

        //0須一併涵蓋: attempt由1起算, 0不在契約內, 不可回0否則退避失效
        let r = map([0, null, undefined, -1, 1.5, 'abc', {}], (v) => getRetryWaitMs(v))
        let rr = [3000, 3000, 3000, 3000, 3000, 3000, 3000]
        assert.strict.deepEqual(r, rr)
    })

    it('給定基數與上限者依其線性遞增; 基數大於上限者每次皆為上限', function() {
        let r = [
            map([1, 2, 3, 4], (v) => getRetryWaitMs(v, { baseDelayMs: 200, maxDelayMs: 500 })),
            map([1, 2], (v) => getRetryWaitMs(v, { baseDelayMs: 900, maxDelayMs: 500 })),
            map([1, 6], (v) => getRetryWaitMs(v, { baseDelayMs: 4000 })),
            map([1, 6], (v) => getRetryWaitMs(v, { maxDelayMs: 5000 })),
        ]
        let rr = [[200, 400, 500, 500], [500, 500], [4000, 15000], [3000, 5000]]
        assert.strict.deepEqual(r, rr)
    })

    it('readRetryDelays: 未給或非正整數者為3000與15000', function() {
        let r = map([undefined, {}, { baseDelayMs: 1, maxDelayMs: 2 }, { baseDelayMs: 0, maxDelayMs: -1 }, { baseDelayMs: 1.5, maxDelayMs: 'x' }], (v) => readRetryDelays(v))
        let def = { baseDelayMs: 3000, maxDelayMs: 15000 }
        let rr = [def, def, { baseDelayMs: 1, maxDelayMs: 2 }, def, def]
        assert.strict.deepEqual(r, rr)
    })

    //被替身取代之部分: curl行程(opt._execCurl); 其餘三個抓取器之接線見unit-playwrightWiring與api-camofoxAttempt
    it('fetchWebByCurl: 重試之等待依opt.baseDelayMs與opt.maxDelayMs', async function() {
        let write = process.stderr.write
        let out = ''
        process.stderr.write = (s) => {
            out += String(s)
            return true
        }
        let t
        try {
            t = await fetchWebByCurl('http://127.0.0.1/x', {
                maxRetries: 3,
                baseDelayMs: 10,
                maxDelayMs: 25,
                _execCurl: async () => {
                    throw new Error('conn')
                },
            })
        }
        finally {
            process.stderr.write = write
        }
        let r = [t.attempts, [...out.matchAll(/等 (\d+)ms/g)].map((m) => Number(m[1]))]
        let rr = [4, [10, 20, 25]]
        assert.strict.deepEqual(r, rr)
    })

})
