import Link from 'next/link';
import { ArrowLeft, ShieldCheck, MessageCircle } from 'lucide-react';

export const metadata = {
  title: 'プライバシーポリシー | Swim Partners',
  description: 'Swim Partners（スイムパートナーズ）における個人情報の取り扱い方針についてのご案内です。',
};

export default function PrivacyPage() {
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
            <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">プライバシーポリシー</h1>
              <p className="text-xs text-slate-500 mt-0.5">個人情報保護方針</p>
            </div>
          </div>

          <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
            <p>
              Swim Partners（以下「当方」といいます）は、お客様に安心して水泳レッスンをご利用いただくため、お客様の個人情報の保護を極めて重要な責務と認識し、以下の方針に基づき適切に取り扱います。
            </p>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">1. 取得する個人情報</h2>
              <p className="text-xs sm:text-sm text-slate-600">
                当方は、体験レッスンのお申し込み、入会手続き、お問い合わせ等に際して、氏名・フリガナ・生年月日・性別・メールアドレス・電話番号・ご希望エリアおよびプール情報・泳力や目標・LINEアカウント識別子等を取得いたします。
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">2. 利用目的</h2>
              <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-600">
                <li>体験レッスンおよび継続レッスンの日程調整、担当コーチの手配・連絡</li>
                <li>レッスンの安全管理および指導カルテ・アドバイス動画の共有</li>
                <li>受講料・入会手続き等に関するご請求・決済処理（Stripe決済システム）</li>
                <li>公式LINE・メール等によるご予約確認、リマインド、重要なお知らせの送付</li>
                <li>お問い合わせや変更・解約手続きへの対応</li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">3. 外部サービスとの連携・第三者提供</h2>
              <p className="text-xs sm:text-sm text-slate-600">
                当方は、決済処理のため Stripe、メッセージ連絡のため LINE 公式アカウント、スケジュール管理のため Google カレンダー等の外部サービスを利用する場合があります。法令に基づく場合を除き、ご本人の同意なく第三者へ個人情報を提供いたしません。
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">4. 安全管理措置および開示・訂正等</h2>
              <p className="text-xs sm:text-sm text-slate-600">
                取得した個人情報はアクセス制限および通信の暗号化等により適切に管理いたします。ご本人様からの開示・訂正・利用停止等のご請求には、本人確認の上で速やかに対応いたします。
              </p>
            </section>
          </div>

          <div className="pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <Link href="/terms" className="hover:text-sky-700 underline">
                利用規約
              </Link>
              <Link href="/trial" className="hover:text-sky-700 underline">
                体験レッスン申し込み
              </Link>
            </div>
            <a
              href="/go/line?type=inquiry&pos=privacy&page=/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#06C755]/10 hover:bg-[#06C755]/20 text-[#059640] text-xs font-bold transition-colors whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>お問い合わせ（公式LINE）</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
