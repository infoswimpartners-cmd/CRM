import type { Metadata } from 'next';
import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import { SITE_CONFIG } from '@/lib/site/site-data';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: '利用規約',
    description: 'Swim Partners（スイムパートナーズ）の水泳レッスンおよび関連サービスに関する利用規約です。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/terms`,
    },
};

const FALLBACK_TERMS = `本規約は、SWIM PARTNERS（以下「当方」といいます）が提供するパーソナル水泳レッスンおよび関連サービスの利用条件を定めるものです。

1. レッスンの予約・変更・キャンセル
・レッスンのキャンセル・日程変更をご希望の場合は、前日12:00（正午）までにご連絡ください。
・前日12:00（正午）以降のキャンセルについては、原則として受講1回分の消化またはキャンセル料100%の取り扱いとなります。

2. お支払い方法・退会・施設利用料
・お支払い方法は各種クレジットカード決済のみ（銀行振込不可）となります。月会費プランは毎月5日前後、単発利用プランはご利用翌月の5日前後に決済いたします（単発会員のみシステム管理費 年額3,300円・税込／初回体験のみで終了時は不要）。
・月額プランの退会は最終受講月（退会希望月）の20日まで、休会・プラン変更は変更希望月の前月20日までにご連絡ください（21日以降のお申し出は翌月末退会／翌々月からの適用となります）。
・担当コーチの出張交通費および通常の施設利用料（1,000円以下）はレッスン料金に含まれています。コーチの施設利用料が1,000円を超える場合（マンション共用プール・ホテルプール等を含む）は超過分または実費をご負担ください。ご自身の施設入場料は現地にてご負担ください。

3. 安全管理と健康状態・損害賠償
・持病や体調不良がある場合は、事前に必ず担当コーチおよび事務局へご申告ください。
・当方の故意または重過失による場合を除き、当方が負う損害賠償責任は当該レッスンの受領済み利用料金を上限とします（人の生命・身体を害する損害であって当方の過失による場合を除きます）。

4. 規約の変更
・当方は本規約を変更する場合、効力発生日の相当期間前までにウェブサイトまたは公式LINE等にて周知いたします。`;

export default async function PublicTermsPage() {
    let termsContent = FALLBACK_TERMS;
    try {
        const supabase = createAdminClient();
        if (supabase) {
            const { data } = await supabase
                .from('app_configs')
                .select('value')
                .eq('key', 'terms_of_service_trial')
                .maybeSingle();

            if (data?.value && data.value.trim()) {
                termsContent = data.value.trim();
            }
        }
    } catch (err) {
        console.warn('[PublicTermsPage] Failed to load terms_of_service_trial:', err);
    }

    return (
        <div className="bg-white/50">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-8">
                <div className="space-y-2 border-b border-[#D6EAF2] pb-5">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">TERMS OF SERVICE</p>
                    <h1 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                        利用規約
                    </h1>
                </div>

                <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 text-[15px] text-[#475569] leading-[1.85] whitespace-pre-wrap break-words">
                    {termsContent}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-bold">
                    <Link
                        href="/privacy"
                        className="px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] text-[#0E4D64] transition-colors"
                    >
                        プライバシーポリシー
                    </Link>
                    <Link
                        href="/legal/tokushoho"
                        className="px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] text-[#0E4D64] transition-colors"
                    >
                        特定商取引法に基づく表記
                    </Link>
                </div>
            </div>
        </div>
    );
}
