import net from 'net'
import isestr from 'wsemi/src/isestr.mjs'


//內網與保留位址之判別：本模組為其唯一事實來源（網段、後綴、內嵌IPv4之IPv6寫法）
//
//用途：判斷「主機名或位址**字面**是否指向內網」。何時要擋、要不要先查DNS由src/addressGuard.mjs決定：
//
//  呼叫端給定而本身在內網之起點    是他的決定，抓自己的內網服務是正當用法，不擋
//  其餘(套件推導所得、轉址所到)    一律不得走到內網
//
//── 判別之輸入是 new URL().hostname ──
//WHATWG之IPv6序列化恆輸出十六進位，故內嵌IPv4者一律以數值還原後判定，不做字串比對；
//測試亦須以 new URL().hostname 為輸入而非字面值(見unit-isInternalHost)
//
//── IPv6採正面表列 ──
//全球單播只配發於2000::/3，其外一律視為內網；其內再排除已知之特殊用途段。
//新增保留段時本模組不必跟著改，忘記改之後果偏保守


//IPv4之私有、保留、文件用與多播網段
let V4_INTERNAL = [
    ['0.0.0.0', 8], //本機; 部分網路堆疊視0.0.0.0為localhost
    ['10.0.0.0', 8], //私有
    ['100.64.0.0', 10], //CGNAT
    ['127.0.0.0', 8], //迴環
    ['169.254.0.0', 16], //link-local, 含雲端metadata端點
    ['172.16.0.0', 12], //私有
    ['192.0.0.0', 24], //IETF協定指派
    ['192.0.2.0', 24], //文件用
    ['192.168.0.0', 16], //私有
    ['198.18.0.0', 15], //效能測試
    ['198.51.100.0', 24], //文件用
    ['203.0.113.0', 24], //文件用
    ['224.0.0.0', 4], //多播
    ['240.0.0.0', 4], //保留, 含廣播255.255.255.255
]

//透明代理之fake-ip模式以本網段回答所有主機名(連線由代理接手), 故**由DNS查得**者不代表指向內網;
//網址直接寫此網段者仍為內網
let V4_FAKE_IP = [
    ['198.18.0.0', 15],
]

//IPv6全球單播之配發範圍, 不在其內者一律視為內網
let V6_GLOBAL = [
    ['2000::', 3],
]

//全球單播範圍內之特殊用途段
let V6_SPECIAL = [
    ['2001::', 23], //IETF協定指派
    ['2001:db8::', 32], //文件用
    ['3fff::', 20], //文件用
]

//只用於內部網路之主機名後綴
let INTERNAL_SUFFIXES = [
    '.localhost', '.local', '.internal', '.localdomain',
    '.intranet', '.private', '.corp', '.home', '.lan', '.home.arpa',
]


let _toBlockList = (subnets, type) => {
    let bl = new net.BlockList()
    for (let [addr, prefix] of subnets) {
        bl.addSubnet(addr, prefix, type)
    }
    return bl
}
let blV4Internal = _toBlockList(V4_INTERNAL, 'ipv4')
let blV4FakeIp = _toBlockList(V4_FAKE_IP, 'ipv4')
let blV6Global = _toBlockList(V6_GLOBAL, 'ipv6')
let blV6Special = _toBlockList(V6_SPECIAL, 'ipv6')


let _isInternalV4 = (h) => blV4Internal.check(h, 'ipv4')


//合法之IPv6字串展開為8組16位元數值
function _groupsV6(h) {

    //尾端為點分十進位者, 先換成兩組16位元
    let s = h
    let i = h.lastIndexOf(':') + 1
    if (h.includes('.', i)) {
        let [a, b, c, d] = h.slice(i).split('.').map(Number)
        s = h.slice(0, i) + (a * 256 + b).toString(16) + ':' + (c * 256 + d).toString(16)
    }

    //'::'所省略者補零至8組
    let [head, rear] = s.split('::').map((v) => (v === '' ? [] : v.split(':')))
    if (rear) {
        head = [...head, ...Array(8 - head.length - rear.length).fill('0'), ...rear]
    }
    return head.map((v) => parseInt(v, 16))
}


