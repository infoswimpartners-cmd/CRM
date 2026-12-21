'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { CANCEL_DEADLINE_LABEL, TRIAL_REGULAR_PRICE } from '@/lib/constants/pricing';

interface PackingItem {
  id: string;
  title: string;
  subtitle: string;
  detail: string;
  required: boolean;
}

const REQUIRED_PACKING_ITEMS: PackingItem[] = [
  {
    id: 'swimwear',
    title: '水着・スイムキャップ・ゴーグル',
    subtitle: 'どんなものでも構いません',
    detail: 'ほとんどの公営プールではスイムキャップの着用が必須です。お持ちでない場合、入場や入水ができないことがありますのでご注意ください。',
    required: true,
  },
  {
    id: 'towel',
    title: 'タオル',
    subtitle: 'バスタオル・セーム等',
    detail: 'レッスン後のシャワーや更衣室でご利用いただくためのものです。プールサイドへの持ち込み可否は施設のルールに従います。',
    required: true,
  },
  {
    id: 'cash',
    title: '小銭・現金',
    subtitle: '入場料・ロッカー代（100円玉等）',
    detail: '公営プールは券売機が現金のみ対応の場合や、リターン式ロッカー（100円玉が必要）が多くございます。少し多めにご用意いただくと安心です。',
    required: true,
  },
];

const OPTIONAL_PACKING_ITEMS: PackingItem[] = [
  {
    id: 'drink',
    title: '飲み物（ペットボトル・水筒）',
    subtitle: '水分補給用',
    detail: '水中でも意外と汗をかきます。プールサイドへの持ち込みが許可されている施設では蓋付きのボトルがあると便利です。',
    required: false,
  },
  {
    id: 'bag',
    title: '濡れた水着を入れるビニール袋',
    subtitle: 'お持ち帰り用',
    detail: 'ロッカーや脱水機の利用後、濡れた水着やタオルをまとめるための袋です。',
    required: false,
  },
  {
    id: 'shampoo',
    title: 'シャンプー・ボディソープ等',
    subtitle: '施設により備え付けなし',
    detail: '公営プールではシャワー室での石鹸・シャンプー利用自体が禁止されている施設もございます。現地の案内に合わせてご用意ください。',
    required: false,
  },
  {
    id: 'skincare',
    title: '化粧水・スキンケア用品',
    subtitle: '乾燥対策に',
    detail: 'プール後の肌や髪の乾燥ケアとして、必要に応じてお持ちください。',
    required: false,
  },
];

/**
 * 当日の持ち物インタラクティブ・チェックリスト
 */
