'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Loader2, Mail, ArrowLeft, Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';

/**
 * パスワード再設定メール送信画面
 */
export default function ForgotPasswordPage() {
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);

    const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setLoading(true);

        const formData = new FormData(e.currentTarget);
        const email = formData.get('email') as string;

        try {
            const supabase = createClient();
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/auth/callback?next=/member/update-password`,
            });

            if (error) throw error;

            setSuccess(true);
            toast.success('パスワード再設定メールを送信しました');
        } catch (error: unknown) {
            console.error('Reset password error:', error);
            const message = error instanceof Error ? error.message : '送信に失敗しました';
            if (message.includes('rate limit exceeded')) {
                toast.error('送信制限を超えました。数分待ってから再度お試しください。');
            } else {
                toast.error(message);
            }
        } finally {
            setLoading(false);
        }
    };

    if (success) {
        return (
            <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6 px-4">
                <div className="w-full max-w-md bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 text-center space-y-6">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-7 sm:h-8 w-auto" />
                    </div>

                    <div className="w-14 h-14 bg-[#E8F6FD] border border-[#CFE7F5] rounded-2xl flex items-center justify-center mx-auto text-[#0277B6]">
                        <Send className="h-6 w-6" aria-hidden="true" />
                    </div>

                    <div className="space-y-2">
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                            送信完了
                        </h1>
                        <p className="text-sm text-[#4A657C] leading-relaxed">
                            パスワード再設定用のリンクを送信いたしました。メール内の案内に従って再設定を行ってください。
                        </p>
                    </div>

                    <Button
                        asChild
                        className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm sm:text-base rounded-full whitespace-nowrap inline-flex items-center justify-center transition-all"
                    >
                        <Link href="/member/login">ログイン画面に戻る</Link>
                    </Button>

                    <p className="text-xs text-[#4A657C] bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl p-4 leading-relaxed text-left">
                        メールが届かない場合は、迷惑メールフォルダをご確認いただくか、入力したメールアドレスに誤りがないかお確かめください。
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6 px-4">
            <div className="w-full max-w-md bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="text-center space-y-4">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-7 sm:h-8 w-auto" />
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-widest text-[#0369A1]">
                            Password Reset
                        </p>
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                            パスワードの再設定
                        </h1>
                        <p className="text-sm text-[#4A657C]">
                            ご登録のメールアドレスに再設定リンクをお送りします
                        </p>
                    </div>
                </div>

                <form onSubmit={handleResetPassword} className="space-y-5">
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

                    <Button
                        type="submit"
                        disabled={loading}
                        className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm sm:text-base rounded-full whitespace-nowrap inline-flex items-center justify-center gap-2 transition-all"
                    >
                        {loading ? (
                            <Loader2 className="animate-spin h-5 w-5 shrink-0" />
                        ) : (
                            '再設定リンクを送信'
                        )}
                    </Button>

                    <div className="text-center">
                        <Link
                            href="/member/login"
                            className="inline-flex items-center justify-center min-h-[44px] px-3 gap-1.5 text-xs font-medium text-[#0369A1] hover:underline underline-offset-4 whitespace-nowrap"
                        >
                            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>ログイン画面に戻る</span>
                        </Link>
                    </div>
                </form>
            </div>
        </div>
    );
}
