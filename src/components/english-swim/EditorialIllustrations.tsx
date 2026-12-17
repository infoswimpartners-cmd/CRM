import React from 'react';
import Image from 'next/image';
import { ArrowDown, ArrowRight } from 'lucide-react';

/**
 * 公開トップページ（src/components/site/EditorialIllustrations.tsx）と完全統一したモノライン編集イラスト集
 * 配色: 主線 #0E4D64 / 水アクセント #A5D8E8 / 淡いアイスブルー面 #E6F4F9 / 補助線 #64748B
 */

/** Why 01: 現役英語教師によるオールイングリッシュ指導 */
export function ReasonEnglishIllustration({
  className = 'w-full max-w-[260px] h-auto',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 280 180"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="140" cy="90" r="68" fill="#E6F4F9" />
      <line
        x1="46"
        y1="134"
        x2="234"
        y2="134"
        stroke="#A5D8E8"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* 英語吹き出し（文字左右に十分な余白を確保） */}
      <rect
        x="118"
        y="30"
        width="128"
        height="36"
        rx="18"
        fill="#FFFFFF"
        stroke="#0E4D64"
        strokeWidth="1.5"
      />
      <text
        x="182"
        y="52"
        textAnchor="middle"
        fill="#0E4D64"
        fontSize="11.5"
        fontWeight="700"
      >
        “Kick your feet!”
      </text>
      {/* 講師と子ども（モノライン） */}
      <circle
        cx="90"
        cy="74"
        r="12"
        fill="#FFFFFF"
        stroke="#0E4D64"
        strokeWidth="1.6"
      />
      <path
        d="M70 132v-24c0-10 9-18 20-18s20 8 20 18v24"
        fill="#FFFFFF"
        stroke="#0E4D64"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M110 98l28-14"
        stroke="#0E4D64"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle
        cx="176"
        cy="102"
        r="10"
        fill="#FFFFFF"
        stroke="#0E4D64"
        strokeWidth="1.6"
      />
      <rect
        x="152"
        y="120"
        width="48"
        height="10"
        rx="5"
        fill="#A5D8E8"
        stroke="#0E4D64"
        strokeWidth="1.4"
      />
    </svg>
  );
}

/** Why 02: 完全マンツーマン＆ペアで両方ゼロから安心 */
export function ReasonPrivateIllustration({
  className = 'w-full max-w-[260px] h-auto',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 280 180"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="52" y="26" width="176" height="128" rx="24" fill="#E6F4F9" />
      <rect
        x="68"
        y="44"
        width="144"
        height="92"
        rx="14"
        fill="#FFFFFF"
        stroke="#0E4D64"
        strokeWidth="1.6"
      />
      {/* 1対1のつながり */}
      <circle
        cx="114"
        cy="80"
        r="14"
        fill="#E6F4F9"
        stroke="#0E4D64"
        strokeWidth="1.6"
      />
      <circle
        cx="166"
        cy="80"
        r="14"
        fill="#A5D8E8"
        fillOpacity="0.45"
        stroke="#0E4D64"
        strokeWidth="1.6"
      />
      <line
        x1="128"
        y1="80"
        x2="152"
        y2="80"
        stroke="#0E4D64"
        strokeWidth="1.6"
        strokeDasharray="3 3"
      />
      <text
        x="140"
        y="116"
        textAnchor="middle"
        fill="#0E4D64"
        fontSize="10.5"
        fontWeight="700"
      >
        1-on-1 / Pair Lesson
      </text>
    </svg>
  );
}

/** Why 03: 有明・横浜出張×柔軟予約×日本語事務局サポート */
export function ReasonSupportIllustration({
  className = 'w-full max-w-[260px] h-auto',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 280 180"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="140" cy="90" r="68" fill="#E6F4F9" />
      {/* 十分な幅を持たせたスマートフォン枠 */}
      <rect
        x="88"
        y="30"
        width="104"
        height="120"
        rx="16"
        fill="#FFFFFF"
        stroke="#0E4D64"
        strokeWidth="1.6"
      />
      <line
        x1="128"
        y1="40"
        x2="152"
        y2="40"
        stroke="#64748B"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect
        x="98"
        y="54"
        width="74"
        height="20"
        rx="10"
        fill="#E6F4F9"
        stroke="#0E4D64"
        strokeWidth="1.3"
      />
      <text
        x="135"
        y="67.5"
        textAnchor="middle"
        fill="#0E4D64"
        fontSize="9"
        fontWeight="700"
      >
        日本語OK
      </text>
      <rect
        x="108"
        y="82"
        width="74"
        height="20"
        rx="10"
        fill="#A5D8E8"
        fillOpacity="0.45"
        stroke="#0E4D64"
        strokeWidth="1.3"
      />
      <text
        x="145"
        y="95.5"
        textAnchor="middle"
        fill="#0E4D64"
        fontSize="9"
        fontWeight="700"
      >
        都内・横浜
      </text>
      <rect x="102" y="112" width="76" height="22" rx="11" fill="#0E4D64" />
      <text
        x="140"
        y="126.5"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="9"
        fontWeight="700"
      >
        水〜土 調整
      </text>
    </svg>
  );
}

/**
 * TPR（全身反応教授法）イマージョン解説図解
 * 360px幅でも極小文字や文字切れが発生しないよう、モノラインSVGアイコン＋レスポンシブHTMLテキストで構成
 */
