/**
 * スイムステップ開催日程の動的取得・過去日程除外・設定パース用ユーティリティ
 * 過去日付（例: 2026-10-02〜23）が公開画面や決済フローに残らないよう、JST基準で厳格にフィルタリングする。
 */

export const SWIM_STEP_SCHEDULES_CONFIG_KEY = 'swim_step_schedules_v1';

export type SwimStepClassType = 'water_familiarity' | 'crawl_breathing';

export interface SwimStepSlotOption {
  classType: SwimStepClassType;
  timeRange: string;
  className: string;
  description: string;
  capacity?: number;
}

export interface SwimStepScheduleOption {
  sessionNumber: number;
  date: string; // YYYY-MM-DD（JST）
  dateLabel: string;
  slots: SwimStepSlotOption[];
}

const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 指定時刻における日本時間（JST）の今日の日付文字列（YYYY-MM-DD）を返す
 */
export function getJstTodayDateString(now: Date = new Date()): string {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = jst.getUTCFullYear();
  const month = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(jst.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * YYYY-MM-DD 形式の日付が JST 今日より過去かどうかを判定する
 * 不正形式の日付は安全側（過去扱い = true）でブロックする
 */
export function isPastSwimStepDate(dateStr?: string | null, now: Date = new Date()): boolean {
  const trimmed = (dateStr || '').trim();
  if (!DATE_YYYY_MM_DD_REGEX.test(trimmed)) {
    return true;
  }
  const todayJst = getJstTodayDateString(now);
  return trimmed < todayJst;
}

/**
 * JST 今日以降の受付対象開催日程のみを残して返す
 */
export function filterUpcomingSwimStepSchedules(
  schedules: readonly SwimStepScheduleOption[],
  now: Date = new Date()
): SwimStepScheduleOption[] {
  return schedules.filter((item) => !isPastSwimStepDate(item.date, now));
}

/**
 * app_configs（swim_step_schedules_v1）のJSON文字列を検証・パースする
 * 破損・不正形式・空配列の場合は null を返す
 */
export function parseSwimStepSchedulesConfig(
  raw?: string | null
): SwimStepScheduleOption[] | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;

    const validSchedules: SwimStepScheduleOption[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const sessionNumber = typeof rec.sessionNumber === 'number' ? rec.sessionNumber : NaN;
      const date = typeof rec.date === 'string' ? rec.date.trim() : '';
      const dateLabel = typeof rec.dateLabel === 'string' ? rec.dateLabel.trim() : '';
      if (!Number.isFinite(sessionNumber) || !DATE_YYYY_MM_DD_REGEX.test(date) || !dateLabel) {
        continue;
      }
      if (!Array.isArray(rec.slots) || rec.slots.length === 0) continue;

      const validSlots: SwimStepSlotOption[] = [];
      for (const slot of rec.slots) {
        if (!slot || typeof slot !== 'object' || Array.isArray(slot)) continue;
        const s = slot as Record<string, unknown>;
        if (s.classType !== 'water_familiarity' && s.classType !== 'crawl_breathing') continue;
        const timeRange = typeof s.timeRange === 'string' ? s.timeRange.trim() : '';
        const className = typeof s.className === 'string' ? s.className.trim() : '';
        const description = typeof s.description === 'string' ? s.description.trim() : '';
        if (!timeRange || !className) continue;
        const capacity =
          typeof s.capacity === 'number' && Number.isFinite(s.capacity) && s.capacity > 0
            ? Math.floor(s.capacity)
            : undefined;
        validSlots.push({
          classType: s.classType,
          timeRange,
          className,
          description,
          ...(capacity ? { capacity } : {}),
        });
      }

      if (validSlots.length > 0) {
        validSchedules.push({ sessionNumber, date, dateLabel, slots: validSlots });
      }
    }

    return validSchedules.length > 0 ? validSchedules : null;
  } catch {
    return null;
  }
}
