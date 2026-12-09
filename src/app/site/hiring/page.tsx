import type { Metadata } from 'next';
import { Check } from 'lucide-react';
import { SITE_CONFIG } from '@/lib/site/site-data';
import { InquiryForm } from '@/components/site/InquiryForm';

export const metadata: Metadata = {
    title: '人材募集｜水泳個人指導コーチ採用',
    description:
        'Swim Partners（スイムパートナーズ）の水泳個人指導コーチ募集要項。週1日・1日1時間〜OK、東京・神奈川・千葉・埼玉・大阪エリアであなたの水泳経験・指導経験を活かしませんか？',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/hiring`,
    },
};

export default function HiringPage() {
    return (
        <>
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-4">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                        HIRING｜COACH RECRUITMENT
                    </p>
                    <h1 className="text-3xl sm:text-4xl font-bold text-[#2D3748]">
                        あなたの水泳経験で、
                        <br className="sm:hidden" />
                        「泳げる喜び」を届けるコーチを募集
                    </h1>
                    <p className="sp-body text-[#475569] max-w-2xl">
                        週1回・空き時間からの稼働OK。公営プールへの出張マンツーマン水泳指導で、一人ひとりに向き合うやりがいのあるお仕事です。
                    </p>
                </div>
            </section>

            <div className="bg-white/50">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-14">
                    <section className="rounded-2xl border border-[#D6EAF2] bg-white/94 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#D6EAF2]">
                        {[
                            { label: '報酬目安（1レッスン）', main: '¥3,500〜¥6,300', sub: '業務委託・交通費/施設利用費込み' },
                            { label: '稼働可能時間帯', main: '8:00〜22:00', sub: '平日・土日・週1回〜自由調整' },
                            { label: '対応エリア', main: '東京・千葉・神奈川・埼玉・大阪', sub: 'ご自宅近く・直行直帰OK' },
                            { label: '応募必須条件', main: '指導歴1年 OR 競技歴3年', sub: '学歴不問・Wワーク歓迎' },
                        ].map((item) => (
                            <div
                                key={item.label}
                                className="p-5 sm:p-6 space-y-1"
                            >
                                <p className="text-xs font-bold text-[#0E4D64]">{item.label}</p>
                                <p className="sp-num text-base sm:text-lg font-bold text-[#2D3748]">{item.main}</p>
                                <p className="text-xs text-[#475569]">{item.sub}</p>
                            </div>
                        ))}
                    </section>

                    <section className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 space-y-6">
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                            募集要項の詳細
                        </h2>
                        <dl className="divide-y divide-[#D6EAF2] text-sm">
                            <div className="py-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <dt className="font-bold text-[#2D3748]">仕事内容</dt>
                                <dd className="sm:col-span-3 text-[#475569] leading-relaxed">
                                    公営温水プールなどでのマンツーマン水泳指導、お客様との日時・場所調整サポート、個別カリキュラム作成、レッスン後の簡易フィードバック入力。
                                </dd>
                            </div>
                            <div className="py-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <dt className="font-bold text-[#2D3748]">このお仕事の魅力</dt>
                                <dd className="sm:col-span-3 text-[#475569] space-y-1.5">
                                    <p className="flex items-start gap-2">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>週1回・短時間から始められ、副業や学業・育児との両立がしやすい</span>
                                    </p>
                                    <p className="flex items-start gap-2">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>お子様から大人の初心者・トライアスリートまで多様な生徒様の成長を間近で支えられる</span>
                                    </p>
                                    <p className="flex items-start gap-2">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>厳しいノルマではなく、一人ひとりに寄り添う温かい指導を大切にしています</span>
                                    </p>
                                </dd>
                            </div>
                            <div className="py-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <dt className="font-bold text-[#2D3748]">求める人材</dt>
                                <dd className="sm:col-span-3 text-[#475569] leading-relaxed">
                                    【必須】水泳指導歴1年以上、または水泳競技歴3年以上（学歴不問）。相手の気持ちに寄り添い、丁寧にコミュニケーションが取れる方を歓迎します。
                                </dd>
                            </div>
                            <div className="py-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <dt className="font-bold text-[#2D3748]">業務委託報酬について</dt>
                                <dd className="sp-num sm:col-span-3 text-[#475569] leading-relaxed">
                                    業務委託：1レッスンあたり 3,500円〜6,300円相当（クラス・実績に応じ昇給。交通費・施設利用費込み）。※着替え・フィードバック対応（約20分）はレッスン報酬に含まれます。
                                </dd>
                            </div>
                            <div className="py-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <dt className="font-bold text-[#2D3748]">選考の流れ</dt>
                                <dd className="sm:col-span-3 text-[#475569]">
                                    ① Webフォーム書類選考 → ② オンライン面接（約30分） → ③ 業務委託契約・システム説明（約30分）
                                </dd>
                            </div>
                        </dl>
                    </section>

                    <section id="apply" className="space-y-5 scroll-mt-24">
                        <div className="space-y-1.5">
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                                コーチ応募フォーム
                            </h2>
                            <p className="text-sm text-[#475569]">
                                まずはカジュアル面談からでも歓迎です。下記フォームより必要事項をご入力ください。
                            </p>
                        </div>
                        <InquiryForm mode="hiring" />
                    </section>
                </div>
            </div>
        </>
    );
}
