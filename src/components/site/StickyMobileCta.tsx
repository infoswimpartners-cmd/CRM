'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowRight, Mail } from 'lucide-react';
import { buildLineCtaHref } from '@/lib/site/site-data';
import { LineIcon } from '@/components/site/SiteMotion';

export function StickyMobileCta() {
    const pathname = usePathname() || '/';
    const isCorporatePage =
        pathname === '/corporate' ||
        pathname === '/corporate/' ||
        pathname === '/site/corporate' ||
        pathname === '/site/corporate/';
    const hasHeroCta =
        pathname === '/' ||
        pathname === '/site' ||
        isCorporatePage ||
        pathname.startsWith('/personal_swim/') ||
        pathname.startsWith('/adult/') ||
        pathname.startsWith('/site/adult/');
    const [scrolledPastHero, setScrolledPastHero] = useState(false);

    useEffect(() => {
        if (!hasHeroCta) {
            return;
        }

        const handleScroll = () => {
            setScrolledPastHero(window.scrollY > 360);
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', handleScroll);
        };
    }, [hasHeroCta]);

    const visible = !hasHeroCta || scrolledPastHero;

    const lineHref = buildLineCtaHref({
        type: 'apply',
        pos: 'sticky',
        page: pathname,
    });

    return (
        <div
            aria-hidden={!visible}
            className={`md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-sm border-t border-[#D6EAF2] px-4 py-2.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                visible
                    ? 'translate-y-0 opacity-100'
                    : 'translate-y-full opacity-0 pointer-events-none'
            }`}
            style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
        >
            <div className="max-w-lg mx-auto min-h-[48px] flex items-center justify-between gap-3">
                {isCorporatePage ? (
                    <>
                        <div className="min-w-0 shrink">
                            <p className="text-[10px] font-bold text-[#0E4D64] leading-tight whitespace-nowrap">
                                法人・学校さま向け
                            </p>
                            <p className="text-[11px] text-[#475569] leading-tight mt-0.5 truncate">
                                お見積り・ご相談
                            </p>
                        </div>

                        <a
                            href="#contact"
                            tabIndex={visible ? undefined : -1}
                            className="group shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-full bg-[#0E4D64] hover:bg-[#0b3e50] active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap transition-all duration-200"
                        >
                            <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>お問い合わせフォームへ</span>
                            <ArrowRight
                                className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                    </>
                ) : (
                    <>
                        <div className="min-w-0 shrink">
                            <p className="text-[10px] font-bold text-[#0E4D64] leading-tight">
                                入会金0円・勧誘なし
                            </p>
                            <p className="text-[11px] text-[#475569] leading-tight mt-0.5 truncate">
                                LINEで簡単相談
                            </p>
                        </div>

                        <a
                            href={lineHref}
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            tabIndex={visible ? undefined : -1}
                            className="group shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-full bg-[#05A847] hover:bg-[#04913D] active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap transition-all duration-200"
                        >
                            <LineIcon className="w-4 h-4" />
                            <span>LINEで体験予約・相談</span>
                            <ArrowRight
                                className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                    </>
                )}
            </div>
        </div>
    );
}
