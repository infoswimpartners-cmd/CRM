'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, Building2, Check } from 'lucide-react';
import { sendFormTrackingEvent } from '@/lib/form-tracking-client';

export interface CorporateSegmentOption {
    id: 'school' | 'preschool' | 'facility' | 'company';
    shortLabel: string;
    label: string;
    headline: string;
    summary: string;
    points: string[];
    recommendedService: '指導受託' | 'コーチ派遣' | 'まずは相談したい';
}

export const CORPORATE_SEGMENT_OPTIONS: CorporateSegmentOption[] = [
    {
        id: 'school',
        shortLabel: '学校・インター',
        label: '学校・インターナショナルスクール',
        headline: '限られた授業回数で、安全に泳力差へ対応',
        summary:
            '小学校・中学校・インターナショナルスクールの水泳授業に合わせ、初回レベル測定・グループ分けから期間末の成長評価まで一貫して対応します。',
        points: [
            '水が苦手な児童から経験者まで泳力別に少人数指導',
            '教員の監視・指導負担を軽減し安全管理を徹底',
            '英語での指導（オールイングリッシュ）にも対応可能',
        ],
        recommendedService: '指導受託',
    },
    {
        id: 'preschool',
        shortLabel: '幼稚園・保育園・学童',
        label: '幼稚園・保育園・学童',
        headline: '無理のない水慣れで「プールが楽しい」を育む',
        summary:
            '幼児・低学年のお子さまが怖がらずに取り組めるスモールステップ指導を実施。園や学童の保育方針・安全基準に合わせてカリキュラムを設計します。',
        points: [
            '顔つけを強制しない遊び感覚の水慣れプログラム',
            '引率スタッフ様との事前動線・安全確認を徹底',
            '季節プール・外部温水プールいずれの形式も相談可',
        ],
        recommendedService: '指導受託',
    },
    {
        id: 'facility',
        shortLabel: 'マンション・ホテル・施設',
        label: 'マンション・ホテル・スポーツ施設',
        headline: '共用プールや既存施設の稼働・満足度を向上',
        summary:
            'マンション共用プールやホテル・地域スポーツ施設でのキッズ向け教室や大人向けイベントレッスンへ、専任プロコーチを派遣します。',
        points: [
            '単発イベントから定期レッスンまで柔軟に編成',
            '管理規約・施設ルールに配慮した安全運営',
            '賠償責任保険完備・住民・会員向け案内文作成も相談可',
        ],
        recommendedService: 'コーチ派遣',
    },
    {
        id: 'company',
        shortLabel: '企業・福利厚生・団体',
        label: '企業・福利厚生・地域団体',
        headline: '健康経営・福利厚生・体験イベントをオーダーメイド',
        summary:
            '社員さまやご家族向けの健康水泳・トライアスロン練習会・地域団体の水泳教室など、目的と人数に合わせたコーチ派遣を行います。',
        points: [
            '初心者向けのリフレッシュ水泳から競技向けまで対応',
            '1回限りの体験イベントから継続開催まで相談可能',
            '人数・ご予算・開催時期に応じたお見積りを作成',
        ],
        recommendedService: 'まずは相談したい',
    },
];

export const CORPORATE_SEGMENT_EVENT = 'sp:corporate-segment-selected';

/**
 * 法人ページ（/corporate）のFV直下に設置する「対象別のご案内」タブ。
 * 閲覧者が自身の業種・施設タイプを選ぶと、該当する導入案内を表示しつつ
 * GA4 と line_access_logs に業種関心データを記録し、下部のお問い合わせフォームへ自動連動する。
 */
