import type { TrialFormLocale } from "@/lib/trial-form-utils";

/**
 * 英語×マンツーマン水泳コースの現行料金（税込・交通費込）
 * ※料金表示は現行値のみとし、決済リンク・Stripe設定には依存しない
 */
export const ENGLISH_SWIM_PRICING = {
  monitorTrial: 8000,
  single: 14000,
  monthly4: 48000,
  pairMonthly4: 72000,
} as const;

/**
 * URLクエリおよびコース判定から初期表示言語を解決する
 * - 通常コース時は常に日本語（既存挙動を維持）
 * - 英語コース（?course=english_swim）時はデフォルト英語、?lang=ja 指定時は日本語
 */
export function resolveInitialTrialLocale(params: {
  isEnglishSwimCourse: boolean;
  langParam?: string | null;
}): TrialFormLocale {
  if (!params.isEnglishSwimCourse) {
    return "ja";
  }
  const normalizedLang = (params.langParam || "").trim().toLowerCase();
  if (normalizedLang === "ja" || normalizedLang === "jp") {
    return "ja";
  }
  return "en";
}

export interface LocalizedOption {
  value: string;
  ja: string;
  en: string;
}

/** 英語表示モード時のクイック選択チップ（お悩み・目標） */
export const QUICK_SKILL_CHIPS_EN: readonly string[] = [
  "Water comfort / Face in water",
  "Flutter kick & submerging",
  "Freestyle breathing",
  "Swim 25m non-stop",
  "Form improvement / Swim smoothly",
  "Breaststroke kick",
  "Backstroke",
  "Butterfly challenge",
  "School swim class prep",
  "Adult fitness / Masters",
];

/** 大まかな時間帯プリセット（valueは既存CRM・通知互換の日本語値を維持） */
export const TIME_SLOT_PRESETS_I18N: readonly LocalizedOption[] = [
  {
    value: "平日夕方（15:00〜18:00）",
    ja: "平日夕方 (15:00〜18:00)",
    en: "Weekday Evening (15:00–18:00)",
  },
  {
    value: "土日午前（9:00〜12:00）",
    ja: "土日午前 (9:00〜12:00)",
    en: "Weekend Morning (9:00–12:00)",
  },
  {
    value: "土日午後（13:00〜18:00）",
    ja: "土日午後 (13:00〜18:00)",
    en: "Weekend Afternoon (13:00–18:00)",
  },
  {
    value: "終日いつでも調整可",
    ja: "終日いつでも調整可",
    en: "Flexible all day",
  },
];

/** 全体で調整可能な大まかな時間枠一覧（valueは既存日本語値を維持） */
export const GENERAL_TIME_SLOT_OPTIONS_I18N: readonly LocalizedOption[] = [
  {
    value: "平日夕方（15:00〜18:00）",
    ja: "平日夕方（15:00〜18:00）",
    en: "Weekday Evening (15:00–18:00)",
  },
  {
    value: "土日午前（9:00〜12:00）",
    ja: "土日午前（9:00〜12:00）",
    en: "Weekend Morning (9:00–12:00)",
  },
  {
    value: "土日午後（13:00〜18:00）",
    ja: "土日午後（13:00〜18:00）",
    en: "Weekend Afternoon (13:00–18:00)",
  },
  {
    value: "終日いつでも調整可",
    ja: "終日いつでも調整可",
    en: "Flexible all day",
  },
  {
    value: "平日午前（9:00〜12:00）",
    ja: "平日午前（9:00〜12:00）",
    en: "Weekday Morning (9:00–12:00)",
  },
  {
    value: "平日夜間（18:00〜21:00）",
    ja: "平日夜間（18:00〜21:00）",
    en: "Weekday Night (18:00–21:00)",
  },
];

/** 年代・学年のクイック入力プリセット */
export const AGE_GROUP_PRESETS_I18N: readonly {
  ja: string;
  en: string;
  defaultDob: string;
}[] = [
  { ja: "幼児 (4〜6歳)", en: "Preschool (4–6)", defaultDob: "2021-04-01" },
  { ja: "小学生", en: "Elementary", defaultDob: "2016-04-01" },
  { ja: "中高生", en: "Jr. / High School", defaultDob: "2010-04-01" },
  { ja: "20代", en: "20s", defaultDob: "2001-01-01" },
  { ja: "30代", en: "30s", defaultDob: "1991-01-01" },
  { ja: "40代", en: "40s", defaultDob: "1981-01-01" },
  { ja: "50代", en: "50s", defaultDob: "1971-01-01" },
  { ja: "60代〜", en: "60s+", defaultDob: "1961-01-01" },
];

