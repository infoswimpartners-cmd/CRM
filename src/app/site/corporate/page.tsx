import type { Metadata } from 'next';
import { ArrowDown, Check, Clock } from 'lucide-react';
import { SITE_CONFIG } from '@/lib/site/site-data';
import { CorporateAudienceSelector } from '@/components/site/CorporateAudienceSelector';
import { InquiryForm } from '@/components/site/InquiryForm';

export const metadata: Metadata = {
    title: '学校・教育機関・法人さまへ｜水泳授業の指導受託・コーチ派遣',
    description:
        '小学校・インターナショナルスクール・教育機関・各種クラブ向けの水泳授業指導受託・プロコーチ派遣サービス。安全管理・保険完備・成長記録フィードバックまで一貫対応します。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/corporate`,
    },
};

export default function CorporatePage() {
    return (
        <>
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-4">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                        CORPORATE &amp; SCHOOLS
                    </p>
                    <h1 className="text-2xl sm:text-4xl font-bold text-[#2D3748]">
                        学校・教育機関・施設のご担当者さまへ
                        <br />
                        水泳授業の指導受託・コーチ派遣
                    </h1>
                    <p className="sp-body text-[#475569] max-w-2xl">
                        教員・施設スタッフ様の指導負担と安全管理リスクを軽減し、子どもたち一人ひとりの泳力向上と「水泳が楽しい」という体験を実現します。
                    </p>
                    <div className="pt-2">
                        <a
                            href="#contact"
                            className="group w-full sm:w-auto px-5 sm:px-8 py-3.5 min-h-[44px] rounded-full bg-[#0E4D64] hover:bg-[#0b3e50] active:scale-[0.98] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-all duration-200"
                        >
                            <span>法人・学校のお問い合わせフォームへ</span>
                            <ArrowDown
                                className="w-4 h-4 shrink-0 group-hover:translate-y-0.5 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                    </div>
                </div>
            </section>

            {/* 対象・業種別のご案内タブ（閲覧者の法人属性・関心を計測＆下部フォームへ連動） */}
            <CorporateAudienceSelector />

            <div className="bg-white/50">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-16">
                    <section className="space-y-6">
                        <div className="space-y-2 border-b border-[#D6EAF2] pb-3">
                            <p className="text-xs font-bold tracking-[0.16em] text-[#0E4D64] uppercase">CHALLENGES</p>
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                                水泳授業で、学校・施設側に集中している負担
                            </h2>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                            {[
                                { no: '01', title: '泳力差への個別対応が困難', desc: '水が怖い子から25m以上泳げる子まで混在するクラスで、全員に合わせた指導が難しい。' },
                                { no: '02', title: '教員の指導・準備負担', desc: '通常業務に加え、水泳授業のカリキュラム設計や安全監視の負担が大きい。' },
                                { no: '03', title: '安全管理と事故防止', desc: '限られた人員での監視体制に不安があり、専門的な指導・監視スタッフを確保したい。' },
                                { no: '04', title: '保護者への成長報告・評価', desc: '全数回の授業を通じてどれだけ上達したかを客観的に記録・フィードバックしたい。' },
                            ].map((item) => (
                                <div
                                    key={item.no}
                                    className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 space-y-2"
                                >
                                    <span className="sp-num inline-flex items-center px-3 py-0.5 rounded-full bg-[#E6F4F9] text-xs font-bold text-[#0E4D64]">
                                        CHALLENGE {item.no}
                                    </span>
                                    <h3 className="text-base sm:text-lg font-bold text-[#2D3748]">{item.title}</h3>
                                    <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">{item.desc}</p>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="space-y-6">
                        <div className="space-y-2 border-b border-[#D6EAF2] pb-3">
                            <p className="text-xs font-bold tracking-[0.16em] text-[#0E4D64] uppercase">SERVICE</p>
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                                現場の体制に合わせて選べる2つのサービス
                            </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="rounded-2xl border border-[#0E4D64] bg-[#E6F4F9]/92 p-6 sm:p-7 space-y-3">
                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-[#CBE6F0] text-xs font-bold text-[#0E4D64]">
                                    PLAN A｜一括受託
                                </span>
                                <h3 className="text-lg font-bold text-[#2D3748]">
                                    水泳授業 指導受託
                                </h3>
                                <p className="text-sm text-[#475569] leading-relaxed">
                                    カリキュラム設計・初回泳力測定・クラス分け・毎回指導・成長記録・期間末評価まとめまで一式を受託します。
                                </p>
                            </div>
                            <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-7 space-y-3">
                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] text-xs font-bold text-[#475569]">
                                    PLAN B｜講師派遣
                                </span>
                                <h3 className="text-lg font-bold text-[#2D3748]">
                                    専門コーチ派遣
                                </h3>
                                <p className="text-sm text-[#475569] leading-relaxed">
                                    貴校・貴施設の既存授業カリキュラムや部活動・クラブ練習に合わせ、経験豊富なプロコーチを柔軟に派遣します。
                                </p>
                            </div>
                        </div>
                    </section>

                    <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-7 space-y-3">
                            <p className="text-xs font-bold tracking-[0.16em] text-[#0E4D64]">SAFETY &amp; INSURANCE</p>
                            <h3 className="text-lg font-bold text-[#2D3748]">
                                安全管理・保険体制
                            </h3>
                            <p className="text-sm text-[#475569] leading-relaxed">
                                指導者自身の保険加入に加え、SWIM PARTNERSとしての賠償責任保険を完備。事前ヒアリング時にプール水深・動線・緊急連絡体制を確認し、万全の安全基準で実施します。
                            </p>
                        </div>

                        <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-7 space-y-3">
                            <p className="text-xs font-bold tracking-[0.16em] text-[#0E4D64]">CASE STUDY</p>
                            <h3 className="text-lg font-bold text-[#2D3748]">
                                導入予定プログラム例
                            </h3>
                            <p className="sp-num text-xs font-bold text-[#2D3748]">
                                2027年1月開始予定｜インターナショナルスクール様（指導受託・全6回）
                            </p>
                            <ul className="space-y-1.5 text-xs sm:text-sm text-[#475569]">
                                <li className="flex items-start gap-2">
                                    <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                    <span>第1回でレベル測定・グループ分けを実施</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                    <span>毎回の成長記録の共有と期間末まとめレポート提出</span>
                                </li>
                            </ul>
                        </div>
                    </section>

                    <section className="space-y-4">
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                            導入までの流れ
                        </h2>
                        <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 grid grid-cols-1 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#D6EAF2]">
                            {[
                                '01 お問い合わせ',
                                '02 ヒアリング・ご提案',
                                '03 ご契約・安全確認',
                                '04 授業・指導実施',
                                '05 ご報告・振り返り',
                            ].map((step) => (
                                <div
                                    key={step}
                                    className="sp-num py-4 px-5 sm:px-4 text-xs sm:text-sm font-bold text-[#2D3748]"
                                >
                                    {step}
                                </div>
                            ))}
                        </div>
                    </section>

                    <section id="contact" className="space-y-5 scroll-mt-24">
                        <div className="space-y-1.5">
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                                法人・学校向け お問い合わせフォーム
                            </h2>
                            <p className="text-sm text-[#475569]">
                                お見積り・実施可能時期・カリキュラムのご相談など、お気軽にお問い合わせください。
                            </p>
                        </div>
                        <div className="flex items-start gap-2.5 rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] px-4 py-3 text-xs sm:text-sm text-[#475569]">
                            <Clock className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                            <p className="leading-relaxed">
                                <span className="font-bold text-[#2D3748]">返信目安：</span>
                                お問い合わせ内容を確認のうえ、通常1〜3営業日以内に担当者よりメールにてご連絡いたします。
                            </p>
                        </div>
                        <InquiryForm mode="corporate" />
                    </section>
                </div>
            </div>
        </>
    );
}
