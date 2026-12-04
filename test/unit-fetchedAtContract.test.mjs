import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import fetchWeb from '../src/fetchWeb.mjs'
import './tools/noBrowser.mjs'
import fetchWebByCurl from '../src/fetchWebByCurl.mjs'
import fetchWebByCamofox from '../src/fetchWebByCamofox.mjs'
import fetchWebByPlaywrightHeadless from '../src/fetchWebByPlaywrightHeadless.mjs'
import fetchWebByPlaywrightHead from '../src/fetchWebByPlaywrightHead.mjs'
import { fetchedAtIso, fetchedAtLocal } from '../src/fetchedAt.mjs'


//本檔鎖住fetchedAt之對外契約。
//
//兩種格式與取值時機並非疏漏而是兩個不同的對外表面(見 src/fetchedAt.mjs 檔頭),
//故此處不只斷言格式, 亦斷言「各層用的是哪一個產生器」——
//若日後有人在某個抓取器內就地再寫一次new Date(), 本檔不會失敗, 但下方
//「單一擁有者」一節會失敗
//
//兩層之差異:
//  fetchWebByXxx: ISO 8601之UTC字串, 於**進入函數時**取值, 代表開始嘗試的時間
//  fetchWeb:      本地時間'YYYY-MM-DD HH:mm:ss', 於**彙整結果時**取值, 代表完成的時間
//重試5次時兩者可相差45秒以上。統一任一邊皆為破壞性變更, 須同步更新README與各JSDoc


//src下之全部JS檔(含子資料夾), 相對src之路徑
let listSrc = () => fs.readdirSync('src', { recursive: true })
    .map((v) => v.replaceAll('\\', '/'))
    .filter((v) => /\.(mjs|js|cjs)$/.test(v))


//以子行程指定env.TZ執行tools/fetchedAtRunner.mjs(時鐘固定於指定時刻, fake範圍見該檔), 回傳其輸出物件
let runInZone = (zone, input) => {
    let r = spawnSync(process.execPath, [path.resolve('test/tools/fetchedAtRunner.mjs'), JSON.stringify(input)], {
        env: { ...process.env, TZ: zone },
        encoding: 'utf8',
        timeout: 30000,
        windowsHide: true,
    })
    assert.strict.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
}


