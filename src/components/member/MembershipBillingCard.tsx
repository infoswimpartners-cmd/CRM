'use client';

import { useState } from 'react';
import { Calendar, CreditCard, LogOut, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import type { PortalQuotaSummary } from '@/lib/member-portal-data';

interface MembershipBillingCardProps {
    /** 契約プラン・受講枠・次回請求サマリー */
    quota: PortalQuotaSummary;
}

/**
 * 日付文字列（YYYY-MM-DD または ISO文字列）をJST基準の「YYYY年M月D日」形式に整形する
 */
function formatJapaneseDate(dateStr: string | null): string {
    if (!dateStr) return '未設定';
    const ymdMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
        return `${Number(ymdMatch[1])}年${Number(ymdMatch[2])}月${Number(ymdMatch[3])}日`;
    }
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return dateStr;
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
    }).format(parsed);
}

/**
 * スケジュール日時（ISO文字列）をJST基準の「M月D日 (曜) HH:mm」形式に整形する
 */
function formatScheduleDateTime(isoStr: string): string {
    const parsed = new Date(isoStr);
    if (Number.isNaN(parsed.getTime())) return isoStr;
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(parsed);
}

/**
 * ご契約プラン・今月の受講枠・次回ご請求予定額カード
 */
export default function MembershipBillingCard({ quota }: MembershipBillingCardProps) {
    const hasMonthlyQuota = !quota.isSinglePlan && !quota.isPackage && quota.effectiveQuota > 0;
    const progressPercent = hasMonthlyQuota
        ? Math.min(100, Math.round((quota.usedSessions / quota.effectiveQuota) * 100))
        : 0;

    return (
        <section
            aria-labelledby="billing-plan-heading"
            className="bg-white border border-[#CFE7F5] rounded-2xl p-5 sm:p-7 space-y-6"
        >
            {/* セクション見出し */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#CFE7F5]">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-[#E8F6FD] border border-[#CFE7F5] flex items-center justify-center shrink-0 text-[#0277B6]">
                        <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div>
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0369A1]">
                            Monthly Plan
                        </p>
                        <h2
                            id="billing-plan-heading"
                            className="member-heading text-lg font-bold text-[#0F2940]"
                        >
                            ご契約プラン・今月の受講枠
                        </h2>
                    </div>
                </div>
                <span className="self-start sm:self-auto inline-flex items-center px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] whitespace-nowrap shrink-0">
                    {quota.isPackage
                        ? '回数券・パッケージ'
                        : quota.isSinglePlan
                          ? '単発・未契約'
                          : '月謝会員プラン'}
                </span>
            </div>

            {/* 現在のプラン名と月額・次回更新日 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl bg-[#F3FAFE] border border-[#CFE7F5] p-4 sm:p-5">
                <div className="min-w-0">
                    <p className="text-xs font-medium text-[#4A657C]">ご契約プラン</p>
                    <p className="member-heading text-lg font-bold text-[#0F2940] mt-1">
                        {quota.planName}
                    </p>
                </div>

                <div className="min-w-0">
                    <p className="text-xs font-medium text-[#4A657C]">月額基本料金</p>
                    <p className="text-lg font-bold text-[#0277B6] member-tabular tabular-nums mt-1">
                        ¥{quota.monthlyFee.toLocaleString()}
                    </p>
                </div>

                <div className="min-w-0">
                    <p className="text-xs font-medium text-[#4A657C]">次回更新日</p>
                    <p className="text-base font-bold text-[#0F2940] member-tabular tabular-nums mt-1">
                        {formatJapaneseDate(quota.billingCycleEnd)}
                    </p>
                </div>
            </div>

            {/* 今月の受講枠サマリー */}
            {hasMonthlyQuota ? (
                <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#0F2940]">今月の受講枠</h3>
                        <span className="text-xs font-medium text-[#4A657C] member-tabular tabular-nums">
                            残り {quota.remainingSessions}回 / 合計 {quota.effectiveQuota}回
                        </span>
                    </div>

                    {/* 消化状況プログレスバー */}
                    <div
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={quota.effectiveQuota}
                        aria-valuenow={quota.usedSessions}
                        aria-label="今月の受講枠消化状況"
                        className="w-full h-3 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] overflow-hidden"
                    >
                        <div
                            className="member-progress-fill h-full bg-[#0277B6] rounded-full"
                            style={{ width: `${progressPercent}%` }}
                        />
                    </div>

                    {/* 4項目の内訳グリッド */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                        <div className="rounded-xl border border-[#CFE7F5] bg-white px-3.5 py-3 sm:px-4 sm:py-3.5">
                            <p className="text-xs text-[#4A657C]">今月基本枠</p>
                            <p className="text-base sm:text-lg font-bold text-[#0F2940] member-tabular tabular-nums mt-0.5">
                                {quota.monthlyQuota}回
                            </p>
                        </div>

                        <div className="rounded-xl border border-[#CFE7F5] bg-white px-3.5 py-3 sm:px-4 sm:py-3.5">
                            <p className="text-xs text-[#4A657C]">前月繰越枠</p>
                            <p className="text-base sm:text-lg font-bold text-[#0F2940] member-tabular tabular-nums mt-0.5">
                                {quota.rolloverCount}回
                            </p>
                        </div>

                        <div className="rounded-xl border border-[#CFE7F5] bg-white px-3.5 py-3 sm:px-4 sm:py-3.5">
                            <p className="text-xs text-[#4A657C]">今月消化回数</p>
                            <p className="text-base sm:text-lg font-bold text-[#0F2940] member-tabular tabular-nums mt-0.5">
                                {quota.usedSessions}回
                            </p>
                        </div>

                        <div className="rounded-xl border border-[#0277B6] bg-[#E8F6FD] px-3.5 py-3 sm:px-4 sm:py-3.5">
                            <p className="text-xs font-medium text-[#0369A1]">今月残回数</p>
                            <p className="text-base sm:text-lg font-bold text-[#0277B6] member-tabular tabular-nums mt-0.5">
                                {quota.remainingSessions}回
                            </p>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] p-4 sm:p-5 text-[15px] leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                    現在のプランでは月次の固定回数枠はありません。受講したレッスンごとに明細が表示されます。
                </div>
            )}

            {/* 未請求追加レッスン明細・次回請求予定額 */}
            <div className="pt-4 border-t border-[#CFE7F5] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-[#0F2940]">次回ご請求予定額</h3>
                        <p className="text-xs text-[#4A657C] mt-0.5">
                            月額基本料金と未請求の追加レッスン代金の合算額です。
                        </p>
                    </div>
                    <p className="text-2xl font-bold text-[#0277B6] member-tabular tabular-nums shrink-0">
                        ¥{quota.nextBillingAmount.toLocaleString()}
                    </p>
                </div>

                <div className="space-y-2.5">
                    <h4 className="text-xs font-bold text-[#4A657C]">
                        {quota.isSinglePlan ? '未請求レッスン明細' : '未請求の追加レッスン明細'}
                    </h4>

                    {quota.pendingSchedules.length > 0 ? (
                        <ul className="space-y-2.5">
                            {quota.pendingSchedules.map((schedule) => (
                                <li
                                    key={schedule.id}
                                    className="flex items-center justify-between gap-3 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] px-4 py-3"
                                >
                                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                        <Calendar
                                            className="w-4 h-4 text-[#0277B6] shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm font-bold text-[#0F2940] member-tabular tabular-nums">
                                                {formatScheduleDateTime(schedule.start_time)}
                                            </p>
                                            <p className="text-xs text-[#4A657C] truncate">
                                                {schedule.title}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="text-sm font-bold text-[#0F2940] member-tabular tabular-nums whitespace-nowrap shrink-0">
                                        ¥{schedule.price.toLocaleString()}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] px-4 py-3.5 text-xs sm:text-sm text-[#4A657C]">
                            現在、未請求の追加レッスンはありません。
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

/**
 * Supabase Auth と NextAuth の両方をサインアウトし、ログイン画面へ遷移するボタン
 */
export function MemberLogoutButton() {
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const handleLogout = async () => {
        if (isLoggingOut) return;
        setIsLoggingOut(true);
        try {
            const supabase = createClient();
            await supabase.auth.signOut();
        } catch (error) {
            console.error('Supabase signOut error:', error);
        } finally {
            await nextAuthSignOut({ callbackUrl: '/member/login' });
        }
    };

    return (
        <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3 rounded-full border border-[#CFE7F5] bg-white hover:bg-rose-50 hover:border-rose-200 text-xs sm:text-sm font-bold leading-snug text-center text-[#4A657C] hover:text-rose-700 disabled:opacity-60 sm:whitespace-nowrap transition-colors duration-300"
        >
            {isLoggingOut ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{isLoggingOut ? 'ログアウト中...' : 'ログアウト'}</span>
        </button>
    );
}
