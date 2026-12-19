'use client';

import React, { useState, useEffect } from 'react';
import { CheckCircle2, Loader2, Send, AlertCircle } from 'lucide-react';

interface InquiryFormProps {
    mode: 'hiring' | 'corporate';
}

export function InquiryForm({ mode }: InquiryFormProps) {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isCompleted, setIsCompleted] = useState(false);
    const [agreedPrivacy, setAgreedPrivacy] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [utmParams, setUtmParams] = useState<{
        utm_source?: string;
        utm_medium?: string;
        utm_campaign?: string;
    }>({});

    // 共通フィールド
    const [email, setEmail] = useState('');
    const [website, setWebsite] = useState(''); // スパム対策ハニーポット

    // 求人応募（hiring）用フィールド
    const [fullName, setFullName] = useState('');
    const [fullNameKana, setFullNameKana] = useState('');
    const [nearestStation, setNearestStation] = useState('');
    const [careerSummary, setCareerSummary] = useState('');
    const [hiringMessage, setHiringMessage] = useState('');

    // 法人・学校（corporate）用フィールド
    const [organizationName, setOrganizationName] = useState('');
    const [phone, setPhone] = useState('');
    const [contactPersonName, setContactPersonName] = useState('');
    const [serviceType, setServiceType] = useState<'指導受託' | 'コーチ派遣' | 'まずは相談したい' | ''>('');
    const [corporateMessage, setCorporateMessage] = useState('');

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        setUtmParams({
            utm_source: params.get('utm_source') || undefined,
            utm_medium: params.get('utm_medium') || undefined,
            utm_campaign: params.get('utm_campaign') || undefined,
        });
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMessage(null);
        if (mode === 'corporate' && !serviceType) {
            setErrorMessage('ご希望のサービスを選択してください。');
            return;
        }
        if (!agreedPrivacy) {
            setErrorMessage('個人情報の取り扱い（プライバシーポリシー）への同意が必要です。');
            return;
        }
        setIsSubmitting(true);

        try {
            const payload =
                mode === 'hiring'
                    ? {
                          inquiryType: 'hiring' as const,
                          contactName: fullName.trim(),
                          email: email.trim(),
                          sourcePath: '/hiring',
                          website,
                          ...utmParams,
                          details: {
                              fullNameKana: fullNameKana.trim(),
                              nearestStation: nearestStation.trim(),
                              careerSummary: careerSummary.trim(),
                              message: hiringMessage.trim(),
                          },
                      }
                    : {
                          inquiryType: 'corporate' as const,
                          contactName: contactPersonName.trim(),
                          organizationName: organizationName.trim(),
                          email: email.trim(),
                          phone: phone.trim() || undefined,
                          sourcePath: '/corporate',
                          website,
                          ...utmParams,
                          details: {
                              serviceType,
                              message: corporateMessage.trim(),
                          },
                      };

            const res = await fetch('/api/site/inquiries', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json.success) {
                throw new Error(json.error || '送信に失敗しました。入力内容をご確認のうえ再度お試しください。');
            }

            setIsCompleted(true);
        } catch (err: any) {
            setErrorMessage(err?.message || '通信エラーが発生しました。');
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isCompleted) {
        return (
            <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 text-center space-y-4">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-[#0E4D64] mx-auto">
                    <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-[#2D3748]">
                    {mode === 'hiring'
                        ? 'ご応募ありがとうございます'
                        : 'お問い合わせありがとうございます'}
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed max-w-md mx-auto">
                    内容を受け付けいたしました。担当者より通常1〜3営業日以内に、ご入力いただいたメールアドレス宛にご連絡いたします。
                </p>
            </div>
        );
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-5 sm:p-8 space-y-5"
        >
            {/* スパム対策用ハニーポット */}
            <div className="hidden" aria-hidden="true">
                <label htmlFor={`website-${mode}`}>Website</label>
                <input
                    id={`website-${mode}`}
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                />
            </div>

            {errorMessage && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs sm:text-sm text-red-700"
                >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMessage}</span>
                </div>
            )}

            {mode === 'hiring' ? (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label htmlFor="hiring-name" className="block text-sm font-bold text-[#2D3748]">
                                氏名（漢字）<span className="text-red-600 ml-1">*</span>
                            </label>
                            <input
                                id="hiring-name"
                                name="fullName"
                                type="text"
                                required
                                autoComplete="name"
                                placeholder="例：山田 太郎"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="hiring-kana" className="block text-sm font-bold text-[#2D3748]">
                                氏名（フリガナ）<span className="text-red-600 ml-1">*</span>
                            </label>
                            <input
                                id="hiring-kana"
                                name="fullNameKana"
                                type="text"
                                required
                                placeholder="例：ヤマダ タロウ"
                                value={fullNameKana}
                                onChange={(e) => setFullNameKana(e.target.value)}
                                className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label htmlFor="hiring-email" className="block text-sm font-bold text-[#2D3748]">
                                メールアドレス<span className="text-red-600 ml-1">*</span>
                            </label>
                            <input
                                id="hiring-email"
                                name="email"
                                type="email"
                                required
                                autoComplete="email"
                                placeholder="example@email.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="hiring-station" className="block text-sm font-bold text-[#2D3748]">
                                最寄り駅<span className="text-red-600 ml-1">*</span>
                            </label>
                            <input
                                id="hiring-station"
                                name="nearestStation"
                                type="text"
                                required
                                placeholder="例：東京駅"
                                value={nearestStation}
                                onChange={(e) => setNearestStation(e.target.value)}
                                className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="hiring-career" className="block text-sm font-bold text-[#2D3748]">
                            経歴・指導歴<span className="text-red-600 ml-1">*</span>
                        </label>
                        <input
                            id="hiring-career"
                            name="careerSummary"
                            type="text"
                            required
                            placeholder="例：全国大会出場 / 指導歴8年"
                            value={careerSummary}
                            onChange={(e) => setCareerSummary(e.target.value)}
                            className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="hiring-message" className="block text-sm font-bold text-[#2D3748]">
                            その他、質問事項・稼働希望エリアなど<span className="text-red-600 ml-1">*</span>
                        </label>
                        <textarea
                            id="hiring-message"
                            name="message"
                            required
                            rows={4}
                            placeholder="稼働可能な曜日やエリア、ご質問などをご記入ください。"
                            value={hiringMessage}
                            onChange={(e) => setHiringMessage(e.target.value)}
                            className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                        />
                    </div>
                </>
            ) : (
                <>
                    <div className="space-y-1.5">
                        <label htmlFor="corp-org" className="block text-sm font-bold text-[#2D3748]">
                            貴校名・施設名・クラブ名<span className="text-red-600 ml-1">*</span>
                        </label>
                        <input
                            id="corp-org"
                            name="organizationName"
                            type="text"
                            required
                            autoComplete="organization"
                            placeholder="例：〇〇インターナショナルスクール"
                            value={organizationName}
                            onChange={(e) => setOrganizationName(e.target.value)}
                            className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label htmlFor="corp-person" className="block text-sm font-bold text-[#2D3748]">
                                ご担当者名<span className="text-red-600 ml-1">*</span>
                            </label>
                            <input
                                id="corp-person"
                                name="contactName"
                                type="text"
                                required
                                autoComplete="name"
                                placeholder="例：山田 太郎"
                                value={contactPersonName}
                                onChange={(e) => setContactPersonName(e.target.value)}
                                className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="corp-email" className="block text-sm font-bold text-[#2D3748]">
                                メールアドレス<span className="text-red-600 ml-1">*</span>
                            </label>
                            <input
                                id="corp-email"
                                name="email"
                                type="email"
                                required
                                autoComplete="email"
                                placeholder="例：name@school.example.jp"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="corp-phone" className="block text-sm font-bold text-[#2D3748]">
                            電話番号（任意）
                        </label>
                        <input
                            id="corp-phone"
                            name="phone"
                            type="tel"
                            autoComplete="tel"
                            placeholder="例：03-1234-5678"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                        />
                    </div>

                    <fieldset className="space-y-2">
                        <legend className="text-sm font-bold text-[#2D3748]">
                            ご希望のサービス<span className="text-red-600 ml-1">*</span>
                        </legend>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {(['指導受託', 'コーチ派遣', 'まずは相談したい'] as const).map((option) => (
                                <label
                                    key={option}
                                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium cursor-pointer transition-colors ${
                                        serviceType === option
                                            ? 'border-[#0E4D64] bg-[#E6F4F9] text-[#0E4D64] font-bold'
                                            : 'border-[#D6EAF2] bg-white text-[#475569] hover:bg-[#F4FAFC]'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="serviceType"
                                        value={option}
                                        required
                                        checked={serviceType === option}
                                        onChange={() => setServiceType(option)}
                                        className="accent-[#0E4D64]"
                                    />
                                    <span>{option}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <div className="space-y-1.5">
                        <label htmlFor="corp-message" className="block text-sm font-bold text-[#2D3748]">
                            実施予定時期・対象学年・ご相談内容（任意）
                        </label>
                        <textarea
                            id="corp-message"
                            name="message"
                            rows={4}
                            placeholder="例：2027年1月〜3月頃、小学部向けに全6回程度の実施を検討しています。"
                            value={corporateMessage}
                            onChange={(e) => setCorporateMessage(e.target.value)}
                            className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-[#2D3748] focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
                        />
                    </div>
                </>
            )}

            <div className="pt-2 border-t border-[#D6EAF2] space-y-4">
                <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#475569] cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={agreedPrivacy}
                        onChange={(e) => setAgreedPrivacy(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-[#CBE6F0] accent-[#0E4D64] shrink-0"
                    />
                    <span>
                        <a
                            href="/privacy"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[#0E4D64] underline underline-offset-2 hover:text-[#2D3748]"
                        >
                            プライバシーポリシー
                        </a>
                        を確認のうえ、個人情報の取り扱いに同意する <span className="text-red-600">*</span>
                    </span>
                </label>

                <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full sm:w-auto px-7 sm:px-10 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#0b3e50] disabled:opacity-60 text-white text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                >
                {isSubmitting ? (
                    <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                        <span>送信中...</span>
                    </>
                ) : (
                    <>
                        <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                            {mode === 'hiring' ? 'この内容で応募する' : 'この内容で相談・問い合わせる'}
                        </span>
                    </>
                )}
                </button>
            </div>
        </form>
    );
}
