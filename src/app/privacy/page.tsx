import Link from 'next/link';
import { ArrowLeft, ShieldCheck, MessageCircle } from 'lucide-react';

export const metadata = {
  title: 'プライバシーポリシー | Swim Partners',
  description: 'Swim Partners（スイムパートナーズ）における個人情報の取り扱い方針についてのご案内です。',
};

export default function PrivacyPage() {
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
              <ShieldCheck className="h-5 w-5 text-[#0E4D64]" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#2D3748]">プライバシーポリシー</h1>
              <p className="text-xs text-[#475569] mt-0.5">個人情報保護方針（SWIM PARTNERS 代表：新吉 航大）</p>
            </div>
          </div>

          <div className="space-y-5 text-sm text-[#475569] leading-relaxed">
            <p>
              SWIM PARTNERS（代表：新吉 航大、以下「当方」といいます）は、お客様に安心して水泳レッスンをご利用いただくため、個人情報の保護に関する法律（個人情報保護法）その他関係法令を遵守し、以下の方針に基づき適切に個人情報を取り扱います。
            </p>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#2D3748]">1. 取得する個人情報・未成年者のお申し込み</h2>
              <p className="text-xs sm:text-sm text-[#475569]">
                当方は、体験レッスンのお申し込み、入会手続き、お問い合わせ等に際して、氏名・フリガナ・生年月日・性別・メールアドレス・電話番号・ご希望エリアおよびプール情報・泳力や目標・LINEアカウント識別子等を取得いたします。未成年者によるご利用にあたっては、親権者等の法定代理人の同意を得た上でお申し込みいただくものとします。
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#2D3748]">2. 利用目的</h2>
              <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-[#475569]">
                <li>体験レッスンおよび継続レッスンの日程調整、担当コーチの手配・連絡</li>
                <li>レッスンの安全管理および指導記録・アドバイス（撮影可能なプールをオプション利用された場合の動画データを含む）の共有</li>
                <li>受講料・入会手続き等に関するご請求・決済処理（クレジットカード決済システム）</li>
                <li>公式LINE・メール等によるご予約確認、リマインド、重要なお知らせの送付</li>
                <li>お問い合わせや変更・解約手続きへの対応</li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#2D3748]">3. 外部サービスとの連携・外国にあるクラウド事業者の利用</h2>
              <p className="text-xs sm:text-sm text-[#475569]">
                当方は、決済処理のため Stripe、メッセージ連絡のため LINE 公式アカウント、スケジュール管理のため Google カレンダー、アクセス解析のため Google Analytics、ならびにサービス提供基盤として Supabase・Vercel 等の外部クラウドサービス（外国にある事業者が提供・保管するサーバを含む）を利用しております。法令に基づく場合を除き、ご本人の同意なく第三者へ個人情報を提供いたしません。
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#2D3748]">4. Cookie・アクセス解析ツールの利用</h2>
              <p className="text-xs sm:text-sm text-[#475569]">
                当ウェブサイトでは、品質向上と利用状況把握のために Cookie および Google Analytics（GA4）等を使用する場合があります。ブラウザ設定や Google アナリティクス オプトアウト アドオン等により収集を無効化できます。
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#2D3748]">5. 安全管理措置および開示・訂正等のお問い合わせ窓口</h2>
              <p className="text-xs sm:text-sm text-[#475569]">
                取得した個人情報はアクセス制限および通信の暗号化等により適切に管理いたします。保有個人データ等の開示・訂正・利用停止等のご請求は info.swimpartners@gmail.com までご連絡ください。ご本人様確認の上、法令に従い遅滞なく対応いたします。
              </p>
            </section>
          </div>

          <div className="pt-5 border-t border-[#D6EAF2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
              <Link href="/terms" className="hover:text-[#0E4D64] underline">
                利用規約
              </Link>
              <Link href="/legal/tokushoho" className="hover:text-[#0E4D64] underline">
                特定商取引法に基づく表記
              </Link>
              <Link href="/trial" className="hover:text-[#0E4D64] underline">
                体験レッスン申し込み
              </Link>
            </div>
            <a
              href="/go/line?type=inquiry&pos=privacy&page=/privacy"
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs font-bold transition-colors whitespace-nowrap"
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
