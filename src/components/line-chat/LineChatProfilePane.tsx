'use client';

import React, { useEffect, useState } from 'react';
import {
    ExternalLink,
    Loader2,
    Plus,
    Save,
    Tag,
    User,
    X,
} from 'lucide-react';
import type { LineChatContactProfile } from '@/actions/line-chat-app';

const STATUS_OPTIONS = [
    { value: 'friend_only', label: 'LINE友だち(未申込)' },
    { value: 'inquired', label: '問い合わせ・相談中' },
    { value: 'applied', label: '体験申込済' },
    { value: 'trial_pending', label: '体験日程調整中' },
    { value: 'trial_confirmed', label: '体験確定' },
    { value: 'trial_done', label: '体験受講済' },
    { value: 'active', label: '本会員(受講中)' },
    { value: 'resting', label: '休会中' },
    { value: 'withdrawn', label: '退会済' },
];

const STANDARD_TAG_CHOICES = [
    { value: 'inquired', label: '問い合わせ・相談中' },
    { value: 'richmenu_consult', label: 'リッチメニュー相談' },
    { value: 'trial_form_viewed', label: 'フォーム閲覧' },
    { value: 'trial_form_confirmed', label: '確認済未申込' },
    { value: 'trial_applied', label: '体験申込完了' },
    { value: 'trial_done', label: '体験受講後' },
    { value: 'friend_only', label: '友だち追加のみ' },
    { value: 'referral_lead', label: '紹介経由' },
    { value: 'audience:kids', label: 'キッズ' },
    { value: 'audience:adult', label: '大人' },
];

const TAG_LABEL_MAP: Record<string, string> = {
    inquired: '問い合わせ・相談中',
    richmenu_consult: 'リッチメニュー相談',
    richmenu_consult_followup_sent: '相談未返信フォロー済',
    trial_form_viewed: 'フォーム閲覧',
    trial_form_confirmed: '確認済未申込',
    trial_applied: '体験申込完了',
    trial_done: '体験受講後',
    friend_only: '友だち追加のみ',
    referral_lead: '紹介経由',
    cart_recovery_sent: 'カゴ落ち送信済',
    confirm_abandon_recovery_sent: '確認後即時送信済',
    confirm_30m_followup_sent: '確認後30分フォロー済',
    inactive_follow_recovery_sent: '追加1時間フォロー済',
    'audience:kids': 'キッズ',
    'audience:adult': '大人',
};

const STATUS_LABEL_MAP: Record<string, string> = Object.fromEntries(
    STATUS_OPTIONS.map((o) => [o.value, o.label])
);

interface LineChatProfilePaneProps {
    profile: LineChatContactProfile | null;
    isLoading: boolean;
    isAdmin: boolean;
    isOfficialChannel: boolean;
    isSavingProfile: boolean;
    isUpdatingTag: boolean;
    onSaveProfile: (payload: {
        status?: string;
        notes?: string;
        customDisplayName?: string;
        stopStepDelivery?: boolean;
    }) => Promise<void>;
    onUpdateTag: (tagName: string, action: 'add' | 'remove') => Promise<void>;
    onCloseMobile?: () => void;
}

