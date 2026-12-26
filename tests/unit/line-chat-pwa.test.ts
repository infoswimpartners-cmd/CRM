import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

function testManifestAndIcons() {
    const manifestPath = path.join(ROOT, 'public/manifest-line-chat.json')
    assert.equal(fs.existsSync(manifestPath), true, 'manifest-line-chat.json が存在する')

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
        id?: string
        name?: string
        short_name?: string
        start_url?: string
        scope?: string
        display?: string
        theme_color?: string
        icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>
    }

    assert.equal(manifest.id, '/line-chat')
    assert.equal(manifest.start_url, '/line-chat')
    assert.equal(manifest.scope, '/')
    assert.equal(manifest.display, 'standalone')
    assert.ok(manifest.name && manifest.name.length > 0)
    assert.ok(manifest.short_name && manifest.short_name.length > 0)
    assert.equal(manifest.theme_color, '#06C755')

    const icons = manifest.icons || []
    assert.ok(icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'))
    assert.ok(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'))
    assert.ok(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'))

    // アイコン実在とPNGシグネチャ確認
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    for (const icon of icons) {
        const iconFile = path.join(ROOT, 'public', icon.src.replace(/^\//, ''))
        assert.equal(fs.existsSync(iconFile), true, `${icon.src} が存在する`)
        const header = fs.readFileSync(iconFile).subarray(0, 8)
        assert.equal(header.equals(pngSignature), true, `${icon.src} が有効なPNGである`)
    }
}

function testServiceWorkerAndOfflinePage() {
    const swPath = path.join(ROOT, 'public/line-chat-sw.js')
    const offlinePath = path.join(ROOT, 'public/line-chat-offline.html')
    assert.equal(fs.existsSync(swPath), true, 'line-chat-sw.js が存在する')
    assert.equal(fs.existsSync(offlinePath), true, 'line-chat-offline.html が存在する')

    const swText = fs.readFileSync(swPath, 'utf8')
    assert.ok(swText.includes("event.request.mode !== 'navigate'"), '通常API・認証通信をキャッシュしない安全ガードがある')
    assert.ok(swText.includes('/line-chat-offline.html'), 'オフラインフォールバックが設定されている')
}

function testNextConfigHeaders() {
    const nextConfigText = fs.readFileSync(path.join(ROOT, 'next.config.ts'), 'utf8')
    assert.ok(nextConfigText.includes('source: "/line-chat-sw.js"'), 'next.config.ts に SW ヘッダーがある')
    assert.ok(nextConfigText.includes('Service-Worker-Allowed'), 'Service-Worker-Allowed ヘッダーがある')
    assert.ok(nextConfigText.includes('source: "/manifest-line-chat.json"'), 'next.config.ts に manifest ヘッダーがある')
}

function main() {
    testManifestAndIcons()
    testServiceWorkerAndOfflinePage()
    testNextConfigHeaders()
    console.log('ALL_LINE_CHAT_PWA_TESTS_PASSED')
}

main()
