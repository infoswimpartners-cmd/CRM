'use client';

import { useState } from 'react';
import { Monitor, Smartphone, Sparkles, UserCheck } from 'lucide-react';
import '@/app/member/member-portal.css';
import PortalHomeView from '@/components/member/PortalHomeView';
import SwimStepsRoadmap from '@/components/member/SwimStepsRoadmap';
import MemberNewsAndArticlesView from '@/components/member/MemberNewsAndArticlesView';
import RecordsAndVideosTabs from '@/components/member/RecordsAndVideosTabs';
import type {
    PortalArticleCard,
    PortalFormVideo,
    PortalHomeData,
    PortalLessonRecord,
    PortalMemberAnnouncement,
    PortalStepsData,
} from '@/lib/member-portal-data';

export type PreviewPersonaId = 'elem_low' | 'elem_high' | 'adult';
type PreviewTab = 'home' | 'skills' | 'news' | 'reports';
type ViewportMode = 'mobile' | 'desktop';

export interface PreviewPersonaBundle {
    id: PreviewPersonaId;
    label: string;
    description: string;
    diagnostics: {
        ageGroupLabel: string;
        gradeBandLabel: string;
        inferredThemeLabel: string;
        matchedGuideTitles: string[];
        topArticles: Array<{
            title: string;
            score: number;
            reason: string | null;
        }>;
    };
    homeData: PortalHomeData;
    stepsData: PortalStepsData;
    records: PortalLessonRecord[];
    videos: PortalFormVideo[];
    announcements: PortalMemberAnnouncement[];
    articles: PortalArticleCard[];
}

interface MemberPersonalizationPreviewClientProps {
    /** 3パターンの顧客ペルソナ別パーソナライズ結果 */
    personas: PreviewPersonaBundle[];
}

const PREVIEW_SCREEN_TABS: ReadonlyArray<{ id: PreviewTab; label: string }> = [
    { id: 'home', label: 'ホーム' },
    { id: 'skills', label: '練習ガイド' },
    { id: 'news', label: '記事・お知らせ' },
    { id: 'reports', label: '記録・動画' },
];

/**
 * 管理者専用：顧客タイプ別のマイページ表示・パーソナライズ結果を比較確認するプレビューUI
 */
