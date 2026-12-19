/**
 * 体験申込フォーム（/trial）の項目別離脱分析、および
 * 法人ページ（/corporate）の業種別関心・フォームファネルを集計する純粋関数＆サーバーデータ取得層。
 */
import { createAdminClient } from '@/lib/supabase/admin';

export interface FormDropoffRawLog {
    id: string | number;
    created_at: string;
    line_user_id: string | null;
    display_name?: string | null;
    form_type: string | null;
    page_url: string | null;
    user_agent: string | null;
    ip_address?: string | null;
    is_converted: boolean | null;
    ga_session_id?: string | null;
    metadata: Record<string, unknown> | null;
}

export interface TrialSessionRow {
    atIso: string;
    device: 'SP' | 'PC';
    channel: 'LINE(LIFF)' | 'Web(匿名)';
    urlPath: string;
    flow: string[];
    lastStep: string;
    completed: boolean;
}

export interface TrialDropoffSummary {
    totalSessions: number;
    viewOnly: number;
    startedInput: number;
    hadSubmitError: number;
    reachedConfirm: number;
    completed: number;
    fieldFocusCounts: { field: string; label: string; count: number }[];
    errorFieldCounts: { field: string; label: string; count: number }[];
    stopPointCounts: { step: string; label: string; count: number }[];
    recentSessions: TrialSessionRow[];
}

export interface CorporateInterestSummary {
    pageViews: number;
    formViews: number;
    formStarts: number;
    submitErrors: number;
    completed: number;
    segmentCounts: { segmentId: string; label: string; count: number }[];
    contactJumpCounts: { segmentId: string; label: string; count: number }[];
}

export interface FormDropoffAndCorporateAnalytics {
    periodDays: number;
    generatedAt: string;
    trial: TrialDropoffSummary;
    corporate: CorporateInterestSummary;
}

const FIELD_LABEL_MAP: Record<string, string> = {
    station: '最寄駅・エリア',
    date1: '希望日時',
    skillLevel: '泳力・お悩み',
    name: 'お名前',
    kana: 'フリガナ',
    dob: '生年月日',
    email: 'メールアドレス',
    phone: '電話番号',
    agreed: '規約同意',
};

const SEGMENT_LABEL_MAP: Record<string, string> = {
    school: '学校・インターナショナルスクール',
    preschool: '幼稚園・保育園・学童',
    facility: 'マンション・ホテル・スポーツ施設',
    company: '企業・福利厚生・地域団体',
    fv: 'FVボタン直接',
};

function isBotOrTestLog(row: FormDropoffRawLog): boolean {
    const url = String(row.page_url || '').toLowerCase();
    const name = String(row.display_name || '');
    const ua = String(row.user_agent || '');
    if (url.includes('localhost') || url.includes('127.0.0.1')) return true;
    if (name.includes('テスト太郎')) return true;
    if (/bot|crawler|spider|headless|curl|wget|lighthouse/i.test(ua)) return true;
    return false;
}

function resolveSessionKey(row: FormDropoffRawLog): string {
    const meta = (row.metadata || {}) as Record<string, unknown>;
    const explicitSid =
        (typeof meta.web_session_id === 'string' && meta.web_session_id.trim()) ||
        (typeof meta.session_id === 'string' && meta.session_id.trim()) ||
        (typeof meta.sessionId === 'string' && meta.sessionId.trim()) ||
        (typeof row.ga_session_id === 'string' && row.ga_session_id.trim()) ||
        (typeof row.line_user_id === 'string' && row.line_user_id.trim()) ||
        null;
    if (explicitSid) return explicitSid;

    const ts = new Date(row.created_at).getTime();
    const bucket = Number.isFinite(ts) ? Math.floor(ts / (30 * 60 * 1000)) : 0;
    return `${row.ip_address || 'noip'}|${(row.user_agent || '').slice(0, 30)}|${bucket}`;
}

function formatStopStepLabel(step: string): string {
    if (step === 'view') return '開いただけで離脱（未入力）';
    if (step === 'start') return '入力開始直後に離脱';
    if (step === 'submit_error') return '入力エラーで離脱';
    if (step === 'confirm') return '確認画面で離脱';
    if (step === 'abandon') return '確認画面で離脱（離脱検知）';
    if (step === 'cta_click') return 'フォーム内LINE相談へ移動';
    if (step.startsWith('field_focus:')) {
        const key = step.slice('field_focus:'.length);
        return `「${FIELD_LABEL_MAP[key] || key}」の入力で停止`;
    }
    return step;
}