export const LineChatProfilePane = React.memo(function LineChatProfilePane({
    profile,
    isLoading,
    isAdmin,
    isOfficialChannel,
    isSavingProfile,
    isUpdatingTag,
    onSaveProfile,
    onUpdateTag,
    onCloseMobile,
}: LineChatProfilePaneProps) {
    const [displayName, setDisplayName] = useState('');
    const [status, setStatus] = useState('friend_only');
    const [notes, setNotes] = useState('');
    const [stopStep, setStopStep] = useState(false);
    const [selectedTagToAdd, setSelectedTagToAdd] = useState('');

    useEffect(() => {
        if (!profile) return;
        setDisplayName(profile.student?.fullName || profile.displayName || '');
        setStatus(profile.customStatus || profile.student?.status || 'friend_only');
        setNotes(profile.customNotes ?? profile.student?.notes ?? '');
        setStopStep(profile.stepState ? profile.stepState.step_stage === -1 : false);
    }, [profile]);

    if (isLoading) {
        return (
            <div className="flex h-full items-center justify-center p-6 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin mr-2 shrink-0" aria-hidden="true" />
                <span className="text-xs">カルテを読み込み中...</span>
            </div>
        );
    }

    if (!profile) {
        return (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-400">
                <User className="h-8 w-8 mb-2 opacity-40" aria-hidden="true" />
                <p className="text-xs">スレッドを選択すると顧客カルテが表示されます</p>
            </div>
        );
    }

    const availableTags = STANDARD_TAG_CHOICES.filter(
        (t) => !profile.tags.includes(t.value)
    );

    const handleSaveSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await onSaveProfile({
            customDisplayName: displayName.trim() || undefined,
            status,
            notes,
            stopStepDelivery: isOfficialChannel ? stopStep : undefined,
        });
    };

    return (
        <div
            className="flex h-full flex-col overflow-hidden bg-white border-l border-slate-200"
            style={{ scrollbarWidth: 'thin', scrollbarColor: '#94a3b8 transparent' }}
        >
            {/* ヘッダー */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                    <User className="h-4 w-4 text-slate-600 shrink-0" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-slate-800 truncate">
                        顧客カルテ
                    </h2>
                </div>
                {onCloseMobile && (
                    <button
                        type="button"
                        onClick={onCloseMobile}
                        aria-label="カルテを閉じる"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0 lg:hidden"
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {/* 基本情報 */}
                <section className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-slate-900 break-words">
                                {profile.student?.fullName || profile.displayName}
                            </p>
                            {profile.student?.studentNumber && (
                                <p className="text-xs font-mono text-slate-500 mt-0.5">
                                    会員番号: {profile.student.studentNumber}
                                </p>
                            )}
                        </div>
                        <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold border whitespace-nowrap shrink-0 ${
                                profile.followStatus === 'following'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : profile.followStatus === 'unfollowed'
                                        ? 'bg-slate-100 text-slate-500 border-slate-200'
                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                        >
                            {profile.followStatus === 'following'
                                ? '友だち中'
                                : profile.followStatus === 'unfollowed'
                                    ? 'ブロック'
                                    : '不明'}
                        </span>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs text-slate-700">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 shrink-0">ステータス</span>
                            <span className="font-semibold text-right truncate">
                                {STATUS_LABEL_MAP[profile.student?.status || profile.customStatus || ''] ||
                                    profile.student?.status ||
                                    profile.customStatus ||
                                    '未設定'}
                            </span>
                        </div>
                        {profile.student?.coachName && (
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 shrink-0">担当コーチ</span>
                                <span className="font-medium text-right truncate">
                                    {profile.student.coachName}
                                </span>
                            </div>
                        )}
                        {profile.student?.planName && (
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 shrink-0">プラン</span>
                                <span className="font-medium text-right truncate">
                                    {profile.student.planName}
                                </span>
                            </div>
                        )}
                        {profile.lead?.area && (
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 shrink-0">希望エリア</span>
                                <span className="font-medium text-right truncate">
                                    {profile.lead.area}
                                </span>
                            </div>
                        )}
                        {isOfficialChannel && profile.stepState && (
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 shrink-0">ステップ配信</span>
                                <span
                                    className={`font-semibold whitespace-nowrap ${
                                        profile.stepState.step_stage === -1
                                            ? 'text-slate-500'
                                            : 'text-emerald-700'
                                    }`}
                                >
                                    {profile.stepState.step_stage === -1
                                        ? '停止中'
                                        : `進行中 (Stage ${profile.stepState.step_stage})`}
                                </span>
                            </div>
                        )}
                    </div>

                    {isAdmin && profile.student?.id && (
                        <a
                            href={`/admin/students/${profile.student.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>CRM生徒詳細を別タブで開く</span>
                        </a>
                    )}
                </section>

                {/* タグ管理 */}
                <section className="space-y-2.5 border-t border-slate-100 pt-4">
                    <div className="flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                        <h3 className="text-xs font-bold text-slate-700">タグ</h3>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                        {profile.tags.length === 0 ? (
                            <span className="text-xs text-slate-400">付与されたタグはありません</span>
                        ) : (
                            profile.tags.map((tag) => (
                                <span
                                    key={tag}
                                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                                >
                                    <span>{TAG_LABEL_MAP[tag] || tag}</span>
                                    {isAdmin && (
                                        <button
                                            type="button"
                                            disabled={isUpdatingTag}
                                            onClick={() => onUpdateTag(tag, 'remove')}
                                            aria-label={`${TAG_LABEL_MAP[tag] || tag}を削除`}
                                            className="text-slate-400 hover:text-rose-600 disabled:opacity-40"
                                        >
                                            <X className="h-3 w-3" aria-hidden="true" />
                                        </button>
                                    )}
                                </span>
                            ))
                        )}
                    </div>

                    {isAdmin && availableTags.length > 0 && (
                        <div className="flex items-center gap-1.5">
                            <label htmlFor="line-chat-add-tag" className="sr-only">
                                追加するタグを選択
                            </label>
                            <select
                                id="line-chat-add-tag"
                                value={selectedTagToAdd}
                                onChange={(e) => setSelectedTagToAdd(e.target.value)}
                                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-[#06C755] focus:outline-none"
                            >
                                <option value="">タグを選択...</option>
                                {availableTags.map((t) => (
                                    <option key={t.value} value={t.value}>
                                        {t.label}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                disabled={!selectedTagToAdd || isUpdatingTag}
                                onClick={async () => {
                                    if (!selectedTagToAdd) return;
                                    const tag = selectedTagToAdd;
                                    setSelectedTagToAdd('');
                                    await onUpdateTag(tag, 'add');
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-800 px-2.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
                            >
                                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>追加</span>
                            </button>
                        </div>
                    )}
                </section>

                {/* 管理者向け編集フォーム */}
                {isAdmin && (
                    <form
                        onSubmit={handleSaveSubmit}
                        className="space-y-3 border-t border-slate-100 pt-4"
                    >
                        <h3 className="text-xs font-bold text-slate-700">対応ステータス・メモ</h3>

                        <div className="space-y-1">
                            <label
                                htmlFor="line-chat-profile-name"
                                className="block text-[11px] font-medium text-slate-600"
                            >
                                表示名
                            </label>
                            <input
                                id="line-chat-profile-name"
                                type="text"
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#06C755] focus:outline-none"
                            />
                        </div>

                        <div className="space-y-1">
                            <label
                                htmlFor="line-chat-profile-status"
                                className="block text-[11px] font-medium text-slate-600"
                            >
                                ステータス
                            </label>
                            <select
                                id="line-chat-profile-status"
                                value={status}
                                onChange={(e) => setStatus(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#06C755] focus:outline-none"
                            >
                                {STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {isOfficialChannel && (
                            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={stopStep}
                                    onChange={(e) => setStopStep(e.target.checked)}
                                    className="rounded border-slate-300 text-[#06C755] focus:ring-[#06C755]"
                                />
                                <span>自動ステップ配信を停止する</span>
                            </label>
                        )}

                        <div className="space-y-1">
                            <label
                                htmlFor="line-chat-profile-notes"
                                className="block text-[11px] font-medium text-slate-600"
                            >
                                対応メモ
                            </label>
                            <textarea
                                id="line-chat-profile-notes"
                                rows={4}
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="ヒアリング内容や引き継ぎ事項を入力..."
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#06C755] focus:outline-none resize-y"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={isSavingProfile}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#06C755] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#05b34c] disabled:opacity-50 whitespace-nowrap"
                        >
                            {isSavingProfile ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                            ) : (
                                <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span>{isSavingProfile ? '保存中...' : 'カルテを保存'}</span>
                        </button>
                    </form>
                )}

                <div className="border-t border-slate-100 pt-3">
                    <p className="text-[10px] font-mono text-slate-400 break-all">
                        LINE ID: {profile.lineUserId}
                    </p>
                </div>
            </div>
        </div>
    );
});
