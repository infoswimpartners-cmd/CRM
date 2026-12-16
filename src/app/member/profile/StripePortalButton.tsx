'use client';

import { useState } from 'react';
import { CreditCard, ExternalLink, Loader2 } from 'lucide-react';
import { createStripePortalSession } from '@/actions/member/profile';
import { toast } from 'sonner';

interface StripePortalButtonProps {
    /** Stripe顧客IDが登録済みかどうか */
    hasStripeCustomer?: boolean;
}

/**
 * Stripeカスタマーポータル（カード変更・領収書・請求履歴）への遷移ボタン
 */
export default function StripePortalButton({
    hasStripeCustomer = true,
}: StripePortalButtonProps) {
    const [loading, setLoading] = useState(false);

    const handleClick = async () => {
        if (!hasStripeCustomer || loading) return;
        setLoading(true);
        try {
            const res = await createStripePortalSession();
            if (res.url) {
                window.location.href = res.url;
            } else if (res.error) {
                toast.error(res.error);
            }
        } catch {
            toast.error('通信エラーが発生しました。時間をおいて再度お試しください。');
        } finally {
            setLoading(false);
        }
    };

    if (!hasStripeCustomer) {
        return (
            <div className="rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] px-4 py-3.5 text-xs sm:text-sm text-[#4A657C]">
                お支払いカード情報がまだ登録されていません。ご登録が必要な場合は事務局公式LINEよりお問い合わせください。
            </div>
        );
    }

    return (
        <button
            type="button"
            onClick={handleClick}
            disabled={loading}
            className="w-full sm:w-auto min-h-[48px] bg-[#0277B6] hover:bg-[#036096] active:opacity-90 disabled:bg-slate-400 text-white font-bold py-3 px-4 sm:px-6 rounded-full transition-colors duration-300 inline-flex items-center justify-center gap-2 text-xs sm:text-sm leading-snug text-center sm:whitespace-nowrap"
        >
            {loading ? (
                <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    <span>Stripe画面を準備中...</span>
                </>
            ) : (
                <>
                    <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>お支払い方法・領収書を確認</span>
                    <ExternalLink className="w-4 h-4 shrink-0 opacity-80" aria-hidden="true" />
                </>
            )}
        </button>
    );
}