export function CorporateAudienceSelector() {
    const [selectedId, setSelectedId] = useState<CorporateSegmentOption['id']>('school');
    const [hasInteracted, setHasInteracted] = useState(false);
    const pageViewSentRef = useRef(false);

    useEffect(() => {
        if (pageViewSentRef.current) return;
        pageViewSentRef.current = true;
        sendFormTrackingEvent({
            formType: 'corporate',
            step: 'page_view',
            metadata: { page_path: '/corporate' },
        });
    }, []);

    const activeSegment =
        CORPORATE_SEGMENT_OPTIONS.find((item) => item.id === selectedId) ||
        CORPORATE_SEGMENT_OPTIONS[0];

    const handleSelectSegment = (segment: CorporateSegmentOption) => {
        setSelectedId(segment.id);
        setHasInteracted(true);

        try {
            window.gtag?.('event', 'corporate_segment_select', {
                segment_id: segment.id,
                segment_label: segment.label,
                page_path: '/corporate',
            });
        } catch {
            // 計測失敗でUIを止めない
        }

        sendFormTrackingEvent({
            formType: 'corporate',
            step: `segment_select:${segment.id}`,
            metadata: {
                segment_id: segment.id,
                segment_label: segment.label,
            },
        });

        window.dispatchEvent(
            new CustomEvent(CORPORATE_SEGMENT_EVENT, {
                detail: {
                    segmentId: segment.id,
                    segmentLabel: segment.label,
                    recommendedService: segment.recommendedService,
                },
            })
        );
    };

    const handleJumpToContact = () => {
        try {
            window.gtag?.('event', 'cta_click', {
                cta_type: 'corporate_contact',
                cta_destination: '#contact',
                cta_position: `corporate_segment_${activeSegment.id}`,
                page_path: '/corporate',
                page_category: 'corporate',
            });
        } catch {
            // 計測失敗でUIを止めない
        }

        sendFormTrackingEvent({
            formType: 'corporate',
            step: `contact_jump:${activeSegment.id}`,
            metadata: {
                segment_id: activeSegment.id,
                segment_label: activeSegment.label,
            },
        });

        window.dispatchEvent(
            new CustomEvent(CORPORATE_SEGMENT_EVENT, {
                detail: {
                    segmentId: activeSegment.id,
                    segmentLabel: activeSegment.label,
                    recommendedService: activeSegment.recommendedService,
                },
            })
        );
    };

    return (
        <section
            aria-label="対象・業種別のご案内"
            className="bg-white/75 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-8 sm:py-12"
        >
            <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-5">
                <div className="space-y-1.5">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.18em] text-[#0E4D64] uppercase">
                        <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>FOR YOUR ORGANIZATION</span>
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-[#2D3748] leading-[1.45]">
                        ご検討中の種別を選ぶと、
                        <br className="sm:hidden" />
                        対応内容とおすすめプランをご案内します
                    </h2>
                </div>

                {/* 横1行スクロール対応の種別タブ（360px〜375pxでも段崩れしない設計） */}
                <div
                    role="tablist"
                    aria-label="法人・施設の種別"
                    className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
                >
                    {CORPORATE_SEGMENT_OPTIONS.map((seg) => {
                        const isActive = seg.id === activeSegment.id;
                        return (
                            <button
                                key={seg.id}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                data-corporate-segment={seg.id}
                                onClick={() => handleSelectSegment(seg)}
                                className={`shrink-0 whitespace-nowrap px-4 py-2.5 min-h-[44px] rounded-full text-xs sm:text-sm font-bold border transition-colors duration-200 cursor-pointer ${
                                    isActive
                                        ? 'bg-[#0E4D64] border-[#0E4D64] text-white'
                                        : 'bg-white border-[#CBE6F0] text-[#475569] hover:border-[#0E4D64] hover:text-[#0E4D64]'
                                }`}
                            >
                                {seg.shortLabel}
                            </button>
                        );
                    })}
                </div>

                <div
                    role="tabpanel"
                    className="rounded-2xl border border-[#CBE6F0] bg-white/95 p-5 sm:p-7 space-y-4"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold whitespace-nowrap">
                            {activeSegment.label}
                        </span>
                        <span className="text-xs font-bold text-[#0E4D64] whitespace-nowrap">
                            おすすめ：{activeSegment.recommendedService}
                        </span>
                    </div>

                    <div className="space-y-2">
                        <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                            {activeSegment.headline}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#475569] leading-[1.8]">
                            {activeSegment.summary}
                        </p>
                    </div>

                    <ul className="space-y-2 text-xs sm:text-sm text-[#2D3748]">
                        {activeSegment.points.map((point) => (
                            <li key={point} className="flex items-start gap-2">
                                <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{point}</span>
                            </li>
                        ))}
                    </ul>

                    <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <a
                            href="#contact"
                            onClick={handleJumpToContact}
                            className="group w-full sm:w-auto px-5 sm:px-7 py-3 min-h-[44px] rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                        >
                            <span>この条件で相談・お見積りへ進む</span>
                            <ArrowDown
                                className="w-4 h-4 shrink-0 group-hover:translate-y-0.5 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                        {hasInteracted && (
                            <span className="text-[11px] text-[#64748B]">
                                下部フォームの「種別・ご希望サービス」に自動反映しました
                            </span>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}
