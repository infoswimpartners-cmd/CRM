import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, MapPin } from 'lucide-react';
import { COACHES, PRICING_DATA, SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection, LineIcon, ScrollReveal, StaggerItem, StaggerList } from '@/components/site/SiteMotion';

export const metadata: Metadata = {
    title: 'プロ水泳コーチのご紹介（指導歴10年〜34年・初回体験6,000円）',
    description:
        'Swim Partners（スイムパートナーズ）在籍の専任水泳コーチ一覧。指導歴10年〜34年の経験豊富なプロコーチ陣が、東京・神奈川・千葉・埼玉・大阪・兵庫の公営温水プールへ出張指導。入会金0円・初回体験60分6,000円・日程未定からのご相談もOKです。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/swimmingcoach`,
    },
};

export default function SwimmingCoachPage() {
    const representative = COACHES[0];
    const teamCoaches = COACHES.slice(1);
    const lineCoachInquiryHref = buildLineCtaHref({
        type: 'inquiry',
        pos: 'hero',
        page: '/swimmingcoach',
    });

    return (
        <>
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                        OUR COACHES
                    </p>
                    <h1 className="text-3xl sm:text-4xl font-bold text-[#2D3748]">
                        コーチのご紹介
                    </h1>
                    <p className="sp-body text-[#475569] max-w-2xl">
                        「分かりやすく・温かく・理論的に」をモットーとする専任コーチ陣が、お客様一人ひとりの目標とペースに寄り添って指導いたします。
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-xs font-bold text-[#0E4D64] whitespace-nowrap">
                            東京・神奈川・千葉・埼玉・大阪・兵庫 出張対応
                        </span>
                        <span className="sp-num inline-flex items-center px-3 py-1 rounded-full bg-white/94 border border-[#D6EAF2] text-xs font-medium text-[#2D3748] whitespace-nowrap">
                            初回体験60分 ¥{PRICING_DATA.trial.price.toLocaleString()}・入会金0円
                        </span>
                    </div>
                    <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 w-full sm:w-auto">
                        <Link
                            href="/trial?pos=coach_hero"
                            className="w-full sm:w-auto px-5 sm:px-7 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#093647] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <span>体験レッスンを予約する</span>
                            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </Link>
                        <a
                            href={lineCoachInquiryHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full sm:w-auto px-5 sm:px-7 py-3.5 rounded-full bg-[#06C755] hover:bg-[#05b34c] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <LineIcon className="w-4 h-4 shrink-0" />
                            <span>LINEで担当コーチを相談</span>
                        </a>
                    </div>
                </div>
            </section>

            {/* 代表コーチ (bg-white/50) */}
            <section className="bg-white/50 border-b border-[#E2EFF4] py-16 sm:py-24">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <ScrollReveal>
                        <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 lg:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                            <div className="md:col-span-4">
                                <div className="relative aspect-[3/4] w-full max-w-[280px] mx-auto rounded-2xl overflow-hidden border border-[#D6EAF2] bg-[#F4FAFC]">
                                    <Image
                                        src={representative.imageUrl}
                                        alt={`${representative.name} ${representative.role}`}
                                        fill
                                        sizes="(max-width: 768px) 280px, 320px"
                                        className="object-cover object-top"
                                    />
                                </div>
                            </div>
                            <div className="md:col-span-8 space-y-4">
                                <div>
                                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-xs font-bold text-[#0E4D64]">
                                        {representative.role} ／ {representative.experience}
                                    </span>
                                    <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748] mt-2.5">
                                        {representative.name}
                                        {representative.nameRomaji && (
                                            <span className="ml-3 text-xs font-medium text-[#475569]">
                                                {representative.nameRomaji}
                                            </span>
                                        )}
                                    </h2>
                                </div>

                                <p className="sp-body text-[#475569]">
                                    {representative.bio}
                                </p>

                                <div className="flex flex-wrap gap-2">
                                    {representative.specialties.map((s) => (
                                        <span
                                            key={s}
                                            className="px-3.5 py-1 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] text-xs font-medium text-[#2D3748]"
                                        >
                                            {s}
                                        </span>
                                    ))}
                                </div>

                                <div className="pt-3 border-t border-[#D6EAF2] flex items-start gap-2 text-xs sm:text-sm text-[#475569]">
                                    <MapPin className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                    <span>主な担当エリア：{representative.areas.join(' / ')}</span>
                                </div>
                            </div>
                        </div>
                    </ScrollReveal>
                </div>
            </section>

            {/* 在籍コーチ (bg-transparent) */}
            <section className="bg-transparent py-16 sm:py-24">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                    <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                        専任コーチ紹介
                    </h2>
                    <StaggerList className="grid grid-cols-1 md:grid-cols-2 gap-7">
                        {teamCoaches.map((coach) => (
                            <StaggerItem key={coach.id} className="flex">
                                <article className="group rounded-2xl border border-[#D6EAF2] hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] bg-white/94 overflow-hidden flex flex-col w-full">
                                    <div className="relative aspect-[16/9] w-full bg-[#F4FAFC] overflow-hidden border-b border-[#D6EAF2]">
                                        <Image
                                            src={coach.imageUrl}
                                            alt={`${coach.name} コーチ`}
                                            fill
                                            sizes="(max-width: 768px) 100vw, 50vw"
                                            className="object-cover object-center group-hover:scale-[1.02] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                        />
                                    </div>
                                    <div className="p-6 space-y-4 flex-1 flex flex-col justify-between">
                                        <div className="space-y-3">
                                            <div>
                                                <p className="text-xs font-bold text-[#0E4D64]">
                                                    {coach.role} ／ {coach.experience}
                                                </p>
                                                <h3 className="text-xl font-bold text-[#2D3748] mt-1">
                                                    {coach.name}
                                                </h3>
                                            </div>
                                            <p className="text-[15px] text-[#475569] leading-[1.85]">
                                                {coach.bio}
                                            </p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {coach.specialties.map((s) => (
                                                    <span
                                                        key={s}
                                                        className="px-3 py-1 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] text-xs font-medium text-[#2D3748]"
                                                    >
                                                        {s}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="pt-3 border-t border-[#D6EAF2] flex items-start gap-2 text-xs text-[#475569]">
                                            <MapPin className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                            <span>対応エリア：{coach.areas.join('、')}</span>
                                        </div>
                                    </div>
                                </article>
                            </StaggerItem>
                        ))}
                    </StaggerList>
                    <p className="text-xs sm:text-sm text-[#475569] text-center pt-2">
                        ※掲載コーチは代表・主要専任コーチの一部です。東京都・神奈川県・千葉県・埼玉県・大阪府の各対応エリアに専任コーチが在籍しており、ご希望のエリア・時間帯に最適なコーチをご案内いたします。
                    </p>
                </div>
            </section>

            <EnrollmentStepsSection variant="white" />

            <CtaSection pagePath="/swimmingcoach" />
        </>
    );
}
