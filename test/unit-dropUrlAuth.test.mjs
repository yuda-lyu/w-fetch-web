import assert from 'assert'
import dropUrlAuth from '../src/dropUrlAuth.mjs'


//對外結果之finalUrl不含帳密; 各抓取器之接線見unit-addressGuard、api-curlRedirect、unit-browserAddress、api-camofoxAddress


describe('dropUrlAuth', function() {

    it('去除帳號與密碼, 其餘部分不變', function() {
        let cases = [
            ['http://u:p@example.com/a?b=1#c', 'http://example.com/a?b=1#c'],
            ['https://u@example.com:8443/a', 'https://example.com:8443/a'],
            ['http://:p@example.com/a', 'http://example.com/a'],
            ['http://u%40x:p%3A@[::1]:81/a', 'http://[::1]:81/a'],
        ]
        let r = cases.map(([url]) => [url, dropUrlAuth(url)])
        assert.strict.deepEqual(r, cases)
    })

    it('不含帳密者原樣回傳而不正規化; 路徑或參數內之@不算', function() {
        let urls = ['http://EXAMPLE.com', 'http://example.com/a b?c=測', 'http://example.com/@u:p/x?m=a@b', 'about:blank']
        let r = urls.map(dropUrlAuth)
        assert.strict.deepEqual(r, urls)
    })

    it('解不出網址者原樣回傳, 不拋錯', function() {
        let vs = ['', 'abc', 'http://[x', undefined, null, 1]
        let r = vs.map(dropUrlAuth)
        assert.strict.deepEqual(r, vs)
    })

})
