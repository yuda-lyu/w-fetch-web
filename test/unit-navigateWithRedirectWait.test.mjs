import assert from 'assert'
import navigateWithRedirectWait from '../src/navigateWithRedirectWait.mjs'


//以stub模擬Playwright之page, 記錄各方法之呼叫參數, 並保留waitForURL之判斷函數供斷言
let mockPage = ({ gotoErr = null } = {}) => {
    let calls = []
    let predicates = []
    return {
        calls,
        predicates,
        goto: async (url, o) => {
            calls.push(['goto', url, o.waitUntil, o.timeout])
            if (gotoErr) {
                throw new Error(gotoErr)
            }
        },
        waitForURL: async (fun, o) => {
            calls.push(['waitForURL', o.timeout])
            predicates.push(fun)
        },
        waitForLoadState: async (state, o) => {
            calls.push(['waitForLoadState', state, o.timeout])
        },
    }
}


describe('navigateWithRedirectWait', function() {

    it('依序導航、等待轉址、等待networkidle', async function() {
        let page = mockPage()
        await navigateWithRedirectWait(page, 'https://news.google.com/articles/xyz', 15000)
        let r = page.calls
        let rr = [
            ['goto', 'https://news.google.com/articles/xyz', 'domcontentloaded', 15000],
            ['waitForURL', 10000],
            ['waitForLoadState', 'networkidle', 10000],
        ]
        assert.strict.deepEqual(r, rr)
    })

    it('轉址判斷函數於網址脫離原host時才成立', async function() {
        let page = mockPage()
        await navigateWithRedirectWait(page, 'https://news.google.com/articles/xyz', 15000)
        let fun = page.predicates[0]
        let r = [
            fun({ href: 'https://news.google.com/articles/xyz' }),
            fun({ href: 'https://news.google.com/rss/articles/abc' }),
            fun({ href: 'https://www.example.com/real-article' }),
        ]
        let rr = [false, false, true]
        assert.strict.deepEqual(r, rr)
    })

    it('只比對主機名: 網址之其他部分含原主機名, 或主機名僅尾段相同者, 皆為已轉址', async function() {
        let page = mockPage()
        await navigateWithRedirectWait(page, 'https://news.google.com/articles/xyz', 15000)
        let fun = page.predicates[0]
        let r = [
            fun({ href: 'https://www.example.com/a?ref=news.google.com' }),
            fun({ href: 'https://xnews.google.com/a' }),
            fun({ href: 'https://NEWS.google.com:443/rss/x' }),
        ]
        let rr = [true, true, false]
        assert.strict.deepEqual(r, rr)
    })

    //站台常先在裸網域與www之間轉一次: 以該次為「已轉址」即停在中間頁, 取不到其後JS轉往之文章
    it('裸網域與www之互轉不視為已轉址, 其後轉往他站才是; 兩個方向皆然', async function() {
        let r = []
        for (let start of ['https://go.invalid/1', 'https://www.go.invalid/1']) {
            let page = mockPage()
            await navigateWithRedirectWait(page, start, 15000)
            let fun = page.predicates[0]
            r.push([
                'https://go.invalid/1',
                'https://www.go.invalid/1',
                'https://news.invalid/a',
                'https://www.news.invalid/a',
                'https://m.go.invalid/1',
                'https://wwwgo.invalid/1',
            ].map((href) => fun({ href })))
        }
        let rr = [false, false, true, true, true, true]
        assert.strict.deepEqual(r, [rr, rr])
    })

    it('等待轉址與networkidle逾時不視為失敗', async function() {
        let page = mockPage()
        page.waitForURL = async () => {
            throw new Error('timeout')
        }
        page.waitForLoadState = async () => {
            throw new Error('timeout')
        }
        let r = 'no-throw'
        try {
            await navigateWithRedirectWait(page, 'https://a.com/b', 15000)
        }
        catch (err) {
            r = err.message
        }
        let rr = 'no-throw'
        assert.strict.deepEqual(r, rr)
    })

    it('導航失敗時往外拋錯, 由呼叫端之重試機制處理', async function() {
        let page = mockPage({ gotoErr: 'net::ERR_CONNECTION_REFUSED' })
        let r = 'no-throw'
        try {
            await navigateWithRedirectWait(page, 'https://a.com/b', 15000)
        }
        catch (err) {
            r = err.message
        }
        let rr = 'net::ERR_CONNECTION_REFUSED'
        assert.strict.deepEqual(r, rr)
    })

})
