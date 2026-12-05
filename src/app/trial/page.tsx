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
  MessageCircle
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
import { TRIAL_REFERRAL_PRICE, TRIAL_REGULAR_PRICE } from "@/lib/constants/pricing";
import { sendFormTrackingEvent } from "@/lib/form-tracking-client";
import {
  SP_ATTRIBUTION_STORAGE_KEY,
  extractAttributionFromCookieMap,
  extractAttributionFromSearchParams,
  extractUtmFromUrl,
  mergeAttribution,
  parseCookieHeader,
  sanitizeLandingPage,
  type GA4AttributionData,
} from "@/lib/ga4-attribution";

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

// GA4 client_id / session_id / UTM / ランディングページを URL・Cookie・localStorage・referrer から統合取得
const captureClientAttribution = (): GA4AttributionData => {
  if (typeof window === "undefined") return {};
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const fromQuery = extractAttributionFromSearchParams(urlParams);
    const fromCookies = extractAttributionFromCookieMap(parseCookieHeader(document.cookie));

    let fromStorage: GA4AttributionData = {};
    try {
      const rawStored = window.localStorage.getItem(SP_ATTRIBUTION_STORAGE_KEY);
      if (rawStored) {
        const parsed = JSON.parse(rawStored);
        if (parsed && typeof parsed === "object") {
          fromStorage = parsed as GA4AttributionData;
        }
      }
    } catch {
      // localStorage 読み込み失敗は無視
    }

    const referrer = document.referrer || "";
    const fromReferrer: GA4AttributionData = referrer
      ? {
          ...extractUtmFromUrl(referrer),
          landingPage: sanitizeLandingPage(referrer),
        }
      : {};

    const fallbackCurrentPage: GA4AttributionData = {
      landingPage: sanitizeLandingPage(window.location.pathname + window.location.search),
    };

    const merged = mergeAttribution(
      fromQuery,
      fromCookies,
      fromStorage,
      fromReferrer,
      fallbackCurrentPage
    );

    if (merged.gaClientId || merged.utmSource || merged.landingPage) {
      try {
        window.localStorage.setItem(
          SP_ATTRIBUTION_STORAGE_KEY,
          JSON.stringify({ ...merged, capturedAt: merged.capturedAt || new Date().toISOString() })
        );
      } catch {
        // localStorage 書き込み失敗は無視
      }
    }

    return merged;
  } catch {
    return {};
  }
};

// フリガナ検証用正規表現（ひらがな「ゔ」を含む）
const TRIAL_KANA_REGEX = /^[ぁ-んゔァ-ヶー・\s　]+$/;

// 電話番号の半角正規化（全角数字・全角ハイフン類を半角化し、空白を除去、ハイフンは維持）
const normalizePhoneInput = (raw: string): string =>
  raw
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[ー－―‐−]/g, "-")
    .replace(/[\s　]+/g, "");

