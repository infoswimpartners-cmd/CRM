import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseGoogleAdsClickId } from '@/lib/ga4-attribution';

// 体験予約確定として扱うリードステータス（既存CRMの '体験確定' と要件の '体験予約確定' の双方に対応）
export const TRIAL_CONFIRMED_LEAD_STATUSES = ['体験予約確定', '体験確定'] as const;
// 月謝契約完了として扱うリードステータス
export const MONTHLY_CONTRACT_LEAD_STATUSES = ['月謝契約完了'] as const;
// オフラインCV抽出対象のリードステータス一覧
export const ELIGIBLE_LEAD_STATUSES = [
  ...TRIAL_CONFIRMED_LEAD_STATUSES,
  ...MONTHLY_CONTRACT_LEAD_STATUSES,
] as const;

export const CONVERSION_NAME_TRIAL = 'Trial_Booking_Confirmed' as const;
export const CONVERSION_NAME_MONTHLY = 'Monthly_Contract_Confirmed' as const;
export const DEFAULT_TRIAL_CV_VALUE = 6000;
export const DEFAULT_MONTHLY_LTV_MONTHS = 6;
export const DEFAULT_MONTHLY_CV_VALUE = 60000;

export const GOOGLE_ADS_CSV_HEADERS = [
  'Google Click ID',
  'Conversion Name',
  'Conversion Time',
  'Conversion Value',
  'Conversion Currency',
  'Email',
  'Phone Number',
] as const;

export type OfflineConversionName =
  | typeof CONVERSION_NAME_TRIAL
  | typeof CONVERSION_NAME_MONTHLY;

export interface OfflineCvLeadRow {
  id: string;
  status: string | null;
  created_at: string | null;
  assigned_at?: string | null;
  email?: string | null;
  phone?: string | null;
  gclid?: string | null;
  wbraid?: string | null;
  gbraid?: string | null;
  ads_cv_value?: number | null;
  ads_cv_exported_at?: string | null;
}

export interface OfflineConversionRecord {
  leadId: string;
  'Google Click ID': string;
  'Conversion Name': OfflineConversionName;
  'Conversion Time': string;
  'Conversion Value': number;
  'Conversion Currency': 'JPY';
  Email: string;
  'Phone Number': string;
  wbraid?: string;
  gbraid?: string;
}

/**
 * Google広告の拡張コンバージョン仕様に従ってメールアドレスを正規化する
 * - 前後空白除去・小文字化
 * - gmail.com / googlemail.com のローカル部ドット除去
 */
export function normalizeEmailForGoogleAds(rawEmail?: string | null): string | undefined {
  if (typeof rawEmail !== 'string') return undefined;
  const trimmed = rawEmail.trim().toLowerCase();
  if (!trimmed || /\s/.test(trimmed)) return undefined;

  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) return undefined;

  let localPart = trimmed.slice(0, atIndex);
  const domainPart = trimmed.slice(atIndex + 1);
  if (!localPart || !domainPart || !domainPart.includes('.')) return undefined;

  if (domainPart === 'gmail.com' || domainPart === 'googlemail.com') {
    localPart = localPart.replace(/\./g, '');
  }

  const normalized = `${localPart}@${domainPart}`;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(normalized)) {
    return undefined;
  }

  return normalized;
}

/**
 * 電話番号を E.164 形式（例: +819012345678）へ正規化する
 * 主に日本の携帯・固定電話番号（0始まり10〜11桁）および + 始まり国際番号に対応
 */
export function normalizePhoneToE164(rawPhone?: string | null): string | undefined {
  if (typeof rawPhone !== 'string') return undefined;
  const halfWidth = rawPhone
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[＋]/g, '+')
    .replace(/[\s\-ー－―‐−()（）]/g, '');

  if (!halfWidth) return undefined;

  let candidate: string;
  if (halfWidth.startsWith('+')) {
    candidate = `+${halfWidth.slice(1).replace(/[^\d]/g, '')}`;
  } else if (halfWidth.startsWith('00')) {
    candidate = `+${halfWidth.slice(2).replace(/[^\d]/g, '')}`;
  } else {
    const digitsOnly = halfWidth.replace(/[^\d]/g, '');
    if (!digitsOnly) return undefined;

    if (digitsOnly.startsWith('0') && (digitsOnly.length === 10 || digitsOnly.length === 11)) {
      candidate = `+81${digitsOnly.slice(1)}`;
    } else if (digitsOnly.startsWith('81') && (digitsOnly.length === 11 || digitsOnly.length === 12)) {
      candidate = `+${digitsOnly}`;
    } else {
      return undefined;
    }
  }

  if (!/^\+[1-9]\d{7,14}$/.test(candidate)) {
    return undefined;
  }

  return candidate;
}

