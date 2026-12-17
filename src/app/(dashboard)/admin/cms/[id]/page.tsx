import { notFound, redirect } from 'next/navigation';
import { getCachedProfile } from '@/lib/auth-cache';
import { getGeneratedArticleById } from '@/lib/generated-articles-storage';
import { CmsArticleEditor } from '@/components/admin/cms/CmsArticleEditor';

export const dynamic = 'force-dynamic';

interface PageProps {
    params: Promise<{ id: string }>;
}

export default async function AdminCmsEditArticlePage({ params }: PageProps) {
    const { profile } = await getCachedProfile();
    if (profile?.role !== 'admin') {
        redirect('/coach');
    }

    const { id } = await params;
    const decodedId = decodeURIComponent(id);
    const article = await getGeneratedArticleById(decodedId);

    if (!article) {
        notFound();
    }

    return <CmsArticleEditor article={article} />;
}
