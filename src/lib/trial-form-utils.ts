/**
 * スイムパートナーズ体験申込フォーム（/trial）共通ユーティリティ
 * - 日程未定（「日程未定（相談して決めたい）」）の統一値・判別・フォーマット
 * - 入力値の全件バリデーション（エラー一覧表示・各項目直下メッセージ用）
 * - 電話番号・フリガナの検証・正規化
 */

/** 日程未定選択時に保存・通知で使用する統一ラベル */
export const TRIAL_DATE_UNDECIDED_VALUE = "日程未定（相談して決めたい）";

/** フリガナ検証用正規表現（ひらがな「ゔ」・全角カタカナ・長音・中黒・スペース） */
export const TRIAL_KANA_REGEX = /^[ぁ-んゔァ-ヶー・\s　]+$/;

/** メールアドレス基本形式検証用正規表現 */
export const TRIAL_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 電話番号の半角正規化（全角数字・全角ハイフン類を半角化し、空白を除去、ハイフンは維持）
 */
export function normalizeTrialPhoneInput(raw: string): string {
  return raw
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[ー－―‐−]/g, "-")
    .replace(/[\s　]+/g, "");
}

/**
 * メールアドレスの自動正規化（全角英数・＠・．を半角化し、前後の空白・全角スペースを除去）
 */
export function normalizeTrialEmailInput(raw: string): string {
  return raw
    .trim()
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/＠/g, "@")
    .replace(/[．。]/g, ".")
    .replace(/[\s　]+/g, "");
}

/**
 * フリガナの自動正規化（ひらがなを全角カタカナへ統一し、連続スペースを整理）
 */
export function normalizeTrialKanaInput(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  // ひらがな（ぁ〜ん・ゔ）を全角カタカナへ変換
  return trimmed.replace(/[ぁ-んゔ]/g, (ch) => {
    if (ch === "ゔ") return "ヴ";
    return String.fromCharCode(ch.charCodeAt(0) + 0x60);
  });
}

/**
 * 記事スラッグ（?from=<slug>）から /trial の初期お悩みチップと安心バナー文言を推定する
 */
export function resolveArticleSkillPreset(
  fromSlug: string | null | undefined
): { presetSkill: string; bannerLabel: string } | null {
  const slug = (fromSlug || "").trim().toLowerCase();
  if (!slug) return null;

  if (slug.includes("crawl-breathing")) {
    return {
      presetSkill: "クロールの息継ぎ",
      bannerLabel: "クロール息継ぎ記事をご覧の方へ",
    };
  }
  if (slug.includes("25m") || slug.includes("crawl")) {
    return {
      presetSkill: "25mを完泳したい",
      bannerLabel: "クロール・25m完泳記事をご覧の方へ",
    };
  }
  if (slug.includes("breaststroke")) {
    return {
      presetSkill: "平泳ぎのキック",
      bannerLabel: "平泳ぎ記事をご覧の方へ",
    };
  }
  if (slug.includes("water-phobia") || slug.includes("t7wmepe8")) {
    return {
      presetSkill: "水慣れ・顔つけ",
      bannerLabel: "水慣れ・顔つけ記事をご覧の方へ",
    };
  }
  return null;
}

/**
 * 電話番号の妥当性検証（半角数字とハイフンのみ、数字10〜11桁）
 */
export function isValidTrialPhoneInput(raw: string): boolean {
  const normalized = normalizeTrialPhoneInput(raw);
  if (!/^[0-9-]+$/.test(normalized)) return false;
  const digits = normalized.replace(/[^\d]/g, "");
  return digits.length >= 10 && digits.length <= 11;
}

/**
 * 日時文字列が「日程未定（相談して決めたい）」かどうかを判別する
 */
export function isUndecidedDateTime(dtStr: string | null | undefined): boolean {
  if (!dtStr) return false;
  const trimmed = dtStr.trim();
  if (!trimmed) return false;
  return trimmed.includes("日程未定") || trimmed.includes("相談して決めたい");
}

/**
 * 希望日時（日付・時間帯プリセット・カスタム時間・未定フラグ）を保存・通知用文字列へ整形する
 */
export function formatTrialDateTime(params: {
  isUndecided?: boolean;
  date?: string;
  start?: string;
  end?: string;
  slot?: string;
}): string {
  if (params.isUndecided) {
    return TRIAL_DATE_UNDECIDED_VALUE;
  }
  const date = (params.date || "").trim();
  const start = (params.start || "").trim();
  const end = (params.end || "").trim();
  const slot = (params.slot || "").trim();

  if (!date && !slot) return "";
  if (date && slot && slot !== "custom") {
    return `${date} ${slot}`;
  }
  if (date && start && end) return `${date} ${start}〜${end}`;
  if (date && start) return `${date} ${start}〜`;
  if (date) return date;
  return slot || "";
}

export type TrialFormFieldKey =
  | "station"
  | "date1"
  | "skillLevel"
  | "name"
  | "kana"
  | "kana2"
  | "email"
  | "phone"
  | "referrerName"
  | "agreed";

export interface TrialFormFieldError {
  field: TrialFormFieldKey;
  label: string;
  message: string;
}

