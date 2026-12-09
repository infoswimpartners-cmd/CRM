import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sendGoogleChatMessage } from '../../src/lib/google-chat'

async function runTests() {
    const originalFetch = globalThis.fetch

    try {
        // 1. カードのみ送信時（text = undefined）に payload に text キーが含まれないこと
        {
            const captured: { url: string; body: Record<string, unknown> | null } = {
                url: '',
                body: null,
            }

            globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
                captured.url = String(input)
                captured.body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>
                return new Response(JSON.stringify({ name: 'spaces/TEST/messages/1' }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                })
            }) as typeof fetch

            const cardsV2 = [
                {
                    cardId: 'assigned_detail_test',
                    card: {
                        header: {
                            title: '🏊‍♂️ 体験レッスン アサイン確定',
                            subtitle: 'テスト 太郎 様 ｜ 2026/12/10 10:00',
                        },
                        sections: [
                            {
                                widgets: [
                                    {
                                        buttonList: {
                                            buttons: [
                                                {
                                                    text: '生徒カルテを開く',
                                                    onClick: {
                                                        openLink: {
                                                            url: 'https://member.swim-partners.com/customers/student-123',
                                                        },
                                                    },
                                                },
                                                {
                                                    text: 'スケジュール確認',
                                                    onClick: {
                                                        openLink: {
                                                            url: 'https://member.swim-partners.com/coach/schedule',
                                                        },
                                                    },
                                                },
                                            ],
                                        },
                                    },
                                ],
                            },
                        ],
                    },
                },
            ]

            const ok = await sendGoogleChatMessage(
                'https://chat.googleapis.com/v1/spaces/TEST/messages?key=dummy',
                undefined,
                undefined,
                cardsV2
            )

            assert.equal(ok, true, 'Webhook送信が成功すること')
            assert.equal(captured.url, 'https://chat.googleapis.com/v1/spaces/TEST/messages?key=dummy')
            assert.ok(captured.body, 'リクエストボディが送信されていること')
            const body = captured.body
            assert.equal('text' in body, false, 'カードのみ送信時に payload.text が含まれないこと')
            assert.deepEqual(body.cardsV2, cardsV2, 'cardsV2 がそのまま送信されること')
        }

        // 2. text が空文字の場合も payload に text キーが含まれないこと
        {
            let capturedBody: Record<string, unknown> | null = null

            globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
                capturedBody = JSON.parse(String(init?.body || '{}'))
                return new Response('{}', { status: 200 })
            }) as typeof fetch

            const ok = await sendGoogleChatMessage(
                'https://chat.googleapis.com/v1/spaces/TEST/messages?key=dummy',
                '',
                undefined,
                [{ cardId: 'c1', card: {} }]
            )

            assert.equal(ok, true)
            assert.equal('text' in capturedBody!, false, '空文字textでも payload.text が含まれないこと')
            assert.equal((capturedBody!.cardsV2 as unknown[]).length, 1)
        }

        // 3. 通常のテキスト送信は後方互換性を維持すること
        {
            let capturedBody: Record<string, unknown> | null = null

            globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
                capturedBody = JSON.parse(String(init?.body || '{}'))
                return new Response('{}', { status: 200 })
            }) as typeof fetch

            const ok = await sendGoogleChatMessage(
                'https://chat.googleapis.com/v1/spaces/TEST/messages?key=dummy',
                '通常のテキスト通知'
            )

            assert.equal(ok, true)
            assert.deepEqual(capturedBody, { text: '通常のテキスト通知' })
        }

        // 4. leads.ts のアサイン確定通知実装とルート整合性の検証
        const repoRoot = path.resolve(__dirname, '../..')
        const leadsSource = fs.readFileSync(path.join(repoRoot, 'src/actions/leads.ts'), 'utf-8')

        assert.ok(
            leadsSource.includes('const studentUrl = studentId ? `${siteUrl}/customers/${studentId}` : `${siteUrl}/coach/schedule`'),
            '生徒カルテURLが /customers/${studentId} を指していること'
        )
        assert.ok(
            !leadsSource.includes('${siteUrl}/students/${studentId}'),
            '存在しない /students/${studentId} が残っていないこと'
        )
        assert.ok(
            leadsSource.includes('const scheduleUrl = `${siteUrl}/coach/schedule`'),
            'スケジュール確認URL (/coach/schedule) が維持されていること'
        )
        assert.ok(
            leadsSource.includes('await sendGoogleChatMessage(webhookUrl, undefined, undefined, cardsV2)'),
            'アサイン確定Google Chat通知が text なし（カードのみ）で送信されること'
        )
        assert.ok(
            fs.existsSync(path.join(repoRoot, 'src/app/(dashboard)/customers/[id]/page.tsx')),
            'ポータル側に /customers/[id] ページが存在すること'
        )
        assert.equal(
            fs.existsSync(path.join(repoRoot, 'src/app/(dashboard)/students/[id]/page.tsx')),
            false,
            '/students/[id] ルートは存在しないこと'
        )

        console.log('ALL_TRIAL_ASSIGNED_GCHAT_TESTS_PASSED')
    } finally {
        globalThis.fetch = originalFetch
    }
}

runTests().catch((err) => {
    console.error(err)
    process.exit(1)
})
