import { redirect } from 'next/navigation';
import { getCachedProfile } from '@/lib/auth-cache';
import { CmsArticleEditor } from '@/components/admin/cms/CmsArticleEditor';

export const dynamic = 'force-dynamic';

export default async function AdminCmsNewArticlePage() {
    const { profile } = await getCachedProfile();
    if (profile?.role !== 'admin') {
        redirect('/coach');
    }

    return <CmsArticleEditor article={null} />;
}
