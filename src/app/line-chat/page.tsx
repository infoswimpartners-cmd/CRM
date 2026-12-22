import { redirect } from 'next/navigation';
import { getCachedProfile } from '@/lib/auth-cache';
import { listNormalizedLineChannels } from '@/lib/line-channel-store';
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

    const params = await searchParams;
    const allChannels = await listNormalizedLineChannels();
    const visibleChannels = isAdmin
        ? allChannels
        : allChannels.filter(
              (ch) => ch.channelType === 'coach' && ch.coachId === user.id
          );

    return (
        <LineChatWorkspace
            initialActor={{
                userId: user.id,
                role,
                fullName: profile.full_name || 'スタッフ',
                isAdmin,
            }}
            initialChannels={visibleChannels}
            initialChannelParam={params.channel || null}
            initialContactParam={params.contact || null}
            initialUserParam={params.user || null}
        />
    );
}
