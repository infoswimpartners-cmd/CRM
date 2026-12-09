import React from 'react';

interface IllustrationProps {
    className?: string;
}

/**
 * Ver.3 統一モノラインイラスト集（女性誌・ライフスタイル誌調）
 * 配色: 主線 #0E4D64 / 水アクセント #A5D8E8 / 淡いアイスブルー面 #E6F4F9 / 補助線 #64748B
 */

/** Features 01: 自分のペースで泳ぐ初心者と寄り添うコーチ */
export function FeaturePaceIllustration({ className = 'w-full h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
            {/* 落ち着いた背景サークル（淡いアイスブルー） */}
            <circle cx="140" cy="90" r="68" fill="#E6F4F9" />
            {/* 柔らかな水面ライン（控えめな直線基調） */}
            <line x1="48" y1="126" x2="232" y2="126" stroke="#A5D8E8" strokeWidth="3" strokeLinecap="round" />
            <line x1="76" y1="138" x2="204" y2="138" stroke="#A5D8E8" strokeWidth="1.5" strokeLinecap="round" />
            {/* 自分のペースで泳ぐ方 */}
            <circle cx="102" cy="96" r="10" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path d="M98 94c2-2 6-2 8 0" stroke="#64748B" strokeWidth="1.3" strokeLinecap="round" />
            <path
                d="M114 106c12-4 28-4 42 4l18 10"
                stroke="#0E4D64"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <path
                d="M90 118c10-6 22-8 34-4"
                stroke="#0E4D64"
                strokeWidth="1.6"
                strokeLinecap="round"
            />
            {/* プールサイドから優しく見守るコーチ */}
            <circle cx="192" cy="64" r="10" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path
                d="M174 124v-28c0-9 8-16 18-16s18 7 18 16v28"
                fill="#FFFFFF"
                stroke="#0E4D64"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <path d="M174 96l-18 10" stroke="#0E4D64" strokeWidth="1.6" strokeLinecap="round" />
            {/* 安心感を表す小さなアクセント */}
            <circle cx="152" cy="66" r="3" fill="#A5D8E8" />
            <circle cx="163" cy="56" r="2" fill="#0E4D64" />
        </svg>
    );
}

