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
            callbackInput.value = '/member/dashboard';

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
        <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6">
            <div className="w-full max-w-md bg-white border border-slate-200 rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 sm:p-8 space-y-7">
                {/* ヘッダー・ブランドロゴ */}
                <div className="text-center space-y-4">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-8 sm:h-9 w-auto" />
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0E4D64]">
                            Member Portal
                        </p>
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F172A]">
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
                        className="w-full h-12 px-4 bg-[#06C755] hover:bg-[#05b34d] text-white border-none rounded-md font-bold text-sm sm:text-base whitespace-nowrap inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-70"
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
                            <span className="w-full border-t border-slate-200" />
                        </div>
                        <div className="relative flex justify-center">
                            <span className="bg-white px-3 text-xs font-medium text-[#475569]">
                                またはメールアドレスでログイン
                            </span>
                        </div>
                    </div>
                </div>

                {/* メールアドレス・パスワードフォーム */}
                <form action={formAction} className="space-y-5">
                    <div className="space-y-2">
                        <Label
                            htmlFor="email"
                            className="text-xs font-bold text-[#475569] block"
                        >
                            メールアドレス
                        </Label>
                        <div className="relative">
                            <Mail
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 shrink-0"
                                aria-hidden="true"
                            />
                            <Input
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                placeholder="example@mail.com"
                                required
                                className="h-12 pl-10 pr-3.5 bg-white border border-slate-200 rounded-md text-[#0F172A] placeholder:text-slate-400 focus-visible:border-[#0E4D64] focus-visible:ring-[#0E4D64]/20"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label
                            htmlFor="password"
                            className="text-xs font-bold text-[#475569] block"
                        >
                            パスワード
                        </Label>
                        <div className="relative">
                            <KeyRound
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 shrink-0"
                                aria-hidden="true"
                            />
                            <Input
                                id="password"
                                name="password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                placeholder="パスワードを入力"
                                required
                                className="h-12 pl-10 pr-11 bg-white border border-slate-200 rounded-md text-[#0F172A] placeholder:text-slate-400 focus-visible:border-[#0E4D64] focus-visible:ring-[#0E4D64]/20"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#0F172A] transition-colors"
                            >
                                {showPassword ? (
                                    <EyeOff className="h-4 w-4" />
                                ) : (
                                    <Eye className="h-4 w-4" />
                                )}
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <Checkbox
                            id="remember"
                            name="remember"
                            value="true"
                            className="border-slate-300 data-[state=checked]:bg-[#0E4D64] data-[state=checked]:border-[#0E4D64]"
                        />
                        <Label
                            htmlFor="remember"
                            className="text-sm font-medium text-[#475569] cursor-pointer"
                        >
                            ログイン状態を維持する
                        </Label>
                    </div>

                    <Button
                        type="submit"
                        disabled={isPending}
                        className="w-full h-12 px-4 bg-[#0E4D64] hover:bg-[#0B3D50] text-white font-bold text-sm sm:text-base rounded-md whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors"
                    >
                        {isPending ? (
                            <Loader2 className="animate-spin h-5 w-5 shrink-0" />
                        ) : (
                            'ログインする'
                        )}
                    </Button>
                </form>

                {/* 初回有効化・パスワード再設定 */}
                <div className="pt-4 border-t border-slate-200 space-y-4">
                    <Button
                        asChild
                        variant="outline"
                        className="w-full h-12 px-4 bg-white hover:bg-[#F1F5F9] border border-slate-200 rounded-md text-[#0E4D64] font-bold text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors"
                    >
                        <Link href="/member/activate">
                            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>初めての方はこちら（有効化）</span>
                        </Link>
                    </Button>
                    <p className="text-xs text-center text-[#475569] leading-relaxed">
                        スクールに登録済みのメールアドレスと電話番号でアカウントを有効化できます。
                    </p>
                    <div className="text-center pt-1">
                        <Link
                            href="/member/forgot-password"
                            data-id="forgot-password-link"
                            className="text-xs font-medium text-[#0E4D64] hover:underline underline-offset-4"
                        >
                            パスワードをお忘れの方はこちら
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
