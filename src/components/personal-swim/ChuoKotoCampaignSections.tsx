import React from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin, MessageCircle } from 'lucide-react';
import {
    CHUO_KOTO_AREA_STRENGTHS,
    CHUO_MAJOR_STATIONS,
    KOTO_MAJOR_STATIONS,
    TRIAL_REGULAR_PRICE,
    buildChuoKotoTrialUrl,
    type ChuoKotoAreaSlug,
} from '@/lib/campaigns/chuo-koto-campaign';
import { buildLineCtaHref } from '@/lib/site/site-data';

interface ChuoKotoCampaignBandProps {
    areaSlug: ChuoKotoAreaSlug;
}

/**
 * 中央区・江東区（湾岸エリア）特化：対応コーチ供給サマリー＆主要12駅ワンタップ体験予約セクション
 * （公式サイトデザイン基準および最寄駅ベース・コンプライアンス基準に準拠）
 */
export function ChuoKotoCampaignBand({ areaSlug }: ChuoKotoCampaignBandProps) {
    const isChuo = areaSlug === 'chuo';
    const areaLabel = isChuo ? '中央区' : '江東区';
    const englishEyebrow = isChuo ? 'Chuo Area Quick Select' : 'Koto Area Quick Select';
    const stations = isChuo ? CHUO_MAJOR_STATIONS : KOTO_MAJOR_STATIONS;
    const headlineSummary = isChuo
        ? CHUO_KOTO_AREA_STRENGTHS.chuoHeadlineSummary
        : CHUO_KOTO_AREA_STRENGTHS.kotoHeadlineSummary;

    const lineInquiryHref = buildLineCtaHref({
        type: 'inquiry',
        pos: `${areaSlug}_campaign`,
        page: `/personal_swim/${areaSlug}`,
    });

    return (
        <section
            aria-label={`${areaLabel}最寄駅別 体験レッスン案内`}
            className="py-12 sm:py-16 bg-[#F4FAFC] border-b border-[#CBE6F0]"
        >
            <div className="max-w-5xl mx-auto px-4 space-y-6">
                <div className="text-center max-w-3xl mx-auto space-y-2.5">
                    <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                        {englishEyebrow}
                    </p>
                    <h2
                        className="text-xl sm:text-2xl font-bold text-[#2D3748] leading-[1.35]"
                        style={{
                            wordBreak: 'keep-all',
                            overflowWrap: 'anywhere',
                        }}
                    >
                        {areaLabel}の12主要駅から、
                        <br className="sm:hidden" />
                        そのまま体験レッスンを予約
                    </h2>
                    <p className="text-xs sm:text-sm text-[#475569] leading-[1.85]">
                        {headlineSummary}
                    </p>
                </div>

                {/* 湾岸・都心エリアの安心ポイント3カード */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl bg-white/94 border border-[#D6EAF2] p-5">
                        <div className="text-[11px] font-bold tracking-wider uppercase text-[#0E4D64] mb-1">
                            Coach Network
                        </div>
                        <div className="sp-num text-lg sm:text-xl font-bold text-[#2D3748] mb-1">
                            対応コーチ {CHUO_KOTO_AREA_STRENGTHS.activeCoachCount}名在籍
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                            {isChuo
                                ? '勝どき・晴海・月島・日本橋・銀座をカバーする専任コーチがご希望日時に合わせて調整いたします。'
                                : '豊洲・有明・東雲・門前仲町・清澄白河をカバーする専任コーチがご希望日時に合わせて調整いたします。'}
                        </p>
                    </div>
                    <div className="rounded-2xl bg-white/94 border border-[#D6EAF2] p-5">
                        <div className="text-[11px] font-bold tracking-wider uppercase text-[#0E4D64] mb-1">
                            Residence &amp; Pair
                        </div>
                        <div className="text-lg sm:text-xl font-bold text-[#2D3748] mb-1">
                            共用プール・ペア割対応
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed">
                            規約で同伴指導可のマンション共用プールや近隣温水プールへ出張。ご兄弟・お友達の2人目半額ペア受講も好評です。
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
                            初回体験{TRIAL_REGULAR_PRICE.toLocaleString()}円（税込）・60分（2名ペア9,000円）。お申し込み時点の決済は不要です。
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
                        {stations.map((station) => (
                            <Link
                                key={station}
                                href={buildChuoKotoTrialUrl(areaSlug, {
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
                        <div className="space-y-1 min-w-0">
                            <p className="text-xs text-[#475569] leading-relaxed">
                                マンション共用プールの利用相談や近隣温水プール選びは、公式LINEからそのままお尋ねいただけます。
                            </p>
                            <p className="text-xs text-[#475569] leading-relaxed">
                                オールイングリッシュ指導をご希望の方は{' '}
                                <Link
                                    href="/english-swim"
                                    className="font-bold text-[#0E4D64] underline underline-offset-2 hover:text-[#2D3748]"
                                >
                                    英語×マンツーマン水泳コース
                                </Link>{' '}
                                もご案内可能です。
                            </p>
                        </div>
                        <a
                            href={lineInquiryHref}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-bold text-white bg-[#05A847] hover:bg-[#04913D] transition-colors whitespace-nowrap shrink-0"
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
