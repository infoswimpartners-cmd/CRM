import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import { getSwimSkillsMaster } from '@/lib/member-portal-data';
import SwimSkillsAccordion from '@/components/member/SwimSkillsAccordion';

/**
 * 会員マイページ スキル解説ページ
 * レベル・進捗表示は設けず、各練習ステップの目的と習得の目安をわかりやすく案内する。
 */
export default async function MemberSkillsPage() {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        redirect('/member/dashboard');
    }

    const skills = await getSwimSkillsMaster();

    return (
        <div className="space-y-6 pb-8">
            {/* ページヘッダー（LP準拠 SOELU式） */}
            <section
                aria-labelledby="skills-guide-heading"
                className="bg-white border border-[#E6E2DC] rounded-2xl p-5 sm:p-7"
            >
                <Link
                    href="/member/dashboard"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0E4D64] transition-colors"
                >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>ホームへ戻る</span>
                </Link>

                <p className="mt-3 text-xs font-semibold tracking-widest uppercase text-[#0E4D64]">
                    Skills Guide
                </p>
                <h1
                    id="skills-guide-heading"
                    className="member-heading text-xl sm:text-2xl font-bold text-[#2D3748] mt-1"
                >
                    水泳スキルの練習解説
                </h1>
                <p className="mt-2 text-[15px] leading-[1.85] tracking-[0.02em] text-[#64748B]">
                    スイムパートナーズで取り組む練習テーマについて、「なぜこの練習が必要なのか」「学校水泳や25m完泳にどう繋がるか」をカテゴリー別にご確認いただけます。
                </p>
            </section>

            {/* スキル解説アコーディオン（レベル表示なし） */}
            <SwimSkillsAccordion skills={skills} />
        </div>
    );
}