/** レッスン希望頻度オプション（valueは既存日本語値を維持） */
export const FREQUENCY_OPTIONS_I18N: readonly LocalizedOption[] = [
  {
    value: "まずは体験してから決めたい",
    ja: "まずは体験してから決めたい（未定）",
    en: "Decide after the trial lesson (Undecided)",
  },
  {
    value: "毎週",
    ja: "毎週定期的に受講したい",
    en: "Weekly (Regular lessons)",
  },
  {
    value: "隔週",
    ja: "隔週（月2回程度）で受講したい",
    en: "Bi-weekly (Approx. twice a month)",
  },
  {
    value: "月1回",
    ja: "月1回ペースで受講したい（月1回・60分 ¥10,000）",
    en: "Once a month",
  },
  {
    value: "不定期",
    ja: "不定期・単発で受講したい",
    en: "Flexible / Single lessons",
  },
];

/** 性別オプション（valueは既存日本語値を維持） */
export const GENDER_OPTIONS_I18N: readonly LocalizedOption[] = [
  { value: "", ja: "性別を選択（任意）", en: "Select gender (Optional)" },
  { value: "男性", ja: "男性", en: "Male" },
  { value: "女性", ja: "女性", en: "Female" },
  { value: "回答しない", ja: "回答しない", en: "Prefer not to say" },
];

/** 内部日本語値を画面表示用ロケールラベルへ変換するヘルパー */
export function formatSlotValueForDisplay(slotValue: string, locale: TrialFormLocale): string {
  if (!slotValue || locale === "ja") return slotValue;
  const matched =
    TIME_SLOT_PRESETS_I18N.find((opt) => opt.value === slotValue) ||
    GENERAL_TIME_SLOT_OPTIONS_I18N.find((opt) => opt.value === slotValue);
  return matched ? matched.en : slotValue;
}

export function formatGenderValueForDisplay(genderValue: string, locale: TrialFormLocale): string {
  if (!genderValue || locale === "ja") return genderValue;
  const matched = GENDER_OPTIONS_I18N.find((opt) => opt.value === genderValue);
  return matched ? matched.en : genderValue;
}

/** 英語コース料金の現行値サマリー文言（税込・交通費込） */
export function getEnglishSwimPricingLines(locale: TrialFormLocale): {
  badgeSummary: string;
  reassuranceTrialFee: string;
  reassuranceRegularPlans: string;
} {
  const trial = `¥${ENGLISH_SWIM_PRICING.monitorTrial.toLocaleString()}`;
  const single = `¥${ENGLISH_SWIM_PRICING.single.toLocaleString()}`;
  const monthly4 = `¥${ENGLISH_SWIM_PRICING.monthly4.toLocaleString()}`;
  const pairMonthly4 = `¥${ENGLISH_SWIM_PRICING.pairMonthly4.toLocaleString()}`;

  if (locale === "en") {
    return {
      badgeSummary: `English Monitor Trial ${trial} / Single ${single} / Monthly 4x ${monthly4} / Pair Monthly 4x ${pairMonthly4} (Tax & coach travel included). Details will be sent after your schedule is confirmed.`,
      reassuranceTrialFee: `English Monitor Trial ${trial} (Tax & coach travel included)`,
      reassuranceRegularPlans: `Single ${single} / Monthly 4x ${monthly4} / Pair Monthly 4x ${pairMonthly4} (Tax & coach travel included)`,
    };
  }

  return {
    badgeSummary: `英語モニター体験 ${trial} ／ 単発 ${single} ／ 月4回 ${monthly4} ／ ペア月4回 ${pairMonthly4}（税込・交通費込）・日程確定後にご案内いたします。`,
    reassuranceTrialFee: `英語モニター体験 ${trial}（税込・交通費込）`,
    reassuranceRegularPlans: `単発 ${single} ／ 月4回 ${monthly4} ／ ペア月4回 ${pairMonthly4}（税込・交通費込）`,
  };
}

