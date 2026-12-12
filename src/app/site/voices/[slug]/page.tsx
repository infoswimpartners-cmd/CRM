import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MapPin, Star } from 'lucide-react';
import { getPublishedVoices, getVoiceBySlug } from '@/lib/site/cms';
import { SITE_CONFIG } from '@/lib/site/site-data';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';

export const revalidate = 300;

interface PageProps {
    params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
    const voices = await getPublishedVoices();
    return voices.map((v) => ({ slug: v.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const voice = await getVoiceBySlug(slug);
    if (!voice) {
        return { title: 'お客様の声が見つかりません' };
    }
    return {
        title: `${voice.title} | お客様の声`,
        description: voice.summary,
        alternates: {
            canonical: `${SITE_CONFIG.siteUrl}/voices/${voice.slug}`,
        },
    };
}

export default async function VoiceDetailPage({ params }: PageProps) {
    const { slug } = await params;
    const voice = await getVoiceBySlug(slug);
    if (!voice) {
        notFound();
    }

    const sections = voice.bodyMd.split(/\n##\s+/).filter(Boolean);

    return (
        <>
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-12 sm:py-16">
                <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-4">
                    <nav aria-label="パンくずリスト" className="text-xs text-[#475569] flex items-center gap-1.5">
                        <Link href="/" className="hover:text-[#0E4D64]">
                            ホーム
                        </Link>
                        <span>/</span>
                        <Link href="/voices" className="hover:text-[#0E4D64]">
                            お客様の声
                        </Link>
                    </nav>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] font-bold">
                            {voice.customerLabel}
                        </span>
                        <div className="flex items-center gap-0.5 text-[#0E4D64]" aria-label={`評価 ${voice.rating} / 5`}>
                            {Array.from({ length: voice.rating }).map((_, idx) => (
                                <Star key={idx} className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            ))}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[#475569]">
                            <MapPin className="w-3.5 h-3.5 text-[#0E4D64] shrink-0" aria-hidden="true" />
                            <span>{voice.areaLabel}</span>
                        </span>
                    </div>

                    <h1 className="text-2xl sm:text-4xl font-bold text-[#2D3748]">
                        「{voice.title}」
                    </h1>
                </div>
            </section>

            <div className="bg-white/50">
                <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
                    <div className="rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/92 p-5 sm:p-6">
                        <p className="sp-body text-[#2D3748] font-medium">
                            {voice.summary}
                        </p>
                    </div>

                    <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-5 sm:p-8 space-y-6">
                        {sections.map((block, idx) => {
                            const clean = block.replace(/^##\s+/, '');
                            const [heading, ...rest] = clean.split('\n');
                            return (
                                <section key={idx} className="space-y-2">
                                    <h2 className="text-lg sm:text-xl font-bold text-[#2D3748] border-b border-[#D6EAF2] pb-2">
                                        {heading}
                                    </h2>
                                    <p className="sp-body text-[#475569] whitespace-pre-line">
                                        {rest.join('\n').trim()}
                                    </p>
                                </section>
                            );
                        })}
                    </div>

                    <div className="pt-4 border-t border-[#D6EAF2]">
                        <Link
                            href="/voices"
                            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748]"
                        >
                            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>お客様の声一覧へ戻る</span>
                        </Link>
                    </div>
                </div>
            </div>

            <EnrollmentStepsSection variant="transparent" />

            <CtaSection pagePath={`/voices/${voice.slug}`} />
        </>
    );
}
