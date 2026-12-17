import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE_CONFIG, TOKUSHOHO_ITEMS } from '@/lib/site/site-data';

export const metadata: Metadata = {
    title: '特定商取引法に基づく表記',
    description: 'Swim Partners（スイムパートナーズ）の特定商取引法に基づく表記です。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/legal/tokushoho`,
    },
};

export default function TokushohoPage() {
    return (
        <div className="bg-white/50">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-8">
                <div className="space-y-2 border-b border-[#D6EAF2] pb-5">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">LEGAL</p>
                    <h1 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                        特定商取引に関する法律に基づく表記
                    </h1>
                </div>

                <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 overflow-hidden">
                    <dl className="divide-y divide-[#D6EAF2] text-sm">
                        {TOKUSHOHO_ITEMS.map((item) => (
                            <div
                                key={item.label}
                                className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-2"
                            >
                                <dt className="font-bold text-[#2D3748]">{item.label}</dt>
                                <dd className="sp-num sm:col-span-2 text-[#475569] leading-relaxed whitespace-pre-line">
                                    {item.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-bold">
                    <Link
                        href="/course-price"
                        className="px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] text-[#0E4D64] transition-colors"
                    >
                        料金プランを見る
                    </Link>
                    <Link
                        href="/privacy"
                        className="px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] text-[#0E4D64] transition-colors"
                    >
                        プライバシーポリシー
                    </Link>
                    <Link
                        href="/terms"
                        className="px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] text-[#0E4D64] transition-colors"
                    >
                        利用規約
                    </Link>
                </div>
            </div>
        </div>
    );
}
