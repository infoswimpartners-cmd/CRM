import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import { getMemberRecordsAndVideos } from '@/lib/member-portal-data';
import RecordsAndVideosTabs from '@/components/member/RecordsAndVideosTabs';

export default async function ReportsPage({
    searchParams,
}: {
    searchParams?: Promise<{ tab?: string }>;
}) {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        redirect('/member/dashboard');
    }

    const resolvedParams = searchParams ? await searchParams : {};
    const initialTab = resolvedParams?.tab === 'videos' ? 'videos' : 'records';

    const { records, videos } = await getMemberRecordsAndVideos(student.id);

    return (
        <div className="space-y-6 pb-8">
            {/* ページヘッダー */}
            <header className="space-y-3">
                <Link
                    href="/member/dashboard"
                    className="group inline-flex items-center gap-1.5 min-h-[44px] -my-2 text-xs sm:text-sm font-medium text-[#4A657C] hover:text-[#0369A1] whitespace-nowrap transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>ホームへ戻る</span>
                </Link>

                <div className="space-y-1.5">
                    <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                        Lesson Records
                    </p>
                    <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                        レッスン記録・フォーム動画
                    </h1>
                    <p className="text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                        担当コーチからのご連絡と、撮影したフォーム動画をいつでも振り返ることができます。
                    </p>
                </div>
            </header>

            <RecordsAndVideosTabs
                records={records}
                videos={videos}
                initialTab={initialTab}
            />
        </div>
    );
}