export interface TrialFormValidationInput {
  station: string;
  date1: string;
  date1Undecided: boolean;
  skillLevel: string;
  name: string;
  kana: string;
  showSecondStudent: boolean;
  kana2: string;
  email: string;
  phone: string;
  referrerName: string;
  agreed: boolean;
}

export interface TrialFormValidationResult {
  isValid: boolean;
  errors: TrialFormFieldError[];
  fieldErrorMap: Partial<Record<TrialFormFieldKey, string>>;
}

/**
 * 体験申込フォームの全項目を検証し、不足・形式エラーを画面の表示順に全件返す
 * ※生年月日・性別は任意項目のため未入力でもエラーにしない
 * ※第1希望日時は「未定（相談して決めたい）」選択時は日付未入力でも許可する
 */
export function validateTrialFormInput(
  input: TrialFormValidationInput
): TrialFormValidationResult {
  const errors: TrialFormFieldError[] = [];

  const pushError = (field: TrialFormFieldKey, label: string, message: string) => {
    errors.push({ field, label, message });
  };

  // 1. 希望エリア・最寄駅
  if (!input.station.trim()) {
    pushError("station", "最寄駅・希望エリア", "最寄駅または希望エリアを入力してください。");
  }

  // 2. 第1希望日時（日程未定の場合は未入力許可）
  if (!input.date1Undecided && !input.date1.trim()) {
    pushError(
      "date1",
      "第1希望日時",
      "第1希望日を選択するか、「未定（相談して決めたい）」にチェックを入れてください。"
    );
  }

  // 3. 現在の泳力・お悩み・目標
  if (!input.skillLevel.trim()) {
    pushError(
      "skillLevel",
      "現在の泳力・お悩み・目標",
      "現在の泳力・お悩みまたは目標を選択・入力してください。"
    );
  }

  // 4. 受講者様のお名前
  if (!input.name.trim()) {
    pushError("name", "お名前", "お名前を入力してください。");
  }

  // 5. フリガナ
  const trimmedKana = input.kana.trim();
  if (!trimmedKana) {
    pushError("kana", "フリガナ", "フリガナを入力してください（例：ヤマダ タロウ）。");
  } else if (!TRIAL_KANA_REGEX.test(trimmedKana)) {
    const kanaMsg = trimmedKana.includes("@")
      ? "フリガナにメールアドレスが入力されています。全角カタカナまたはひらがなでご入力ください（例：ヤマダ タロウ）。"
      : /[a-zA-Z]/.test(trimmedKana)
        ? "フリガナに英字が含まれています。全角カタカナまたはひらがなでご入力ください（例：ヤマダ タロウ）。"
        : "フリガナは全角カタカナまたはひらがなで入力してください（例：ヤマダ タロウ）。";
    pushError("kana", "フリガナ", kanaMsg);
  }

  // 6. 2人目フリガナ（入力がある場合のみ形式検証）
  if (input.showSecondStudent && input.kana2.trim()) {
    const trimmedKana2 = input.kana2.trim();
    if (!TRIAL_KANA_REGEX.test(trimmedKana2)) {
      const kana2Msg = trimmedKana2.includes("@")
        ? "2人目のフリガナにメールアドレスが入力されています。全角カタカナまたはひらがなでご入力ください。"
        : /[a-zA-Z]/.test(trimmedKana2)
          ? "2人目のフリガナに英字が含まれています。全角カタカナまたはひらがなでご入力ください。"
          : "2人目のフリガナは全角カタカナまたはひらがなで入力してください。";
      pushError("kana2", "2人目のフリガナ", kana2Msg);
    }
  }

  // 7. メールアドレス
  const trimmedEmail = input.email.trim();
  if (!trimmedEmail) {
    pushError("email", "メールアドレス", "メールアドレスを入力してください（例：example@mail.com）。");
  } else if (!TRIAL_EMAIL_REGEX.test(trimmedEmail)) {
    pushError(
      "email",
      "メールアドレス",
      "有効なメールアドレス形式（例：example@mail.com）で入力してください。"
    );
  }

  // 8. 電話番号
  const trimmedPhone = input.phone.trim();
  if (!trimmedPhone) {
    pushError("phone", "電話番号", "電話番号を入力してください（例：090-1234-5678）。");
  } else if (!isValidTrialPhoneInput(trimmedPhone)) {
    pushError(
      "phone",
      "電話番号",
      "電話番号は10〜11桁の半角数字（ハイフン可・例：090-1234-5678）で入力してください。"
    );
  }

  // 9. ご紹介者様（セルフ重複チェック）
  if (
    input.referrerName.trim() &&
    input.name.trim() &&
    input.referrerName.trim() === input.name.trim()
  ) {
    pushError(
      "referrerName",
      "ご紹介者様のお名前",
      "ご紹介者様のお名前にご自身のお名前が入力されています。紹介してくださった方のお名前をご入力いただくか、空欄にしてください。"
    );
  }

  // 10. 利用規約への同意
  if (!input.agreed) {
    pushError(
      "agreed",
      "利用規約・個人情報の取り扱い",
      "利用規約およびプライバシーポリシーへの同意にチェックを入れてください。"
    );
  }

  const fieldErrorMap: Partial<Record<TrialFormFieldKey, string>> = {};
  for (const err of errors) {
    if (!fieldErrorMap[err.field]) {
      fieldErrorMap[err.field] = err.message;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    fieldErrorMap,
  };
}
