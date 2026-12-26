import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { approveAndDispatchLead } from '@/lib/lead-approval'
import { suggestCandidateLocations } from '@/lib/location-matcher'
import {
    detectFlexibleLocationLead,
    isPlaceholderLocation,
    parseCandidateLocations,
} from '@/lib/lead-location-proposal'
import { selectMatchingCoachesForLead } from '@/lib/coach-matching'
import { isNinetyMinuteLead, type LessonDurationMinutes } from '@/lib/lead-datetime'
import { hasFemaleOrNominationRequest } from '@/lib/trial-booking-gchat-card'

function escapeHtml(str: string | null | undefined): string {
    return (str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;')
}

function calculateAge(birthDateString: string | null | undefined): number | null {
    if (!birthDateString) return null
    const birthDate = new Date(birthDateString)
    if (isNaN(birthDate.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const m = today.getMonth() - birthDate.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--
    }
    return age
}

interface FacilityRow {
    id: string
    name: string
    facility_fee?: number | null
    is_facility_fee_applied?: boolean | null
}

async function fetchFacilitiesSafe(supabase: ReturnType<typeof createAdminClient>): Promise<FacilityRow[]> {
    const { data, error } = await supabase
        .from('facilities')
        .select('id, name, facility_fee, is_facility_fee_applied')
        .order('name', { ascending: true })

    if (!error && data) {
        return data as FacilityRow[]
    }

    const { data: fallback } = await supabase
        .from('facilities')
        .select('id, name')
        .order('name', { ascending: true })
    return (fallback || []) as FacilityRow[]
}

/**
 * GET /api/leads/approve?id=<leadId>
 * Google Chat 等からの承認リンクを開いた際、即座に自動配信せず
 * 「案件通知前の場所（予定プール・施設）確認・選択画面」を表示する（クローラー等のGET誤配信も防止）
 */
export async function GET(request: NextRequest) {
    const leadId = request.nextUrl.searchParams.get('id')?.trim() || ''

    if (!leadId) {
        return new NextResponse(
            renderResultHtml({
                status: 'error',
                title: 'パラメータエラー',
                message: '案件ID（id）が指定されていません。',
            }),
            { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
        )
    }

    try {
        const supabase = createAdminClient()
        const [{ data: lead, error: leadErr }, facilities] = await Promise.all([
            supabase.from('leads').select('*').eq('id', leadId).maybeSingle(),
            fetchFacilitiesSafe(supabase),
        ])

        if (leadErr || !lead) {
            return new NextResponse(
                renderResultHtml({
                    status: 'error',
                    title: '案件が見つかりません',
                    message: '指定された体験申込案件が見つかりませんでした。',
                }),
                { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
            )
        }

        if (lead.assigned_coach_id) {
            const { data: coachProfile } = await supabase
                .from('profiles')
                .select('full_name')
                .eq('id', lead.assigned_coach_id)
                .maybeSingle()
            const coachName = coachProfile?.full_name || '担当コーチ'

            return new NextResponse(
                renderResultHtml({
                    status: 'info',
                    title: 'すでにアサイン確定済みです',
                    message: `この案件は既に <strong>${escapeHtml(coachName)} コーチ</strong> にアサインされています。二重配信は行われません。`,
                    leadName: lead.name,
                    location: lead.confirmed_location || lead.lesson_location || undefined,
                }),
                { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
            )
        }

        const autoSuggestedRaw = suggestCandidateLocations(lead.area, facilities)
        const recommendedNames = parseCandidateLocations(autoSuggestedRaw).filter(
            (loc) => !isPlaceholderLocation(loc)
        )
        const currentSavedList = parseCandidateLocations(lead.lesson_location)
        const initialSelectedList =
            currentSavedList.length > 0
                ? currentSavedList
                : recommendedNames.length > 0
                  ? recommendedNames
                  : ['近隣施設（生徒様と相談の上決定）']

        const matchPreview = await selectMatchingCoachesForLead(
            { ...lead, lesson_location: initialSelectedList.join(', ') },
            supabase
        )

        return new NextResponse(
            renderLocationConfirmFormHtml({
                lead,
                facilities,
                recommendedNames,
                initialSelectedList,
                matchedCoachNames: matchPreview.selectedCoaches.map((c) => c.coachName),
                matchReason: matchPreview.reason,
            }),
            { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
        )
    } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : '予期せぬエラーが発生しました。'
        return new NextResponse(
            renderResultHtml({
                status: 'error',
                title: 'システムエラー',
                message: escapeHtml(errMsg),
            }),
            { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
        )
    }
}

/**
 * POST /api/leads/approve
 * 選択・確認された予定プール（施設）を保存し、条件合致コーチへ案件案内を配信する
 */
export async function POST(request: NextRequest) {
    try {
        const formData = await request.formData()
        const leadId = String(formData.get('leadId') || '').trim()
        const rawLocations = formData
            .getAll('locations')
            .map((v) => String(v || '').trim())
            .filter(Boolean)
        const customLocationRaw = String(formData.get('customLocation') || '').trim()
        const useConsultPlaceholder = formData.get('useConsultPlaceholder') === 'true'
        const durationRaw = String(formData.get('durationMinutes') || '60')
        const durationMinutes: LessonDurationMinutes = durationRaw === '90' ? 90 : 60

        if (!leadId) {
            return new NextResponse(
                renderResultHtml({
                    status: 'error',
                    title: 'パラメータエラー',
                    message: '案件ID（leadId）が不足しています。',
                }),
                { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
            )
        }

        const customTokens = parseCandidateLocations(customLocationRaw)
        const mergedLocations = Array.from(new Set([...rawLocations, ...customTokens]))
        if (mergedLocations.length === 0 && useConsultPlaceholder) {
            mergedLocations.push('近隣施設（生徒様と相談の上決定）')
        }

        const result = await approveAndDispatchLead(leadId, {
            overrideLocations: mergedLocations.length > 0 ? mergedLocations : undefined,
            isAdminCuratedLocation: true,
            durationMinutes,
        })

        if (result.alreadyAssigned) {
            return new NextResponse(
                renderResultHtml({
                    status: 'info',
                    title: 'すでにアサイン済みです',
                    message: `この案件は既に <strong>${escapeHtml(result.assignedCoachName || 'コーチ')}</strong> にアサインされています。二重配信は行われませんでした。`,
                    leadName: result.leadName,
                    location: result.location,
                }),
                { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
            )
        }

        if (!result.success) {
            return new NextResponse(
                renderResultHtml({
                    status: 'error',
                    title: '承認配信エラー',
                    message: escapeHtml(result.error || '案件の配信処理中にエラーが発生しました。'),
                    leadName: result.leadName,
                    location: result.location,
                }),
                { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
            )
        }

        const hasMatched = result.sentIndividualCount > 0
        const coachListText =
            result.matchedCoachNames && result.matchedCoachNames.length > 0
                ? `（${result.matchedCoachNames.map(escapeHtml).join('、')}）`
                : ''

        return new NextResponse(
            renderResultHtml({
                status: hasMatched ? 'success' : 'info',
                title: hasMatched
                    ? '選定プールを保存し、コーチへ案件通知しました'
                    : '選定プールを保存し募集開始にしました（該当コーチ0名）',
                message: hasMatched
                    ? `予定プールを確定の上、稼働エリア・実績に合致した <strong>${result.sentIndividualCount}名</strong> のコーチ${coachListText}へ案件案内を配信しました。`
                    : '予定プールを保存して募集開始に更新しましたが、稼働可能エリア・過去実績に合致するコーチが見つからなかったため個別配信は行われませんでした。管理画面から直接アサインまたは条件調整を行ってください。',
                leadName: result.leadName,
                location: result.location,
                detail: `通知配信コーチ数: ${result.sentIndividualCount}名`,
            }),
            { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
        )
    } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : '予期せぬエラーが発生しました。'
        return new NextResponse(
            renderResultHtml({
                status: 'error',
                title: 'システムエラー',
                message: escapeHtml(errMsg),
            }),
            { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
        )
    }
}

function formatFacilityFeeLabel(f: FacilityRow): string {
    const fee =
        typeof f.facility_fee === 'number' && f.facility_fee > 0
            ? f.facility_fee
            : f.is_facility_fee_applied
              ? 1500
              : 0
    return fee > 0 ? `施設利用料 ¥${fee.toLocaleString()}` : ''
}

function renderLocationConfirmFormHtml(params: {
    lead: Record<string, any>
    facilities: FacilityRow[]
    recommendedNames: string[]
    initialSelectedList: string[]
    matchedCoachNames: string[]
    matchReason: string
}): string {
    const { lead, facilities, recommendedNames, initialSelectedList, matchedCoachNames } = params
    const selectedSet = new Set(initialSelectedList)
    const recommendedSet = new Set(recommendedNames)

    const masterNameSet = new Set(facilities.map((f) => f.name.trim()))
    const initialCustomTokens = initialSelectedList.filter(
        (loc) => !masterNameSet.has(loc) && !isPlaceholderLocation(loc)
    )
    const initialConsultChecked = initialSelectedList.some((loc) => isPlaceholderLocation(loc))
    const is90Min = isNinetyMinuteLead(lead.notes)
    const hasFemaleAlert = hasFemaleOrNominationRequest(lead.notes)
    const flexInfo = detectFlexibleLocationLead(lead)
    const age = calculateAge(lead.birth_date)
    const ageGender = `${lead.gender || '性別未設定'}${age !== null ? ` / ${age}歳` : ''}`

    const recommendedFacilities = recommendedNames
        .map((name) => facilities.find((f) => f.name.trim() === name) || { id: name, name })
    const otherFacilities = facilities.filter((f) => !recommendedSet.has(f.name.trim()))

    const renderCheckboxItem = (f: FacilityRow, prefix: string, isRecommended: boolean) => {
        const cleanName = f.name.trim()
        const checkedAttr = selectedSet.has(cleanName) ? 'checked' : ''
        const feeBadge = formatFacilityFeeLabel(f)
        const inputId = `${prefix}-${escapeHtml(f.id)}`
        return `
        <div class="pool-option" data-pool-name="${escapeHtml(cleanName.toLowerCase())}">
          <input type="checkbox" id="${inputId}" name="locations" value="${escapeHtml(cleanName)}" ${checkedAttr}>
          <label for="${inputId}">
            <span class="pool-name">${escapeHtml(cleanName)}</span>
            <span class="pool-badges">
              ${isRecommended ? '<span class="badge badge-rec">エリア推奨</span>' : ''}
              ${feeBadge ? `<span class="badge badge-fee">${escapeHtml(feeBadge)}</span>` : ''}
            </span>
          </label>
        </div>`
    }

    const recommendedHtml =
        recommendedFacilities.length > 0
            ? recommendedFacilities
                  .map((f, idx) => renderCheckboxItem({ ...f, id: `rec-${idx}` }, 'rec', true))
                  .join('\n')
            : `<p class="empty-note">希望エリア「${escapeHtml(lead.area || '未入力')}」から自動一致するマスタ施設がありません。下の施設マスタ一覧または自由入力から選択してください。</p>`

    const otherHtml = otherFacilities
        .map((f) => renderCheckboxItem(f, 'fac', false))
        .join('\n')

    return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>案件通知前の場所（予定プール）確認・選択 - Swim Partners</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      margin: 0;
      padding: 16px;
      line-height: 1.5;
    }
    .container {
      max-width: 640px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 16px;
      box-shadow: 0 4px 24px rgba(15, 23, 42, 0.08);
      padding: 24px 20px;
    }
    h1 {
      font-size: 1.2rem;
      margin: 0 0 6px 0;
      color: #0f172a;
    }
    .subtitle {
      font-size: 0.85rem;
      color: #475569;
      margin: 0 0 18px 0;
    }
    .alert-box {
      background: #fff1f2;
      border: 1px solid #fecdd3;
      color: #9f1239;
      border-radius: 12px;
      padding: 12px 14px;
      font-size: 0.85rem;
      margin-bottom: 16px;
    }
    .summary-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 18px;
      font-size: 0.875rem;
    }
    .summary-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 5px 0;
      border-bottom: 1px solid #e2e8f0;
    }
    .summary-row:last-child { border-bottom: none; }
    .summary-label {
      font-weight: 700;
      color: #475569;
      min-width: 110px;
    }
    fieldset {
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 14px;
      margin: 0 0 16px 0;
    }
    legend {
      font-weight: 700;
      font-size: 0.9rem;
      padding: 0 6px;
      color: #0f172a;
    }
    .pool-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .pool-scroll {
      max-height: 260px;
      overflow-y: auto;
      padding-right: 4px;
    }
    .pool-option {
      display: flex;
      align-items: center;
      gap: 10px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      min-height: 48px;
      background: #ffffff;
    }
    .pool-option input[type="checkbox"],
    .radio-option input[type="radio"] {
      width: 20px;
      height: 20px;
      accent-color: #0284c7;
      flex-shrink: 0;
      margin: 0;
    }
    .pool-option label,
    .radio-option label {
      flex: 1;
      cursor: pointer;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 0.95rem;
      font-weight: 600;
    }
    .pool-badges {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .badge {
      font-size: 0.72rem;
      padding: 2px 8px;
      border-radius: 999px;
      font-weight: 700;
    }
    .badge-rec { background: #e0f2fe; color: #0369a1; }
    .badge-fee { background: #fef3c7; color: #92400e; }
    .badge-flex { background: #dcfce7; color: #166534; }
    .field-group {
      margin-bottom: 16px;
    }
    .field-label {
      display: block;
      font-weight: 700;
      font-size: 0.875rem;
      margin-bottom: 6px;
      color: #1e293b;
    }
    .text-input {
      width: 100%;
      font: inherit;
      font-size: max(1rem, 16px);
      padding: 11px 12px;
      min-height: 48px;
      border: 1px solid #94a3b8;
      border-radius: 10px;
      background: #ffffff;
    }
    .text-input:focus-visible {
      outline: 3px solid #0284c7;
      outline-offset: 2px;
    }
    .hint {
      font-size: 0.78rem;
      color: #64748b;
      margin-top: 4px;
    }
    .empty-note {
      font-size: 0.82rem;
      color: #64748b;
      margin: 4px 0;
    }
    .match-box {
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 18px;
      font-size: 0.85rem;
      color: #0c4a6e;
    }
    .radio-row {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .radio-option {
      display: flex;
      align-items: center;
      gap: 10px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      min-height: 48px;
    }
    .submit-btn {
      width: 100%;
      min-height: 52px;
      background: #0284c7;
      color: #ffffff;
      font: inherit;
      font-size: 1rem;
      font-weight: 700;
      border: none;
      border-radius: 12px;
      cursor: pointer;
      padding: 12px 16px;
    }
    .submit-btn:hover { background: #0369a1; }
    .submit-btn:focus-visible { outline: 3px solid #0369a1; outline-offset: 2px; }
    .secondary-link {
      display: block;
      text-align: center;
      margin-top: 12px;
      padding: 12px;
      font-size: 0.875rem;
      font-weight: 600;
      color: #475569;
      text-decoration: none;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
    }
    details summary {
      cursor: pointer;
      font-weight: 700;
      font-size: 0.9rem;
      padding: 8px 0;
      color: #0369a1;
    }
  </style>
</head>
<body>
  <main class="container">
    <h1 id="approve-form-title">📍 案件通知前の場所（予定プール）確認・選択</h1>
    <p class="subtitle">コーチへ通知する候補プールを確認・選択してから配信してください（複数選択可）。</p>

    ${
        hasFemaleAlert
            ? `<div class="alert-box" role="alert"><strong>🚨 要確認（女性コーチ・指名希望あり）</strong><br>備考欄に女性コーチまたは指名に関するご要望が含まれています。全体配信ではなく管理画面からの個別直接アサインもご検討ください。</div>`
            : ''
    }

    <section class="summary-card" aria-label="申込案件の概要">
      <div class="summary-row">
        <span class="summary-label">お客様名</span>
        <span><strong>${escapeHtml(lead.name || 'お客様')} 様</strong>（${escapeHtml(ageGender)}）${
        lead.second_student_name
            ? ` ／ 2人目: ${escapeHtml(lead.second_student_name)} 様`
            : ''
    }</span>
      </div>
      <div class="summary-row">
        <span class="summary-label">希望エリア・駅</span>
        <span>
          <strong>${escapeHtml(lead.area || '未指定')}</strong>
          ${
              flexInfo.isFlexible
                  ? `<span class="badge badge-flex">${escapeHtml(
                        flexInfo.isCarAvailable ? '🚗 車移動OK' : '📍 広域・場所相談可'
                    )}</span>`
                  : ''
          }
        </span>
      </div>
      <div class="summary-row">
        <span class="summary-label">希望日時</span>
        <span>
          ① ${escapeHtml(lead.datetime1 || '未定')}
          ${lead.datetime2 ? `<br>② ${escapeHtml(lead.datetime2)}` : ''}
          ${lead.datetime3 ? `<br>③ ${escapeHtml(lead.datetime3)}` : ''}
        </span>
      </div>
      ${
          lead.skill_level
              ? `<div class="summary-row"><span class="summary-label">泳力・目標</span><span>${escapeHtml(lead.skill_level)}</span></div>`
              : ''
      }
      ${
          lead.notes
              ? `<div class="summary-row"><span class="summary-label">備考・ご要望</span><span>${escapeHtml(lead.notes)}</span></div>`
              : ''
      }
    </section>

    <div class="match-box" role="status">
      <strong>📣 現在のエリア合致コーチプレビュー（${matchedCoachNames.length}名）</strong><br>
      ${
          matchedCoachNames.length > 0
              ? escapeHtml(matchedCoachNames.join('、'))
              : '現在条件に合致するコーチが0名です。対応プールを追加選択すると該当地域のコーチにも通知が届きます。'
      }
    </div>

    <form method="POST" action="/api/leads/approve" aria-labelledby="approve-form-title" id="approve-form">
      <input type="hidden" name="leadId" value="${escapeHtml(lead.id)}">

      <fieldset>
        <legend>🎯 希望エリアからの推奨プール候補</legend>
        <div class="pool-list">
          ${recommendedHtml}
        </div>
      </fieldset>

      <fieldset>
        <legend>🏊 全施設マスタから追加選択（${otherFacilities.length}施設）</legend>
        <div class="field-group">
          <label for="pool-filter" class="field-label">施設名で絞り込み</label>
          <input type="search" id="pool-filter" name="poolFilter" class="text-input" placeholder="例: 東京体育館、渋谷、品川..." autocorrect="off" autocapitalize="none" spellcheck="false">
        </div>
        <div class="pool-list pool-scroll" id="other-pool-list">
          ${otherHtml}
        </div>
      </fieldset>

      <div class="field-group">
        <label for="customLocation" class="field-label">自由入力でプールを追加（マスタ未登録施設など・カンマ区切り可）</label>
        <input type="text" id="customLocation" name="customLocation" class="text-input" value="${escapeHtml(
            initialCustomTokens.join(', ')
        )}" placeholder="例: 〇〇市民温水プール">
        <div class="hint">※ 上のチェックボックスで選んだ施設と合わせてコーチへ通知されます。</div>
      </div>

      <div class="field-group">
        <div class="pool-option">
          <input type="checkbox" id="useConsultPlaceholder" name="useConsultPlaceholder" value="true" ${
              initialConsultChecked ? 'checked' : ''
          }>
          <label for="useConsultPlaceholder">
            <span>具体的な施設を固定せず「近隣施設（生徒様と相談の上決定）」として募集する</span>
          </label>
        </div>
      </div>

      <fieldset>
        <legend>⏱ 体験レッスン時間</legend>
        <div class="radio-row">
          <div class="radio-option">
            <input type="radio" id="dur-60" name="durationMinutes" value="60" ${!is90Min ? 'checked' : ''}>
            <label for="dur-60">60分（標準体験レッスン）</label>
          </div>
          <div class="radio-option">
            <input type="radio" id="dur-90" name="durationMinutes" value="90" ${is90Min ? 'checked' : ''}>
            <label for="dur-90">90分体験レッスン希望として募集</label>
          </div>
        </div>
      </fieldset>

      <button type="submit" class="submit-btn" id="submit-approve-btn">
        ✅ 選択した予定プールで承認・コーチへ案件通知する
      </button>

      <a href="/admin/leads?adjust_lead=${encodeURIComponent(lead.id)}" class="secondary-link">
        管理画面（/admin/leads）を開いて詳細編集・直接アサインする
      </a>
    </form>
  </main>
  <script>
    (function () {
      var filterInput = document.getElementById('pool-filter');
      var otherList = document.getElementById('other-pool-list');
      if (filterInput && otherList) {
        filterInput.addEventListener('input', function () {
          var q = (filterInput.value || '').trim().toLowerCase();
          var items = otherList.querySelectorAll('.pool-option');
          for (var i = 0; i < items.length; i++) {
            var name = items[i].getAttribute('data-pool-name') || '';
            var checked = items[i].querySelector('input[type="checkbox"]');
            if (!q || name.indexOf(q) !== -1 || (checked && checked.checked)) {
              items[i].style.display = 'flex';
            } else {
              items[i].style.display = 'none';
            }
          }
        });
      }
      var form = document.getElementById('approve-form');
      var submitBtn = document.getElementById('submit-approve-btn');
      if (form && submitBtn) {
        form.addEventListener('submit', function () {
          submitBtn.disabled = true;
          submitBtn.textContent = 'コーチへ案件通知を配信中...';
        });
      }
    })();
  </script>
</body>
</html>`
}

interface ResultHtmlProps {
    status: 'success' | 'info' | 'error'
    title: string
    message: string
    leadName?: string
    location?: string
    detail?: string
}

function renderResultHtml({ status, title, message, leadName, location, detail }: ResultHtmlProps): string {
    const isSuccess = status === 'success'
    const isInfo = status === 'info'
    const icon = isSuccess ? '✅' : isInfo ? 'ℹ️' : '⚠️'

    return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(title)} - スイムパートナーズ事務局</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background-color: #f8fafc;
      margin: 0;
      padding: 24px;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
      box-sizing: border-box;
    }
    .card {
      background: #ffffff;
      max-width: 500px;
      width: 100%;
      border-radius: 16px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.08);
      padding: 32px 24px;
      text-align: center;
      box-sizing: border-box;
    }
    .icon { font-size: 48px; margin-bottom: 16px; }
    h1 { font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 12px 0; }
    p { font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 20px 0; }
    .info-box {
      background: #f1f5f9;
      border-radius: 12px;
      padding: 16px;
      text-align: left;
      font-size: 13px;
      color: #334155;
      margin-bottom: 24px;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 6px 0;
      border-bottom: 1px solid #e2e8f0;
    }
    .info-row:last-child { border-bottom: none; }
    .info-label { font-weight: 600; color: #64748b; flex-shrink: 0; }
    .btn {
      display: inline-block;
      width: 100%;
      background: #0284c7;
      color: #ffffff;
      text-decoration: none;
      font-weight: 600;
      font-size: 15px;
      padding: 13px 0;
      border-radius: 10px;
      box-sizing: border-box;
    }
    .btn:hover { background: #0369a1; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">${icon}</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${message}</p>

    ${
        leadName || location || detail
            ? `
    <div class="info-box">
      ${leadName ? `<div class="info-row"><span class="info-label">顧客名</span><span>${escapeHtml(leadName)} 様</span></div>` : ''}
      ${location ? `<div class="info-row"><span class="info-label">選定された予定プール</span><span>${escapeHtml(location)}</span></div>` : ''}
      ${detail ? `<div class="info-row"><span class="info-label">配信実績</span><span>${escapeHtml(detail)}</span></div>` : ''}
    </div>`
            : ''
    }

    <a href="/admin/leads" class="btn">体験レッスン管理画面へ</a>
  </div>
</body>
</html>`
}
