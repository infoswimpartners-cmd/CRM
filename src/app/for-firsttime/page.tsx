import type { Metadata } from 'next';
import Link from 'next/link';
import { Zen_Kaku_Gothic_New, Plus_Jakarta_Sans } from 'next/font/google';
import {
  ArrowRight,
  CreditCard,
  Info,
  MessageCircle,
  Repeat,
  ShieldAlert,
} from 'lucide-react';
import { CANCEL_DEADLINE_LABEL, TRIAL_REGULAR_PRICE } from '@/lib/constants/pricing';
import { FaqSection, PackingChecklist } from './FirstTimeGuideClient';
import './for-firsttime.css';

const zenKaku = Zen_Kaku_Gothic_New({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-fg-sans',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-fg-en',
  display: 'swap',
});

export const metadata: Metadata = {
  title: '初めての方へ｜スイムパートナーズ（Swim Partners）',
  description:
    'スイムパートナーズ初回利用時の重要ガイドです。当日の持ち物、公営プール利用時の大切なお願い、ご利用の流れ、お支払い・キャンセル規定、よくあるご質問をまとめています。',
};

const QUICK_NAV_ITEMS = [
  { href: '#checklist', label: '当日の持ち物' },
  { href: '#manners', label: '大切なお願い' },
  { href: '#flow', label: 'ご利用の流れ' },
  { href: '#payment', label: 'お支払い・キャンセル' },
  { href: '#faq', label: 'よくある質問' },
];

const FLOW_STEPS = [
  {
    step: '01',
    title: 'ご予約・日程調整',
    description:
      'お申し込みフォームまたは公式LINEより、ご希望エリアや日時をお知らせください。事務局にて担当コーチを調整し、確定日程をご連絡いたします。',
  },
  {
    step: '02',
    title: '事前決済（クレジットカード）',
    description:
      '日程と担当コーチの確定後、専用URLよりクレジットカードでの事前決済をお願いいたします。現金の手渡しは不要です。',
  },
  {
    step: '03',
    title: 'レッスン当日（開始10分前目安）',
    description:
      '当日は開始時間の10分前を目安に指定のプールへお越しください。事前にお知らせした集合場所で担当コーチと合流し、レッスンを開始します。',
  },
  {
    step: '04',
    title: 'フィードバック・今後のご案内',
    description:
      '終了後、本日のポイントや今後の練習課題をお伝えします。ご継続をご希望の場合は、無理な勧誘なしで最適なプランをご案内いたします。',
  },
];

const MANNERS_LIST = [
  {
    number: '01',
    tag: '知人・友人として',
    title: '「知人・友人」としての振る舞いをお願いいたします',
    highlight: '「知人同士の練習」としてご利用ください',
    body: '多くの公営プールでは営利目的の指導が禁止されております。トラブルを未然に防ぎ、今後も継続して快適な環境で練習を行うため、当日はあくまで「知人同士の練習」という体裁でのご利用をお願いしております。',
  },
  {
    number: '02',
    tag: '呼称のマナー',
    title: 'プール内での呼称に関するお願い',
    highlight: '「先生・コーチ」ではなく「〇〇さん」と呼んでください',
    body: '周囲の利用者様や施設スタッフへの配慮として、プール施設内では担当コーチを「先生」「コーチ」と呼ばないようご注意ください。「〇〇さん」といった、一般的なお名前での呼称をお願いいたします。',
  },
  {
    number: '03',
    tag: '直接連絡の禁止',
    title: '施設への直接のお問い合わせ厳禁',
    highlight: '施設への直接連絡は厳禁・すべて公式LINEへご連絡ください',
    body: 'スイムパートナーズは各公営施設とは一切無関係の独立したサービスです。ご予約やレッスン内容・合流場所に関するお問い合わせを、施設側へ直接行うことは絶対にお控えください。ご連絡はすべて公式LINEにて承ります。',
  },
  {
    number: '04',
    tag: 'スタッフ対応',
    title: '施設スタッフに声をかけられた際の対応',
    highlight: '声をかけられた際は「個人の練習・知人の付き添い」とお答えください',
    body: '万が一、施設スタッフの方に声をかけられた場合は、落ち着いて「個人の練習・知人の付き添いです」とお答えください。日頃より大声での指導やコース占有を避け、施設ルールを遵守したサポートを行っております。',
  },
];

