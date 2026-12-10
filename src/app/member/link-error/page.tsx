'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Loader2, LogOut } from 'lucide-react';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';

/**
 * 会員データ連携エラー画面コンテンツ
 */
function MemberLinkErrorContent() {
    const searchParams = useSearchParams();
    const [signingOut, setSigningOut] = useState(false);
    const message = searchParams.get('message') || '連携エラーが発生しました';

    // Supabase Auth と NextAuth の両方を確実にサインアウトしてログイン画面へ戻す
    const handleLogout = async () => {
        setSigningOut(true);
        try {
            const supabase = createClient();
            await supabase.auth.signOut();
        } catch (error) {
            console.error('Supabase signOut error:', error);
        } finally {
            await nextAuthSignOut({ callbackUrl: '/member/login' });
        }
    };

    return (
        <div className="w-full max-w-md bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-4">
                <div className="flex justify-center">
                    <MemberBrandLogo imgClassName="h-7 sm:h-8 w-auto" />
                </div>
                <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-widest text-rose-700">
                        Account Link Error
                    </p>
                    <h1 className="member-heading text-xl font-bold text-[#0F2940]">
                        会員データの連携に失敗しました
                    </h1>
                </div>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 sm:p-5 flex items-start gap-3">
                <AlertCircle
                    className="h-5 w-5 text-rose-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                />
                <p className="text-sm font-medium text-rose-900 leading-relaxed min-w-0 flex-1">
                    {message}
                </p>
            </div>

            <p className="text-sm text-[#4A657C] leading-relaxed">
                ご登録のLINEアカウントまたはメールアドレスが、スクール管理上の会員情報と一致しない可能性があります。お手数ですが、一度ログアウトのうえ事務局までお問い合わせください。
            </p>

            <div className="space-y-3 pt-1">
                <Button
                    type="button"
                    disabled={signingOut}
                    onClick={handleLogout}
                    className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm rounded-full whitespace-nowrap inline-flex items-center justify-center gap-2 transition-all"
                >
                    {signingOut ? (
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    ) : (
                        <>
                            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>ログアウトして戻る</span>
                        </>
                    )}
                </Button>

                <div className="text-center">
                    <a
                        href="mailto:info.swimpartners@gmail.com"
                        className="inline-flex items-center justify-center min-h-[44px] px-3 text-xs font-medium text-[#0369A1] hover:underline underline-offset-4"
                    >
                        事務局へメールで問い合わせる
                    </a>
                </div>
            </div>
        </div>
    );
}

/**
 * 会員データ連携エラー画面
 */
export default function MemberLinkErrorPage() {
    return (
        <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6 px-4">
            <Suspense
                fallback={
                    <div className="w-full max-w-md bg-white border border-[#CFE7F5] rounded-2xl p-8 text-center text-sm text-[#4A657C]">
                        読み込み中...
                    </div>
                }
            >
                <MemberLinkErrorContent />
            </Suspense>
        </div>
    );
}
