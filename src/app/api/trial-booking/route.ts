import { NextResponse } from "next/server";
import https from "https";
import { createAdminClient } from "@/lib/supabase/admin";
import { stopStepReminderForUser } from "@/lib/line-step-reminders";
import { sendGoogleChatMessage } from "@/lib/google-chat";
import { buildTrialBookingApprovalGChatCard } from "@/lib/trial-booking-gchat-card";
import {
  markConversionForUser,
  markConversionForWebSession,
  getLatestAttributionForLineUser,
} from "@/lib/line-tracking-service";
import { appendTrialBookingToSpreadsheet, appendTrialBookingToMasterSpreadsheet } from "@/lib/google-sheets";
import { emailService } from "@/lib/email";
import { lineService } from "@/lib/line";
import { getOfficialLineAccessTokenSync } from "@/lib/line-official-token";
import { dispatchNewLeadToMatchingCoaches } from "@/lib/coach-matching";
import { autoDetectLocationForLead } from "@/lib/location-matcher";
import { sendGA4ConversionEvent } from "@/lib/ga4-measurement-protocol";
import {
  buildGA4AttributionEventParams,
  extractAttributionFromCookieMap,
  mergeAttribution,
  parseCookieHeader,
  parseGaClientId,
  parseGaSessionId,
  parseGoogleAdsClickId,
  sanitizeLandingPage,
  type GA4AttributionData,
} from "@/lib/ga4-attribution";
import { buildStudentNotesFromApplication } from "@/lib/student-notes";
import { TRIAL_REFERRAL_PRICE, TRIAL_REGULAR_PRICE } from "@/lib/constants/pricing";
import { resolveAcquisitionChannel } from "@/lib/ai-search-attribution";
import {
  TRIAL_DATE_UNDECIDED_VALUE,
  isUndecidedDateTime,
} from "@/lib/trial-form-utils";
import {
  syncLineDisplayNameForLead,
  syncLineDisplayNameForStudent,
} from "@/lib/line-display-name-service";
import { buildCustomerScheduleSelectUrl } from "@/lib/proposal-token";
import { createCustomerLineLinkCode } from "@/lib/coach-notification-store";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const payload = await req.json();
    const supabase = createAdminClient();

    let savedLeadId: string | null = null;
    let autoCandidateLocation: string = '';

    const referrer = (payload.referrerName || "").trim();
    const referrerNote = referrer ? `【ご紹介者様】${referrer} 様（お友達紹介キャンペーン対象: 特別価格3,500円）` : "";
    const combinedNotes = [referrerNote, payload.notes].filter(Boolean).join("\n\n") || null;

    // 日程未定フラグおよび第1希望日時の正規化（未定時は全通知・CRMで統一判別できるよう文言を補完）
    const isDateUndecided =
      payload.date1Undecided === true || isUndecidedDateTime(payload.datetime1);
    const resolvedDatetime1 =
      (payload.datetime1 || "").trim() ||
      (isDateUndecided ? TRIAL_DATE_UNDECIDED_VALUE : null);

    // 0. GA4 client_id / session_id / Google広告クリックID / UTM / ランディングページのアトリビューション解決
    const initialLineUserId = (payload.userId || '').trim();
    const skipExternalNotifications =
      process.env.NODE_ENV !== 'production' && process.env.SKIP_EXTERNAL_NOTIFICATIONS === 'true';
    const fromPayloadAttribution: GA4AttributionData = {
      gaClientId: parseGaClientId(
        payload.gaClientId || payload.ga_client_id || payload.clientId || payload.client_id
      ),
      gaSessionId: parseGaSessionId(
        payload.gaSessionId || payload.ga_session_id || payload.sessionId || payload.session_id
      ),
      gclid: parseGoogleAdsClickId(payload.gclid),
      wbraid: parseGoogleAdsClickId(payload.wbraid),
      gbraid: parseGoogleAdsClickId(payload.gbraid),
      utmSource: (payload.utmSource || payload.utm_source || '').trim() || undefined,
      utmMedium: (payload.utmMedium || payload.utm_medium || '').trim() || undefined,
      utmCampaign: (payload.utmCampaign || payload.utm_campaign || '').trim() || undefined,
      utmTerm: (payload.utmTerm || payload.utm_term || '').trim() || undefined,
      utmContent: (payload.utmContent || payload.utm_content || '').trim() || undefined,
      landingPage: sanitizeLandingPage(
        payload.landingPage || payload.landing_page || payload.lp
      ),
    };
    const fromCookieAttribution = extractAttributionFromCookieMap(
      parseCookieHeader(req.headers.get('cookie')),
      process.env.GA4_MEASUREMENT_ID
    );
    const fromLineLogAttribution = initialLineUserId
      ? await getLatestAttributionForLineUser(initialLineUserId).catch(() => ({} as GA4AttributionData))
      : {};

    let resolvedAttribution: GA4AttributionData = mergeAttribution(
      fromPayloadAttribution,
      fromCookieAttribution,
      fromLineLogAttribution
    );

    // AI検索流入・紹介・LIFF・UTMから統一チャネル名を解決
    const resolvedChannelInfo = resolveAcquisitionChannel({
      referrerName: referrer || null,
      explicitChannel: typeof payload.channel === 'string' ? payload.channel : null,
      utmSource: resolvedAttribution.utmSource || null,
      utmMedium: resolvedAttribution.utmMedium || null,
      isLiff: Boolean(initialLineUserId),
    });

    const buildLeadAttributionColumns = (attr: GA4AttributionData) => ({
      ...(attr.gaClientId ? { ga_client_id: attr.gaClientId } : {}),
      ...(attr.gaSessionId ? { ga_session_id: attr.gaSessionId } : {}),
      ...(attr.gclid ? { gclid: attr.gclid } : {}),
      ...(attr.wbraid ? { wbraid: attr.wbraid } : {}),
      ...(attr.gbraid ? { gbraid: attr.gbraid } : {}),
      ...(attr.utmSource ? { utm_source: attr.utmSource } : {}),
      ...(attr.utmMedium ? { utm_medium: attr.utmMedium } : {}),
      ...(attr.utmCampaign ? { utm_campaign: attr.utmCampaign } : {}),
      ...(attr.utmTerm ? { utm_term: attr.utmTerm } : {}),
      ...(attr.utmContent ? { utm_content: attr.utmContent } : {}),
      ...(attr.landingPage ? { landing_page: attr.landingPage } : {}),
      ads_cv_value: referrer ? TRIAL_REFERRAL_PRICE : TRIAL_REGULAR_PRICE,
    });

    const isMissingColumnError = (err: { code?: unknown; message?: unknown } | null | undefined) => {
      const code = String(err?.code || '');
      const msg = String(err?.message || '').toLowerCase();
      return code === 'PGRST204' || code === '42703' || msg.includes('column') || msg.includes('schema cache');
    };

    // 1. Supabaseの leads テーブルへの重複防止付き保存（同一人物の重複登録・連打防止）
    let isDuplicateSubmission = false;
    let leadPersistSucceeded = false;
    try {
      const cleanPhone = (payload.phone || '').replace(/[-\s]/g, '').trim();
      const applicantEmail = (payload.email || '').trim().toLowerCase();
      const applicantLineId = initialLineUserId;

      // 既存リードの検索（未完了または直近24時間以内の同一人物）
      let existingLead: any = null;

      // 1.1 LINE ID で検索
      if (applicantLineId) {
        const { data: leadsByLine } = await supabase
          .from('leads')
          .select('id, status, created_at, name')
          .eq('line_user_id', applicantLineId)
          .order('created_at', { ascending: false })
          .limit(5);

        if (leadsByLine && leadsByLine.length > 0) {
          // 未確定（新規、連絡中、調整中）を最優先、なければ直近のものを取得
          existingLead = leadsByLine.find(l => ['新規', '連絡中', '調整中'].includes(l.status)) || leadsByLine[0];
        }
      }

      // 1.2 メールアドレスで検索
      if (!existingLead && applicantEmail) {
        const { data: leadsByEmail } = await supabase
          .from('leads')
          .select('id, status, created_at, name')
          .ilike('email', applicantEmail)
          .order('created_at', { ascending: false })
          .limit(5);

        if (leadsByEmail && leadsByEmail.length > 0) {
          existingLead = leadsByEmail.find(l => ['新規', '連絡中', '調整中'].includes(l.status)) || leadsByEmail[0];
        }
      }

      // 1.3 電話番号で検索
      if (!existingLead && cleanPhone) {
        const { data: allRecentLeads } = await supabase
          .from('leads')
          .select('id, status, created_at, phone, name')
          .order('created_at', { ascending: false })
          .limit(50);

        if (allRecentLeads) {
          existingLead = allRecentLeads.find(l => {
            const lp = (l.phone || '').replace(/[-\s]/g, '').trim();
            return lp && (lp === cleanPhone || lp.endsWith(cleanPhone) || cleanPhone.endsWith(lp));
          });
        }
      }

      // 顧客の希望エリア（最寄駅）からレッスン候補プールを自動選定
      autoCandidateLocation = await autoDetectLocationForLead(supabase, payload.station || payload.area);

      const leadDataToSave = {
        name: payload.name || '未入力',
        full_name_kana: payload.kana || null,
        birth_date: payload.dob || null,
        gender: payload.gender || null,
        second_student_name: payload.name2 || null,
        second_student_kana: payload.kana2 || null,
        second_student_birth_date: payload.dob2 || null,
        second_student_gender: payload.gender2 || null,
        email: payload.email ? payload.email.trim() : null,
        phone: payload.phone ? payload.phone.trim() : null,
        area: payload.station || null,
        lesson_location: autoCandidateLocation,
        datetime1: resolvedDatetime1,
        datetime2: payload.datetime2 || null,
        datetime3: payload.datetime3 || null,
        available_times: payload.availableTimes || null,
        skill_level: payload.skillLevel || null,
        frequency: payload.frequency || null,
        notes: combinedNotes,
        line_user_id: payload.userId || null,
      };
      const attributionColumns = buildLeadAttributionColumns(resolvedAttribution);

      // 直近の二重送信判定（同一人物が120秒以内に送信したか）
      const nowMs = Date.now();
      const existingCreatedAtMs = existingLead ? new Date(existingLead.created_at).getTime() : 0;
      const isRapidResubmission = existingLead && (nowMs - existingCreatedAtMs < 120 * 1000);

      // 未完了（新規/連絡中/調整中）のリードが存在する場合、または120秒以内の連打の場合は既存レコードをUPDATE
      if (existingLead && (['新規', '連絡中', '調整中'].includes(existingLead.status) || isRapidResubmission)) {
        savedLeadId = existingLead.id;
        isDuplicateSubmission = isRapidResubmission;
        console.log(`[Trial Booking] Found existing active/recent lead (${existingLead.id}, rapid=${isRapidResubmission}). Updating instead of creating duplicate.`);

        let { error: updateLeadErr } = await supabase
          .from('leads')
          .update({
            ...leadDataToSave,
            ...attributionColumns,
          })
          .eq('id', existingLead.id);

        if (updateLeadErr && Object.keys(attributionColumns).length > 0 && isMissingColumnError(updateLeadErr)) {
          console.warn('[Trial Booking] Attribution columns not yet migrated on leads; retrying update without them.');
          const retryRes = await supabase
            .from('leads')
            .update({
              ...leadDataToSave,
            })
            .eq('id', existingLead.id);
          updateLeadErr = retryRes.error;
        }

        if (updateLeadErr) {
          console.error('[Trial Booking] Failed to update existing lead:', updateLeadErr);
        } else {
          leadPersistSucceeded = true;
        }
      } else {
        // 新規作成
        let { data: newLead, error: leadError } = await supabase
          .from('leads')
          .insert({
            ...leadDataToSave,
            ...attributionColumns,
            status: '新規',
            created_at: new Date().toISOString()
          })
          .select()
          .maybeSingle();

        if (leadError && Object.keys(attributionColumns).length > 0 && isMissingColumnError(leadError)) {
          console.warn('[Trial Booking] Attribution columns not yet migrated on leads; retrying insert without them.');
          const retryRes = await supabase
            .from('leads')
            .insert({
              ...leadDataToSave,
              status: '新規',
              created_at: new Date().toISOString()
            })
            .select()
            .maybeSingle();
          newLead = retryRes.data;
          leadError = retryRes.error;
        }

        if (leadError) {
          console.error('[Trial Booking] Failed to save lead to DB:', leadError);
        } else {
          savedLeadId = newLead?.id || null;
          leadPersistSucceeded = Boolean(newLead?.id);
          console.log('[Trial Booking] Lead successfully saved to DB:', newLead?.id);
        }
      }
    } catch (dbErr) {
      console.error('[Trial Booking] Exception saving lead to DB:', dbErr);
    }

    if (!leadPersistSucceeded) {
      console.error('[Trial Booking] Aborting request because lead persistence failed.', {
        savedLeadId,
        hasEmail: Boolean(payload.email),
        hasLineUserId: Boolean(initialLineUserId),
      });
      return NextResponse.json(
        { error: "お申し込み情報の保存に失敗しました。お手数ですが時間をおいて再度お試しください。" },
        { status: 500 }
      );
    }

    // 2. students テーブルとの連動（status: 'applied' へ更新または作成）
    let targetStudent: any = null;
    let prevStudentSnapshot: {
      name?: string | null;
      lineUserId?: string | null;
      status?: string | null;
      coachId?: string | null;
    } | null = null;
    try {

      // 2.1. LINE ID での既存生徒検索（複数レコード存在時も最新かつfriend_only優先で取得）
      if (payload.userId) {
        const { data: studentsByLine } = await supabase
          .from('students')
          .select('id, status, full_name, contact_email, contact_phone, line_user_id, coach_id, notes')
          .eq('line_user_id', payload.userId)
          .order('created_at', { ascending: false });

        if (studentsByLine && studentsByLine.length > 0) {
          targetStudent = studentsByLine.find(s => s.status === 'friend_only') || studentsByLine[0];
        }
      }

      // 2.2. LINE IDで見つからない場合、メールアドレスで検索
      if (!targetStudent && payload.email) {
        const { data: studentsByEmail } = await supabase
          .from('students')
          .select('id, status, full_name, contact_email, contact_phone, line_user_id, coach_id, notes')
          .ilike('contact_email', payload.email.trim())
          .order('created_at', { ascending: false });

        if (studentsByEmail && studentsByEmail.length > 0) {
          targetStudent = studentsByEmail[0];
        }
      }

      // 2.3. メールアドレスでも見つからない場合、電話番号で検索
      if (!targetStudent && payload.phone) {
        const cleanPhone = payload.phone.replace(/[-]/g, '').trim();
        const { data: studentsByPhone } = await supabase
          .from('students')
          .select('id, status, full_name, contact_email, contact_phone, line_user_id, coach_id, notes')
          .order('created_at', { ascending: false });

        if (studentsByPhone && studentsByPhone.length > 0) {
          targetStudent = studentsByPhone.find(s => {
            const sp = (s.contact_phone || '').replace(/[-]/g, '').trim();
            return sp && (sp === cleanPhone || sp.endsWith(cleanPhone) || cleanPhone.endsWith(sp));
          });
        }
      }

      // 2.4. 名前（スペース除去一致）での未申込LINE友だち/問い合わせ顧客照合（Webブラウザ経由申込時のLINE ID引き継ぎ用）
      const applicantNameRaw = (payload.name || '').trim();
      if (!targetStudent && applicantNameRaw) {
        const cleanApplicantName = applicantNameRaw.replace(/[\s　]+/g, '').trim();
        const cleanApplicantEmail = (payload.email || '').trim().toLowerCase();
        if (cleanApplicantName) {
          const { data: lineLeadStudents } = await supabase
            .from('students')
            .select('id, status, full_name, contact_email, contact_phone, line_user_id, coach_id, notes')
            .in('status', ['friend_only', 'inquired'])
            .not('line_user_id', 'is', null)
            .order('created_at', { ascending: false })
            .limit(500);

          if (lineLeadStudents && lineLeadStudents.length > 0) {
            targetStudent = lineLeadStudents.find(s => {
              const cleanStdName = (s.full_name || '').replace(/[\s　]+/g, '').trim();
              const emailMatchesOrEmpty = !s.contact_email || !cleanApplicantEmail || s.contact_email.trim().toLowerCase() === cleanApplicantEmail;
              return cleanStdName && cleanStdName === cleanApplicantName && emailMatchesOrEmpty;
            });
          }
        }
      }

      const applicantName = (payload.name || '').trim();
      const applicantKana = (payload.kana || '').trim();

      if (targetStudent) {
        prevStudentSnapshot = {
          name: targetStudent.full_name,
          lineUserId: targetStudent.line_user_id,
          status: targetStudent.status,
          coachId: targetStudent.coach_id ?? null,
        };

        // 既存生徒が存在する場合、氏名や連絡先、ステータスを確実に更新
        const updateData: any = {
          status: 'applied',
        };

        // 申し込み氏名を最優先で顧客名に反映（空でなければ上書き）
        if (applicantName) {
          updateData.full_name = applicantName;
        }
        if (applicantKana) {
          updateData.full_name_kana = applicantKana;
        }
        if (payload.email) updateData.contact_email = payload.email.trim();
        if (payload.phone) updateData.contact_phone = payload.phone.trim();
        if (payload.dob) updateData.birth_date = payload.dob;
        if (payload.gender) updateData.gender = payload.gender;
        if (payload.name2) updateData.second_student_name = payload.name2.trim();
        if (payload.kana2) updateData.second_student_name_kana = payload.kana2.trim();
        if (payload.dob2) updateData.second_student_birth_date = payload.dob2;
        if (payload.gender2) updateData.second_student_gender = payload.gender2;
        if (payload.userId) updateData.line_user_id = payload.userId;
        // 「公式LINE友だち追加（未申込）」を削除し、目標などの申込情報を反映
        updateData.notes = buildStudentNotesFromApplication(targetStudent.notes, {
          skillLevel: payload.skillLevel,
          area: payload.station || payload.area,
          frequency: payload.frequency,
          availableTimes: payload.availableTimes,
          notes: combinedNotes,
        });

        const { error: updateErr } = await supabase
          .from('students')
          .update(updateData)
          .eq('id', targetStudent.id);

        if (updateErr) {
          console.error('[Trial Booking] Failed to update existing student:', updateErr);
        } else {
          console.log(`[Trial Booking] Successfully updated student (${targetStudent.id}) name to "${applicantName || targetStudent.full_name}"`);
          // Webブラウザ経由等で payload.userId が空の場合、既存生徒側の line_user_id をリードへも補完する
          if (!payload.userId && targetStudent.line_user_id && savedLeadId) {
            await supabase
              .from('leads')
              .update({ line_user_id: targetStudent.line_user_id })
              .eq('id', savedLeadId);
          }
        }
      } else {
        // 新規作成
        const { data: newStudentData, error: insertErr } = await supabase
          .from('students')
          .insert({
            full_name: applicantName || '未入力',
            full_name_kana: applicantKana || null,
            line_user_id: payload.userId || null,
            contact_email: payload.email ? payload.email.trim() : null,
            contact_phone: payload.phone ? payload.phone.trim() : null,
            birth_date: payload.dob || null,
            gender: payload.gender || null,
            second_student_name: payload.name2 ? payload.name2.trim() : null,
            second_student_name_kana: payload.kana2 ? payload.kana2.trim() : null,
            second_student_birth_date: payload.dob2 || null,
            second_student_gender: payload.gender2 || null,
            notes: buildStudentNotesFromApplication(null, {
              skillLevel: payload.skillLevel,
              area: payload.station || payload.area,
              frequency: payload.frequency,
              availableTimes: payload.availableTimes,
              notes: combinedNotes,
            }),
            status: 'applied',
            created_at: new Date().toISOString()
          })
          .select('id')
          .single();

        if (insertErr) {
          console.error('[Trial Booking] Failed to insert student record:', insertErr);
        } else {
          targetStudent = newStudentData;
          console.log(`[Trial Booking] Registered new student record for "${applicantName}" (${newStudentData?.id})`);
        }
      }

      // 2.4. counseling_sheets テーブルへ泳力・お悩み・目標を保存
      const finalStudentId = targetStudent?.id;
      if (finalStudentId && payload.skillLevel) {
        try {
          const { error: csError } = await supabase
            .from('counseling_sheets')
            .insert({
              student_id: finalStudentId,
              goals: payload.skillLevel,
              swimming_experience: null,
              health_conditions: null,
              created_at: new Date().toISOString()
            });

          if (csError) {
            console.error('[Trial Booking] Failed to save counseling sheet:', csError);
          } else {
            console.log(`[Trial Booking] Saved counseling sheet for student: ${finalStudentId}`);
          }
        } catch (csEx) {
          console.error('[Trial Booking] Exception saving counseling sheet:', csEx);
        }
      }
    } catch (studentErr) {
      console.error('[Trial Booking] Exception updating student record:', studentErr);
    }

    // 3. 公式LINEステップ配信を停止（申込済ステータスへ移行＆表示名を申込氏名に更新）
    // ※ payload.userId が空でも、紐付けられた既存生徒に line_user_id があれば補完利用
    const effectiveLineUserId = payload.userId || targetStudent?.line_user_id || null;
    if (effectiveLineUserId && effectiveLineUserId !== initialLineUserId) {
      try {
        const matchedLineAttr = await getLatestAttributionForLineUser(effectiveLineUserId);
        const enriched = mergeAttribution(resolvedAttribution, matchedLineAttr);
        resolvedAttribution = enriched;
        if (savedLeadId) {
          const backfillCols = buildLeadAttributionColumns(resolvedAttribution);
          if (Object.keys(backfillCols).length > 0) {
            const { error: backfillErr } = await supabase
              .from('leads')
              .update(backfillCols)
              .eq('id', savedLeadId);
            if (backfillErr && !isMissingColumnError(backfillErr)) {
              console.warn('[Trial Booking] Failed to backfill attribution on lead:', backfillErr);
            }
          }
        }
      } catch (attrErr) {
        console.warn('[Trial Booking] Failed to enrich attribution from matched line user:', attrErr);
      }
    }
    const customerSelectUrl = savedLeadId
      ? buildCustomerScheduleSelectUrl(String(savedLeadId), 1)
      : null;

    let lineLinkUrl: string | null = null;
    if (!effectiveLineUserId && savedLeadId) {
      try {
        const linkRes = await createCustomerLineLinkCode({
          leadId: String(savedLeadId),
          studentId: targetStudent?.id ? String(targetStudent.id) : null,
          customerName: (payload.name || '').trim() || null,
        });
        lineLinkUrl = linkRes?.lineDeepLinkUrl || null;
      } catch (linkErr) {
        console.warn('[Trial Booking] Failed to generate customer LINE link code:', linkErr);
      }
    }

    // DB保存完了後の外部連携・通知処理を並列実行（個別失敗や遅延で他通知やAPI応答が止まらないよう保護）
    await Promise.allSettled([
      // 3.1〜3.3. 公式LINEステップ配信停止・表示名変更・CV記録・受付カード送信
      (async () => {
        if (effectiveLineUserId && !skipExternalNotifications) {
          try {
            await stopStepReminderForUser(effectiveLineUserId, 'applied', payload.name || undefined);
          } catch (stepErr) {
            console.error('[Trial Booking] Failed to stop step reminder:', stepErr);
          }

          // 3.1.5 公式LINE（@607ekntf）友だち表示名変更リストの生成（非ブロッキング）
          try {
            const confirmedApplicantName = (payload.name || '').trim();
            if (targetStudent?.id) {
              await syncLineDisplayNameForStudent({
                studentId: targetStudent.id,
                leadId: savedLeadId,
                prev: prevStudentSnapshot,
                next: {
                  name: confirmedApplicantName || targetStudent.full_name,
                  lineUserId: effectiveLineUserId,
                  status: 'applied',
                  coachId: prevStudentSnapshot?.coachId ?? null,
                },
                explicitNameConfirmed: Boolean(confirmedApplicantName),
                dedupeAgainstLatestCompleted: true,
              });
            } else if (savedLeadId) {
              await syncLineDisplayNameForLead({
                leadId: savedLeadId,
                prev: null,
                next: {
                  name: confirmedApplicantName,
                  lineUserId: effectiveLineUserId,
                  status: '新規',
                  coachId: null,
                },
                explicitNameConfirmed: Boolean(confirmedApplicantName),
                dedupeAgainstLatestCompleted: true,
              });
            }
          } catch (displayNameErr) {
            console.error('[Trial Booking] Failed to enqueue display name task:', displayNameErr);
          }

          // 3.2. トラッキングログのコンバージョン（CV）更新＆タグ付与（trial_applied）
          try {
            await markConversionForUser(effectiveLineUserId, undefined, referrer);
          } catch (convErr) {
            console.error('[Trial Booking] Failed to mark tracking conversion:', convErr);
          }

          // 3.3. 公式LINEへ申し込み受付完了メッセージを直接送信（導入テキスト＋Flexカード）
          try {
            const applicantName = (payload.name || 'お客様').trim();
            const token = getOfficialLineAccessTokenSync() || undefined;

            const { buildTrialReceptionLineMessages } = await import('@/lib/line-trial-reception-card');
            const { messages: lineMessages, historyText } = buildTrialReceptionLineMessages({
              customerName: applicantName,
              datetime1: resolvedDatetime1,
              datetime2: payload.datetime2 || null,
              datetime3: payload.datetime3 || null,
              station: payload.station || null,
              secondStudentName: payload.name2 || null,
              customerSelectUrl,
            });

            const lineSent = await lineService.pushMessages(effectiveLineUserId, lineMessages, token);
            if (lineSent) {
              console.log(`[Trial Booking] Successfully sent reception LINE card messages to user: ${effectiveLineUserId}`);
              try {
                const { recordLineChatMessage } = await import('@/lib/line-chat-service');
                await recordLineChatMessage({
                  lineUserId: effectiveLineUserId,
                  studentId: targetStudent?.id || null,
                  displayName: applicantName,
                  direction: 'outbound',
                  senderType: 'system_auto',
                  messageType: 'direct_chat',
                  messageText: historyText,
                  senderLabel: '体験申込受付',
                  status: 'sent',
                  metadata: {
                    lead_id: savedLeadId,
                    source: 'trial_reception_card',
                  },
                });
              } catch (chatLogErr) {
                console.error('[Trial Booking] Failed to record reception LINE message to chat history:', chatLogErr);
              }
            } else {
              console.error(`[Trial Booking] Failed to send reception LINE card messages to user: ${effectiveLineUserId}`);
            }
          } catch (lineErr) {
            console.error('[Trial Booking] Exception sending reception LINE message:', lineErr);
          }
        } else if (!effectiveLineUserId && payload.webSessionId) {
          // 非LIFF一般Webブラウザからの体験申込完了を line_access_logs へ反映
          try {
            await markConversionForWebSession(String(payload.webSessionId), targetStudent?.id);
          } catch (webConvErr) {
            console.warn('[Trial Booking] Failed to mark web session conversion:', webConvErr);
          }
        }
      })(),

      // 4. 管理者・事務局へGoogle Chat通知（承認・調整メニュー付き）
      // 4.2. コーチへの即時自動配信は停止し、事務局による事前確認・承認フロー（Google Chat上のリンク or 管理画面）へ移行
      // ※ 事務局のワンクリック承認または管理画面での承認時に dispatchNewLeadToMatchingCoaches が実行されます
      (async () => {
        try {
          let gchatWebhookUrl: string | null = null;

          // 4.0. 管理画面で明示的に登録・特定された承認通知先Webhook（lead_approval_webhook_id）を最優先
          const { data: approvalConfig } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_approval_webhook_id')
            .maybeSingle();

          if (approvalConfig?.value) {
            const { data: targetWebhook } = await supabase
              .from('google_chat_webhooks')
              .select('webhook_url')
              .eq('id', approvalConfig.value)
              .maybeSingle();

            if (targetWebhook?.webhook_url) {
              gchatWebhookUrl = targetWebhook.webhook_url;
            }
          }

          // 4.1. フォールバック（email_triggers または 公式ラインスペース名、環境変数）
          if (!gchatWebhookUrl) {
            const { data: adminTrigger } = await supabase
              .from('email_triggers')
              .select('google_chat_webhook_url, google_chat_enabled')
              .eq('id', 'line_schedule_detected')
              .maybeSingle();

            if (adminTrigger && adminTrigger.google_chat_enabled !== false && adminTrigger.google_chat_webhook_url) {
              gchatWebhookUrl = adminTrigger.google_chat_webhook_url;
            }
          }

          if (!gchatWebhookUrl) {
            const { data: defaultWebhook } = await supabase
              .from('google_chat_webhooks')
              .select('webhook_url')
              .or('space_name.ilike.%公式ライン%,space_name.ilike.%日程調整%')
              .eq('active', true)
              .limit(1)
              .maybeSingle();

            if (defaultWebhook?.webhook_url) {
              gchatWebhookUrl = defaultWebhook.webhook_url;
            }
          }

          if (!gchatWebhookUrl) {
            gchatWebhookUrl = process.env.GOOGLE_CHAT_WEBHOOK_URL || null;
          }

          if (gchatWebhookUrl && !isDuplicateSubmission && !skipExternalNotifications) {
            const siteUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').trim().replace(/\/$/, '');
            const adjustUrl = savedLeadId ? `${siteUrl}/admin/leads?adjust_lead=${savedLeadId}` : `${siteUrl}/admin/leads`;
            const approveUrl = savedLeadId ? `${siteUrl}/api/leads/approve?id=${savedLeadId}` : '';
            const proposeBroadcastUrl = savedLeadId ? `${siteUrl}/admin/leads?propose_broadcast=${savedLeadId}` : '';

            // 年齢の算出
            let ageText = '未入力';
            if (payload.dob) {
              const birthDate = new Date(payload.dob);
              if (!isNaN(birthDate.getTime())) {
                const today = new Date();
                let calcAge = today.getFullYear() - birthDate.getFullYear();
                const m = today.getMonth() - birthDate.getMonth();
                if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) calcAge--;
                ageText = `${calcAge}歳 (${payload.dob})`;
              } else {
                ageText = payload.dob;
              }
            }

            // 2人目生徒の年齢
            let ageText2 = '';
            if (payload.dob2) {
              const birthDate2 = new Date(payload.dob2);
              if (!isNaN(birthDate2.getTime())) {
                const today = new Date();
                let calcAge2 = today.getFullYear() - birthDate2.getFullYear();
                const m2 = today.getMonth() - birthDate2.getMonth();
                if (m2 < 0 || (m2 === 0 && today.getDate() < birthDate2.getDate())) calcAge2--;
                ageText2 = `${calcAge2}歳`;
              }
            }

            // 備考・ご要望（女性コーチ希望などの特定要件は Card v2 側で自動アラート化）
            const notesContent = combinedNotes || payload.notes || '特になし';

            // 1枚完結の Card v2（ボックスUI）のみを送信し、長文テキストとの二重送信を解消
            const cardsV2 = buildTrialBookingApprovalGChatCard({
              leadId: savedLeadId,
              customerName: payload.name || '未入力',
              customerKana: payload.kana || null,
              gender: payload.gender || null,
              ageText,
              referrer: referrer || null,
              phone: payload.phone || null,
              email: payload.email || null,
              secondStudentName: payload.name2 || null,
              secondStudentGender: payload.gender2 || null,
              secondStudentAgeText: ageText2 || payload.dob2 || null,
              station: payload.station || null,
              autoCandidateLocation: autoCandidateLocation || null,
              datetime1: resolvedDatetime1,
              datetime2: payload.datetime2 || null,
              datetime3: payload.datetime3 || null,
              availableTimes: payload.availableTimes || null,
              frequency: payload.frequency || null,
              skillLevel: payload.skillLevel || null,
              notes: notesContent,
              approveUrl: approveUrl || null,
              proposeBroadcastUrl: proposeBroadcastUrl || null,
              adjustUrl,
              source: resolvedChannelInfo.isAiSearch
                ? `🤖 ${resolvedChannelInfo.channel}（Web体験予約フォーム）`
                : (payload.source || null),
              isLineLinked: Boolean(effectiveLineUserId),
            });

            await sendGoogleChatMessage(gchatWebhookUrl, undefined, undefined, cardsV2);
          }
        } catch (chatErr) {
          console.error('[Trial Booking] Failed to send Google Chat notification:', chatErr);
        }
      })(),

      // 5. Make Webhook へ転送（既存連携を完全維持・8000msタイムアウト保護）
      (async () => {
        const webhookUrl = process.env.NEXT_PUBLIC_MAKE_WEBHOOK_URL;
        if (webhookUrl && !skipExternalNotifications) {
          try {
            const cleanPayload = Object.fromEntries(
              Object.entries(payload)
                .map(([key, value]) => {
                  if (typeof value === "string") {
                    let sanitized = value
                      .replace(/\\/g, "\\\\")
                      .replace(/"/g, "\\\"")
                      .replace(/\n/g, "\\n")
                      .replace(/\r/g, "")
                      .replace(/\t/g, "\\t");
                      
                    sanitized = sanitized.replace(/[\x00-\x1F\x7F]/g, "");
                    return [key, sanitized];
                  }
                  return [key, value];
                })
                .filter(([_, value]) => value !== "" && value !== null)
            );

            const urlObj = new URL(webhookUrl);
            const postData = JSON.stringify(cleanPayload);

            await new Promise<void>((resolve) => {
              let settled = false;
              const finish = () => {
                if (!settled) {
                  settled = true;
                  resolve();
                }
              };

              const makeReq = https.request({
                hostname: urlObj.hostname,
                port: urlObj.port || 443,
                path: urlObj.pathname + urlObj.search,
                method: "POST",
                timeout: 8000,
                headers: {
                  "Content-Type": "application/json",
                  "Content-Length": Buffer.byteLength(postData)
                }
              }, (res) => {
                let responseBody = "";
                res.on("data", (chunk) => { responseBody += chunk; });
                res.on("end", () => {
                  if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
                    finish();
                  } else {
                    console.error(`Make Webhook Error (${res.statusCode}):`, responseBody);
                    finish();
                  }
                });
              });

              makeReq.on("timeout", () => {
                console.error("Make Webhook Timeout (8000ms)");
                makeReq.destroy();
                finish();
              });

              makeReq.on("error", (e) => {
                console.error("Make Webhook Connection Error:", e);
                finish();
              });

              makeReq.write(postData);
              makeReq.end();
            });
          } catch (webhookError) {
            console.error("Make Webhook Fetch Error:", webhookError);
          }
        }
      })(),

      // 6. Googleスプレッドシート（分析用ファネルシート＆マスターシート）への自動追記
      (async () => {
        if (!skipExternalNotifications) {
          try {
            await appendTrialBookingToSpreadsheet({
              customerName: payload.name || '未入力',
              channel: referrer ? 'ご紹介' : (resolvedChannelInfo.channel || 'WEB申込'),
              searchIntent: payload.notes || '',
              targetCategory: payload.gender || '未選択',
              concernPurpose: payload.skillLevel || '',
              preferredArea: payload.station || '',
              trialStatus: '申込済',
              trialDate: resolvedDatetime1 || '',
              enrollmentStatus: '検討中',
              notes: combinedNotes || '',
            });
          } catch (sheetErr) {
            console.warn('[Trial Booking] Google Sheets append failed (non-blocking):', sheetErr);
          }

          // 6.2. 申し込みマスターシート（Make移行先スプレッドシート）への直接自動追記
          try {
            await appendTrialBookingToMasterSpreadsheet({
              conversionDateTime: new Date().toISOString(),
              name: payload.name || '',
              kana: payload.kana || '',
              birthDate: payload.dob || '',
              name2: payload.name2 || '',
              kana2: payload.kana2 || '',
              birthDate2: payload.dob2 || '',
              station: payload.station || '',
              date1: isDateUndecided
                ? TRIAL_DATE_UNDECIDED_VALUE
                : (payload.date1 || (resolvedDatetime1 ? resolvedDatetime1.split(' ')[0] : '')),
              time1Start: isDateUndecided ? '' : (payload.time1Start || ''),
              time1End: isDateUndecided ? '' : (payload.time1End || ''),
              date2: payload.date2 || (payload.datetime2 ? payload.datetime2.split(' ')[0] : ''),
              time2Start: payload.time2Start || '',
              time2End: payload.time2End || '',
              date3: payload.date3 || (payload.datetime3 ? payload.datetime3.split(' ')[0] : ''),
              time3Start: payload.time3Start || '',
              time3End: payload.time3End || '',
              skillLevel: payload.skillLevel || '',
              notes: combinedNotes || '',
              frequency: payload.frequency || '',
              availableTimes: payload.availableTimes || '',
              email: payload.email || '',
              phone: payload.phone || '',
              transactionId: payload.userId || '',
            });
          } catch (masterSheetErr) {
            console.warn('[Trial Booking] Master Booking Spreadsheet append failed (non-blocking):', masterSheetErr);
          }
        }
      })(),

      // 7. 顧客への自動返信メール（reception_completed）送信
      (async () => {
        if (payload.email && !skipExternalNotifications) {
          try {
            const formattedName = payload.name2 ? `${payload.name}・${payload.name2}` : (payload.name || 'お客様');
            const effectiveLineJoinUrl = lineLinkUrl || 'https://lin.ee/qBxQj0v';
            const footerBlocks: string[] = [];
            if (!effectiveLineUserId) {
              footerBlocks.push(
                '【重要】公式LINEとの申込連携のお願い（1タップで完了）\n' +
                '体験レッスンの日程調整や担当コーチ決定のご案内は、公式LINEにて迅速にお届けしております。\n' +
                '下記リンクを開き、自動入力される連携メッセージをそのまま1回送信してください。\n' +
                '▼ 公式LINEと申込を連携する\n' +
                effectiveLineJoinUrl
              );
            }
            if (customerSelectUrl) {
              footerBlocks.push(
                '▼ ご希望条件の追記・進行状況の確認はこちら（ログイン不要）\n' +
                customerSelectUrl
              );
            }

            await emailService.sendTriggerEmail('reception_completed', payload.email, {
              name: formattedName,
              email: payload.email,
              phone: payload.phone || '',
              area: payload.station || '',
              datetime1: resolvedDatetime1 || '',
              datetime2: payload.datetime2 || '',
              datetime3: payload.datetime3 || '',
              第一希望: resolvedDatetime1 || '未指定',
              第二希望: payload.datetime2 || '未指定',
              第三希望: payload.datetime3 || '未指定',
              skill_level: payload.skillLevel || '',
              notes: combinedNotes || '',
              schedule_select_url: customerSelectUrl || '',
              line_link_url: effectiveLineJoinUrl,
              guide_url: `${(process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').replace(/\/$/, '')}/for-firsttime`,
            }, undefined, {
              forceEmail: true,
              ...(footerBlocks.length > 0
                ? {
                    appendFooterIfMissing: {
                      marker: customerSelectUrl ? '/trial/select' : 'oaMessage',
                      text:
                        '━━━━━━━━━━━━━━━━━━\n' +
                        footerBlocks.join('\n\n') +
                        '\n━━━━━━━━━━━━━━━━━━',
                    },
                  }
                : {}),
            });
            console.log(`[Trial Booking] Successfully sent reception_completed email to: ${payload.email}`);
          } catch (emailErr) {
            console.error('[Trial Booking] Failed to send reception email to customer:', emailErr);
          }
        }
      })(),

      // 8. GA4 Measurement Protocol へのコンバージョン送信（非ブロッキング・既存の送信条件を維持）
      (async () => {
        if (!skipExternalNotifications) {
          try {
            const reservationId = savedLeadId ? String(savedLeadId) : `temp-${Date.now()}`;
            const attributionParams = buildGA4AttributionEventParams(resolvedAttribution, {
              fallbackPath: '/trial',
            });
            await sendGA4ConversionEvent({
              eventName: 'reserve_complete',
              clientId: resolvedAttribution.gaClientId || `crm-${reservationId}`,
              sessionId: resolvedAttribution.gaSessionId,
              userId: payload.userId || undefined,
              debugMode: payload.debugMode === true || payload.debug_mode === true,
              params: {
                engagement_time_msec: 100,
                reservation_id: reservationId,
                event_category: 'booking',
                event_label: 'trial_lesson',
                currency: 'JPY',
                value: referrer ? TRIAL_REFERRAL_PRICE : TRIAL_REGULAR_PRICE,
                booking_source: payload.source || 'LINE/LIFF体験予約フォーム',
                acquisition_channel: resolvedChannelInfo.channel,
                ai_search_provider: resolvedChannelInfo.aiProvider || undefined,
                lesson_area: payload.station || '',
                date_undecided: isDateUndecided,
                ...attributionParams,
              },
            });
          } catch (ga4Err) {
            console.warn('[Trial Booking] GA4 Measurement Protocol failed (non-blocking):', ga4Err);
          }
        }
      })(),
    ]);

    return NextResponse.json({
      success: true,
      leadId: savedLeadId,
      lineLinkUrl,
      customerSelectUrl,
    });
  } catch (error) {
    console.error("API Route Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
