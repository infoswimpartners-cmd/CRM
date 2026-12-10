'use client';

import { useEffect, useState } from 'react';
import liff from '@line/liff';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CreditCard, ExternalLink, Loader2 } from 'lucide-react';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';

/**
 * LIFF・LINE等からのStripeカスタマーポータル中継ページ
 */
export default function StripePortalRedirectPage() {
    const [status, setStatus] = useState<'loading' | 'redirecting' | 'error'>('loading');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [portalUrl, setPortalUrl] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;

        async function init() {
            try {
                // 1. LIFF の初期化（LINE内ブラウザで開かれた場合）
                const liffId = process.env.NEXT_PUBLIC_LIFF_ID || process.env.NEXT_PUBLIC_TRIAL_LIFF_ID;
                let lineUserId: string | null = null;

                if (liffId) {
                    try {
                        if (liff.id === null) {
                            await liff.init({ liffId });
                        }
                        if (liff.isLoggedIn()) {
                            const profile = await liff.getProfile();
                            lineUserId = profile.userId;
                        }
                    } catch (liffErr) {
                        console.warn('LIFF init warning:', liffErr);
                    }
                }

                // 2. クエリパラメータから lineUserId のみ補助取得（無検証 studentId は使用しない）
                const searchParams = new URLSearchParams(window.location.search);
                const queryLineUserId = searchParams.get('lineUserId');
                const targetLineUserId = lineUserId || queryLineUserId;

                // 3. API にポータルセッション作成をリクエスト
                const apiParams = new URLSearchParams();
                if (targetLineUserId) {
                    apiParams.set('lineUserId', targetLineUserId);
                }

                const queryStr = apiParams.toString();
                const res = await fetch(
                    queryStr ? `/api/member/stripe-portal?${queryStr}` : '/api/member/stripe-portal'
                );
                const data = await res.json();

                if (!isMounted) return;

                if (res.ok && data.url) {
                    setStatus('redirecting');
                    setPortalUrl(data.url);
                    window.location.href = data.url;
                } else {
                    setStatus('error');
                    setErrorMessage(data.error || 'お支払い情報の確認に失敗しました。');
                }
            } catch (err: any) {
                if (!isMounted) return;
                setStatus('error');
                setErrorMessage(err?.message || '通信エラーが発生しました。');
            }
        }

        init();

        return () => {
            isMounted = false;
        };
    }, []);

    return (
        <div className="min-h-screen bg-[#F3FAFE] flex flex-col items-center justify-center px-4 py-8">
            <div className="w-full max-w-md space-y-6">
                <div className="flex justify-center">
                    <MemberBrandLogo imgClassName="h-7 w-auto" />
                </div>

                <div className="bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 text-center space-y-5">
                    <div className="w-12 h-12 rounded-2xl bg-[#E8F6FD] border border-[#CFE7F5] text-[#0277B6] flex items-center justify-center mx-auto">
                        <CreditCard className="w-6 h-6 shrink-0" aria-hidden="true" />
                    </div>

                    {status === 'loading' && (
                        <div className="space-y-2.5">
                            <h1 className="member-heading text-lg font-bold text-[#0F2940] inline-flex items-center justify-center gap-2">
                                <Loader2 className="w-5 h-5 animate-spin text-[#0277B6] shrink-0" aria-hidden="true" />
                                <span>お支払い設定を確認中...</span>
                            </h1>
                            <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                                Stripeの専用ページに接続しています。そのまま少々お待ちください。
                            </p>
                        </div>
                    )}

                    {status === 'redirecting' && (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <h1 className="member-heading text-lg font-bold text-[#0F2940] inline-flex items-center justify-center gap-2">
                                    <Loader2 className="w-5 h-5 animate-spin text-[#0277B6] shrink-0" aria-hidden="true" />
                                    <span>Stripe画面へ移動中...</span>
                                </h1>
                                <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                                    自動で切り替わらない場合は、下のボタンから開いてください。
                                </p>
                            </div>

                            {portalUrl && (
                                <a
                                    href={portalUrl}
                                    className="group w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white text-sm font-bold whitespace-nowrap transition-all duration-300"
                                >
                                    <span>お支払い・領収書画面を開く</span>
                                    <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                                </a>
                            )}
                        </div>
                    )}

                    {status === 'error' && (
                        <div className="space-y-4 text-left">
                            <div className="flex items-center gap-2 text-rose-700 font-bold text-base">
                                <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                                <h1 className="member-heading text-base font-bold text-rose-700">
                                    お支払い情報が見つかりませんでした
                                </h1>
                            </div>

                            <p className="text-sm text-[#4A657C] leading-[1.85] tracking-[0.02em] bg-[#F3FAFE] p-4 rounded-xl border border-[#CFE7F5]">
                                {errorMessage}
                            </p>

                            <div className="pt-1 space-y-2.5">
                                <Link
                                    href="/member/billing"
                                    className="group w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white text-sm font-bold whitespace-nowrap transition-all duration-300"
                                >
                                    <span>ご契約・お支払い画面へ</span>
                                    <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" aria-hidden="true" />
                                </Link>

                                <Link
                                    href="/member/login"
                                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full border border-[#CFE7F5] bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] text-sm font-bold text-[#0F2940] whitespace-nowrap transition-colors duration-300"
                                >
                                    <span>会員ログインへ</span>
                                </Link>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
