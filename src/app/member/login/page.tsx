'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { getCsrfToken } from 'next-auth/react';
import { toast } from 'sonner';
import { Loader2, KeyRound, Mail, UserPlus, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { MemberBrandLogo, LineOfficialIcon } from '@/components/member/MemberBrandLogo';
import { sanitizeMemberNextPath } from '@/lib/member-redirect';
import { login } from './actions';

const initialState = {
    error: '',
};

/**
 * 会員マイページ ログイン画面
 */
export default function MemberLoginPage() {
    const [state, formAction, isPending] = useActionState(login, initialState);
    const [lineLoading, setLineLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [nextParam, setNextParam] = useState<string | null>(null);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            const rawNext = params.get('next');
            if (rawNext) {
                setNextParam(sanitizeMemberNextPath(rawNext));
            }
        }
    }, []);

    useEffect(() => {
        if (state?.error) {
            toast.error(state.error);
        }
    }, [state?.error]);

    // NextAuth LINEログイン（中間確認ページをスキップしてPOST送信）
    const handleLineLogin = async () => {
        try {
            setLineLoading(true);

            const csrfToken = await getCsrfToken();
            if (!csrfToken) {
                throw new Error('認証トークンの取得に失敗しました。');
            }

            const form = document.createElement('form');
            form.method = 'POST';
            form.action = '/api/auth/signin/line';

            const csrfInput = document.createElement('input');
            csrfInput.type = 'hidden';
            csrfInput.name = 'csrfToken';
            csrfInput.value = csrfToken;

            const callbackInput = document.createElement('input');
            callbackInput.type = 'hidden';
            callbackInput.name = 'callbackUrl';
            callbackInput.value = nextParam ? sanitizeMemberNextPath(nextParam) : '/trio/dashboard';

            form.appendChild(csrfInput);
            form.appendChild(callbackInput);
            document.body.appendChild(form);
            form.submit();
        } catch (error: unknown) {
            console.error('LINE Login Error:', error);
            const message =
                error instanceof Error ? error.message : 'LINEログインの開始に失敗しました。';
            toast.error(message);
            setLineLoading(false);
        }
    };

    return (
        <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6 px-4">
            <div className="w-full max-w-md bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 space-y-7">
                {/* ヘッダー・ブランドロゴ */}
                <div className="text-center space-y-4">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-8 sm:h-9 w-auto" />
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-widest text-[#0369A1]">
                            Member Portal
                        </p>
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                            会員マイページにログイン
                        </h1>
                    </div>
                </div>

                {/* LINEログイン */}
                <div className="space-y-5">
                    <Button
                        type="button"
                        disabled={lineLoading}
                        onClick={handleLineLogin}
                        className="w-full min-h-[48px] px-5 bg-[#06C755] hover:bg-[#05B34C] active:scale-[0.98] text-white border-none rounded-full font-bold text-sm sm:text-base whitespace-nowrap inline-flex items-center justify-center gap-2.5 transition-all disabled:opacity-70"
                    >
                        {lineLoading ? (
                            <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                        ) : (
                            <>
                                <LineOfficialIcon className="w-5 h-5 shrink-0" />
                                <span>LINEでログイン・登録</span>
                            </>
                        )}
                    </Button>

                    <div className="relative py-1">
                        <div className="absolute inset-0 flex items-center" aria-hidden="true">
                            <span className="w-full border-t border-[#CFE7F5]" />
                        </div>
                        <div className="relative flex justify-center">
                            <span className="bg-white px-3 text-xs font-medium text-[#4A657C]">
                                またはメールアドレスでログイン
                            </span>
                        </div>
                    </div>
                </div>

                {/* メールアドレス・パスワードフォーム */}
                <form action={formAction} className="space-y-5">
                    {nextParam && (
                        <input type="hidden" name="next" value={sanitizeMemberNextPath(nextParam)} />
                    )}
                    <div className="space-y-2">
                        <Label
                            htmlFor="email"
                            className="text-xs font-bold text-[#4A657C] block"
                        >
                            メールアドレス
                        </Label>
                        <div className="relative">
                            <Mail
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A657C] shrink-0"
                                aria-hidden="true"
                            />
                            <Input
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                placeholder="example@mail.com"
                                required
                                className="h-12 pl-10 pr-4 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl text-[#0F2940] placeholder:text-[#4A657C]/60 focus-visible:border-[#0277B6] focus-visible:ring-[#0277B6]/20"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label
                            htmlFor="password"
                            className="text-xs font-bold text-[#4A657C] block"
                        >
                            パスワード
                        </Label>
                        <div className="relative">
                            <KeyRound
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A657C] shrink-0"
                                aria-hidden="true"
                            />
                            <Input
                                id="password"
                                name="password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                placeholder="パスワードを入力"
                                required
                                className="h-12 pl-10 pr-12 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl text-[#0F2940] placeholder:text-[#4A657C]/60 focus-visible:border-[#0277B6] focus-visible:ring-[#0277B6]/20"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-[#4A657C] hover:text-[#0F2940] active:bg-[#E8F6FD] transition-colors"
                            >
                                {showPassword ? (
                                    <EyeOff className="h-4 w-4" />
                                ) : (
                                    <Eye className="h-4 w-4" />
                                )}
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 min-h-[44px]">
                        <Checkbox
                            id="remember"
                            name="remember"
                            value="true"
                            className="border-[#CFE7F5] data-[state=checked]:bg-[#0277B6] data-[state=checked]:border-[#0277B6]"
                        />
                        <Label
                            htmlFor="remember"
                            className="text-sm font-medium text-[#4A657C] cursor-pointer py-2"
                        >
                            ログイン状態を維持する
                        </Label>
                    </div>

                    <Button
                        type="submit"
                        disabled={isPending}
                        className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm sm:text-base rounded-full whitespace-nowrap inline-flex items-center justify-center gap-2 transition-all"
                    >
                        {isPending ? (
                            <Loader2 className="animate-spin h-5 w-5 shrink-0" />
                        ) : (
                            'ログインする'
                        )}
                    </Button>
                </form>

                {/* 初回有効化・パスワード再設定 */}
                <div className="pt-5 border-t border-[#CFE7F5] space-y-4">
                    <Button
                        asChild
                        variant="outline"
                        className="w-full min-h-[48px] px-5 bg-[#F3FAFE] hover:bg-[#E8F6FD] active:bg-[#D9F0FC] border border-[#CFE7F5] rounded-full text-[#0369A1] font-bold text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors"
                    >
                        <Link href="/member/activate">
                            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>初めての方はこちら（有効化）</span>
                        </Link>
                    </Button>
                    <p className="text-xs text-center text-[#4A657C] leading-relaxed">
                        スクールに登録済みのメールアドレスと電話番号でアカウントを有効化できます。
                    </p>
                    <div className="text-center">
                        <Link
                            href="/member/forgot-password"
                            data-id="forgot-password-link"
                            className="inline-flex items-center justify-center min-h-[44px] px-3 text-xs font-medium text-[#0369A1] hover:underline underline-offset-4"
                        >
                            パスワードをお忘れの方はこちら
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
