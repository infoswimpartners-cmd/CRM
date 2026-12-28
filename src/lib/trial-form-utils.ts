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

/** 英語表示モード時の名前読み検証用正規表現（カタカナ・ひらがな・英字・記号） */
export const TRIAL_KANA_EN_REGEX = /^[ぁ-んゔァ-ヶー・a-zA-Z\s　'.-]+$/;

/** 体験申込フォームの表示言語 */
export type TrialFormLocale = "ja" | "en";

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
  if (
    slug.includes("level-test") ||
    slug.includes("test-failure") ||
    slug.includes("guarantee") ||
    slug.includes("plateau")
  ) {
    return {
      presetSkill: "25mを完泳したい",
      bannerLabel: "進級テスト・泳力アップ記事をご覧の方へ",
    };
  }
  if (
    slug.includes("flutter-kick") ||
    slug.includes("adult-private") ||
    slug.includes("adult-swimming")
  ) {
    return {
      presetSkill: "大人・健康維持・マスターズ",
      bannerLabel: "大人向け水泳レッスン記事をご覧の方へ",
    };
  }
  if (slug.includes("swimming_tips") || slug.includes("form")) {
    return {
      presetSkill: "フォーム改善・楽に泳ぐ",
      bannerLabel: "水泳上達・フォーム改善記事をご覧の方へ",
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

/** 日程未定時の希望スタート時期プリセット（任意選択） */
export const TRIAL_START_TIMING_OPTIONS = [
  {
    value: "なるべく早く（1〜2週間以内）",
    ja: "なるべく早く（1〜2週間以内）",
    en: "As soon as possible (within 1–2 weeks)",
  },
  {
    value: "今月中",
    ja: "今月中",
    en: "Within this month",
  },
  {
    value: "来月以降・いつでも",
    ja: "来月以降・いつでも",
    en: "Next month or anytime",
  },
] as const;

/**
 * 希望曜日・時間帯チップ、希望スタート時期チップ、自由記入から leads.available_times 文字列を組み立てる
 */
export function formatTrialAvailableTimes(params: {
  selectedTimeSlots?: string[];
  selectedStartTiming?: string | null;
  freeText?: string | null;
}): string {
  const slots = (params.selectedTimeSlots || []).map((s) => s.trim()).filter(Boolean);
  const timing = (params.selectedStartTiming || "").trim();
  const free = (params.freeText || "").trim();
  return [
    slots.length > 0 ? `【希望時間帯】${slots.join("、")}` : "",
    timing ? `【希望時期】${timing}` : "",
    free,
  ]
    .filter(Boolean)
    .join("\n");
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
  /** 日程未定時の希望曜日・時間帯チップ選択配列（指定された場合は1件以上の選択を検証） */
  selectedTimeSlots?: string[];
  /** 自由記述の調整可能時間帯（補助判定用） */
  availableTimes?: string;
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
 * ※第1希望日時は「未定（相談して決めたい）」選択時は日付未入力でも許可するが、
 *   selectedTimeSlots が渡されている場合は「調整しやすい曜日・時間帯」の最低1枠選択を必須とする
 * ※locale === "en" の場合は英語のラベル・エラーメッセージを返す（デフォルトは既存の "ja"）
 */
export function validateTrialFormInput(
  input: TrialFormValidationInput,
  locale: TrialFormLocale = "ja"
): TrialFormValidationResult {
  const isEn = locale === "en";
  const errors: TrialFormFieldError[] = [];

  const pushError = (field: TrialFormFieldKey, label: string, message: string) => {
    errors.push({ field, label, message });
  };

  // 1. 希望エリア・最寄駅
  if (!input.station.trim()) {
    pushError(
      "station",
      isEn ? "Nearest Station / Preferred Area" : "最寄駅・希望エリア",
      isEn
        ? "Please enter your nearest station or preferred area."
        : "最寄駅または希望エリアを入力してください。"
    );
  }

  // 2. 第1希望日時（日程未定の場合は曜日・時間帯チップの1つ以上選択を必須化）
  if (!input.date1Undecided && !input.date1.trim()) {
    pushError(
      "date1",
      isEn ? "1st Preferred Date & Time" : "第1希望日時",
      isEn
        ? 'Please select your 1st preferred date or check "Undecided (Would like to consult)".'
        : "第1希望日を選択するか、「未定（相談して決めたい）」にチェックを入れてください。"
    );
  } else if (
    input.date1Undecided &&
    Array.isArray(input.selectedTimeSlots) &&
    input.selectedTimeSlots.length === 0
  ) {
    pushError(
      "date1",
      isEn ? "Flexible Days & Time Slots" : "調整しやすい曜日・時間帯",
      isEn
        ? 'When "Undecided" is checked, please select at least one convenient day/time slot below so your coach can coordinate smoothly.'
        : "「未定（相談して決めたい）」の場合は、下の「調整しやすい曜日・時間帯」から1つ以上お選びください。"
    );
  }

  // 3. 現在の泳力・お悩み・目標
  if (!input.skillLevel.trim()) {
    pushError(
      "skillLevel",
      isEn ? "Current Swimming Level & Goals" : "現在の泳力・お悩み・目標",
      isEn
        ? "Please select or describe your current swimming level, concerns, or goals."
        : "現在の泳力・お悩みまたは目標を選択・入力してください。"
    );
  }

  // 4. 受講者様のお名前
  if (!input.name.trim()) {
    pushError(
      "name",
      isEn ? "Student Name" : "お名前",
      isEn ? "Please enter the student's name." : "お名前を入力してください。"
    );
  }

  // 5. フリガナ（英語モード時はローマ字・カタカナ両対応）
  const trimmedKana = input.kana.trim();
  if (!trimmedKana) {
    pushError(
      "kana",
      isEn ? "Name Reading (Katakana / Romaji)" : "フリガナ",
      isEn
        ? "Please enter the reading of the student's name in Katakana or Romaji (e.g., YAMADA TARO)."
        : "フリガナを入力してください（例：ヤマダ タロウ）。"
    );
  } else if (isEn) {
    if (trimmedKana.includes("@")) {
      pushError(
        "kana",
        "Name Reading (Katakana / Romaji)",
        "An email address was entered. Please enter the student's name in Katakana or Romaji."
      );
    } else if (!TRIAL_KANA_EN_REGEX.test(trimmedKana)) {
      pushError(
        "kana",
        "Name Reading (Katakana / Romaji)",
        "Please enter the name reading using Romaji (alphabet) or Katakana."
      );
    }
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
    if (isEn) {
      if (trimmedKana2.includes("@")) {
        pushError(
          "kana2",
          "2nd Student Name Reading",
          "An email address was entered. Please enter the 2nd student's name in Katakana or Romaji."
        );
      } else if (!TRIAL_KANA_EN_REGEX.test(trimmedKana2)) {
        pushError(
          "kana2",
          "2nd Student Name Reading",
          "Please enter the 2nd student's name reading using Romaji (alphabet) or Katakana."
        );
      }
    } else if (!TRIAL_KANA_REGEX.test(trimmedKana2)) {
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
    pushError(
      "email",
      isEn ? "Email Address" : "メールアドレス",
      isEn
        ? "Please enter your email address (e.g., example@mail.com)."
        : "メールアドレスを入力してください（例：example@mail.com）。"
    );
  } else if (!TRIAL_EMAIL_REGEX.test(trimmedEmail)) {
    pushError(
      "email",
      isEn ? "Email Address" : "メールアドレス",
      isEn
        ? "Please enter a valid email address (e.g., example@mail.com)."
        : "有効なメールアドレス形式（例：example@mail.com）で入力してください。"
    );
  }

  // 8. 電話番号
  const trimmedPhone = input.phone.trim();
  if (!trimmedPhone) {
    pushError(
      "phone",
      isEn ? "Phone Number" : "電話番号",
      isEn
        ? "Please enter your phone number (e.g., 090-1234-5678)."
        : "電話番号を入力してください（例：090-1234-5678）。"
    );
  } else if (!isValidTrialPhoneInput(trimmedPhone)) {
    pushError(
      "phone",
      isEn ? "Phone Number" : "電話番号",
      isEn
        ? "Please enter a 10–11 digit phone number using half-width digits (hyphens allowed, e.g., 090-1234-5678)."
        : "電話番号は10〜11桁の半角数字（ハイフン可・例：090-1234-5678）で入力してください。"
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
      isEn ? "Referrer's Name" : "ご紹介者様のお名前",
      isEn
        ? "You entered the student's own name. Please enter the name of the person who referred you, or leave this field blank."
        : "ご紹介者様のお名前にご自身のお名前が入力されています。紹介してくださった方のお名前をご入力いただくか、空欄にしてください。"
    );
  }

  // 10. 利用規約への同意
  if (!input.agreed) {
    pushError(
      "agreed",
      isEn ? "Terms of Service & Privacy Policy" : "利用規約・個人情報の取り扱い",
      isEn
        ? "Please check the box to agree to the Terms of Service and Privacy Policy."
        : "利用規約およびプライバシーポリシーへの同意にチェックを入れてください。"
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
