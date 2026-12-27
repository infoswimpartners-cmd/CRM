'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Lock, ShieldCheck, CheckCircle2, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
    verifyMemberPasswordResetToken,
    completeMemberPasswordResetWithToken,
} from '@/actions/member/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';

/**
 * 新しいパスワードの設定・更新画面
 */
export default function UpdatePasswordPage() {
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [checking, setChecking] = useState(true);
    const [sessionError, setSessionError] = useState<string | null>(null);
    const [resetToken, setResetToken] = useState<string | null>(null);
    const [redirectTarget, setRedirectTarget] = useState('/member/login');
    const router = useRouter();

    // 認証セッションまたは署名付き再設定トークンの初期化と確認
    useEffect(() => {
        const initSession = async () => {
            try {
                const params = new URLSearchParams(window.location.search);
                const token = params.get('token');

                // 署名付きワンタイムトークン方式（別ブラウザ・LINE内ブラウザ対応）
                if (token) {
                    const result = await verifyMemberPasswordResetToken(token);
                    if (!result.valid) {
                        const message =
                            result.error ||
                            '認証に失敗しました。リンクが無効または期限切れの可能性があります。';
                        setSessionError(message);
                        toast.error(message);
                        return;
                    }
                    setResetToken(token);
                    return;
                }

                // 従来の Supabase セッション / PKCE code 方式（後方互換）
                const supabase = createClient();
                const code = params.get('code');

                const {
                    data: { session },
                } = await supabase.auth.getSession();

                if (!session && code) {
                    const { error } = await supabase.auth.exchangeCodeForSession(code);
                    if (error) throw error;
                    window.history.replaceState({}, '', window.location.pathname);
                } else if (!session && !code) {
                    throw new Error('NoSession');
                }
            } catch (error: unknown) {
                console.error('Session init error:', error);
                const isNoSession = error instanceof Error && error.message === 'NoSession';
                const message = isNoSession
                    ? '有効な認証セッションが見つかりません。パスワード再設定メールのリンクから再度アクセスしてください。'
                    : '認証に失敗しました。リンクが無効または期限切れの可能性があります。';
                setSessionError(message);
                toast.error(message);
            } finally {
                setChecking(false);
            }
        };
        initSession();
    }, []);

    const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setLoading(true);

        const formData = new FormData(e.currentTarget);
        const password = formData.get('password') as string;
        const confirmPassword = formData.get('confirmPassword') as string;

        if (password !== confirmPassword) {
            toast.error('パスワードが一致しません');
            setLoading(false);
            return;
        }

        if (password.length < 8) {
            toast.error('パスワードは8文字以上で設定してください');
            setLoading(false);
            return;
        }

        try {
            // 署名付きワンタイムトークン方式での更新
            if (resetToken) {
                const result = await completeMemberPasswordResetWithToken(
                    resetToken,
                    password,
                    confirmPassword
                );
                if (!result.success) {
                    toast.error(result.error || 'パスワードの更新に失敗しました');
                    setLoading(false);
                    return;
                }

                const nextPath = result.autoLoginSucceeded ? '/member/dashboard' : '/member/login';
                setRedirectTarget(nextPath);
                setSuccess(true);
                toast.success('パスワードを更新しました');
                setTimeout(() => {
                    router.push(nextPath);
                }, 2000);
                return;
            }

            // 従来の Supabase セッション方式での更新（後方互換）
            const supabase = createClient();
            const {
                data: { session },
            } = await supabase.auth.getSession();
            if (!session) {
                throw new Error(
                    'セッションが有効ではありません。再度メールのリンクからアクセスしてください。'
                );
            }

            const { error } = await supabase.auth.updateUser({
                password: password,
            });

            if (error) throw error;

            setRedirectTarget('/member/login');
            setSuccess(true);
            toast.success('パスワードを更新しました');
            setTimeout(() => {
                router.push('/member/login');
            }, 3000);
        } catch (error: unknown) {
            console.error('Update password error:', error);
            const message = error instanceof Error ? error.message : '更新に失敗しました';
            if (message.includes('different from the old password')) {
                toast.error(
                    '新しいパスワードは、現在のパスワードと異なるものを設定してください。'
                );
            } else {
                toast.error(message);
            }
            setLoading(false);
        }
    };

    return (
        <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6 px-4">
            <div className="w-full max-w-md bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="text-center space-y-4">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-7 sm:h-8 w-auto" />
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-widest text-[#0369A1]">
                            Update Password
                        </p>
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                            パスワードの更新
                        </h1>
                        <p className="text-sm text-[#4A657C]">
                            新しいパスワードを設定してください
                        </p>
                    </div>
                </div>

                {checking ? (
                    <div className="flex flex-col items-center justify-center py-10 space-y-3">
                        <Loader2 className="h-8 w-8 text-[#0277B6] animate-spin" />
                        <p className="text-sm font-medium text-[#4A657C]">認証を確認中...</p>
                    </div>
                ) : success ? (
                    <div className="text-center space-y-5 py-2">
                        <div className="w-14 h-14 bg-[#E8F6FD] border border-[#CFE7F5] rounded-2xl flex items-center justify-center mx-auto text-[#0277B6]">
                            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                        </div>
                        <div className="space-y-2">
                            <p className="text-sm font-bold text-[#0F2940]">
                                パスワードの設定が完了しました
                            </p>
                            <p className="text-sm text-[#4A657C] leading-relaxed">
                                {redirectTarget === '/member/dashboard'
                                    ? '自動的に会員マイページへ移動します。切り替わらない場合は下のボタンから移動してください。'
                                    : '自動的にログイン画面へ移動します。切り替わらない場合は下のボタンから移動してください。'}
                            </p>
                        </div>
                        <Button
                            asChild
                            className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm rounded-full whitespace-nowrap transition-all"
                        >
                            <Link href={redirectTarget}>
                                {redirectTarget === '/member/dashboard'
                                    ? '会員マイページへ進む'
                                    : 'ログイン画面へ'}
                            </Link>
                        </Button>
                    </div>
                ) : sessionError ? (
                    <div className="space-y-5">
                        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 sm:p-5 flex items-start gap-3">
                            <AlertCircle
                                className="h-5 w-5 text-rose-700 shrink-0 mt-0.5"
                                aria-hidden="true"
                            />
                            <p className="text-sm text-rose-900 leading-relaxed min-w-0 flex-1">
                                {sessionError}
                            </p>
                        </div>
                        <div className="space-y-2.5">
                            <Button
                                asChild
                                className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm rounded-full whitespace-nowrap transition-all"
                            >
                                <Link href="/member/forgot-password">
                                    再設定メールをもう一度送る
                                </Link>
                            </Button>
                            <Button
                                asChild
                                variant="outline"
                                className="w-full min-h-[48px] px-5 bg-[#F3FAFE] hover:bg-[#E8F6FD] active:bg-[#D9F0FC] border border-[#CFE7F5] text-[#0F2940] font-medium text-sm rounded-full whitespace-nowrap transition-colors"
                            >
                                <Link href="/member/login">ログイン画面に戻る</Link>
                            </Button>
                        </div>
                    </div>
                ) : (
                    <form onSubmit={handleUpdatePassword} className="space-y-5">
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label
                                    htmlFor="password"
                                    className="text-xs font-bold text-[#4A657C] block"
                                >
                                    新しいパスワード（8文字以上）
                                </Label>
                                <div className="relative">
                                    <Lock
                                        className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A657C] shrink-0"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        id="password"
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        placeholder="8文字以上の英数字"
                                        required
                                        minLength={8}
                                        className="h-12 pl-10 pr-12 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl text-[#0F2940] placeholder:text-[#4A657C]/60 focus-visible:border-[#0277B6] focus-visible:ring-[#0277B6]/20"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        aria-label={
                                            showPassword ? 'パスワードを隠す' : 'パスワードを表示'
                                        }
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

                            <div className="space-y-2">
                                <Label
                                    htmlFor="confirmPassword"
                                    className="text-xs font-bold text-[#4A657C] block"
                                >
                                    パスワード（確認用再入力）
                                </Label>
                                <div className="relative">
                                    <Lock
                                        className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A657C] shrink-0"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        id="confirmPassword"
                                        name="confirmPassword"
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        placeholder="確認のためもう一度入力"
                                        required
                                        className="h-12 pl-10 pr-12 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl text-[#0F2940] placeholder:text-[#4A657C]/60 focus-visible:border-[#0277B6] focus-visible:ring-[#0277B6]/20"
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setShowConfirmPassword(!showConfirmPassword)
                                        }
                                        aria-label={
                                            showConfirmPassword
                                                ? '確認用パスワードを隠す'
                                                : '確認用パスワードを表示'
                                        }
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-[#4A657C] hover:text-[#0F2940] active:bg-[#E8F6FD] transition-colors"
                                    >
                                        {showConfirmPassword ? (
                                            <EyeOff className="h-4 w-4" />
                                        ) : (
                                            <Eye className="h-4 w-4" />
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <Button
                            type="submit"
                            disabled={loading}
                            className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm sm:text-base rounded-full whitespace-nowrap inline-flex items-center justify-center gap-2 transition-all"
                        >
                            {loading ? (
                                <Loader2 className="animate-spin h-5 w-5 shrink-0" />
                            ) : (
                                <>
                                    <span>パスワードを更新</span>
                                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                                </>
                            )}
                        </Button>
                    </form>
                )}
            </div>
        </div>
    );
}
