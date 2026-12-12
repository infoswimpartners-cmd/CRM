import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import { COACHES, FAQ_CATEGORIES, SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { getPublishedVoices } from '@/lib/site/cms';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection, LineIcon } from '@/components/site/SiteMotion';

export const revalidate = 300;

export const metadata: Metadata = {
    title: '【東京・港区/渋谷他】大人の水泳個人レッスン｜平日午前特化',
    description:
        '渋谷・品川・目黒・世田谷・港区エリア限定。平日午前中にお近くの公営プールやマンション共用プール・ホテルのプールでプロコーチを独り占めできる「大人の泳ぎ直し」マンツーマン水泳個人レッスン。初心者・マスターズ・フィットネス会員様にも最適です。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/adult/tokyo-minato-shibuya-shinagawa-meguro`,
    },
};

export default async function AdultTokyoLpPage() {
    const voices = await getPublishedVoices();
    const adultVoices = voices.filter((v) => v.category === 'adult').slice(0, 2);
    const adultFaqs = FAQ_CATEGORIES.find((c) => c.id === 'adult')?.items || [];
    const targetAreas = [
        { slug: 'minato', label: '港区' },
        { slug: 'meguro', label: '目黒区' },
        { slug: 'shinagawa', label: '品川区' },
        { slug: 'shibuya', label: '渋谷区' },
        { slug: 'setagaya', label: '世田谷区' },
    ];

    const pagePath = '/adult/tokyo-minato-shibuya-shinagawa-meguro';

    return (
        <>
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                        <div className="lg:col-span-6 space-y-5">
                            <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-xs font-bold tracking-wider text-[#0E4D64]">
                                渋谷・品川・目黒・世田谷・港区 限定
                            </span>
                            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-[#2D3748] leading-[1.3]">
                                平日午前中、プロを独り占め。
                                <br />
                                『大人の泳ぎ直し』始めませんか？
                            </h1>
                            <p className="sp-body text-[#475569]">
                                「集団レッスンは周囲の目が気になる」「自己流で25m以上泳げない」という大人の方へ。比較的空いている平日午前の公営プールはもちろん、ご自宅のマンション共用プールやホテルのプール（※施設規約の範囲内）へ出張し、あなたのペースに合わせて最短でフォームを改善します。
                            </p>
                            <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-3 pt-2 w-full sm:w-auto">
                                <a
                                    href={buildLineCtaHref({ type: 'apply', pos: 'hero', page: pagePath })}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="group w-full sm:w-auto px-5 sm:px-7 py-3.5 sm:py-4 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                                >
                                    <LineIcon className="w-4 h-4" />
                                    <span>LINEで空き状況を相談</span>
                                    <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                </a>
                                <Link
                                    href="/trial?category=adult"
                                    className="group w-full sm:w-auto px-5 sm:px-7 py-3.5 sm:py-4 rounded-full border border-[#0E4D64] bg-white text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                                >
                                    <span className="sp-num">Webで体験予約（6,000円/60分）</span>
                                    <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                </Link>
                            </div>
                        </div>

                        <div className="lg:col-span-6">
                            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#CBE6F0] bg-[#F4FAFC]">
                                <Image
                                    src="/images/site/articles/adult-private-swim.png"
                                    alt="大人の水泳マンツーマンレッスン"
                                    fill
                                    priority
                                    fetchPriority="high"
                                    sizes="(max-width: 1024px) 100vw, 50vw"
                                    className="object-cover"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section className="bg-transparent border-b border-[#CBE6F0]/80 py-16 sm:py-24">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-10">
                    <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                        こんな大人の方に選ばれています
                    </h2>
                    <div className="divide-y divide-[#D6EAF2] border border-[#D6EAF2] bg-white/94 rounded-2xl px-6">
                        {[
                            {
                                no: '01',
                                title: '全く泳げない初心者・泳ぎ直し',
                                desc: '水への不安を取り除き、力を抜いて楽に浮く姿勢から丁寧に習得できます。',
                            },
                            {
                                no: '02',
                                title: 'フィットネス・ジム会員様',
                                desc: '普段通っているプールで自己流の癖を直し、25m〜50mを呼吸苦なく泳ぎたい方に。',
                            },
                            {
                                no: '03',
                                title: 'マスターズ・トライアスロン出場者',
                                desc: '長距離でも疲れない省エネクロールや、タイム短縮のための細かいキャッチ動作を指導。',
                            },
                        ].map((card) => (
                            <div key={card.title} className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline">
                                <span className="sp-num sm:col-span-2 text-base font-bold text-[#0E4D64]">
                                    {card.no}
                                </span>
                                <div className="sm:col-span-10 space-y-1">
                                    <h3 className="text-base font-bold text-[#2D3748]">{card.title}</h3>
                                    <p className="text-sm text-[#475569] leading-relaxed">{card.desc}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <div className="bg-white/50">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-24 space-y-14">
                    <section className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 space-y-4">
                        <h2 className="text-lg font-bold text-[#2D3748]">
                            重点対応エリア（都心・城南エリア）
                        </h2>
                        <div className="flex flex-wrap gap-2.5">
                            {targetAreas.map((a) => (
                                <Link
                                    key={a.slug}
                                    href={`/personal_swim/${a.slug}`}
                                    className="inline-flex items-center min-h-[44px] px-4 py-2.5 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] hover:border-[#0E4D64] hover:bg-[#E6F4F9] text-xs sm:text-sm font-bold text-[#2D3748] hover:text-[#0E4D64] transition-colors"
                                >
                                    {a.label}の対応最寄駅・詳細を見る
                                </Link>
                            ))}
                        </div>
                    </section>

                    {adultVoices.length > 0 && (
                        <section className="space-y-5">
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                                大人の受講事例
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                {adultVoices.map((v) => (
                                    <Link
                                        key={v.slug}
                                        href={`/voices/${v.slug}`}
                                        className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] space-y-2.5"
                                    >
                                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] text-xs font-bold text-[#0E4D64]">
                                            {v.customerLabel}
                                        </span>
                                        <h3 className="text-base font-bold text-[#2D3748]">
                                            「{v.title}」
                                        </h3>
                                        <p className="text-sm text-[#475569] leading-relaxed">{v.summary}</p>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}

                    <section className="space-y-4">
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                            大人レッスンに関するよくあるご質問
                        </h2>
                        <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
                            <FaqAccordion items={adultFaqs} idPrefix="adult-faq" />
                        </div>
                    </section>

                    <p className="rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/92 p-5 sm:p-6 text-sm text-[#2D3748] leading-relaxed">
                        代表コーチ（{COACHES[0].name}）をはじめ、成人指導経験豊富な専任コーチが担当します。入会金0円・体験6,000円（60分）でお試しいただけます。
                    </p>
                </div>
            </div>

            <EnrollmentStepsSection variant="transparent" />

            <CtaSection pagePath={pagePath} />
        </>
    );
}