/**
 * UTF-8 文字列を小文字64桁の SHA-256 HEX 文字列へハッシュ化する
 */
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Google広告の拡張コンバージョン用に正規化済みメールアドレスを SHA-256 ハッシュ化する
 */
export function hashEmailForGoogleAds(rawEmail?: string | null): string | undefined {
  const normalized = normalizeEmailForGoogleAds(rawEmail);
  return normalized ? sha256Hex(normalized) : undefined;
}

/**
 * Google広告の拡張コンバージョン用に E.164 正規化済み電話番号を SHA-256 ハッシュ化する
 */
export function hashPhoneForGoogleAds(rawPhone?: string | null): string | undefined {
  const e164 = normalizePhoneToE164(rawPhone);
  return e164 ? sha256Hex(e164) : undefined;
}

/**
 * 日時を Google広告オフラインCV標準形式（yyyy-MM-dd HH:mm:ss+09:00）へ整形する
 */
export function formatJstConversionTime(dateInput?: string | Date | null): string {
  let date = dateInput instanceof Date ? dateInput : dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(date.getTime())) {
    date = new Date();
  }

  const jstMs = date.getTime() + 9 * 60 * 60 * 1000;
  const jstDate = new Date(jstMs);

  const pad = (n: number) => String(n).padStart(2, '0');
  const year = jstDate.getUTCFullYear();
  const month = pad(jstDate.getUTCMonth() + 1);
  const day = pad(jstDate.getUTCDate());
  const hour = pad(jstDate.getUTCHours());
  const minute = pad(jstDate.getUTCMinutes());
  const second = pad(jstDate.getUTCSeconds());

  return `${year}-${month}-${day} ${hour}:${minute}:${second}+09:00`;
}

/**
 * リードのステータスから Google広告 Conversion Name を判定する
 */
export function resolveConversionName(status?: string | null): OfflineConversionName | null {
  if (!status) return null;
  if ((TRIAL_CONFIRMED_LEAD_STATUSES as readonly string[]).includes(status)) {
    return CONVERSION_NAME_TRIAL;
  }
  if ((MONTHLY_CONTRACT_LEAD_STATUSES as readonly string[]).includes(status)) {
    return CONVERSION_NAME_MONTHLY;
  }
  return null;
}

/**
 * 月謝契約・パッケージ契約時の想定 LTV（ads_cv_value）を算出する
 */
export function estimateMonthlyLtvValue(fee?: number | null, isPackage?: boolean | null): number {
  if (typeof fee === 'number' && Number.isFinite(fee) && fee > 0) {
    return Math.round(isPackage ? fee : fee * DEFAULT_MONTHLY_LTV_MONTHS);
  }
  return DEFAULT_MONTHLY_CV_VALUE;
}

/**
 * リード1件を Google広告オフラインコンバージョン（およびリードの拡張コンバージョン）形式へ変換する
 * gclid / wbraid / gbraid / ハッシュ化Email / ハッシュ化Phone のいずれも存在しない場合は null を返す
 */