describe('fetchedAt格式與取值時機', function() {

    //以無效網址驅動, 各層皆於最前段即回傳, 不需server亦不啟動瀏覽器
    let URL_BAD = 'abc'

    let reIso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
    let reLocal = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/

    it('四個fetchWebByXxx之fetchedAt皆為ISO 8601 UTC字串', async function() {
        this.timeout(30000)
        let fns = [fetchWebByCurl, fetchWebByPlaywrightHeadless, fetchWebByPlaywrightHead, fetchWebByCamofox]
        let r = []
        for (let fn of fns) {
            let t = await fn(URL_BAD)
            r.push([t.status, reIso.test(t.fetchedAt)])
        }
        let rr = [
            ['error', true],
            ['error', true],
            ['error', true],
            ['error', true],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWeb之fetchedAt為本地時間字串, 與下層格式刻意不同', async function() {
        let t = await fetchWeb(URL_BAD, { useShowLog: false })
        let r = [t.status, t.reason, reLocal.test(t.fetchedAt), reIso.test(t.fetchedAt)]
        let rr = ['error', 'invalid-url', true, false]
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWebByXxx之fetchedAt為本次呼叫時取得之時刻', async function() {
        this.timeout(30000)
        let t0 = Date.now()
        let a = await fetchWebByCurl(URL_BAD)
        let t1 = Date.now()

        //ISO字串帶Z, 可無歧義解析回時間戳
        let ta = new Date(a.fetchedAt).getTime()
        let r = [ta >= t0 && ta <= t1]
        let rr = [true]
        assert.strict.deepEqual(r, rr)
    })

    it('fetchWeb之fetchedAt於彙整時取值(抓取器回傳之後), 不是呼叫開始時', function() {
        this.timeout(60000)
        //不把無偏移之本地時間字串解析回時刻比區間: 夏令回撥之重複時段會解到較早之時刻。
        //改固定時鐘直接比牆鐘字面值(子行程UTC)
        let r = runInZone('UTC', { fetchWeb: { start: '2026-12-31T23:59:55.123Z', end: '2027-01-01T00:00:05.456Z' } })
        let rr = { status: 'success', fetchedAt: '2027-01-01 00:00:05' }
        assert.strict.deepEqual(r, rr)
    })

})


describe('fetchedAt之單一擁有者', function() {

    let reIso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
    let reLocal = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/

    it('兩個產生器各自輸出其格式', function() {
        let r = [reIso.test(fetchedAtIso()), reLocal.test(fetchedAtLocal())]
        let rr = [true, true]
        assert.strict.deepEqual(r, rr)
    })

    it('src內不得有第二處時間戳實作', function() {
        //取得或格式化時間之寫法: 內建之ISO/locale輸出、本地欄位、Intl, dayjs, 以及wsemi取現在時間之函數族。
        //以識別字比對全文(含註解中之字樣, 寧可多報); 命中清單應恰為本模組——兼作已知正例, 掃描範圍壞掉時不會回空而過
        let re = /\b(toISOString|toLocale(Date|Time)?String|DateTimeFormat|getFullYear|getMonth|getDate|getHours|getMinutes|getSeconds|dayjs|now2str|now2strp|nowms2str|nowms2strp|nowDay2str|genClockTZ)\b/
        let hits = listSrc().filter((v) => re.test(fs.readFileSync(path.join('src', v), 'utf8')))
        let r = hits
        let rr = ['fetchedAt.mjs']
        assert.strict.deepEqual(r, rr)
    })

    it('fetchedAt.mjs不以本地欄位自行組字(日期處理用wsemi)', function() {
        let t = fs.readFileSync(path.join('src', 'fetchedAt.mjs'), 'utf8')
        let r = t.match(/\b(getFullYear|getMonth|getDate|getHours|getMinutes|getSeconds|padStart)\b/g)
        let rr = null
        assert.strict.deepEqual(r, rr)
    })

})


describe('fetchedAtLocal之本機時間語意', function() {

    this.timeout(60000)

    //各時刻之意圖: 跨年(東側時區已是次年)、閏日、紐約撥快前後、紐約撥慢前後(牆鐘重複)
    let instants = [
        '2026-12-31T20:30:45.999Z',
        '2028-02-28T23:30:00.000Z',
        '2026-03-08T06:59:59.000Z',
        '2026-03-08T07:00:00.000Z',
        '2026-11-01T05:30:00.000Z',
        '2026-11-01T06:30:00.000Z',
    ]

    //各時區之期望值(手算)與各時刻之getTimezoneOffset(分), 後者用以確認env.TZ確已生效
    let zones = {
        'UTC': {
            off: [0, 0, 0, 0, 0, 0],
            value: ['2026-12-31 20:30:45', '2028-02-28 23:30:00', '2026-03-08 06:59:59', '2026-03-08 07:00:00', '2026-11-01 05:30:00', '2026-11-01 06:30:00'],
        },
        'Asia/Taipei': {
            off: [-480, -480, -480, -480, -480, -480],
            value: ['2027-01-01 04:30:45', '2028-02-29 07:30:00', '2026-03-08 14:59:59', '2026-03-08 15:00:00', '2026-11-01 13:30:00', '2026-11-01 14:30:00'],
        },
        'America/New_York': {
            off: [300, 300, 300, 240, 240, 300],
            value: ['2026-12-31 15:30:45', '2028-02-28 18:30:00', '2026-03-08 01:59:59', '2026-03-08 03:00:00', '2026-11-01 01:30:00', '2026-11-01 01:30:00'],
        },
        'Asia/Kolkata': {
            off: [-330, -330, -330, -330, -330, -330],
            value: ['2027-01-01 02:00:45', '2028-02-29 05:00:00', '2026-03-08 12:29:59', '2026-03-08 12:30:00', '2026-11-01 11:00:00', '2026-11-01 12:00:00'],
        },
        'Pacific/Kiritimati': {
            off: [-840, -840, -840, -840, -840, -840],
            value: ['2027-01-01 10:30:45', '2028-02-29 13:30:00', '2026-03-08 20:59:59', '2026-03-08 21:00:00', '2026-11-01 19:30:00', '2026-11-01 20:30:00'],
        },
        'Pacific/Pago_Pago': {
            off: [660, 660, 660, 660, 660, 660],
            value: ['2026-12-31 09:30:45', '2028-02-28 12:30:00', '2026-03-07 19:59:59', '2026-03-07 20:00:00', '2026-10-31 18:30:00', '2026-10-31 19:30:00'],
        },
    }

    for (let [zone, exp] of Object.entries(zones)) {
        it(`時區${zone}下為該時區之牆鐘時間, 不含偏移與毫秒; ISO版本不隨時區`, function() {
            let r = runInZone(zone, { calls: instants.map((v) => [v]) }).r
            let rr = exp.off.map((off, i) => ({ off, value: exp.value[i], iso: instants[i] }))
            assert.strict.deepEqual(r, rr)
        })
    }

    it('年份4位: 未滿1000年補零; 超出0000~9999時回空字串而不拋錯', function() {
        //超出範圍之回''為wsemi now2str之行為(1.9.98起); 本函數在彙整結果時呼叫, 拋錯即使fetchWeb reject
        let r = runInZone('UTC', { calls: [['0050-03-04T05:06:07.000Z'], ['0999-12-31T23:59:59.000Z'], ['+010000-03-04T05:06:07.000Z']] }).r
        let rr = ['0050-03-04 05:06:07', '0999-12-31 23:59:59', '']
        assert.strict.deepEqual(r.map((v) => v.value), rr)
    })

    it('日期與時刻取自同一次時鐘讀值(跨日瞬間不拼接兩個時刻)', function() {
        //第一次讀值在跨年前1毫秒, 其後之讀值已跨年; 讀兩次再拼接者會得到'2026-12-31 00:00:00'或'2027-01-01 23:59:59'
        let r = runInZone('UTC', { calls: [['2026-12-31T23:59:59.999Z', '2027-01-01T00:00:00.000Z']] }).r
        assert.strict.deepEqual(r.map((v) => v.value), ['2026-12-31 23:59:59'])
    })

})
