"use client";

import { useEffect, useState, useRef } from "react";
import liff from "@line/liff";
import Link from "next/link";
import { 
  CheckCircle2, 
  Sparkles, 
  Calendar, 
  Clock, 
  MapPin, 
  User, 
  Users,
  Mail, 
  Phone, 
  Waves, 
  HelpCircle, 
  ArrowLeft, 
  ChevronDown, 
  ChevronUp, 
  Info,
  Check,
  ShieldCheck,
  MessageCircle,
  BookOpen,
  ArrowRight,
  AlertCircle,
  ExternalLink,
  Globe
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { sanitizeErrorMessage } from "@/lib/error-formatter";
import { getAreaBySlugOrId } from "@/lib/area-seo-audit";
import {
  CANCEL_DEADLINE_LABEL,
  TRIAL_REFERRAL_PRICE,
  TRIAL_REGULAR_PRICE,
} from "@/lib/constants/pricing";
import {
  TRIAL_DATE_UNDECIDED_VALUE,
  TRIAL_KANA_EN_REGEX,
  TRIAL_KANA_REGEX,
  TRIAL_START_TIMING_OPTIONS,
  formatTrialAvailableTimes,
  formatTrialDateTime,
  isValidTrialPhoneInput,
  normalizeTrialEmailInput,
  normalizeTrialKanaInput,
  normalizeTrialPhoneInput,
  resolveArticleSkillPreset,
  validateTrialFormInput,
  type TrialFormFieldError,
  type TrialFormFieldKey,
  type TrialFormLocale,
} from "@/lib/trial-form-utils";
import {
  AGE_GROUP_PRESETS_I18N,
  FREQUENCY_OPTIONS_I18N,
  GENDER_OPTIONS_I18N,
  GENERAL_TIME_SLOT_OPTIONS_I18N,
  QUICK_SKILL_CHIPS_EN,
  TIME_SLOT_PRESETS_I18N,
  formatGenderValueForDisplay,
  formatSlotValueForDisplay,
  getEnglishSwimPricingLines,
  getTrialFormText,
  resolveInitialTrialLocale,
} from "@/lib/trial-form-i18n";
import {
  SHINAGAWA_AREA_STRENGTHS,
  SHINAGAWA_QUICK_STATION_OPTIONS,
} from "@/lib/campaigns/shinagawa-campaign";
import {
  CHUO_KOTO_AREA_STRENGTHS,
  CHUO_QUICK_STATION_OPTIONS,
  KOTO_QUICK_STATION_OPTIONS,
} from "@/lib/campaigns/chuo-koto-campaign";
import { sendFormTrackingEvent } from "@/lib/form-tracking-client";
import { pushDataLayer, pushFormStepEvent } from "@/lib/gtm";
import { captureAndPersistClientAttribution } from "@/lib/ga4-attribution";
import { resolveAcquisitionChannel } from "@/lib/ai-search-attribution";
import { buildLineCtaHref } from "@/lib/site/site-data";
import { shouldSkipLiffInitOnHost } from "@/lib/trial-form-mode";

// 項目別フォーカス離脱計測の対象フィールドIDセット
const TRACKED_TRIAL_FIELDS = new Set([
  "name",
  "kana",
  "dob",
  "email",
  "phone",
  "station",
  "date1",
  "skillLevel",
  "agreed",
]);

// クイック選択チップのプリセット（お悩み・目標）
const QUICK_SKILL_CHIPS = [
  "水慣れ・顔つけ",
  "バタ足・もぐる練習",
  "クロールの息継ぎ",
  "25mを完泳したい",
  "フォーム改善・楽に泳ぐ",
  "平泳ぎのキック",
  "背泳ぎ",
  "バタフライ挑戦",
  "学校の水泳授業対策",
  "大人・健康維持・マスターズ",
];

// 大まかな時間帯プリセット
const TIME_SLOT_PRESETS = [
  { label: "平日夕方 (15:00〜18:00)", value: "平日夕方（15:00〜18:00）" },
  { label: "土日午前 (9:00〜12:00)", value: "土日午前（9:00〜12:00）" },
  { label: "土日午後 (13:00〜18:00)", value: "土日午後（13:00〜18:00）" },
  { label: "終日いつでも調整可", value: "終日いつでも調整可" },
];

// 全体で調整可能な大まかな時間枠一覧
const GENERAL_TIME_SLOT_OPTIONS = [
  "平日夕方（15:00〜18:00）",
  "土日午前（9:00〜12:00）",
  "土日午後（13:00〜18:00）",
  "終日いつでも調整可",
  "平日午前（9:00〜12:00）",
  "平日夜間（18:00〜21:00）",
];

// 年代・学年のクイック入力プリセット（スマホでのドラムロールスクロール離脱を防止）
const AGE_GROUP_PRESETS = [
  { label: "幼児 (4〜6歳)", defaultDob: "2021-04-01" },
  { label: "小学生", defaultDob: "2016-04-01" },
  { label: "中高生", defaultDob: "2010-04-01" },
  { label: "20代", defaultDob: "2001-01-01" },
  { label: "30代", defaultDob: "1991-01-01" },
  { label: "40代", defaultDob: "1981-01-01" },
  { label: "50代", defaultDob: "1971-01-01" },
  { label: "60代〜", defaultDob: "1961-01-01" },
];

// 入力途中データの一時保存用LocalStorageキー（予定確認や画面切り替えによるリセット防止）
const TRIAL_FORM_DRAFT_KEY = "swim_partners_trial_form_draft_v1";
const TRIAL_WEB_SESSION_KEY = "swim_partners_web_session_id";

// Web流入（非LIFF）時の匿名セッションIDを取得または新規発行する
const getOrCreateWebSessionId = (): string => {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.sessionStorage.getItem(TRIAL_WEB_SESSION_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `web_${crypto.randomUUID()}`
        : `web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(TRIAL_WEB_SESSION_KEY, generated);
    return generated;
  } catch {
    return "";
  }
};

// 電話番号・フリガナの検証は src/lib/trial-form-utils.ts を使用
const normalizePhoneInput = normalizeTrialPhoneInput;
const isValidPhoneInput = isValidTrialPhoneInput;

export default function BookingForm() {
  const [isLiffReady, setIsLiffReady] = useState(false);
  const [isLiffEnvironment, setIsLiffEnvironment] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [termsText, setTermsText] = useState<string | null>(null);

  // 2人目入力欄の展開トグル（初期値: 折りたたみ）
  const [showSecondStudent, setShowSecondStudent] = useState(false);
  // ご紹介者入力欄の展開トグル（初期値: 折りたたみ、誤入力・誤認を防止）
  const [hasReferrer, setHasReferrer] = useState(false);
  const referrerInputRef = useRef<HTMLInputElement>(null);
  // 項目別初回フォーカス記録（重複送信防止）
  const trackedFocusFieldsRef = useRef<Set<string>>(new Set());
  // フォーム表示・入力開始イベントの重複送信防止
  const hasTrackedViewRef = useRef(false);
  const hasTrackedStartRef = useRef(false);
  // 第2・第3希望日時の展開トグル（初期値: 折りたたみで縦幅を短縮）
  const [showExtraDates, setShowExtraDates] = useState(false);
  // 大まかな時間帯・継続時間帯・ご要望の任意詳細折りたたみトグル（初期値: 折りたたみ）
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  // 送信成功フラグ（サンクス画面の表示制御）
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedName, setSubmittedName] = useState("");
  const [submittedLineLinkUrl, setSubmittedLineLinkUrl] = useState<string | null>(null);
  const [submittedCustomerSelectUrl, setSubmittedCustomerSelectUrl] = useState<string | null>(null);

  // 確認画面（Confirmation Step）の表示制御フラグ
  const [isConfirming, setIsConfirming] = useState(false);

  // フォーム入力値の状態管理
  const [formData, setFormData] = useState({
    name: "",
    kana: "",
    dob: "",
    gender: "",
    name2: "",
    kana2: "",
    dob2: "",
    gender2: "",
    email: "",
    phone: "",
    station: "",
    date1: "",
    date1Undecided: false,
    time1Start: "",
    time1End: "",
    time1Slot: "",
    date2: "",
    time2Start: "",
    time2End: "",
    time2Slot: "",
    date3: "",
    time3Start: "",
    time3End: "",
    time3Slot: "",
    availableTimes: "",
    skillLevel: "",
    frequency: "まずは体験してから決めたい",
    notes: "",
    referrerName: "",
    agreed: false
  });

  // 大まかな時間帯プリセットのチェックボックス選択状態
  const [selectedTimeSlots, setSelectedTimeSlots] = useState<string[]>([]);
  // 日程未定時の希望スタート時期プリセット（任意選択）
  const [selectedStartTiming, setSelectedStartTiming] = useState<string>("");
  // 詳細な時間指定モードの表示切り替えフラグ
  const [customTimeMode1, setCustomTimeMode1] = useState(false);
  const [customTimeMode2, setCustomTimeMode2] = useState(false);
  const [customTimeMode3, setCustomTimeMode3] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<TrialFormFieldError[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<TrialFormFieldKey, string>>>({});

  // 英語水泳コース（/english-swim 経由 ?course=english_swim）判定フラグ
  const [isEnglishSwimCourse, setIsEnglishSwimCourse] = useState(false);
  // 英語コース選択時の表示言語（通常コース時は常に日本語 "ja" を使用）
  const [formLocale, setFormLocale] = useState<TrialFormLocale>("ja");
  const activeLocale: TrialFormLocale = isEnglishSwimCourse ? formLocale : "ja";
  const t = getTrialFormText(activeLocale);
  const englishPricingLines = getEnglishSwimPricingLines(activeLocale);

  // 商圏LP（/personal_swim/[area]）から引き継いだエリア・施設コンテキスト
  const [lpContext, setLpContext] = useState<{
    slug: string;
    areaName: string;
    facilityName: string;
    suggestedStation: string;
  } | null>(null);

  // 下書き復元完了フラグ（初期ロード時の空データによる上書き保存を防止）
  const [isDraftRestored, setIsDraftRestored] = useState(false);

  // 1. 初回マウント時: 入力途中データ（下書き）の自動復元 ＋ URLクエリ（エリア・施設・紹介者等）の引き継ぎ
  useEffect(() => {
    if (typeof window === "undefined") {
      setIsDraftRestored(true);
      return;
    }

    let restoredStation = "";
    let restoredReferrer = "";
    let restoredFormData: Partial<typeof formData> | null = null;

    // 下書きJSON復元は独立したtry/catchで実行し、破損時もURLクエリ引き継ぎを継続する
    try {
      const savedDraft = localStorage.getItem(TRIAL_FORM_DRAFT_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          if (parsed.formData && typeof parsed.formData === "object" && !Array.isArray(parsed.formData)) {
            restoredFormData = parsed.formData;
            restoredStation = typeof parsed.formData.station === "string" ? parsed.formData.station : "";
            restoredReferrer = typeof parsed.formData.referrerName === "string" ? parsed.formData.referrerName : "";
            if (
              (typeof parsed.formData.date2 === "string" && parsed.formData.date2.trim()) ||
              (typeof parsed.formData.date3 === "string" && parsed.formData.date3.trim())
            ) {
              setShowExtraDates(true);
            }
            if (
              (typeof parsed.formData.availableTimes === "string" && parsed.formData.availableTimes.trim()) ||
              (typeof parsed.formData.notes === "string" && parsed.formData.notes.trim())
            ) {
              setShowOptionalDetails(true);
            }
          }
          if (Array.isArray(parsed.selectedTimeSlots)) {
            setSelectedTimeSlots(parsed.selectedTimeSlots);
            if (parsed.selectedTimeSlots.length > 0) {
              setShowOptionalDetails(true);
            }
          }
          if (typeof parsed.selectedStartTiming === "string") {
            setSelectedStartTiming(parsed.selectedStartTiming);
          }
          if (typeof parsed.showSecondStudent === "boolean") {
            setShowSecondStudent(parsed.showSecondStudent);
          }
          if (typeof parsed.hasReferrer === "boolean") {
            setHasReferrer(parsed.hasReferrer);
          }
          if (typeof parsed.customTimeMode1 === "boolean") setCustomTimeMode1(parsed.customTimeMode1);
          if (typeof parsed.customTimeMode2 === "boolean") setCustomTimeMode2(parsed.customTimeMode2);
          if (typeof parsed.customTimeMode3 === "boolean") setCustomTimeMode3(parsed.customTimeMode3);
        } else {
          localStorage.removeItem(TRIAL_FORM_DRAFT_KEY);
        }
      }
    } catch (e) {
      console.warn("破損した下書きデータを破棄しました:", e);
      try {
        localStorage.removeItem(TRIAL_FORM_DRAFT_KEY);
      } catch {
        // ストレージ削除不可時は無視して続行
      }
    }

    // URLパラメータ解析（LIFF有無・下書き破損に関わらず同期解析）
    let autoStation = "";
    let autoSkillPreset = "";
    let refFromUrl = "";
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const courseParam = urlParams.get("course")?.trim() || "";
      const areaParam = urlParams.get("area")?.trim() || "";
      const fromParam = urlParams.get("from")?.trim() || "";
      const stationParam = (urlParams.get("station") || urlParams.get("facility") || "").trim();
      refFromUrl = (urlParams.get("ref") || urlParams.get("referrer") || "").trim();
      const fallbackUid = (urlParams.get("userId") || urlParams.get("line_user_id") || urlParams.get("uid") || "").trim();

      const langParam = urlParams.get("lang")?.trim() || "";
      if (courseParam === "english_swim") {
        setIsEnglishSwimCourse(true);
        setFormLocale(resolveInitialTrialLocale({ isEnglishSwimCourse: true, langParam }));
      }

      // 記事経由（?from=<slug>）の場合は、未入力時にお悩みチップを自動プリセット
      const matchedArticlePreset = resolveArticleSkillPreset(fromParam);
      const restoredSkill =
        typeof restoredFormData?.skillLevel === "string" ? restoredFormData.skillLevel : "";
      if (matchedArticlePreset && !restoredSkill.trim()) {
        autoSkillPreset = matchedArticlePreset.presetSkill;
      }

      // 既知商圏に一致する場合のみエリア名を確定（未知?area=単独での誤補完を防止）
      const matchedArea = areaParam ? getAreaBySlugOrId(areaParam) : undefined;
      const areaName = matchedArea ? matchedArea.areaName.split("（")[0] : "";

      if (matchedArea || stationParam) {
        const suggestedStation = stationParam
          ? (areaName ? `${areaName}（${stationParam}周辺）` : `${stationParam}周辺`)
          : areaName;

        setLpContext({
          slug: matchedArea?.slug || "",
          areaName,
          facilityName: stationParam,
          suggestedStation,
        });

        if (!restoredStation.trim() && suggestedStation) {
          autoStation = suggestedStation;
        }
      }

      if (refFromUrl && !restoredReferrer.trim()) {
        setHasReferrer(true);
      }
      if (fallbackUid) {
        setUserId(fallbackUid);
      }
    } catch (e) {
      console.warn("URLパラメータ解析をスキップしました:", e);
    }

    setFormData(prev => ({
      ...prev,
      ...(restoredFormData || {}),
      frequency:
        typeof restoredFormData?.frequency === "string" && restoredFormData.frequency.trim()
          ? restoredFormData.frequency
          : prev.frequency || "まずは体験してから決めたい",
      ...(autoStation ? { station: autoStation } : {}),
      ...(autoSkillPreset ? { skillLevel: autoSkillPreset } : {}),
      ...(refFromUrl && !restoredReferrer.trim() ? { referrerName: refFromUrl } : {}),
    }));

    setIsDraftRestored(true);
  }, []);

  // 2. 入力値変更時: 入力途中データを端末内（localStorage）へ自動保存
  useEffect(() => {
    if (!isDraftRestored || isSubmitted) return;
    try {
      if (typeof window !== "undefined") {
        // いずれかの項目に値が入っている場合のみ保存（デフォルト値は除外）
        const hasValues = Object.entries(formData).some(([key, val]) => {
          if (key === "agreed") return false;
          if (key === "date1Undecided") return val === true;
          if (key === "frequency" && val === "まずは体験してから決めたい") return false;
          return typeof val === "string" && val.trim().length > 0;
        });

        if (hasValues || selectedTimeSlots.length > 0 || Boolean(selectedStartTiming)) {
          const draftPayload = {
            formData,
            selectedTimeSlots,
            selectedStartTiming,
            showSecondStudent,
            hasReferrer,
            customTimeMode1,
            customTimeMode2,
            customTimeMode3,
            updatedAt: new Date().toISOString()
          };
          localStorage.setItem(TRIAL_FORM_DRAFT_KEY, JSON.stringify(draftPayload));
        }
      }
    } catch (e) {
      console.warn("下書き自動保存をスキップしました:", e);
    }
  }, [
    formData,
    selectedTimeSlots,
    selectedStartTiming,
    showSecondStudent,
    hasReferrer,
    customTimeMode1,
    customTimeMode2,
    customTimeMode3,
    isDraftRestored,
    isSubmitted
  ]);

  // LIFF初期化 & Webハイブリッド対応
  useEffect(() => {
    let isMounted = true;

    const initLiff = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const refFromUrl = urlParams.get("ref") || urlParams.get("referrer") || "";

        // アクセストラッキング送信用ヘルパー関数（Web匿名セッションID・GA4/Google広告アトリビューションも含める）
        const capturedAttribution = captureAndPersistClientAttribution();
        const trackViewAccess = (uid?: string, dName?: string) => {
          try {
            const webSessionId = getOrCreateWebSessionId();
            fetch("/api/liff-tracking", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                userId: uid || undefined,
                sessionId: webSessionId || undefined,
                displayName: dName || undefined,
                formType: "trial",
                pageUrl: window.location.href,
                utmSource: capturedAttribution.utmSource || urlParams.get("utm_source") || undefined,
                utmMedium: capturedAttribution.utmMedium || urlParams.get("utm_medium") || undefined,
                utmCampaign: capturedAttribution.utmCampaign || urlParams.get("utm_campaign") || undefined,
                referrerName: refFromUrl || undefined,
                metadata: {
                  ga_client_id: capturedAttribution.gaClientId || undefined,
                  ga_session_id: capturedAttribution.gaSessionId || undefined,
                  gclid: capturedAttribution.gclid || undefined,
                  wbraid: capturedAttribution.wbraid || undefined,
                  gbraid: capturedAttribution.gbraid || undefined,
                  utm_term: capturedAttribution.utmTerm || undefined,
                  utm_content: capturedAttribution.utmContent || undefined,
                  landing_page: capturedAttribution.landingPage || undefined,
                },
              }),
            }).catch(() => {});
          } catch (_) {}
        };

        const liffId = process.env.NEXT_PUBLIC_TRIAL_LIFF_ID || process.env.NEXT_PUBLIC_LIFF_ID;
        const skipLiffForPublicWeb = shouldSkipLiffInitOnHost(window.location.hostname);

        // 公開Webサイトドメイン、またはLIFF ID未設定の場合はLIFF初期化・LINEログインを行わずWebモードで即座に動作
        if (!liffId || skipLiffForPublicWeb) {
          const fallbackUid = urlParams.get("userId") || urlParams.get("line_user_id") || urlParams.get("uid");
          if (fallbackUid && isMounted) {
            setUserId(fallbackUid);
          }
          if (refFromUrl && isMounted) {
            setFormData(prev => prev.referrerName ? prev : { ...prev, referrerName: refFromUrl });
            setHasReferrer(true);
          }
          trackViewAccess(fallbackUid || undefined);
          if (isMounted) {
            setIsLiffReady(true);
            setIsLiffEnvironment(false);
          }
          return;
        }

        // LIFF初期化がハングしてフォーム表示をブロックしないよう4000msでタイムアウト保護
        let liffInitTimer: number | undefined;
        try {
          await Promise.race([
            liff.init({ liffId }),
            new Promise<never>((_, reject) => {
              liffInitTimer = window.setTimeout(() => {
                reject(new Error("LIFF init timeout (4000ms)"));
              }, 4000);
            }),
          ]);
        } finally {
          if (liffInitTimer !== undefined) {
            window.clearTimeout(liffInitTimer);
          }
        }

        if (!isMounted) return;

        if (refFromUrl) {
          setFormData(prev => prev.referrerName ? prev : { ...prev, referrerName: refFromUrl });
          setHasReferrer(true);
        }

        if (liff.isLoggedIn()) {
          setIsLiffEnvironment(true);
          try {
            const profile = await liff.getProfile();
            setUserId(profile.userId);

            // LIFFアクセスログの記録と閲覧タグの自動付与（非同期・ノンブロッキング）
            trackViewAccess(profile.userId, profile.displayName);
          } catch (profileErr) {
            console.warn("LIFF profile fetch error:", profileErr);
            trackViewAccess();
          }
        } else {
          // LIFF環境下かつ未ログインの場合、LINE内ブラウザであればログイン遷移可能だが、
          // 通常のWebブラウザからのアクセスを遮断しないため、Webモードとして続行
          // URLパラメータからのuserId取得フォールバック
          const fallbackUid = urlParams.get("userId") || urlParams.get("line_user_id") || urlParams.get("uid");
          if (fallbackUid) {
            setUserId(fallbackUid);
          }

          // 未ログイン・外部ブラウザ時でもトラッキングを送信
          trackViewAccess(fallbackUid || undefined);

          if (liff.isInClient()) {
            const redirectUri = window.location.origin + window.location.pathname + window.location.search;
            liff.login({ redirectUri });
            return;
          }
          setIsLiffEnvironment(false);
        }
      } catch (error: any) {
        console.warn("LIFF初期化スキップ（Web直接予約モードで動作します）:", error);
        // LIFFの初期化失敗時もURLパラメータからuserIdを取得
        try {
          const urlParams = new URLSearchParams(window.location.search);
          const fallbackUid = urlParams.get("userId") || urlParams.get("line_user_id") || urlParams.get("uid");
          if (fallbackUid) {
            setUserId(fallbackUid);
          }
          const refFromUrl = urlParams.get("ref") || urlParams.get("referrer") || "";
          if (refFromUrl) {
            setFormData(prev => prev.referrerName ? prev : { ...prev, referrerName: refFromUrl });
            setHasReferrer(true);
          }

          // 初期化エラー時もトラッキング記録
          const fallbackAttribution = captureAndPersistClientAttribution();
          fetch("/api/liff-tracking", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: fallbackUid || undefined,
              sessionId: getOrCreateWebSessionId() || undefined,
              formType: "trial",
              pageUrl: window.location.href,
              utmSource: fallbackAttribution.utmSource || urlParams.get("utm_source") || undefined,
              utmMedium: fallbackAttribution.utmMedium || urlParams.get("utm_medium") || undefined,
              utmCampaign: fallbackAttribution.utmCampaign || urlParams.get("utm_campaign") || undefined,
              referrerName: refFromUrl || undefined,
              metadata: {
                ga_client_id: fallbackAttribution.gaClientId || undefined,
                ga_session_id: fallbackAttribution.gaSessionId || undefined,
                gclid: fallbackAttribution.gclid || undefined,
                wbraid: fallbackAttribution.wbraid || undefined,
                gbraid: fallbackAttribution.gbraid || undefined,
                utm_term: fallbackAttribution.utmTerm || undefined,
                utm_content: fallbackAttribution.utmContent || undefined,
                landing_page: fallbackAttribution.landingPage || undefined,
              },
            }),
          }).catch(() => {});
        } catch (_) {}
        // LIFFの初期化失敗時もWebブラウザとしてフォーム送信可能にする
        setIsLiffEnvironment(false);
      } finally {
        if (isMounted) {
          setIsLiffReady(true);
        }
      }
    };

    const fetchTerms = async () => {
      try {
        const res = await fetch("/api/public/terms");
        if (res.ok) {
          const data = await res.json();
          if (isMounted) setTermsText(data.terms);
        } else {
          if (isMounted) setTermsText("利用規約の読み込みに失敗しました。");
        }
      } catch (error) {
        if (isMounted) setTermsText("利用規約の読み込みに失敗しました。");
      }
    };

    initLiff();
    fetchTerms();

    return () => {
      isMounted = false;
    };
  }, []);

  // フォーム確認画面閲覧中の離脱（未申込）検知ビーコン
  useEffect(() => {
    if (!isConfirming || isSubmitted) return;

    const handleConfirmAbandon = () => {
      const webSessionId = getOrCreateWebSessionId();
      if (userId || webSessionId) {
        try {
          const payload = JSON.stringify({
            userId: userId || undefined,
            sessionId: webSessionId || undefined,
            step: "abandon",
            formType: "trial_confirm",
            displayName: formData.name.trim() || undefined,
            pageUrl: window.location.href,
          });
          if (navigator.sendBeacon) {
            navigator.sendBeacon("/api/liff-tracking", new Blob([payload], { type: "application/json" }));
          }
        } catch (_) {}
      }
    };

    window.addEventListener("pagehide", handleConfirmAbandon);
    return () => {
      window.removeEventListener("pagehide", handleConfirmAbandon);
    };
  }, [isConfirming, isSubmitted, userId, formData.name]);

  // 案D: 確認画面到達から30分経過しても未完了の場合、クライアント側から即時判定をトリガー
  // （LIFFを閉じた場合は案BのWebhook／リクエスト便乗で回収されるハイブリッド構成）
  useEffect(() => {
    if (!isConfirming || isSubmitted) return;

    // 確認到達ログのサーバー記録ラグを考慮し、30分＋5秒で着火させる
    const CONFIRM_30M_DELAY_MS = 30 * 60 * 1000 + 5000;
    const confirmedEnteredAt = Date.now();
    let hasTriggered = false;

    const triggerConfirm30mCheck = () => {
      if (hasTriggered || isSubmitted || isSubmittingRef.current) return;
      hasTriggered = true;

      fetch("/api/liff-tracking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: userId || undefined,
          step: "confirm_30m_check",
          formType: "trial_confirm",
          displayName: formData.name.trim() || undefined,
          pageUrl: window.location.href,
        }),
      }).catch(() => {});
    };

    const timerId = window.setTimeout(() => {
      triggerConfirm30mCheck();
    }, CONFIRM_30M_DELAY_MS);

    // モバイル等でバックグラウンド中にsetTimeoutがスリープし、30分経過後に画面へ戻った場合にも着火
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - confirmedEnteredAt >= CONFIRM_30M_DELAY_MS) {
          triggerConfirm30mCheck();
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isConfirming, isSubmitted, userId, formData.name]);

  // フォーム表示完了時の段階イベント（sp_form_event: view）を1回送信
  useEffect(() => {
    if (!isLiffReady || hasTrackedViewRef.current) return;
    hasTrackedViewRef.current = true;
    pushFormStepEvent({
      formType: "trial",
      step: "view",
      isLiff: isLiffEnvironment,
    });
  }, [isLiffReady, isLiffEnvironment]);

  // 該当フィールドのエラー状態を解除するヘルパー
  const clearFieldError = (field: TrialFormFieldKey) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setValidationErrors((prev) => {
      if (!prev.some((e) => e.field === field)) return prev;
      return prev.filter((e) => e.field !== field);
    });
  };

  // 指定フィールドへスムーズスクロール＆フォーカスするヘルパー
  const focusFieldById = (id: string) => {
    const el =
      document.getElementById(id) ||
      (id === "date1"
        ? document.getElementById("undecided-slots-box") ||
          document.getElementById("date1Undecided")
        : null);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof (el as HTMLElement).focus === "function") {
        (el as HTMLElement).focus({ preventScroll: true });
      }
    } else {
      window.scrollTo({ top: 120, behavior: "smooth" });
    }
  };

  // 入力変更ハンドラ
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target as HTMLInputElement;
    const checked = (e.target as HTMLInputElement).checked;
    const nextValue = type === 'checkbox' ? checked : value;
    
    setFormData(prev => ({
      ...prev,
      [name]: nextValue,
      // 日付・時間帯を直接入力した場合は「日程未定」を自動解除
      ...(name === "date1" && typeof nextValue === "string" && nextValue.trim()
        ? { date1Undecided: false }
        : {}),
    }));

    // 入力修正時に該当フィールドのエラー表示を即時解除
    if (
      name === "station" ||
      name === "date1" ||
      name === "skillLevel" ||
      name === "name" ||
      name === "kana" ||
      name === "kana2" ||
      name === "email" ||
      name === "phone" ||
      name === "referrerName" ||
      name === "agreed"
    ) {
      clearFieldError(name);
    }
  };

  // 第1希望日時の「未定（相談して決めたい）」切替ハンドラ
  const handleToggleDate1Undecided = (undecided: boolean) => {
    setFormData(prev => ({
      ...prev,
      date1Undecided: undecided,
      ...(undecided
        ? { date1: "", time1Start: "", time1End: "", time1Slot: "" }
        : {}),
    }));
    if (undecided) {
      setCustomTimeMode1(false);
      clearFieldError("date1");
    }
  };

  // 英語コース時の表示言語切替ハンドラ（表示中のエラー文言も即時再評価）
  const handleSwitchLocale = (nextLocale: TrialFormLocale) => {
    setFormLocale(nextLocale);
    if (validationErrors.length > 0) {
      const revalidated = validateTrialFormInput(
        {
          station: formData.station,
          date1: formData.date1,
          date1Undecided: formData.date1Undecided,
          selectedTimeSlots,
          availableTimes: formData.availableTimes,
          skillLevel: formData.skillLevel,
          name: formData.name,
          kana: formData.kana,
          showSecondStudent,
          kana2: formData.kana2,
          email: formData.email,
          phone: formData.phone,
          referrerName: formData.referrerName,
          agreed: formData.agreed,
        },
        nextLocale
      );
      setValidationErrors(revalidated.errors);
      setFieldErrors(revalidated.fieldErrorMap);
    }
  };

  // フォーカスアウト（blur）時の自動正規化＋やさしい形式チェック
  const handleFieldBlur = (field: "kana" | "email" | "phone") => {
    if (field === "kana") {
      const normalized =
        activeLocale === "en"
          ? formData.kana.trim().replace(/\s+/g, " ")
          : normalizeTrialKanaInput(formData.kana);
      if (normalized !== formData.kana) {
        setFormData(prev => ({ ...prev, kana: normalized }));
      }
      if (activeLocale === "en") {
        if (normalized && normalized.includes("@")) {
          setFieldErrors(prev => ({
            ...prev,
            kana: t.kanaEmailInlineError,
          }));
        } else if (normalized && !TRIAL_KANA_EN_REGEX.test(normalized)) {
          setFieldErrors(prev => ({
            ...prev,
            kana: t.kanaAlphaInlineError,
          }));
        } else if (normalized) {
          clearFieldError("kana");
        }
      } else if (normalized && !TRIAL_KANA_REGEX.test(normalized)) {
        setFieldErrors(prev => ({
          ...prev,
          kana: normalized.includes("@")
            ? "メールアドレスが入力されています。ひらがなまたはカタカナでご入力ください。"
            : /[a-zA-Z]/.test(normalized)
              ? "英字（ローマ字）が含まれています。ひらがなまたはカタカナでご入力ください。"
              : "全角カタカナまたはひらがなでご入力ください。"
        }));
      } else if (normalized) {
        clearFieldError("kana");
      }
    } else if (field === "email") {
      const normalized = normalizeTrialEmailInput(formData.email);
      if (normalized !== formData.email) {
        setFormData(prev => ({ ...prev, email: normalized }));
      }
      if (normalized && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        setFieldErrors(prev => ({
          ...prev,
          email: t.emailBlurError
        }));
      } else if (normalized) {
        clearFieldError("email");
      }
    } else if (field === "phone") {
      const normalized = normalizePhoneInput(formData.phone);
      if (normalized !== formData.phone) {
        setFormData(prev => ({ ...prev, phone: normalized }));
      }
      if (normalized && !isValidPhoneInput(normalized)) {
        setFieldErrors(prev => ({
          ...prev,
          phone: t.phoneBlurError
        }));
      }
    }
  };

  // クイック選択チップのクリックハンドラ（お悩み・目標をワンタップで追記）
  const handleQuickChipClick = (chipText: string) => {
    const separator = activeLocale === "en" ? ", " : "、";
    setFormData(prev => {
      const current = prev.skillLevel.trim();
      if (!current) {
        return { ...prev, skillLevel: chipText };
      }
      if (current.includes(chipText)) {
        // 既に含まれている場合は削除
        const updated = current
          .split(/[、,]/)
          .map(s => s.trim())
          .filter(s => s && s !== chipText)
          .join(separator);
        return { ...prev, skillLevel: updated };
      } else {
        // 追記
        return { ...prev, skillLevel: `${current}${separator}${chipText}` };
      }
    });
    clearFieldError("skillLevel");
  };

  // 各希望日時の大まかな時間帯プリセット選択
  const handleSlotSelect = (target: 1 | 2 | 3, slotValue: string) => {
    if (target === 1) {
      setFormData(prev => ({
        ...prev,
        time1Slot: prev.time1Slot === slotValue ? "" : slotValue,
        time1Start: "",
        time1End: ""
      }));
      setCustomTimeMode1(false);
    } else if (target === 2) {
      setFormData(prev => ({
        ...prev,
        time2Slot: prev.time2Slot === slotValue ? "" : slotValue,
        time2Start: "",
        time2End: ""
      }));
      setCustomTimeMode2(false);
    } else if (target === 3) {
      setFormData(prev => ({
        ...prev,
        time3Slot: prev.time3Slot === slotValue ? "" : slotValue,
        time3Start: "",
        time3End: ""
      }));
      setCustomTimeMode3(false);
    }
  };

  // 調整可能な大まかな時間枠チェックボックスのトグル
  const handleTimeSlotCheckboxToggle = (slot: string) => {
    setSelectedTimeSlots(prev => {
      const next = prev.includes(slot) ? prev.filter(s => s !== slot) : [...prev, slot];
      if (next.length > 0) {
        clearFieldError("date1");
      }
      return next;
    });
  };

  // 入力値バリデーション（不足・形式エラーを全件一括検証し、最初のエラー欄へスクロール）
  const validateForm = (): boolean => {
    setSubmitError(null);

    const result = validateTrialFormInput(
      {
        station: formData.station,
        date1: formData.date1,
        date1Undecided: formData.date1Undecided,
        selectedTimeSlots,
        availableTimes: formData.availableTimes,
        skillLevel: formData.skillLevel,
        name: formData.name,
        kana: formData.kana,
        showSecondStudent,
        kana2: formData.kana2,
        email: formData.email,
        phone: formData.phone,
        referrerName: formData.referrerName,
        agreed: formData.agreed,
      },
      activeLocale
    );

    if (!result.isValid) {
      setValidationErrors(result.errors);
      setFieldErrors(result.fieldErrorMap);
      const firstError = result.errors[0];
      sendFormTrackingEvent({
        formType: "trial",
        step: "submit_error",
        lineUserId: userId,
        metadata: {
          field: firstError.field,
          errorCount: result.errors.length,
          errorFields: result.errors.map((e) => e.field).join(","),
        },
      });
      focusFieldById(firstError.field);
      return false;
    }

    setValidationErrors([]);
    setFieldErrors({});
    return true;
  };

  // 確認画面へ進む処理（確認ログ・trial_form_confirmedタグ自動付与）
  const handleProceedToConfirm = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!validateForm()) return;

    setSubmitError(null);
    setIsConfirming(true);
    window.scrollTo({ top: 80, behavior: "smooth" });

    // 確認画面到達をトラッキングAPIへ非同期通知（trial_form_confirmedタグを付与）
    fetch("/api/liff-tracking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: userId || undefined,
        sessionId: getOrCreateWebSessionId() || undefined,
        step: "confirm",
        formType: "trial_confirm",
        displayName: formData.name.trim() || undefined,
        pageUrl: window.location.href,
        referrerName: formData.referrerName.trim() || undefined,
      }),
    }).catch(() => {});

    // GTM dataLayer へ確認画面到達を送信（PII は含めない）
    pushFormStepEvent({
      formType: "trial",
      step: "confirm",
      isLiff: isLiffEnvironment,
    });
  };

  // 編集に戻る
  const handleBackToEdit = () => {
    setIsConfirming(false);
    window.scrollTo({ top: 120, behavior: "smooth" });
  };

  // フォーム最終送信処理（LIFF/Webハイブリッド）
  const handleFinalSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting) return;
    setSubmitError(null);

    // 送信直前の再バリデーション
    if (!validateForm()) {
      setIsConfirming(false);
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    // 調整可能な時間帯（曜日・時間帯チップ、希望スタート時期チップ、自由記述の合成）
    const combinedAvailableTimes = formatTrialAvailableTimes({
      selectedTimeSlots,
      selectedStartTiming: formData.date1Undecided ? selectedStartTiming : null,
      freeText: formData.availableTimes,
    });

    const attribution = captureAndPersistClientAttribution();
    const resolvedChannel = resolveAcquisitionChannel({
      referrerName: formData.referrerName.trim() || null,
      utmSource: attribution.utmSource || null,
      utmMedium: attribution.utmMedium || null,
      isLiff: isLiffEnvironment,
    });

    const payload = {
      userId: userId || null, // Webブラウザ時はnull許容
      webSessionId: getOrCreateWebSessionId() || undefined,
      name: formData.name.trim(),
      kana: formData.kana.trim(),
      dob: formData.dob,
      gender: formData.gender,
      name2: showSecondStudent ? formData.name2.trim() : "",
      kana2: showSecondStudent ? formData.kana2.trim() : "",
      dob2: showSecondStudent ? formData.dob2 : "",
      gender2: showSecondStudent ? formData.gender2 : "",
      email: formData.email.trim(),
      phone: normalizePhoneInput(formData.phone),
      station: formData.station.trim(),
      availableTimes: combinedAvailableTimes,
      skillLevel: formData.skillLevel.trim(),
      frequency: formData.frequency,
      notes: (() => {
        const trimmedNotes = formData.notes.trim();
        if (!isEnglishSwimCourse) return trimmedNotes;
        const englishCourseLabel = "【希望コース: 英語×マンツーマン水泳（English Swim／モニター体験 8,000円）】";
        if (trimmedNotes.includes("英語×マンツーマン水泳") || trimmedNotes.includes("English Swim")) {
          return trimmedNotes;
        }
        return trimmedNotes ? `${englishCourseLabel}\n${trimmedNotes}` : englishCourseLabel;
      })(),
      referrerName: formData.referrerName.trim(),
      date1Undecided: formData.date1Undecided,
      datetime1: formatTrialDateTime({
        isUndecided: formData.date1Undecided,
        date: formData.date1,
        start: formData.time1Start,
        end: formData.time1End,
        slot: formData.time1Slot,
      }),
      datetime2: formatTrialDateTime({
        date: formData.date2,
        start: formData.time2Start,
        end: formData.time2End,
        slot: formData.time2Slot,
      }),
      datetime3: formatTrialDateTime({
        date: formData.date3,
        start: formData.time3Start,
        end: formData.time3End,
        slot: formData.time3Slot,
      }),
      date1: formData.date1Undecided ? "" : formData.date1,
      time1Start: formData.date1Undecided ? "" : (formData.time1Start || (formData.time1Slot ? formData.time1Slot : "")),
      time1End: formData.date1Undecided ? "" : formData.time1End,
      date2: formData.date2,
      time2Start: formData.time2Start || (formData.time2Slot ? formData.time2Slot : ""),
      time2End: formData.time2End,
      date3: formData.date3,
      time3Start: formData.time3Start || (formData.time3Slot ? formData.time3Slot : ""),
      time3End: formData.time3End,
      channel: resolvedChannel.channel,
      aiSearchProvider: resolvedChannel.aiProvider || undefined,
      source: isLiffEnvironment
        ? "LINE/LIFF体験予約フォーム"
        : resolvedChannel.isAiSearch && resolvedChannel.aiProvider
          ? `Web体験予約フォーム（AI検索: ${resolvedChannel.aiProvider}）`
          : "Web体験予約フォーム",
      gaClientId: attribution.gaClientId || undefined,
      gaSessionId: attribution.gaSessionId || undefined,
      gclid: attribution.gclid || undefined,
      wbraid: attribution.wbraid || undefined,
      gbraid: attribution.gbraid || undefined,
      utmSource: attribution.utmSource || undefined,
      utmMedium: attribution.utmMedium || undefined,
      utmCampaign: attribution.utmCampaign || undefined,
      utmTerm: attribution.utmTerm || undefined,
      utmContent: attribution.utmContent || undefined,
      landingPage: attribution.landingPage || undefined,
    };

    try {
      const response = await fetch("/api/trial-booking", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        const resData = await response.json().catch(() => ({}));
        if (typeof resData?.lineLinkUrl === "string" && resData.lineLinkUrl.trim()) {
          setSubmittedLineLinkUrl(resData.lineLinkUrl.trim());
        }
        if (typeof resData?.customerSelectUrl === "string" && resData.customerSelectUrl.trim()) {
          setSubmittedCustomerSelectUrl(resData.customerSelectUrl.trim());
        }

        // 申込完了時に一時保存データを安全に削除
        try {
          if (typeof window !== "undefined") {
            localStorage.removeItem(TRIAL_FORM_DRAFT_KEY);
          }
        } catch (_) {}

        setSubmittedName(formData.name.trim());
        setIsSubmitted(true);
        setIsConfirming(false);
        window.scrollTo({ top: 0, behavior: "smooth" });

        // GTM dataLayer へ体験予約完了イベントを送信（PII は含めない）
        pushDataLayer({
          event: "trial_booking_complete",
          form_type: "trial",
          is_liff: isLiffEnvironment,
          lesson_area: formData.station.trim() || undefined,
          date_undecided: formData.date1Undecided,
        });
        pushFormStepEvent({
          formType: "trial",
          step: "complete",
          isLiff: isLiffEnvironment,
          metadata: {
            date_undecided: formData.date1Undecided,
          },
        });

        // LIFFクライアント内の場合は一定時間後に閉じる案内または自動クローズ
        if (typeof liff !== "undefined" && liff.isInClient && liff.isInClient()) {
          setTimeout(() => {
            try {
              liff.closeWindow();
            } catch (closeErr) {
              console.log("liff.closeWindow skipped");
            }
          }, 3000);
        }
      } else {
        const errorData = await response.json().catch(() => ({}));
        setSubmitError(errorData.error || t.submitFallbackError);
        window.scrollTo({ top: 120, behavior: "smooth" });
      }
    } catch (error: any) {
      console.error("送信エラー:", error);
      setSubmitError(t.networkError);
      window.scrollTo({ top: 120, behavior: "smooth" });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // 後方互換ラッパー
  const handleSubmit = (e: React.FormEvent) => {
    handleProceedToConfirm(e);
  };

  // ローディング表示
  if (!isLiffReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-transparent p-4">
        <div className="text-center space-y-3">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-[#0E4D64] border-t-transparent"></div>
          <p className="text-sm font-medium text-[#475569]">{t.loading}</p>
        </div>
      </div>
    );
  }

  // 送信完了サンクス画面
  if (isSubmitted) {
    const backHref = lpContext?.slug
      ? `/personal_swim/${lpContext.slug}`
      : isEnglishSwimCourse
        ? "/english-swim"
        : "https://swim-partners.com/";
    const backLabel = lpContext?.slug
      ? `${lpContext.areaName}の案内ページへ戻る`
      : isEnglishSwimCourse
        ? t.backToEnglishLp
        : t.backToOfficial;
    const thanksLineHref = buildLineCtaHref({ type: "apply", pos: "trial_thanks", page: "/trial" });

    return (
      <div className="min-h-screen bg-transparent py-10 px-4 sm:px-6 font-sans">
        <div className="max-w-lg mx-auto space-y-6">
          {/* 英語コース選択時のみ表示する日英切替トグル */}
          {isEnglishSwimCourse && (
            <div className="flex justify-end">
              <div
                role="group"
                aria-label="Language switcher"
                className="inline-flex items-center rounded-full bg-white/94 border border-[#CBE6F0] p-0.5 text-[11px] font-bold"
              >
                <button
                  type="button"
                  onClick={() => handleSwitchLocale("en")}
                  className={`px-3 py-1 rounded-full transition-colors ${
                    activeLocale === "en"
                      ? "bg-[#0E4D64] text-white"
                      : "text-[#475569] hover:text-[#0E4D64]"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchLocale("ja")}
                  className={`px-3 py-1 rounded-full transition-colors ${
                    activeLocale === "ja"
                      ? "bg-[#0E4D64] text-white"
                      : "text-[#475569] hover:text-[#0E4D64]"
                  }`}
                >
                  日本語
                </button>
              </div>
            </div>
          )}

          {/* 3ステップ進捗インジケータ（完了） */}
          <nav aria-label={t.stepsAriaLabel} className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-3">
            <ol className="grid grid-cols-3 gap-1.5 text-center text-[11px] sm:text-xs font-bold">
              <li className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-full bg-[#E6F4F9] text-[#0E4D64] whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t.step1}</span>
              </li>
              <li className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-full bg-[#E6F4F9] text-[#0E4D64] whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t.step2}</span>
              </li>
              <li aria-current="step" className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-full bg-[#0E4D64] text-white whitespace-nowrap">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>{t.step3}</span>
              </li>
            </ol>
          </nav>

          <Card className="border-[#D6EAF2] bg-white/94 rounded-2xl overflow-hidden shadow-none">
            <div className="bg-[#0E4D64] p-6 text-white text-center space-y-2">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/15 border border-white/25">
                <Check className="h-8 w-8 text-white stroke-[3]" />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold">{t.thanksTitle}</h1>
              <p className="text-[#E6F4F9] text-xs sm:text-sm leading-relaxed">
                {!isLiffEnvironment ? t.thanksSubWeb : t.thanksSubLiff}
              </p>
            </div>

            <CardContent className="p-6 sm:p-8 space-y-6 text-slate-700">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 text-sm space-y-2">
                <div className="text-xs text-slate-500 font-semibold">{t.thanksApplicantLabel}</div>
                <div className="text-base font-bold text-slate-900">
                  {t.isEn ? submittedName : `${submittedName} 様`}
                </div>
                <div className="text-xs text-slate-600 pt-1">
                  {t.thanksEmailNotice(formData.email)}
                </div>
              </div>

              {/* Web直接申込時は日程調整連絡のため公式LINEワンタップ連携を最上段で必須誘導 */}
              {!isLiffEnvironment && (
                <div className="bg-[#F0FBF4] border-2 border-[#05A847]/45 rounded-2xl p-5 space-y-3">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#05A847] px-3 py-0.5 text-[11px] font-bold text-white">
                    {t.thanksLineStepBadge}
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0E4D64]">
                    {submittedLineLinkUrl
                      ? activeLocale === "en"
                        ? "Link Official LINE to Receive Coach Assignment"
                        : "公式LINEと申込を連携して担当コーチ案内を受け取る"
                      : t.thanksLineStepTitle}
                  </h2>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-slate-700">
                    {submittedLineLinkUrl
                      ? activeLocale === "en"
                        ? "Tap the button below and press Send in LINE. Your application will be linked automatically so you can receive your coach's introduction and schedule proposals."
                        : "下のボタンを押すとLINEが開き、連携メッセージが自動入力されます。そのまま「送信」を1回押すだけで申込と自動連携され、担当コーチのご案内が届きます。"
                      : t.thanksLineStepBody(submittedName)}
                  </p>
                  <a
                    href={submittedLineLinkUrl || thanksLineHref}
                    target="_blank"
                    rel="nofollow noopener noreferrer"
                    className="w-full min-h-[52px] px-5 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="h-5 w-5 shrink-0" />
                    <span>
                      {submittedLineLinkUrl
                        ? activeLocale === "en"
                          ? "Link Application with Official LINE (1-Tap)"
                          : "📱 公式LINEと申込を連携して担当コーチ案内を受け取る"
                        : t.thanksLineStepBtn}
                    </span>
                  </a>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {t.thanksLineStepNote}
                  </p>
                </div>
              )}

              {/* 申込直後から使える希望条件追記・進行状況確認ページリンク */}
              {submittedCustomerSelectUrl && (
                <div className="rounded-2xl bg-[#F4FAFC] border border-[#CBE6F0] p-4 space-y-2.5">
                  <p className="text-xs font-bold text-[#0E4D64]">
                    {activeLocale === "en"
                      ? "Check Assignment Status or Add Schedule Notes"
                      : "ご希望条件の追記・担当コーチ調整状況の確認"}
                  </p>
                  <p className="text-[11px] sm:text-xs text-[#475569] leading-relaxed">
                    {activeLocale === "en"
                      ? "You can add convenient days/times, send schedule consultation notes, or check candidate dates anytime from your dedicated page."
                      : "ご都合の良い曜日・時間帯の追記やプールのご相談、担当コーチ決定状況の確認は以下の専用ページからいつでも行えます（ログイン不要）。"}
                  </p>
                  <a
                    href={submittedCustomerSelectUrl}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-full bg-white border border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Calendar className="h-4 w-4 shrink-0" />
                    <span>
                      {activeLocale === "en"
                        ? "Open Schedule & Status Page"
                        : "ご希望条件の追記・進行状況ページを開く"}
                    </span>
                  </a>
                </div>
              )}

              {/* 今後の流れ */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#0E4D64]" />
                  <span>{t.thanksNextStepsTitle}</span>
                </h2>
                <div className="space-y-3 text-xs leading-relaxed text-slate-600">
                  <div className="flex gap-3 items-start">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E6F4F9] text-[#0E4D64] font-bold text-[11px]">
                      1
                    </span>
                    <div>
                      <strong className="text-slate-800">{t.thanksStep1Title}</strong>
                      <p className="text-slate-500 mt-0.5">
                        {t.thanksStep1Body}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E6F4F9] text-[#0E4D64] font-bold text-[11px]">
                      2
                    </span>
                    <div>
                      <strong className="text-slate-800">{t.thanksStep2Title}</strong>
                      <p className="text-slate-500 mt-0.5">
                        {t.thanksStep2Body}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E6F4F9] text-[#0E4D64] font-bold text-[11px]">
                      3
                    </span>
                    <div>
                      <strong className="text-slate-800">{t.thanksStep3Title}</strong>
                      <p className="text-slate-500 mt-0.5">
                        {t.thanksStep3Body}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* 初めての方へガイド案内 */}
              <div className="rounded-2xl border border-[#CBE6F0] bg-[#F3F9FB] p-4 sm:p-5 space-y-3">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-0.5 text-[11px] font-bold text-[#92400E]">
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.thanksGuideBadge}</span>
                </div>
                <h2 className="text-sm sm:text-base font-bold text-[#0E4D64]">
                  {t.thanksGuideTitle}
                </h2>
                <p className="text-xs leading-relaxed text-[#475569]">
                  {t.thanksGuideBody}
                </p>
                <Link
                  href="/for-firsttime"
                  className="w-full px-5 py-3 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                >
                  <span>{t.thanksGuideBtn}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>
              </div>

              {/* お友達紹介特典の適用確認（英語コースはモニター特別価格のため対象外注記） */}
              {formData.referrerName && !isEnglishSwimCourse && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                  🎁 <strong>お友達紹介特典が適用されました</strong>（{formData.referrerName} 様のご紹介）<br />
                  初回体験レッスンが特別価格 3,500円（税込）となります。
                </div>
              )}

              <div className="pt-2 flex flex-col gap-3">
                {isLiffEnvironment && (
                  <Button
                    type="button"
                    onClick={() => {
                      try {
                        liff.closeWindow();
                      } catch {
                        window.location.href = backHref;
                      }
                    }}
                    className="w-full bg-[#05A847] hover:bg-[#04913D] text-white font-bold rounded-full h-12"
                  >
                    {t.thanksCloseLiffBtn}
                  </Button>
                )}
                {lpContext?.slug ? (
                  <Button
                    asChild
                    variant="outline"
                    className="w-full border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] font-bold rounded-full h-12"
                  >
                    <Link href={`/personal_swim/${lpContext.slug}`}>{backLabel}</Link>
                  </Button>
                ) : isEnglishSwimCourse ? (
                  <Button
                    asChild
                    variant="outline"
                    className="w-full border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] font-bold rounded-full h-12"
                  >
                    <Link href="/english-swim">{backLabel}</Link>
                  </Button>
                ) : (
                  <Button
                    asChild
                    variant="outline"
                    className="w-full border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] font-bold rounded-full h-12"
                  >
                    <a href="https://swim-partners.com/">{backLabel}</a>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // 予約入力フォーム
  return (
    <div className="min-h-screen bg-transparent py-6 sm:py-12 px-3 sm:px-6 font-sans text-[#2D3748]">
      <div className="max-w-xl mx-auto space-y-5 sm:space-y-6">
        {/* ヘッダー・戻るリンク */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {lpContext?.slug ? (
            <Link
              href={`/personal_swim/${lpContext.slug}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0E4D64] transition-colors min-w-0"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="truncate">{lpContext.areaName}の案内ページへ戻る</span>
            </Link>
          ) : isEnglishSwimCourse ? (
            <Link
              href="/english-swim"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0E4D64] transition-colors min-w-0"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="truncate">{t.backToEnglishLp}</span>
            </Link>
          ) : (
            <a
              href="https://swim-partners.com/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0E4D64] transition-colors"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>{t.backToOfficial}</span>
            </a>
          )}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isEnglishSwimCourse && (
              <div
                role="group"
                aria-label="Language switcher"
                className="inline-flex items-center gap-0.5 rounded-full bg-white/94 border border-[#CBE6F0] p-0.5 text-[11px] font-bold"
              >
                <Globe className="h-3.5 w-3.5 text-[#0E4D64] ml-1.5 mr-0.5 shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => handleSwitchLocale("en")}
                  className={`px-2.5 py-0.5 rounded-full transition-colors whitespace-nowrap ${
                    activeLocale === "en"
                      ? "bg-[#0E4D64] text-white"
                      : "text-[#475569] hover:text-[#0E4D64]"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchLocale("ja")}
                  className={`px-2.5 py-0.5 rounded-full transition-colors whitespace-nowrap ${
                    activeLocale === "ja"
                      ? "bg-[#0E4D64] text-white"
                      : "text-[#475569] hover:text-[#0E4D64]"
                  }`}
                >
                  日本語
                </button>
              </div>
            )}
            <div className="flex items-center gap-1 text-[11px] font-medium text-[#475569] whitespace-nowrap" title={t.autosaveTitle}>
              <span>{t.autosaveLabel}</span>
            </div>
            <div className="flex items-center gap-1 text-xs text-[#475569] whitespace-nowrap">
              <ShieldCheck className="h-4 w-4 text-[#0E4D64] shrink-0" />
              <span>{t.sslLabel}</span>
            </div>
          </div>
        </div>

        {/* ページタイトル */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] px-3.5 py-1 text-xs font-bold text-[#0E4D64]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{t.heroBadge}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#2D3748] tracking-tight">
            {t.heroTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] max-w-md mx-auto leading-relaxed">
            {t.heroSubtitle}
          </p>
        </div>

        {/* 3ステップ進捗インジケータ */}
        <nav aria-label={t.stepsAriaLabel} className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-2.5 sm:p-3">
          <ol className="grid grid-cols-3 gap-1.5 text-center text-[11px] sm:text-xs font-bold">
            <li
              aria-current={!isConfirming ? "step" : undefined}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-full whitespace-nowrap transition-colors ${
                !isConfirming
                  ? "bg-[#0E4D64] text-white"
                  : "bg-[#E6F4F9] text-[#0E4D64]"
              }`}
            >
              {isConfirming && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
              <span>{t.step1}</span>
            </li>
            <li
              aria-current={isConfirming ? "step" : undefined}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-full whitespace-nowrap transition-colors ${
                isConfirming
                  ? "bg-[#0E4D64] text-white"
                  : "bg-[#F4FAFC] text-[#475569]"
              }`}
            >
              <span>{t.step2}</span>
            </li>
            <li className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-full bg-[#F4FAFC] text-[#475569] whitespace-nowrap">
              <span>{t.step3}</span>
            </li>
          </ol>
        </nav>

        {/* 英語水泳LP（?course=english_swim）経由時のコース案内バッジ */}
        {isEnglishSwimCourse && (
          <div className="bg-[#E6F4F9]/95 border border-[#0E4D64]/35 rounded-2xl p-3.5 sm:p-4 flex items-start gap-2.5">
            <Sparkles className="h-4 w-4 text-[#0E4D64] shrink-0 mt-0.5" />
            <div className="text-xs text-[#2D3748] min-w-0 space-y-0.5">
              <span className="font-bold block text-[#0E4D64]">
                {t.englishCourseBadgeTitle}
              </span>
              <span className="text-[11px] sm:text-xs text-[#475569] block leading-relaxed">
                {englishPricingLines.badgeSummary}
              </span>
            </div>
          </div>
        )}

        {/* 商圏LP経由時の選択中エリア・施設コンテキストバッジ */}
        {lpContext && (
          <div className="bg-[#E6F4F9]/92 border border-[#CBE6F0] rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <MapPin className="h-4 w-4 text-[#0E4D64] shrink-0 mt-0.5" />
              <div className="text-xs text-[#2D3748] min-w-0">
                <span className="font-bold block">
                  選択中のエリア・最寄駅：
                  {lpContext.areaName
                    ? `${lpContext.areaName}${lpContext.facilityName ? `（${lpContext.facilityName}周辺）` : ""}`
                    : `${lpContext.facilityName}周辺`}
                </span>
                <span className="text-[11px] text-[#0E4D64] block mt-0.5">
                  ご希望エリア欄に自動で引き継がれています（変更も可能です）。
                </span>
                {lpContext.slug === "shinagawa" && (
                  <span className="text-[11px] text-emerald-700 font-semibold block mt-1">
                    品川エリア対応コーチ{SHINAGAWA_AREA_STRENGTHS.activeCoachCount}名が在籍・交通費0円・お近くの屋内温水プールをご案内します。
                  </span>
                )}
                {(lpContext.slug === "chuo" || lpContext.slug === "koto") && (
                  <span className="text-[11px] text-emerald-700 font-semibold block mt-1">
                    {lpContext.slug === "chuo" ? "中央区" : "江東区"}対応コーチ{CHUO_KOTO_AREA_STRENGTHS.activeCoachCount}名が在籍・交通費0円・近隣温水プールやマンション共用プールをご案内します。
                  </span>
                )}
              </div>
            </div>
            {lpContext.suggestedStation && formData.station.trim() !== lpContext.suggestedStation && (
              <button
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, station: lpContext.suggestedStation }))}
                className="shrink-0 text-xs font-bold px-3.5 py-1.5 rounded-full bg-white border border-[#0E4D64] text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white transition-colors whitespace-nowrap"
              >
                この駅・エリアを入力欄に反映
              </button>
            )}
          </div>
        )}

        {/* お申し込み前の安心情報（総額目安・決済タイミング・キャンセル規定・入会金・連絡目安） */}
        <section
          aria-label={t.reassuranceAriaLabel}
          className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-[#2D3748] flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#0E4D64] shrink-0" />
              <span>{t.reassuranceTitle}</span>
            </h2>
            <span className="text-[11px] font-bold text-[#0E4D64] bg-[#E6F4F9] px-3 py-0.5 rounded-full border border-[#CBE6F0] whitespace-nowrap">
              {t.noPaymentBadge}
            </span>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] sm:text-xs text-[#475569] leading-relaxed">
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
              {isEnglishSwimCourse ? (
                <span>
                  <strong className="text-[#2D3748]">{t.trialFeeLabel}</strong>
                  {t.isEn ? " " : ""}
                  {englishPricingLines.reassuranceTrialFee}
                </span>
              ) : (
                <span>
                  <strong className="text-[#2D3748]">体験料金：</strong>
                  <span className="tabular-nums">{TRIAL_REGULAR_PRICE.toLocaleString()}円</span>
                  （紹介 <span className="tabular-nums">{TRIAL_REFERRAL_PRICE.toLocaleString()}円</span>）・税込
                </span>
              )}
            </li>
            {isEnglishSwimCourse ? (
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#2D3748]">{t.regularPlansLabel}</strong>
                  {t.isEn ? " " : ""}
                  {englishPricingLines.reassuranceRegularPlans}
                </span>
              </li>
            ) : (
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#2D3748]">継続プラン（60分）：</strong>
                  <span className="tabular-nums">月1回・60分 ¥10,000</span> ／{" "}
                  <span className="tabular-nums">月2回 ¥19,000</span> ／{" "}
                  <span className="tabular-nums">月4回 ¥36,000</span>
                  （単発 <span className="tabular-nums">¥10,000</span>/回＋年
                  <span className="tabular-nums">¥3,300</span>）
                </span>
              </li>
            )}
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#2D3748]">{t.travelIncludedLabel}</strong>
                {t.isEn ? " " : ""}
                {t.travelIncludedBody}
              </span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#2D3748]">{t.paymentLabel}</strong>
                {t.isEn ? " " : ""}
                {t.paymentBody}
              </span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#2D3748]">{t.cancelLabel}</strong>
                {t.isEn ? ` ${t.cancelBodyEn}` : `${CANCEL_DEADLINE_LABEL}まで無料・それ以降は100％`}
              </span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#2D3748]">{t.noJoinFeeLabel}</strong>
                {!isEnglishSwimCourse && (
                  <Link
                    href="/course-price"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[#0E4D64] font-bold underline underline-offset-2 hover:text-[#0B394F] ml-1"
                  >
                    <span>{t.seeRegularPrices}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </Link>
                )}
                {isEnglishSwimCourse && (
                  <Link
                    href="/english-swim"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[#0E4D64] font-bold underline underline-offset-2 hover:text-[#0B394F] ml-1"
                  >
                    <span>{t.isEn ? "View course details" : "英語コース詳細を見る"}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </Link>
                )}
              </span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D64] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#2D3748]">{t.responseLabel}</strong>
                {t.isEn ? " " : ""}
                {t.responseBody}
              </span>
            </li>
          </ul>

          <div className="pt-2.5 border-t border-[#D6EAF2] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#475569]">
            <span>{t.lineConsultLead}</span>
            <a
              href="/go/line?type=inquiry&pos=trial_form&page=/trial"
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{t.lineConsultButton}</span>
            </a>
          </div>
        </section>

        {/* 担当コーチの決まり方と申込後の流れ */}
        <section
          aria-label={t.flowAriaLabel}
          className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-4 sm:p-5 space-y-3"
        >
          <div className="space-y-1.5">
            <h2 className="text-xs sm:text-sm font-bold text-[#2D3748] flex items-center gap-1.5">
              <Users className="h-4 w-4 text-[#0E4D64] shrink-0" />
              <span>{t.flowTitle}</span>
            </h2>
            <p className="text-[11px] sm:text-xs text-[#475569] leading-relaxed">
              {t.flowDescription}
            </p>
          </div>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-[#475569]">
            <li className="rounded-xl bg-[#F4FAFC] border border-[#E2EFF4] p-2.5 space-y-0.5">
              <span className="font-bold text-[#0E4D64] block">{t.flowStep1Title}</span>
              <span className="leading-relaxed block">
                {t.flowStep1Body}
              </span>
            </li>
            <li className="rounded-xl bg-[#F4FAFC] border border-[#E2EFF4] p-2.5 space-y-0.5">
              <span className="font-bold text-[#0E4D64] block">{t.flowStep2Title}</span>
              <span className="leading-relaxed block">
                {t.flowStep2Body}
              </span>
            </li>
            <li className="rounded-xl bg-[#F4FAFC] border border-[#E2EFF4] p-2.5 space-y-0.5">
              <span className="font-bold text-[#0E4D64] block">{t.flowStep3Title}</span>
              <span className="leading-relaxed block">
                {t.flowStep3Body}
              </span>
            </li>
          </ol>
        </section>

        {/* お友達紹介キャンペーン案内（折りたたみ・初期非表示、通常体験コース時のみ） */}
        {!isEnglishSwimCourse && (
          <details className="group bg-[#F3F9FB] border border-[#CBE6F0] rounded-2xl overflow-hidden">
            <summary className="list-none cursor-pointer px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-[#0E4D64] select-none hover:bg-[#E6F4F9]/60 transition-colors">
              <span className="flex items-center gap-1.5 min-w-0">
                <Info className="h-3.5 w-3.5 text-[#0E4D64] shrink-0" aria-hidden="true" />
                <span>お友達紹介キャンペーンをご利用の方（紹介価格 {TRIAL_REFERRAL_PRICE.toLocaleString()}円・税込）</span>
              </span>
              <ChevronDown className="h-4 w-4 text-[#0E4D64] shrink-0 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <div className="px-4 pb-3.5 pt-1 border-t border-[#CBE6F0]/70 text-xs text-[#475569] leading-relaxed">
              ご紹介でお申し込みの方は、初回体験が
              <strong className="text-[#2D3748]">
                <span className="whitespace-nowrap">特別価格 {TRIAL_REFERRAL_PRICE.toLocaleString()}円</span>
                <span className="whitespace-nowrap">（通常 {TRIAL_REGULAR_PRICE.toLocaleString()}円）</span>
              </strong>
              となります。ご紹介者様のお名前は、フォーム下部の紹介欄にご記入ください。
            </div>
          </details>
        )}

        {/* 全件エラーサマリー（不足・形式エラー一覧） */}
        {validationErrors.length > 0 && !isConfirming && (
          <div
            role="alert"
            aria-live="assertive"
            className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-800 space-y-2"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{t.topErrorSummary(validationErrors.length)}</span>
            </div>
            <ul className="space-y-1 text-xs">
              {validationErrors.map((err) => (
                <li key={err.field}>
                  <button
                    type="button"
                    onClick={() => focusFieldById(err.field)}
                    className="text-left underline underline-offset-2 hover:text-rose-950 font-medium"
                  >
                    ・{err.label}{t.errorSeparator}{err.message}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 送信時システムエラーアラート */}
        {submitError && (
          <div role="alert" aria-live="polite" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
            {sanitizeErrorMessage(submitError, t.genericError)}
          </div>
        )}

        {/* フォームカード */}
        <Card className="border-[#D6EAF2] bg-white/94 shadow-none rounded-2xl overflow-hidden">
          <CardContent className="p-5 sm:p-8">
            {isConfirming ? (
              <div className="space-y-6">
                {/* 確認画面ヘッダー案内 */}
                <div className="bg-[#E6F4F9]/92 border border-[#CBE6F0] rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-[#2D3748] font-bold text-sm mb-1">
                    <Sparkles className="h-4 w-4 text-[#0E4D64]" />
                    <span>{t.confirmNotCompleteTitle}</span>
                  </div>
                  <p className="text-xs text-[#475569] leading-relaxed">
                    {t.confirmNotCompleteBody}
                  </p>
                </div>

                {/* 確認項目プレビューカード */}
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/50">
                  {/* 1. 希望エリア・希望日時 */}
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    <div className="text-xs font-bold text-[#0E4D64] uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar className="h-4 w-4" />
                      <span>{t.confirmSec1Title}</span>
                    </div>
                    <div className="space-y-2.5 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">{t.confirmStationLabel}</span>
                        <span className="font-semibold text-slate-800 flex items-center gap-1 mt-0.5">
                          <MapPin className="h-3.5 w-3.5 text-[#0E4D64] shrink-0" />
                          <span>{formData.station}</span>
                        </span>
                      </div>
                      <div className="space-y-1.5 pt-1 border-t border-slate-100">
                        <div className="flex items-start gap-2">
                          <Badge variant="outline" className="text-[10px] shrink-0 font-bold border-[#CBE6F0] text-[#0E4D64] bg-[#E6F4F9]">{t.confirmChoice1}</Badge>
                          <span className="font-bold text-slate-900">
                            {formData.date1Undecided
                              ? t.undecidedDisplayValue
                              : `${formData.date1} ${formData.time1Start && formData.time1End ? `${formData.time1Start}〜${formData.time1End}` : formatSlotValueForDisplay(formData.time1Slot, activeLocale)}`.trim()}
                          </span>
                        </div>
                        {formData.date2 && (
                          <div className="flex items-start gap-2">
                            <Badge variant="outline" className="text-[10px] shrink-0 font-bold border-slate-300 text-slate-600 bg-slate-50">{t.confirmChoice2}</Badge>
                            <span className="font-medium text-slate-700">{formData.date2} {formData.time2Start && formData.time2End ? `${formData.time2Start}〜${formData.time2End}` : formatSlotValueForDisplay(formData.time2Slot, activeLocale)}</span>
                          </div>
                        )}
                        {formData.date3 && (
                          <div className="flex items-start gap-2">
                            <Badge variant="outline" className="text-[10px] shrink-0 font-bold border-slate-300 text-slate-600 bg-slate-50">{t.confirmChoice3}</Badge>
                            <span className="font-medium text-slate-700">{formData.date3} {formData.time3Start && formData.time3End ? `${formData.time3Start}〜${formData.time3End}` : formatSlotValueForDisplay(formData.time3Slot, activeLocale)}</span>
                          </div>
                        )}
                        {selectedTimeSlots.length > 0 && (
                          <div className="pt-1 text-[11px] text-slate-500">
                            {t.confirmGeneralSlotsLabel} {selectedTimeSlots.map((slot) => formatSlotValueForDisplay(slot, activeLocale)).join(t.isEn ? ", " : "、")}
                          </div>
                        )}
                        {formData.date1Undecided && selectedStartTiming && (
                          <div className="text-[11px] text-slate-500">
                            {activeLocale === "en" ? "Preferred Start Timing:" : "希望スタート時期:"}{" "}
                            {TRIAL_START_TIMING_OPTIONS.find((o) => o.value === selectedStartTiming)?.[activeLocale] || selectedStartTiming}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 2. 泳力・お悩み・目標 */}
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    <div className="text-xs font-bold text-[#0E4D64] uppercase tracking-wider flex items-center gap-1.5">
                      <Waves className="h-4 w-4" />
                      <span>{t.confirmSec2Title}</span>
                    </div>
                    <div className="text-xs text-slate-700 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {formData.skillLevel}
                    </div>
                    {formData.notes && (
                      <div className="pt-1">
                        <span className="text-slate-400 block text-[11px] mb-1">{t.confirmNotesLabel}</span>
                        <div className="text-xs text-slate-600 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-100">
                          {formData.notes}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3. 受講者様情報・ご連絡先 */}
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    <div className="text-xs font-bold text-[#0E4D64] uppercase tracking-wider flex items-center gap-1.5">
                      <User className="h-4 w-4" />
                      <span>{t.confirmSec3Title}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">{t.confirmNameLabel}</span>
                        <span className="font-bold text-slate-900 text-sm">
                          {t.isEn ? `${formData.name} (${formData.kana})` : `${formData.name} 様（${formData.kana}）`}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">{t.confirmDobGenderLabel}</span>
                        <span className="font-semibold text-slate-700">
                          {formData.dob || formData.gender
                            ? `${formData.dob || t.confirmNotEntered}${formData.gender ? (t.isEn ? ` (${formatGenderValueForDisplay(formData.gender, activeLocale)})` : `（${formData.gender}）`) : ""}`
                            : t.confirmNotEntered}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">{t.confirmPhoneLabel}</span>
                        <span className="font-semibold text-slate-800">{formData.phone}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">{t.confirmEmailLabel}</span>
                        <span className="font-semibold text-slate-800 break-all">{formData.email}</span>
                      </div>
                      {showSecondStudent && formData.name2 && (
                        <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                          <span className="text-slate-400 block text-[11px]">{t.confirmSecondStudentLabel}</span>
                          <span className="font-bold text-slate-800">
                            {t.isEn
                              ? `${formData.name2}${formData.kana2 ? ` (${formData.kana2})` : ""} ${formData.dob2} ${formData.gender2 ? `(${formatGenderValueForDisplay(formData.gender2, activeLocale)})` : ""}`
                              : `${formData.name2} 様${formData.kana2 ? `（${formData.kana2}）` : ""} ${formData.dob2} ${formData.gender2 && `(${formData.gender2})`}`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4. お友達紹介特典（通常体験コース時のみ） */}
                  {formData.referrerName && !isEnglishSwimCourse && (
                    <div className="p-4 sm:p-5 space-y-1.5 bg-amber-50/70 border-t border-amber-200/80">
                      <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>お友達紹介キャンペーン適用</span>
                      </div>
                      <p className="text-xs text-amber-800">
                        <strong>{formData.referrerName} 様</strong> のご紹介により、初回体験レッスンが特別価格 <strong>3,500円（税込）</strong> となります。
                      </p>
                    </div>
                  )}
                </div>

                {/* 確認画面アクションボタン */}
                <div className="space-y-3 pt-2">
                  {submitError && (
                    <div role="alert" aria-live="polite" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
                      {sanitizeErrorMessage(submitError, t.genericError)}
                    </div>
                  )}
                  <Button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleFinalSubmit}
                    className={`w-full h-14 rounded-full text-base font-bold transition-all ${
                      isSubmitting
                        ? "bg-slate-300 text-slate-500 cursor-not-allowed"
                        : isLiffEnvironment
                        ? "bg-[#05A847] hover:bg-[#04913D] text-white"
                        : "bg-[#0E4D64] hover:bg-[#0b3e50] text-white"
                    }`}
                  >
                    {isSubmitting ? (
                      <span className="flex items-center gap-2">
                        <span className="inline-block animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></span>
                        <span>{t.confirmSubmitting}</span>
                      </span>
                    ) : isLiffEnvironment ? (
                      t.confirmSubmitLiffBtn
                    ) : (
                      t.confirmSubmitWebBtn
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={handleBackToEdit}
                    className="w-full h-12 rounded-xl text-sm font-semibold border-slate-300 text-slate-600 hover:bg-slate-100"
                  >
                    {t.confirmBackToEditBtn}
                  </Button>

                  <p className="text-[11px] text-slate-400 text-center">
                    {t.confirmResponseNote}
                  </p>
                  {!isLiffEnvironment && (
                    <p className="text-[11px] font-medium text-[#0E4D64] text-center">
                      {t.confirmLineNote}
                    </p>
                  )}
                </div>
              </div>
            ) : (
            <form
              noValidate
              onSubmit={handleSubmit}
              onFocusCapture={(e) => {
                const target = e.target as HTMLElement | null;
                const fieldId = target?.id || target?.getAttribute("name") || "";
                if (!hasTrackedStartRef.current && fieldId) {
                  hasTrackedStartRef.current = true;
                  sendFormTrackingEvent({
                    formType: "trial",
                    step: "start",
                    lineUserId: userId,
                    metadata: { firstField: fieldId },
                  });
                }
                if (
                  fieldId &&
                  TRACKED_TRIAL_FIELDS.has(fieldId) &&
                  !trackedFocusFieldsRef.current.has(fieldId)
                ) {
                  trackedFocusFieldsRef.current.add(fieldId);
                  sendFormTrackingEvent({
                    formType: "trial",
                    step: `field_focus:${fieldId}`,
                    lineUserId: userId,
                    metadata: { field: fieldId },
                  });
                }
              }}
              className="space-y-8"
            >
              {/* セクション1: 希望エリア・最寄駅 */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-[#0E4D64] shrink-0" />
                    <span>{t.sec1Title}</span>
                  </span>
                  <Badge className="bg-rose-500 text-white text-[10px] hover:bg-rose-500 shrink-0">{t.requiredBadge}</Badge>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="station" className="text-xs font-semibold text-slate-700">
                    {t.stationLabel} <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="station"
                    type="text"
                    name="station"
                    value={formData.station}
                    onChange={handleChange}
                    enterKeyHint="next"
                    required
                    aria-invalid={!!fieldErrors.station}
                    aria-describedby={fieldErrors.station ? "station-error" : undefined}
                    placeholder={t.stationPlaceholder}
                    className={`h-11 text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] ${
                      fieldErrors.station
                        ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                        : "border-[#CBE6F0]"
                    }`}
                  />
                  {fieldErrors.station && (
                    <p id="station-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{fieldErrors.station}</span>
                    </p>
                  )}
                  {(lpContext?.slug === "shinagawa" ||
                    formData.station.includes("品川") ||
                    formData.station.includes("大崎") ||
                    formData.station.includes("大井町") ||
                    formData.station.includes("五反田") ||
                    formData.station.includes("武蔵小山")) && (
                    <div className="rounded-xl bg-[#F4FAFC] border border-[#CBE6F0] p-3 space-y-2">
                      <p className="text-[11px] font-bold text-[#0E4D64]">
                        品川エリアの希望最寄駅エリアをワンタップで選択できます
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {SHINAGAWA_QUICK_STATION_OPTIONS.map((option) => {
                          const isSelected = formData.station.trim() === option.stationValue;
                          return (
                            <button
                              key={option.label}
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  station: option.stationValue,
                                }));
                                clearFieldError("station");
                              }}
                              className={`text-left text-[11px] px-3 py-1.5 rounded-full border transition-colors ${
                                isSelected
                                  ? "bg-[#0E4D64] text-white border-[#0E4D64] font-bold"
                                  : "bg-white text-[#2D3748] border-[#CBE6F0] hover:border-[#0E4D64] hover:text-[#0E4D64]"
                              }`}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {(lpContext?.slug === "chuo" ||
                    formData.station.includes("中央") ||
                    formData.station.includes("勝どき") ||
                    formData.station.includes("晴海") ||
                    formData.station.includes("月島") ||
                    formData.station.includes("日本橋") ||
                    formData.station.includes("銀座") ||
                    formData.station.includes("築地") ||
                    formData.station.includes("水天宮") ||
                    formData.station.includes("人形町")) && (
                    <div className="rounded-xl bg-[#F4FAFC] border border-[#CBE6F0] p-3 space-y-2">
                      <p className="text-[11px] font-bold text-[#0E4D64]">
                        中央区の希望最寄駅エリアをワンタップで選択できます
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {CHUO_QUICK_STATION_OPTIONS.map((option) => {
                          const isSelected = formData.station.trim() === option.stationValue;
                          return (
                            <button
                              key={option.label}
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  station: option.stationValue,
                                }));
                                clearFieldError("station");
                              }}
                              className={`text-left text-[11px] px-3 py-1.5 rounded-full border transition-colors ${
                                isSelected
                                  ? "bg-[#0E4D64] text-white border-[#0E4D64] font-bold"
                                  : "bg-white text-[#2D3748] border-[#CBE6F0] hover:border-[#0E4D64] hover:text-[#0E4D64]"
                              }`}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {(lpContext?.slug === "koto" ||
                    formData.station.includes("江東") ||
                    formData.station.includes("豊洲") ||
                    formData.station.includes("有明") ||
                    formData.station.includes("東雲") ||
                    formData.station.includes("門前仲町") ||
                    formData.station.includes("清澄白河") ||
                    formData.station.includes("木場") ||
                    formData.station.includes("東陽町") ||
                    formData.station.includes("亀戸")) && (
                    <div className="rounded-xl bg-[#F4FAFC] border border-[#CBE6F0] p-3 space-y-2">
                      <p className="text-[11px] font-bold text-[#0E4D64]">
                        江東区の希望最寄駅エリアをワンタップで選択できます
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {KOTO_QUICK_STATION_OPTIONS.map((option) => {
                          const isSelected = formData.station.trim() === option.stationValue;
                          return (
                            <button
                              key={option.label}
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  station: option.stationValue,
                                }));
                                clearFieldError("station");
                              }}
                              className={`text-left text-[11px] px-3 py-1.5 rounded-full border transition-colors ${
                                isSelected
                                  ? "bg-[#0E4D64] text-white border-[#0E4D64] font-bold"
                                  : "bg-white text-[#2D3748] border-[#CBE6F0] hover:border-[#0E4D64] hover:text-[#0E4D64]"
                              }`}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="rounded-xl bg-[#F3F9FB] border border-[#D6EAF2] p-2.5 text-[11px] text-[#475569] leading-relaxed">
                    {t.stationHint}
                  </div>
                </div>
              </div>

              {/* セクション2: レッスン希望日時 */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-[#0E4D64] shrink-0" />
                    <span>{t.sec2Title}</span>
                  </span>
                  <span className="text-[11px] text-slate-500">{t.sec2Sub}</span>
                </div>

                {/* 第1希望日時（日付選択または未定） */}
                <div
                  className={`rounded-2xl border-2 bg-white p-4 space-y-3 transition-colors ${
                    fieldErrors.date1 ? "border-rose-500 bg-rose-50/15" : "border-[#CBE6F0]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="date1" className="text-xs font-bold text-slate-800">
                      {t.date1Label} <span className="text-rose-500">{t.requiredInline}</span>
                    </Label>
                    <Badge className="bg-[#0E4D64] text-white text-[10px] shrink-0">{t.date1Badge}</Badge>
                  </div>

                  {/* 日程未定（相談して決めたい）トグル */}
                  <div
                    className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer select-none ${
                      formData.date1Undecided
                        ? "bg-[#E6F4F9] border-[#0E4D64] text-[#0E4D64]"
                        : "bg-[#F4FAFC] border-[#D6EAF2] text-[#2D3748] hover:bg-[#E6F4F9]/60"
                    }`}
                    onClick={() => handleToggleDate1Undecided(!formData.date1Undecided)}
                  >
                    <Checkbox
                      id="date1Undecided"
                      checked={formData.date1Undecided}
                      onCheckedChange={(checked) => handleToggleDate1Undecided(!!checked)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-0.5 h-4 w-4 data-[state=checked]:bg-[#0E4D64] data-[state=checked]:border-[#0E4D64]"
                    />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="date1Undecided"
                        className="text-xs sm:text-sm font-bold cursor-pointer block leading-snug"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {t.undecidedLabel}
                      </label>
                      <p className="text-[11px] text-[#475569] mt-0.5 leading-relaxed">
                        {t.undecidedDesc}
                      </p>
                    </div>
                  </div>

                  {formData.date1Undecided ? (
                    <div className="rounded-xl bg-[#F3F9FB] border border-[#CBE6F0] p-3 text-xs text-[#0E4D64] leading-relaxed">
                      {t.undecidedNoticePrefix}
                      <strong>{t.isEn ? `"${t.undecidedDisplayValue}"` : TRIAL_DATE_UNDECIDED_VALUE}</strong>
                      {t.undecidedNoticeSuffix}
                    </div>
                  ) : (
                    <>
                      <Input
                        id="date1"
                        type="date"
                        name="date1"
                        value={formData.date1}
                        onChange={handleChange}
                        required={!formData.date1Undecided}
                        aria-invalid={!!fieldErrors.date1}
                        aria-describedby={fieldErrors.date1 ? "date1-error" : undefined}
                        className={`h-11 text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] ${
                          fieldErrors.date1
                            ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                            : "border-[#CBE6F0]"
                        }`}
                      />
                      <div className="pt-1">
                        <div className="text-[11px] font-semibold text-slate-500 mb-1.5">{t.selectTimeSlotHint}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {TIME_SLOT_PRESETS_I18N.map((p) => {
                            const isSelected = formData.time1Slot === p.value;
                            const slotLabel = activeLocale === "en" ? p.en : p.ja;
                            return (
                              <button
                                key={p.value}
                                type="button"
                                onClick={() => handleSlotSelect(1, p.value)}
                                className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                                  isSelected
                                    ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold"
                                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {isSelected ? `✓ ${slotLabel}` : slotLabel}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setCustomTimeMode1(!customTimeMode1);
                              if (!customTimeMode1) {
                                setFormData(prev => ({ ...prev, time1Slot: "" }));
                              }
                            }}
                            className={`text-xs px-2.5 py-1.5 rounded-lg border border-dashed font-medium transition-colors inline-flex items-center gap-1 ${
                              customTimeMode1
                                ? "bg-[#E6F4F9] border-[#0E4D64] text-[#0E4D64] font-bold"
                                : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.customTimeBtn}</span>
                          </button>
                        </div>
                        {customTimeMode1 && (
                          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-100">
                            <Input
                              type="time"
                              name="time1Start"
                              value={formData.time1Start}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-base sm:text-xs rounded-lg"
                            />
                            <span className="text-slate-400 text-xs">〜</span>
                            <Input
                              type="time"
                              name="time1End"
                              value={formData.time1End}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-base sm:text-xs rounded-lg"
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {fieldErrors.date1 && (
                    <p id="date1-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{fieldErrors.date1}</span>
                    </p>
                  )}
                </div>

                {/* 第1希望のみ／日程未定時の曜日・時間帯チップ（未定時は最低1つ必須＋希望スタート時期チップ） */}
                {(formData.date1Undecided || (!formData.date2 && !formData.date3)) && (
                  <div
                    id="undecided-slots-box"
                    tabIndex={-1}
                    className={`rounded-xl p-3.5 space-y-3 transition-colors ${
                      formData.date1Undecided && fieldErrors.date1
                        ? "bg-rose-50/70 border-2 border-rose-400"
                        : "bg-[#F4FAFC] border border-[#CBE6F0]"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-[#0E4D64] flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#0E4D64]" />
                          <span>
                            {formData.date1Undecided
                              ? activeLocale === "en"
                                ? "Flexible Days & Time Slots (Select at least 1)"
                                : "調整しやすい曜日・時間帯（複数選択可）"
                              : activeLocale === "en"
                                ? "Flexible Days & Time Slots (Optional)"
                                : "調整しやすい曜日・時間帯（任意・複数選択可）"}
                          </span>
                          {formData.date1Undecided && (
                            <span className="text-rose-600 text-[11px] font-bold">
                              {activeLocale === "en" ? "*Required" : "※1つ以上必須"}
                            </span>
                          )}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap border ${
                            formData.date1Undecided && selectedTimeSlots.length > 0
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "text-[#0E4D64] bg-white border-[#CBE6F0]"
                          }`}
                        >
                          {formData.date1Undecided && selectedTimeSlots.length > 0
                            ? activeLocale === "en"
                              ? `${selectedTimeSlots.length} selected`
                              : `${selectedTimeSlots.length}件選択中`
                            : activeLocale === "en"
                              ? "Faster Matching"
                              : "1タップで案内がスムーズに"}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#475569] leading-relaxed">
                        {formData.date1Undecided
                          ? activeLocale === "en"
                            ? "Selecting your convenient days/time ranges lets us immediately match an available coach in your area to consult on exact dates."
                            : "日程未定の場合、ご都合のつきやすい曜日・時間帯を1つ以上お選びいただくと、その時間帯に対応できる担当コーチがすぐに決定しLINE等で日程をご相談いただけます。"
                          : activeLocale === "en"
                            ? "If your 1st preference is full, selecting flexible slots helps our coaches propose suitable times right away."
                            : "第1希望で調整が難しい場合でも、ご都合のつきやすい時間帯を選んでおくと担当コーチから候補日程をご案内しやすくなります。"}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {GENERAL_TIME_SLOT_OPTIONS_I18N.map((slotOpt) => {
                          const isChecked = selectedTimeSlots.includes(slotOpt.value);
                          const label = activeLocale === "en" ? slotOpt.en : slotOpt.ja;
                          return (
                            <button
                              key={`quick-slot-${slotOpt.value}`}
                              type="button"
                              aria-pressed={isChecked}
                              onClick={() => handleTimeSlotCheckboxToggle(slotOpt.value)}
                              className={`text-xs px-3 py-2 min-h-[40px] rounded-full border font-medium transition-colors whitespace-nowrap ${
                                isChecked
                                  ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold"
                                  : "bg-white border-[#CBE6F0] text-[#2D3748] hover:border-[#0E4D64] hover:text-[#0E4D64]"
                              }`}
                            >
                              {isChecked ? `✓ ${label}` : `＋ ${label}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 日程未定時のみ表示する「希望スタート時期」ワンタップチップ（任意） */}
                    {formData.date1Undecided && (
                      <div className="border-t border-[#D6EAF2] pt-2.5 space-y-1.5">
                        <span className="text-xs font-bold text-[#0E4D64] block">
                          {activeLocale === "en"
                            ? "Preferred Start Timing (Optional)"
                            : "体験の希望スタート時期（任意）"}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {TRIAL_START_TIMING_OPTIONS.map((timingOpt) => {
                            const isSelected = selectedStartTiming === timingOpt.value;
                            const label = activeLocale === "en" ? timingOpt.en : timingOpt.ja;
                            return (
                              <button
                                key={`timing-${timingOpt.value}`}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() =>
                                  setSelectedStartTiming((prev) =>
                                    prev === timingOpt.value ? "" : timingOpt.value
                                  )
                                }
                                className={`text-xs px-3 py-2 min-h-[38px] rounded-full border font-medium transition-colors whitespace-nowrap ${
                                  isSelected
                                    ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold"
                                    : "bg-white border-[#CBE6F0] text-[#2D3748] hover:border-[#0E4D64]"
                                }`}
                              >
                                {isSelected ? `✓ ${label}` : label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 第2・第3希望日時トグル */}
                <button
                  type="button"
                  onClick={() => setShowExtraDates((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 rounded-xl border border-dashed border-[#93CDE2] bg-[#F4FAFC] hover:bg-[#E6F4F9] text-xs font-bold text-[#0E4D64] transition-colors"
                >
                  <span className="flex items-center gap-2 text-left min-w-0">
                    <span>{showExtraDates ? t.extraDatesClose : t.extraDatesOpen}</span>
                    {!showExtraDates && (formData.date2 || formData.date3) && (
                      <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 hover:bg-emerald-100 text-[10px] shrink-0">
                        {t.enteredBadge}
                      </Badge>
                    )}
                  </span>
                  {showExtraDates ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[#0E4D64]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#0E4D64]" />
                  )}
                </button>

                {showExtraDates && (
                  <div className="space-y-4">
                    {/* 第2希望日時（任意） */}
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="date2" className="text-xs font-semibold text-slate-700">
                          {t.date2Label} <span className="text-slate-400 font-normal">{t.optionalLabel}</span>
                        </Label>
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-medium shrink-0">{t.fasterConfirmBadge}</span>
                      </div>
                      <Input
                        id="date2"
                        type="date"
                        name="date2"
                        value={formData.date2}
                        onChange={handleChange}
                        className="h-11 text-base sm:text-sm rounded-xl border-[#CBE6F0] focus-visible:ring-[#0E4D64]"
                      />
                      <div className="pt-1">
                        <div className="flex flex-wrap gap-1.5">
                          {TIME_SLOT_PRESETS_I18N.map((p) => {
                            const isSelected = formData.time2Slot === p.value;
                            const slotLabel = activeLocale === "en" ? p.en : p.ja;
                            return (
                              <button
                                key={p.value}
                                type="button"
                                onClick={() => handleSlotSelect(2, p.value)}
                                className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                                  isSelected
                                    ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold"
                                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {isSelected ? `✓ ${slotLabel}` : slotLabel}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setCustomTimeMode2(!customTimeMode2);
                              if (!customTimeMode2) {
                                setFormData(prev => ({ ...prev, time2Slot: "" }));
                              }
                            }}
                            className={`text-xs px-2.5 py-1.5 rounded-lg border border-dashed font-medium transition-colors inline-flex items-center gap-1 ${
                              customTimeMode2
                                ? "bg-[#E6F4F9] border-[#0E4D64] text-[#0E4D64] font-bold"
                                : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.customTimeBtn}</span>
                          </button>
                        </div>
                        {customTimeMode2 && (
                          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-100">
                            <Input
                              type="time"
                              name="time2Start"
                              value={formData.time2Start}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-base sm:text-xs rounded-lg"
                            />
                            <span className="text-slate-400 text-xs">〜</span>
                            <Input
                              type="time"
                              name="time2End"
                              value={formData.time2End}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-base sm:text-xs rounded-lg"
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 第3希望日時（任意） */}
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="date3" className="text-xs font-semibold text-slate-700">
                          {t.date3Label} <span className="text-slate-400 font-normal">{t.optionalLabel}</span>
                        </Label>
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-medium shrink-0">{t.fasterConfirmBadge}</span>
                      </div>
                      <Input
                        id="date3"
                        type="date"
                        name="date3"
                        value={formData.date3}
                        onChange={handleChange}
                        className="h-11 text-base sm:text-sm rounded-xl border-[#CBE6F0] focus-visible:ring-[#0E4D64]"
                      />
                      <div className="pt-1">
                        <div className="flex flex-wrap gap-1.5">
                          {TIME_SLOT_PRESETS_I18N.map((p) => {
                            const isSelected = formData.time3Slot === p.value;
                            const slotLabel = activeLocale === "en" ? p.en : p.ja;
                            return (
                              <button
                                key={p.value}
                                type="button"
                                onClick={() => handleSlotSelect(3, p.value)}
                                className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                                  isSelected
                                    ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold"
                                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {isSelected ? `✓ ${slotLabel}` : slotLabel}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setCustomTimeMode3(!customTimeMode3);
                              if (!customTimeMode3) {
                                setFormData(prev => ({ ...prev, time3Slot: "" }));
                              }
                            }}
                            className={`text-xs px-2.5 py-1.5 rounded-lg border border-dashed font-medium transition-colors inline-flex items-center gap-1 ${
                              customTimeMode3
                                ? "bg-[#E6F4F9] border-[#0E4D64] text-[#0E4D64] font-bold"
                                : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>{t.customTimeBtn}</span>
                          </button>
                        </div>
                        {customTimeMode3 && (
                          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-100">
                            <Input
                              type="time"
                              name="time3Start"
                              value={formData.time3Start}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-base sm:text-xs rounded-lg"
                            />
                            <span className="text-slate-400 text-xs">〜</span>
                            <Input
                              type="time"
                              name="time3End"
                              value={formData.time3End}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-base sm:text-xs rounded-lg"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* セクション3: 泳力・お悩み・目標 */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Waves className="h-4 w-4 text-[#0E4D64] shrink-0" />
                    <span>{t.sec3Title}</span>
                  </span>
                  <Badge className="bg-rose-500 text-white text-[10px] hover:bg-rose-500 shrink-0">{t.requiredBadge}</Badge>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                    <span>{t.quickChipsLead}</span>
                  </div>
                  {/* クイック選択チップ */}
                  <div className="flex flex-wrap gap-1.5">
                    {(activeLocale === "en" ? QUICK_SKILL_CHIPS_EN : QUICK_SKILL_CHIPS).map((chip) => {
                      const isSelected = formData.skillLevel.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => handleQuickChipClick(chip)}
                          className={`text-xs px-2.5 py-1.5 rounded-full border transition-all ${
                            isSelected
                              ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold shadow-xs scale-102"
                              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {isSelected ? `✓ ${chip}` : `＋ ${chip}`}
                        </button>
                      );
                    })}
                  </div>

                  <Textarea
                    id="skillLevel"
                    name="skillLevel"
                    value={formData.skillLevel}
                    onChange={handleChange}
                    required
                    aria-invalid={!!fieldErrors.skillLevel}
                    aria-describedby={fieldErrors.skillLevel ? "skillLevel-error" : undefined}
                    placeholder={t.skillPlaceholder}
                    className={`min-h-[90px] text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] mt-2 ${
                      fieldErrors.skillLevel
                        ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                        : "border-[#CBE6F0]"
                    }`}
                  />
                  {fieldErrors.skillLevel && (
                    <p id="skillLevel-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{fieldErrors.skillLevel}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="frequency" className="text-xs font-semibold text-slate-700">
                    {t.frequencyLabel} <span className="text-slate-400 font-normal">{t.frequencyOptionalNote}</span>
                  </Label>
                  <select
                    id="frequency"
                    name="frequency"
                    value={formData.frequency}
                    onChange={handleChange}
                    className="w-full h-11 px-3 text-base sm:text-sm rounded-xl border border-[#CBE6F0] bg-white focus:outline-none focus:ring-2 focus:ring-[#0E4D64] focus:border-transparent"
                  >
                    {FREQUENCY_OPTIONS_I18N.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {activeLocale === "en" ? opt.en : opt.ja}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500">
                    {t.frequencyHint}
                  </p>
                </div>

                {/* 任意詳細の折りたたみ（調整しやすい大まかな時間帯・継続時の希望・ご質問） */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowOptionalDetails((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-2 px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100/70 transition-colors"
                  >
                    <span className="flex items-center gap-2 text-left min-w-0">
                      <span>{showOptionalDetails ? t.optionalDetailsClose : t.optionalDetailsOpen}</span>
                      {!showOptionalDetails &&
                        (selectedTimeSlots.length > 0 ||
                          formData.availableTimes.trim().length > 0 ||
                          formData.notes.trim().length > 0) && (
                          <Badge className="bg-[#E6F4F9] text-[#0E4D64] border-[#CBE6F0] hover:bg-[#E6F4F9] text-[10px] shrink-0">
                            {t.enteredBadge}
                          </Badge>
                        )}
                    </span>
                    {showOptionalDetails ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                    )}
                  </button>

                  {showOptionalDetails && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-200/80 space-y-4 bg-white">
                      {/* ざっくり調整可能な時間帯（チェックボックス複数選択） */}
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                        <div className="text-xs font-bold text-slate-700 flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#0E4D64]" />
                          <span>{t.generalSlotsTitle}</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {GENERAL_TIME_SLOT_OPTIONS_I18N.map((slotOpt) => {
                            const isChecked = selectedTimeSlots.includes(slotOpt.value);
                            return (
                              <label
                                key={slotOpt.value}
                                className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer border transition-colors select-none ${
                                  isChecked
                                    ? "bg-[#E6F4F9] border-[#0E4D64] text-[#0E4D64] font-semibold"
                                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleTimeSlotCheckboxToggle(slotOpt.value)}
                                  className="rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64] h-3.5 w-3.5"
                                />
                                <span>{activeLocale === "en" ? slotOpt.en : slotOpt.ja}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="availableTimes" className="text-xs font-semibold text-slate-700">
                          {t.availableTimesLabel}
                        </Label>
                        <Textarea
                          id="availableTimes"
                          name="availableTimes"
                          value={formData.availableTimes}
                          onChange={handleChange}
                          placeholder={t.availableTimesPlaceholder}
                          className="min-h-[60px] text-base sm:text-sm rounded-xl border-[#CBE6F0] focus-visible:ring-[#0E4D64]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="notes" className="text-xs font-semibold text-slate-700">
                          {t.notesLabel}
                        </Label>
                        <Textarea
                          id="notes"
                          name="notes"
                          value={formData.notes}
                          onChange={handleChange}
                          placeholder={t.notesPlaceholder}
                          className="min-h-[70px] text-base sm:text-sm rounded-xl border-[#CBE6F0] focus-visible:ring-[#0E4D64]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* セクション4: 受講者様情報・ご連絡先 */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <User className="h-4 w-4 text-[#0E4D64] shrink-0" />
                    <span>{t.sec4Title}</span>
                  </span>
                  <Badge className="bg-rose-500 text-white text-[10px] hover:bg-rose-500 shrink-0">{t.requiredBadge}</Badge>
                </div>

                <p className="text-[11px] text-[#475569] bg-[#F4FAFC] border border-[#E2EFF4] rounded-xl px-3 py-2 leading-relaxed">
                  {t.childNotePrefix}<strong>{t.childNoteStudent}</strong>{t.childNoteMid}<strong>{t.childNoteParent}</strong>{t.childNoteSuffix}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="name" className="text-xs font-semibold text-slate-700">
                      {t.nameLabel} <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="name"
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      autoComplete="name"
                      enterKeyHint="next"
                      required
                      aria-invalid={!!fieldErrors.name}
                      aria-describedby={fieldErrors.name ? "name-error" : undefined}
                      placeholder={t.namePlaceholder}
                      className={`h-11 text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] ${
                        fieldErrors.name
                          ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                          : "border-[#CBE6F0]"
                      }`}
                    />
                    {fieldErrors.name && (
                      <p id="name-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{fieldErrors.name}</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="kana" className="text-xs font-semibold text-slate-700">
                      {t.kanaLabel} <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="kana"
                      type="text"
                      name="kana"
                      value={formData.kana}
                      onChange={handleChange}
                      onBlur={() => handleFieldBlur("kana")}
                      required
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="next"
                      aria-invalid={!!fieldErrors.kana}
                      aria-describedby={fieldErrors.kana ? "kana-error" : "kana-hint"}
                      placeholder={t.kanaPlaceholder}
                      className={`h-11 text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] ${
                        fieldErrors.kana
                          ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                          : "border-[#CBE6F0]"
                      }`}
                    />
                    <p id="kana-hint" className="text-[11px] text-slate-500">
                      {t.kanaHint}
                    </p>
                    {formData.kana.trim() && formData.kana.includes("@") ? (
                      <p id="kana-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{t.kanaEmailInlineError}</span>
                      </p>
                    ) : !t.isEn && formData.kana.trim() && /[a-zA-Z]/.test(formData.kana) ? (
                      <p id="kana-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{t.kanaAlphaInlineError}</span>
                      </p>
                    ) : fieldErrors.kana ? (
                      <p id="kana-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{fieldErrors.kana}</span>
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="email" className="text-xs font-semibold text-slate-700">
                      {t.emailLabel} <span className="text-rose-500">*</span>
                      <span className="text-[11px] font-normal text-slate-500 ml-1">{t.parentContactNote}</span>
                    </Label>
                    <Input
                      id="email"
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      onBlur={() => handleFieldBlur("email")}
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="next"
                      aria-invalid={!!fieldErrors.email}
                      aria-describedby={fieldErrors.email ? "email-error" : "email-hint"}
                      required
                      placeholder={t.emailPlaceholder}
                      className={`h-11 text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] ${
                        fieldErrors.email
                          ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                          : "border-[#CBE6F0]"
                      }`}
                    />
                    <p id="email-hint" className="text-[11px] text-slate-500">
                      {t.emailHint}
                    </p>
                    {fieldErrors.email && (
                      <p id="email-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{fieldErrors.email}</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className="text-xs font-semibold text-slate-700">
                      {t.phoneLabel} <span className="text-rose-500">*</span>
                      <span className="text-[11px] font-normal text-slate-500 ml-1">{t.parentContactNote}</span>
                    </Label>
                    <Input
                      id="phone"
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      onBlur={() => handleFieldBlur("phone")}
                      inputMode="tel"
                      autoComplete="tel"
                      enterKeyHint="next"
                      aria-invalid={!!fieldErrors.phone}
                      aria-describedby={fieldErrors.phone ? "phone-error" : "phone-hint"}
                      required
                      placeholder={t.phonePlaceholder}
                      className={`h-11 text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] ${
                        fieldErrors.phone
                          ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                          : "border-[#CBE6F0]"
                      }`}
                    />
                    <p id="phone-hint" className="text-[11px] text-slate-500">
                      {t.phoneHint}
                    </p>
                    {fieldErrors.phone && (
                      <p id="phone-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{fieldErrors.phone}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* 生年月日・年代・性別（任意） */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Label htmlFor="dob" className="text-xs font-semibold text-slate-700">
                      {t.dobGenderLabel}
                      <span className="ml-1.5 inline-block px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-medium">
                        {t.optionalChip}
                      </span>
                    </Label>
                    <span className="text-[11px] text-[#0E4D64] font-medium">{t.dobQuickHint}</span>
                  </div>

                  {/* 年代・学年のクイック入力チップ */}
                  <div className="flex flex-wrap gap-1.5">
                    {AGE_GROUP_PRESETS_I18N.map((preset) => {
                      const isSelected = formData.dob === preset.defaultDob;
                      const presetLabel = activeLocale === "en" ? preset.en : preset.ja;
                      return (
                        <button
                          key={preset.ja}
                          type="button"
                          onClick={() => {
                            setFormData(prev => ({
                              ...prev,
                              dob: prev.dob === preset.defaultDob ? "" : preset.defaultDob,
                            }));
                          }}
                          className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                            isSelected
                              ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold shadow-xs scale-102"
                              : "bg-white hover:bg-slate-100 border-slate-200 text-slate-700"
                          }`}
                        >
                          {isSelected ? `✓ ${presetLabel}` : presetLabel}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                    <div className="space-y-1">
                      <Input
                        id="dob"
                        type="date"
                        name="dob"
                        value={formData.dob}
                        onChange={handleChange}
                        className="h-11 text-base sm:text-sm rounded-xl border-[#CBE6F0] focus-visible:ring-[#0E4D64] bg-white"
                      />
                      <p className="text-[11px] text-slate-500">
                        {t.dobSkipHint}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <select
                        id="gender"
                        name="gender"
                        value={formData.gender}
                        onChange={handleChange}
                        className="w-full h-11 px-3 text-base sm:text-sm rounded-xl border border-[#CBE6F0] bg-white focus:outline-none focus:ring-2 focus:ring-[#0E4D64] focus:border-transparent"
                      >
                        {GENDER_OPTIONS_I18N.map((opt) => (
                          <option key={opt.value || "empty"} value={opt.value}>
                            {activeLocale === "en" ? opt.en : opt.ja}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* 2人目の情報（トグルで折りたたみ・任意） */}
                <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-3">
                  <div 
                    className="flex items-center justify-between gap-2 cursor-pointer select-none"
                    onClick={() => setShowSecondStudent(!showSecondStudent)}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Checkbox
                        id="toggleSecondStudent"
                        checked={showSecondStudent}
                        onCheckedChange={(checked) => setShowSecondStudent(!!checked)}
                        onClick={(e) => e.stopPropagation()}
                      />
                      <label 
                        htmlFor="toggleSecondStudent" 
                        className="text-xs sm:text-sm font-bold text-slate-800 cursor-pointer leading-snug"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {t.secondStudentToggle}
                      </label>
                    </div>
                    <button 
                      type="button" 
                      className="text-slate-400 hover:text-slate-600 shrink-0"
                      aria-label={t.secondStudentAria}
                    >
                      {showSecondStudent ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>

                  {showSecondStudent && (
                    <div className="pt-3 border-t border-slate-200/80 space-y-3.5">
                      <p className="text-[11px] text-slate-500">
                        {t.secondStudentNote}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="space-y-1.5">
                          <Label htmlFor="name2" className="text-xs font-semibold text-slate-700">{t.name2Label}</Label>
                          <Input
                            id="name2"
                            type="text"
                            name="name2"
                            value={formData.name2}
                            onChange={handleChange}
                            placeholder={t.name2Placeholder}
                            className="h-11 text-base sm:text-sm rounded-xl border-[#CBE6F0] focus-visible:ring-[#0E4D64] bg-white"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="kana2" className="text-xs font-semibold text-slate-700">{t.kana2Label}</Label>
                          <Input
                            id="kana2"
                            type="text"
                            name="kana2"
                            value={formData.kana2}
                            onChange={handleChange}
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            aria-invalid={!!fieldErrors.kana2}
                            aria-describedby={fieldErrors.kana2 ? "kana2-error" : undefined}
                            placeholder={t.kana2Placeholder}
                            className={`h-11 text-base sm:text-sm rounded-xl focus-visible:ring-[#0E4D64] bg-white ${
                              fieldErrors.kana2
                                ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                                : "border-[#CBE6F0]"
                            }`}
                          />
                          {formData.kana2.trim() && formData.kana2.includes("@") ? (
                            <p id="kana2-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                              <span>{t.kanaEmailInlineError}</span>
                            </p>
                          ) : !t.isEn && formData.kana2.trim() && /[a-zA-Z]/.test(formData.kana2) ? (
                            <p id="kana2-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                              <span>{t.kanaAlphaInlineError}</span>
                            </p>
                          ) : fieldErrors.kana2 ? (
                            <p id="kana2-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                              <span>{fieldErrors.kana2}</span>
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <Label htmlFor="dob2" className="text-xs font-semibold text-slate-700">
                              {t.dob2Label}
                            </Label>
                            <span className="text-[11px] text-[#0E4D64] font-medium">{t.dobQuickHint}</span>
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-0.5 pb-1">
                            {AGE_GROUP_PRESETS_I18N.map((preset) => {
                              const isSelected = formData.dob2 === preset.defaultDob;
                              const presetLabel = activeLocale === "en" ? preset.en : preset.ja;
                              return (
                                <button
                                  key={preset.ja}
                                  type="button"
                                  onClick={() => {
                                    setFormData(prev => ({
                                      ...prev,
                                      dob2: prev.dob2 === preset.defaultDob ? "" : preset.defaultDob,
                                    }));
                                  }}
                                  className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                                    isSelected
                                      ? "bg-[#0E4D64] border-[#0E4D64] text-white font-bold shadow-xs scale-102"
                                      : "bg-white hover:bg-slate-100 border-slate-200 text-slate-700"
                                  }`}
                                >
                                  {isSelected ? `✓ ${presetLabel}` : presetLabel}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                            <div className="space-y-1">
                              <Input
                                id="dob2"
                                type="date"
                                name="dob2"
                                value={formData.dob2}
                                onChange={handleChange}
                                className="h-11 text-base sm:text-sm rounded-xl border-[#CBE6F0] focus-visible:ring-[#0E4D64] bg-white"
                              />
                            </div>

                            <div className="space-y-1">
                              <select
                                id="gender2"
                                name="gender2"
                                value={formData.gender2}
                                onChange={handleChange}
                                className="w-full h-11 px-3 text-base sm:text-sm rounded-xl border border-[#CBE6F0] bg-white focus:outline-none focus:ring-2 focus:ring-[#0E4D64] focus:border-transparent"
                              >
                                {GENDER_OPTIONS_I18N.map((opt) => (
                                  <option key={opt.value || "empty"} value={opt.value}>
                                    {activeLocale === "en" ? opt.en : opt.ja}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* セクション5: お友達紹介（任意・最下部トグル配置） */}
              <div className="rounded-2xl border border-[#CBE6F0] bg-[#F3F9FB] p-4 sm:p-5 space-y-3">
                <div 
                  className="flex items-center justify-between gap-2 cursor-pointer select-none"
                  onClick={() => {
                    const next = !hasReferrer;
                    setHasReferrer(next);
                    if (!next) {
                      setFormData(prev => ({ ...prev, referrerName: "" }));
                      clearFieldError("referrerName");
                    } else {
                      setTimeout(() => referrerInputRef.current?.focus(), 80);
                    }
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Checkbox
                      id="toggleReferrer"
                      checked={hasReferrer}
                      onCheckedChange={(checked) => {
                        const next = !!checked;
                        setHasReferrer(next);
                        if (!next) {
                          setFormData(prev => ({ ...prev, referrerName: "" }));
                          clearFieldError("referrerName");
                        } else {
                          setTimeout(() => referrerInputRef.current?.focus(), 80);
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="h-5 w-5 shrink-0 data-[state=checked]:bg-[#0E4D64] data-[state=checked]:border-[#0E4D64]"
                    />
                    <div className="min-w-0">
                      <label 
                        htmlFor="toggleReferrer" 
                        className="text-xs sm:text-sm font-bold text-[#0E4D64] cursor-pointer block leading-snug"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {t.referrerTitle(TRIAL_REFERRAL_PRICE)}
                      </label>
                      <p className="text-[11px] text-[#475569] leading-relaxed">
                        {t.referrerSub}
                      </p>
                    </div>
                  </div>
                  <button 
                    type="button" 
                    className="text-[#0E4D64]/70 hover:text-[#0E4D64] shrink-0"
                    aria-label={t.referrerAria}
                  >
                    {hasReferrer ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>

                {hasReferrer && (
                  <div className="pt-3 border-t border-[#CBE6F0] space-y-2">
                    <Label htmlFor="referrerName" className="text-xs font-semibold text-[#2D3748]">
                      {t.referrerInputLabel}
                    </Label>
                    <Input
                      ref={referrerInputRef}
                      id="referrerName"
                      type="text"
                      name="referrerName"
                      value={formData.referrerName}
                      onChange={handleChange}
                      aria-invalid={!!fieldErrors.referrerName}
                      aria-describedby={fieldErrors.referrerName ? "referrerName-error" : undefined}
                      placeholder={t.referrerPlaceholder}
                      className={`h-11 text-base sm:text-sm rounded-xl bg-white focus-visible:ring-[#0E4D64] ${
                        fieldErrors.referrerName
                          ? "border-rose-500 ring-1 ring-rose-500 bg-rose-50/20"
                          : "border-[#CBE6F0]"
                      }`}
                    />
                    {formData.name.trim() && formData.referrerName.trim() === formData.name.trim() ? (
                      <p id="referrerName-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{t.referrerSelfError}</span>
                      </p>
                    ) : fieldErrors.referrerName ? (
                      <p id="referrerName-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{fieldErrors.referrerName}</span>
                      </p>
                    ) : null}
                    <p className="text-[11px] text-[#475569]">
                      {isEnglishSwimCourse
                        ? t.referrerEnglishNote
                        : `※ご紹介者様をご記入いただくと、初回体験が特別価格${TRIAL_REFERRAL_PRICE.toLocaleString()}円（通常${TRIAL_REGULAR_PRICE.toLocaleString()}円）となります。`}
                    </p>
                  </div>
                )}
              </div>

              {/* セクション6: 利用規約・プライバシーポリシー */}
              <div className="space-y-3 pt-2 border-t border-[#D6EAF2]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#2D3748]">{t.termsTitle}</div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                    <a
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#0E4D64] underline underline-offset-2 hover:text-[#2D3748]"
                    >
                      {t.privacyLink}
                    </a>
                    <a
                      href="/legal/tokushoho"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#0E4D64] underline underline-offset-2 hover:text-[#2D3748]"
                    >
                      {t.tokushohoLink}
                    </a>
                  </div>
                </div>
                <div className="h-36 overflow-y-auto p-3.5 bg-[#F4FAFC] border border-[#D6EAF2] rounded-xl text-xs text-[#475569] whitespace-pre-wrap leading-relaxed">
                  {termsText === null ? t.termsLoading : termsText}
                </div>

                <div 
                  className={`flex items-center gap-3 p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                    fieldErrors.agreed
                      ? "bg-rose-50/40 border-rose-500 ring-1 ring-rose-500"
                      : formData.agreed 
                        ? "bg-[#E6F4F9]/92 border-[#0E4D64] ring-1 ring-[#CBE6F0]" 
                        : "bg-[#F4FAFC] border-[#D6EAF2] hover:bg-[#E6F4F9]/50"
                  }`}
                  onClick={() => {
                    const nextAgreed = !formData.agreed;
                    setFormData(prev => ({ ...prev, agreed: nextAgreed }));
                    if (nextAgreed) clearFieldError("agreed");
                  }}
                >
                  <Checkbox
                    id="agreed"
                    name="agreed"
                    checked={formData.agreed}
                    aria-invalid={!!fieldErrors.agreed}
                    aria-describedby={fieldErrors.agreed ? "agreed-error" : undefined}
                    onCheckedChange={(checked) => {
                      const nextAgreed = !!checked;
                      setFormData(prev => ({ ...prev, agreed: nextAgreed }));
                      if (nextAgreed) clearFieldError("agreed");
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="h-5 w-5 shrink-0 data-[state=checked]:bg-[#0E4D64] data-[state=checked]:border-[#0E4D64]"
                  />
                  <Label 
                    htmlFor="agreed" 
                    className="text-xs sm:text-sm font-bold text-[#2D3748] cursor-pointer flex-1 leading-snug"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {t.agreeCheckbox} <span className="text-rose-500">*</span>
                  </Label>
                </div>
                {fieldErrors.agreed && (
                  <p id="agreed-error" className="text-xs text-rose-600 font-medium flex items-start gap-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.agreed}</span>
                  </p>
                )}
              </div>

              {/* 確認画面へ進むボタン */}
              <div className="pt-2 space-y-3">
                {validationErrors.length > 0 && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{t.bottomErrorSummary(validationErrors.length)}</span>
                    </div>
                    <ul className="space-y-1 text-xs">
                      {validationErrors.map((err) => (
                        <li key={`bottom-${err.field}`}>
                          <button
                            type="button"
                            onClick={() => focusFieldById(err.field)}
                            className="text-left underline underline-offset-2 hover:text-rose-950 font-medium"
                          >
                            ・{err.label}{t.errorSeparator}{err.message}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {submitError && (
                  <div role="alert" aria-live="polite" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
                    {sanitizeErrorMessage(submitError, t.checkInputError)}
                  </div>
                )}

                <Button
                  type="submit"
                  className={`w-full h-14 rounded-full text-sm sm:text-base font-bold transition-all ${
                    isLiffEnvironment
                      ? "bg-[#05A847] hover:bg-[#04913D] text-white"
                      : "bg-[#0E4D64] hover:bg-[#0b3e50] text-white"
                  }`}
                >
                  {t.proceedConfirmBtn}
                </Button>
                <p className="text-[11px] text-slate-400 text-center">
                  {t.proceedConfirmNote}
                </p>

                <div className="pt-2 border-t border-slate-100 text-center">
                  <a
                    href="/go/line?type=inquiry&pos=trial_form&page=/trial"
                    target="_blank"
                    rel="nofollow noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#05A847] hover:underline py-1"
                  >
                    <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.bottomLineConsult}</span>
                  </a>
                </div>
              </div>

            </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
