import React from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin, MessageCircle } from 'lucide-react';
import {
    SHINAGAWA_AREA_STRENGTHS,
    SHINAGAWA_MAJOR_STATIONS,
    TRIAL_REGULAR_PRICE,
    buildShinagawaTrialUrl,
} from '@/lib/campaigns/shinagawa-campaign';
import { buildLineCtaHref } from '@/lib/site/site-data';

/**
 * 品川エリア特化：対応コーチ供給サマリー＆主要12駅ワンタップ体験予約セクション
 * （origin/main 公開サイトデザインおよび最寄駅ベース・コンプライアンス基準に準拠）
 */
export function ShinagawaCampaignBand() {
    const lineInquiryHref = buildLineCtaHref({
        type: 'inquiry',
        pos: 'shinagawa_campaign',
        page: '/personal_swim/shinagawa',
    });

    return (
        <section
            aria-label="品川エリア最寄駅別 体験レッスン案内"
            className="py-12 sm:py-16 bg-[#F4FAFC] border-b border-[#CBE6F0]"
        >
            <div className="max-w-5xl mx-auto px-4 space-y-6">
                <div className="text-center max-w-3xl mx-auto space-y-2.5">
                    <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                        Shinagawa Area Quick Select
                    </p>
                    <h2
                        className="text-xl sm:text-2xl font-bold text-[#2D3748] leading-[1.35]"
                        style={{
                            wordBreak: 'keep-all',
                            overflowWrap: 'anywhere',
                        }}
                    >
                        品川エリアの12主要駅から、<br className="sm:hidden" />そのまま体験レッスンを予約
                    </h2>
                    <p className="text-xs sm:text-sm text-[#475569] leading-[1.85]">
                        {SHINAGAWA_AREA_STRENGTHS.headlineSummary}
                    </p>
                </div>

                {/* 品川エリアの安心ポイント3カード */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl bg-white/94 border border-[#D6EAF2] p-5">
                        <div className="text-[11px] font-bold tracking-wider uppercase text-[#0E4D64] mb-1">
                            Coach Network
                        </div>
                        <div className="sp-num text-lg sm:text-xl font-bold text-[#2D3748] mb-1">
                            対応コーチ {SHINAGAWA_AREA_STRENGTHS.activeCoachCount}名在籍
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                            品川・城南エリアをカバーする専任コーチがご希望日時に合わせて調整いたします。
                        </p>
                    </div>
                    <div className="rounded-2xl bg-white/94 border border-[#D6EAF2] p-5">
                        <div className="text-[11px] font-bold tracking-wider uppercase text-[#0E4D64] mb-1">
                            Indoor Pools
                        </div>
                        <div className="text-lg sm:text-xl font-bold text-[#2D3748] mb-1">
                            屋内温水・共用プール対応
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                            通年快適な最寄駅周辺の温水プールやマンション共用プール・ホテルプールへ出張します。
                        </p>
                    </div>
                    <div className="rounded-2xl bg-white/94 border border-[#D6EAF2] p-5">
                        <div className="text-[11px] font-bold tracking-wider uppercase text-[#0E4D64] mb-1">
                            Clear Pricing
                        </div>
                        <div className="sp-num text-lg sm:text-xl font-bold text-[#2D3748] mb-1">
                            入会金・交通費・指名料 0円
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                            初回体験{TRIAL_REGULAR_PRICE.toLocaleString()}円（税込）・60分。お申し込み時点の決済は不要です。
                        </p>
                    </div>
                </div>

                {/* 主要12駅ワンタップ選択パネル */}
                <div className="rounded-2xl bg-white/94 border border-[#D6EAF2] p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <MapPin className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                            <h3 className="text-sm sm:text-base font-bold text-[#2D3748]">
                                ご利用になりやすい駅を選択してください
                            </h3>
                        </div>
                        <span className="text-xs text-[#475569]">
                            駅名を引き継いでフォームへ進みます
                        </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {SHINAGAWA_MAJOR_STATIONS.map((station) => (
                            <Link
                                key={station}
                                href={buildShinagawaTrialUrl({
                                    station,
                                    content: 'station_chip',
                                })}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium bg-[#F4FAFC] text-[#2D3748] border border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64] transition-colors"
                            >
                                <span>{station}</span>
                                <ArrowRight className="w-3.5 h-3.5 text-[#0E4D64] shrink-0" aria-hidden="true" />
                            </Link>
                        ))}
                    </div>

                    <div className="pt-4 border-t border-[#D6EAF2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-[#475569] leading-relaxed">
                            最寄りのプール選びやマンション共用プールの利用可否についてのご相談は、公式LINEからそのままお尋ねいただけます。
                        </p>
                        <a
                            href={lineInquiryHref}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-bold text-white bg-[#06C755] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                        >
                            <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>LINEで施設を相談する</span>
                        </a>
                    </div>
                </div>
            </div>
        </section>
    );
}
