import assert from 'node:assert/strict'
import { shouldSkipLiffInitOnHost } from '../../src/lib/trial-form-mode'

function runTests() {
    // 公開Webサイトホストでは LIFF 初期化をスキップする
    assert.equal(shouldSkipLiffInitOnHost('swim-partners.com'), true)
    assert.equal(shouldSkipLiffInitOnHost('www.swim-partners.com'), true)
    assert.equal(shouldSkipLiffInitOnHost('SWIM-PARTNERS.COM:443'), true)
    assert.equal(shouldSkipLiffInitOnHost('site.localhost'), true)

    // 会員ポータル・管理画面・通常ローカル開発ホストでは LIFF 初期化を実行する
    assert.equal(shouldSkipLiffInitOnHost('member.swim-partners.com'), false)
    assert.equal(shouldSkipLiffInitOnHost('manager.swim-partners.com'), false)
    assert.equal(shouldSkipLiffInitOnHost('localhost'), false)

    console.log('✅ All trial-form-mode unit tests passed!')
}

runTests()
