import resolveCamofoxServer from '../../src/resolveCamofoxServer.mjs'


//測試環境開關之單一擁有者
//
//此處只收「散在多個測試檔、且各自手寫會逐漸分歧」的判斷。
//hasChrome不收在此: 它已是單一擁有者(test/tools/hasChrome.mjs), 且其「無頭與有頭須分別探測」
//之說明必須與該函數同處, 搬過來只會讓註解離開它所守護的程式
//
//各開關之語意見下方各常數之註解, 此處為其唯一說明處


//關閉camofox server之當機遙測(@askjo/camofox-browser預設開啟, 當機時連外部端點)
//原本: 本套件起server時沿用process.env, 故測試須自行關閉; 現在: 本套件起server時預設即關(buildServerEnv, 只有呼叫端行程之同名變數判為true才開),
//此處之設定因而不再是本套件起server之唯一防線, 仍保留以涵蓋不經本套件而自行起server之測試行程(其預設仍為開)
//匯入本模組之測試檔所起的子行程皆沿用process.env; 凡會spawn真實camofox server之測試檔須匯入本模組
process.env.CAMOFOX_CRASH_REPORT_ENABLED = 'false'


//CI環境
//GitHub Actions會自動設CI=true與GITHUB_ACTIONS=true。
//佔用固定埠、spawn子行程、或需顯示器之案例於CI一律跳過
let isCI = process.env.CI === 'true' || process.env.CI === '1' || process.env.GITHUB_ACTIONS === 'true'


//是否已安裝@askjo/camofox-browser
//未安裝時無server.js可spawn, 為camofox相關案例之功能性前提
let camofoxInstalled = resolveCamofoxServer() !== null


//需瀏覽器之案例是否改以安裝版Google Chrome(channel='chrome')跑, 須明示開啟, 只認'1'
//預設(未開啟): 同一批案例以Playwright受管之headless shell跑(見test/tools/sharedChrome.mjs)。
//為何預設不用安裝版: Windows上Chromium 153起每啟動一個瀏覽器根行程即以無效密碼替目前使用者登入一次,
//10分鐘內10次即鎖住帳號; 發布與連動流程直接跑npm test, 預設跑法不得消耗這個額度(headless shell不觸發)
let realChrome = process.env.WFETCHWEB_REAL_CHROME === '1'


//有頭(開實體視窗)之案例是否以安裝版Google Chrome有頭跑, 須與WFETCHWEB_REAL_CHROME同時明示開啟, 只認'1'
//未開啟時有頭抓取器之案例以headless shell跑(邏輯相同, 不開視窗)
let realChromeHeaded = realChrome && process.env.WFETCHWEB_REAL_CHROME_HEADED === '1'


//是否執行實際啟動Camofox瀏覽器之案例
//該類案例耗時且須已下載Camoufox執行檔, 故預設關閉, 以WFETCHWEB_TEST_CAMOFOX=1開啟
let testCamofox = process.env.WFETCHWEB_TEST_CAMOFOX === '1'


export {
    isCI,
    camofoxInstalled,
    realChrome,
    realChromeHeaded,
    testCamofox
}
