//敵意輸入之共用輔助(測試用): 以Object.defineProperty之取值器製造「讀取即拋錯」與「兩次讀取得不同值」之使用端物件。
//真實情境為使用端之Proxy、類別getter、被覆寫之欄位; 契約模組(adapterContract、detectorContract、fetchContract)
//之讀取契約須在這些輸入下不拋錯, 由各測試檔驗證。本檔不帶.test.中綴, 不被mocha當測試抓取


//取值器拋出之錯誤文字; 測試據此斷言「錯誤文字不外洩至訊息與日誌」(訊息為固定詞彙, 不附取值器之錯誤文字)
let BOOM = 'boom'


//把obj之key改為取值器: 每次讀取皆拋錯
function throwingGetter(obj, key) {
    Object.defineProperty(obj, key, {
        get() {
            throw new Error(BOOM + ' ' + key)
        },
        enumerable: true,
        configurable: true,
    })
    return obj
}


//把obj之key改為取值器: 第一次讀取回first, 其後之讀取回next(next為函數時回其呼叫結果, 可拋錯)
function flipGetter(obj, key, first, next) {
    let n = 0
    Object.defineProperty(obj, key, {
        get() {
            n += 1
            if (n === 1) {
                return first
            }
            return typeof next === 'function' ? next() : next
        },
        enumerable: true,
        configurable: true,
    })
    return obj
}


//計數取值器: 回傳{obj,count}, count()為obj之key被讀取之次數; 值固定為value(用於證明「只讀一次」或「未命中者不讀」)
function countingGetter(obj, key, value) {
    let n = 0
    Object.defineProperty(obj, key, {
        get() {
            n += 1
            return value
        },
        enumerable: true,
        configurable: true,
    })
    return { obj, count: () => n }
}


export { BOOM, throwingGetter, flipGetter, countingGetter }
