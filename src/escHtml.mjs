import htmlEncode from 'wsemi/src/htmlEncode.mjs'


//合成HTML之符號轉義: 本模組為其單一擁有者(snapshotToHtml、extractPageContent、fetchMsn之重組文件共用)
//
//原本: 三處各自手寫replace, 轉義之字元集不一(兩處只轉& < >, 一處另轉雙引號)
//現在: 用wsemi之htmlEncode(onlySymbols): 只轉& < > " ' `六個符號, 非ASCII(中文)原樣; 經HTML解析後仍還原為原文
//useNamedReferences: 撇號與重音符轉為&apos;與&grave;, 使輸出形狀不變(改為數字參照者, 安裝方以字串比對合成之html會看到差異)
//安裝方須配合: 合成之html(camofox階、Shadow DOM穿透、msn)中引號、撇號、重音符現為實體


let OPT_ENC = Object.freeze({ onlySymbols: true, useNamedReferences: true })


/**
 * 轉義HTML之特殊符號
 *
 * @param {String} s 輸入字串，非字串回傳''
 * @returns {String} 回傳轉義後字串
 * @example
 *
 * import escHtml from './src/escHtml.mjs'
 *
 * console.log(escHtml(`<a href='x'>中</a>`))
 * // => '&lt;a href=&apos;x&apos;&gt;中&lt;/a&gt;'
 *
 */
function escHtml(s) {
    return htmlEncode(s, OPT_ENC)
}


export default escHtml
