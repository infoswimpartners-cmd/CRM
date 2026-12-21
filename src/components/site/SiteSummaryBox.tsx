import React from 'react';
import { SITE_CONFIG } from '@/lib/site/site-data';

export interface SiteSummaryBoxProps {
    ariaLabel: string;
    subtitle: string;
    /** 任意：地域LP等で表示する補足リード文 */
    leadCopy?: string;
    areaLabel?: string;
    areaDescription: string;
    /** トップページ用：対応エリアクイック確認アコーディオン等の下部スロット */
    footerSlot?: React.ReactNode;
}

/**
 * AIO向け 要点サマリーボックス（トップページ・地域ページ共通）
 * サービス概要・料金/体験表記・予約表記を単一コンポーネントで統一し、地域ごとの対応エリア文言のみ差し替える。
 */
export function SiteSummaryBox({
    ariaLabel,
    subtitle,
    leadCopy,
    areaLabel = '対応エリア',
    areaDescription,
    footerSlot,
}: SiteSummaryBoxProps) {
    return (
        <section
            aria-label={ariaLabel}
            className="relative z-10 py-6 sm:py-9 bg-transparent border-b border-[#CBE6F0]/80"
        >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#D6EAF2]">
                        <span className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                            Summary
                        </span>
                        <span className="text-xs font-bold text-[#2D3748]">
                            {subtitle}
                        </span>
                    </div>
                    {leadCopy && (
                        <p className="text-xs sm:text-[13px] text-[#475569] leading-relaxed">
                            {leadCopy}
                        </p>
                    )}
                    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 text-xs sm:text-[13px] leading-relaxed">
                        <div className="space-y-1">
                            <dt className="font-bold text-[#0E4D64]">サービス概要</dt>
                            <dd className="text-[#475569]">
                                ご自宅・職場から通いやすいお近くの公営プール・マンション共用プール・ホテルのプール等（※施設規約の範囲内）へプロコーチが出張する1対1の水泳個人レッスン（3歳〜大人まで対応）
                            </dd>
                        </div>
                        <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                            <dt className="font-bold text-[#0E4D64]">{areaLabel}</dt>
                            <dd className="text-[#475569]">{areaDescription}</dd>
                        </div>
                        <div className="space-y-1 lg:border-l lg:border-[#D6EAF2] lg:pl-5">
                            <dt className="font-bold text-[#0E4D64]">料金・体験</dt>
                            <dd className="sp-num text-[#475569]">
                                体験レッスン {SITE_CONFIG.trialPrice.toLocaleString()}円・{SITE_CONFIG.trialDurationLabel}／月1回・60分 ¥10,000／月2回・60分 ¥19,000／月4回・60分 ¥36,000／単発10,000円（60分）。コーチ交通費・通常施設利用料込み（1,000円超は超過分実費、本人入場料別途）、入会金・年会費0円（※単発会員のみシステム管理費 年3,300円）
                            </dd>
                        </div>
                        <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                            <dt className="font-bold text-[#0E4D64]">ご予約・受付</dt>
                            <dd className="text-[#475569]">
                                {SITE_CONFIG.bookingReceptionLabel}。公式LINEまたはWebフォームで希望エリアと日時を送るだけ。体験後の強引な勧誘なし
                            </dd>
                        </div>
                    </dl>
                    {footerSlot}
                </div>
            </div>
        </section>
    );
}