export function buildOfflineConversionRecord(lead: OfflineCvLeadRow): OfflineConversionRecord | null {
  const conversionName = resolveConversionName(lead.status);
  if (!conversionName) return null;

  const gclid = parseGoogleAdsClickId(lead.gclid);
  const wbraid = parseGoogleAdsClickId(lead.wbraid);
  const gbraid = parseGoogleAdsClickId(lead.gbraid);
  const hashedEmail = hashEmailForGoogleAds(lead.email);
  const hashedPhone = hashPhoneForGoogleAds(lead.phone);

  if (!gclid && !wbraid && !gbraid && !hashedEmail && !hashedPhone) {
    return null;
  }

  const rawValue = lead.ads_cv_value;
  const fallbackValue =
    conversionName === CONVERSION_NAME_MONTHLY ? DEFAULT_MONTHLY_CV_VALUE : DEFAULT_TRIAL_CV_VALUE;
  const conversionValue =
    typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue >= 0
      ? Math.round(rawValue)
      : fallbackValue;

  const conversionTime = formatJstConversionTime(lead.assigned_at || lead.created_at);

  return {
    leadId: lead.id,
    'Google Click ID': gclid || '',
    'Conversion Name': conversionName,
    'Conversion Time': conversionTime,
    'Conversion Value': conversionValue,
    'Conversion Currency': 'JPY',
    Email: hashedEmail || '',
    'Phone Number': hashedPhone || '',
    ...(wbraid ? { wbraid } : {}),
    ...(gbraid ? { gbraid } : {}),
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Google広告オフラインコンバージョン用標準 CSV 文字列へ変換する
 */
export function serializeOfflineConversionsToCsv(records: OfflineConversionRecord[]): string {
  const headerLine = GOOGLE_ADS_CSV_HEADERS.join(',');
  if (records.length === 0) {
    return `${headerLine}\n`;
  }

  const rows = records.map((record) =>
    [
      record['Google Click ID'],
      record['Conversion Name'],
      record['Conversion Time'],
      record['Conversion Value'],
      record['Conversion Currency'],
      record.Email,
      record['Phone Number'],
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return `${[headerLine, ...rows].join('\n')}\n`;
}

function timingSafeMatch(expected: string, actual: string): boolean {
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Bearer トークン認証を検証する（ADS_OFFLINE_CV_API_SECRET または CRON_SECRET を許容）
 */
export function verifyOfflineCvBearerToken(authHeader: string | null): boolean {
  if (!authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const providedToken = match?.[1]?.trim();
  if (!providedToken) return false;

  const candidates = [
    process.env.ADS_OFFLINE_CV_API_SECRET?.trim(),
    process.env.CRON_SECRET?.trim(),
  ].filter((v): v is string => Boolean(v && v.length > 0));

  if (candidates.length === 0) {
    return false;
  }

  return candidates.some((secret) => timingSafeMatch(secret, providedToken));
}

/**
 * 月謝・パッケージ契約完了時に紐づく最新リードを「月謝契約完了」へ更新し、
 * Google広告オフラインCVフィードの抽出対象（ads_cv_exported_at = NULL, ads_cv_value = 想定LTV）にする
 */
export async function markLeadMonthlyContractConfirmed(
  supabaseAdmin: SupabaseClient,
  params: {
    lineUserId?: string | null;
    email?: string | null;
    phone?: string | null;
    planFee?: number | null;
    isPackage?: boolean | null;
  }
): Promise<{ updated: boolean; leadId?: string }> {
  try {
    let targetLeadId: string | null = null;

    if (params.lineUserId?.trim()) {
      const { data: byLine } = await supabaseAdmin
        .from('leads')
        .select('id')
        .eq('line_user_id', params.lineUserId.trim())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (byLine?.id) targetLeadId = byLine.id;
    }

    if (!targetLeadId && params.email?.trim()) {
      const { data: byEmail } = await supabaseAdmin
        .from('leads')
        .select('id')
        .ilike('email', params.email.trim())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (byEmail?.id) targetLeadId = byEmail.id;
    }

    if (!targetLeadId && params.phone?.trim()) {
      const cleanPhone = params.phone.replace(/[\s\-]/g, '').trim();
      if (cleanPhone) {
        const { data: recentLeads } = await supabaseAdmin
          .from('leads')
          .select('id, phone')
          .not('phone', 'is', null)
          .order('created_at', { ascending: false })
          .limit(100);
        const matched = recentLeads?.find((row) => {
          const lp = (row.phone || '').replace(/[\s\-]/g, '').trim();
          return lp && (lp === cleanPhone || lp.endsWith(cleanPhone) || cleanPhone.endsWith(lp));
        });
        if (matched?.id) targetLeadId = matched.id;
      }
    }

    if (!targetLeadId) {
      return { updated: false };
    }

    // すでに Monthly_Contract_Confirmed が台帳へ送信済みの場合は再送信しない
    const { data: existingExport } = await supabaseAdmin
      .from('ads_offline_cv_exports')
      .select('id')
      .eq('lead_id', targetLeadId)
      .eq('conversion_name', CONVERSION_NAME_MONTHLY)
      .maybeSingle();

    if (existingExport?.id) {
      return { updated: false, leadId: targetLeadId };
    }

    const ltvValue = estimateMonthlyLtvValue(params.planFee, params.isPackage);
    const { error: updateErr } = await supabaseAdmin
      .from('leads')
      .update({
        status: '月謝契約完了',
        ads_cv_value: ltvValue,
        ads_cv_exported_at: null,
      })
      .eq('id', targetLeadId);

    if (updateErr) {
      console.warn('[Google Ads Offline CV] Failed to mark lead as 月謝契約完了:', updateErr);
      return { updated: false, leadId: targetLeadId };
    }

    return { updated: true, leadId: targetLeadId };
  } catch (err) {
    console.warn('[Google Ads Offline CV] Exception in markLeadMonthlyContractConfirmed:', err);
    return { updated: false };
  }
}
