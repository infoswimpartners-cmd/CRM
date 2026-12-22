'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';

interface SiteFooterProps {
    isPreview?: boolean;
}

const MAJOR_AREA_LINKS = [
    { slug: 'tokyo', label: '東京都全域' },
    { slug: 'meguro', label: '目黒区' },
    { slug: 'minato', label: '港区' },
    { slug: 'shinagawa', label: '品川区' },
    { slug: 'setagaya', label: '世田谷区' },
    { slug: 'shibuya', label: '渋谷区' },
    { slug: 'shinjuku', label: '新宿区' },
    { slug: 'koto', label: '江東区（豊洲）' },
    { slug: 'yokohama', label: '横浜市' },
    { slug: 'kawasaki', label: '川崎市' },
    { slug: 'urayasu', label: '浦安市' },
    { slug: 'chiba', label: '千葉市' },
    { slug: 'saitama', label: 'さいたま・川口' },
    { slug: 'osaka', label: '大阪市・北摂' },
];

export function SiteFooter({ isPreview }: SiteFooterProps) {
    const pathname = usePathname() || '/';
    // Middlewareヘッダーに依存せず、現在のパスからプレビュー表示かを判定する
    const resolvedIsPreview = isPreview ?? (pathname === '/site' || pathname.startsWith('/site/'));
    const homeHref = resolvedIsPreview ? '/site' : '/';
    const privacyHref = resolvedIsPreview ? '/site/privacy' : '/privacy';
    const termsHref = resolvedIsPreview ? '/site/terms' : '/terms';

    return (
        <footer className="relative z-10 bg-white/86 backdrop-blur-[3px] text-[#475569] border-t border-[#CBE6F0]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
                    {/* ブランド情報 */}
                    <div className="lg:col-span-4 space-y-4">
                        <div>
                            <Link href={homeHref} className="inline-block">
                                <Image
                                    src="/logo_wide.png"
                                    alt="SWIM PARTNERS"
                                    width={150}
                                    height={36}
                                    className="h-7 w-auto object-contain"
                                />
                            </Link>
                            <p className="text-xs font-bold text-[#0E4D64] mt-2">
                                初心者専門・出張型マンツーマン水泳レッスン
                            </p>
                        </div>
                        <p className="text-xs text-[#475569] leading-relaxed max-w-sm">
                            東京・神奈川・千葉・埼玉・大阪の公営温水プールやマンション共用プール・ホテルのプール等へプロコーチが出張。人目を気にせず、お子様から大人の方まで自分のペースで水泳を楽しめます。
                        </p>
                        <div className="text-xs text-[#475569] space-y-1 pt-1">
                            <p className="sp-num">営業時間：{SITE_CONFIG.businessHours}</p>
                            <p>メール：{SITE_CONFIG.email}</p>
                        </div>
                    </div>

                    {/* サービス案内 */}
                    <div className="lg:col-span-3 space-y-3">
                        <h3 className="text-xs font-bold tracking-widest text-[#0E4D64] uppercase">
                            Service
                        </h3>
                        <ul className="space-y-2.5 text-xs sm:text-sm text-[#2D3748]">
                            <li>
                                <Link href={homeHref} className="hover:text-[#0E4D64] transition-colors">
                                    トップページ
                                </Link>
                            </li>
                            <li>
                                <Link href="/course-price" className="hover:text-[#0E4D64] transition-colors">
                                    料金プラン・システム
                                </Link>
                            </li>
                            <li>
                                <Link href="/swimmingcoach" className="hover:text-[#0E4D64] transition-colors">
                                    コーチのご紹介
                                </Link>
                            </li>
                            <li>
                                <Link href="/faq" className="hover:text-[#0E4D64] transition-colors">
                                    よくあるご質問（Q&amp;A）
                                </Link>
                            </li>
                            <li>
                                <Link href="/articles" className="hover:text-[#0E4D64] transition-colors">
                                    お役立ち記事・コラム
                                </Link>
                            </li>
                            <li>
                                <Link href="/voices" className="hover:text-[#0E4D64] transition-colors">
                                    利用者の声
                                </Link>
                            </li>
                            <li>
                                <Link
                                    href="/adult/tokyo-minato-shibuya-shinagawa-meguro"
                                    className="hover:text-[#0E4D64] transition-colors"
                                >
                                    大人の水泳個人レッスン（平日午前）
                                </Link>
                            </li>
                            <li>
                                <Link
                                    href="/english-swim"
                                    className="hover:text-[#0E4D64] transition-colors"
                                >
                                    英語 × マンツーマン水泳（東京・横浜）
                                </Link>
                            </li>
                        </ul>
                    </div>

                    {/* 対応エリア */}
                    <div className="lg:col-span-3 space-y-3">
                        <h3 className="text-xs font-bold tracking-widest text-[#0E4D64] uppercase">
                            Area
                        </h3>
                        <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#2D3748]">
                            {MAJOR_AREA_LINKS.map((area) => (
                                <li key={area.slug}>
                                    <Link
                                        href={`/personal_swim/${area.slug}`}
                                        className="hover:text-[#0E4D64] transition-colors"
                                    >
                                        {area.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* ご相談・法人・採用 */}
                    <div className="lg:col-span-2 space-y-3">
                        <h3 className="text-xs font-bold tracking-widest text-[#0E4D64] uppercase">
                            Contact
                        </h3>
                        <ul className="space-y-2.5 text-xs sm:text-sm text-[#2D3748]">
                            <li>
                                <Link href="/trial" className="hover:text-[#0E4D64] transition-colors">
                                    Web体験お申し込み
                                </Link>
                            </li>
                            <li>
                                <a
                                    href={buildLineCtaHref({ type: 'inquiry', pos: 'footer' })}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="hover:text-[#0E4D64] transition-colors"
                                >
                                    公式LINEで相談
                                </a>
                            </li>
                            <li>
                                <Link href="/corporate" className="hover:text-[#0E4D64] transition-colors">
                                    学校・法人さまへ
                                </Link>
                            </li>
                            <li>
                                <Link href="/hiring" className="hover:text-[#0E4D64] transition-colors">
                                    コーチ採用情報
                                </Link>
                            </li>
                        </ul>
                    </div>
                </div>

                <div className="mt-12 pt-6 border-t border-[#D6EAF2] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#475569]">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                        <Link href={termsHref} className="hover:text-[#0E4D64] transition-colors">
                            利用規約
                        </Link>
                        <Link href={privacyHref} className="hover:text-[#0E4D64] transition-colors">
                            プライバシーポリシー
                        </Link>
                        <Link href="/legal/tokushoho" className="hover:text-[#0E4D64] transition-colors">
                            特定商取引法に基づく表記
                        </Link>
                    </div>
                    <p>© 2026 SWIM PARTNERS. All rights reserved.</p>
                </div>
            </div>
        </footer>
    );
}
