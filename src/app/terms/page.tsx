import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import { ArrowLeft, FileText, MessageCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: '利用規約 | Swim Partners',
  description: 'Swim Partners（スイムパートナーズ）の水泳レッスンおよび関連サービスに関する利用規約です。',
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

export default async function TermsPage() {
  let termsContent = FALLBACK_TERMS;
  try {
    const supabase = createAdminClient();
    const { data } = await supabase
      .from('app_configs')
      .select('value')
      .eq('key', 'terms_of_service_trial')
      .maybeSingle();

    if (data?.value && data.value.trim()) {
      termsContent = data.value.trim();
    }
  } catch (err) {
    console.warn('[TermsPage] Failed to load terms_of_service_trial:', err);
  }

  return (
    <div className="min-h-screen bg-[#F2F9FC] py-8 sm:py-12 px-4 sm:px-6 font-sans text-[#2D3748]">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/trial"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#475569] hover:text-[#0E4D64] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>体験お申し込みフォームへ</span>
          </Link>
          <span className="text-xs font-bold tracking-wider text-[#0E4D64]">SWIM PARTNERS</span>
        </div>

        <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-[#D6EAF2] pb-4">
            <div className="h-10 w-10 rounded-xl bg-[#E6F4F9] border border-[#CBE6F0] flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5 text-[#0E4D64]" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#2D3748]">利用規約</h1>
              <p className="text-xs text-[#475569] mt-0.5">SWIM PARTNERS サービス利用規約</p>
            </div>
          </div>

          <div className="text-sm text-[#475569] leading-relaxed whitespace-pre-wrap break-words">
            {termsContent}
          </div>

          <div className="pt-5 border-t border-[#D6EAF2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
              <Link href="/privacy" className="hover:text-[#0E4D64] underline">
                プライバシーポリシー
              </Link>
              <Link href="/legal/tokushoho" className="hover:text-[#0E4D64] underline">
                特定商取引法に基づく表記
              </Link>
              <Link href="/trial" className="hover:text-[#0E4D64] underline">
                体験レッスン申し込み
              </Link>
            </div>
            <a
              href="/go/line?type=inquiry&pos=terms&page=/terms"
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>公式LINEでお問い合わせ</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