function extractUrlPath(rawUrl: string | null): string {
    if (!rawUrl) return '/trial';
    try {
        const u = new URL(rawUrl);
        return `${u.pathname}${u.search}`.slice(0, 80);
    } catch {
        return rawUrl.slice(0, 80);
    }
}

/**
 * line_access_logs の配列から /trial 離脱分析と /corporate 業種別関心を集計する純粋関数
 */
export function buildFormDropoffAndCorporateAnalytics(
    logs: FormDropoffRawLog[],
    periodDays: number = 14
): FormDropoffAndCorporateAnalytics {
    const cleanLogs = logs.filter((r) => !isBotOrTestLog(r));

    // 1. /trial 集計
    const trialLogs = cleanLogs.filter((r) => {
        const ft = String(r.form_type || '').toLowerCase();
        const url = String(r.page_url || '').toLowerCase();
        return ft.includes('trial') || url.includes('/trial');
    });

    const trialAsc = [...trialLogs].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    const trialSessionMap = new Map<
        string,
        {
            lastAt: string;
            device: 'SP' | 'PC';
            channel: 'LINE(LIFF)' | 'Web(匿名)';
            urlPath: string;
            steps: string[];
            fields: Set<string>;
            isConverted: boolean;
        }
    >();

    for (const r of trialAsc) {
        const key = resolveSessionKey(r);
        if (!trialSessionMap.has(key)) {
            const isMobile = /iPhone|Android|Mobile/i.test(r.user_agent || '');
            trialSessionMap.set(key, {
                lastAt: r.created_at,
                device: isMobile ? 'SP' : 'PC',
                channel: r.line_user_id ? 'LINE(LIFF)' : 'Web(匿名)',
                urlPath: extractUrlPath(r.page_url),
                steps: [],
                fields: new Set(),
                isConverted: Boolean(r.is_converted),
            });
        }
        const s = trialSessionMap.get(key)!;
        s.lastAt = r.created_at;
        if (r.is_converted) s.isConverted = true;
        const meta = (r.metadata || {}) as Record<string, unknown>;
        const step = String(meta.step || r.form_type || 'view');
        s.steps.push(step);
        if (step.startsWith('field_focus:')) {
            s.fields.add(step.slice('field_focus:'.length));
        }
    }

    const trialSessions = Array.from(trialSessionMap.values()).sort((a, b) =>
        a.lastAt < b.lastAt ? 1 : -1
    );

    const fieldCountMap = new Map<string, number>();
    const errorFieldCountMap = new Map<string, number>();
    const stopCountMap = new Map<string, number>();

    // submit_error の metadata.errorFields / metadata.field からエラー項目を集計
    for (const r of trialAsc) {
        const meta = (r.metadata || {}) as Record<string, unknown>;
        if (meta.step === 'submit_error') {
            const rawList = typeof meta.errorFields === 'string' && meta.errorFields.trim()
                ? meta.errorFields.split(',').map((s) => s.trim()).filter(Boolean)
                : typeof meta.field === 'string' && meta.field.trim()
                  ? [meta.field.trim()]
                  : [];
            for (const f of rawList) {
                errorFieldCountMap.set(f, (errorFieldCountMap.get(f) || 0) + 1);
            }
        }
    }

    let viewOnly = 0;
    let startedInput = 0;
    let hadSubmitError = 0;
    let reachedConfirm = 0;
    let completed = 0;

    for (const s of trialSessions) {
        const isDone = s.steps.includes('complete') || s.isConverted;
        const hasInput = s.fields.size > 0 || s.steps.includes('start');
        if (isDone) completed += 1;
        if (hasInput) startedInput += 1;
        if (s.steps.includes('submit_error')) hadSubmitError += 1;
        if (s.steps.includes('confirm')) reachedConfirm += 1;
        if (!hasInput && !s.steps.includes('confirm') && !isDone) viewOnly += 1;

        for (const f of s.fields) {
            fieldCountMap.set(f, (fieldCountMap.get(f) || 0) + 1);
        }

        if (!isDone) {
            const last = s.steps[s.steps.length - 1] || 'view';
            stopCountMap.set(last, (stopCountMap.get(last) || 0) + 1);
        }
    }

    const fieldFocusCounts = Array.from(fieldCountMap.entries())
        .map(([field, count]) => ({
            field,
            label: FIELD_LABEL_MAP[field] || field,
            count,
        }))
        .sort((a, b) => b.count - a.count);

    const errorFieldCounts = Array.from(errorFieldCountMap.entries())
        .map(([field, count]) => ({
            field,
            label: FIELD_LABEL_MAP[field] || field,
            count,
        }))
        .sort((a, b) => b.count - a.count);

    const stopPointCounts = Array.from(stopCountMap.entries())
        .map(([step, count]) => ({
            step,
            label: formatStopStepLabel(step),
            count,
        }))
        .sort((a, b) => b.count - a.count);

    const recentSessions: TrialSessionRow[] = trialSessions.slice(0, 12).map((s) => ({
        atIso: s.lastAt,
        device: s.device,
        channel: s.channel,
        urlPath: s.urlPath,
        flow: [...new Set(s.steps)],
        lastStep: s.steps[s.steps.length - 1] || 'view',
        completed: s.steps.includes('complete') || s.isConverted,
    }));

    // 2. /corporate 集計
    const corporateLogs = cleanLogs.filter((r) => {
        const ft = String(r.form_type || '').toLowerCase();
        const url = String(r.page_url || '').toLowerCase();
        return ft === 'corporate' || url.includes('/corporate');
    });

    const corpPageViewSessions = new Set<string>();
    const corpFormViewSessions = new Set<string>();
    const corpFormStartSessions = new Set<string>();
    const corpSubmitErrorSessions = new Set<string>();
    const corpCompletedSessions = new Set<string>();
    const segmentSessionMap = new Map<string, Set<string>>();
    const jumpSessionMap = new Map<string, Set<string>>();

    for (const r of corporateLogs) {
        const sid = resolveSessionKey(r);
        const meta = (r.metadata || {}) as Record<string, unknown>;
        const step = String(meta.step || '');

        if (step === 'page_view' || step === 'view') {
            corpPageViewSessions.add(sid);
        }
        if (step === 'form_view') {
            corpFormViewSessions.add(sid);
        }
        if (step === 'start' || step.startsWith('field_focus:')) {
            corpFormStartSessions.add(sid);
        }
        if (step === 'submit_error') {
            corpSubmitErrorSessions.add(sid);
        }
        if (step === 'complete' || r.is_converted) {
            corpCompletedSessions.add(sid);
        }
        if (step.startsWith('segment_select:')) {
            const segId = step.slice('segment_select:'.length).trim();
            if (segId) {
                if (!segmentSessionMap.has(segId)) segmentSessionMap.set(segId, new Set());
                segmentSessionMap.get(segId)!.add(sid);
            }
        }
        if (step.startsWith('contact_jump:')) {
            const segId = step.slice('contact_jump:'.length).trim();
            if (segId) {
                if (!jumpSessionMap.has(segId)) jumpSessionMap.set(segId, new Set());
                jumpSessionMap.get(segId)!.add(sid);
            }
        }
    }

    const segmentCounts = Array.from(segmentSessionMap.entries())
        .map(([segmentId, set]) => ({
            segmentId,
            label: SEGMENT_LABEL_MAP[segmentId] || segmentId,
            count: set.size,
        }))
        .sort((a, b) => b.count - a.count);

    const contactJumpCounts = Array.from(jumpSessionMap.entries())
        .map(([segmentId, set]) => ({
            segmentId,
            label: SEGMENT_LABEL_MAP[segmentId] || segmentId,
            count: set.size,
        }))
        .sort((a, b) => b.count - a.count);

    return {
        periodDays,
        generatedAt: new Date().toISOString(),
        trial: {
            totalSessions: trialSessions.length,
            viewOnly,
            startedInput,
            hadSubmitError,
            reachedConfirm,
            completed,
            fieldFocusCounts,
            errorFieldCounts,
            stopPointCounts,
            recentSessions,
        },
        corporate: {
            pageViews: corpPageViewSessions.size,
            formViews: corpFormViewSessions.size,
            formStarts: corpFormStartSessions.size,
            submitErrors: corpSubmitErrorSessions.size,
            completed: corpCompletedSessions.size,
            segmentCounts,
            contactJumpCounts,
        },
    };
}

/**
 * 管理画面（/admin/analytics）用：直近14日間の line_access_logs から離脱・法人関心データを取得する
 */
export async function fetchFormDropoffAndCorporateAnalytics(
    periodDays: number = 14
): Promise<FormDropoffAndCorporateAnalytics | null> {
    try {
        const supabase = createAdminClient();
        const sinceIso = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();
        const { data, error } = await supabase
            .from('line_access_logs')
            .select(
                'id, created_at, line_user_id, display_name, form_type, page_url, user_agent, ip_address, is_converted, ga_session_id, metadata'
            )
            .gte('created_at', sinceIso)
            .order('created_at', { ascending: false })
            .limit(1500);

        if (error || !data) {
            return null;
        }

        return buildFormDropoffAndCorporateAnalytics(data as FormDropoffRawLog[], periodDays);
    } catch {
        return null;
    }
}
