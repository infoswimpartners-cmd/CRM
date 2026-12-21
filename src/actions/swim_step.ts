'use server';

import { stripe } from '@/lib/stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { SWIM_STEP_PLANS, SWIM_STEP_SLOTS_DEF } from '@/types/swim_step';
import type { 
  SwimStepSlotSelection, 
  SwimStepBookingPayload 
} from '@/types/swim_step';
import {
  SWIM_STEP_SCHEDULES_CONFIG_KEY,
  filterUpcomingSwimStepSchedules,
  isPastSwimStepDate,
  parseSwimStepSchedulesConfig,
  type SwimStepScheduleOption,
} from '@/lib/swim-step-schedule';

/**
 * 規定定数 SWIM_STEP_SLOTS_DEF を UI 共通の開催日程形式へ変換する
 */
function buildFallbackSchedulesFromDef(): SwimStepScheduleOption[] {
  return SWIM_STEP_SLOTS_DEF.map((sess) => ({
    sessionNumber: sess.sessionNumber,
    date: sess.date,
    dateLabel: sess.dateLabel,
    slots: sess.classes.map((cls) => ({
      classType: cls.type,
      timeRange:
        cls.type === 'water_familiarity' ? '17:00〜17:50' : '18:00〜18:50',
      className:
        cls.type === 'water_familiarity'
          ? '水慣れ〜キック基礎'
          : 'クロール息継ぎ・25m挑戦',
      description:
        cls.type === 'water_familiarity'
          ? '水が苦手、顔つけや潜り・バタ足の基礎を楽しく習得'
          : '息継ぎのコツを掴み、25m完泳を目指すステップアップ',
      capacity: cls.capacity,
    })),
  }));
}

/**
 * app_configs（swim_step_schedules_v1）優先で今後の開催日程のみを取得する
 */
async function fetchActiveSwimStepSchedules(): Promise<SwimStepScheduleOption[]> {
  let rawSchedules: SwimStepScheduleOption[] | null = null;
  try {
    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from('app_configs')
      .select('value')
      .eq('key', SWIM_STEP_SCHEDULES_CONFIG_KEY)
      .maybeSingle();

    if (!error && data?.value) {
      rawSchedules = parseSwimStepSchedulesConfig(String(data.value));
    }
  } catch (err) {
    console.warn('[SwimStep] Schedule config fetch warning:', err);
  }

  const baseSchedules = rawSchedules ?? buildFallbackSchedulesFromDef();
  return filterUpcomingSwimStepSchedules(baseSchedules);
}

/**
 * スイムステップ各日程・クラス枠の定員マップを構築
 */
function buildSwimStepCapacitiesMap(): Record<string, number> {
  const capacities: Record<string, number> = {};
  for (const sess of SWIM_STEP_SLOTS_DEF) {
    for (const cls of sess.classes) {
      capacities[`${sess.sessionNumber}_${cls.type}`] = cls.capacity;
    }
  }
  return capacities;
}

/**
 * 決済完了済み（未キャンセル）予約の枠別カウントを取得
 */
async function fetchPaidSwimStepSlotCounts(): Promise<{
  slotCounts: Record<string, number>;
  dbReadable: boolean;
}> {
  const slotCounts: Record<string, number> = {};
  try {
    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from('swim_step_bookings')
      .select('selected_slots, status')
      .eq('payment_status', 'paid');

    if (error || !data) {
      if (error) {
        console.warn('[SwimStep] Slot availability fetch warning:', error.message);
      }
      return { slotCounts, dbReadable: false };
    }

    for (const row of data) {
      if (row.status === 'cancelled') continue;
      if (Array.isArray(row.selected_slots)) {
        for (const slot of row.selected_slots as SwimStepSlotSelection[]) {
          if (slot && slot.sessionNumber && slot.classType) {
            const key = `${slot.sessionNumber}_${slot.classType}`;
            slotCounts[key] = (slotCounts[key] || 0) + 1;
          }
        }
      }
    }
    return { slotCounts, dbReadable: true };
  } catch (err) {
    console.warn('[SwimStep] Slot availability fetch error:', err);
    return { slotCounts, dbReadable: false };
  }
}

/**
 * 公開フォーム用のスイムステップ各枠予約数・定員数・開催予定日程を取得
 */
export async function getSwimStepSlotAvailability(): Promise<{
  slotCounts: Record<string, number>;
  capacities: Record<string, number>;
  schedules: SwimStepScheduleOption[];
}> {
  const [schedules, { slotCounts }] = await Promise.all([
    fetchActiveSwimStepSchedules(),
    fetchPaidSwimStepSlotCounts(),
  ]);
  const capacities = buildSwimStepCapacitiesMap();
  for (const sess of schedules) {
    for (const slot of sess.slots) {
      if (typeof slot.capacity === 'number' && slot.capacity > 0) {
        capacities[`${sess.sessionNumber}_${slot.classType}`] = slot.capacity;
      }
    }
  }
  return { slotCounts, capacities, schedules };
}

/**
 * スイムステップのStripe Checkout Session作成処理
 */