/**
 * LINE公式グリーンアイコン（単色SVG）
 */
function LineGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 2C6.48 2 2 5.79 2 10.46c0 4.18 3.69 7.67 8.68 8.33.34.07.8.22.92.51.11.26.07.66.03.92l-.15.89c-.04.26-.2 1.03.91.56 1.11-.47 5.99-3.53 8.17-6.04C21.5 14.43 22 12.53 22 10.46 22 5.79 17.52 2 12 2z" />
    </svg>
  );
}

export default function FirstTimeGuidePage() {
  return (
    <div
      className={`${zenKaku.variable} ${plusJakarta.variable} fg-root min-h-screen bg-[#F2F9FC] text-[#2D3748] overflow-x-clip pb-24 sm:pb-0`}
    >
      {/* スティッキーミニヘッダー ＋ 横スクロール目次ナビ */}
      <header className="sticky top-0 z-30 border-b border-[#CBE6F0] bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="flex h-14 items-center justify-between gap-3">
            <Link
              href="/for-firsttime"
              className="flex items-center gap-2.5 min-w-0"
            >
              <img
                src="/logo_wide.png"
                alt="Swim Partners（スイムパートナーズ）"
                width={150}
                height={36}
                className="h-7 sm:h-8 w-auto object-contain shrink-0"
              />
              <span className="hidden sm:inline-block h-3.5 w-px bg-[#CBE6F0]" />
              <span className="hidden sm:inline-block text-xs font-medium text-[#475569] whitespace-nowrap">
                初めての方へ
              </span>
            </Link>

            <a
              href="/go/line?type=inquiry&pos=header&page=/for-firsttime"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#05A847] hover:bg-[#04913D] px-4 py-1.5 text-xs font-bold text-white transition-colors whitespace-nowrap"
            >
              <LineGlyph className="h-3.5 w-3.5 shrink-0" />
              <span>公式LINEで相談</span>
            </a>
          </div>

          <nav
            aria-label="ページ内目次"
            className="fg-no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto pb-2.5 pt-0.5 px-1"
          >
            {QUICK_NAV_ITEMS.map((item) => {
              const isManners = item.href === '#manners';
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={
                    isManners
                      ? 'whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-full border border-[#0E4D64] bg-[#E6F4F9] px-3.5 py-1 text-xs font-bold text-[#0E4D64] transition-colors hover:bg-[#0E4D64] hover:text-white'
                      : 'whitespace-nowrap shrink-0 rounded-full border border-[#D6EAF2] bg-white/94 px-3.5 py-1 text-xs font-medium text-[#2D3748] transition-colors hover:border-[#0E4D64] hover:bg-[#E6F4F9] hover:text-[#0E4D64]'
                  }
                >
                  {isManners && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#D97706] shrink-0"
                    />
                  )}
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        </div>
      </header>

      <main>
        {/* 1. ヒーローセクション (bg-white/60) */}
        <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <div className="max-w-2xl space-y-5">
              <p className="fg-en text-xs font-bold uppercase tracking-[0.18em] text-[#0E4D64]">
                SWIM PARTNERS | FIRST GUIDE
              </p>
              <h1 className="fg-heading text-3xl sm:text-4xl font-bold text-[#2D3748]">
                初めての方へ
              </h1>
              <p className="text-[15px] sm:text-base text-[#475569] leading-[1.85] tracking-[0.02em]">
                スイムパートナーズをご利用いただきありがとうございます。
                <br className="hidden sm:inline" />
                当日の持ち物、公営プール利用時の大切なお願い、お支払い・キャンセル規定など、安心してレッスンをご受講いただくための必須事項をまとめました。レッスンの前に必ずご確認ください。
              </p>

              <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-3 pt-2 w-full sm:w-auto">
                <a
                  href="#checklist"
                  className="w-full sm:w-auto px-6 py-3.5 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] font-bold text-white transition-colors"
                >
                  <span>当日の持ち物を確認する</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </a>
                <a
                  href="#manners"
                  className="w-full sm:w-auto px-6 py-3.5 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-full border border-[#0E4D64] bg-white/94 font-bold text-[#0E4D64] transition-colors hover:bg-[#E6F4F9]"
                >
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
                  <span>公営プールでのお願いを読む（必読）</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 2. 当日の持ち物リスト (#F2F9FC ベース bg-transparent) */}
        <section id="checklist" className="scroll-mt-28 bg-transparent py-16 sm:py-24 border-b border-[#E2EFF4]">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-8">
            <div className="space-y-2.5">
              <p className="fg-en text-xs font-bold uppercase tracking-[0.18em] text-[#0E4D64]">
                CHECKLIST
              </p>
              <h2 className="fg-heading text-2xl sm:text-3xl font-bold text-[#2D3748]">
                当日の持ち物リスト
              </h2>
              <p className="text-[15px] text-[#475569] leading-[1.8]">
                安心してレッスンを受けていただくために、ご出発前に以下のアイテムをご準備ください。
              </p>
            </div>

            <PackingChecklist />
          </div>
        </section>

        {/* 3. 大切なお願いと注意事項（反転ディープティール強調セクション） */}
        <section
          id="manners"
          className="scroll-mt-28 bg-[#0E4D64] text-white py-16 sm:py-24 border-y-4 border-[#0B394F]"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-8">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3.5 py-1 text-xs font-bold text-[#92400E] whitespace-nowrap">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>必読｜レッスン前の重要ルール</span>
                </span>
                <p className="fg-en text-xs font-bold uppercase tracking-[0.18em] text-[#A5D8E8]">
                  IMPORTANT MANNERS
                </p>
              </div>
              <h2 className="fg-heading text-2xl sm:text-3xl font-bold text-white">
                大切なお願いと注意事項
              </h2>
              <p className="text-[15px] text-[#E6F4F9] leading-[1.8]">
                当サービスは公営プールを利用しております。安定した運営とトラブル防止のため、以下のマナーを必ずお守りくださいますようお願い申し上げます。
              </p>
            </div>

            <div className="rounded-2xl border border-[#5CB6D6]/50 bg-[#0B394F] p-5 sm:p-6 flex items-start gap-3.5">
              <ShieldAlert className="h-5 w-5 text-[#FDE68A] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm sm:text-base font-bold text-white">
                  施設への配慮が、良質なレッスン環境を守ります
                </p>
                <p className="text-xs sm:text-sm text-[#E6F4F9] leading-relaxed">
                  公営プールは地域の皆様が共有する施設です。以下の4点につきまして、事前のご確認と当日のご協力をよろしくお願いいたします。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              {MANNERS_LIST.map((item) => (
                <article
                  key={item.number}
                  className="rounded-2xl bg-white text-[#2D3748] border border-[#CBE6F0] overflow-hidden flex flex-col"
                >
                  <div className="h-1.5 bg-[#D97706]" />
                  <div className="p-5 sm:p-6 space-y-3.5 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="fg-en fg-tabular inline-flex items-center rounded-full bg-[#0E4D64] px-3 py-1 text-[11px] font-bold tracking-[0.12em] text-white whitespace-nowrap">
                        RULE {item.number}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-3 py-1 text-[11px] font-bold text-[#92400E] whitespace-nowrap">
                        {item.tag}
                      </span>
                    </div>

                    <h3 className="fg-heading text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                      {item.title}
                    </h3>

                    <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#92400E] leading-relaxed">
                      {item.highlight}
                    </div>

                    <p className="text-sm text-[#475569] leading-[1.85]">
                      {item.body}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. ご利用の流れ (#F2F9FC ベース bg-transparent) */}
        <section id="flow" className="scroll-mt-28 bg-transparent py-16 sm:py-24 border-b border-[#E2EFF4]">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-10">
            <div className="space-y-2.5">
              <p className="fg-en text-xs font-bold uppercase tracking-[0.18em] text-[#0E4D64]">
                FLOW
              </p>
              <h2 className="fg-heading text-2xl sm:text-3xl font-bold text-[#2D3748]">
                ご利用の流れ
              </h2>
              <p className="text-[15px] text-[#475569] leading-[1.8]">
                お申し込みから体験レッスン当日・終了後までの流れをご案内します。
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {FLOW_STEPS.map((step) => (
                <div
                  key={step.step}
                  className="relative rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="fg-en fg-tabular inline-flex items-center rounded-full bg-[#E6F4F9] px-3 py-1 text-xs font-bold tracking-[0.14em] text-[#0E4D64]">
                      STEP. {step.step}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#2D3748] leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[#475569] leading-[1.85]">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. 料金・お支払い・キャンセル・振替規定 (bg-white/50) */}
        <section id="payment" className="scroll-mt-28 bg-white/50 py-16 sm:py-24 border-b border-[#E2EFF4]">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-10">
            <div className="space-y-2.5">
              <p className="fg-en text-xs font-bold uppercase tracking-[0.18em] text-[#0E4D64]">
                PAYMENT & POLICY
              </p>
              <h2 className="fg-heading text-2xl sm:text-3xl font-bold text-[#2D3748]">
                料金・お支払い・キャンセル規定
              </h2>
              <p className="text-[15px] text-[#475569] leading-[1.8]">
                料金に含まれる範囲や決済タイミング、キャンセル・振替のルールを明確に定めています。
              </p>
            </div>

            {/* 料金に含まれるもの・別途費用・補足 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-[#D6EAF2] pb-3">
                  <h3 className="text-base font-bold text-[#2D3748]">
                    料金に含まれるもの・別途費用
                  </h3>
                  <span className="fg-tabular rounded-full bg-[#E6F4F9] px-3 py-1 text-xs font-bold text-[#0E4D64] whitespace-nowrap">
                    体験 {TRIAL_REGULAR_PRICE.toLocaleString()}円 / 60分
                  </span>
                </div>

                <dl className="space-y-3.5 text-sm">
                  <div>
                    <dt className="font-bold text-[#0E4D64]">【料金に含まれるもの】</dt>
                    <dd className="mt-1 text-[#475569] leading-relaxed">
                      指導料 ／ コーチ交通費 ／ コーチ分の施設利用料
                      <span className="mt-1 block text-xs text-[#64748B]">
                        ※コーチ分の施設利用料が1,000円を超える場合（ホテル・マンション共用プール等）や遠隔地への出張は、超過分または実費を別途申し受けます。
                      </span>
                    </dd>
                  </div>

                  <div>
                    <dt className="font-bold text-[#2D3748]">【別途ご負担いただく費用】</dt>
                    <dd className="mt-1 text-[#475569] leading-relaxed">
                      お客様ご自身の施設利用料（入場料・ロッカー代等）は現地にて直接お支払いください。
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] p-3.5">
                      <p className="text-xs font-bold text-[#0E4D64]">2名同時受講の場合</p>
                      <p className="mt-1 text-xs text-[#475569] leading-relaxed">
                        ご兄弟・お友達同士は<strong className="text-[#2D3748]">2人目半額</strong>でご利用可能です。
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] p-3.5">
                      <p className="text-xs font-bold text-[#0E4D64]">レッスン時間について</p>
                      <p className="mt-1 text-xs text-[#475569] leading-relaxed">
                        施設の休憩時間・水分補給の時間などもレッスン時間に含まれます。
                      </p>
                    </div>
                  </div>
                </dl>
              </div>

              {/* お支払い方法 */}
              <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-[#D6EAF2] pb-3">
                  <CreditCard className="h-4 w-4 text-[#0E4D64] shrink-0" />
                  <h3 className="text-base font-bold text-[#2D3748]">
                    お支払い方法（クレジットカード）
                  </h3>
                </div>

                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                  各種クレジットカード（VISA / Mastercard / JCB / AMEX等）がご利用いただけます。
                </p>

                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] px-4 py-3">
                    <span className="font-bold text-[#2D3748] whitespace-nowrap">初回体験</span>
                    <span className="text-xs sm:text-sm text-[#475569] text-right">
                      日程確定後の事前決済
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] px-4 py-3">
                    <span className="font-bold text-[#2D3748] whitespace-nowrap">月謝プラン</span>
                    <span className="fg-tabular text-xs sm:text-sm text-[#475569] text-right">
                      毎月5日前後に自動決済
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] px-4 py-3">
                    <span className="font-bold text-[#2D3748] whitespace-nowrap">単発プラン</span>
                    <span className="fg-tabular text-xs sm:text-sm text-[#475569] text-right">
                      翌月5日前後に利用分を決済
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#64748B] leading-relaxed">
                  ※初回体験を除き、継続時のお支払いは自動引き落とし（クレジットカード）となります。単発会員の方のみ、年額3,300円（税込）のシステム管理費が発生します（体験のみの場合は不要）。
                </p>
              </div>
            </div>

            {/* キャンセル規定・振替規定 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-[#D6EAF2] pb-3">
                  <Info className="h-4 w-4 text-[#0E4D64] shrink-0" />
                  <h3 className="text-base font-bold text-[#2D3748]">
                    キャンセル・日程変更規定
                  </h3>
                </div>

                <div className="space-y-3 text-sm">
                  <div className="rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] p-4">
                    <p className="font-bold text-[#0E4D64]">
                      {CANCEL_DEADLINE_LABEL} まで
                    </p>
                    <p className="mt-1 text-xs sm:text-sm text-[#475569]">
                      キャンセル料なし（別日程への振替・変更が可能）
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#CBE6F0] bg-[#EEF7FA] p-4">
                    <p className="font-bold text-[#2D3748]">
                      {CANCEL_DEADLINE_LABEL} 以降・無断キャンセル
                    </p>
                    <p className="mt-1 fg-tabular text-xs sm:text-sm text-[#475569]">
                      100％のキャンセル料（または受講1回分の消化）が発生し、振替の権利も失効します
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[#64748B] leading-relaxed">
                  キャンセル・日程変更のご連絡は、お電話ではなく公式LINEのトーク画面よりお送りください。
                </p>
              </div>

              <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-[#D6EAF2] pb-3">
                  <Repeat className="h-4 w-4 text-[#0E4D64] shrink-0" />
                  <h3 className="text-base font-bold text-[#2D3748]">
                    振替・プラン変更・休退会について
                  </h3>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] p-4 text-center">
                    <p className="text-xs font-bold text-[#64748B]">月2回プラン</p>
                    <p className="mt-1 fg-tabular text-lg font-bold text-[#0E4D64]">
                      翌月末まで 1回
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#D6EAF2] bg-[#F3F9FB] p-4 text-center">
                    <p className="text-xs font-bold text-[#64748B]">月4回プラン</p>
                    <p className="mt-1 fg-tabular text-lg font-bold text-[#0E4D64]">
                      翌月末まで 2回
                    </p>
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-[#64748B] leading-relaxed list-disc pl-4">
                  <li>振替日時の再変更・再延期はできません。</li>
                  <li>振替は翌月も継続して会員在籍中のみ有効です。</li>
                  <li>月額プランの退会は最終受講月の20日まで、休会・プラン変更は変更希望月の前月20日までに退会フォームまたは公式LINEよりお申し出ください。</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 6. よくあるご質問 (#F2F9FC ベース bg-transparent) */}
        <section id="faq" className="scroll-mt-28 bg-transparent py-16 sm:py-24 border-b border-[#E2EFF4]">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-8">
            <div className="space-y-2.5">
              <p className="fg-en text-xs font-bold uppercase tracking-[0.18em] text-[#0E4D64]">
                FAQ / CONCIERGE DESK
              </p>
              <h2 className="fg-heading text-2xl sm:text-3xl font-bold text-[#2D3748]">
                よくあるご質問
              </h2>
              <p className="text-[15px] text-[#475569] leading-[1.8]">
                お子様や大人のレッスン内容、お支払い、公営プールでの安全管理まで、よくいただくご質問にお答えします。
              </p>
            </div>

            <FaqSection />
          </div>
        </section>

        {/* 7. 相談CTAセクション (bg-white/50) */}
        <section className="bg-white/50 py-16 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-7 sm:p-10 text-center space-y-5">
              <p className="fg-en text-xs font-bold uppercase tracking-[0.18em] text-[#0E4D64]">
                SUPPORT
              </p>
              <h2 className="fg-heading text-xl sm:text-2xl font-bold text-[#2D3748]">
                ご不明な点がございましたら
                <span className="hidden sm:inline">、</span>
                <br className="sm:hidden" />
                お気軽にご相談ください
              </h2>
              <p className="mx-auto max-w-xl text-sm text-[#475569] leading-[1.85]">
                当日の待ち合わせ場所のご確認や、持ち物・プールの利用方法に関するご質問など、公式LINEのトークルームからいつでもお問い合わせいただけます。
              </p>

              <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                <a
                  href="/go/line?type=inquiry&pos=bottom&page=/for-firsttime"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto px-7 py-3.5 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-full bg-[#05A847] hover:bg-[#04913D] font-bold text-white transition-colors"
                >
                  <LineGlyph className="h-4 w-4 shrink-0" />
                  <span>公式LINEで相談する</span>
                </a>
                <a
                  href="https://swim-partners.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto px-7 py-3.5 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-full border border-[#D6EAF2] bg-[#F3F9FB] font-bold text-[#2D3748] transition-colors hover:border-[#0E4D64] hover:bg-[#E6F4F9] hover:text-[#0E4D64]"
                >
                  <span>公式サイトへ戻る</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* フッター */}
      <footer className="border-t border-[#CBE6F0] bg-white/86 backdrop-blur-[3px] py-10 text-[#475569]">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <img
              src="/logo_wide.png"
              alt="SWIM PARTNERS"
              width={130}
              height={31}
              className="h-6 w-auto object-contain"
            />
            <p className="fg-en tracking-wide text-[#64748B]">
              © 2026 SWIM PARTNERS. All Rights Reserved.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5 text-[#2D3748]">
            <Link href="/terms" className="hover:text-[#0E4D64] transition-colors">
              利用規約
            </Link>
            <Link href="/privacy" className="hover:text-[#0E4D64] transition-colors">
              プライバシーポリシー
            </Link>
            <Link href="/trial" className="hover:text-[#0E4D64] transition-colors">
              体験レッスンお申し込み
            </Link>
          </div>
        </div>
      </footer>

      {/* モバイル追従CTAバー（高さ68px・ピル型LINEボタン） */}
      <div className="sm:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[#D6EAF2] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-[68px] max-w-4xl items-center justify-between gap-3 px-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-[#0E4D64] truncate">
              体験前のご質問・連絡窓口
            </p>
            <p className="text-[11px] text-[#64748B] truncate">
              キャンセル連絡は前日正午まで
            </p>
          </div>
          <a
            href="/go/line?type=inquiry&pos=sticky&page=/for-firsttime"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#05A847] hover:bg-[#04913D] px-4 py-2.5 text-xs font-bold text-white whitespace-nowrap transition-colors"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span>公式LINEで相談</span>
          </a>
        </div>
      </div>
    </div>
  );
}
