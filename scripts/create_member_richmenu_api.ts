import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'

// 環境変数ファイルを読み込み（ENV_FILE 指定があれば優先、なければカレントの .env.local）
const envFile = process.env.ENV_FILE || path.resolve(process.cwd(), '.env.local')
if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile })
} else {
    dotenv.config()
}

import { getLineChannelAccessToken, getOfficialLineRichMenuList } from '../src/lib/line-richmenu'

const LINE_API_BASE = 'https://api.line.me/v2/bot'
const LINE_DATA_API_BASE = 'https://api-data.line.me/v2/bot'
const MAX_IMAGE_BYTES = 1024 * 1024 // LINE Rich Menu 画像上限 1MB
const EXPECTED_WIDTH = 2500
const EXPECTED_HEIGHT = 1686

// 会員専用リッチメニュー②の固定定義（変更禁止）
const MEMBER_RICH_MENU_DEFINITION = {
    size: {
        width: EXPECTED_WIDTH,
        height: EXPECTED_HEIGHT,
    },
    selected: false,
    name: 'スイムパートナーズ メニュー',
    chatBarText: '会員メニュー',
    areas: [
        {
            bounds: { x: 0, y: 0, width: 2500, height: 843 },
            action: {
                type: 'uri',
                uri: 'https://manager.swim-partners.com/member/dashboard',
            },
        },
        {
            bounds: { x: 0, y: 843, width: 833, height: 843 },
            action: {
                type: 'uri',
                uri: 'https://manager.swim-partners.com/member/billing/stripe-portal',
            },
        },
        {
            bounds: { x: 833, y: 843, width: 834, height: 843 },
            action: {
                type: 'uri',
                uri: 'https://manager.swim-partners.com/member/billing',
            },
        },
        {
            bounds: { x: 1667, y: 843, width: 833, height: 843 },
            action: {
                type: 'message',
                text: 'レッスン日程の調整・振替について相談したいです',
            },
        },
    ],
} as const

interface CliOptions {
    imagePath: string | null
    dryRun: boolean
    verifyOnlyId: string | null
    force: boolean
}

function parseArgs(argv: string[]): CliOptions {
    let imagePath: string | null = null
    let dryRun = false
    let verifyOnlyId: string | null = null
    let force = false

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]
        if (arg === '--image' && argv[i + 1]) {
            imagePath = argv[++i]
        } else if (arg === '--dry-run') {
            dryRun = true
        } else if (arg === '--verify-only' && argv[i + 1]) {
            verifyOnlyId = argv[++i]
        } else if (arg === '--force') {
            force = true
        }
    }

    return { imagePath, dryRun, verifyOnlyId, force }
}

/**
 * PNGファイルのシグネチャ・解像度（2500x1686）・ファイルサイズ（1MB以下）を検証する
 */
function validatePngImage(filePath: string): { buffer: Buffer; width: number; height: number; bytes: number } {
    const resolved = path.resolve(filePath)
    if (!fs.existsSync(resolved)) {
        throw new Error(`画像ファイルが見つかりません: ${resolved}`)
    }

    const buffer = fs.readFileSync(resolved)
    const bytes = buffer.byteLength

    if (bytes === 0) {
        throw new Error('画像ファイルが空です。')
    }
    if (bytes > MAX_IMAGE_BYTES) {
        throw new Error(`画像サイズが1MBを超えています (${bytes} bytes)。`)
    }

    // PNGマジックナンバー (89 50 4E 47 0D 0A 1A 0A) と IHDR チャンク確認
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    if (buffer.length < 24 || !buffer.subarray(0, 8).equals(pngSignature)) {
        throw new Error('有効なPNG画像ではありません。')
    }

    const ihdrType = buffer.subarray(12, 16).toString('ascii')
    if (ihdrType !== 'IHDR') {
        throw new Error('PNGのIHDRチャンクが読み取れません。')
    }

    const width = buffer.readUInt32BE(16)
    const height = buffer.readUInt32BE(20)

    if (width !== EXPECTED_WIDTH || height !== EXPECTED_HEIGHT) {
        throw new Error(
            `画像解像度が一致しません。期待値=${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}, 実際=${width}x${height}`
        )
    }

    return { buffer, width, height, bytes }
}

/**
 * 作成済みリッチメニューのメタデータ（定義一致）と画像取得を検証する
 */