export async function createSwimStepCheckoutSession(payload: SwimStepBookingPayload) {
  try {
    const plan = SWIM_STEP_PLANS[payload.planType];
    if (!plan) {
      return { success: false, error: '無効な参加プランが選択されました。' };
    }

    if (!payload.termsAgreed) {
      return { success: false, error: '利用規約・キャンセルポリシーへの同意が必要です。' };
    }

    if (payload.selectedSlots.length !== plan.slotsCount) {
      return {
        success: false,
        error: `選択されたチケット（${plan.name}）では、希望日程・クラスを${plan.slotsCount}枠選択してください。（現在${payload.selectedSlots.length}枠選択されています）`,
      };
    }

    // 過去日程・不正日付での誤決済をサーバー側で物理防止
    if (payload.selectedSlots.some((s) => isPastSwimStepDate(s.date))) {
      return {
        success: false,
        error: '選択された日程の中にすでに終了した日程が含まれています。開催予定の最新日程をご選択ください。',
      };
    }

    // 決済前に最新の満席状況をチェック（DB取得失敗時は警告のみで決済続行を妨げない）
    const capacities = buildSwimStepCapacitiesMap();
    const { slotCounts, dbReadable } = await fetchPaidSwimStepSlotCounts();
    if (dbReadable) {
      const hasFullSlot = payload.selectedSlots.some((s) => {
        const key = `${s.sessionNumber}_${s.classType}`;
        const cap = capacities[key] ?? 3;
        return (slotCounts[key] || 0) >= cap;
      });
      if (hasFullSlot) {
        return {
          success: false,
          error: '選択された日程の中に満席となった枠があります。別の枠を選択してください。',
        };
      }
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://member.swim-partners.com';

    // 1. Supabaseへ仮申込レコードを保存（DBが一時的にエラーでも決済自体はStripe metadataで続行可能）
    let bookingId: string | null = null;
    try {
      const supabaseAdmin = createAdminClient();
      const { data: booking, error: insertError } = await supabaseAdmin
        .from('swim_step_bookings')
        .insert({
          line_user_id: payload.lineUserId || null,
          line_display_name: payload.lineDisplayName || null,
          parent_name: payload.parentName,
          parent_kana: payload.parentKana,
          phone: payload.phone,
          email: payload.email,
          child_name: payload.childName,
          child_kana: payload.childKana,
          child_age: payload.childAge,
          birth_date: payload.birthDate || null,
          plan_type: payload.planType,
          amount: plan.price,
          payment_status: 'pending',
          selected_slots: payload.selectedSlots,
          swimming_experience: payload.swimmingExperience || null,
          terms_agreed: payload.termsAgreed,
          status: 'confirmed',
        })
        .select('id')
        .single();

      if (!insertError && booking) {
        bookingId = booking.id;
      } else if (insertError) {
        console.warn('[SwimStep] DB Insert Warning (will use Stripe metadata):', insertError.message);
      }
    } catch (dbErr) {
      console.warn('[SwimStep] DB Connection skipped/failed, proceeding with Stripe session:', dbErr);
    }

    // 選択日程のサマリーテキスト（Stripe明細およびWebhook用）
    const slotsSummary = payload.selectedSlots
      .map((s) => `${s.dateLabel} ${s.className}`)
      .join(' / ');

    // Stripe metadata の500文字制限を超えないよう Webhook 通知に必要な最小フィールドのみへ圧縮
    const compactSlots = payload.selectedSlots.map((s) => ({
      dateLabel: s.dateLabel,
      className: s.className,
    }));
    let selectedSlotsJson = JSON.stringify(compactSlots);
    if (selectedSlotsJson.length > 500) {
      selectedSlotsJson = JSON.stringify(payload.selectedSlots.map((s) => ({ dateLabel: s.dateLabel }))).slice(0, 500);
    }

    // 2. Stripe Checkout Sessionの作成
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      mode: 'payment',
      customer_email: payload.email,
      line_items: [
        {
          price_data: {
            currency: 'jpy',
            unit_amount: plan.price,
            product_data: {
              name: `スイムステップ: ${plan.name}`,
              description: `城東小学校プール 10月限定クラス | お子様: ${payload.childName} 様 | 選択枠: ${slotsSummary}`,
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${appUrl}/swim-step/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/swim-step?cancel=true`,
      metadata: {
        type: 'swim_step',
        bookingId: bookingId || '',
        lineUserId: payload.lineUserId || '',
        lineDisplayName: payload.lineDisplayName || '',
        parentName: payload.parentName,
        parentKana: payload.parentKana,
        childName: payload.childName,
        childKana: payload.childKana,
        childAge: payload.childAge,
        phone: payload.phone,
        email: payload.email,
        planType: payload.planType,
        planName: plan.name,
        amount: plan.price.toString(),
        selectedSlotsJson,
        swimmingExperience: (payload.swimmingExperience || '').slice(0, 450), // Stripeメタデータ文字数制限対策
      },
    });

    // 3. 発行されたStripe Session IDをDBに更新
    if (bookingId) {
      try {
        const supabaseAdmin = createAdminClient();
        await supabaseAdmin
          .from('swim_step_bookings')
          .update({ stripe_session_id: session.id })
          .eq('id', bookingId);
      } catch (e) {
        console.error('[SwimStep] Failed to update stripe_session_id in DB:', e);
      }
    }

    return {
      success: true,
      url: session.url,
      sessionId: session.id,
    };
  } catch (error: any) {
    console.error('[SwimStep] Create Checkout Session Error:', error);
    return {
      success: false,
      error: error.message || '決済画面の生成中にエラーが発生しました。',
    };
  }
}
