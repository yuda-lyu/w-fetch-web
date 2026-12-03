//供unit-fetchedAtContract以子行程(各自指定env.TZ)呼叫src/fetchedAt.mjs與fetchWeb
//
//被fake掉者: 系統時鐘——以子類別取代全域Date, 無參數建構與Date.now回指定之時刻(不支援不帶new之Date()呼叫,
//受測路徑未使用); 取值時機案另以opt._fetchers替身取代抓取器(不發請求、不啟動瀏覽器)。
//時區換算(執行環境之本機時區)、wsemi與dayjs之格式化皆為真實。
//
//輸入argv[2]為JSON, 二擇一:
//  {calls:[[iso,...],...]}  每項為一次呼叫之時鐘讀值序列: 該次呼叫內每讀一次時鐘取下一個, 取盡後停在末個。
//                           輸出{r:[{off,value,iso}]}, off為首個時刻之getTimezoneOffset(供確認env.TZ已生效),
//                           value為fetchedAtLocal(), iso為fetchedAtIso()(兩者各以同一讀值序列重新起算)
//  {fetchWeb:{start,end}}   時鐘停在start呼叫fetchWeb, 替身抓取器回傳前把時鐘撥到end。
//                           輸出{status,fetchedAt}
import { fetchedAtIso, fetchedAtLocal } from '../../src/fetchedAt.mjs'


//fetchWeb僅取值時機案需要(載入jsdom等較慢), 且須在取代全域Date之前載入
let input = JSON.parse(process.argv[2])
let fetchWeb = null
if (input.fetchWeb) {
    await import('./noBrowser.mjs')
    fetchWeb = (await import('../../src/fetchWeb.mjs')).default
}


let RealDate = Date
let queue = []

let readClock = () => {
    let iso = queue.length > 1 ? queue.shift() : queue[0]
    return RealDate.parse(iso)
}

globalThis.Date = class extends RealDate {

    constructor(...args) {
        if (args.length === 0) {
            super(readClock())
        }
        else {
            super(...args)
        }
    }

    static now() {
        return readClock()
    }

}

let runCalls = (calls) => {
    let r = calls.map((reads) => {
        let off = new RealDate(RealDate.parse(reads[0])).getTimezoneOffset()
        queue = [...reads]
        let value = fetchedAtLocal()
        queue = [...reads]
        let iso = fetchedAtIso()
        return { off, value, iso }
    })
    return { r }
}

let runFetchWeb = async ({ start, end }) => {
    let html = '<!doctype html><html><head><title>t</title></head><body><article><h1>t</h1><p>' +
        'real article sentence. '.repeat(80) + '</p></article></body></html>'
    queue = [start]
    let curl = async (url) => {
        queue = [end]
        return { status: 'success', url, html, htmlLength: html.length, contentKind: 'raw', method: 'curl', httpCode: 200, fetchedAt: start, attempts: 1 }
    }
    let t = await fetchWeb('https://example.invalid/a', { useShowLog: false, method: 'curl', _fetchers: { curl } })
    return { status: t.status, fetchedAt: t.fetchedAt }
}

let out = input.calls ? runCalls(input.calls) : await runFetchWeb(input.fetchWeb)
process.stdout.write(JSON.stringify(out))
