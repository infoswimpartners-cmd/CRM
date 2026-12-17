import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  ELIGIBLE_LEAD_STATUSES,
  buildOfflineConversionRecord,
  serializeOfflineConversionsToCsv,
  verifyOfflineCvBearerToken,
  type OfflineConversionRecord,
  type OfflineCvLeadRow,
} from '@/lib/google-ads-offline-cv';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/ads/offline-conversions
 * Google広告 オフラインコンバージョン（およびリードの拡張コンバージョン）インポート用フィード
 *
 * クエリパラメータ:
 * - format: csv (デフォルト) | json
 * - dry_run / dryRun: true | 1 （DBの送信済みフラグを更新せずにプレビュー取得）
 * - limit: 1〜2000（デフォルト 500）
 * - leadId: 任意UUID（単一リード確認・検証用）
 */
export async function GET(request: NextRequest) {
  if (!verifyOfflineCvBearerToken(request.headers.get('authorization'))) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = request.nextUrl;
    const formatParam = (searchParams.get('format') || 'csv').trim().toLowerCase();
    const format: 'csv' | 'json' = formatParam === 'json' ? 'json' : 'csv';

    const dryRunParam = (searchParams.get('dry_run') || searchParams.get('dryRun') || '').trim().toLowerCase();
    const dryRun = dryRunParam === 'true' || dryRunParam === '1';

    const rawLimit = Number(searchParams.get('limit') || '500');
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), 2000)
      : 500;

    const leadIdFilter = (searchParams.get('leadId') || searchParams.get('lead_id') || '').trim();
    if (leadIdFilter && !UUID_REGEX.test(leadIdFilter)) {
      return NextResponse.json(
        { success: false, error: 'Invalid leadId format' },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // 対象ステータスかつ未エクスポートで、クリックID・メール・電話番号のいずれかが存在するリードを抽出
    let query = supabase
      .from('leads')
      .select(
        'id, status, created_at, assigned_at, email, phone, gclid, wbraid, gbraid, ads_cv_value, ads_cv_exported_at'
      )
      .in('status', [...ELIGIBLE_LEAD_STATUSES])
      .is('ads_cv_exported_at', null)
      .or(
        'gclid.not.is.null,wbraid.not.is.null,gbraid.not.is.null,email.not.is.null,phone.not.is.null'
      )
      .order('created_at', { ascending: true })
      .limit(limit);

    if (leadIdFilter) {
      query = query.eq('id', leadIdFilter);
    }

    const { data: candidateLeads, error: fetchError } = await query;

    if (fetchError) {
      console.error('[Ads Offline CV] Failed to fetch candidate leads:', fetchError);
      return NextResponse.json(
        { success: false, error: 'Failed to fetch offline conversion candidates' },
        { status: 500 }
      );
    }

    const formattedRecords = ((candidateLeads || []) as OfflineCvLeadRow[])
      .map((lead) => buildOfflineConversionRecord(lead))
      .filter((record): record is OfflineConversionRecord => record !== null);

    const batchId = crypto.randomUUID();
    const exportedAt = new Date().toISOString();
    let recordsToEmit: OfflineConversionRecord[] = [];

    if (formattedRecords.length > 0) {
      const candidateIds = formattedRecords.map((r) => r.leadId);

      if (dryRun) {
        // プレビュー時は送信台帳と照合して未送信分のみ表示（DBは更新しない）
        const { data: alreadyExported, error: ledgerCheckErr } = await supabase
          .from('ads_offline_cv_exports')
          .select('lead_id, conversion_name')
          .in('lead_id', candidateIds);

        if (ledgerCheckErr) {
          console.error('[Ads Offline CV] Failed to check export ledger in dry_run:', ledgerCheckErr);
          return NextResponse.json(
            { success: false, error: 'Failed to inspect export ledger' },
            { status: 500 }
          );
        }

        const exportedSet = new Set(
          (alreadyExported || []).map((row) => `${row.lead_id}:${row.conversion_name}`)
        );
        recordsToEmit = formattedRecords.filter(
          (record) => !exportedSet.has(`${record.leadId}:${record['Conversion Name']}`)
        );
      } else {
        // 本番実行時は送信台帳テーブルへ冪等に登録し、今回新規登録できた行のみを返却して二重送信を防止
        const ledgerRows = formattedRecords.map((record) => ({
          lead_id: record.leadId,
          conversion_name: record['Conversion Name'],
          batch_id: batchId,
          conversion_time: record['Conversion Time'],
          conversion_value: record['Conversion Value'],
          conversion_currency: record['Conversion Currency'],
          has_gclid: Boolean(record['Google Click ID']),
          has_wbraid: Boolean(record.wbraid),
          has_gbraid: Boolean(record.gbraid),
          has_hashed_email: Boolean(record.Email),
          has_hashed_phone: Boolean(record['Phone Number']),
          export_format: format,
          exported_at: exportedAt,
        }));

        const { data: insertedRows, error: ledgerInsertErr } = await supabase
          .from('ads_offline_cv_exports')
          .upsert(ledgerRows, {
            onConflict: 'lead_id,conversion_name',
            ignoreDuplicates: true,
          })
          .select('lead_id, conversion_name');

        if (ledgerInsertErr) {
          console.error('[Ads Offline CV] Failed to record export ledger:', ledgerInsertErr);
          return NextResponse.json(
            { success: false, error: 'Failed to record offline conversion export ledger' },
            { status: 500 }
          );
        }

        const insertedKeySet = new Set(
          (insertedRows || []).map((row) => `${row.lead_id}:${row.conversion_name}`)
        );

        recordsToEmit = formattedRecords.filter((record) =>
          insertedKeySet.has(`${record.leadId}:${record['Conversion Name']}`)
        );

        const leadIdsToMark = Array.from(
          new Set(formattedRecords.map((record) => record.leadId))
        );

        if (leadIdsToMark.length > 0) {
          const { error: markErr } = await supabase
            .from('leads')
            .update({ ads_cv_exported_at: exportedAt })
            .in('id', leadIdsToMark)
            .is('ads_cv_exported_at', null);

          if (markErr) {
            console.error('[Ads Offline CV] Failed to mark leads.ads_cv_exported_at:', markErr);
          }
        }
      }
    }

    if (format === 'json') {
      return NextResponse.json(
        {
          success: true,
          dryRun,
          batchId,
          exportedAt,
          count: recordsToEmit.length,
          conversions: recordsToEmit,
        },
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store',
            'X-Export-Count': String(recordsToEmit.length),
            'X-Export-Dry-Run': String(dryRun),
          },
        }
      );
    }

    const csvBody = serializeOfflineConversionsToCsv(recordsToEmit);
    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="google-ads-offline-conversions.csv"',
        'Cache-Control': 'no-store',
        'X-Export-Count': String(recordsToEmit.length),
        'X-Export-Dry-Run': String(dryRun),
      },
    });
  } catch (err) {
    console.error('[Ads Offline CV] Unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
