import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import { ArrowLeft, FileText, MessageCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: '利用規約 | Swim Partners',
  description: 'Swim Partners（スイムパートナーズ）の水泳レッスンおよび関連サービスに関する利用規約です。',
};

const FALLBACK_TERMS = `本規約は、Swim Partners（以下「当方」といいます）が提供するパーソナル水泳レッスンおよび関連サービスの利用条件を定めるものです。

1. レッスンの予約・変更・キャンセル
・レッスンのキャンセル・日程変更をご希望の場合は、前日12:00（正午）までにご連絡ください。
・前日12:00（正午）以降のキャンセルについては、原則として受講1回分の消化またはキャンセル料100%の取り扱いとなります。

2. 施設利用料・交通費
・担当コーチの出張交通費はレッスン料金に含まれています。
・公営プール等の施設利用料（ご本人様分およびコーチ入場分）は現地にてご負担ください。

3. 安全管理と健康状態
・持病や体調不良がある場合は、事前に必ず担当コーチおよび事務局へご申告ください。

最新の規約全文は事務局または公式LINEよりご確認いただけます。`;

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
    <div className="min-h-screen bg-slate-50 py-8 sm:py-12 px-4 sm:px-6 font-sans">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/trial"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-600 hover:text-sky-700 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>体験お申し込みフォームへ</span>
          </Link>
          <span className="text-xs font-bold tracking-wider text-sky-700">SWIM PARTNERS</span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="h-10 w-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5 text-sky-600" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">利用規約</h1>
              <p className="text-xs text-slate-500 mt-0.5">Swim Partners サービス利用規約</p>
            </div>
          </div>

          <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
            {termsContent}
          </div>

          <div className="pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <Link href="/privacy" className="hover:text-sky-700 underline">
                プライバシーポリシー
              </Link>
              <Link href="/trial" className="hover:text-sky-700 underline">
                体験レッスン申し込み
              </Link>
            </div>
            <a
              href="/go/line?type=inquiry&pos=terms&page=/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#06C755]/10 hover:bg-[#06C755]/20 text-[#059640] text-xs font-bold transition-colors whitespace-nowrap"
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