/** Features 02: 論理的かつ丁寧にフォームをサポートする様子 */
export function FeatureCoachIllustration({ className = 'w-full h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
            <rect x="64" y="28" width="152" height="124" rx="24" fill="#E6F4F9" />
            {/* 指導ポイント整理ボード */}
            <rect x="86" y="46" width="108" height="78" rx="12" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <circle cx="106" cy="68" r="5" fill="#A5D8E8" stroke="#0E4D64" strokeWidth="1.4" />
            <line x1="118" y1="68" x2="176" y2="68" stroke="#0E4D64" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="106" cy="88" r="5" fill="#E6F4F9" stroke="#0E4D64" strokeWidth="1.4" />
            <line x1="118" y1="88" x2="168" y2="88" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="106" cy="108" r="5" fill="#A5D8E8" stroke="#0E4D64" strokeWidth="1.4" />
            <line x1="118" y1="108" x2="160" y2="108" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
            {/* 添えられたチェックマークバッジ */}
            <circle cx="196" cy="122" r="16" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path
                d="M189 122l5 5 9-10"
                stroke="#0E4D64"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

/** Features 03: 入会金0円・LINEで予約から相談まで完結 */
export function FeatureLineIllustration({ className = 'w-full h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 280 180" fill="none" className={className} aria-hidden="true">
            <circle cx="140" cy="90" r="68" fill="#E6F4F9" />
            {/* スマートフォン本体 */}
            <rect x="104" y="34" width="72" height="114" rx="14" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <line x1="130" y1="44" x2="150" y2="44" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
            {/* トーク吹き出し（相談〜予約確定） */}
            <rect x="114" y="58" width="40" height="16" rx="8" fill="#E6F4F9" stroke="#0E4D64" strokeWidth="1.3" />
            <line x1="122" y1="66" x2="144" y2="66" stroke="#64748B" strokeWidth="1.4" strokeLinecap="round" />
            <rect x="126" y="82" width="42" height="18" rx="9" fill="#A5D8E8" stroke="#0E4D64" strokeWidth="1.3" />
            <line x1="134" y1="91" x2="158" y2="91" stroke="#0E4D64" strokeWidth="1.4" strokeLinecap="round" />
            {/* 予約完了チェック */}
            <rect x="114" y="108" width="52" height="22" rx="11" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.4" />
            <path d="M128 119l4 4 8-8" stroke="#0E4D64" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="145" y1="119" x2="157" y2="119" stroke="#64748B" strokeWidth="1.4" strokeLinecap="round" />
            {/* 軽やかな通知アクセント */}
            <circle cx="192" cy="58" r="10" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.5" />
            <path d="M188 58l3 3 5-6" stroke="#0E4D64" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

/** Service 01: 大人向け初心者・初級者レッスン */
export function ServiceAdultIllustration({ className = 'w-full h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 320 150" fill="none" className={className} aria-hidden="true">
            <rect x="24" y="16" width="272" height="118" rx="20" fill="#F4FAFC" />
            {/* 穏やかなプールレーン */}
            <line x1="48" y1="106" x2="272" y2="106" stroke="#A5D8E8" strokeWidth="3" strokeLinecap="round" />
            <line x1="84" y1="117" x2="236" y2="117" stroke="#A5D8E8" strokeWidth="1.5" strokeLinecap="round" />
            {/* 伸びやかに泳ぐ大人の女性 */}
            <circle cx="116" cy="76" r="10" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path d="M108 72c3-4 11-4 14 0" stroke="#0E4D64" strokeWidth="1.4" strokeLinecap="round" />
            <path
                d="M128 84c16-4 34-2 52 8l28 14"
                stroke="#0E4D64"
                strokeWidth="1.6"
                strokeLinecap="round"
            />
            <path
                d="M92 94c14-8 30-10 46-4"
                stroke="#0E4D64"
                strokeWidth="1.6"
                strokeLinecap="round"
            />
            {/* 呼吸リズムを表すクリーンな円 */}
            <circle cx="94" cy="54" r="5" fill="#E6F4F9" stroke="#A5D8E8" strokeWidth="1.5" />
            <circle cx="82" cy="44" r="3" fill="#A5D8E8" />
        </svg>
    );
}

/** Service 02: キッズ・親子レッスン */
export function ServiceKidsIllustration({ className = 'w-full h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 320 150" fill="none" className={className} aria-hidden="true">
            <rect x="24" y="16" width="272" height="118" rx="20" fill="#F4FAFC" />
            <line x1="48" y1="108" x2="272" y2="108" stroke="#A5D8E8" strokeWidth="3" strokeLinecap="round" />
            {/* 楽しそうにビート板で練習する子ども */}
            <circle cx="118" cy="72" r="9" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <rect x="82" y="84" width="26" height="11" rx="5.5" fill="#A5D8E8" stroke="#0E4D64" strokeWidth="1.5" />
            <path d="M108 90c14 0 28 2 44 10" stroke="#0E4D64" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M152 100l16-6M152 102l18 4" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
            {/* 近くで見守るコーチ／お母さん */}
            <circle cx="210" cy="54" r="9" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path
                d="M194 108V82c0-8 7-15 16-15s16 7 16 15v26"
                fill="#E6F4F9"
                stroke="#0E4D64"
                strokeWidth="1.6"
                strokeLinecap="round"
            />
            <path d="M194 84l-18 6" stroke="#0E4D64" strokeWidth="1.6" strokeLinecap="round" />
            {/* 小さな成長のキラッ（絵文字を使わない極細ライン表現） */}
            <circle cx="146" cy="52" r="3" fill="#A5D8E8" />
        </svg>
    );
}

/** How to start STEP 1: LINE友だち追加・希望エリア送信 */
export function StepLineIllustration({ className = 'w-14 h-14 shrink-0' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
            <circle cx="32" cy="32" r="28" fill="#E6F4F9" />
            <rect x="20" y="12" width="24" height="40" rx="5" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path d="M25 23h14M25 30h10" stroke="#0E4D64" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="32" cy="42" r="3.5" fill="#A5D8E8" stroke="#0E4D64" strokeWidth="1.4" />
        </svg>
    );
}

/** How to start STEP 2: コーチと日時調整 */
export function StepScheduleIllustration({ className = 'w-14 h-14 shrink-0' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
            <circle cx="32" cy="32" r="28" fill="#E6F4F9" />
            <rect x="14" y="17" width="36" height="32" rx="5" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path d="M14 26h36M23 13v7M41 13v7" stroke="#0E4D64" strokeWidth="1.6" strokeLinecap="round" />
            <rect x="22" y="32" width="8" height="8" rx="2" fill="#A5D8E8" stroke="#0E4D64" strokeWidth="1.4" />
            <line x1="35" y1="36" x2="43" y2="36" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
    );
}

/** How to start STEP 3: 体験レッスン受講 */
export function StepLessonIllustration({ className = 'w-14 h-14 shrink-0' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
            <circle cx="32" cy="32" r="28" fill="#E6F4F9" />
            <line x1="14" y1="43" x2="50" y2="43" stroke="#A5D8E8" strokeWidth="3" strokeLinecap="round" />
            <circle cx="32" cy="24" r="6" fill="#FFFFFF" stroke="#0E4D64" strokeWidth="1.6" />
            <path
                d="M20 38c2.5-5 7-7.5 12-7.5s9.5 2.5 12 7.5"
                stroke="#0E4D64"
                strokeWidth="1.6"
                strokeLinecap="round"
            />
            <circle cx="44" cy="20" r="2.5" fill="#A5D8E8" />
        </svg>
    );
}

/** FV余白ワンポイント1: 静かな水面の波紋と小さな水滴 */
export function HeroWaterRippleAccent({ className = 'w-28 h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 140 72" fill="none" className={className} aria-hidden="true">
            <ellipse cx="64" cy="44" rx="46" ry="12" stroke="#0E4D64" strokeWidth="1.25" strokeOpacity="0.6" />
            <ellipse cx="64" cy="44" rx="28" ry="7" stroke="#A5D8E8" strokeWidth="1.5" />
            <path
                d="M64 16c0 0-5 7-5 11a5 5 0 0010 0c0-4-5-11-5-11z"
                fill="#E6F4F9"
                stroke="#0E4D64"
                strokeWidth="1.35"
                strokeLinejoin="round"
            />
            <circle cx="114" cy="28" r="2.5" fill="#A5D8E8" />
            <circle cx="24" cy="26" r="1.8" stroke="#0E4D64" strokeWidth="1.2" strokeOpacity="0.55" />
        </svg>
    );
}

/** FV余白ワンポイント2: 軽やかに泳ぐシルエットの極細線画 */
export function HeroSwimmerAccent({ className = 'w-24 h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 120 60" fill="none" className={className} aria-hidden="true">
            <line x1="12" y1="42" x2="108" y2="42" stroke="#A5D8E8" strokeWidth="2" strokeLinecap="round" />
            <circle cx="38" cy="23" r="5" stroke="#0E4D64" strokeWidth="1.35" />
            <path
                d="M22 36c10-6 22-6 34 0l22 10"
                stroke="#0E4D64"
                strokeWidth="1.35"
                strokeLinecap="round"
            />
            <path
                d="M44 29c6-8 16-10 24-4"
                stroke="#0E4D64"
                strokeWidth="1.35"
                strokeLinecap="round"
            />
            <circle cx="88" cy="20" r="2" fill="#A5D8E8" />
        </svg>
    );
}

/** belleclub.jp 風 FV 中央シンボル：澄んだ水色の有機水面サークル */
export function HeroCenterWaterCircle({ className = 'w-full h-auto' }: IllustrationProps) {
    return (
        <svg viewBox="0 0 460 460" fill="none" className={className} aria-hidden="true">
            {/* 外周の柔らかい光輪 */}
            <circle cx="230" cy="230" r="220" fill="#E6F4F9" fillOpacity="0.55" />
            {/* 澄んだメイン水面サークル */}
            <circle cx="230" cy="230" r="196" fill="#A5D8E8" fillOpacity="0.34" stroke="#7CC7DF" strokeOpacity="0.4" strokeWidth="1.5" />
            {/* 水面の有機的な輪郭アクセント（波型ではない繊細な楕円リング） */}
            <ellipse cx="230" cy="230" rx="156" ry="132" stroke="#FFFFFF" strokeOpacity="0.72" strokeWidth="1.5" />
            <ellipse cx="212" cy="212" rx="108" ry="88" stroke="#0E4D64" strokeOpacity="0.14" strokeWidth="1.25" />
            <circle cx="298" cy="148" r="10" fill="#FFFFFF" fillOpacity="0.82" />
            <circle cx="152" cy="292" r="6" fill="#FFFFFF" fillOpacity="0.78" />
            <circle cx="316" cy="284" r="4" fill="#0E4D64" fillOpacity="0.18" />
        </svg>
    );
}
