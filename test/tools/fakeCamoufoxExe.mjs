import fs from 'fs'
import path from 'path'


/**
 * 於指定資料夾備妥兩支映像名為camoufox.exe之執行檔(只供Windows上之清理測試, 不起行程)
 *
 * main為node之複本, 可執行腳本, 充當瀏覽器主行程；
 * lite為系統ping之複本, 以`-n 60 127.0.0.1`執行約一分鐘即自行結束, 充當內容行程, 佔用之記憶體遠小於node
 *
 * @param {String} fd 輸入資料夾路徑字串，須為測試暫存夾，由呼叫端清除
 * @returns {Object} 回傳{main,lite}，皆為執行檔之絕對路徑字串
 */
function fakeCamoufoxExe(fd) {
    let copy = (name, src) => {
        let fp = path.resolve(fd, name, 'camoufox.exe')
        fs.mkdirSync(path.dirname(fp), { recursive: true })
        fs.copyFileSync(src, fp)
        return fp
    }
    return {
        main: copy('main', process.execPath),
        lite: copy('lite', path.join(process.env.SystemRoot, 'System32/PING.EXE')),
    }
}


export default fakeCamoufoxExe
