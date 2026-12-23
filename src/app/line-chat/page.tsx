import { redirect } from 'next/navigation';
import { getCachedProfile } from '@/lib/auth-cache';
import { listNormalizedLineChannels } from '@/lib/line-channel-store';
import { loadLineChatInitialDataAction } from '@/actions/line-chat-app';
import { LineChatWorkspace } from '@/components/line-chat/LineChatWorkspace';

export const dynamic = 'force-dynamic';

interface LineChatPageProps {
    searchParams: Promise<{
        channel?: string;
        contact?: string;
        user?: string;
    }>;
}

export default async function LineChatPage({ searchParams }: LineChatPageProps) {
    const { user, userError, profile } = await getCachedProfile();

    if (!user || userError) {
        redirect('/login?redirectTo=%2Fline-chat');
    }

    const role = String(profile?.role || '');
    const isAdmin = role === 'admin' || role === 'owner';
    const isCoach = role === 'coach';

    if (!profile || (!isAdmin && !isCoach)) {
        redirect('/');
    }

    const [params, allChannels] = await Promise.all([
        searchParams,
        listNormalizedLineChannels(),
    ]);
    const visibleChannels = isAdmin
        ? allChannels
        : allChannels.filter(
              (ch) => ch.channelType === 'coach' && ch.coachId === user.id
          );

    const initialChannelParam = params.channel || null;
    const initialContactParam = params.contact || null;
    const initialUserParam = params.user || null;

    // 初期チャンネルを決定し、SSR内でスレッド一覧・ディープリンク先会話/カルテを並列先読み
    const resolvedInitialChannel =
        (initialChannelParam &&
            visibleChannels.find(
                (c) => c.id === initialChannelParam || c.channelKey === initialChannelParam
            )) ||
        visibleChannels[0] ||
        null;

    const initialState = resolvedInitialChannel
        ? await loadLineChatInitialDataAction({
              channelId: resolvedInitialChannel.id,
              contactParam: initialContactParam,
              userParam: initialUserParam,
              threadLimit: 100,
              messageLimit: 50,
          })
        : null;

    return (
        <LineChatWorkspace
            initialActor={{
                userId: user.id,
                role,
                fullName: profile.full_name || 'スタッフ',
                isAdmin,
            }}
            initialChannels={visibleChannels}
            initialChannelParam={initialChannelParam}
            initialContactParam={initialContactParam}
            initialUserParam={initialUserParam}
            initialThreads={initialState?.success ? initialState.threads : undefined}
            initialSelectedContactId={
                initialState?.success ? initialState.selectedContactId ?? null : undefined
            }
            initialMessages={initialState?.success ? initialState.messages : undefined}
            initialProfile={
                initialState?.success ? initialState.profile ?? null : undefined
            }
            initialHasMoreMessages={
                initialState?.success ? initialState.hasMoreMessages ?? false : undefined
            }
        />
    );
}
