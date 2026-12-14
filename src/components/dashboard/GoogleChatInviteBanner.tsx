import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    ONBOARDING_CONFIG_PREFIX,
    computeGoogleChatInviteState,
    parseOnboardingProgress,
} from '@/lib/coach-onboarding'
import { MessageSquare, ExternalLink, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface GoogleChatInviteBannerProps {
    userId: string
}

/**
 * コーチポータル用：Google Chatスペース参加リンクが登録済みかつ未参加の場合のみ表示する参加導線バナー。
 * 参加リンク未登録時・参加済み時は非表示。
 */
export async function GoogleChatInviteBanner({ userId }: GoogleChatInviteBannerProps) {
    try {
        const adminClient = createAdminClient()
        const { data: cfg } = await adminClient
            .from('app_configs')
            .select('value')
            .eq('key', `${ONBOARDING_CONFIG_PREFIX}${userId}`)
            .maybeSingle()

        const progress = parseOnboardingProgress(cfg?.value)
        const inviteState = computeGoogleChatInviteState(progress)

        // 参加リンク未登録時、またはすでに参加済みの場合は非表示
        if (!inviteState.spaceUrl || inviteState.isJoined) {
            return null
        }

        return (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <MessageSquare className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                        <p className="text-xs sm:text-sm font-bold text-blue-950 leading-snug">
                            Google Chat 専用スペースへの参加が未確認です
                        </p>
                        <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                            招待メールが見つからない場合も、右のボタンからそのままスペースに参加できます。
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                        asChild
                        size="sm"
                        className="h-9 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl gap-1.5"
                    >
                        <a
                            href={inviteState.spaceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                            スペースに参加する
                        </a>
                    </Button>
                    <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-9 text-xs font-semibold bg-white border-blue-200 text-blue-800 hover:bg-blue-50 rounded-xl gap-1"
                    >
                        <Link href="/coach/onboarding?view=guide">
                            STEP 5を開く
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                        </Link>
                    </Button>
                </div>
            </div>
        )
    } catch {
        return null
    }
}