/** 体験申込フォームの主要UI文言（EN/JA） */
export function getTrialFormText(locale: TrialFormLocale) {
  const isEn = locale === "en";
  return {
    isEn,
    loading: isEn ? "Loading booking form..." : "予約フォームを読み込み中...",
    termsLoadError: isEn
      ? "Failed to load Terms of Service."
      : "利用規約の読み込みに失敗しました。",
    termsLoading: isEn ? "Loading Terms of Service..." : "利用規約を読み込み中...",
    submitFallbackError: isEn
      ? "Failed to submit your booking. Please try again later."
      : "予約の送信に失敗しました。時間をおいて再度お試しください。",
    networkError: isEn
      ? "A network error occurred. Please check your internet connection and try again."
      : "通信エラーが発生しました。インターネット接続をご確認の上、もう一度お試しください。",
    genericError: isEn
      ? "An error occurred. Please try again."
      : "エラーが発生しました。再度お試しください。",
    checkInputError: isEn
      ? "Please review your entries."
      : "入力内容をご確認ください。",

    // ヘッダー
    backToEnglishLp: isEn ? "Back to English Swim Page" : "英語×マンツーマン水泳ページへ戻る",
    backToOfficial: isEn ? "Back to Official Site" : "公式サイトへ戻る",
    autosaveTitle: isEn
      ? "Your entries are automatically saved so they will not be lost if you switch screens."
      : "入力内容は自動保存されます。予定確認などで画面を閉じても消えません。",
    autosaveLabel: isEn ? "Auto-saving" : "入力自動保存中",
    sslLabel: isEn ? "SSL Encrypted" : "SSL暗号化通信",

    // タイトル・ステップ
    heroBadge: isEn ? "1-on-1 Private English Swim Coaching" : "完全専任マンツーマン指導",
    heroTitle: isEn ? "Trial Lesson Application" : "体験レッスンお申し込み",
    heroSubtitle: isEn
      ? "Enjoy a 1-on-1 swimming trial lesson in English at a public or residential pool near you."
      : "お近くの公営プールやマンション共用プール等で、1対1の体験レッスンをお試しいただけます。",
    stepsAriaLabel: isEn ? "Application steps" : "お申し込みステップ",
    step1: isEn ? "1. Input" : "1. 入力",
    step2: isEn ? "2. Confirm" : "2. 確認",
    step3: isEn ? "3. Complete" : "3. 完了",

    // 英語コース案内バッジ
    englishCourseBadgeTitle: isEn
      ? "Selected Course: English × 1-on-1 Swimming (English Swim)"
      : "選択中のコース：英語 × マンツーマン水泳（English Swim）",

    // 安心ポイント
    reassuranceAriaLabel: isEn ? "Before you apply" : "お申し込み前の安心ポイント",
    reassuranceTitle: isEn ? "Before You Apply" : "お申し込み前の安心ポイント",
    noPaymentBadge: isEn ? "No payment on this screen" : "この画面での決済なし",
    trialFeeLabel: isEn ? "Trial Fee:" : "体験料金：",
    regularPlansLabel: isEn ? "Ongoing Plans:" : "継続プラン：",
    travelIncludedLabel: isEn ? "Travel & Coach Entry Included:" : "交通費・コーチ入場料込み：",
    travelIncludedBody: isEn
      ? "Your own pool entry is paid on-site (if coach entry exceeds ¥1,000, only the excess is billed)."
      : "ご自身の入場料は実費（コーチ入場料1,000円超は超過分実費）",
    paymentLabel: isEn ? "Payment:" : "お支払い：",
    paymentBody: isEn
      ? "No charge today. Pre-payment is requested only after your schedule and coach are confirmed."
      : "この画面での決済なし・日程とコーチ確定後に事前決済",
    cancelLabel: isEn ? "Cancellation:" : "キャンセル：",
    cancelBodyEn: "Free up to 18:00 the day before; 100% thereafter",
    noJoinFeeLabel: isEn ? "¥0 Enrollment & Annual Fee:" : "入会金・年会費0円：",
    seeRegularPrices: isEn ? "View standard pricing" : "通常料金を見る",
    responseLabel: isEn ? "Response & Policy:" : "ご連絡・勧誘：",
    responseBody: isEn
      ? "We respond within 3 days at latest. No pushy sales."
      : "最大3日以内にご連絡・無理な勧誘なし",
    lineConsultLead: isEn
      ? "Want to discuss dates or pools before applying?"
      : "日程や場所を相談してから決めたい方はこちら：",
    lineConsultButton: isEn ? "Consult on Official LINE" : "公式LINEで事前相談する",

    // 申込後の流れ
    flowAriaLabel: isEn
      ? "How your coach is matched and what happens next"
      : "担当コーチの決まり方と申込後の流れ",
    flowTitle: isEn
      ? "Coach Matching & What Happens Next"
      : "担当コーチの決まり方と申込後の流れ",
    flowDescription: isEn
      ? "Based on your preferred area, schedule, swimming level, and goals, our Swim Partners team will assign a dedicated English-speaking coach. You can also request a female coach in the notes field. If you ever feel the match isn't right, you can request a coach change via Official LINE."
      : "ご希望のエリア・日程・泳力や目標に合わせて、スイムパートナーズ事務局より専任コーチをご案内します。女性コーチのご希望もご要望欄からご相談いただけます。万が一相性が合わない場合も、公式LINEより担当変更・交代のご相談が可能です。",
    flowStep1Title: isEn ? "STEP 1 | Apply & Confirmation" : "STEP 1｜申込・受付",
    flowStep1Body: isEn
      ? "You will receive a confirmation email. Schedule coordination and confirmation are handled via Official LINE."
      : "受付確認メールを送信。日程調整・確定連絡は公式LINEで行います。",
    flowStep2Title: isEn ? "STEP 2 | Coach & Date Confirmed" : "STEP 2｜コーチ・日程確定",
    flowStep2Body: isEn
      ? "Usually within 24 hours (up to 3 days max), we will introduce your assigned coach and propose schedule options."
      : "通常24時間以内・最大3日以内に担当コーチと候補日程をご案内します。",
    flowStep3Title: isEn ? "STEP 3 | Pre-payment & Trial" : "STEP 3｜事前決済・体験",
    flowStep3Body: isEn
      ? "Once confirmed, we will send payment instructions, and you will meet your coach at the pool for your 60-minute trial lesson."
      : "確定後に事前決済をご案内し、当日プールで合流して60分の体験を実施します。",

    // エラーサマリー
    topErrorSummary: (count: number) =>
      isEn
        ? `Please check ${count} item${count === 1 ? "" : "s"} in your form`
        : `入力内容に ${count} 件の確認事項があります`,
    bottomErrorSummary: (count: number) =>
      isEn
        ? `${count} required or invalid field${count === 1 ? "" : "s"} need your attention`
        : `未入力または形式エラーが ${count} 件あります`,
    errorSeparator: isEn ? ": " : "：",

    // 共通バッジ
    requiredBadge: isEn ? "Required" : "必須",
    requiredInline: isEn ? "*Required" : "*必須",
    optionalLabel: isEn ? "(Optional)" : "（任意）",
    optionalChip: isEn ? "Optional" : "任意",
    enteredBadge: isEn ? "Entered" : "入力済",

    // セクション1: 希望エリア
    sec1Title: isEn ? "1. Preferred Area / Nearest Station" : "1. ご希望エリア・最寄駅",
    stationLabel: isEn ? "Nearest Station or Preferred Area" : "最寄駅もしくは希望のエリア",
    stationPlaceholder: isEn
      ? "e.g., Ebisu Station, Meguro, Shinagawa area, Yokohama"
      : "例：恵比寿駅、目黒駅、品川区周辺、横浜駅など",
    stationHint: isEn
      ? "No worries if you haven't chosen a specific pool yet. Just enter your nearest station or neighborhood, and our team will suggest available public heated pools nearby."
      : "具体的なプールが決まっていなくても問題ありません。最寄り駅や地域名をお知らせいただければ、利用可能な近隣の公営温水プール等を事務局よりご提案します。",

    // セクション2: 希望日時
    sec2Title: isEn ? "2. Preferred Lesson Date & Time" : "2. レッスン希望日時",
    sec2Sub: isEn
      ? 'Select 1st choice or "Undecided"'
      : "第1希望または「未定」を選択",
    date1Label: isEn ? "1st Preferred Date & Time" : "第1希望日時",
    date1Badge: isEn ? "1st Choice" : "第1希望",
    undecidedLabel: isEn ? "Undecided (Would like to consult)" : "未定（相談して決めたい）",
    undecidedDisplayValue: isEn
      ? "Undecided (Would like to consult)"
      : "日程未定（相談して決めたい）",
    undecidedDesc: isEn
      ? "If your schedule is not yet fixed, check this box and submit as is."
      : "日程や時間帯がまだ決まっていない場合はチェックを入れてそのまま送信できます。",
    undecidedNoticePrefix: isEn
      ? "We will receive your request as "
      : "「",
    undecidedNoticeSuffix: isEn
      ? ". If you have preferred days or times in mind, please add them in the optional details section below."
      : "」で受け付けます。ご希望の曜日や時間帯の目安がある場合は、下の「詳細・ご要望」欄にご記入ください。",
    selectTimeSlotHint: isEn ? "Select a time slot (Optional):" : "時間帯を選択（任意）:",
    customTimeBtn: isEn ? "Specify exact time" : "時間を細かく指定",
    extraDatesOpen: isEn
      ? "+ Add 2nd & 3rd preferred dates (Optional — helps confirm faster)"
      : "＋ 第2・第3希望日時も追加する（任意・確定が早くなります）",
    extraDatesClose: isEn ? "Hide 2nd & 3rd preferred dates" : "第2・第3希望日時を閉じる",
    date2Label: isEn ? "2nd Preferred Date & Time" : "第2希望日時",
    date3Label: isEn ? "3rd Preferred Date & Time" : "第3希望日時",
    fasterConfirmBadge: isEn ? "Faster confirmation" : "早く確定しやすい",

    // セクション3: 泳力・目標
    sec3Title: isEn ? "3. Current Swimming Level, Concerns & Goals" : "3. 現在の泳力・お悩み・目標",
    quickChipsLead: isEn
      ? "Common goals & concerns (Tap to add):"
      : "よくある目標・お悩み（タップで簡単入力）:",
    skillPlaceholder: isEn
      ? "e.g., Nervous about putting face in water, struggle with freestyle breathing, want to swim 25m (you can also tap chips above)"
      : "例：水に顔をつけるのが苦手、クロールで息継ぎをすると沈んでしまう、25m完泳したい等（上のボタンから選択も可能です）",
    frequencyLabel: isEn ? "Preferred Lesson Frequency" : "レッスン希望頻度",
    frequencyOptionalNote: isEn
      ? "(Optional — can be changed later)"
      : "（任意・あとから変更可）",
    frequencyHint: isEn
      ? '*If you are unsure, leaving "Decide after the trial lesson" selected is completely fine.'
      : "※迷われている場合は「まずは体験してから決めたい（未定）」のままで問題ありません。",
    optionalDetailsOpen: isEn
      ? "Add optional details & requests (Preferred time slots, questions, etc.)"
      : "詳細・ご要望を追加する（任意：調整しやすい時間帯・ご質問など）",
    optionalDetailsClose: isEn ? "Hide optional details & requests" : "任意の詳細・ご要望を閉じる",
    generalSlotsTitle: isEn
      ? "Generally available time slots (Multiple choice, Optional)"
      : "調整しやすい大まかな時間帯（複数選択可・任意）",
    availableTimesLabel: isEn
      ? "If considering ongoing lessons, preferred days/times (Optional)"
      : "継続受講をご検討の場合、受講可能な曜日や時間帯（任意）",
    availableTimesPlaceholder: isEn
      ? "e.g., Saturday mornings, Wednesdays after 4:00 PM"
      : "例：土曜日の午前中、水曜日の16時以降など",
    notesLabel: isEn ? "Questions / Special Requests (Optional)" : "ご質問・ご要望など（任意）",
    notesPlaceholder: isEn
      ? "Feel free to share requests such as preferring a female coach, English level, or any questions."
      : "女性コーチのご希望や気になる点など、何でもご自由にご記入ください",

    // セクション4: 受講者情報
    sec4Title: isEn ? "4. Student Information & Contact" : "4. お名前・ご連絡先",
    childNotePrefix: isEn
      ? "If applying for a child, please enter "
      : "お子様のお申し込みの場合、お名前は",
    childNoteStudent: isEn ? "the child's name" : "受講されるお子様のお名前",
    childNoteMid: isEn
      ? " for Student Name, and "
      : "、メールアドレス・電話番号は",
    childNoteParent: isEn ? "the parent/guardian's contact details" : "保護者様のご連絡先",
    childNoteSuffix: isEn ? " for email and phone." : "をご入力ください。",
    nameLabel: isEn ? "Student Name" : "受講者様のお名前",
    namePlaceholder: isEn ? "e.g., Taro Yamada" : "例：山田 太郎",
    kanaLabel: isEn ? "Name Reading (Katakana / Romaji)" : "受講者様のフリガナ",
    kanaPlaceholder: isEn ? "e.g., YAMADA TARO or ヤマダ タロウ" : "例：ヤマダ タロウ",
    kanaHint: isEn
      ? "Romaji (alphabet) or Katakana (e.g., YAMADA TARO)"
      : "全角カタカナまたはひらがな（例：ヤマダ タロウ）",
    kanaEmailInlineError: isEn
      ? "An email address was entered. Please enter the student's name reading in Romaji or Katakana."
      : "メールアドレスが入力されています。ひらがなまたはカタカナでお名前の読みをご入力ください。",
    kanaAlphaInlineError: isEn
      ? "Please enter the student's name reading in Romaji or Katakana."
      : "英字（ローマ字）が入力されています。ひらがなまたはカタカナでお名前の読みをご入力ください。",
    emailLabel: isEn ? "Email Address" : "メールアドレス",
    parentContactNote: isEn ? "(Parent/Guardian for children)" : "（お子様は保護者様）",
    emailPlaceholder: isEn ? "e.g., example@mail.com" : "例：example@mail.com",
    emailHint: isEn ? "Half-width alphanumeric (e.g., example@mail.com)" : "半角英数字（例：example@mail.com）",
    emailBlurError: isEn
      ? "Please check your email address format (e.g., example@mail.com)."
      : "メールアドレスの形式（例：example@mail.com）をご確認ください。",
    phoneLabel: isEn ? "Phone Number" : "電話番号",
    phonePlaceholder: isEn ? "e.g., 090-1234-5678" : "例：090-1234-5678",
    phoneHint: isEn
      ? "10–11 half-width digits, hyphens allowed (e.g., 090-1234-5678)"
      : "半角数字10〜11桁・ハイフン可（例：090-1234-5678）",
    phoneBlurError: isEn
      ? "Please enter 10–11 half-width digits (hyphens allowed, e.g., 090-1234-5678)."
      : "電話番号は10〜11桁の半角数字（ハイフン可・例：090-1234-5678）でご入力ください。",
    dobGenderLabel: isEn ? "Age Group / Date of Birth / Gender" : "年代・生年月日・性別",
    dobQuickHint: isEn ? "One-tap age group selection available" : "年代ボタンでワンタップ入力も可能",
    dobSkipHint: isEn
      ? "*Optional — you may leave this blank or tap an age group."
      : "※未入力のまま送信できます（年代ボタンの概算でも可）",
    secondStudentToggle: isEn
      ? "Apply for 2 students together (Siblings / Parent & Child / Pair — Optional)"
      : "2人同時の体験レッスンを希望する（兄弟・親子・ペア・任意）",
    secondStudentAria: isEn ? "Toggle 2nd student fields" : "2人目の入力欄を開閉",
    secondStudentNote: isEn
      ? "*Pair lessons for 2 students are available. Please enter the 2nd student's details (DOB & gender optional)."
      : "※2名同時の受講も可能です。2人目の情報をご入力ください（生年月日・性別は任意）。",
    name2Label: isEn ? "2nd Student Name" : "お名前（2人目）",
    name2Placeholder: isEn ? "e.g., Hanako Yamada" : "例：山田 花子",
    kana2Label: isEn ? "2nd Student Reading (Katakana / Romaji)" : "フリガナ（2人目）",
    kana2Placeholder: isEn ? "e.g., YAMADA HANAKO" : "例：ヤマダ ハナコ",
    dob2Label: isEn ? "Age Group / DOB (2nd Student, Optional)" : "年代・生年月日（2人目・任意）",

    // セクション5: 紹介者
    referrerTitle: (referralPrice: number) =>
      isEn
        ? "Referred by a friend or current member? (Optional)"
        : `お友達・既存会員様からのご紹介の方はこちら（紹介価格 ${referralPrice.toLocaleString()}円・任意）`,
    referrerSub: isEn
      ? "If someone referred you, check this box and enter their name."
      : "ご紹介者がいる場合はチェックを入れ、お名前をご記入ください",
    referrerAria: isEn ? "Toggle referrer field" : "ご紹介者入力欄を開閉",
    referrerInputLabel: isEn
      ? "Referrer's Name (Friend / Member)"
      : "ご紹介いただいた方（お友達・会員様）のお名前",
    referrerPlaceholder: isEn
      ? "e.g., Friend's name who referred you"
      : "例：紹介してくれたお友達のお名前（田中 〇〇 様）",
    referrerSelfError: isEn
      ? "You entered the student's own name. Please enter the name of the person who referred you."
      : "受講者様ご自身のお名前が入力されています。紹介してくださった方のお名前をご入力ください。",
    referrerEnglishNote: isEn
      ? "*The English Monitor Trial is already at a special monitor rate (¥8,000, tax & travel included), so the standard referral discount does not apply."
      : "※英語コースはモニター特別価格（¥8,000・税込・交通費込）のため、通常コースの紹介割引対象外となります。",

    // セクション6: 利用規約
    termsTitle: isEn
      ? "Agreement to Terms of Service & Privacy Policy"
      : "利用規約・個人情報の取り扱いへの同意",
    privacyLink: isEn ? "Privacy Policy" : "プライバシーポリシー",
    tokushohoLink: isEn ? "Act on Specified Commercial Transactions" : "特定商取引法に基づく表記",
    agreeCheckbox: isEn
      ? "I agree to the Terms of Service and Privacy Policy above"
      : "上記の利用規約およびプライバシーポリシーに同意する",

    // 送信ボタン
    proceedConfirmBtn: isEn ? "Review Your Application" : "入力内容を確認する",
    proceedConfirmNote: isEn
      ? "*Your application is finalized on the next confirmation screen (no payment is taken here)."
      : "※次の画面で入力内容をご確認いただいた後、正式なお申し込みとなります（ここでは決済されません）。",
    bottomLineConsult: isEn
      ? "Unsure what to enter or need schedule help? Consult on Official LINE"
      : "入力に迷ったら・日程が合わない場合は公式LINEで相談",

    // 確認画面
    confirmNotCompleteTitle: isEn
      ? "Your application is not yet complete"
      : "まだお申し込みは完了していません",
    confirmNotCompleteBody: isEn
      ? 'Please review your entries below and click the "Submit Trial Application" button at the bottom to complete your request.'
      : "入力内容をご確認の上、ページ下部の「上記内容で体験予約を完了する」ボタンを押して送信してください。",
    confirmSec1Title: isEn ? "Preferred Area & Date/Time" : "ご希望エリア・希望日時",
    confirmStationLabel: isEn ? "Nearest Station / Preferred Area" : "最寄駅 / 希望エリア",
    confirmChoice1: isEn ? "1st Choice" : "第1希望",
    confirmChoice2: isEn ? "2nd Choice" : "第2希望",
    confirmChoice3: isEn ? "3rd Choice" : "第3希望",
    confirmGeneralSlotsLabel: isEn ? "Flexible time slots:" : "調整しやすい時間帯:",
    confirmSec2Title: isEn ? "Current Swimming Level, Concerns & Goals" : "現在の泳力・お悩み・目標",
    confirmNotesLabel: isEn ? "Questions / Special Requests" : "ご質問・その他ご要望",
    confirmSec3Title: isEn ? "Student Information & Contact" : "受講者様情報・ご連絡先",
    confirmNameLabel: isEn ? "Student Name" : "お名前",
    confirmDobGenderLabel: isEn ? "DOB / Gender (Optional)" : "生年月日・性別（任意）",
    confirmNotEntered: isEn ? "Not entered" : "未入力",
    confirmPhoneLabel: isEn ? "Phone Number" : "電話番号",
    confirmEmailLabel: isEn ? "Email Address" : "メールアドレス",
    confirmSecondStudentLabel: isEn ? "2nd Student" : "2人目の受講者様",
    confirmSubmitting: isEn ? "Submitting your application..." : "お申し込み送信中...",
    confirmSubmitLiffBtn: isEn
      ? "Complete LINE Trial Booking"
      : "上記内容でLINE体験予約を完了する",
    confirmSubmitWebBtn: isEn
      ? "Submit Trial Application"
      : "上記内容で体験レッスンを申し込む",
    confirmBackToEditBtn: isEn ? "← Go Back and Edit" : "← 入力画面に戻って修正する",
    confirmResponseNote: isEn
      ? "*After submitting, we will usually contact you within 24 hours (up to 3 days depending on coach coordination)."
      : "※送信後、通常24時間以内（コーチ調整により最大3日程度）にご連絡を差し上げます。",
    confirmLineNote: isEn
      ? "*On the next completion screen, you will be guided to add our Official LINE for schedule coordination (LINE registration required)."
      : "※送信後の完了画面にて、日程調整用の公式LINE友だち追加をご案内します（LINE登録必須）。",

    // サンクス画面
    thanksTitle: isEn ? "Trial Application Received" : "体験予約を受け付けました",
    thanksSubWeb: isEn
      ? "Thank you for applying. Schedule coordination is handled via our Official LINE, so please add us using the button below."
      : "お申し込みありがとうございます。日程調整のご案内は公式LINEで行いますので、下のボタンより友だち追加をお願いします。",
    thanksSubLiff: isEn
      ? "Thank you for applying. Our team will review your details and get in touch with you shortly."
      : "お申し込みありがとうございます。内容を確認の上、担当者よりご連絡いたします。",
    thanksApplicantLabel: isEn ? "Applicant" : "お申込者様",
    thanksEmailNotice: (email: string) =>
      isEn
        ? `A confirmation email will be sent to your registered email address (${email}).`
        : `ご登録のメールアドレス（${email}）宛てに受付確認のご案内をお送りいたします。`,
    thanksLineStepBadge: isEn
      ? "Required Step | Schedule Coordination"
      : "必須ステップ｜日程調整のご案内について",
    thanksLineStepTitle: isEn
      ? "Please Add Our Official LINE Account"
      : "公式LINEの友だち追加をお願いします",
    thanksLineStepBody: (name: string) =>
      isEn
        ? `All trial lesson scheduling and coach communication are handled via Official LINE. Please add us using the button below and send one message with your name "${name}" in the chat.`
        : `体験レッスンの日程調整や担当コーチからのご連絡は、すべて公式LINEにて行っております。下のボタンから友だち追加のうえ、トーク画面にて「${name}」とお名前を1通お送りください。`,
    thanksLineStepBtn: isEn
      ? "Add Official LINE to Complete Registration"
      : "公式LINEを友だち追加して受付を完了する",
    thanksLineStepNote: isEn
      ? "*If you have already added our Official LINE, please simply send your name in the chat."
      : "※すでに公式LINEへご登録済みの方は、そのままトーク画面へお名前をお送りください。",
    thanksNextStepsTitle: isEn ? "What Happens Next" : "今後の流れ",
    thanksStep1Title: isEn ? "Contact from Our Team (Coach Matching)" : "担当よりご連絡（コーチ調整）",
    thanksStep1Body: isEn
      ? "We usually reply within 24 hours, though matching a coach to your preferred area and schedule may take up to 3 days."
      : "通常24時間以内にご連絡いたしますが、ご希望条件に合わせたコーチの調整に最大3日程度お時間がかかる場合がございます。",
    thanksStep2Title: isEn
      ? "Schedule & Pool Details with Your Coach"
      : "担当コーチとの日程・場所のご連絡",
    thanksStep2Body: isEn
      ? "Once your coach is assigned, we will introduce them to you. You will confirm the exact schedule, meeting spot, and what to bring directly with your coach."
      : "担当コーチ確定後にコーチのご案内を差し上げます。具体的な日程の確認や当日の集合場所・持ち物などにつきましては、確定した担当コーチと直接ご連絡をお願いしております。",
    thanksStep3Title: isEn ? "Trial Lesson Day (60 min)" : "体験レッスン当日（60分）",
    thanksStep3Body: isEn
      ? "Meet your dedicated coach at the pool for a 1-on-1 lesson tailored to your swimming level and goals."
      : "現地プールで専任コーチと合流。一人ひとりの目標やお悩みに合わせたマンツーマンレッスンを実施いたします。",
    thanksGuideBadge: isEn ? "Must-Read Before Your Lesson" : "レッスン前の必読ガイド",
    thanksGuideTitle: isEn
      ? "First-Time Guide (What to Bring & Public Pool Etiquette)"
      : "初めての方へ（持ち物・公営プールでのお願い）",
    thanksGuideBody: isEn
      ? "Please review what to bring, important etiquette for public pools in Japan, and our payment & cancellation policy before your lesson."
      : "当日の持ち物、公営プール利用時の大切なマナー、お支払い・キャンセル規定をまとめています。レッスン前に必ずご確認ください。",
    thanksGuideBtn: isEn ? "Read the First-Time Guide" : "「初めての方へ」ガイドを確認する",
    thanksCloseLiffBtn: isEn ? "Return to LINE Chat" : "LINEトーク画面へ戻る",
  };
}