export default function MemberPersonalizationPreviewClient({
    personas,
}: MemberPersonalizationPreviewClientProps) {
    const [selectedPersonaId, setSelectedPersonaId] = useState<PreviewPersonaId>(
        personas[0]?.id ?? 'elem_low'
    );
    const [activeScreen, setActiveScreen] = useState<PreviewTab>('home');
    const [viewportMode, setViewportMode] = useState<ViewportMode>('mobile');

    const currentPersona =
        personas.find((p) => p.id === selectedPersonaId) ?? personas[0];

    if (!currentPersona) return null;

    return (
        <div className="space-y-6">
            {/* コントロール＆診断パネル */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-700">
                            <UserCheck className="w-4 h-4 shrink-0" />
                            <span>Admin Preview Only (架空サンプルデータ使用)</span>
                        </div>
                        <h2 className="text-base sm:text-lg font-bold text-slate-900">
                            顧客パーソナライズ表示の切り替え確認
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600">
                            実顧客アカウントのデータを変更・閲覧せず、年齢層・学齢帯・直近のコーチ連絡に応じて記事・学校体育目安・練習ガイドがどう出し分けられるかを確認できます。
                        </p>
                    </div>

                    {/* 画面幅切替 */}
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1 self-start shrink-0">
                        <button
                            type="button"
                            onClick={() => setViewportMode('mobile')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                viewportMode === 'mobile'
                                    ? 'bg-sky-700 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>スマホ幅 (375px)</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewportMode('desktop')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                viewportMode === 'desktop'
                                    ? 'bg-sky-700 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Monitor className="w-3.5 h-3.5" />
                            <span>PC幅</span>
                        </button>
                    </div>
                </div>

                {/* 顧客タイプ切替ボタン */}
                <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700">1. 顧客タイプを選択</p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {personas.map((persona) => {
                            const isSelected = persona.id === currentPersona.id;
                            return (
                                <button
                                    key={persona.id}
                                    type="button"
                                    onClick={() => setSelectedPersonaId(persona.id)}
                                    className={`text-left rounded-xl border p-3.5 transition-colors ${
                                        isSelected
                                            ? 'border-sky-600 bg-sky-50'
                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                    }`}
                                >
                                    <p className="text-sm font-bold text-slate-900">
                                        {persona.label}
                                    </p>
                                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                        {persona.description}
                                    </p>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* パーソナライズ判定ロジックの可視化 */}
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900">
                        <Sparkles className="w-4 h-4 text-sky-700 shrink-0" />
                        <span>この顧客に対するパーソナライズ判定結果</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="bg-white border border-sky-100 rounded-lg p-3">
                            <p className="text-slate-500">年齢層 / 学齢目安</p>
                            <p className="font-bold text-slate-900 mt-1">
                                {currentPersona.diagnostics.ageGroupLabel} ／{' '}
                                {currentPersona.diagnostics.gradeBandLabel}
                            </p>
                        </div>
                        <div className="bg-white border border-sky-100 rounded-lg p-3">
                            <p className="text-slate-500">推定テーマ（動的）</p>
                            <p className="font-bold text-slate-900 mt-1">
                                {currentPersona.diagnostics.inferredThemeLabel}
                            </p>
                        </div>
                        <div className="bg-white border border-sky-100 rounded-lg p-3">
                            <p className="text-slate-500">自動抽出された練習ガイド</p>
                            <p className="font-bold text-slate-900 mt-1 line-clamp-2">
                                {currentPersona.diagnostics.matchedGuideTitles.length > 0
                                    ? currentPersona.diagnostics.matchedGuideTitles.join(' / ')
                                    : '該当なし'}
                            </p>
                        </div>
                    </div>

                    <div className="bg-white border border-sky-100 rounded-lg p-3 space-y-1.5">
                        <p className="text-xs font-semibold text-slate-600">
                            おすすめ記事ランキング上位3件（本番公開中記事に対する実スコア）
                        </p>
                        {currentPersona.diagnostics.topArticles.length > 0 ? (
                            <ol className="space-y-1 text-xs">
                                {currentPersona.diagnostics.topArticles.map((item, idx) => (
                                    <li
                                        key={idx}
                                        className="flex flex-wrap items-center justify-between gap-2 text-slate-800"
                                    >
                                        <span className="font-medium">
                                            {idx + 1}. {item.title}
                                        </span>
                                        <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                                            スコア {item.score}
                                            {item.reason ? `・${item.reason}` : ''}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        ) : (
                            <p className="text-xs text-slate-500">
                                公開中の会員ポータル対象記事がありません。
                            </p>
                        )}
                    </div>
                </div>

                {/* プレビュー画面切替タブ */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                    {PREVIEW_SCREEN_TABS.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveScreen(tab.id)}
                            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold border transition-colors ${
                                activeScreen === tab.id
                                    ? 'bg-sky-700 border-sky-700 text-white'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* 本番と同一コンポーネントを使ったマイページ描画エリア */}
            <div className="bg-slate-100 border border-slate-200 rounded-2xl p-3 sm:p-6">
                <div
                    className={
                        viewportMode === 'mobile'
                            ? 'w-full max-w-[375px] mx-auto bg-[#F3FAFE] border-[6px] border-[#0F2940] rounded-[28px] overflow-hidden'
                            : 'w-full max-w-5xl mx-auto bg-[#F3FAFE] border border-[#CFE7F5] rounded-2xl overflow-hidden'
                    }
                >
                    <div className="member-portal-root px-3.5 sm:px-6 py-5 text-[#0F2940]">
                        {activeScreen === 'home' && (
                            <PortalHomeView
                                key={`home-${currentPersona.id}`}
                                data={currentPersona.homeData}
                            />
                        )}
                        {activeScreen === 'skills' && (
                            <SwimStepsRoadmap
                                key={`skills-${currentPersona.id}`}
                                data={currentPersona.stepsData}
                            />
                        )}
                        {activeScreen === 'news' && (
                            <MemberNewsAndArticlesView
                                key={`news-${currentPersona.id}`}
                                announcements={currentPersona.announcements}
                                articles={currentPersona.articles}
                                initialTab="articles"
                            />
                        )}
                        {activeScreen === 'reports' && (
                            <RecordsAndVideosTabs
                                key={`reports-${currentPersona.id}`}
                                records={currentPersona.records}
                                videos={currentPersona.videos}
                                initialTab="videos"
                            />
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
