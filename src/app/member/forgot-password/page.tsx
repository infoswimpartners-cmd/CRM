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
            <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6">
                <div className="w-full max-w-md bg-white border border-slate-200 rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 sm:p-8 text-center space-y-6">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-7 sm:h-8 w-auto" />
                    </div>

                    <div className="w-14 h-14 bg-[#F1F5F9] border border-slate-200 rounded-md flex items-center justify-center mx-auto text-[#0E4D64]">
                        <Send className="h-6 w-6" aria-hidden="true" />
                    </div>

                    <div className="space-y-2">
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F172A]">
                            送信完了
                        </h1>
                        <p className="text-sm text-[#475569] leading-relaxed">
                            パスワード再設定用のリンクを送信いたしました。メール内の案内に従って再設定を行ってください。
                        </p>
                    </div>

                    <Button
                        asChild
                        className="w-full h-12 px-4 bg-[#0E4D64] hover:bg-[#0B3D50] text-white font-bold text-sm sm:text-base rounded-md whitespace-nowrap inline-flex items-center justify-center"
                    >
                        <Link href="/member/login">ログイン画面に戻る</Link>
                    </Button>

                    <p className="text-xs text-[#475569] bg-[#F8FAFC] border border-slate-200 rounded-md p-3 leading-relaxed text-left">
                        メールが届かない場合は、迷惑メールフォルダをご確認いただくか、入力したメールアドレスに誤りがないかお確かめください。
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6">
            <div className="w-full max-w-md bg-white border border-slate-200 rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 sm:p-8 space-y-6">
                <div className="text-center space-y-4">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-7 sm:h-8 w-auto" />
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0E4D64]">
                            Password Reset
                        </p>
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F172A]">
                            パスワードの再設定
                        </h1>
                        <p className="text-sm text-[#475569]">
                            ご登録のメールアドレスに再設定リンクをお送りします
                        </p>
                    </div>
                </div>

                <form onSubmit={handleResetPassword} className="space-y-5">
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

                    <Button
                        type="submit"
                        disabled={loading}
                        className="w-full h-12 px-4 bg-[#0E4D64] hover:bg-[#0B3D50] text-white font-bold text-sm sm:text-base rounded-md whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors"
                    >
                        {loading ? (
                            <Loader2 className="animate-spin h-5 w-5 shrink-0" />
                        ) : (
                            '再設定リンクを送信'
                        )}
                    </Button>

                    <div className="text-center pt-1">
                        <Link
                            href="/member/login"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E4D64] hover:underline underline-offset-4 whitespace-nowrap"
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
