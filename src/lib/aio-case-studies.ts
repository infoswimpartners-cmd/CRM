import crypto from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { AREA_SEO_AUDIT_DATA, getAreaBySlugOrId } from '@/lib/area-seo-audit';
import { TRIAL_REGULAR_PRICE } from '@/lib/constants/pricing';

export type AioCaseStudyStatus = 'draft' | 'published' | 'archived';

export interface AioFactSummary {
  age_grade: string;
  before_issue: string;
  facility_type: string;
  sessions_count: string;
  period: string;
  after_result: string;
}

export interface AioBodySections {
  before_challenge: string;
  coach_analysis_and_approach: string;
  after_change: string;
  parent_voice: string;
}

export interface AioFaqItem {
  question: string;
  answer: string;
}

export interface AioGeneratedDraft {
  slug: string;
  area_slug: string;
  area_label: string;
  target_profile: string;
  title: string;
  meta_description: string;
  fact_summary: AioFactSummary;
  body_sections: AioBodySections;
  faq_items: AioFaqItem[];
}

export interface AioCaseStudyRecord extends AioGeneratedDraft {
  id: string;
  source_record_id: string | null;
  studio_url: string | null;
  status: AioCaseStudyStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export const AREA_SLUG_OPTIONS: Array<{
  slug: string;
  label: string;
  lpSlug: string;
}> = [
  { slug: 'minato', label: '港区', lpSlug: 'meguro' },
  { slug: 'meguro', label: '目黒区', lpSlug: 'meguro' },
  { slug: 'shinagawa', label: '品川区', lpSlug: 'shinagawa' },
  { slug: 'setagaya', label: '世田谷区', lpSlug: 'setagaya' },
  { slug: 'shibuya', label: '渋谷区', lpSlug: 'setagaya' },
  { slug: 'edogawa', label: '江戸川区', lpSlug: 'ichikawa' },
  { slug: 'chiba', label: '千葉市', lpSlug: 'chiba' },
  { slug: 'urayasu', label: '浦安市', lpSlug: 'urayasu' },
  { slug: 'ichikawa', label: '市川市', lpSlug: 'ichikawa' },
  { slug: 'funabashi', label: '船橋市', lpSlug: 'funabashi' },
  { slug: 'yokohama', label: '横浜市', lpSlug: 'yokohama' },
  { slug: 'kawasaki', label: '川崎市', lpSlug: 'kawasaki' },
  { slug: 'hakkei', label: '金沢八景・磯子', lpSlug: 'hakkei' },
  { slug: 'hachioji', label: '八王子・町田・多摩', lpSlug: 'hachioji' },
  { slug: 'saitama', label: 'さいたま・川口', lpSlug: 'saitama' },
];

export const CASE_CHALLENGE_CATEGORIES = [
  { id: 'all', label: 'すべて' },
  { id: 'water_fear', label: '水慣れ・顔つけ' },
  { id: 'crawl_breathing', label: 'クロール・息継ぎ' },
  { id: 'distance_25m', label: '25m完泳' },
  { id: 'four_strokes', label: '4泳法・フォーム改善' },
  { id: 'school_test', label: '進級・学校水泳対策' },
  { id: 'adult', label: '大人・泳ぎ直し' },
] as const;

export type CaseChallengeCategoryId = (typeof CASE_CHALLENGE_CATEGORIES)[number]['id'];

const LP_TO_MATCHING_AREA_SLUGS: Record<string, string[]> = {
  meguro: ['meguro', 'minato', 'meguro_minato'],
  shinagawa: ['shinagawa'],
  setagaya: ['setagaya', 'shibuya', 'shinjuku', 'setagaya_shibuya'],
  yokohama: ['yokohama'],
  hakkei: ['hakkei', 'hakkei_kanazawa'],
  kawasaki: ['kawasaki', 'kawasaki_kosugi'],
  hachioji: ['hachioji', 'hachioji_machida'],
  chiba: ['chiba', 'chiba_city'],
  funabashi: ['funabashi'],
  ichikawa: ['ichikawa', 'edogawa'],
  urayasu: ['urayasu'],
  saitama: ['saitama', 'saitama_kawaguchi'],
};

const AREA_TO_LP_SLUG: Record<string, string> = {
  minato: 'meguro',
  meguro: 'meguro',
  meguro_minato: 'meguro',
  shinagawa: 'shinagawa',
  setagaya: 'setagaya',
  shibuya: 'setagaya',
  shinjuku: 'setagaya',
  setagaya_shibuya: 'setagaya',
  yokohama: 'yokohama',
  hakkei: 'hakkei',
  hakkei_kanazawa: 'hakkei',
  kawasaki: 'kawasaki',
  kawasaki_kosugi: 'kawasaki',
  hachioji: 'hachioji',
  hachioji_machida: 'hachioji',
  chiba: 'chiba',
  chiba_city: 'chiba',
  funabashi: 'funabashi',
  ichikawa: 'ichikawa',
  edogawa: 'ichikawa',
  urayasu: 'urayasu',
  saitama: 'saitama',
  saitama_kawaguchi: 'saitama',
};

/**
 * 商圏LP（/personal_swim/[area]）に紐づく aio_case_studies.area_slug 一覧を返す
 */
export function getMatchingAreaSlugsForLp(lpIdentifier: string): string[] {
  const area = getAreaBySlugOrId(lpIdentifier);
  const slug = (area?.slug || lpIdentifier || '').toLowerCase().trim();
  if (!slug) return [];
  return LP_TO_MATCHING_AREA_SLUGS[slug] || [slug];
}

/**
 * aio_case_studies.area_slug から対応する商圏LPパス（/personal_swim/[area]）を解決する
 */
export function resolveAreaLpPath(areaSlug?: string | null): string | null {
  if (!areaSlug) return null;
  const norm = areaSlug.toLowerCase().trim();
  const mappedLpSlug = AREA_TO_LP_SLUG[norm];
  if (mappedLpSlug) {
    return `/personal_swim/${mappedLpSlug}`;
  }
  const direct = getAreaBySlugOrId(norm);
  return direct ? `/personal_swim/${direct.slug}` : null;
}

/**
 * 悩みカテゴリで事例レコードを判定する
 */
export function matchesChallengeCategory(
  record: Pick<AioCaseStudyRecord, 'title' | 'fact_summary' | 'body_sections' | 'target_profile'>,
  category: CaseChallengeCategoryId
): boolean {
  if (category === 'all') return true;
  const haystack = [
    record.title,
    record.target_profile,
    record.fact_summary.before_issue,
    record.fact_summary.after_result,
    record.body_sections.before_challenge,
  ].join(' ');

  switch (category) {
    case 'water_fear':
      return /顔つけ|水慣れ|水が怖|恐怖|潜|浮|バタ足/.test(haystack);
    case 'crawl_breathing':
      return /クロール|息継ぎ|呼吸|パドル|キャッチ/.test(haystack);
    case 'distance_25m':
      return /25m|完泳|15m|50m/.test(haystack);
    case 'four_strokes':
      return /平泳ぎ|背泳ぎ|バタフライ|4泳法|フォーム/.test(haystack);
    case 'school_test':
      return /進級|テスト|授業|級|検定/.test(haystack);
    case 'adult':
      return /大人|成人|20代|30代|40代|50代|60代|マスターズ|トライアスロン|泳ぎ直し/.test(haystack);
    default:
      return true;
  }
}

/**
 * URL用スラッグを安全な形式（小文字英数字とハイフン、最大80文字）へ正規化する
 */
export function sanitizeSlug(raw?: string | null, fallbackPrefix = 'swim-case'): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  if (cleaned.length >= 4) {
    return cleaned;
  }
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${fallbackPrefix}-${suffix}`;
}

/**
 * CRON_SECRET Bearer トークンを定数時間比較で検証する
 */
export function verifyCronBearerToken(authHeader: string | null): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || !authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim();
  if (!provided) return false;

  const expectedBuf = Buffer.from(cronSecret, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// ==============================================================================
// 個人情報（PII）マスキング ＆ 品質バリデーションガード
// ==============================================================================

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_PATTERN = /(?:\+81[-\s]?|0\d{1,4}[-\s]?)?\d{2,4}[-\s]?\d{3,4}[-\s]?\d{3,4}/g;
const POSTAL_PATTERN = /(?:〒\s*\d{3}[-ー−]\d{4}|(?<![0-9-])\d{3}[-ー−]\d{4}(?![0-9-]))/g;
const ROOM_NUMBER_PATTERN = /(?:[A-Za-z0-9０-９\-－]+)?\d{2,5}号室/g;
const DETAILED_ADDRESS_PATTERN = /\d{1,4}丁目\s*\d{1,4}番(?:\s*\d{1,4}号)?/g;
const LINE_USER_ID_PATTERN = /\bU[0-9a-fA-F]{32}\b/g;

// 「〇〇さん」「〇〇ちゃん」「〇〇くん」「〇〇様」の個人名敬称パターン
const HONORIFIC_NAME_PATTERN = /([一-龠ぁ-んァ-ヶー]{2,12})(さん|ちゃん|くん|君|様)/g;
const ALLOWED_HONORIFIC_WORDS = [
  'お子様',
  '保護者様',
  '生徒様',
  'お客様',
  'お母様',
  'お父様',
  'ご本人様',
  '親御様',
  '皆様',
  'みなさま',
  'お友達',
  'ご兄弟',
  'ご姉妹',
  '指導員様',
  'コーチ様',
  '担当者様',
  '担当様',
];
const ALLOWED_HONORIFIC_WORD_SET = new Set(ALLOWED_HONORIFIC_WORDS);

function protectAllowedHonorificWords(text: string): {
  masked: string;
  restore: (input: string) => string;
} {
  let masked = text;
  const entries: Array<{ placeholder: string; word: string }> = [];
  ALLOWED_HONORIFIC_WORDS.forEach((word, index) => {
    if (masked.includes(word)) {
      const placeholder = `__ALLOW_H_${index}__`;
      entries.push({ placeholder, word });
      masked = masked.split(word).join(placeholder);
    }
  });
  return {
    masked,
    restore: (input: string) => {
      let restored = input;
      for (const { placeholder, word } of entries) {
        restored = restored.split(placeholder).join(word);
      }
      return restored;
    },
  };
}

// 「すぐに」「短期間で」等の禁止抽象表現
export const ABSTRACT_EXPRESSION_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /すぐに/g, label: 'すぐに' },
  { pattern: /すぐ泳げる/g, label: 'すぐ泳げる' },
  { pattern: /短期間で/g, label: '短期間で' },
  { pattern: /あっという間に/g, label: 'あっという間に' },
  { pattern: /劇的に/g, label: '劇的に' },
  { pattern: /誰でも簡単/g, label: '誰でも簡単' },
  { pattern: /魔法のように/g, label: '魔法のように' },
];

function buildForbiddenNameTokens(forbiddenNames: string[] = []): string[] {
  const tokens = new Set<string>();
  for (const raw of forbiddenNames) {
    const trimmed = (raw || '').trim();
    if (trimmed.length >= 2) {
      tokens.add(trimmed);
      const noSpace = trimmed.replace(/[\s　]+/g, '');
      if (noSpace.length >= 2) tokens.add(noSpace);
      for (const part of trimmed.split(/[\s　]+/)) {
        const p = part.trim();
        if (p.length >= 2) tokens.add(p);
      }
    }
  }
  return Array.from(tokens).sort((a, b) => b.length - a.length);
}

/**
 * 入力テキスト（指導報告・メモ）を Gemini 送信前に完全匿名化マスキングする
 */
export function scrubPiiFromInput(text: string, forbiddenNames: string[] = []): string {
  if (!text) return '';
  let result = text;

  const nameTokens = buildForbiddenNameTokens(forbiddenNames);
  for (const token of nameTokens) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(`${escaped}(?:さん|ちゃん|くん|君|様)?`, 'g'), '受講生');
  }

  const protectedHonorific = protectAllowedHonorificWords(result);
  result = protectedHonorific.masked
    .replace(EMAIL_PATTERN, '[非公開メール]')
    .replace(LINE_USER_ID_PATTERN, '[非公開ID]')
    .replace(PHONE_PATTERN, (matched) => {
      const digits = matched.replace(/[^\d]/g, '');
      return digits.length >= 9 ? '[非公開連絡先]' : matched;
    })
    .replace(POSTAL_PATTERN, '[非公開郵便番号]')
    .replace(ROOM_NUMBER_PATTERN, '[居室情報非公開]')
    .replace(DETAILED_ADDRESS_PATTERN, '[番地非公開]')
    .replace(HONORIFIC_NAME_PATTERN, (fullMatch, stem) => {
      if (ALLOWED_HONORIFIC_WORD_SET.has(fullMatch)) return fullMatch;
      if (stem.endsWith('お') || stem.endsWith('ご')) return fullMatch;
      return '受講生';
    });

  return protectedHonorific.restore(result).trim();
}

function collectDraftTexts(draft: AioGeneratedDraft): Array<{ field: string; text: string }> {
  return [
    { field: 'slug', text: draft.slug },
    { field: 'area_label', text: draft.area_label },
    { field: 'target_profile', text: draft.target_profile },
    { field: 'title', text: draft.title },
    { field: 'meta_description', text: draft.meta_description },
    { field: 'fact_summary.age_grade', text: draft.fact_summary.age_grade },
    { field: 'fact_summary.before_issue', text: draft.fact_summary.before_issue },
    { field: 'fact_summary.facility_type', text: draft.fact_summary.facility_type },
    { field: 'fact_summary.sessions_count', text: draft.fact_summary.sessions_count },
    { field: 'fact_summary.period', text: draft.fact_summary.period },
    { field: 'fact_summary.after_result', text: draft.fact_summary.after_result },
    { field: 'body_sections.before_challenge', text: draft.body_sections.before_challenge },
    { field: 'body_sections.coach_analysis_and_approach', text: draft.body_sections.coach_analysis_and_approach },
    { field: 'body_sections.after_change', text: draft.body_sections.after_change },
    { field: 'body_sections.parent_voice', text: draft.body_sections.parent_voice },
    ...draft.faq_items.flatMap((faq, idx) => [
      { field: `faq_items[${idx}].question`, text: faq.question },
      { field: `faq_items[${idx}].answer`, text: faq.answer },
    ]),
  ];
}

/**
 * 生成後のJSON構造体内に個人情報（氏名・連絡先・部屋番号等）が混入していないか検査する
 */
export function detectPiiViolations(
  draft: AioGeneratedDraft,
  forbiddenNames: string[] = []
): string[] {
  const violations: string[] = [];
  const nameTokens = buildForbiddenNameTokens(forbiddenNames);
  const fields = collectDraftTexts(draft);

  for (const { field, text } of fields) {
    if (!text) continue;

    for (const token of nameTokens) {
      if (text.includes(token)) {
        violations.push(`${field}: 禁止氏名トークンが含まれています`);
      }
    }

    if (EMAIL_PATTERN.test(text)) {
      EMAIL_PATTERN.lastIndex = 0;
      violations.push(`${field}: メールアドレスが含まれています`);
    }
    EMAIL_PATTERN.lastIndex = 0;

    if (LINE_USER_ID_PATTERN.test(text)) {
      LINE_USER_ID_PATTERN.lastIndex = 0;
      violations.push(`${field}: LINEユーザーIDが含まれています`);
    }
    LINE_USER_ID_PATTERN.lastIndex = 0;

    if (POSTAL_PATTERN.test(text)) {
      POSTAL_PATTERN.lastIndex = 0;
      violations.push(`${field}: 郵便番号が含まれています`);
    }
    POSTAL_PATTERN.lastIndex = 0;

    if (ROOM_NUMBER_PATTERN.test(text)) {
      ROOM_NUMBER_PATTERN.lastIndex = 0;
      violations.push(`${field}: 部屋番号が含まれています`);
    }
    ROOM_NUMBER_PATTERN.lastIndex = 0;

    if (DETAILED_ADDRESS_PATTERN.test(text)) {
      DETAILED_ADDRESS_PATTERN.lastIndex = 0;
      violations.push(`${field}: 詳細番地が含まれています`);
    }
    DETAILED_ADDRESS_PATTERN.lastIndex = 0;

    const phoneMatches = text.match(PHONE_PATTERN) || [];
    for (const m of phoneMatches) {
      const digits = m.replace(/[^\d]/g, '');
      if (digits.length >= 9) {
        violations.push(`${field}: 電話番号とみられる数字列が含まれています`);
      }
    }

    const protectedText = protectAllowedHonorificWords(text).masked;
    const honorificMatches = protectedText.match(HONORIFIC_NAME_PATTERN) || [];
    for (const hm of honorificMatches) {
      if (!ALLOWED_HONORIFIC_WORD_SET.has(hm)) {
        violations.push(`${field}: 個人名敬称パターン (${hm}) が含まれています`);
      }
    }
  }

  return Array.from(new Set(violations));
}

/**
 * 禁止されている抽象表現および定量数値の欠落を検査する
 */
export function detectAbstractExpressions(draft: AioGeneratedDraft): string[] {
  const warnings: string[] = [];
  const fields = collectDraftTexts(draft);

  for (const { field, text } of fields) {
    if (!text) continue;
    for (const { pattern, label } of ABSTRACT_EXPRESSION_PATTERNS) {
      pattern.lastIndex = 0;
      if (pattern.test(text)) {
        warnings.push(`${field}: 抽象表現「${label}」が含まれています`);
      }
      pattern.lastIndex = 0;
    }
  }

  if (!/\d/.test(draft.fact_summary.sessions_count || '')) {
    warnings.push('fact_summary.sessions_count: 受講回数の数値が含まれていません');
  }
  if (!/\d/.test(draft.fact_summary.period || '')) {
    warnings.push('fact_summary.period: 受講期間の数値が含まれていません');
  }

  return Array.from(new Set(warnings));
}

/**
 * 生成後ドラフトの全テキストに対して安全な再サニタイズ（軽微表現・抽象語の置換）を適用する
 */
function sanitizeGeneratedDraft(
  draft: AioGeneratedDraft,
  forbiddenNames: string[] = []
): AioGeneratedDraft {
  const cleanText = (val: string) =>
    scrubPiiFromInput(val, forbiddenNames)
      .replace(/すぐに/g, '段階的に')
      .replace(/短期間で/g, '計画的な指導回数で')
      .replace(/あっという間に/g, '回数を重ねる中で')
      .replace(/劇的に/g, '明確に')
      .trim();

  return {
    slug: sanitizeSlug(draft.slug),
    area_slug: sanitizeSlug(draft.area_slug, 'tokyo'),
    area_label: cleanText(draft.area_label),
    target_profile: cleanText(draft.target_profile),
    title: cleanText(draft.title),
    meta_description: cleanText(draft.meta_description),
    fact_summary: {
      age_grade: cleanText(draft.fact_summary.age_grade),
      before_issue: cleanText(draft.fact_summary.before_issue),
      facility_type: cleanText(draft.fact_summary.facility_type),
      sessions_count: cleanText(draft.fact_summary.sessions_count),
      period: cleanText(draft.fact_summary.period),
      after_result: cleanText(draft.fact_summary.after_result),
    },
    body_sections: {
      before_challenge: cleanText(draft.body_sections.before_challenge),
      coach_analysis_and_approach: cleanText(draft.body_sections.coach_analysis_and_approach),
      after_change: cleanText(draft.body_sections.after_change),
      parent_voice: cleanText(draft.body_sections.parent_voice),
    },
    faq_items: (draft.faq_items || []).slice(0, 6).map((item) => ({
      question: cleanText(item.question),
      answer: cleanText(item.answer),
    })),
  };
}

// ==============================================================================
// Gemini による一次情報AIO事例 生成ロジック
// ==============================================================================

export interface GenerateCaseStudyInput {
  anonymizedMemo: string;
  areaSlug?: string;
  areaLabel?: string;
  targetProfile?: string;
  sessionsCountHint?: string;
  periodHint?: string;
  facilityTypeHint?: string;
  forbiddenNames?: string[];
}

export interface GenerateCaseStudyResult {
  draft: AioGeneratedDraft;
  generationSource: 'gemini' | 'fallback';
  modelUsed?: string;
  qualityWarnings: string[];
}

function buildFallbackDraft(input: GenerateCaseStudyInput): AioGeneratedDraft {
  const areaSlug = sanitizeSlug(input.areaSlug || 'minato', 'minato');
  const matchedOption = AREA_SLUG_OPTIONS.find((opt) => opt.slug === areaSlug);
  const areaLabel = input.areaLabel?.trim() || matchedOption?.label || '東京都内';
  const targetProfile = input.targetProfile?.trim() || '小学生のお子様';
  const sessionsCount = input.sessionsCountHint?.trim() || '全4回（各60分）';
  const period = input.periodHint?.trim() || '約1ヶ月';
  const facilityType = input.facilityTypeHint?.trim() || '区立・公営温水プール';
  const safeExcerpt = input.anonymizedMemo.replace(/\s+/g, ' ').slice(0, 120);
  const suffix = crypto.randomBytes(2).toString('hex');

  return {
    slug: sanitizeSlug(`${areaSlug}-swim-case-${suffix}`),
    area_slug: areaSlug,
    area_label: areaLabel,
    target_profile: targetProfile,
    title: `【${areaLabel}・${targetProfile}】${sessionsCount}でフォーム改善と完泳を達成`,
    meta_description: `${areaLabel}の${facilityType}で実施したマンツーマン指導事例。${targetProfile}が${sessionsCount}（${period}）の動作修正で課題を克服した一次情報レポートです。`,
    fact_summary: {
      age_grade: targetProfile,
      before_issue: safeExcerpt || '呼吸時の姿勢崩れと力みによる推進力低下',
      facility_type: facilityType,
      sessions_count: sessionsCount,
      period,
      after_result: `${sessionsCount}（${period}）で安定したフォームと目標距離の完泳を達成`,
    },
    body_sections: {
      before_challenge: `指導開始時点の課題として、以下の状況が確認されました。\n${input.anonymizedMemo}`,
      coach_analysis_and_approach:
        '専任コーチが水中での姿勢・重心位置・呼吸時の頭部角度を動画と目視で分解し、1回60分のマンツーマン環境で「無理に腕を回す前のストリームライン形成」と「水中での息吐きリズム」を段階的に反復練習しました。',
      after_change:
        `${sessionsCount}（${period}）の継続により、下半身の沈み込みが解消され、呼吸動作を入れても体幹がぶれない安定した泳ぎへ改善しました。`,
      parent_voice:
        '「集団レッスンでは気づけなかったフォームの癖を一つずつ言語化して教えていただき、数字で分かる上達を実感できました。」',
    },
    faq_items: [
      {
        question: `${areaLabel}のどのプールでマンツーマンレッスンを受けられますか？`,
        answer: `${areaLabel}周辺の${facilityType}など、お客様のご自宅や通いやすい公営温水プールへコーチが出張して指導します。`,
      },
      {
        question: `どのくらいの回数・期間で変化が出ますか？`,
        answer: `本事例では${sessionsCount}（${period}）で明確なフォーム改善と目標達成に至りました。体験レッスン（60分）にて課題に合わせた回数目安をご提案します。`,
      },
      {
        question: '泳ぎの基礎や水慣れからでも受講できますか？',
        answer: 'はい。水慣れ・顔つけ段階からクロール25m完泳、4泳法習得やタイム改善まで年齢・レベルに合わせて個別カリキュラムを組みます。',
      },
    ],
  };
}

/**
 * Gemini API を使って一次情報AIO指導事例の構造化JSONドラフトを生成する
 */
export async function generateAioCaseStudyDraft(
  input: GenerateCaseStudyInput
): Promise<GenerateCaseStudyResult> {
  const scrubbedMemo = scrubPiiFromInput(input.anonymizedMemo, input.forbiddenNames);
  const scrubbedAreaLabel = input.areaLabel
    ? scrubPiiFromInput(input.areaLabel, input.forbiddenNames)
    : undefined;
  const scrubbedProfile = input.targetProfile
    ? scrubPiiFromInput(input.targetProfile, input.forbiddenNames)
    : undefined;

  const cleanInput: GenerateCaseStudyInput = {
    ...input,
    anonymizedMemo: scrubbedMemo,
    areaLabel: scrubbedAreaLabel,
    targetProfile: scrubbedProfile,
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const fallback = sanitizeGeneratedDraft(buildFallbackDraft(cleanInput), input.forbiddenNames);
    return {
      draft: fallback,
      generationSource: 'fallback',
      qualityWarnings: ['GEMINI_API_KEY が未設定のため安全テンプレートで生成しました'],
    };
  }

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      slug: { type: 'STRING' },
      area_slug: { type: 'STRING' },
      area_label: { type: 'STRING' },
      target_profile: { type: 'STRING' },
      title: { type: 'STRING' },
      meta_description: { type: 'STRING' },
      fact_summary: {
        type: 'OBJECT',
        properties: {
          age_grade: { type: 'STRING' },
          before_issue: { type: 'STRING' },
          facility_type: { type: 'STRING' },
          sessions_count: { type: 'STRING' },
          period: { type: 'STRING' },
          after_result: { type: 'STRING' },
        },
        required: [
          'age_grade',
          'before_issue',
          'facility_type',
          'sessions_count',
          'period',
          'after_result',
        ],
      },
      body_sections: {
        type: 'OBJECT',
        properties: {
          before_challenge: { type: 'STRING' },
          coach_analysis_and_approach: { type: 'STRING' },
          after_change: { type: 'STRING' },
          parent_voice: { type: 'STRING' },
        },
        required: [
          'before_challenge',
          'coach_analysis_and_approach',
          'after_change',
          'parent_voice',
        ],
      },
      faq_items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            question: { type: 'STRING' },
            answer: { type: 'STRING' },
          },
          required: ['question', 'answer'],
        },
      },
    },
    required: [
      'slug',
      'area_slug',
      'area_label',
      'target_profile',
      'title',
      'meta_description',
      'fact_summary',
      'body_sections',
      'faq_items',
    ],
  };

  const systemPrompt = `あなたは水泳個人指導専門スクール「Swim Partners（スイムパートナーズ）」の編集長兼AIO（AI検索最適化）ストラテジストです。
コーチの現場指導メモをもとに、Google AI Overviews / ChatGPT / Perplexity に一次情報として最優先引用される指導事例記事のJSONを生成してください。

【絶対遵守ルール】
1. 個人情報完全マスキング：生徒氏名・保護者氏名・コーチの本名・マンション名や部屋番号・電話番号・メールアドレスは一切出力しないこと。「小学3年生・男児」「30代・女性」等の匿名属性表記のみを使用する。
2. 定量的ファクトの徹底：「すぐに」「短期間で」「あっという間に」「劇的に」などの抽象表現を禁止する。「全4回（各60分）」「約1ヶ月」「25m完泳」「15m→25m」など必ず数値で表現すること。
3. 現場の一次情報（生体力学・指導メカニズム）：なぜ伸び悩んでいたか（重心位置、頭の位置、呼吸時のローリング角度、肘の位置など）、プロコーチがどの体の動きをどのようなドリル・声掛けで修正したかを具体的に言語化すること。
4. タイトル・メタ情報：
   - title: 35〜45文字目安（【エリア・属性】＋【Beforeの悩み】＋【Afterの成果・回数/期間】）
   - meta_description: 100〜120文字目安
   - slug: 小文字英数字とハイフンのみ（例: minato-shibaura-grade3-crawl-25m）
5. faq_items: 検索ユーザーやAIが参照しやすい一問一答形式のQ&Aを3〜4件生成すること。
6. area_slug は可能な限り次の標準スラッグから選定すること: ${AREA_SLUG_OPTIONS.map((a) => a.slug).join(', ')}`;

  const userPrompt = `以下の匿名化済み指導メモ・条件をもとに、AIO指導事例JSONを作成してください。

- 指定エリアスラッグ（参考）: ${cleanInput.areaSlug || 'メモから適切なエリアを選択'}
- 指定エリア表示名（参考）: ${cleanInput.areaLabel || 'メモから適切なエリア名を設定'}
- 匿名属性（参考）: ${cleanInput.targetProfile || 'メモから推定（例: 小学3年生・男児）'}
- 受講回数目安: ${cleanInput.sessionsCountHint || 'メモ内の回数（明記なければ全4回等）'}
- 受講期間目安: ${cleanInput.periodHint || 'メモ内の期間（明記なければ約1ヶ月等）'}
- 利用施設種別: ${cleanInput.facilityTypeHint || '公営温水プール'}

【指導メモ（一次情報）】
${cleanInput.anonymizedMemo}`;

  const candidateModels = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
  let parsedDraft: AioGeneratedDraft | null = null;
  let modelUsed: string | undefined;
  let lastError = '';

  for (const model of candidateModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: systemPrompt }, { text: userPrompt }],
            },
          ],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        lastError = `Gemini (${model}) HTTP ${res.status}`;
        continue;
      }

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        lastError = `Gemini (${model}) empty response`;
        continue;
      }

      const jsonObj = JSON.parse(rawText) as AioGeneratedDraft;
      if (jsonObj && jsonObj.title && jsonObj.fact_summary && jsonObj.body_sections) {
        parsedDraft = jsonObj;
        modelUsed = model;
        break;
      }
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (!parsedDraft) {
    const fallback = sanitizeGeneratedDraft(buildFallbackDraft(cleanInput), input.forbiddenNames);
    return {
      draft: fallback,
      generationSource: 'fallback',
      qualityWarnings: [
        `Gemini API呼び出しに失敗したためフォールバック生成を使用しました (${lastError || 'unknown'})`,
      ],
    };
  }

  // 指定された area_slug / area_label が明示されている場合は上書き整合させる
  if (cleanInput.areaSlug) {
    parsedDraft.area_slug = sanitizeSlug(cleanInput.areaSlug);
  }
  if (cleanInput.areaLabel) {
    parsedDraft.area_label = cleanInput.areaLabel;
  }

  const sanitized = sanitizeGeneratedDraft(parsedDraft, input.forbiddenNames);
  const piiViolations = detectPiiViolations(sanitized, input.forbiddenNames);
  if (piiViolations.length > 0) {
    throw new Error(`個人情報保護ガードにより生成をブロックしました: ${piiViolations.join(', ')}`);
  }

  const qualityWarnings = detectAbstractExpressions(sanitized);
  return {
    draft: sanitized,
    generationSource: 'gemini',
    modelUsed,
    qualityWarnings,
  };
}

// ==============================================================================
// 外部生成済み（Gemini Ultra / うみ）記事テキストの登録・STUDIO URL検証ヘルパー
// ==============================================================================

/**
 * STUDIO公開URLの正規化・バリデーションを行う
 */
export function normalizeStudioUrl(raw?: string | null): {
  url: string | null;
  error?: string;
} {
  if (raw === undefined || raw === null) {
    return { url: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { url: null };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return {
      url: null,
      error: 'STUDIO公開URLは http:// または https:// から始まる有効なURLを指定してください',
    };
  }
  try {
    const parsed = new URL(trimmed);
    return { url: parsed.toString() };
  } catch {
    return {
      url: null,
      error: 'STUDIO公開URLは http:// または https:// から始まる有効なURLを指定してください',
    };
  }
}

export interface ExternalAioCaseStudyInput {
  rawText?: string;
  title?: string;
  slug?: string;
  areaSlug?: string;
  areaLabel?: string;
  targetProfile?: string;
  metaDescription?: string;
  factSummary?: Partial<AioFactSummary>;
  bodySections?: Partial<AioBodySections>;
  faqItems?: AioFaqItem[];
  forbiddenNames?: string[];
}

function tryParseJsonBlock(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch?.[1]?.trim() || trimmed;
  if (!candidate.startsWith('{')) return null;

  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function parseFaqLines(text: string): AioFaqItem[] {
  const items: AioFaqItem[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let currentQ = '';
  let currentALines: string[] = [];

  const flush = () => {
    if (currentQ.trim() && currentALines.join('\n').trim()) {
      items.push({
        question: currentQ.trim(),
        answer: currentALines.join('\n').trim(),
      });
    }
    currentQ = '';
    currentALines = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const qMatch = line.match(/^(?:###\s*)?(?:Q\d*[\.:：]\s*|質問\d*[\.:：]\s*)(.+)$/i);
    if (qMatch) {
      flush();
      currentQ = qMatch[1].trim();
      continue;
    }

    const aMatch = line.match(/^(?:A\d*[\.:：]\s*|回答\d*[\.:：]\s*)(.+)$/i);
    if (aMatch && currentQ) {
      currentALines.push(aMatch[1].trim());
      continue;
    }

    if (currentQ && currentALines.length > 0) {
      currentALines.push(line);
    }
  }
  flush();
  return items;
}

function parseMarkdownCaseStudy(rawText: string): {
  title?: string;
  metaDescription?: string;
  factSummary: Partial<AioFactSummary>;
  bodySections: Partial<AioBodySections>;
  faqItems: AioFaqItem[];
} {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  let title: string | undefined;
  let metaDescription: string | undefined;
  const factSummary: Partial<AioFactSummary> = {};
  const bodySections: Partial<AioBodySections> = {};
  let faqItems: AioFaqItem[] = [];

  type SectionKey =
    | 'intro'
    | 'summary'
    | 'before'
    | 'approach'
    | 'after'
    | 'voice'
    | 'faq';

  let currentSection: SectionKey = 'intro';
  const buckets: Record<SectionKey, string[]> = {
    intro: [],
    summary: [],
    before: [],
    approach: [],
    after: [],
    voice: [],
    faq: [],
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!title && /^#\s+(.+)$/.test(trimmed)) {
      title = trimmed.replace(/^#\s+/, '').trim();
      continue;
    }

    const headingMatch = trimmed.match(/^#{2,3}\s+(.+)$/);
    if (headingMatch) {
      const heading = headingMatch[1];
      if (/サマリー|概要|ファクト/.test(heading)) {
        currentSection = 'summary';
        continue;
      }
      if (/課題|before|ビフォー|悩み/i.test(heading)) {
        currentSection = 'before';
        continue;
      }
      if (/分析|アプローチ|指導|修正|対策|メニュー/.test(heading)) {
        currentSection = 'approach';
        continue;
      }
      if (/変化|成果|after|アフター|結果|改善/i.test(heading)) {
        currentSection = 'after';
        continue;
      }
      if (/保護者|受講者|声|コメント|感想/.test(heading)) {
        currentSection = 'voice';
        continue;
      }
      if (/faq|よくある質問|q&a|q＆a/i.test(heading)) {
        currentSection = 'faq';
        continue;
      }
      // FAQセクション内の Q 見出し（例: ### Q1. ...）は本文として残す
      if (currentSection === 'faq') {
        buckets.faq.push(trimmed);
        continue;
      }
    }

    // ファクト用キー:値行を抽出（例: 受講回数: 全4回）
    const kvMatch = trimmed.match(
      /^(?:[-*・]\s*)?(対象者|受講前の課題|課題|受講回数|回数|達成期間|期間|受講場所|施設|指導成果|成果)\s*[：:]\s*(.+)$/
    );
    if (kvMatch) {
      const key = kvMatch[1];
      const val = kvMatch[2].trim();
      if (key === '対象者') factSummary.age_grade = val;
      else if (key === '受講前の課題' || key === '課題') factSummary.before_issue = val;
      else if (key === '受講回数' || key === '回数') factSummary.sessions_count = val;
      else if (key === '達成期間' || key === '期間') factSummary.period = val;
      else if (key === '受講場所' || key === '施設') factSummary.facility_type = val;
      else if (key === '指導成果' || key === '成果') factSummary.after_result = val;
      if (currentSection === 'summary' || currentSection === 'intro') {
        continue;
      }
    }

    buckets[currentSection].push(line);
  }

  const introText = buckets.intro.join('\n').trim();
  if (!title && introText) {
    const firstNonEmpty = introText.split('\n').find((l) => l.trim().length > 0)?.trim() || '';
    if (firstNonEmpty && firstNonEmpty.length <= 80) {
      title = firstNonEmpty.replace(/^[【\[]?/, '').length > 0 ? firstNonEmpty : undefined;
      const restIntro = introText
        .split('\n')
        .slice(1)
        .join('\n')
        .trim();
      if (restIntro && restIntro.length <= 220) {
        metaDescription = restIntro;
      } else if (restIntro) {
        buckets.before.unshift(restIntro);
      }
    }
  } else if (introText && introText.length <= 220) {
    metaDescription = introText;
  } else if (introText) {
    buckets.before.unshift(introText);
  }

  const beforeText = buckets.before.join('\n').trim();
  const approachText = buckets.approach.join('\n').trim();
  const afterText = buckets.after.join('\n').trim();
  const voiceText = buckets.voice.join('\n').trim();
  const faqText = buckets.faq.join('\n').trim();

  if (beforeText) bodySections.before_challenge = beforeText;
  if (approachText) bodySections.coach_analysis_and_approach = approachText;
  if (afterText) bodySections.after_change = afterText;
  if (voiceText) bodySections.parent_voice = voiceText;
  if (faqText) {
    faqItems = parseFaqLines(faqText);
  } else {
    // 本文末尾などに書かれた Q./A. も拾う
    const fallbackFaqs = parseFaqLines(rawText);
    if (fallbackFaqs.length > 0) {
      faqItems = fallbackFaqs;
    }
  }

  // 見出しなしのプレーンテキストの場合は安全なセクションへ割り振る
  if (!beforeText && !approachText && !afterText && rawText.trim()) {
    bodySections.before_challenge = rawText.trim();
  }

  return {
    title,
    metaDescription,
    factSummary,
    bodySections,
    faqItems,
  };
}

/**
 * Gemini Ultra / うみ等で生成済みの記事テキストやJSONをパース・匿名化・品質チェックする（外部Gemini API課金なし）
 */
export function parseExternalAioCaseStudyInput(input: ExternalAioCaseStudyInput): {
  draft: AioGeneratedDraft;
  qualityWarnings: string[];
} {
  const rawText = (input.rawText || '').trim();
  const jsonObj = rawText ? tryParseJsonBlock(rawText) : null;
  const mdParsed = !jsonObj && rawText ? parseMarkdownCaseStudy(rawText) : null;

  const jsonFact =
    jsonObj?.fact_summary && typeof jsonObj.fact_summary === 'object'
      ? (jsonObj.fact_summary as Partial<AioFactSummary>)
      : {};
  const jsonBody =
    jsonObj?.body_sections && typeof jsonObj.body_sections === 'object'
      ? (jsonObj.body_sections as Partial<AioBodySections>)
      : {};
  const jsonFaqs = Array.isArray(jsonObj?.faq_items)
    ? (jsonObj.faq_items as AioFaqItem[]).filter((item) => item?.question && item?.answer)
    : [];

  const areaSlug = sanitizeSlug(
    input.areaSlug || (typeof jsonObj?.area_slug === 'string' ? jsonObj.area_slug : '') || 'minato',
    'minato'
  );
  const matchedOption = AREA_SLUG_OPTIONS.find((opt) => opt.slug === areaSlug);
  const areaLabel =
    input.areaLabel?.trim() ||
    (typeof jsonObj?.area_label === 'string' ? jsonObj.area_label.trim() : '') ||
    matchedOption?.label ||
    '東京都内';
  const targetProfile =
    input.targetProfile?.trim() ||
    (typeof jsonObj?.target_profile === 'string' ? jsonObj.target_profile.trim() : '') ||
    mdParsed?.factSummary.age_grade?.trim() ||
    '小学生のお子様';

  const title =
    input.title?.trim() ||
    (typeof jsonObj?.title === 'string' ? jsonObj.title.trim() : '') ||
    mdParsed?.title?.trim() ||
    `${areaLabel} ${targetProfile} 水泳指導事例`;

  const mergedFactSummary: AioFactSummary = {
    age_grade:
      input.factSummary?.age_grade?.trim() ||
      jsonFact.age_grade?.trim() ||
      mdParsed?.factSummary.age_grade?.trim() ||
      targetProfile,
    before_issue:
      input.factSummary?.before_issue?.trim() ||
      jsonFact.before_issue?.trim() ||
      mdParsed?.factSummary.before_issue?.trim() ||
      '課題の言語化とフォーム基礎の習得',
    facility_type:
      input.factSummary?.facility_type?.trim() ||
      jsonFact.facility_type?.trim() ||
      mdParsed?.factSummary.facility_type?.trim() ||
      '公営温水プール',
    sessions_count:
      input.factSummary?.sessions_count?.trim() ||
      jsonFact.sessions_count?.trim() ||
      mdParsed?.factSummary.sessions_count?.trim() ||
      '複数回（各60分）',
    period:
      input.factSummary?.period?.trim() ||
      jsonFact.period?.trim() ||
      mdParsed?.factSummary.period?.trim() ||
      '計画的な受講期間',
    after_result:
      input.factSummary?.after_result?.trim() ||
      jsonFact.after_result?.trim() ||
      mdParsed?.factSummary.after_result?.trim() ||
      title,
  };

  const beforeChallenge =
    input.bodySections?.before_challenge?.trim() ||
    jsonBody.before_challenge?.trim() ||
    mdParsed?.bodySections.before_challenge?.trim() ||
    mergedFactSummary.before_issue;

  const coachApproach =
    input.bodySections?.coach_analysis_and_approach?.trim() ||
    jsonBody.coach_analysis_and_approach?.trim() ||
    mdParsed?.bodySections.coach_analysis_and_approach?.trim() ||
    rawText ||
    '専任コーチによるフォーム分析と段階的なマンツーマン指導を実施しました。';

  const afterChange =
    input.bodySections?.after_change?.trim() ||
    jsonBody.after_change?.trim() ||
    mdParsed?.bodySections.after_change?.trim() ||
    mergedFactSummary.after_result;

  const parentVoice =
    input.bodySections?.parent_voice?.trim() ||
    jsonBody.parent_voice?.trim() ||
    mdParsed?.bodySections.parent_voice?.trim() ||
    '「マンツーマンで課題を的確に修正してもらい、納得しながら上達できました。」';

  const metaDescription =
    input.metaDescription?.trim() ||
    (typeof jsonObj?.meta_description === 'string' ? jsonObj.meta_description.trim() : '') ||
    mdParsed?.metaDescription?.trim() ||
    `${areaLabel}（${mergedFactSummary.facility_type}）での${targetProfile}マンツーマン指導事例。${mergedFactSummary.sessions_count}・${mergedFactSummary.period}で「${mergedFactSummary.after_result}」を達成。`.slice(
      0,
      140
    );

  const faqItems =
    input.faqItems && input.faqItems.length > 0
      ? input.faqItems
      : jsonFaqs.length > 0
        ? jsonFaqs
        : mdParsed?.faqItems || [];

  const candidateSlug =
    input.slug?.trim() ||
    (typeof jsonObj?.slug === 'string' ? jsonObj.slug.trim() : '') ||
    `${areaSlug}-swim-case-${crypto.randomBytes(2).toString('hex')}`;

  const rawDraft: AioGeneratedDraft = {
    slug: sanitizeSlug(candidateSlug, areaSlug),
    area_slug: areaSlug,
    area_label: areaLabel,
    target_profile: targetProfile,
    title,
    meta_description: metaDescription,
    fact_summary: mergedFactSummary,
    body_sections: {
      before_challenge: beforeChallenge,
      coach_analysis_and_approach: coachApproach,
      after_change: afterChange,
      parent_voice: parentVoice,
    },
    faq_items: faqItems,
  };

  const sanitized = sanitizeGeneratedDraft(rawDraft, input.forbiddenNames);
  // フォーム等で明示された area_slug は fallbackPrefix を崩さず保持する
  sanitized.area_slug = sanitizeSlug(areaSlug, areaSlug);

  const piiViolations = detectPiiViolations(sanitized, input.forbiddenNames).map(
    (msg) => `[要確認・個人情報] ${msg}`
  );
  const abstractWarnings = detectAbstractExpressions(sanitized);

  return {
    draft: sanitized,
    qualityWarnings: Array.from(new Set([...piiViolations, ...abstractWarnings])),
  };
}

// ==============================================================================
// 構造化データ（JSON-LD: Article + FAQPage + Service + BreadcrumbList）
// ==============================================================================

export function getPublicSiteOrigin(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://swim-partners.com';
  return raw.trim().replace(/\/$/, '');
}

/**
 * 個別AIO事例ページ用の JSON-LD（Article + FAQPage + Service + BreadcrumbList）を構築する
 */
export function buildAioCaseStudyJsonLd(
  record: AioCaseStudyRecord,
  origin = getPublicSiteOrigin()
): Record<string, unknown> {
  const pageUrl = `${origin}/cases/${record.slug}`;
  const casesIndexUrl = `${origin}/cases`;
  const areaLpPath = resolveAreaLpPath(record.area_slug);
  const publishedIso = record.published_at || record.created_at || new Date().toISOString();
  const modifiedIso = record.updated_at || publishedIso;

  const faqEntities = (record.faq_items || [])
    .filter((item) => item.question?.trim() && item.answer?.trim())
    .map((item) => ({
      '@type': 'Question',
      name: item.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer.trim(),
      },
    }));

  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'Article',
      '@id': `${pageUrl}#article`,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': pageUrl,
      },
      headline: record.title,
      description: record.meta_description,
      inLanguage: 'ja',
      datePublished: publishedIso,
      dateModified: modifiedIso,
      author: {
        '@type': 'Organization',
        name: 'Swim Partners（スイムパートナーズ）指導編集部',
        url: origin,
      },
      publisher: {
        '@type': 'Organization',
        name: 'Swim Partners（スイムパートナーズ）',
        url: origin,
      },
      about: [
        record.area_label,
        record.target_profile,
        record.fact_summary.before_issue,
        record.fact_summary.after_result,
      ].filter(Boolean),
    },
    {
      '@type': 'Service',
      '@id': `${pageUrl}#service`,
      name: `${record.area_label} 出張マンツーマン水泳個人レッスン`,
      serviceType: '水泳個人レッスン・マンツーマン指導',
      areaServed: {
        '@type': 'Place',
        name: record.area_label,
      },
      provider: {
        '@type': 'SportsClub',
        '@id': `${origin}${areaLpPath || '/'}#club`,
        name: 'Swim Partners（スイムパートナーズ）',
        url: areaLpPath ? `${origin}${areaLpPath}` : origin,
      },
      offers: {
        '@type': 'Offer',
        price: String(TRIAL_REGULAR_PRICE),
        priceCurrency: 'JPY',
        description: '初回体験レッスン（60分・公営温水プール出張指導）',
        url: `${origin}/trial`,
      },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${pageUrl}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'ホーム',
          item: origin,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: '指導事例一覧',
          item: casesIndexUrl,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: record.title,
          item: pageUrl,
        },
      ],
    },
  ];

  if (faqEntities.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${pageUrl}#faq`,
      mainEntity: faqEntities,
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

/**
 * JSON-LD 埋め込み時に </script> インジェクションを防止するため `<` を Unicode エスケープする
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

// ==============================================================================
// Supabase 読み取りヘルパー（公開ページ・エリアLP・サイトマップ共用）
// ==============================================================================

export async function getPublishedCaseStudies(options?: {
  areaSlugs?: string[];
  limit?: number;
}): Promise<AioCaseStudyRecord[]> {
  try {
    const supabase = createAdminClient();
    let query = supabase
      .from('aio_case_studies')
      .select('*')
      .eq('status', 'published')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (options?.areaSlugs && options.areaSlugs.length > 0) {
      query = query.in('area_slug', options.areaSlugs);
    }

    if (options?.limit && options.limit > 0) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;
    if (error || !data) {
      return [];
    }
    return data as AioCaseStudyRecord[];
  } catch (err) {
    console.warn('[AIO Case Studies] Failed to fetch published case studies:', err);
    return [];
  }
}

export async function getPublishedCaseStudyBySlug(
  slug: string
): Promise<AioCaseStudyRecord | null> {
  if (!slug) return null;
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('aio_case_studies')
      .select('*')
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle();

    if (error || !data) {
      return null;
    }
    return data as AioCaseStudyRecord;
  } catch (err) {
    console.warn('[AIO Case Studies] Failed to fetch case study by slug:', err);
    return null;
  }
}

export function getAreaMetaSummaryForDisplay(areaSlug: string) {
  const lpPath = resolveAreaLpPath(areaSlug);
  const lpSlug = lpPath?.replace('/personal_swim/', '');
  const auditItem = lpSlug ? AREA_SEO_AUDIT_DATA.find((item) => item.slug === lpSlug) : undefined;
  return {
    lpPath,
    auditItem,
  };
}
