'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
    Loader2,
    CheckCircle2,
    UserCheck,
    ShieldCheck,
    Mail,
    Phone,
    Lock,
    Eye,
    EyeOff,
    ArrowLeft,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';
import { verifyMemberForActivation } from '@/actions/member/auth';
import { createClient } from '@/lib/supabase/client';

/**
 * 初回利用時の会員アカウント有効化画面（3ステップ）
 */
export default function MemberActivatePage() {
    const [step, setStep] = useState(1); // 1: 本人確認, 2: パスワード設定, 3: 完了
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [verifiedData, setVerifiedData] = useState<{
        studentId: string;
        fullName: string;
        email: string;
    } | null>(null);

    // ステップ1: 登録済みメールアドレス・電話番号で本人確認
    const handleVerify = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setLoading(true);
        const formData = new FormData(e.currentTarget);
        const email = formData.get('email') as string;
        const phone = formData.get('phone') as string;

        try {
            const result = await verifyMemberForActivation(email, phone);
            if (result.success && result.studentId) {
                setVerifiedData({
                    studentId: result.studentId,
                    fullName: result.fullName || '',
                    email: result.email || email,
                });
                setStep(2);
                toast.success('本人確認が完了しました');
            } else {
                toast.error(result.message || '認証に失敗しました');
            }
        } catch {
            toast.error('システムエラーが発生しました');
        } finally {
            setLoading(false);
        }
    };

    // ステップ2: パスワード設定（Supabase Auth 登録）
    const handleActivate = async (e: React.FormEvent<HTMLFormElement>) => {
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
            const supabase = createClient();

            const { error: signUpError } = await supabase.auth.signUp({
                email: verifiedData!.email,
                password: password,
                options: {
                    data: {
                        full_name: verifiedData!.fullName,
                    },
                    emailRedirectTo: `${window.location.origin}/auth/callback?next=/member/dashboard`,
                },
            });

            if (signUpError) throw signUpError;

            setStep(3);
            toast.success('アカウントが有効化されました');
        } catch (error: unknown) {
            console.error('Activation error:', error);
            const message = error instanceof Error ? error.message : '有効化に失敗しました';
            toast.error(message);
        } finally {
            setLoading(false);
        }
    };

    const stepHeading =
        step === 1 ? 'ご本人確認' : step === 2 ? 'パスワード設定' : '有効化完了';
    const stepDescription =
        step === 1
            ? '登録情報の確認'
            : step === 2
              ? 'ログイン用パスワードの設定'
              : '設定が完了しました';

    return (
        <div className="min-h-[calc(100dvh-3rem)] flex flex-col items-center justify-center py-6 px-4">
            <div className="w-full max-w-md bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 space-y-6">
                {/* ロゴ・ステップインジケーター */}
                <div className="text-center space-y-4">
                    <div className="flex justify-center">
                        <MemberBrandLogo imgClassName="h-7 sm:h-8 w-auto" />
                    </div>

                    <div
                        className="flex justify-center items-center gap-2 pt-1"
                        aria-label={`全3ステップ中 ステップ${step}`}
                    >
                        {[1, 2, 3].map((item) => (
                            <span
                                key={item}
                                className={`h-1.5 w-12 rounded-full transition-colors duration-400 ${
                                    step >= item ? 'bg-[#0277B6]' : 'bg-[#CFE7F5]'
                                }`}
                            />
                        ))}
                    </div>

                    <div className="space-y-1">
                        <p className="member-tabular text-xs font-semibold uppercase tracking-widest text-[#0369A1]">
                            Step {step} / 3
                        </p>
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                            {stepHeading}
                        </h1>
                        <p className="text-sm text-[#4A657C]">{stepDescription}</p>
                    </div>
                </div>

                {/* ステップ1: 本人確認フォーム */}
                {step === 1 && (
                    <form onSubmit={handleVerify} className="space-y-5">
                        <div className="bg-[#E8F6FD] border border-[#CFE7F5] rounded-xl p-4 sm:p-5 text-xs sm:text-sm text-[#4A657C] leading-relaxed">
                            お申し込み時にご登録いただいた
                            <span className="font-bold text-[#0F2940]">メールアドレス</span>と
                            <span className="font-bold text-[#0F2940]">電話番号</span>
                            を入力してください。
                        </div>

                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label
                                    htmlFor="email"
                                    className="text-xs font-bold text-[#4A657C] block"
                                >
                                    登録メールアドレス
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
                                    htmlFor="phone"
                                    className="text-xs font-bold text-[#4A657C] block"
                                >
                                    登録電話番号
                                </Label>
                                <div className="relative">
                                    <Phone
                                        className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A657C] shrink-0"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        id="phone"
                                        name="phone"
                                        type="tel"
                                        autoComplete="tel"
                                        placeholder="09012345678"
                                        required
                                        className="h-12 pl-10 pr-4 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl text-[#0F2940] placeholder:text-[#4A657C]/60 focus-visible:border-[#0277B6] focus-visible:ring-[#0277B6]/20"
                                    />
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
                                    <span>本人確認を行う</span>
                                    <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                                </>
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
                )}

                {/* ステップ2: パスワード設定 */}
                {step === 2 && verifiedData && (
                    <form onSubmit={handleActivate} className="space-y-5">
                        <div className="bg-[#E8F6FD] border border-[#CFE7F5] rounded-xl p-4 sm:p-5 flex items-center gap-3">
                            <CheckCircle2
                                className="h-5 w-5 text-[#0277B6] shrink-0"
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-[#4A657C]">
                                    認証済み会員
                                </p>
                                <p className="text-sm font-bold text-[#0F2940] truncate">
                                    {verifiedData.fullName} 様
                                </p>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label
                                    htmlFor="password"
                                    className="text-xs font-bold text-[#4A657C] block"
                                >
                                    パスワードの設定（8文字以上）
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
                                        placeholder="確認のため再入力してください"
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
                                    <span>パスワードを設定する</span>
                                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                                </>
                            )}
                        </Button>
                    </form>
                )}

                {/* ステップ3: 完了 */}
                {step === 3 && (
                    <div className="text-center space-y-6 py-2">
                        <div className="w-14 h-14 bg-[#E8F6FD] border border-[#CFE7F5] rounded-2xl flex items-center justify-center mx-auto text-[#0277B6]">
                            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                        </div>

                        <div className="space-y-2.5">
                            <h2 className="member-heading text-lg font-bold text-[#0F2940]">
                                準備が整いました
                            </h2>
                            <p className="text-sm text-[#4A657C] leading-relaxed">
                                アカウントの有効化が完了しました。ご入力いただいたメールアドレスに確認メールをお送りしましたので、ご確認ください。
                            </p>
                            <p className="text-xs text-[#4A657C] bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl p-4 leading-relaxed text-left">
                                確認メール内のリンクをクリックせずログインできる場合もありますが、安全のためメールのご確認をお願いいたします。
                            </p>
                        </div>

                        <Button
                            asChild
                            className="w-full min-h-[48px] px-5 bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white font-bold text-sm sm:text-base rounded-full whitespace-nowrap inline-flex items-center justify-center transition-all"
                        >
                            <Link href="/member/login">ログイン画面へ</Link>
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}
