import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import { getSwimSkillsMaster } from '@/lib/member-portal-data';
import LevelProgressBar from '@/components/member/LevelProgressBar';
import SwimSkillsAccordion from '@/components/member/SwimSkillsAccordion';

/**
 * 会員マイページ スキル一覧画面（Lv.1〜Lv.20 カリキュラム）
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
    const currentLevel = Math.min(Math.max(Number(student.current_level || 1), 1), 20);
    const currentSkill =
        skills.find((item) => item.level === currentLevel) ||
        skills[0] || {
            level: currentLevel,
            category: '水慣れ',
            title: `ステップ Lv.${currentLevel}`,
            why_important: '',
            goal_connection: '',
            check_points: [],
        };

    const achievedCount = Math.max(currentLevel - 1, 0);
    const progressPercent = Math.round((currentLevel / 20) * 100);

    return (
        <div className="space-y-6 pb-8">
            {/* ページヘッダー・全体進捗サマリー */}
            <section
                aria-labelledby="skills-summary-heading"
                className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <Link
                            href="/member/dashboard"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0E4D64] transition-colors"
                        >
                            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                            <span>ホームへ戻る</span>
                        </Link>
                        <h1
                            id="skills-summary-heading"
                            className="member-heading text-xl sm:text-2xl font-bold text-[#0F172A] mt-2"
                        >
                            水泳スキルマップ
                        </h1>
                        <p className="mt-1 text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569]">
                            {student.full_name} さんの現在の習得ステップと、Lv.1〜20までの練習内容をご確認いただけます。
                        </p>
                    </div>

                    <div className="inline-flex items-baseline gap-1.5 self-start sm:self-auto bg-[#F8FAFC] border border-slate-200 rounded-md px-4 py-2 shrink-0">
                        <span className="text-xs font-semibold text-[#475569]">現在地</span>
                        <span className="text-2xl font-bold text-[#0E4D64] tabular-nums ml-1">
                            Lv.{currentLevel}
                        </span>
                        <span className="text-xs font-medium text-[#475569] tabular-nums">
                            / 20
                        </span>
                    </div>
                </div>

                <div className="mt-5 pt-5 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="inline-block px-2.5 py-0.5 rounded bg-[#0E4D64] text-white text-xs font-semibold">
                                現在の目標
                            </span>
                            <span className="inline-block px-2.5 py-0.5 rounded bg-[#F1F5F9] border border-slate-200 text-xs font-semibold text-[#0E4D64]">
                                {currentSkill.category}
                            </span>
                        </div>
                        <span className="text-xs font-medium text-[#475569] tabular-nums">
                            達成済み {achievedCount}段階（進捗 {progressPercent}%）
                        </span>
                    </div>

                    <p className="member-heading text-lg font-bold text-[#0F172A] mt-2.5 tabular-nums">
                        Lv.{currentSkill.level} {currentSkill.title}
                    </p>

                    <LevelProgressBar currentLevel={currentLevel} className="mt-3" />

                    {/* ステータス凡例 */}
                    <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-[#475569]">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-[#0E4D64]" aria-hidden="true" />
                            <span>現在の目標・達成済み</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span
                                className="w-2.5 h-2.5 rounded-sm bg-[#F1F5F9] border border-slate-200"
                                aria-hidden="true"
                            />
                            <span>これから取り組むステップ</span>
                        </span>
                    </div>
                </div>
            </section>

            {/* Lv.1〜20 アコーディオン本体 */}
            <SwimSkillsAccordion skills={skills} currentLevel={currentLevel} />
        </div>
    );
}
