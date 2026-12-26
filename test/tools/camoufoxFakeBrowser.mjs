import fs from 'fs'
import { spawn } from 'child_process'


//假的camofox server與瀏覽器之行程樹, 只供Windows上之清理測試; 不監聽任何埠
//
//用法: <執行檔> <本檔> <角色> <更名之node> <更名之ping> <紀錄檔>, 由測試以server角色起, 其餘角色由本檔逐層自起
//
//層次同真Camoufox(實測): server起啟動行程(launcher), 它起主行程(main), 內容行程(content)皆由主行程起;
//除server外映像名皆為camoufox.exe(見test/tools/fakeCamoufoxExe.mjs)。每起一個即寫入紀錄檔一列{role,pid}。
//<紀錄檔>.open出現時, 主行程另起一個內容行程(角色記為late), 供測試重現「列舉行程樹之後才新開者」
//
//被fake掉者: Firefox何時、為何開新行程; 真實部分: 真行程、真父子關係、真映像名
//
//安全網: 各行程皆於60秒內自行結束, 受測物未清理時不留孤兒
let [role, exeMain, exeLite, logFile] = process.argv.slice(2)
setTimeout(() => process.exit(0), 60000)


//須detached: 否則隨本行程結束(見camofoxScriptServer之pidFile)
let start = (name, exe, args) => {
    let child = spawn(exe, args, { stdio: 'ignore', windowsHide: true, detached: true })
    fs.appendFileSync(logFile, JSON.stringify({ role: name, pid: child.pid }) + '\n')
}
let startSelf = (name) => start(name, exeMain, [process.argv[1], name, exeMain, exeLite, logFile])
let startContent = (name) => start(name, exeLite, ['-n', '60', '127.0.0.1'])


if (role === 'server') {
    startSelf('launcher')
}
else if (role === 'launcher') {
    startSelf('main')
}
else {
    startContent('content')
    startContent('content')
    let timer = setInterval(() => {
        if (fs.existsSync(logFile + '.open')) {
            clearInterval(timer)
            startContent('late')
        }
    }, 20)
}