async function verifyRichMenu(token: string, richMenuId: string, expectedBytes?: number) {
    // 1. GET /v2/bot/richmenu/list で一覧・4エリア定義を確認
    const listRes = await fetch(`${LINE_API_BASE}/richmenu/list`, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${token}`,
        },
    })

    if (!listRes.ok) {
        const errText = await listRes.text()
        throw new Error(`GET /v2/bot/richmenu/list 失敗 (${listRes.status}): ${errText}`)
    }

    const listJson = await listRes.json()
    const rawList = Array.isArray(listJson.richmenus) ? listJson.richmenus : []
    const target = rawList.find((item: any) => item.richMenuId === richMenuId)

    if (!target) {
        throw new Error(`GET /v2/bot/richmenu/list に ${richMenuId} が見つかりませんでした。`)
    }

    const definitionMatches =
        target.name === MEMBER_RICH_MENU_DEFINITION.name &&
        target.chatBarText === MEMBER_RICH_MENU_DEFINITION.chatBarText &&
        target.selected === false &&
        target.size?.width === MEMBER_RICH_MENU_DEFINITION.size.width &&
        target.size?.height === MEMBER_RICH_MENU_DEFINITION.size.height &&
        JSON.stringify(target.areas) === JSON.stringify(MEMBER_RICH_MENU_DEFINITION.areas)

    if (!definitionMatches) {
        throw new Error(
            `作成されたメニュー定義が期待値と一致しません: ${JSON.stringify({
                name: target.name,
                chatBarText: target.chatBarText,
                selected: target.selected,
                size: target.size,
                areas: target.areas,
            })}`
        )
    }

    // 2. GET /v2/bot/richmenu/{richMenuId}/content で画像アップロードを確認
    const contentRes = await fetch(`${LINE_DATA_API_BASE}/richmenu/${richMenuId}/content`, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${token}`,
        },
    })

    if (!contentRes.ok) {
        const errText = await contentRes.text()
        throw new Error(`GET /v2/bot/richmenu/${richMenuId}/content 失敗 (${contentRes.status}): ${errText}`)
    }

    const contentType = contentRes.headers.get('content-type') || ''
    const downloadedBuf = Buffer.from(await contentRes.arrayBuffer())
    if (expectedBytes !== undefined && downloadedBuf.byteLength !== expectedBytes) {
        throw new Error(
            `アップロード画像サイズ不一致: expected=${expectedBytes}, actual=${downloadedBuf.byteLength}`
        )
    }

    // 3. 管理画面「公式メニューを再取得」の既存関数 getOfficialLineRichMenuList() を直接検証
    const adminListResult = await getOfficialLineRichMenuList()
    if (!adminListResult.success) {
        throw new Error(`getOfficialLineRichMenuList() 失敗: ${adminListResult.error}`)
    }
    const adminMatched = adminListResult.richmenus.find((rm) => rm.richMenuId === richMenuId)
    if (!adminMatched) {
        throw new Error(`getOfficialLineRichMenuList() の結果に ${richMenuId} が含まれていません。`)
    }

    return {
        apiListCount: rawList.length,
        target,
        contentStatus: contentRes.status,
        contentType,
        contentBytes: downloadedBuf.byteLength,
        adminMatched,
        adminRichMenus: adminListResult.richmenus,
    }
}

async function main() {
    const options = parseArgs(process.argv.slice(2))

    // verify-only モード
    if (options.verifyOnlyId) {
        const token = await getLineChannelAccessToken()
        if (!token) {
            throw new Error('LINEチャネルアクセストークンが取得できませんでした。')
        }
        const expectedBytes = options.imagePath ? validatePngImage(options.imagePath).bytes : undefined
        const verification = await verifyRichMenu(token, options.verifyOnlyId, expectedBytes)
        console.log('VERIFY_OK:', JSON.stringify(verification, null, 2))
        return
    }

    if (!options.imagePath) {
        throw new Error('使用法: npx tsx scripts/create_member_richmenu_api.ts --image <PNGパス> [--dry-run] [--force]')
    }

    const imageInfo = validatePngImage(options.imagePath)
    console.log(
        `画像検証OK: ${imageInfo.width}x${imageInfo.height}, ${imageInfo.bytes} bytes (${(imageInfo.bytes / 1024).toFixed(1)} KB)`
    )

    if (options.dryRun) {
        console.log('DRY_RUN ペイロード:', JSON.stringify(MEMBER_RICH_MENU_DEFINITION, null, 2))
        return
    }

    // 既存のサーバー側トークン取得処理を流用（トークン自体は絶対に出力しない）
    const token = await getLineChannelAccessToken()
    if (!token) {
        throw new Error('LINEチャネルアクセストークンが取得できませんでした。')
    }

    // 重複作成防止: 同名メニューが既に存在するか事前確認
    const preCheck = await getOfficialLineRichMenuList()
    if (!preCheck.success) {
        throw new Error(`事前一覧取得に失敗しました: ${preCheck.error}`)
    }

    const existingDuplicate = preCheck.richmenus.find(
        (rm) =>
            rm.name === MEMBER_RICH_MENU_DEFINITION.name &&
            rm.chatBarText === MEMBER_RICH_MENU_DEFINITION.chatBarText
    )

    if (existingDuplicate && !options.force) {
        console.log(
            `既に同一名称・バー表示のメニューが存在するため新規作成を中断しました: ${JSON.stringify(existingDuplicate)}`
        )
        process.exitCode = 1
        return
    }

    // 1. リッチメニュー作成 (POST /v2/bot/richmenu)
    const createRes = await fetch(`${LINE_API_BASE}/richmenu`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(MEMBER_RICH_MENU_DEFINITION),
    })

    if (!createRes.ok) {
        const errText = await createRes.text()
        throw new Error(`POST /v2/bot/richmenu 失敗 (${createRes.status}): ${errText}`)
    }

    const createJson = (await createRes.json()) as { richMenuId?: string }
    const richMenuId = createJson.richMenuId
    if (!richMenuId) {
        throw new Error(`richMenuId が返却されませんでした: ${JSON.stringify(createJson)}`)
    }

    console.log(`リッチメニュー作成成功: richMenuId=${richMenuId}`)

    // 2. 背景画像アップロード (POST /v2/bot/richmenu/{richMenuId}/content)
    const uploadRes = await fetch(`${LINE_DATA_API_BASE}/richmenu/${richMenuId}/content`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'image/png',
        },
        body: new Uint8Array(imageInfo.buffer),
    })

    if (!uploadRes.ok) {
        const errText = await uploadRes.text()
        throw new Error(
            `画像アップロード失敗 (${uploadRes.status}): ${errText} (作成済み richMenuId=${richMenuId})`
        )
    }

    console.log(`画像アップロード成功: richMenuId=${richMenuId}`)

    // 3. 検証（GET /v2/bot/richmenu/list, GET content, getOfficialLineRichMenuList）
    const verification = await verifyRichMenu(token, richMenuId, imageInfo.bytes)
    console.log('VERIFICATION_RESULT:', JSON.stringify(verification, null, 2))
}

main().catch((err) => {
    console.error('ERROR:', err instanceof Error ? err.message : String(err))
    process.exit(1)
})
