import { isBotUserAgent, isSuspectedSpoofedBotUserAgent } from '@/lib/bot-detection';
import { extractLandingPagePath } from '@/lib/ga4-attribution';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * 週次アクセス・導線ファネル集計用のアクセスログ入力レコード
 */
export interface FunnelAccessLogInput {
  id: string;
  created_at: string;
  line_user_id?: string | null;
  form_type?: string | null;
  page_url?: string | null;
  user_agent?: string | null;
  is_converted?: boolean | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * 週次アクセス・導線ファネル集計用のリード入力レコード
 */
export interface FunnelLeadInput {
  id: string;
  created_at: string;
  name?: string | null;
  email?: string | null;
  line_user_id?: string | null;
  status?: string | null;
}

/**
 * 体験フォーム経路別のファネル集計指標
 */
export interface TrialFunnelChannelMetrics {
  view_sessions: number;
  input_started_sessions: number;
  confirm_sessions: number;
  applications_count: number;
  input_start_rate_percent: number;
  confirm_rate_percent: number;
  completion_rate_percent: number;
  previous_view_sessions: number;
  previous_applications_count: number;
}

/**
 * サイト内 LINE CTA ボタン位置別集計
 */
export interface LineCtaPositionStat {
  position: string;
  label: string;
  verified_clicks: number;
  total_clicks: number;
  follow_conversions: number;
}

/**
 * サイト内 LINE CTA ページ別集計
 */
export interface LineCtaPageStat {
  page_path: string;
  verified_clicks: number;
  total_clicks: number;
  follow_conversions: number;
}

/**
 * 体験フォーム項目別の到達セッション・エラー集計
 */
export interface TrialFieldDropoffStat {
  field: string;
  label: string;
  reached_sessions: number;
  submit_error_count: number;
}

/**
 * 週次アクセス・導線ファネル分析の集計結果
 */
export interface WeeklyFunnelAnalytics {
  generated_at: string;
  period: {
    days: number;
    current_start_iso: string;
    current_end_iso: string;
    previous_start_iso: string;
    previous_end_iso: string;
  };
  line_cta: {
    total_clicks: number;
    previous_total_clicks: number;
    verified_clicks: number;
    previous_verified_clicks: number;
    follow_conversions: number;
    previous_follow_conversions: number;
    follow_conversion_rate_percent: number;
    by_position: LineCtaPositionStat[];
    top_pages: LineCtaPageStat[];
  };
  trial_funnel: {
    total: TrialFunnelChannelMetrics;
    web: TrialFunnelChannelMetrics;
    line: TrialFunnelChannelMetrics;
  };
  field_dropoff: {
    fields: TrialFieldDropoffStat[];
    other_submit_errors: Array<{ field: string; count: number }>;
    confirm_abandon_sessions: number;
  };
  meeting_highlights: string[];
}

// LINE CTA の位置コードと日本語表示ラベルの対応表
const LINE_CTA_POSITION_LABELS: Record<string, string> = {
  hero: 'ヒーロー（ファーストビュー）',
  header: 'ヘッダー',
  bottom: 'ページ下部CTA',
  sticky: '追従ボタン',
  service: 'サービス紹介',
  pricing: '料金セクション',
  article: '記事内CTA',
  footer: 'フッター',
  unknown: 'その他・未設定',
};

// 体験フォームで計測対象とする主要9項目（表示順固定）
const TRACKED_TRIAL_FIELD_DEFINITIONS: ReadonlyArray<{ field: string; label: string }> = [
  { field: 'name', label: 'お名前' },
  { field: 'kana', label: 'フリガナ' },
  { field: 'dob', label: '生年月日・年代' },
  { field: 'email', label: 'メールアドレス' },
  { field: 'phone', label: '電話番号' },
  { field: 'station', label: '最寄駅・エリア' },
  { field: 'date1', label: '第1希望日時' },
  { field: 'skillLevel', label: 'お悩み・目標' },
  { field: 'agreed', label: '規約同意' },
];

const TRACKED_TRIAL_FIELD_LABEL_MAP = new Map(
  TRACKED_TRIAL_FIELD_DEFINITIONS.map((def) => [def.field, def.label])
);

const NOISE_URL_PATTERNS = [
  'localhost',
  '127.0.0.1',
  'site.localhost',
  'debug_mode=1',
  'utm_campaign=test_cv',
  'test_gclid',
];

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function getMetadata(log: FunnelAccessLogInput): Record<string, unknown> {
  if (log.metadata && typeof log.metadata === 'object' && !Array.isArray(log.metadata)) {
    return log.metadata;
  }
  return {};
}

function getStringField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function containsNoiseUrlIndicator(rawUrl: string): boolean {
  if (!rawUrl) return false;
  const lower = rawUrl.toLowerCase();
  return NOISE_URL_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * テストアクセス・ローカル確認・クローラー等のノイズログを判定して除外する
 */
export function isNoiseAccessLog(log: FunnelAccessLogInput): boolean {
  const meta = getMetadata(log);
  const pageUrl = getStringField(log.page_url);
  const landingPage = getStringField(meta.landing_page);
  const gclid = getStringField(meta.gclid);

  if (containsNoiseUrlIndicator(pageUrl) || containsNoiseUrlIndicator(landingPage)) {
    return true;
  }

  if (gclid.toLowerCase().startsWith('test_')) {
    return true;
  }

  if (!getStringField(log.line_user_id) && isBotUserAgent(log.user_agent)) {
    return true;
  }

  // line_cta で識別情報（line_user_id / ga_client_id / utm_source）がすべて空かつ偽装UA疑いは除外
  if (
    getStringField(log.form_type) === 'line_cta' &&
    !getStringField(log.line_user_id) &&
    !getStringField(meta.ga_client_id) &&
    !getStringField(meta.utm_source) &&
    isSuspectedSpoofedBotUserAgent(log.user_agent)
  ) {
    return true;
  }

  return false;
}

/**
 * 疎通テスト用ダミーリード（テスト太郎・@example.com 等）を判定して除外する
 */
export function isTestLead(lead: FunnelLeadInput): boolean {
  const name = getStringField(lead.name);
  const email = getStringField(lead.email).toLowerCase();

  if (name && (name.includes('テスト') || /test/i.test(name))) {
    return true;
  }

  if (email.endsWith('@example.com')) {
    return true;
  }

  return false;
}

/**
 * 体験フォームアクセスログの流入経路を LINE（LIFF） / Web直接 に分類する
 */
export function classifyTrialChannel(log: FunnelAccessLogInput): 'web' | 'line' {
  if (getStringField(log.line_user_id)) {
    return 'line';
  }

  const pageUrl = getStringField(log.page_url);
  if (pageUrl) {
    try {
      const host = new URL(pageUrl).hostname.toLowerCase();
      if (host.includes('member.swim-partners.com') || host.includes('liff.line.me')) {
        return 'line';
      }
    } catch {
      const lower = pageUrl.toLowerCase();
      if (lower.includes('member.swim-partners.com') || lower.includes('liff.line.me')) {
        return 'line';
      }
    }
  }

  return 'web';
}

/**
 * 同一ユーザーの連続操作をユニークセッション単位に束ねるキーを解決する
 */
export function resolveSessionKey(log: FunnelAccessLogInput): string {
  const lineUserId = getStringField(log.line_user_id);
  if (lineUserId) {
    return `line:${lineUserId}`;
  }

  const meta = getMetadata(log);
  const webSessionId = getStringField(meta.web_session_id);
  if (webSessionId) {
    return `web:${webSessionId}`;
  }

  return `log:${log.id}`;
}

interface ChannelSessionAccum {
  viewSet: Set<string>;
  inputStartedSet: Set<string>;
  confirmSet: Set<string>;
}

function createChannelSessionAccum(): ChannelSessionAccum {
  return {
    viewSet: new Set<string>(),
    inputStartedSet: new Set<string>(),
    confirmSet: new Set<string>(),
  };
}

function recordTrialStepToAccum(
  accum: ChannelSessionAccum,
  log: FunnelAccessLogInput,
  sessionKey: string
): void {
  const meta = getMetadata(log);
  const step = getStringField(meta.step);
  const formType = getStringField(log.form_type);

  if ((step === 'confirm' || formType === 'trial_confirm') && step !== 'abandon') {
    accum.confirmSet.add(sessionKey);
    accum.inputStartedSet.add(sessionKey);
    accum.viewSet.add(sessionKey);
    return;
  }

  if (step.startsWith('field_focus:') || step === 'submit_error') {
    accum.inputStartedSet.add(sessionKey);
    accum.viewSet.add(sessionKey);
    return;
  }

  if (step === 'view' || !step) {
    accum.viewSet.add(sessionKey);
  }
}

function buildTrialChannelMetrics(
  current: ChannelSessionAccum,
  previous: ChannelSessionAccum,
  currentApplications: number,
  previousApplications: number
): TrialFunnelChannelMetrics {
  const viewSessions = current.viewSet.size;
  const inputStartedSessions = current.inputStartedSet.size;
  const confirmSessions = current.confirmSet.size;

  return {
    view_sessions: viewSessions,
    input_started_sessions: inputStartedSessions,
    confirm_sessions: confirmSessions,
    applications_count: currentApplications,
    input_start_rate_percent:
      viewSessions > 0 ? round1((inputStartedSessions / viewSessions) * 100) : 0,
    confirm_rate_percent:
      viewSessions > 0 ? round1((confirmSessions / viewSessions) * 100) : 0,
    completion_rate_percent:
      viewSessions > 0 ? round1((currentApplications / viewSessions) * 100) : 0,
    previous_view_sessions: previous.viewSet.size,
    previous_applications_count: previousApplications,
  };
}

function resolveLineCtaPagePath(log: FunnelAccessLogInput, meta: Record<string, unknown>): string {
  const candidates = [
    getStringField(log.page_url),
    getStringField(meta.page_path),
    getStringField(meta.landing_page),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const normalized = extractLandingPagePath(raw);
    if (normalized) return normalized;
  }

  return '(未設定)';
}

/**
 * line_access_logs と leads から週次アクセス・導線ファネル分析を生成する純粋関数
 */
export function buildWeeklyFunnelAnalytics(params: {
  days?: number;
  now?: Date;
  accessLogs: FunnelAccessLogInput[];
  leads: FunnelLeadInput[];
}): WeeklyFunnelAnalytics {
  const days = params.days ?? 7;
  const now = params.now ?? new Date();
  const currentEndMs = now.getTime();
  const windowMs = days * 24 * 60 * 60 * 1000;
  const currentStartMs = currentEndMs - windowMs;
  const previousStartMs = currentStartMs - windowMs;

  // 1. LINE CTA クリック集計（今期・前期）
  let lineCtaTotalClicks = 0;
  let lineCtaPreviousTotalClicks = 0;
  let lineCtaVerifiedClicks = 0;
  let lineCtaPreviousVerifiedClicks = 0;
  let lineCtaFollowConversions = 0;
  let lineCtaPreviousFollowConversions = 0;

  const ctaPositionMap = new Map<
    string,
    {
      position: string;
      label: string;
      verified_clicks: number;
      total_clicks: number;
      follow_conversions: number;
    }
  >();

  const ctaPageMap = new Map<
    string,
    {
      page_path: string;
      verified_clicks: number;
      total_clicks: number;
      follow_conversions: number;
    }
  >();

  // 2. 体験フォーム経路別セッション集計
  const currentWebAccum = createChannelSessionAccum();
  const currentLineAccum = createChannelSessionAccum();
  const previousWebAccum = createChannelSessionAccum();
  const previousLineAccum = createChannelSessionAccum();

  // 3. 項目別フォーカス・エラー・確認画面離脱（今期対象）
  const fieldReachedSessionMap = new Map<string, Set<string>>();
  for (const def of TRACKED_TRIAL_FIELD_DEFINITIONS) {
    fieldReachedSessionMap.set(def.field, new Set<string>());
  }
  const trackedSubmitErrorCountMap = new Map<string, number>();
  const otherSubmitErrorCountMap = new Map<string, number>();
  const confirmAbandonSessionSet = new Set<string>();

  for (const log of params.accessLogs) {
    const createdMs = new Date(log.created_at).getTime();
    if (Number.isNaN(createdMs) || createdMs < previousStartMs || createdMs > currentEndMs) {
      continue;
    }

    if (isNoiseAccessLog(log)) {
      continue;
    }

    const isCurrent = createdMs >= currentStartMs;
    const formType = getStringField(log.form_type);
    const meta = getMetadata(log);

    if (formType === 'line_cta') {
      const hasFollowConversion =
        Boolean(getStringField(log.line_user_id)) ||
        Boolean(getStringField(meta.linked_on_follow_at));
      const hasGaClientId = Boolean(getStringField(meta.ga_client_id));
      const isVerifiedClick = hasFollowConversion || hasGaClientId;

      if (isCurrent) {
        lineCtaTotalClicks += 1;
        if (isVerifiedClick) lineCtaVerifiedClicks += 1;
        if (hasFollowConversion) lineCtaFollowConversions += 1;

        const rawPosition = getStringField(meta.cta_position) || 'unknown';
        const posLabel = LINE_CTA_POSITION_LABELS[rawPosition] || rawPosition;
        const posEntry = ctaPositionMap.get(rawPosition) || {
          position: rawPosition,
          label: posLabel,
          verified_clicks: 0,
          total_clicks: 0,
          follow_conversions: 0,
        };
        posEntry.total_clicks += 1;
        if (isVerifiedClick) posEntry.verified_clicks += 1;
        if (hasFollowConversion) posEntry.follow_conversions += 1;
        ctaPositionMap.set(rawPosition, posEntry);

        const pagePath = resolveLineCtaPagePath(log, meta);
        const pageEntry = ctaPageMap.get(pagePath) || {
          page_path: pagePath,
          verified_clicks: 0,
          total_clicks: 0,
          follow_conversions: 0,
        };
        pageEntry.total_clicks += 1;
        if (isVerifiedClick) pageEntry.verified_clicks += 1;
        if (hasFollowConversion) pageEntry.follow_conversions += 1;
        ctaPageMap.set(pagePath, pageEntry);
      } else {
        lineCtaPreviousTotalClicks += 1;
        if (isVerifiedClick) lineCtaPreviousVerifiedClicks += 1;
        if (hasFollowConversion) lineCtaPreviousFollowConversions += 1;
      }
      continue;
    }

    if (formType === 'trial' || formType === 'trial_confirm') {
      const channel = classifyTrialChannel(log);
      const sessionKey = resolveSessionKey(log);

      if (isCurrent) {
        recordTrialStepToAccum(
          channel === 'line' ? currentLineAccum : currentWebAccum,
          log,
          sessionKey
        );

        const step = getStringField(meta.step);
        if (step.startsWith('field_focus:')) {
          const fieldName = step.slice('field_focus:'.length).trim();
          const reachedSet = fieldReachedSessionMap.get(fieldName);
          if (reachedSet) {
            reachedSet.add(sessionKey);
          }
        } else if (step === 'submit_error') {
          const errorField = getStringField(meta.field) || 'unknown';
          if (TRACKED_TRIAL_FIELD_LABEL_MAP.has(errorField)) {
            trackedSubmitErrorCountMap.set(
              errorField,
              (trackedSubmitErrorCountMap.get(errorField) || 0) + 1
            );
          } else {
            otherSubmitErrorCountMap.set(
              errorField,
              (otherSubmitErrorCountMap.get(errorField) || 0) + 1
            );
          }
        } else if (formType === 'trial_confirm' && step === 'abandon') {
          confirmAbandonSessionSet.add(sessionKey);
        }
      } else {
        recordTrialStepToAccum(
          channel === 'line' ? previousLineAccum : previousWebAccum,
          log,
          sessionKey
        );
      }
    }
  }

  // 4. leads 実申込件数の集計（今期・前期）
  let currentWebApplications = 0;
  let currentLineApplications = 0;
  let previousWebApplications = 0;
  let previousLineApplications = 0;

  for (const lead of params.leads) {
    const createdMs = new Date(lead.created_at).getTime();
    if (Number.isNaN(createdMs) || createdMs < previousStartMs || createdMs > currentEndMs) {
      continue;
    }
    if (isTestLead(lead)) {
      continue;
    }

    const isLineLead = Boolean(getStringField(lead.line_user_id));
    const isCurrent = createdMs >= currentStartMs;

    if (isCurrent) {
      if (isLineLead) currentLineApplications += 1;
      else currentWebApplications += 1;
    } else {
      if (isLineLead) previousLineApplications += 1;
      else previousWebApplications += 1;
    }
  }

  const webFunnel = buildTrialChannelMetrics(
    currentWebAccum,
    previousWebAccum,
    currentWebApplications,
    previousWebApplications
  );
  const lineFunnel = buildTrialChannelMetrics(
    currentLineAccum,
    previousLineAccum,
    currentLineApplications,
    previousLineApplications
  );

  // 全体サマリーは Web・LINE のセッション和集合で算出
  const currentTotalAccum: ChannelSessionAccum = {
    viewSet: new Set([...currentWebAccum.viewSet, ...currentLineAccum.viewSet]),
    inputStartedSet: new Set([
      ...currentWebAccum.inputStartedSet,
      ...currentLineAccum.inputStartedSet,
    ]),
    confirmSet: new Set([...currentWebAccum.confirmSet, ...currentLineAccum.confirmSet]),
  };
  const previousTotalAccum: ChannelSessionAccum = {
    viewSet: new Set([...previousWebAccum.viewSet, ...previousLineAccum.viewSet]),
    inputStartedSet: new Set([
      ...previousWebAccum.inputStartedSet,
      ...previousLineAccum.inputStartedSet,
    ]),
    confirmSet: new Set([...previousWebAccum.confirmSet, ...previousLineAccum.confirmSet]),
  };

  const totalFunnel = buildTrialChannelMetrics(
    currentTotalAccum,
    previousTotalAccum,
    currentWebApplications + currentLineApplications,
    previousWebApplications + previousLineApplications
  );

  const byPosition = Array.from(ctaPositionMap.values()).sort(
    (a, b) =>
      b.verified_clicks - a.verified_clicks ||
      b.total_clicks - a.total_clicks ||
      b.follow_conversions - a.follow_conversions
  );

  const topPages = Array.from(ctaPageMap.values())
    .sort(
      (a, b) =>
        b.verified_clicks - a.verified_clicks ||
        b.total_clicks - a.total_clicks ||
        b.follow_conversions - a.follow_conversions
    )
    .slice(0, 8);

  const fields: TrialFieldDropoffStat[] = TRACKED_TRIAL_FIELD_DEFINITIONS.map((def) => ({
    field: def.field,
    label: def.label,
    reached_sessions: fieldReachedSessionMap.get(def.field)?.size ?? 0,
    submit_error_count: trackedSubmitErrorCountMap.get(def.field) ?? 0,
  }));

  const otherSubmitErrors = Array.from(otherSubmitErrorCountMap.entries())
    .map(([field, count]) => ({ field, count }))
    .sort((a, b) => b.count - a.count || a.field.localeCompare(b.field));

  const followConversionRatePercent =
    lineCtaVerifiedClicks > 0
      ? round1((lineCtaFollowConversions / lineCtaVerifiedClicks) * 100)
      : 0;

  // 5. 月曜会議用ハイライト（最大4件）を生成
  const meetingHighlights: string[] = [
    `体験フォーム閲覧 ${totalFunnel.view_sessions}UU → 申込完了 ${totalFunnel.applications_count}件（CVR ${totalFunnel.completion_rate_percent}% / うちWeb直接: 閲覧 ${webFunnel.view_sessions}UU・申込 ${webFunnel.applications_count}件）`,
    `サイト内 LINE CTA 実ユーザー推定クリック ${lineCtaVerifiedClicks}件（総計測 ${lineCtaTotalClicks}件）→ 友だち追加転換 ${lineCtaFollowConversions}件（転換率 ${followConversionRatePercent}%）`,
  ];

  // 全項目の入力エラー合算から最多エラー項目を特定
  const allErrorEntries: Array<{ label: string; count: number }> = [
    ...fields
      .filter((f) => f.submit_error_count > 0)
      .map((f) => ({ label: f.label, count: f.submit_error_count })),
    ...otherSubmitErrors.map((e) => ({ label: e.field, count: e.count })),
  ].sort((a, b) => b.count - a.count);

  if (allErrorEntries.length > 0) {
    const totalErrorCount = allErrorEntries.reduce((acc, item) => acc + item.count, 0);
    const topError = allErrorEntries[0];
    meetingHighlights.push(
      `入力エラーは計 ${totalErrorCount}件（最多: 「${topError.label}」${topError.count}件）`
    );
  } else {
    meetingHighlights.push('体験フォーム送信時の入力エラーなし（0件）');
  }

  if (confirmAbandonSessionSet.size > 0 && meetingHighlights.length < 4) {
    meetingHighlights.push(
      `確認画面到達後の離脱が ${confirmAbandonSessionSet.size}UU 発生しています`
    );
  }

  return {
    generated_at: now.toISOString(),
    period: {
      days,
      current_start_iso: new Date(currentStartMs).toISOString(),
      current_end_iso: now.toISOString(),
      previous_start_iso: new Date(previousStartMs).toISOString(),
      previous_end_iso: new Date(currentStartMs).toISOString(),
    },
    line_cta: {
      total_clicks: lineCtaTotalClicks,
      previous_total_clicks: lineCtaPreviousTotalClicks,
      verified_clicks: lineCtaVerifiedClicks,
      previous_verified_clicks: lineCtaPreviousVerifiedClicks,
      follow_conversions: lineCtaFollowConversions,
      previous_follow_conversions: lineCtaPreviousFollowConversions,
      follow_conversion_rate_percent: followConversionRatePercent,
      by_position: byPosition,
      top_pages: topPages,
    },
    trial_funnel: {
      total: totalFunnel,
      web: webFunnel,
      line: lineFunnel,
    },
    field_dropoff: {
      fields,
      other_submit_errors: otherSubmitErrors,
      confirm_abandon_sessions: confirmAbandonSessionSet.size,
    },
    meeting_highlights: meetingHighlights.slice(0, 4),
  };
}

/**
 * Supabase から直近 2*days 日分のアクセスログとリードを取得し、週次ファネル分析を生成する（読み取り専用）
 */
export async function fetchWeeklyFunnelAnalytics(params?: {
  days?: number;
  now?: Date;
}): Promise<WeeklyFunnelAnalytics> {
  const days = params?.days ?? 7;
  const now = params?.now ?? new Date();
  const sinceIso = new Date(
    now.getTime() - days * 2 * 24 * 60 * 60 * 1000
  ).toISOString();

  const supabase = createAdminClient();
  const [logsRes, leadsRes] = await Promise.all([
    supabase
      .from('line_access_logs')
      .select('id, created_at, line_user_id, form_type, page_url, user_agent, is_converted, metadata')
      .in('form_type', ['line_cta', 'trial', 'trial_confirm'])
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(5000),
    supabase
      .from('leads')
      .select('id, created_at, name, email, line_user_id, status')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(1000),
  ]);

  if (logsRes.error) {
    throw new Error(`line_access_logs query failed: ${logsRes.error.message}`);
  }
  if (leadsRes.error) {
    throw new Error(`leads query failed: ${leadsRes.error.message}`);
  }

  return buildWeeklyFunnelAnalytics({
    days,
    now,
    accessLogs: (logsRes.data || []) as FunnelAccessLogInput[],
    leads: (leadsRes.data || []) as FunnelLeadInput[],
  });
}