// 電話番号の妥当性検証（半角数字とハイフンのみ、数字10〜11桁）
const isValidPhoneInput = (raw: string): boolean => {
  const normalized = normalizePhoneInput(raw);
  if (!/^[0-9-]+$/.test(normalized)) return false;
  const digits = normalized.replace(/[^\d]/g, "");
  return digits.length >= 10 && digits.length <= 11;
};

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
  // 第2・第3希望日時の展開トグル（初期値: 折りたたみで縦幅を短縮）
  const [showExtraDates, setShowExtraDates] = useState(false);
  // 大まかな時間帯・継続時間帯・ご要望の任意詳細折りたたみトグル（初期値: 折りたたみ）
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  // 送信成功フラグ（サンクス画面の表示制御）
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedName, setSubmittedName] = useState("");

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
  // 詳細な時間指定モードの表示切り替えフラグ
  const [customTimeMode1, setCustomTimeMode1] = useState(false);
  const [customTimeMode2, setCustomTimeMode2] = useState(false);
  const [customTimeMode3, setCustomTimeMode3] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ kana?: string; email?: string; phone?: string }>({});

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
    let refFromUrl = "";
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const areaParam = urlParams.get("area")?.trim() || "";
      const facilityParam = urlParams.get("facility")?.trim() || "";
      refFromUrl = (urlParams.get("ref") || urlParams.get("referrer") || "").trim();
      const fallbackUid = (urlParams.get("userId") || urlParams.get("line_user_id") || urlParams.get("uid") || "").trim();

      // 既知商圏に一致する場合のみエリア名を確定（未知?area=単独での誤補完を防止）
      const matchedArea = areaParam ? getAreaBySlugOrId(areaParam) : undefined;
      const areaName = matchedArea ? matchedArea.areaName.split("（")[0] : "";

      if (matchedArea || facilityParam) {
        const suggestedStation = facilityParam
          ? (areaName ? `${areaName}（${facilityParam}）` : facilityParam)
          : areaName;

        setLpContext({
          slug: matchedArea?.slug || "",
          areaName,
          facilityName: facilityParam,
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
          if (key === "frequency" && val === "まずは体験してから決めたい") return false;
          return typeof val === "string" && val.trim().length > 0;
        });

        if (hasValues || selectedTimeSlots.length > 0) {
          const draftPayload = {
            formData,
            selectedTimeSlots,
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

        // アクセストラッキング送信用ヘルパー関数（Web匿名セッションID・GA4アトリビューションも含める）
        const capturedAttribution = captureClientAttribution();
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
                  utm_term: capturedAttribution.utmTerm || undefined,
                  utm_content: capturedAttribution.utmContent || undefined,
                  landing_page: capturedAttribution.landingPage || undefined,
                },
              }),
            }).catch(() => {});
          } catch (_) {}
        };

        const liffId = process.env.NEXT_PUBLIC_TRIAL_LIFF_ID || process.env.NEXT_PUBLIC_LIFF_ID;
        
        // LIFF IDが未設定の場合はWebモードとして安全にフォールバックしつつ閲覧ログを記録
        if (!liffId) {
          const fallbackUid = urlParams.get("userId") || urlParams.get("line_user_id") || urlParams.get("uid");
          if (fallbackUid && isMounted) {
            setUserId(fallbackUid);
          }
          trackViewAccess(fallbackUid || undefined);
          if (isMounted) {
            setIsLiffReady(true);
            setIsLiffEnvironment(false);
          }
          return;
        }

        await liff.init({ liffId });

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
          const fallbackAttribution = captureClientAttribution();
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

  // 入力変更ハンドラ
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target as HTMLInputElement;
    const checked = (e.target as HTMLInputElement).checked;
    const nextValue = type === 'checkbox' ? checked : value;
    
    setFormData(prev => ({
      ...prev,
      [name]: nextValue
    }));

    // 入力修正時に該当フィールドのエラー表示を即時解除
    if (name === "kana" || name === "email" || name === "phone") {
      setFieldErrors(prev => {
        if (!prev[name]) return prev;
        return { ...prev, [name]: undefined };
      });
    }
  };

  // フォーカスアウト（blur）時のやさしい形式チェック
  const handleFieldBlur = (field: "kana" | "email" | "phone") => {
    if (field === "kana") {
      const val = formData.kana.trim();
      if (val && !TRIAL_KANA_REGEX.test(val)) {
        setFieldErrors(prev => ({
          ...prev,
          kana: val.includes("@")
            ? "メールアドレスが入力されています。ひらがなまたはカタカナでご入力ください。"
            : /[a-zA-Z]/.test(val)
              ? "英字（ローマ字）が含まれています。ひらがなまたはカタカナでご入力ください。"
              : "全角カタカナまたはひらがなでご入力ください。"
        }));
      }
    } else if (field === "email") {
      const val = formData.email.trim();
      if (val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        setFieldErrors(prev => ({
          ...prev,
          email: "メールアドレスの形式（例：example@mail.com）をご確認ください。".replace("くだ", "くだ")
        }));
      }
    } else if (field === "phone") {
      const normalized = normalizePhoneInput(formData.phone);
      if (normalized !== formData.phone) {
        setFormData(prev => ({ ...prev, phone: normalized }));
      }
      if (normalized && !isValidPhoneInput(normalized)) {
        setFieldErrors(prev => ({
          ...prev,
          phone: "電話番号は10〜11桁の半角数字（ハイフン可・例：090-1234-5678）でご入力ください。"
        }));
      }
    }
  };

  // クイック選択チップのクリックハンドラ（お悩み・目標をワンタップで追記）
  const handleQuickChipClick = (chipText: string) => {
    setFormData(prev => {
      const current = prev.skillLevel.trim();
      if (!current) {
        return { ...prev, skillLevel: chipText };
      }
      if (current.includes(chipText)) {
        // 既に含まれている場合は削除
        const updated = current
          .split("、")
          .map(s => s.trim())
          .filter(s => s !== chipText)
          .join("、");
        return { ...prev, skillLevel: updated };
      } else {
        // 追記
        return { ...prev, skillLevel: `${current}、${chipText}` };
      }
    });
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
    setSelectedTimeSlots(prev => 
      prev.includes(slot) ? prev.filter(s => s !== slot) : [...prev, slot]
    );
  };

  // スクロールとフォーカス付きのエラー通知
  const scrollToField = (id: string, message: string) => {
    setSubmitError(message);
    sendFormTrackingEvent({
      formType: "trial",
      step: "submit_error",
      lineUserId: userId,
      metadata: { field: id },
    });
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
    } else {
      window.scrollTo({ top: 120, behavior: "smooth" });
    }
  };

  // 入力値バリデーション
  const validateForm = (): boolean => {
    setSubmitError(null);

    if (!formData.name.trim()) {
      scrollToField("name", "お名前を入力してください。");
      return false;
    }
    if (!formData.kana.trim()) {
      scrollToField("kana", "フリガナを入力してください。");
      return false;
    }
    if (!TRIAL_KANA_REGEX.test(formData.kana.trim())) {
      scrollToField(
        "kana",
        formData.kana.includes("@")
          ? "フリガナにメールアドレスが入力されています。全角カタカナまたはひらがなでお名前の読みをご入力ください。"
          : /[a-zA-Z]/.test(formData.kana)
            ? "フリガナに英字（ローマ字）が含まれています。全角カタカナまたはひらがなでお名前の読みをご入力ください。"
            : "フリガナは全角カタカナまたはひらがなで入力してください。"
      );
      return false;
    }
    if (!formData.dob) {
      scrollToField("dob", "生年月日（または年代）を選択してください。");
      return false;
    }
    if (!formData.gender) {
      scrollToField("gender", "性別を選択してください。");
      return false;
    }
    if (showSecondStudent) {
      if (formData.name2.trim() && !formData.dob2) {
        scrollToField("dob2", "2人目の生年月日（または年代）を選択してください。");
        return false;
      }
      if (formData.kana2.trim() && !TRIAL_KANA_REGEX.test(formData.kana2.trim())) {
        scrollToField(
          "kana2",
          formData.kana2.includes("@")
            ? "2人目のフリガナにメールアドレスが入力されています。全角カタカナまたはひらがなでご入力ください。"
            : /[a-zA-Z]/.test(formData.kana2)
              ? "2人目のフリガナに英字（ローマ字）が含まれています。全角カタカナまたはひらがなでご入力ください。"
              : "2人目のフリガナは全角カタカナまたはひらがなで入力してください。"
        );
        return false;
      }
    }
    if (!formData.email.trim()) {
      scrollToField("email", "メールアドレスを入力してください。");
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      scrollToField("email", "有効なメールアドレス形式（例：example@mail.com）で入力してください。");
      return false;
    }
    if (!formData.phone.trim()) {
      scrollToField("phone", "電話番号を入力してください。");
      return false;
    }
    if (!isValidPhoneInput(formData.phone)) {
      scrollToField("phone", "電話番号は10〜11桁の半角数字（ハイフン可）で入力してください。");
      return false;
    }
    if (!formData.station.trim()) {
      scrollToField("station", "最寄駅または希望エリアを入力してください。");
      return false;
    }
    if (!formData.date1) {
      scrollToField("date1", "第1希望日を選択してください。");
      return false;
    }
    if (!formData.skillLevel.trim()) {
      scrollToField("skillLevel", "現在の泳力・お悩みまたは目標を選択・入力してください。");
      return false;
    }
    if (!formData.frequency) {
      scrollToField("frequency", "レッスン希望頻度（または「まずは体験してから決めたい」）を選択してください。");
      return false;
    }
    // ご紹介者様のお名前のセルフ重複チェック（自分の名前が入力されていた場合の親切な案内）
    if (formData.referrerName.trim() && formData.name.trim() && formData.referrerName.trim() === formData.name.trim()) {
      scrollToField("referrerName", "ご紹介者様のお名前にご自身のお名前が入力されています。紹介してくださったお友達・お知り合いのお名前をご入力いただくか、ご紹介者がいない場合はチェックを外して空欄にしてください。");
      return false;
    }
    if (!formData.agreed) {
      scrollToField("agreed", "利用規約への同意が必要です。内容をご確認の上、チェックをお願いします。");
      return false;
    }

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

    // 日時文字列のフォーマット
    const formatDateTime = (date: string, start: string, end: string, slot?: string) => {
      if (!date && !slot) return "";
      if (date && slot && slot !== "custom") {
        return `${date} ${slot}`;
      }
      if (date && start && end) return `${date} ${start}〜${end}`;
      if (date && start) return `${date} ${start}〜`;
      if (date) return date;
      return slot || "";
    };

    // 調整可能な時間帯（チェックボックス選択と自由記述の合成）
    const combinedAvailableTimes = [
      selectedTimeSlots.length > 0 ? `【希望時間帯】${selectedTimeSlots.join("、")}` : "",
      formData.availableTimes.trim()
    ].filter(Boolean).join("\n");

    const attribution = captureClientAttribution();

    const payload = {
      userId: userId || null, // Webブラウザ時はnull許容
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
      notes: formData.notes.trim(),
      referrerName: formData.referrerName.trim(),
      datetime1: formatDateTime(formData.date1, formData.time1Start, formData.time1End, formData.time1Slot),
      datetime2: formatDateTime(formData.date2, formData.time2Start, formData.time2End, formData.time2Slot),
      datetime3: formatDateTime(formData.date3, formData.time3Start, formData.time3End, formData.time3Slot),
      date1: formData.date1,
      time1Start: formData.time1Start || (formData.time1Slot ? formData.time1Slot : ""),
      time1End: formData.time1End,
      date2: formData.date2,
      time2Start: formData.time2Start || (formData.time2Slot ? formData.time2Slot : ""),
      time2End: formData.time2End,
      date3: formData.date3,
      time3Start: formData.time3Start || (formData.time3Slot ? formData.time3Slot : ""),
      time3End: formData.time3End,
      source: isLiffEnvironment ? "LINE/LIFF体験予約フォーム" : "Web体験予約フォーム",
      gaClientId: attribution.gaClientId || undefined,
      gaSessionId: attribution.gaSessionId || undefined,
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
        setSubmitError(errorData.error || "予約の送信に失敗しました。時間をおいて再度お試しください。");
        window.scrollTo({ top: 120, behavior: "smooth" });
      }
    } catch (error: any) {
      console.error("送信エラー:", error);
      setSubmitError("通信エラーが発生しました。インターネット接続をご確認の上、もう一度お試しください。");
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
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="text-center space-y-3">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-sky-500 border-t-transparent"></div>
          <p className="text-sm font-medium text-slate-600">予約フォームを読み込み中...</p>
        </div>
      </div>
    );
  }

  // 送信完了サンクス画面
  if (isSubmitted) {
    const backHref = lpContext?.slug ? `/personal_swim/${lpContext.slug}` : "https://swim-partners.com/";
    const backLabel = lpContext?.slug ? `${lpContext.areaName}の案内ページへ戻る` : "公式サイトへ戻る";

    return (
      <div className="min-h-screen bg-slate-50/70 py-10 px-4 sm:px-6 font-sans">
        <div className="max-w-lg mx-auto space-y-6">
          {/* 3ステップ進捗インジケータ（完了） */}
          <nav aria-label="お申し込みステップ" className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs">
            <ol className="grid grid-cols-3 gap-1.5 text-center text-[11px] sm:text-xs font-bold">
              <li className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-emerald-50 text-emerald-700 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>1. 入力</span>
              </li>
              <li className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-emerald-50 text-emerald-700 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>2. 確認</span>
              </li>
              <li aria-current="step" className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-emerald-600 text-white whitespace-nowrap">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>3. 完了</span>
              </li>
            </ol>
          </nav>

          <Card className="border-emerald-200 bg-white shadow-sm rounded-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-500 to-teal-500 p-6 text-white text-center space-y-2">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/20 backdrop-blur-xs">
                <Check className="h-8 w-8 text-white stroke-[3]" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black">体験予約を受け付けました</h1>
              <p className="text-emerald-100 text-xs sm:text-sm">
                お申し込みありがとうございます。内容を確認の上、担当者よりご連絡いたします。
              </p>
            </div>

            <CardContent className="p-6 sm:p-8 space-y-6 text-slate-700">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 text-sm space-y-2">
                <div className="text-xs text-slate-500 font-semibold">お申込者様</div>
                <div className="text-base font-bold text-slate-900">{submittedName} 様</div>
                <div className="text-xs text-slate-600 pt-1">
                  ご登録のメールアドレス（{formData.email}）宛てに受付確認のご案内をお送りいたします。
                </div>
              </div>

              {/* 今後の流れ */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-sky-500" />
                  <span>今後の流れ</span>
                </h2>
                <div className="space-y-3 text-xs leading-relaxed text-slate-600">
                  <div className="flex gap-3 items-start">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 font-bold text-[11px]">
                      1
                    </span>
                    <div>
                      <strong className="text-slate-800">担当よりご連絡（コーチ調整）</strong>
                      <p className="text-slate-500 mt-0.5">
                        通常24時間以内にご連絡いたしますが、ご希望条件に合わせたコーチの調整に最大3日程度お時間がかかる場合がございます。
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 font-bold text-[11px]">
                      2
                    </span>
                    <div>
                      <strong className="text-slate-800">担当コーチとの日程・場所のご連絡</strong>
                      <p className="text-slate-500 mt-0.5">
                        担当コーチ確定後にコーチのご案内を差し上げます。具体的な日程の確認や当日の集合場所・持ち物などにつきましては、確定した担当コーチと直接ご連絡をお願いしております。
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 font-bold text-[11px]">
                      3
                    </span>
                    <div>
                      <strong className="text-slate-800">体験レッスン当日（60分）</strong>
                      <p className="text-slate-500 mt-0.5">
                        現地プールで専任コーチと合流。一人ひとりの目標やお悩みに合わせたマンツーマンレッスンを実施いたします。
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* お友達紹介特典の適用確認 */}
              {formData.referrerName && (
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
                    className="w-full bg-[#06C755] hover:bg-[#05b34c] text-white font-bold rounded-xl h-12 shadow-xs"
                  >
                    LINEトーク画面へ戻る
                  </Button>
                )}
                {lpContext?.slug ? (
                  <Button
                    asChild
                    variant={isLiffEnvironment ? "outline" : "default"}
                    className={
                      isLiffEnvironment
                        ? "w-full border-slate-300 text-slate-700 hover:bg-slate-100 font-bold rounded-xl h-12"
                        : "w-full bg-sky-500 hover:bg-sky-600 text-white font-bold rounded-xl h-12 shadow-xs"
                    }
                  >
                    <Link href={`/personal_swim/${lpContext.slug}`}>{backLabel}</Link>
                  </Button>
                ) : (
                  <Button
                    asChild
                    variant={isLiffEnvironment ? "outline" : "default"}
                    className={
                      isLiffEnvironment
                        ? "w-full border-slate-300 text-slate-700 hover:bg-slate-100 font-bold rounded-xl h-12"
                        : "w-full bg-sky-500 hover:bg-sky-600 text-white font-bold rounded-xl h-12 shadow-xs"
                    }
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
    <div className="min-h-screen bg-slate-50/60 py-6 sm:py-12 px-3 sm:px-6 font-sans text-slate-900">
      <div className="max-w-xl mx-auto space-y-5 sm:space-y-6">
        {/* ヘッダー・戻るリンク */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {lpContext?.slug ? (
            <Link
              href={`/personal_swim/${lpContext.slug}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors min-w-0"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="truncate">{lpContext.areaName}の案内ページへ戻る</span>
            </Link>
          ) : (
            <a
              href="https://swim-partners.com/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>公式サイトへ戻る</span>
            </a>
          )}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="flex items-center gap-1 text-[11px] font-medium text-slate-400 whitespace-nowrap" title="入力内容は自動保存されます。予定確認などで画面を閉じても消えません。">
              <span>💾</span>
              <span>入力自動保存中</span>
            </div>
            <div className="flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>SSL暗号化通信</span>
            </div>
          </div>
        </div>

        {/* ページタイトル */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-100/80 px-3 py-1 text-xs font-bold text-sky-700">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>完全専任マンツーマン指導</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            体験レッスンお申し込み
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            近所の公営プールでプロコーチによるマンツーマンレッスンをお試しいただけます。
          </p>
        </div>

        {/* 3ステップ進捗インジケータ */}
        <nav aria-label="お申し込みステップ" className="bg-white border border-slate-200 rounded-2xl p-2.5 sm:p-3 shadow-xs">
          <ol className="grid grid-cols-3 gap-1.5 text-center text-[11px] sm:text-xs font-bold">
            <li
              aria-current={!isConfirming ? "step" : undefined}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl whitespace-nowrap transition-colors ${
                !isConfirming
                  ? "bg-sky-600 text-white shadow-xs"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {isConfirming && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
              <span>1. 入力</span>
            </li>
            <li
              aria-current={isConfirming ? "step" : undefined}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl whitespace-nowrap transition-colors ${
                isConfirming
                  ? "bg-sky-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <span>2. 確認</span>
            </li>
            <li className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-slate-100 text-slate-500 whitespace-nowrap">
              <span>3. 完了</span>
            </li>
          </ol>
        </nav>

        {/* 商圏LP経由時の選択中エリア・施設コンテキストバッジ */}
        {lpContext && (
          <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <MapPin className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
              <div className="text-xs text-sky-950 min-w-0">
                <span className="font-bold block">
                  選択中のエリア・施設：
                  {lpContext.areaName
                    ? `${lpContext.areaName}${lpContext.facilityName ? `（${lpContext.facilityName}）` : ""}`
                    : lpContext.facilityName}
                </span>
                <span className="text-[11px] text-sky-700 block mt-0.5">
                  ご希望エリア欄に自動で引き継がれています（変更も可能です）。
                </span>
              </div>
            </div>
            {lpContext.suggestedStation && formData.station.trim() !== lpContext.suggestedStation && (
              <button
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, station: lpContext.suggestedStation }))}
                className="shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg bg-white border border-sky-300 text-sky-700 hover:bg-sky-100 transition-colors whitespace-nowrap"
              >
                この施設を入力欄に反映
              </button>
            )}
          </div>
        )}

        {/* お申し込み前の安心ポイント（料金・支払タイミング・勧誘なし） */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>お申し込み前の安心ポイント</span>
            </h2>
            <span className="text-[11px] font-bold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-100 whitespace-nowrap">
              この画面での決済はありません
            </span>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] sm:text-xs text-slate-600 leading-relaxed">
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span><strong>体験料金：</strong>通常 {TRIAL_REGULAR_PRICE.toLocaleString()}円 / 紹介 {TRIAL_REFERRAL_PRICE.toLocaleString()}円（税込）</span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span><strong>交通費0円：</strong>現地プール入場料（ご自身＋コーチ分）のみ実費</span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span><strong>お支払い：</strong>日程・コーチ確定後に事前決済をご案内</span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span><strong>調整目安：</strong>最大3日以内にご連絡／無理な勧誘なし</span>
            </li>
          </ul>
          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>日程やプールを相談してから決めたい方はこちら：</span>
            <a
              href="/go/line?type=inquiry&pos=trial_form&page=/trial"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#06C755]/10 hover:bg-[#06C755]/20 text-[#059640] font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" />
              <span>公式LINEで事前相談する</span>
            </a>
          </div>
        </div>

        {/* お友達紹介キャンペーン案内バナー */}
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-center gap-2 font-bold text-amber-900 text-sm mb-1.5">
            <span className="text-base">🎁</span>
            <span>お友達紹介キャンペーン実施中！</span>
          </div>
          <p className="text-xs text-amber-800 leading-relaxed">
            ご紹介でお申し込みの方は、初回体験が<strong>特別価格 {TRIAL_REFERRAL_PRICE.toLocaleString()}円（通常 {TRIAL_REGULAR_PRICE.toLocaleString()}円）</strong>となります。<br />
            ご紹介者様のお名前は、フォーム一番下（利用規約の上）の紹介欄にご記入ください。
          </p>
        </div>

        {/* エラーアラート */}
        {submitError && (
          <div role="alert" aria-live="polite" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
            {sanitizeErrorMessage(submitError, 'エラーが発生しました。再度お試しください。')}
          </div>
        )}

        {/* フォームカード */}
        <Card className="border-slate-200 bg-white shadow-sm rounded-2xl overflow-hidden">
          <CardContent className="p-5 sm:p-8">
            {isConfirming ? (
              <div className="space-y-6">
                {/* 確認画面ヘッダー案内 */}
                <div className="bg-gradient-to-r from-sky-50 to-blue-50 border border-sky-200 rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-sky-900 font-bold text-sm mb-1">
                    <Sparkles className="h-4 w-4 text-sky-600" />
                    <span>まだお申し込みは完了していません</span>
                  </div>
                  <p className="text-xs text-sky-800 leading-relaxed">
                    入力内容をご確認の上、ページ下部の「上記内容で体験予約を完了する」ボタンを押して送信してください。
                  </p>
                </div>

                {/* 確認項目プレビューカード */}
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/50">
                  {/* 1. 受講者基本情報 */}
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    <div className="text-xs font-bold text-sky-700 uppercase tracking-wider flex items-center gap-1.5">
                      <User className="h-4 w-4" />
                      <span>受講者様情報</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">お名前</span>
                        <span className="font-bold text-slate-900 text-sm">{formData.name} 様（{formData.kana}）</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">生年月日 / 年代・性別</span>
                        <span className="font-semibold text-slate-700">{formData.dob} {formData.gender && `(${formData.gender})`}</span>
                      </div>
                      {showSecondStudent && formData.name2 && (
                        <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                          <span className="text-slate-400 block text-[11px]">2人目の受講者様</span>
                          <span className="font-bold text-slate-800">{formData.name2} 様（{formData.kana2}） {formData.dob2} {formData.gender2 && `(${formData.gender2})`}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. 連絡先・希望エリア */}
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    <div className="text-xs font-bold text-sky-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Phone className="h-4 w-4" />
                      <span>ご連絡先・希望エリア</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">電話番号</span>
                        <span className="font-semibold text-slate-800">{formData.phone}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">メールアドレス</span>
                        <span className="font-semibold text-slate-800 break-all">{formData.email}</span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-slate-400 block text-[11px]">最寄駅 / 希望エリア</span>
                        <span className="font-semibold text-slate-800 flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                          {formData.station}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 3. 希望日時 */}
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    <div className="text-xs font-bold text-sky-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar className="h-4 w-4" />
                      <span>体験レッスンの希望日時</span>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="flex items-start gap-2">
                        <Badge variant="outline" className="text-[10px] shrink-0 font-bold border-sky-300 text-sky-700 bg-sky-50">第1希望</Badge>
                        <span className="font-bold text-slate-900">{formData.date1} {formData.time1Start && formData.time1End ? `${formData.time1Start}〜${formData.time1End}` : formData.time1Slot}</span>
                      </div>
                      {formData.date2 && (
                        <div className="flex items-start gap-2">
                          <Badge variant="outline" className="text-[10px] shrink-0 font-bold border-slate-300 text-slate-600 bg-slate-50">第2希望</Badge>
                          <span className="font-medium text-slate-700">{formData.date2} {formData.time2Start && formData.time2End ? `${formData.time2Start}〜${formData.time2End}` : formData.time2Slot}</span>
                        </div>
                      )}
                      {formData.date3 && (
                        <div className="flex items-start gap-2">
                          <Badge variant="outline" className="text-[10px] shrink-0 font-bold border-slate-300 text-slate-600 bg-slate-50">第3希望</Badge>
                          <span className="font-medium text-slate-700">{formData.date3} {formData.time3Start && formData.time3End ? `${formData.time3Start}〜${formData.time3End}` : formData.time3Slot}</span>
                        </div>
                      )}
                      {selectedTimeSlots.length > 0 && (
                        <div className="pt-1 text-[11px] text-slate-500">
                          調整可能な時間枠: {selectedTimeSlots.join("、")}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4. 泳力・お悩み・目標 */}
                  <div className="p-4 sm:p-5 space-y-3 bg-white">
                    <div className="text-xs font-bold text-sky-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Waves className="h-4 w-4" />
                      <span>現在の泳力・お悩み</span>
                    </div>
                    <div className="text-xs text-slate-700 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {formData.skillLevel}
                    </div>
                    {formData.notes && (
                      <div className="pt-1">
                        <span className="text-slate-400 block text-[11px] mb-1">ご質問・その他ご要望</span>
                        <div className="text-xs text-slate-600 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-100">
                          {formData.notes}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 5. お友達紹介特典 */}
                  {formData.referrerName && (
                    <div className="p-4 sm:p-5 space-y-1.5 bg-amber-50/70 border-t border-amber-200/80">
                      <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                        <span>🎁</span>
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
                      {sanitizeErrorMessage(submitError, 'エラーが発生しました。再度お試しください。')}
                    </div>
                  )}
                  <Button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleFinalSubmit}
                    className={`w-full h-14 rounded-2xl text-base font-bold shadow-lg transition-all ${
                      isSubmitting
                        ? "bg-slate-300 text-slate-500 cursor-not-allowed"
                        : isLiffEnvironment
                        ? "bg-[#06C755] hover:bg-[#05b34c] text-white shadow-emerald-200"
                        : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200"
                    }`}
                  >
                    {isSubmitting ? (
                      <span className="flex items-center gap-2">
                        <span className="inline-block animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></span>
                        <span>お申し込み送信中...</span>
                      </span>
                    ) : isLiffEnvironment ? (
                      "上記内容でLINE体験予約を完了する"
                    ) : (
                      "上記内容で体験レッスンを申し込む"
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={handleBackToEdit}
                    className="w-full h-12 rounded-xl text-sm font-semibold border-slate-300 text-slate-600 hover:bg-slate-100"
                  >
                    ← 入力画面に戻って修正する
                  </Button>

                  <p className="text-[11px] text-slate-400 text-center">
                    ※送信後、通常24時間以内（コーチ調整により最大3日程度）にご連絡を差し上げます。
                  </p>
                </div>
              </div>
            ) : (
            <form
              noValidate
              onSubmit={handleSubmit}
              onFocusCapture={(e) => {
                const target = e.target as HTMLElement | null;
                const fieldId = target?.id || target?.getAttribute("name") || "";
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
              
              {/* セクション: 基本情報（1人目） */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <User className="h-4 w-4 text-sky-500 shrink-0" />
                    <span>受講者様の基本情報</span>
                  </span>
                  <Badge className="bg-rose-500 text-white text-[10px] hover:bg-rose-500 shrink-0">必須</Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="name" className="text-xs font-semibold text-slate-700">
                      お名前 <span className="text-rose-500">*</span>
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
                      placeholder="例：山田 太郎"
                      className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="kana" className="text-xs font-semibold text-slate-700">
                      フリガナ <span className="text-rose-500">*</span>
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
                      placeholder="例：ヤマダ タロウ"
                      className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                    />
                    {formData.kana.trim() && formData.kana.includes("@") ? (
                      <p className="text-[11px] text-rose-600 font-medium">
                        ⚠️ メールアドレスが入力されています。ひらがなまたはカタカナでお名前の読みをご入力ください。
                      </p>
                    ) : formData.kana.trim() && /[a-zA-Z]/.test(formData.kana) ? (
                      <p className="text-[11px] text-rose-600 font-medium">
                        ⚠️ 英字（ローマ字）が入力されています。ひらがなまたはカタカナでお名前の読みをご入力ください。
                      </p>
                    ) : fieldErrors.kana ? (
                      <p className="text-[11px] text-rose-600 font-medium">{fieldErrors.kana}</p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="dob" className="text-xs font-semibold text-slate-700">
                        生年月日 <span className="text-rose-500">*</span>
                      </Label>
                      <span className="text-[11px] text-sky-600 font-medium">年代ボタンでワンタップ入力も可能</span>
                    </div>

                    {/* 年代・学年のクイック入力チップ */}
                    <div className="flex flex-wrap gap-1.5 pt-0.5 pb-1">
                      {AGE_GROUP_PRESETS.map((preset) => {
                        const isSelected = formData.dob === preset.defaultDob;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setFormData(prev => ({ ...prev, dob: preset.defaultDob }));
                            }}
                            className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                              isSelected
                                ? "bg-sky-500 border-sky-500 text-white font-bold shadow-xs scale-102"
                                : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                            }`}
                          >
                            {isSelected ? `✓ ${preset.label}` : preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                      <div className="space-y-1">
                        <Input
                          id="dob"
                          type="date"
                          name="dob"
                          value={formData.dob}
                          onChange={handleChange}
                          required
                          className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500 bg-white"
                        />
                        <p className="text-[11px] text-slate-500">
                          ※上の年代ボタンを押すか、カレンダーから日付をお選びください（年代ボタンの概算でも可）
                        </p>
                      </div>

                      <div className="space-y-1">
                        <select
                          id="gender"
                          name="gender"
                          value={formData.gender}
                          onChange={handleChange}
                          required
                          className="w-full h-11 px-3 text-base sm:text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-transparent"
                        >
                          <option value="">性別を選択してください *</option>
                          <option value="男性">男性</option>
                          <option value="女性">女性</option>
                          <option value="回答しない">回答しない</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* セクション: 2人目の情報（トグルで折りたたみ） */}
              <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-3">
                <div 
                  className="flex items-center justify-between cursor-pointer select-none"
                  onClick={() => setShowSecondStudent(!showSecondStudent)}
                >
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="toggleSecondStudent"
                      checked={showSecondStudent}
                      onCheckedChange={(checked) => setShowSecondStudent(!!checked)}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <label 
                      htmlFor="toggleSecondStudent" 
                      className="text-xs sm:text-sm font-bold text-slate-800 cursor-pointer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      2人同時の体験レッスンを希望する（兄弟・親子・ペア）
                    </label>
                  </div>
                  <button 
                    type="button" 
                    className="text-slate-400 hover:text-slate-600"
                    aria-label="Toggle second student"
                  >
                    {showSecondStudent ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>

                {showSecondStudent && (
                  <div className="pt-3 border-t border-slate-200/80 space-y-3.5">
                    <p className="text-[11px] text-slate-500">
                      ※2名同時の受講も可能です。2人目の情報をご入力ください。
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <Label htmlFor="name2" className="text-xs font-semibold text-slate-700">お名前（2人目）</Label>
                        <Input
                          id="name2"
                          type="text"
                          name="name2"
                          value={formData.name2}
                          onChange={handleChange}
                          placeholder="例：山田 花子"
                          className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500 bg-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="kana2" className="text-xs font-semibold text-slate-700">フリガナ（2人目）</Label>
                        <Input
                          id="kana2"
                          type="text"
                          name="kana2"
                          value={formData.kana2}
                          onChange={handleChange}
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder="例：ヤマダ ハナコ"
                          className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500 bg-white"
                        />
                        {formData.kana2.trim() && formData.kana2.includes("@") ? (
                          <p className="text-[11px] text-rose-600 font-medium">
                            ⚠️ メールアドレスが入力されています。ひらがなまたはカタカナでお名前の読みをご入力ください。
                          </p>
                        ) : formData.kana2.trim() && /[a-zA-Z]/.test(formData.kana2) ? (
                          <p className="text-[11px] text-rose-600 font-medium">
                            ⚠️ 英字（ローマ字）が入力されています。ひらがなまたはカタカナでお名前の読みをご入力ください。
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="dob2" className="text-xs font-semibold text-slate-700">
                            生年月日（2人目）
                          </Label>
                          <span className="text-[11px] text-sky-600 font-medium">年代ボタンでワンタップ入力も可能</span>
                        </div>

                        {/* 年代・学年のクイック入力チップ */}
                        <div className="flex flex-wrap gap-1.5 pt-0.5 pb-1">
                          {AGE_GROUP_PRESETS.map((preset) => {
                            const isSelected = formData.dob2 === preset.defaultDob;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  setFormData(prev => ({ ...prev, dob2: preset.defaultDob }));
                                }}
                                className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                                  isSelected
                                    ? "bg-sky-500 border-sky-500 text-white font-bold shadow-xs scale-102"
                                    : "bg-white hover:bg-slate-100 border-slate-200 text-slate-700"
                                }`}
                              >
                                {isSelected ? `✓ ${preset.label}` : preset.label}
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
                              className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500 bg-white"
                            />
                            <p className="text-[11px] text-slate-500">
                              ※上の年代ボタンを押すか、カレンダーから日付をお選びください
                            </p>
                          </div>

                          <div className="space-y-1">
                            <select
                              id="gender2"
                              name="gender2"
                              value={formData.gender2}
                              onChange={handleChange}
                              className="w-full h-11 px-3 text-base sm:text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-transparent"
                            >
                              <option value="">性別を選択してください</option>
                              <option value="男性">男性</option>
                              <option value="女性">女性</option>
                              <option value="回答しない">回答しない</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* セクション: 連絡先・希望エリア */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Mail className="h-4 w-4 text-sky-500" />
                    <span>ご連絡先 ＆ 希望エリア</span>
                  </span>
                  <Badge className="bg-rose-500 text-white text-[10px] hover:bg-rose-500">必須</Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="email" className="text-xs font-semibold text-slate-700">
                      メールアドレス <span className="text-rose-500">*</span>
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
                      required
                      placeholder="example@mail.com"
                      className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                    />
                    {fieldErrors.email && (
                      <p className="text-[11px] text-rose-600 font-medium">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className="text-xs font-semibold text-slate-700">
                      電話番号 <span className="text-rose-500">*</span>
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
                      required
                      placeholder="090-1234-5678"
                      className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                    />
                    {fieldErrors.phone && (
                      <p className="text-[11px] text-rose-600 font-medium">{fieldErrors.phone}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="station" className="text-xs font-semibold text-slate-700">
                    最寄駅もしくは希望のエリア <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="station"
                    type="text"
                    name="station"
                    value={formData.station}
                    onChange={handleChange}
                    enterKeyHint="next"
                    required
                    placeholder="例：恵比寿駅、目黒駅、品川区周辺、横浜駅など"
                    className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                  />
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-2.5 text-[11px] text-emerald-800 leading-relaxed">
                    💡 具体的なプール施設が決まっていなくても大丈夫です。ご自宅の最寄り駅を教えていただければ、利用可能な近隣公営温水プールを事務局よりご提案します。
                  </div>
                </div>
              </div>

              {/* セクション: 希望日時 */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-sky-500" />
                    <span>レッスン希望日時</span>
                  </span>
                  <span className="text-[11px] text-slate-500">第1希望のみ必須</span>
                </div>

                {/* 第1希望日時（必須） */}
                <div className="rounded-xl border-2 border-sky-200 bg-white p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="date1" className="text-xs font-bold text-slate-800">
                      第1希望日時 <span className="text-rose-500">*必須</span>
                    </Label>
                    <Badge className="bg-sky-500 text-white text-[10px]">第1希望</Badge>
                  </div>
                  <Input
                    id="date1"
                    type="date"
                    name="date1"
                    value={formData.date1}
                    onChange={handleChange}
                    required
                    className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                  />
                  <div className="pt-1">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1.5">時間帯を選択:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {TIME_SLOT_PRESETS.map((p) => {
                        const isSelected = formData.time1Slot === p.value;
                        return (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => handleSlotSelect(1, p.value)}
                            className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                              isSelected
                                ? "bg-sky-500 border-sky-500 text-white font-bold"
                                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {isSelected ? `✓ ${p.label}` : p.label}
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
                        className={`text-xs px-2.5 py-1.5 rounded-lg border border-dashed font-medium transition-colors ${
                          customTimeMode1
                            ? "bg-sky-50 border-sky-400 text-sky-700 font-bold"
                            : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        ⏱ 時間を細かく指定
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
                          className="h-10 text-xs rounded-lg"
                        />
                        <span className="text-slate-400 text-xs">〜</span>
                        <Input
                          type="time"
                          name="time1End"
                          value={formData.time1End}
                          onChange={handleChange}
                          step="600"
                          className="h-10 text-xs rounded-lg"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* 第2・第3希望日時トグル */}
                <button
                  type="button"
                  onClick={() => setShowExtraDates((prev) => !prev)}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-dashed border-sky-300 bg-sky-50/40 hover:bg-sky-50 text-xs font-bold text-sky-800 transition-colors"
                >
                  <span className="flex items-center gap-2 text-left">
                    <span>{showExtraDates ? "第2・第3希望日時を閉じる" : "＋ 第2・第3希望日時も追加する（任意・確定が早くなります）"}</span>
                    {!showExtraDates && (formData.date2 || formData.date3) && (
                      <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 hover:bg-emerald-100 text-[10px]">
                        入力済
                      </Badge>
                    )}
                  </span>
                  {showExtraDates ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-sky-700" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-sky-700" />
                  )}
                </button>

                {showExtraDates && (
                  <div className="space-y-4">
                    {/* 第2希望日時（任意） */}
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="date2" className="text-xs font-semibold text-slate-700">
                          第2希望日時 <span className="text-slate-400 font-normal">（任意）</span>
                        </Label>
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-medium">早く確定しやすい</span>
                      </div>
                      <Input
                        id="date2"
                        type="date"
                        name="date2"
                        value={formData.date2}
                        onChange={handleChange}
                        className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                      />
                      <div className="pt-1">
                        <div className="flex flex-wrap gap-1.5">
                          {TIME_SLOT_PRESETS.map((p) => {
                            const isSelected = formData.time2Slot === p.value;
                            return (
                              <button
                                key={p.value}
                                type="button"
                                onClick={() => handleSlotSelect(2, p.value)}
                                className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                                  isSelected
                                    ? "bg-sky-500 border-sky-500 text-white font-bold"
                                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {isSelected ? `✓ ${p.label}` : p.label}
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
                            className={`text-xs px-2.5 py-1.5 rounded-lg border border-dashed font-medium transition-colors ${
                              customTimeMode2
                                ? "bg-sky-50 border-sky-400 text-sky-700 font-bold"
                                : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            ⏱ 時間を細かく指定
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
                              className="h-10 text-xs rounded-lg"
                            />
                            <span className="text-slate-400 text-xs">〜</span>
                            <Input
                              type="time"
                              name="time2End"
                              value={formData.time2End}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-xs rounded-lg"
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 第3希望日時（任意） */}
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="date3" className="text-xs font-semibold text-slate-700">
                          第3希望日時 <span className="text-slate-400 font-normal">（任意）</span>
                        </Label>
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-medium">早く確定しやすい</span>
                      </div>
                      <Input
                        id="date3"
                        type="date"
                        name="date3"
                        value={formData.date3}
                        onChange={handleChange}
                        className="h-11 text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                      />
                      <div className="pt-1">
                        <div className="flex flex-wrap gap-1.5">
                          {TIME_SLOT_PRESETS.map((p) => {
                            const isSelected = formData.time3Slot === p.value;
                            return (
                              <button
                                key={p.value}
                                type="button"
                                onClick={() => handleSlotSelect(3, p.value)}
                                className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                                  isSelected
                                    ? "bg-sky-500 border-sky-500 text-white font-bold"
                                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {isSelected ? `✓ ${p.label}` : p.label}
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
                            className={`text-xs px-2.5 py-1.5 rounded-lg border border-dashed font-medium transition-colors ${
                              customTimeMode3
                                ? "bg-sky-50 border-sky-400 text-sky-700 font-bold"
                                : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            ⏱ 時間を細かく指定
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
                              className="h-10 text-xs rounded-lg"
                            />
                            <span className="text-slate-400 text-xs">〜</span>
                            <Input
                              type="time"
                              name="time3End"
                              value={formData.time3End}
                              onChange={handleChange}
                              step="600"
                              className="h-10 text-xs rounded-lg"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* セクション: 泳力・お悩み・目標 */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Waves className="h-4 w-4 text-sky-500" />
                    <span>現在の泳力・お悩み・目標</span>
                  </span>
                  <Badge className="bg-rose-500 text-white text-[10px] hover:bg-rose-500">必須</Badge>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                    <span>よくある目標・お悩み（タップで簡単入力）:</span>
                  </div>
                  {/* クイック選択チップ */}
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SKILL_CHIPS.map((chip) => {
                      const isSelected = formData.skillLevel.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => handleQuickChipClick(chip)}
                          className={`text-xs px-2.5 py-1.5 rounded-full border transition-all ${
                            isSelected
                              ? "bg-sky-500 border-sky-500 text-white font-bold shadow-xs scale-102"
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
                    placeholder="例：水に顔をつけるのが苦手、クロールで息継ぎをすると沈んでしまう、25m完泳したい等（上のボタンから選択も可能です）"
                    className="min-h-[90px] text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500 mt-2"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="frequency" className="text-xs font-semibold text-slate-700">
                    レッスン希望頻度 <span className="text-slate-400 font-normal">（あとから変更可）</span>
                  </Label>
                  <select
                    id="frequency"
                    name="frequency"
                    value={formData.frequency}
                    onChange={handleChange}
                    className="w-full h-11 px-3 text-base sm:text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-transparent"
                  >
                    <option value="まずは体験してから決めたい">まずは体験してから決めたい（未定）</option>
                    <option value="毎週">毎週定期的に受講したい</option>
                    <option value="隔週">隔週（月2回程度）で受講したい</option>
                    <option value="月1回">月1回ペースで受講したい</option>
                    <option value="不定期">不定期・単発で受講したい</option>
                  </select>
                  <p className="text-[11px] text-slate-500">
                    ※迷われている場合は「まずは体験してから決めたい（未定）」のままで問題ありません。
                  </p>
                </div>

                {/* 任意詳細の折りたたみ（調整しやすい大まかな時間帯・継続時の希望・ご質問） */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowOptionalDetails((prev) => !prev)}
                    className="w-full flex items-center justify-between px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100/70 transition-colors"
                  >
                    <span className="flex items-center gap-2 text-left">
                      <span>{showOptionalDetails ? "任意の詳細・ご要望を閉じる" : "詳細・ご要望を追加する（任意：調整しやすい時間帯・ご質問など）"}</span>
                      {!showOptionalDetails &&
                        (selectedTimeSlots.length > 0 ||
                          formData.availableTimes.trim().length > 0 ||
                          formData.notes.trim().length > 0) && (
                          <Badge className="bg-sky-100 text-sky-700 border-sky-200 hover:bg-sky-100 text-[10px]">
                            入力済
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
                          <Clock className="h-3.5 w-3.5 text-sky-600" />
                          <span>調整しやすい大まかな時間帯（複数選択可・任意）</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {GENERAL_TIME_SLOT_OPTIONS.map((slot) => {
                            const isChecked = selectedTimeSlots.includes(slot);
                            return (
                              <label
                                key={slot}
                                className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer border transition-colors select-none ${
                                  isChecked
                                    ? "bg-sky-50 border-sky-300 text-sky-800 font-semibold"
                                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleTimeSlotCheckboxToggle(slot)}
                                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 h-3.5 w-3.5"
                                />
                                <span>{slot}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="availableTimes" className="text-xs font-semibold text-slate-700">
                          継続受講をご検討の場合、受講可能な曜日や時間帯（任意）
                        </Label>
                        <Textarea
                          id="availableTimes"
                          name="availableTimes"
                          value={formData.availableTimes}
                          onChange={handleChange}
                          placeholder="例：土曜日の午前中、水曜日の16時以降など"
                          className="min-h-[60px] text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="notes" className="text-xs font-semibold text-slate-700">
                          ご質問・ご要望など（任意）
                        </Label>
                        <Textarea
                          id="notes"
                          name="notes"
                          value={formData.notes}
                          onChange={handleChange}
                          placeholder="気になる点やコーチへのご要望など、何でもご自由にご記入ください"
                          className="min-h-[70px] text-base sm:text-sm rounded-xl border-slate-200 focus-visible:ring-sky-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* セクション: お友達紹介（任意・最下部トグル配置） */}
              <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/80 to-orange-50/60 p-4 sm:p-5 space-y-3 shadow-xs">
                <div 
                  className="flex items-center justify-between cursor-pointer select-none"
                  onClick={() => {
                    const next = !hasReferrer;
                    setHasReferrer(next);
                    if (!next) {
                      setFormData(prev => ({ ...prev, referrerName: "" }));
                    } else {
                      setTimeout(() => referrerInputRef.current?.focus(), 80);
                    }
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <Checkbox
                      id="toggleReferrer"
                      checked={hasReferrer}
                      onCheckedChange={(checked) => {
                        const next = !!checked;
                        setHasReferrer(next);
                        if (!next) {
                          setFormData(prev => ({ ...prev, referrerName: "" }));
                        } else {
                          setTimeout(() => referrerInputRef.current?.focus(), 80);
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="h-5 w-5 data-[state=checked]:bg-amber-500 data-[state=checked]:border-amber-500"
                    />
                    <div>
                      <label 
                        htmlFor="toggleReferrer" 
                        className="text-xs sm:text-sm font-bold text-amber-950 cursor-pointer block"
                        onClick={(e) => e.stopPropagation()}
                      >
                        🎁 お友達・既存会員様からのご紹介の方はこちら（特別価格 {TRIAL_REFERRAL_PRICE.toLocaleString()}円）
                      </label>
                      <p className="text-[11px] text-amber-800">
                        ご紹介者がいらっしゃる場合はチェックを入れてお名前をご記入ください
                      </p>
                    </div>
                  </div>
                  <button 
                    type="button" 
                    className="text-amber-700/60 hover:text-amber-900 ml-2"
                    aria-label="Toggle referrer input"
                  >
                    {hasReferrer ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>

                {hasReferrer && (
                  <div className="pt-3 border-t border-amber-200/80 space-y-2">
                    <Label htmlFor="referrerName" className="text-xs font-semibold text-amber-950">
                      ご紹介いただいた方（お友達・会員様）のお名前
                    </Label>
                    <Input
                      ref={referrerInputRef}
                      id="referrerName"
                      type="text"
                      name="referrerName"
                      value={formData.referrerName}
                      onChange={handleChange}
                      placeholder="例：紹介してくれたお友達のお名前（田中 〇〇 様）"
                      className="h-11 text-base sm:text-sm rounded-xl border-amber-200 bg-white focus-visible:ring-amber-500"
                    />
                    {formData.name.trim() && formData.referrerName.trim() === formData.name.trim() && (
                      <p className="text-xs text-rose-600 font-medium">
                        ⚠️ 受講者様ご自身のお名前が入力されています。紹介してくださったお友達・お知り合いのお名前をご入力ください。
                      </p>
                    )}
                    <p className="text-[11px] text-amber-700">
                      ※ご紹介者様をご記入いただくと、初回体験が特別価格{TRIAL_REFERRAL_PRICE.toLocaleString()}円（通常{TRIAL_REGULAR_PRICE.toLocaleString()}円）となります。
                    </p>
                  </div>
                )}
              </div>

              {/* セクション: 利用規約 */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="text-xs font-bold text-slate-800">利用規約への同意</div>
                <div className="h-36 overflow-y-auto p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                  {termsText === null ? "利用規約を読み込み中..." : termsText}
                </div>

                <div 
                  className={`flex items-center gap-3 p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                    formData.agreed 
                      ? "bg-sky-50/80 border-sky-300 ring-1 ring-sky-200" 
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100/70"
                  }`}
                  onClick={() => setFormData(prev => ({ ...prev, agreed: !prev.agreed }))}
                >
                  <Checkbox
                    id="agreed"
                    name="agreed"
                    checked={formData.agreed}
                    onCheckedChange={(checked) => setFormData(prev => ({ ...prev, agreed: !!checked }))}
                    onClick={(e) => e.stopPropagation()}
                    className="h-5 w-5 data-[state=checked]:bg-sky-500 data-[state=checked]:border-sky-500"
                  />
                  <Label 
                    htmlFor="agreed" 
                    className="text-xs sm:text-sm font-bold text-slate-800 cursor-pointer flex-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    上記の利用規約に同意する <span className="text-rose-500">*</span>
                  </Label>
                </div>
              </div>

              {/* 確認画面へ進むボタン */}
              <div className="pt-2 space-y-3">
                {submitError && (
                  <div role="alert" aria-live="polite" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
                    {sanitizeErrorMessage(submitError, '入力内容をご確認ください。')}
                  </div>
                )}

                <Button
                  type="submit"
                  className={`w-full h-14 rounded-2xl text-sm sm:text-base font-bold shadow-md transition-all ${
                    isLiffEnvironment
                      ? "bg-[#06C755] hover:bg-[#05b34c] text-white shadow-emerald-100"
                      : "bg-sky-500 hover:bg-sky-600 text-white shadow-sky-100"
                  }`}
                >
                  入力内容を確認する
                </Button>
                <p className="text-[11px] text-slate-400 text-center">
                  ※次の画面で入力内容をご確認いただいた後、正式なお申し込みとなります（ここでは決済されません）。
                </p>

                <div className="pt-2 border-t border-slate-100 text-center">
                  <a
                    href="/go/line?type=inquiry&pos=trial_form&page=/trial"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#059640] hover:underline py-1"
                  >
                    <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>入力に迷ったら・日程が合わない場合は公式LINEで相談</span>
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
