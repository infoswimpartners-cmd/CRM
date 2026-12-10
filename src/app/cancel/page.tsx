import Link from 'next/link';
import { ShieldCheck, MessageCircle, ArrowRight } from 'lucide-react';

export const metadata = {
  title: 'お支払いの手続きを中断しました | Swim Partners',
  description: 'お支払い手続きが中断されました。カードへのご請求は発生していません。',
};

export default function CancelPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6 text-center">
        <div className="h-12 w-12 rounded-full bg-sky-50 border border-sky-100 flex items-center justify-center mx-auto">
          <ShieldCheck className="h-6 w-6 text-sky-600" />
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold tracking-wider text-sky-700">SWIM PARTNERS</p>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            お支払いの手続きを中断しました
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            お支払いは完了していません（クレジットカードへのご請求は発生していませんのでご安心ください）。
          </p>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-600 leading-relaxed text-left space-y-1.5">
          <p className="font-bold text-slate-800">再度お支払い・ご相談をされたい場合</p>
          <p>
            公式LINEにお送りしている決済案内メッセージのボタンから、いつでも再度お手続きいただけます。リンクが見つからない場合や日程変更のご相談は公式LINEよりご連絡ください。
          </p>
        </div>

        <div className="space-y-3">
          <a
            href="/go/line?type=inquiry&pos=payment_cancel&page=/cancel"
            target="_blank"
            rel="nofollow noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white text-sm font-bold shadow-sm transition-colors"
          >
            <MessageCircle className="h-4 w-4 shrink-0" />
            <span>公式LINEで案内を確認・相談する</span>
          </a>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Link
              href="/trial"
              className="inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              <span>体験お申し込み</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/enroll"
              className="inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              <span>オンライン入会</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
