import { redirect } from 'next/navigation'
import { authenticateAdminSessionOnly } from '@/lib/google-chat-user-send-auth'
import {
    createSupabaseGoogleChatUserSendStore,
    getGoogleChatUserSendConnectionStatus,
} from '@/lib/google-chat-user-send'
import {
    GoogleChatUserSendConsoleClient,
    type AdminCoachSpaceRow,
} from './GoogleChatUserSendConsoleClient'

export const dynamic = 'force-dynamic'

export default async function GoogleChatUserSendAdminPage(props: {
    searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
    const auth = await authenticateAdminSessionOnly()
    if (!auth.authorized) {
        if (auth.statusCode === 403) {
            redirect('/coach')
        }
        redirect('/login')
    }

    const resolvedParams = props.searchParams ? await props.searchParams : {}
    const oauthSuccess =
        typeof resolvedParams.oauth_success === 'string' ? resolvedParams.oauth_success : null
    const oauthError =
        typeof resolvedParams.oauth_error === 'string' ? resolvedParams.oauth_error : null
    const rejectedEmail =
        typeof resolvedParams.rejected_email === 'string' ? resolvedParams.rejected_email : null

    const store = createSupabaseGoogleChatUserSendStore()
    const [connection, testSpace, coaches, mappings, recentLogs] = await Promise.all([
        getGoogleChatUserSendConnectionStatus({ store }),
        store.getTestSpaceConfig(),
        store.listCoaches(),
        store.listAllCoachSpaceMappings(),
        store.listRecentSendLogs(30),
    ])

    const mappingByCoach = new Map(mappings.map((m) => [m.coachId, m]))
    const coachRows: AdminCoachSpaceRow[] = coaches.map((c) => {
        const mapping = mappingByCoach.get(c.id) ?? null
        return {
            coachId: c.id,
            fullName: c.fullName || '名称未設定',
            email: c.email,
            googleChatEmail: c.googleChatEmail,
            role: c.role,
            spaceName: mapping?.spaceName ?? null,
            spaceDisplayName: mapping?.spaceDisplayName ?? null,
            isEnabled: mapping ? mapping.isEnabled : false,
            configured: Boolean(mapping?.spaceName),
            updatedAt: mapping?.updatedAt ?? null,
        }
    })

    return (
        <GoogleChatUserSendConsoleClient
            initialConnection={connection}
            initialTestSpace={testSpace}
            initialCoaches={coachRows}
            initialLogs={recentLogs}
            oauthSuccess={oauthSuccess}
            oauthError={oauthError}
            rejectedEmail={rejectedEmail}
        />
    )
}
