import { redirect } from 'next/navigation';
import { getCachedProfile } from '@/lib/auth-cache';
import { getGeneratedArticles } from '@/lib/generated-articles-storage';
import { CmsArticleManager } from '@/components/admin/cms/CmsArticleManager';

export const dynamic = 'force-dynamic';

export default async function AdminCmsPage() {
    const { profile } = await getCachedProfile();
    if (profile?.role !== 'admin') {
        redirect('/coach');
    }

    const articles = await getGeneratedArticles();

    return <CmsArticleManager initialArticles={articles} />;
}