//兩組16位元還原為IPv4字串
let _toV4 = (hi, lo) => [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join('.')


function _isInternalV6(h) {

    let g = _groupsV6(h)
    let isZero = (from, to) => g.slice(from, to).every((v) => v === 0)

    //IPv4-mapped(::ffff:0:0/96)與NAT64(64:ff9b::/96): 依內嵌之IPv4判定
    if (isZero(0, 5) && g[5] === 0xffff) {
        return _isInternalV4(_toV4(g[6], g[7]))
    }
    if (g[0] === 0x64 && g[1] === 0xff9b && isZero(2, 6)) {
        return _isInternalV4(_toV4(g[6], g[7]))
    }

    //其餘不在全球單播範圍者, 含::、::1、fc00::/7、fe80::/10、多播與已廢止之IPv4相容寫法
    if (!blV6Global.check(h, 'ipv6')) {
        return true
    }

    //6to4(2002::/16): 依內嵌之IPv4判定
    if (g[0] === 0x2002) {
        return _isInternalV4(_toV4(g[1], g[2]))
    }

    return blV6Special.check(h, 'ipv6')
}


/**
 * 判別主機名或位址之字面是否指向內網、迴環或保留位址
 *
 * 只看字面，不查DNS；網域名解析到內網者由addressGuard於連線前查詢後，以所得位址經isInternalResolved判別
 *
 * @param {String} hostname 輸入主機名字串，不含協定與埠，IPv6可含方括號
 * @returns {Boolean} 回傳是否為內網或保留位址之布林值；非字串、空字串、含冒號而非合法IPv6者一律回傳true，本函數不拋錯
 * @example
 *
 * import isInternalHost from './src/isInternalHost.mjs'
 *
 * console.log(isInternalHost('169.254.169.254'), isInternalHost('127.0.0.1'), isInternalHost('localhost'))
 * // => true true true
 *
 * console.log(isInternalHost('example.com'), isInternalHost('8.8.8.8'))
 * // => false false
 *
 */
function isInternalHost(hostname) {

    if (!isestr(hostname)) {
        return true
    }

    let h = hostname.toLowerCase().trim()

    //IPv6以方括號包覆者先去除
    if (h.startsWith('[') && h.endsWith(']')) {
        h = h.slice(1, -1)
    }

    //尾端點只表示完整網域名, 去除後與不帶點者同判
    let n = h.length
    while (n > 0 && h[n - 1] === '.') {
        n -= 1
    }
    h = h.slice(0, n)

    //含冒號者只可能是IPv6, 去除區段識別後仍解不出者形態不明, 視為內網
    if (h.includes(':')) {
        h = h.split('%')[0]
        return net.isIPv6(h) ? _isInternalV6(h) : true
    }

    if (net.isIPv4(h)) {
        return _isInternalV4(h)
    }

    //單段主機名(不含點, 含localhost與空字串)無法是公開站台
    if (!h.includes('.')) {
        return true
    }

    return INTERNAL_SUFFIXES.some((v) => h.endsWith(v))
}


/**
 * 判別由DNS查得之位址是否指向內網
 *
 * 規則同isInternalHost，唯一例外為198.18.0.0/15（含其IPv4對映之IPv6寫法）不算內網：
 * 透明代理之fake-ip模式以該網段回答所有主機名，視為內網會使該環境下之轉址一律被擋
 *
 * @param {String} addr 輸入IP位址字串
 * @returns {Boolean} 回傳是否為內網或保留位址之布林值；非IP位址之字串依isInternalHost之規則，本函數不拋錯
 * @example
 *
 * import isInternalHost, { isInternalResolved } from './src/isInternalHost.mjs'
 *
 * console.log(isInternalResolved('198.18.0.5'), isInternalHost('198.18.0.5'), isInternalResolved('10.0.0.1'))
 * // => false true true
 *
 */
function isInternalResolved(addr) {

    //以ipv6查詢時, BlockList自行把IPv4對映之寫法還原為IPv4比對
    let family = net.isIP(addr)
    if (family !== 0 && blV4FakeIp.check(addr, 'ipv' + family)) {
        return false
    }
    return isInternalHost(addr)
}


export { isInternalResolved }
export default isInternalHost