export function TprImmersionIllustration() {
  const tprSteps = [
    {
      step: '1. 英語＋ジェスチャー',
      desc: '身振り・実演を見て聴く',
      highlight: false,
      icon: (
        <svg viewBox="0 0 64 64" fill="none" className="w-12 h-12 mx-auto" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#E6F4F9" stroke="#0E4D64" strokeWidth="1.5" />
          <circle cx="26" cy="26" r="6" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.5" />
          <path d="M16 44c0-6 4.5-10 10-10s10 4 10 10" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M38 24c3 2.5 4.5 5 4.5 8s-1.5 5.5-4.5 8" stroke="#0E4D64" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M44 20c4 3.5 6 7.5 6 12s-2 8.5-6 12" stroke="#A5D8E8" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      step: '2. 意味を直感で理解',
      desc: '頭で日本語に訳さない',
      highlight: true,
      icon: (
        <svg viewBox="0 0 64 64" fill="none" className="w-12 h-12 mx-auto" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.5" />
          <circle cx="32" cy="32" r="18" fill="#A5D8E8" fillOpacity="0.4" />
          <path d="M23 32l6 6 12-12" stroke="#0E4D64" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      step: '3. 動いて定着',
      desc: '動作と英語の音が一致',
      highlight: false,
      icon: (
        <svg viewBox="0 0 64 64" fill="none" className="w-12 h-12 mx-auto" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#E6F4F9" stroke="#0E4D64" strokeWidth="1.5" />
          <rect x="16" y="25" width="32" height="14" rx="7" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.5" />
          <line x1="22" y1="32" x2="42" y2="32" stroke="#0E4D64" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="18" y1="45" x2="46" y2="45" stroke="#A5D8E8" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  return (
    <div
      className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-4 sm:p-6 space-y-4"
      aria-label="講師の英語フレーズと身振りから、子どもが日本語に翻訳せず直接理解して泳ぎにつなげるTPRの仕組み図"
    >
      <div className="rounded-xl bg-[#F3F9FB] border border-[#E2EFF4] p-4 space-y-4">
        {/* 3ステップ図解（SPは縦積み＋下矢印、SM以上は3カラム＋右矢印） */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-2">
          {tprSteps.map((item, idx) => (
            <React.Fragment key={item.step}>
              <div
                className={`flex-1 rounded-xl p-3.5 text-center space-y-2 border ${
                  item.highlight
                    ? 'bg-[#E6F4F9] border-[#0E4D64]'
                    : 'bg-white border-[#D6EAF2]'
                }`}
              >
                {item.icon}
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#0E4D64] leading-snug">
                    {item.step}
                  </p>
                  <p className="text-[11px] text-[#475569] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>

              {idx < tprSteps.length - 1 && (
                <div
                  aria-hidden="true"
                  className="flex items-center justify-center text-[#0E4D64] shrink-0"
                >
                  <ArrowDown className="w-4 h-4 sm:hidden" />
                  <ArrowRight className="w-4 h-4 hidden sm:block" />
                </div>
              )}
            </React.Fragment>
          ))}
        </div>

        {/* 下部まとめ説明（HTMLテキストで360px幅でも読みやすくはみ出しゼロ） */}
        <div className="rounded-xl bg-white border border-[#D6EAF2] p-4 space-y-1">
          <p className="text-xs sm:text-[13px] font-bold text-[#0E4D64]">
            Total Physical Response（全身反応教授法）
          </p>
          <p className="text-xs text-[#475569] leading-relaxed">
            机上の暗記ではなく「動き」と「英語」を結びつけるため、幼児〜小学生のお子さまでも自然に定着しやすい手法です。
          </p>
        </div>
      </div>
    </div>
  );
}

interface InstructorPortraitFrameProps {
  name: string;
  initials: string;
  photoUrl: string | null;
}

/**
 * 講師ポートレート枠
 * 実写真未設定時はAI生成人物画像を使わず、トップページ同色のアイスブルー枠＋モノラインイニシャルを表示する。
 */
export function InstructorPortraitFrame({
  name,
  initials,
  photoUrl,
}: InstructorPortraitFrameProps) {
  if (photoUrl) {
    return (
      <div className="relative aspect-[3/4] w-full max-w-[300px] mx-auto overflow-hidden rounded-2xl border border-[#D6EAF2] bg-white">
        <Image
          src={photoUrl}
          alt={name}
          fill
          sizes="(max-width: 768px) 300px, 340px"
          className="object-cover object-top"
        />
      </div>
    );
  }

  return (
    <div
      className="relative aspect-[3/4] w-full max-w-[300px] mx-auto rounded-2xl border border-[#CBE6F0] bg-[#F3F9FB] p-6 flex flex-col items-center justify-between text-center"
      aria-label={`${name} ポートレート枠`}
    >
      <div className="w-full flex items-center justify-between text-[10px] font-bold tracking-widest uppercase text-[#0E4D64]/75">
        <span>INSTRUCTOR</span>
        <span>SWIM PARTNERS</span>
      </div>

      {/* モノライン装飾＋イニシャル */}
      <div className="relative flex items-center justify-center w-32 h-32">
        <svg
          viewBox="0 0 128 128"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="w-full h-full"
        >
          <circle
            cx="64"
            cy="64"
            r="58"
            fill="#FFFFFF"
            stroke="#0E4D64"
            strokeWidth="1.5"
          />
          <circle
            cx="64"
            cy="64"
            r="48"
            stroke="#A5D8E8"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
        </svg>
        <span className="absolute text-3xl font-bold tracking-wider text-[#0E4D64]">
          {initials}
        </span>
      </div>

      <div className="space-y-1">
        <p className="text-sm font-bold tracking-wide text-[#0E4D64]">English Swim Instructor</p>
        <p className="text-[11px] text-[#475569]">
          担当講師の詳細は日程調整時にご案内
        </p>
      </div>
    </div>
  );
}
