import assert from "node:assert/strict";
import {
  ENGLISH_SWIM_PRICING,
  formatGenderValueForDisplay,
  formatSlotValueForDisplay,
  getEnglishSwimPricingLines,
  getTrialFormText,
  resolveInitialTrialLocale,
} from "../../src/lib/trial-form-i18n";
import {
  TRIAL_DATE_UNDECIDED_VALUE,
  formatTrialDateTime,
  validateTrialFormInput,
} from "../../src/lib/trial-form-utils";

function runTests() {
  // 1. ロケール解決：通常コースは常に日本語、英語コースはデフォルト英語・?lang=jaで日本語
  assert.equal(
    resolveInitialTrialLocale({ isEnglishSwimCourse: false, langParam: null }),
    "ja"
  );
  assert.equal(
    resolveInitialTrialLocale({ isEnglishSwimCourse: false, langParam: "en" }),
    "ja",
    "通常コースはlang=en指定があっても日本語挙動を変えない"
  );
  assert.equal(
    resolveInitialTrialLocale({ isEnglishSwimCourse: true, langParam: null }),
    "en",
    "英語コースはデフォルトで英語表示になる"
  );
  assert.equal(
    resolveInitialTrialLocale({ isEnglishSwimCourse: true, langParam: "ja" }),
    "ja",
    "英語コースでもlang=ja指定時は日本語表示になる"
  );
  assert.equal(
    resolveInitialTrialLocale({ isEnglishSwimCourse: true, langParam: "en" }),
    "en"
  );

  // 2. 現行料金定数および表示文言（現行値4種のみ：¥8,000 / ¥14,000 / ¥48,000 / ¥72,000、税込・交通費込）
  assert.deepEqual(ENGLISH_SWIM_PRICING, {
    monitorTrial: 8000,
    single: 14000,
    monthly4: 48000,
    pairMonthly4: 72000,
  });

  const pricingEn = getEnglishSwimPricingLines("en");
  assert.ok(pricingEn.badgeSummary.includes("¥8,000"));
  assert.ok(pricingEn.badgeSummary.includes("¥14,000"));
  assert.ok(pricingEn.badgeSummary.includes("¥48,000"));
  assert.ok(pricingEn.badgeSummary.includes("¥72,000"));
  assert.ok(pricingEn.badgeSummary.toLowerCase().includes("tax & coach travel included"));
  assert.ok(!pricingEn.badgeSummary.includes("12,000"));

  const pricingJa = getEnglishSwimPricingLines("ja");
  assert.ok(pricingJa.badgeSummary.includes("¥8,000"));
  assert.ok(pricingJa.badgeSummary.includes("¥14,000"));
  assert.ok(pricingJa.badgeSummary.includes("¥48,000"));
  assert.ok(pricingJa.badgeSummary.includes("¥72,000"));
  assert.ok(pricingJa.badgeSummary.includes("税込・交通費込"));
  assert.ok(!pricingJa.badgeSummary.includes("12,000"));

  // 3. 英語UI文言（フォームラベル・申込後の流れ・サンクス画面）の必須キー検証
  const enText = getTrialFormText("en");
  assert.equal(enText.heroTitle, "Trial Lesson Application");
  assert.equal(enText.sec1Title, "1. Preferred Area / Nearest Station");
  assert.equal(enText.flowTitle, "Coach Matching & What Happens Next");
  assert.equal(enText.flowStep1Title, "STEP 1 | Apply & Confirmation");
  assert.equal(enText.flowStep2Title, "STEP 2 | Coach & Date Confirmed");
  assert.equal(enText.flowStep3Title, "STEP 3 | Pre-payment & Trial");
  assert.equal(enText.thanksNextStepsTitle, "What Happens Next");
  assert.equal(enText.thanksTitle, "Trial Application Received");

  const jaText = getTrialFormText("ja");
  assert.equal(jaText.heroTitle, "体験レッスンお申し込み");
  assert.equal(jaText.flowTitle, "担当コーチの決まり方と申込後の流れ");
  assert.equal(jaText.thanksNextStepsTitle, "今後の流れ");

  // 4. 英語表示モードでの必須エラー（全項目空）
  const emptyEn = validateTrialFormInput(
    {
      station: "",
      date1: "",
      date1Undecided: false,
      skillLevel: "",
      name: "",
      kana: "",
      showSecondStudent: false,
      kana2: "",
      email: "",
      phone: "",
      referrerName: "",
      agreed: false,
    },
    "en"
  );
  assert.equal(emptyEn.isValid, false);
  assert.deepEqual(
    emptyEn.errors.map((e) => e.field),
    ["station", "date1", "skillLevel", "name", "kana", "email", "phone", "agreed"]
  );
  for (const err of emptyEn.errors) {
    assert.ok(
      /[A-Za-z]/.test(err.label) && /[A-Za-z]/.test(err.message),
      `英語モードのエラーは英語であること: ${err.field} -> ${err.label}: ${err.message}`
    );
  }

  // 5. 英語表示モードでの正常申込（ローマ字の名前読み + テスト太郎ダミーデータで通過）
  const validEnRomaji = validateTrialFormInput(
    {
      station: "Ebisu Station",
      date1: "",
      date1Undecided: true,
      skillLevel: "Freestyle breathing",
      name: "Test Taro",
      kana: "TEST TARO",
      showSecondStudent: false,
      kana2: "",
      email: "test-taro@example.com",
      phone: "090-0000-0000",
      referrerName: "",
      agreed: true,
    },
    "en"
  );
  assert.equal(validEnRomaji.isValid, true);
  assert.equal(validEnRomaji.errors.length, 0);

  // 6. 英語表示モードでのメール誤入力検知（kana欄に@が入った場合）
  const emailInKanaEn = validateTrialFormInput(
    {
      station: "Ebisu Station",
      date1: "2026-12-25",
      date1Undecided: false,
      skillLevel: "Water comfort / Face in water",
      name: "Test Taro",
      kana: "test-taro@example.com",
      showSecondStudent: false,
      kana2: "",
      email: "test-taro@example.com",
      phone: "090-0000-0000",
      referrerName: "",
      agreed: true,
    },
    "en"
  );
  assert.equal(emailInKanaEn.isValid, false);
  assert.deepEqual(
    emailInKanaEn.errors.map((e) => e.field),
    ["kana"]
  );
  assert.ok(emailInKanaEn.fieldErrorMap.kana?.includes("email address"));

  // 7. 日本語表示モードでの通常申込・バリデーション互換（既存と完全一致）
  const validJa = validateTrialFormInput(
    {
      station: "恵比寿駅",
      date1: "",
      date1Undecided: true,
      skillLevel: "クロールの息継ぎ",
      name: "テスト 太郎",
      kana: "テスト タロウ",
      showSecondStudent: false,
      kana2: "",
      email: "test-taro@example.com",
      phone: "090-0000-0000",
      referrerName: "",
      agreed: true,
    },
    "ja"
  );
  assert.equal(validJa.isValid, true);

  // 8. 内部保存値（日本語）の表示ラベル変換とバックエンド互換値維持
  assert.equal(
    formatSlotValueForDisplay("土日午前（9:00〜12:00）", "en"),
    "Weekend Morning (9:00–12:00)"
  );
  assert.equal(
    formatSlotValueForDisplay("土日午前（9:00〜12:00）", "ja"),
    "土日午前（9:00〜12:00）"
  );
  assert.equal(formatGenderValueForDisplay("女性", "en"), "Female");
  assert.equal(
    formatTrialDateTime({ isUndecided: true, date: "", start: "", end: "", slot: "" }),
    TRIAL_DATE_UNDECIDED_VALUE
  );

  console.log("✅ All trial-form-english-ui unit tests passed!");
}

runTests();