export function PackingChecklist() {
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const toggleItem = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const requiredCheckedCount = REQUIRED_PACKING_ITEMS.filter((item) =>
    checkedIds.includes(item.id)
  ).length;

  return (
    <div className="space-y-8">
      {/* 進捗ステータスバー */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#D6EAF2] bg-[#F3F9FB] px-5 py-4">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-sm font-bold text-[#2D3748]">
            タップして持ち物を確認できます
          </p>
          <p className="text-xs text-[#64748B] leading-relaxed">
            必須アイテムをお忘れになると、施設に入場できずレッスンを実施できない場合がございます。
          </p>
        </div>
        <div className="shrink-0 inline-flex items-center gap-2 self-start sm:self-center rounded-full border border-[#CBE6F0] bg-white px-4 py-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              requiredCheckedCount === REQUIRED_PACKING_ITEMS.length
                ? 'bg-[#05A847]'
                : 'bg-[#0E4D64]'
            }`}
          />
          <span className="fg-tabular text-xs font-bold text-[#0E4D64] whitespace-nowrap">
            必須 {requiredCheckedCount}/{REQUIRED_PACKING_ITEMS.length} 確認済
          </span>
        </div>
      </div>

      {/* 必須アイテム（3項目） */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="inline-block rounded-full bg-[#0E4D64] px-3 py-0.5 text-[11px] font-bold tracking-wide text-white">
            必須
          </span>
          <h3 className="text-sm sm:text-base font-bold text-[#2D3748]">
            必ずお持ちいただくもの
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {REQUIRED_PACKING_ITEMS.map((item) => {
            const isChecked = checkedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleItem(item.id)}
                aria-pressed={isChecked}
                className={`group text-left rounded-2xl border p-5 transition-all duration-200 ${
                  isChecked
                    ? 'border-[#0E4D64] bg-[#EEF7FA]'
                    : 'border-[#D6EAF2] bg-white/94 hover:border-[#0E4D64]/60 hover:-translate-y-0.5'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-medium text-[#0E4D64]">
                      {item.subtitle}
                    </p>
                    <p className="text-base font-bold text-[#2D3748] leading-snug">
                      {item.title}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      isChecked
                        ? 'border-[#0E4D64] bg-[#0E4D64] text-white'
                        : 'border-[#CBD5E1] bg-white text-transparent group-hover:border-[#0E4D64]'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                </div>
                <p className="mt-3 text-xs sm:text-[13px] text-[#64748B] leading-relaxed">
                  {item.detail}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* あると便利なもの */}
      <div className="rounded-2xl border border-[#D6EAF2] bg-[#F3F9FB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-[#2D3748]">
            その他あると便利なもの
          </h3>
          <span className="text-xs text-[#64748B]">施設の設備に合わせてご準備ください</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {OPTIONAL_PACKING_ITEMS.map((item) => {
            const isChecked = checkedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleItem(item.id)}
                aria-pressed={isChecked}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  isChecked
                    ? 'border-[#0E4D64] bg-[#E6F4F9]/60'
                    : 'border-[#D6EAF2] bg-white/94 hover:border-[#0E4D64]/50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    isChecked
                      ? 'border-[#0E4D64] bg-[#0E4D64] text-white'
                      : 'border-[#CBD5E1] bg-white text-transparent'
                  }`}
                >
                  <Check className="h-3 w-3 stroke-[2.5]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#2D3748] leading-snug">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B] leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type FaqCategory = 'all' | 'kids' | 'adult' | 'payment' | 'safety';

interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, 'all'>;
  categoryLabel: string;
  question: string;
  answer: string[];
}

const FAQ_TABS: { id: FaqCategory; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'kids', label: 'お子様のレッスン' },
  { id: 'adult', label: '大人のレッスン' },
  { id: 'payment', label: 'システム・お支払い' },
  { id: 'safety', label: '安全・環境・場所' },
];

const FAQ_ITEMS: FaqItem[] = [
  // お子様のレッスン
  {
    id: 'kids-refuse-group',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '集団スクールを拒否するようになってしまいましたが、大丈夫でしょうか？',
    answer: [
      '最も多いご相談です。まずは「水着を着るだけ」「プールサイドで話すだけ」でも構いません。',
      '無理に泳がせることは一切せず、お子様が自発的に「やってみたい」と思うまで、担当コーチが信頼関係を築くことから始めます。マンツーマンだからこそ、心の歩幅に合わせたアプローチが可能です。',
    ],
  },
  {
    id: 'kids-promotion-test',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: 'スイミングスクールの進級テストになかなか合格できません。個人レッスンで見てもらえますか？',
    answer: [
      'はい、もちろんです。「なぜ合格できないのか」の原因を特定し、最短ルートで解決します。',
      '集団レッスンでは一人ひとりの「つまづきポイント」を細かく修正する時間が限られてしまいますが、「キックの膝が曲がっている」「息継ぎのタイミングが少し遅い」など、あと少しの修正で大きく変わることが多々あります。スイムパートナーズでは、お子様の泳ぎを分析し「合格に必要なポイント」を重点的に指導します。',
    ],
  },
  {
    id: 'kids-water-phobia',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '子供が水を怖がって（水恐怖症）、顔をつけることも嫌がります。そんな状態でも大丈夫でしょうか？',
    answer: [
      '大丈夫です。無理のない範囲から、遊び感覚で水に親しむことから始めます。',
      '水が怖いお子様にとって、集団の中で無理やり練習させられることは逆効果になりがちです。マンツーマンなら、お子様の恐怖心のレベルに合わせて、水におもちゃを浮かべて遊ぶ・足だけ水につけるといったステップから安心感を持って進められます。「怖くない」「楽しい」という経験を積み重ねることで、スムーズに水嫌いを克服できるケースが多くあります。',
    ],
  },
  {
    id: 'kids-coach-match',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '今のスクールのコーチと相性が合わないようで、プールに行きたがりません。',
    answer: [
      'お子様の性格に合ったコーチをご案内しますのでご安心ください。',
      '技術を教えるだけでなく、お子様のやる気を引き出すこともコーチの大切な役割です。「褒めて伸びるタイプ」「分かりやすく説明してほしいタイプ」など、お子様の個性に合わせて担当コーチをご提案いたします。',
    ],
  },
  {
    id: 'kids-coach-change',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: 'コーチの交代や相性が合わなかった場合はどうなりますか？',
    answer: [
      'お子様の成長にはコーチとの信頼関係が不可欠です。万が一、相性が合わないと感じられた場合は、遠慮なく事務局（公式LINE）へご相談ください。状況をお伺いした上で、最適な担当となるよう柔軟に対応させていただきます。',
    ],
  },
  {
    id: 'kids-parent-watch',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '親が見学することはできますか？また、家での練習方法も教えてもらえますか？',
    answer: [
      'はい、ぜひお近くでご覧ください（施設のルールに準じます）。',
      '多くのスイミングスクールでは遠くのギャラリーからの見学になりますが、公営プール等の個人レッスンでは近い場所から見守れる場合が多いです。レッスン後には、担当コーチから「今日の成果」や「ご家庭でできる練習法」もお伝えしますので、保護者様も一緒にお子様の成長を実感していただけます。',
    ],
  },
  {
    id: 'kids-beginner',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: 'まったくの初心者ですが、最初から個人レッスンを受けてもいいのでしょうか？',
    answer: [
      '初心者の方こそ、個人レッスンがおすすめです。最初に「正しいフォーム」や「水への正しい入り方」を身につけることで、その後の上達スピードが格段に早くなります。',
      '間違った癖がついてから直すよりも、最初から丁寧な指導を受けることが結果的に泳げるようになるまでの近道になります。',
    ],
  },
  {
    id: 'kids-school-standard',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '私立・国立小学校の体育授業や進級基準に合わせてもらえますか？',
    answer: [
      'はい、可能です。各校独自の進級基準やテスト内容（例：〇m完泳、美しいフォーム、着衣水泳など）を事前にお伺いし、目標から逆算して集中的に指導を行います。',
    ],
  },
  {
    id: 'kids-pair',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '兄弟や友達2名で一緒に受けられますか？',
    answer: [
      'はい、2名様まで同時にご受講いただけます。2名同時受講の場合、2人目の料金が半額でご利用いただけます（1回ずつ別で受けるよりお得にご受講可能です）。',
      'ご兄弟やお友達同士でお互いを励まし合いながら楽しく練習されたい場合におすすめです。※ペアレッスンの日程変更は、2名様揃って前日正午までにご連絡いただいた場合に対応いたします。',
    ],
  },
  {
    id: 'kids-neurodiverse',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '発達障害（またはその傾向）があるのですが、指導していただけますか？',
    answer: [
      'はい、大歓迎です。個々の特性に合わせた指導を行います。集団行動が苦手なお子様や、こだわりが強いお子様にとってマンツーマンレッスンは最適な環境です。保護者様と密に連携を取りながら、お子様が安心して集中できる環境づくりをサポートします。',
    ],
  },
  {
    id: 'kids-athlete',
    category: 'kids',
    categoryLabel: 'お子様のレッスン',
    question: '選手コースに在籍していますが、タイムが伸び悩みスランプです。フォーム矯正はできますか？',
    answer: [
      'はい、専門的なフォーム解析と改善指導を行います。スクールの練習量だけでは修正しきれない細かなフォームのズレや、水の抵抗を減らすポジションなど、タイム向上に向けた技術指導を行います。',
    ],
  },

  // 大人のレッスン
  {
    id: 'adult-privacy',
    category: 'adult',
    categoryLabel: '大人のレッスン',
    question: 'プールで練習している姿を見られるのが恥ずかしいのですが…',
    answer: [
      'プライバシーへの配慮を徹底しております。周囲には「レッスン指導」と分からないよう「練習パートナー・知人の同伴」というスタイルで寄り添いますので、人目を気にせず安心してご受講いただけます。',
      'また、比較的混雑が少なく落ち着いて練習できる公営プールや時間帯のご提案も可能です。',
    ],
  },
  {
    id: 'adult-medical',
    category: 'adult',
    categoryLabel: '大人のレッスン',
    question: '膝や腰に持病がありますが、受講可能ですか？',
    answer: [
      'はい、喜んで承ります。過去にも同様のケースでの指導実績がございますが、無理は禁物ですので、まずは医師の診断と運動の許可を仰いでいただけますでしょうか。',
      'お体に負担をかけない指導を心がけておりますが、医療機関ではないため万全の安全を保証できるものではない点はあらかじめご了承ください。医師の指導のもと、浮力を最大限に活用した「体に優しいフォーム」を一緒に見つけていきましょう。',
    ],
  },
  {
    id: 'adult-triathlon',
    category: 'adult',
    categoryLabel: '大人のレッスン',
    question: 'トライアスロン初挑戦。海での泳ぎ（OWS）に向けた練習も教えてもらえますか？',
    answer: [
      'はい、対応しております。プールでの基礎的なフォームづくりはもちろん、ヘッドアップ（前方確認）や蛇行しにくい泳ぎ方、長時間泳ぎ続けるための効率的なフォームなどを実践的に指導いたします。',
    ],
  },

  // システム・お支払い
  {
    id: 'pay-pricing',
    category: 'payment',
    categoryLabel: 'システム・お支払い',
    question: '水泳の個人レッスンの料金はいくらですか？',
    answer: [
      `初回体験レッスンは ${TRIAL_REGULAR_PRICE.toLocaleString()}円（60分・税込）です。入会金・年会費は0円です。`,
      '継続プラン（60分）は、月1回・60分 ¥10,000/月、月2回プランが月額 19,000円（1回あたり 9,500円）、月4回プランが月額 36,000円（1回あたり 9,000円）、単発が1回 10,000円（別途システム管理費 年額3,300円）となります（※90分・120分コースもございます）。',
    ],
  },
  {
    id: 'pay-admission-fee',
    category: 'payment',
    categoryLabel: 'システム・お支払い',
    question: '入会金や年会費、コーチの交通費は本当に0円ですか？',
    answer: [
      'はい、入会金・年会費は一切かかりません。また、プラン料金の中に指導料・コーチ交通費・コーチ分の施設利用料（1,000円以下）がすべて含まれております。',
      '※単発会員を継続利用される場合のみ、初回受講時および1年ごとの更新でシステム管理費 年額3,300円（税込）を頂戴しております（初回体験のみで終了される場合は不要です）。',
      '※コーチ分の施設利用料が1,000円を超える施設（ホテル・マンション共用プール等）や遠隔地への出張は、超過分または実費を別途申し受ける場合がございます。',
    ],
  },
  {
    id: 'pay-method-timing',
    category: 'payment',
    categoryLabel: 'システム・お支払い',
    question: 'お支払い方法とタイミングを教えてください。',
    answer: [
      '各種クレジットカード（VISA / Mastercard / JCB / AMEX等）によるオンライン決済をお願いしております。面倒な現金の手渡しや銀行振込の手間はございません。',
      '・初回体験レッスン：日程・コーチ確定後の事前決済',
      '・月額プラン：毎月5日前後に自動決済（※決済システムの処理仕様により前後する場合があります）',
      '・単発利用プラン：ご利用翌月の5日前後に、受講した分だけ自動決済',
    ],
  },
  {
    id: 'pay-cancel',
    category: 'payment',
    categoryLabel: 'システム・お支払い',
    question: '急な仕事や体調不良でのキャンセル・変更はどうなりますか？',
    answer: [
      `${CANCEL_DEADLINE_LABEL} までに公式LINEよりご連絡いただければ、キャンセル料は発生いたしません（回数消化なしで振替・変更が可能です）。`,
      `${CANCEL_DEADLINE_LABEL} を過ぎてからのご連絡および無断キャンセルにつきましては、コーチの確保・スケジュール手配の関係上、レッスン料金の100％（または1回分消化）となり振替の権利も発生しませんのでご注意ください。`,
    ],
  },
  {
    id: 'pay-transfer',
    category: 'payment',
    categoryLabel: 'システム・お支払い',
    question: 'レッスンの振替はできますか？',
    answer: [
      'はい、月額プランでは未受講分の振替制度をご利用いただけます（いずれも翌月末まで有効）。',
      '・月1回プラン：翌月末まで 1回分',
      '・月2回プラン：翌月末まで 1回分',
      '・月4回プラン：翌月末まで 2回分',
      '※振替日時の再変更・再延期はできません。また、翌月も継続して会員として在籍している場合に限り有効です（休会・退会月以降の振替はできません）。',
    ],
  },

  // 安全・環境・場所
  {
    id: 'safety-location',
    category: 'safety',
    categoryLabel: '安全・環境・場所',
    question: 'レッスン場所はどこになりますか？指定のプールはありますか？',
    answer: [
      '特定の自社プールを持たず、お客様のご自宅や職場から通いやすいお近くの「市民プール」「区民プール」などの公営温水プールへコーチが出張いたします。',
      'ご希望のエリアや最寄り駅をお伺いして最適なプールをご提案することも可能です。※お客様ご自身の施設利用料（入場料・ロッカー代等）は当日現地にてご負担ください。',
    ],
  },
  {
    id: 'safety-insurance',
    category: 'safety',
    categoryLabel: '安全・環境・場所',
    question: '万が一の事故に対する保険には加入していますか？',
    answer: [
      'はい。受講者様の安全を第一に考え、指導中の事故等をカバーする総合賠償責任保険に加入しております。常に手の届く距離での安全管理を徹底し、無理のないペースで進めてまいります。',
    ],
  },
  {
    id: 'safety-condo',
    category: 'safety',
    categoryLabel: '安全・環境・場所',
    question: 'マンションの共有プールでの指導は可能ですか？',
    answer: [
      'はい、出張可能です。ただし、マンションの管理規約により「外部講師の立ち入り」や「同伴者の利用制限」が設けられている場合がございますので、事前に規約のご確認または管理組合等へのご確認をお願いしております。',
    ],
  },
  {
    id: 'safety-public-rules',
    category: 'safety',
    categoryLabel: '安全・環境・場所',
    question: '公営プールの「指導禁止」のルールに抵触しませんか？',
    answer: [
      '多くの公営プールでは営利目的の占有的な指導が禁止されております。当サービスではコースの占有やプールサイドでの長時間の立ち止まり・大声での指導を控え、あくまで「知人・練習パートナーとしての同伴利用」の形式で、各施設のルールを遵守したスマートなサポートを徹底しております。',
    ],
  },
];

/**
 * よくあるご質問（カテゴリフィルター＋ネイティブ details アコーディオン）
 */
export function FaqSection() {
  const [activeCategory, setActiveCategory] = useState<FaqCategory>('all');

  const filteredFaqs =
    activeCategory === 'all'
      ? FAQ_ITEMS
      : FAQ_ITEMS.filter((item) => item.category === activeCategory);

  return (
    <div className="space-y-6">
      {/* カテゴリ切り替えタブ（モバイル横1行スクロール対応） */}
      <div
        role="tablist"
        aria-label="よくある質問のカテゴリ"
        className="fg-no-scrollbar flex items-center gap-2 overflow-x-auto pb-1"
      >
        {FAQ_TABS.map((tab) => {
          const isActive = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveCategory(tab.id)}
              className={`whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-xs sm:text-sm font-medium transition-colors border ${
                isActive
                  ? 'border-[#0E4D64] bg-[#0E4D64] text-white'
                  : 'border-[#D6EAF2] bg-white/94 text-[#2D3748] hover:border-[#0E4D64] hover:bg-[#E6F4F9] hover:text-[#0E4D64]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ネイティブ details リスト（非排他・summary 内に見出しタグを使わない） */}
      <div className="divide-y divide-[#D6EAF2] rounded-2xl border border-[#D6EAF2] bg-white/94 px-4 sm:px-6">
        {filteredFaqs.map((item) => (
          <details key={item.id} className="fg-details group py-4 sm:py-5">
            <summary className="flex cursor-pointer items-start justify-between gap-4 text-left select-none rounded-xl px-2 py-1 transition-colors hover:bg-[#F4FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D64] focus-visible:ring-offset-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                {activeCategory === 'all' && (
                  <span className="inline-block rounded-full bg-[#E6F4F9] px-2.5 py-0.5 text-[11px] font-medium text-[#0E4D64]">
                    {item.categoryLabel}
                  </span>
                )}
                <div className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="fg-en mt-0.5 shrink-0 text-sm font-bold text-[#0E4D64]"
                  >
                    Q.
                  </span>
                  <span className="text-sm sm:text-base font-bold text-[#2D3748] leading-relaxed">
                    {item.question}
                  </span>
                </div>
              </div>

              {/* + → × 回転アイコン */}
              <span
                aria-hidden="true"
                className="fg-plus-icon mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E6F4F9] text-[#0E4D64]"
              >
                <svg className="h-3 w-3" viewBox="0 0 12 12" fill="none">
                  <line
                    x1="2"
                    y1="6"
                    x2="10"
                    y2="6"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <line
                    className="fg-plus-vertical"
                    x1="6"
                    y1="2"
                    x2="6"
                    y2="10"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </summary>

            <div className="pt-3 pl-6 sm:pl-7 space-y-2.5 text-sm text-[#475569] leading-[1.85] tracking-[0.02em]">
              {item.answer.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
