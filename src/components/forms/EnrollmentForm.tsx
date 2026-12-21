"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import liff from '@line/liff';
import { createEnrollmentCheckoutSession } from '@/actions/stripe_enrollment';
import { sendFormTrackingEvent } from '@/lib/form-tracking-client';
import { createClient } from '@/lib/supabase/client';

interface DBPlan {
  id: string;
  name: string;
  fee: number;
  stripe_price_id: string;
  active: boolean;
  display_order: number;
  is_package?: boolean;
  ticket_count?: number;
  description?: string | null;
  rules?: string | null;
  show_in_enroll?: boolean;
}

interface SingleLesson {
  id: string;
  name: string;
  unit_price: number;
}

interface ConsentItem {
  id: string;
  label: string;
  text: string;
  target?: 'all' | 'monthly' | 'package' | 'single';
}

interface EnrollmentFormProps {
  dbPlans: DBPlan[];
  defaultPlanId?: string;
  defaultDuration?: '60' | '90' | '120';
  isPreview?: boolean;
  consentTermsJson?: string;
  consentRulesJson?: string;
  singleLessons?: SingleLesson[];
  showSinglePrices?: boolean;
  loggedInStudent?: {
    id: string;
    fullName: string;
    lineUserId: string | null;
  } | null;
  authenticatedWebEmail?: string | null;
  isCanceled?: boolean;
  isNonProduction?: boolean;
}

// 許可する同意・ルール項目の対象プラン種別
const VALID_CONSENT_TARGETS = new Set(['all', 'monthly', 'package', 'single']);

// 単発プランで除外すべき「年会費不要・無料・0円」系ルール判定（3,300円等の金額誤爆防止の負の後読み付き）
const NO_ADMISSION_FEE_RULE_REGEX =
  /(入会金・?年会費|年会費)[^。\n]*?(不要|かかりません|かからず|かからない|(?<![0-9０-９,])[0０]円|無料|なし|無し)/;

// 単発プラン選択時の「年会費不要」系ルール判定
function isNoAdmissionFeeRule(item: ConsentItem): boolean {
  if (item.id === 'rule-no-admission-fee') return true;
  if (item.target === 'single') return false;
  return (
    NO_ADMISSION_FEE_RULE_REGEX.test(item.label) ||
    NO_ADMISSION_FEE_RULE_REGEX.test(item.text)
  );
}

// 月謝専用ルール判定（単発・パッケージでは除外）
function isMonthlySpecificRule(item: ConsentItem): boolean {
  return (
    item.id === 'rule-transfer-period' ||
    /振替.*有効期間|月謝/.test(`${item.label} ${item.text}`)
  );
}

// パッケージ専用ルール判定（単発では除外）
function isPackageSpecificRule(item: ConsentItem): boolean {
  return (
    item.id === 'rule-package-guarantee' ||
    /完泳保証/.test(`${item.label} ${item.text}`)
  );
}

// 月謝専用同意項目判定（単発・パッケージへの誤混入を防止）
function isMonthlyOnlyConsent(item: ConsentItem): boolean {
  return (
    item.id === 'billing-monthly' ||
    item.id === 'initial-lessons' ||
    /月謝|毎月1日|自動引き落とし（継続課金）|継続課金|先行受講|初回レッスン枠自動割り当て/.test(
      `${item.label} ${item.text}`
    )
  );
}

// 設定JSONの要素構造・型を厳格に検証してパースする
function safeParseConsentJson(jsonStr?: string): ConsentItem[] {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item)
      )
      .filter(
        (item) =>
          typeof item.id === 'string' &&
          item.id.trim().length > 0 &&
          typeof item.text === 'string' &&
          item.text.trim().length > 0 &&
          typeof item.label === 'string'
      )
      .map((item) => ({
        id: (item.id as string).trim(),
        label: (item.label as string).trim(),
        text: (item.text as string).trim(),
        target:
          typeof item.target === 'string' && VALID_CONSENT_TARGETS.has(item.target)
            ? (item.target as ConsentItem['target'])
            : undefined,
      }));
  } catch {
    return [];
  }
}

export default function EnrollmentForm({
  dbPlans,
  defaultPlanId = '',
  defaultDuration,
  isPreview = false,
  consentTermsJson = '[]',
  consentRulesJson = '[]',
  singleLessons = [],
  showSinglePrices = true,
  loggedInStudent = null,
  authenticatedWebEmail = null,
  isCanceled = false,
  isNonProduction = false,
}: EnrollmentFormProps) {
  const [selectedParentPlan, setSelectedParentPlan] = useState('');
  const [selectedDuration, setSelectedDuration] = useState<'60' | '90' | '120'>('60');
  const [agreedTermIds, setAgreedTermIds] = useState<Record<string, boolean>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);

  // プレビューモード・キャンセル戻り判定（サーバーProp + クライアントURLパラメータ）
  const [activePreview, setActivePreview] = useState(isPreview);
  const [showCanceledBanner, setShowCanceledBanner] = useState(Boolean(isCanceled));

  // LIFF関連のステート
  const [isLiffReady, setIsLiffReady] = useState(false);
  const [liffError, setLiffError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 非LIFF一般Webユーザー向けメールOTP本人確認ステート
  const [verifiedWebEmail, setVerifiedWebEmail] = useState<string | null>(authenticatedWebEmail);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const hasTrackedViewRef = useRef(false);
  const hasSubmittedRef = useRef(false);

  // DB上のパッケージプラン一覧を抽出
  const packagePlans = useMemo(
    () => dbPlans.filter((p) => p.is_package),
    [dbPlans]
  );

  // defaultPlanId・defaultDuration（およびURLクエリ）による初期プラン＆時間の選択
  useEffect(() => {
    const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const queryPlan = urlParams?.get('plan') || '';
    const queryDuration = urlParams?.get('duration') || '';
    const effectivePlanId = defaultPlanId || queryPlan;
    const resolvedDuration =
      defaultDuration ||
      (queryDuration === '60' || queryDuration === '90' || queryDuration === '120'
        ? queryDuration
        : undefined);

    if (resolvedDuration) {
      setSelectedDuration(resolvedDuration);
    }

    if (!effectivePlanId) return;

    const matchedPkg = packagePlans.find((p) => p.id === effectivePlanId);
    if (matchedPkg) {
      setSelectedParentPlan(matchedPkg.id);
      return;
    }
    if (effectivePlanId === 'package-25m') {
      setSelectedParentPlan(packagePlans[0]?.id || 'package-25m');
      return;
    }

    const matchedDbPlan = dbPlans.find((p) => p.id === effectivePlanId);
    if (
      effectivePlanId === 'single' ||
      (matchedDbPlan && (matchedDbPlan.name === '単発' || matchedDbPlan.name.includes('単発')))
    ) {
      setSelectedParentPlan('single');
      return;
    }

    // monthly-1-60 / monthly-2-90 / monthly-4-90 等のハイフン付き指定にも対応
    if (
      effectivePlanId === 'monthly-1' ||
      effectivePlanId === 'monthly-1-60' ||
      effectivePlanId === 'monthly-1-60-test' ||
      effectivePlanId === 'monthly-1-60-preview'
    ) {
      setSelectedParentPlan('monthly-1');
      setSelectedDuration('60');
      return;
    }

    const durationSuffixMatch = effectivePlanId.match(/^(monthly-[124])-(60|90|120)$/);
    if (durationSuffixMatch) {
      setSelectedParentPlan(durationSuffixMatch[1]);
      if (durationSuffixMatch[1] === 'monthly-1') {
        setSelectedDuration('60');
      } else if (!resolvedDuration) {
        setSelectedDuration(durationSuffixMatch[2] as '60' | '90' | '120');
      }
      return;
    }

    if (effectivePlanId === 'monthly-4' || effectivePlanId === 'monthly-2') {
      setSelectedParentPlan(effectivePlanId);
      return;
    }

    if (matchedDbPlan) {
      if (matchedDbPlan.name.includes('月4回')) {
        setSelectedParentPlan('monthly-4');
      } else if (matchedDbPlan.name.includes('月2回')) {
        setSelectedParentPlan('monthly-2');
      } else if (matchedDbPlan.name.includes('月1回') && !matchedDbPlan.name.includes('特例')) {
        setSelectedParentPlan('monthly-1');
        setSelectedDuration('60');
        return;
      }
      if (!resolvedDuration) {
        if (matchedDbPlan.name.includes('120分')) setSelectedDuration('120');
        else if (matchedDbPlan.name.includes('90分')) setSelectedDuration('90');
        else if (matchedDbPlan.name.includes('60分')) setSelectedDuration('60');
      }
    }
  }, [defaultPlanId, defaultDuration, dbPlans, packagePlans]);

  // プラン・時間変更時に同意チェックとエラーをリセット
  useEffect(() => {
    setAgreedTermIds({});
    setSubmitError(null);
  }, [selectedParentPlan, selectedDuration]);

  // 入会フォーム閲覧計測（初回のみ）
  useEffect(() => {
    if (!isLiffReady || activePreview || hasTrackedViewRef.current) return;
    hasTrackedViewRef.current = true;
    sendFormTrackingEvent({
      formType: 'enroll',
      step: 'view',
      lineUserId: userId,
    });
  }, [isLiffReady, activePreview, userId]);

  // ページ離脱時の計測（送信完了前の離脱のみ記録）
  useEffect(() => {
    if (!isLiffReady || activePreview) return;
    const handlePageHide = () => {
      if (hasSubmittedRef.current) return;
      sendFormTrackingEvent({
        formType: 'enroll',
        step: 'abandon',
        lineUserId: userId,
        metadata: { selected_plan: selectedParentPlan || null },
        useBeacon: true,
      });
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isLiffReady, activePreview, userId, selectedParentPlan]);

  // LIFF初期化とLINEユーザーID / Web会員セッションの確立（無検証のURLクエリ?userId=は使用しない）
  useEffect(() => {
    const initLiff = async () => {
      try {
        const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const previewMode = isPreview || urlParams?.get('preview') === 'true';
        if (previewMode) {
          setActivePreview(true);
        }
        if (isCanceled || urlParams?.get('cancel') === 'true') {
          setShowCanceledBanner(true);
        }

        if (previewMode && !loggedInStudent && !authenticatedWebEmail) {
          setUserId("preview_user_mode");
          setIsLiffReady(true);
          return;
        }

        const liffId = process.env.NEXT_PUBLIC_ENROLL_LIFF_ID || process.env.NEXT_PUBLIC_LIFF_ID;
        if (!liffId) {
          if (loggedInStudent) {
            setUserId(loggedInStudent.lineUserId || null);
            setLiffError(null);
            setIsLiffReady(true);
            return;
          }
          if (authenticatedWebEmail) {
            setVerifiedWebEmail(authenticatedWebEmail);
            setLiffError(null);
            setIsLiffReady(true);
            return;
          }
          throw new Error("LINE環境外からアクセスされています。メール認証または会員ログインからお手続きください。");
        }

        if (liff.id === null) {
          await liff.init({ liffId });
        }

        if (liff.isLoggedIn()) {
          const profile = await liff.getProfile();
          setUserId(profile.userId);
          setIsLiffReady(true);
        } else {
          if (loggedInStudent) {
            setUserId(loggedInStudent.lineUserId || null);
            setLiffError(null);
            setIsLiffReady(true);
            return;
          }
          if (authenticatedWebEmail) {
            setVerifiedWebEmail(authenticatedWebEmail);
            setLiffError(null);
            setIsLiffReady(true);
            return;
          }
          if (liff.isInClient()) {
            const redirectUri = window.location.origin + window.location.pathname + window.location.search;
            setLiffError("LINEログインが必要です。ログイン画面へ移動します...");
            setIsLiffReady(true);
            liff.login({ redirectUri });
            return;
          }
          setLiffError("通常のWebブラウザからアクセスされているため、本人確認（メール認証・会員ログイン・公式LINE）が必要です。");
          setIsLiffReady(true);
        }
      } catch (error: any) {
        console.error("LIFF初期化エラー:", error);
        if (loggedInStudent) {
          setUserId(loggedInStudent.lineUserId || null);
          setLiffError(null);
          setIsLiffReady(true);
          return;
        }
        if (authenticatedWebEmail) {
          setVerifiedWebEmail(authenticatedWebEmail);
          setLiffError(null);
          setIsLiffReady(true);
          return;
        }
        setLiffError(error.message || "本人確認情報を取得できませんでした。");
        setIsLiffReady(true);
      }
    };

    initLiff();
  }, [isPreview, isCanceled, loggedInStudent, authenticatedWebEmail]);

  // プラン選択肢（DBパッケージを動的反映、未登録時はフォールバック）
  const PARENT_PLANS = useMemo(() => {
    const basePlans: Array<{ id: string; name: string; isPackage?: boolean; priceLabel: string }> = [
      {
        id: 'monthly-4',
        name: '月4回継続プラン',
        priceLabel: (() => {
          const fees = dbPlans
            .filter((p) => !p.is_package && p.name.includes('月4回'))
            .map((p) => p.fee)
            .filter((f) => typeof f === 'number' && f > 0);
          return fees.length > 0 ? `月額 ¥${Math.min(...fees).toLocaleString()}〜` : '月額制';
        })(),
      },
      {
        id: 'monthly-2',
        name: '月2回継続プラン',
        priceLabel: (() => {
          const fees = dbPlans
            .filter((p) => !p.is_package && p.name.includes('月2回'))
            .map((p) => p.fee)
            .filter((f) => typeof f === 'number' && f > 0);
          return fees.length > 0 ? `月額 ¥${Math.min(...fees).toLocaleString()}〜` : '月額制';
        })(),
      },
      {
        id: 'monthly-1',
        name: '月1回・60分プラン',
        priceLabel: (() => {
          const monthly1Db = dbPlans.find(
            (p) => !p.is_package && p.name.includes('月1回') && !p.name.includes('特例')
          );
          const fee = monthly1Db?.fee ?? 10000;
          return `月1回・60分 ¥${fee.toLocaleString()}/月`;
        })(),
      },
      {
        id: 'single',
        name: '単発プラン',
        priceLabel: (() => {
          const singleDb = dbPlans.find((p) => p.name === '単発' || p.name.includes('単発'));
          const annualFee = singleDb?.fee ?? 3300;
          return `年額 ¥${annualFee.toLocaleString()}（実質¥${Math.round(annualFee / 12).toLocaleString()}/月）`;
        })(),
      },
    ];

    if (packagePlans.length > 0) {
      for (const pkg of packagePlans) {
        basePlans.push({
          id: pkg.id,
          name: pkg.name,
          isPackage: true,
          priceLabel: `一括 ¥${(pkg.fee ?? 0).toLocaleString()}`,
        });
      }
    } else {
      basePlans.push({
        id: 'package-25m',
        name: '25m完泳パッケージ（全12回）',
        isPackage: true,
        priceLabel: '一括 ¥120,000',
      });
    }

    return basePlans;
  }, [dbPlans, packagePlans]);

  const parsedConsentRules = useMemo(() => safeParseConsentJson(consentRulesJson), [consentRulesJson]);
  const parsedConsentTerms = useMemo(() => safeParseConsentJson(consentTermsJson), [consentTermsJson]);

  // 選択された親プランと時間に基づいて、具体的なDBプランを取得する
  const activePlan = useMemo(() => {
    if (!selectedParentPlan) return null;

    const getDynamicRules = (category: 'monthly' | 'package' | 'single', dbRules?: string | null, fallbackRules: string[] = []) => {
      if (dbRules && dbRules.trim().length > 0) {
        return dbRules.split('\n').map((s) => s.trim()).filter(Boolean);
      }

      const matchedItems = parsedConsentRules.filter((r) => {
        if (category === 'monthly') {
          // 月謝プランのみ target 未設定の旧形式データを後方互換で許容
          return !r.target || r.target === 'all' || r.target === 'monthly';
        }
        if (category === 'package') {
          // パッケージでは旧形式(!r.target)および月謝専用ルールを除外
          return (r.target === 'all' || r.target === 'package') && !isMonthlySpecificRule(r);
        }
        // 単発プランでは旧形式(!r.target)・「年会費不要/0円/無料」系・月謝専用・パッケージ専用ルールを除外
        return (
          (r.target === 'all' || r.target === 'single') &&
          !isNoAdmissionFeeRule(r) &&
          !isMonthlySpecificRule(r) &&
          !isPackageSpecificRule(r)
        );
      });

      const matchedTexts = Array.from(new Set(matchedItems.map((r) => r.text).filter(Boolean)));

      if (category === 'single') {
        if (matchedTexts.length === 0) return fallbackRules;
        const hasSingleSpecific = matchedItems.some((r) => r.target === 'single');
        if (!hasSingleSpecific) {
          // 単発専用ルールがDB/propsに未定義の場合は年額管理料・次月5日後払いルールを先頭に保証し共通ルールとマージ
          const mandatorySingleRules = fallbackRules.slice(0, 2);
          return Array.from(new Set([...mandatorySingleRules, ...matchedTexts]));
        }
        return matchedTexts;
      }

      return matchedTexts.length > 0 ? matchedTexts : fallbackRules;
    };

    // パッケージプラン（動的DBプランまたはフォールバック）
    const matchedPkg = packagePlans.find((p) => p.id === selectedParentPlan);
    if (matchedPkg || selectedParentPlan === 'package-25m') {
      const dbPlan = matchedPkg || dbPlans.find((p) => p.is_package || p.name.includes('25m') || p.name.includes('パッケージ'));
      const defaultPkgRules = [
        'プロの完泳保証付き（万が一12回で泳げなかった場合、最大4回分の補講レッスンを無償提供）。',
        '1回あたり8,500円（月4回コースと同等の特別価格）で受講可能です。',
        'コーチの交通費・施設利用料がすべて含まれています。',
      ];
      return {
        id: dbPlan?.id || '253598b8-7e11-463c-af47-5d19097b3589',
        stripePriceId: dbPlan?.stripe_price_id || 'price_1TbyknP0UQGtpYXmhBnVRsx6',
        name: dbPlan?.name || '25m完泳パッケージ（全12回）',
        price: dbPlan?.fee ?? 120000,
        period: '一括',
        isPackage: true,
        isSingle: false,
        ticketCount: dbPlan?.ticket_count,
        description: dbPlan?.description || '夏までに絶対に泳ぎたい方向け！圧倒的安心の「完泳保証」が付いたパッケージです。',
        rules: getDynamicRules('package', dbPlan?.rules, defaultPkgRules),
      };
    }

    if (selectedParentPlan === 'single') {
      const dbPlan = dbPlans.find((p) => p.name === '単発' || p.name.includes('単発'));
      const annualFee = dbPlan?.fee ?? 3300;
      const defaultSingleRules = [
        `システム管理料・年会費として${annualFee.toLocaleString()}円/年が発生いたします（初回手続き時に即時決済）。`,
        'レッスンを受講した分だけ、次月5日にご登録カードから自動決済されます（システム都合により前後する場合があります）。',
        'コーチの交通費・施設利用料が含まれています。',
      ];
      return {
        id: dbPlan?.id || '',
        stripePriceId: dbPlan?.stripe_price_id || 'price_1UDkQlP0UQGtpYXmb0jVWVrp',
        name: dbPlan?.name || '単発プラン',
        price: annualFee,
        period: '年',
        isPackage: false,
        isSingle: true,
        ticketCount: undefined,
        description: dbPlan?.description || '定期的に通うのが難しい方へ。受講した分だけ後払い決済されるプランです。',
        rules: getDynamicRules('single', dbPlan?.rules, defaultSingleRules),
      };
    }

    // 月1回（60分固定）
    if (selectedParentPlan === 'monthly-1') {
      const dbPlan = dbPlans.find(
        (p) =>
          !p.is_package &&
          p.name.includes('月1回') &&
          !p.name.includes('特例') &&
          !p.name.includes('90分') &&
          !p.name.includes('120分')
      );
      const fee = dbPlan?.fee ?? 10000;
      const defaultMonthly1Rules = [
        `月1回・60分 ¥${fee.toLocaleString()}/月（税込）。入会金・年会費・システム管理費はすべて0円です。`,
        '振替は翌月末まで1回ご利用いただけます。',
        'コーチの交通費・通常施設利用料込み（1,000円超は超過分実費、ご自身の入場料は別途）。',
        'キャンセル・日程変更は前日正午（12:00）まで無料です。',
      ];
      const customRules =
        dbPlan?.rules && dbPlan.rules.trim().length > 0
          ? dbPlan.rules.split('\n').map((s) => s.trim()).filter(Boolean)
          : defaultMonthly1Rules;

      return {
        id: dbPlan?.id || (activePreview ? 'monthly-1-60-preview' : isNonProduction ? 'monthly-1-60-test' : ''),
        stripePriceId: dbPlan?.stripe_price_id || '',
        name: dbPlan?.name || '月1回・60分 ¥10,000',
        price: fee,
        period: '月',
        isPackage: false,
        isSingle: false,
        ticketCount: undefined,
        description:
          dbPlan?.description ||
          '月1回ペースで無理なく継続したい方向けの「月1回・60分 ¥10,000/月」プランです。入会金・年会費・システム管理費はすべて0円です。',
        rules: customRules,
      };
    }

    // 月2回 / 月4回
    const isMonthly4 = selectedParentPlan === 'monthly-4';

    // DB内のプラン検索（「月4回プラン（60分）」や「月4回（60分）」などの表記ゆれに対応）
    const dbPlan = dbPlans.find((p) => {
      if (p.is_package) return false;
      const matchDuration = p.name.includes(`${selectedDuration}分`);
      const matchCount = isMonthly4 ? p.name.includes('月4回') : p.name.includes('月2回');
      return matchCount && matchDuration;
    });

    const defaultDesc = isMonthly4
      ? `着実にステップアップしたい方へ。定期的にお得に通えるおすすめの月4回（${selectedDuration}分）プランです。`
      : `ご自身のペースで無理なく、コツコツと継続していきたい方向けの月2回（${selectedDuration}分）プランです。`;
    const defaultMonthlyRules = [
      'コーチの交通費・施設利用料がすべて含まれています。',
      isMonthly4
        ? 'レッスンの追加・先行利用は「8,500円/回」で可能です。'
        : 'レッスンの追加・先行利用は「8,700円/回」で可能です。',
      '振替の有効期間は【2ヶ月間】となります。',
      '入会金・年会費は一切かかりません。',
    ];

    return {
      id: dbPlan?.id || '',
      stripePriceId: dbPlan?.stripe_price_id || '',
      name: dbPlan?.name || (isMonthly4 ? `月4回継続プラン（${selectedDuration}分）` : `月2回継続プラン（${selectedDuration}分）`),
      price: dbPlan?.fee ?? 0,
      period: '月',
      isPackage: false,
      isSingle: false,
      ticketCount: undefined,
      description: dbPlan?.description || defaultDesc,
      rules: getDynamicRules('monthly', dbPlan?.rules, defaultMonthlyRules),
    };
  }, [selectedParentPlan, selectedDuration, dbPlans, packagePlans, parsedConsentRules, activePreview, isNonProduction]);

  // 選択中プランに応じた動的同意チェックリストを構築
  const activeConsentItems = useMemo((): ConsentItem[] => {
    if (!activePlan) return [];

    const category: 'package' | 'single' | 'monthly' = activePlan.isPackage
      ? 'package'
      : activePlan.isSingle
        ? 'single'
        : 'monthly';

    const matchedFromConfig = parsedConsentTerms.filter((item) => {
      if (category === 'monthly') {
        // 月謝プランのみ target 未設定の旧形式を後方互換で許容し、他プラン専用IDは除外
        return (
          (!item.target || item.target === 'all' || item.target === 'monthly') &&
          item.id !== 'billing-package' &&
          item.id !== 'billing-single'
        );
      }
      if (category === 'package') {
        // パッケージでは !item.target の旧形式・月謝専用項目・単発専用IDを除外
        return (
          (item.target === 'all' || item.target === 'package') &&
          !isMonthlyOnlyConsent(item) &&
          item.id !== 'billing-single'
        );
      }
      // 単発では !item.target の旧形式・月謝専用項目・パッケージ専用IDを除外
      return (
        (item.target === 'all' || item.target === 'single') &&
        !isMonthlyOnlyConsent(item) &&
        item.id !== 'billing-package'
      );
    });

    if (category === 'single') {
      // 単発プランは年会費即時決済＋受講分後払いの明示同意が必須（月謝の自動課金文言は絶対に出さない）
      const hasSingleSpecific = matchedFromConfig.some(
        (item) => item.target === 'single' || item.id === 'billing-single'
      );
      const singleBillingItem: ConsentItem = {
        id: 'billing-single',
        label: '年会費（即時決済）および都度受講料に関する同意',
        text: `単発プランのシステム管理料・年会費（年額 ¥${activePlan.price.toLocaleString()}・1年ごと自動更新）が本日即時決済されること、および受講したレッスン料金のみ登録クレジットカードより後払い決済されることに同意します。（Stripeシステムを利用）`,
        target: 'single',
      };
      if (matchedFromConfig.length > 0) {
        return hasSingleSpecific ? matchedFromConfig : [singleBillingItem, ...matchedFromConfig];
      }
      return [
        singleBillingItem,
        {
          id: 'cancel-single',
          label: 'キャンセル規定・受講ルールに関する同意',
          text: '選択したプランに記載の受講ルールおよびキャンセル規定（前日12:00以降のキャンセルは100%等）を遵守することに同意します。',
          target: 'all',
        },
      ];
    }

    if (category === 'package') {
      // パッケージプランでも一括決済の明示同意を先頭に保証する
      const hasPackageSpecific = matchedFromConfig.some(
        (item) => item.target === 'package' || item.id === 'billing-package'
      );
      const packageBillingItem: ConsentItem = {
        id: 'billing-package',
        label: 'パッケージ一括決済に関する同意',
        text: `パッケージプランの一括決済（¥${activePlan.price.toLocaleString()}・本日即時決済・継続課金なし）を行うことに同意します。（Stripeシステムを利用）`,
        target: 'package',
      };
      if (matchedFromConfig.length > 0) {
        return hasPackageSpecific ? matchedFromConfig : [packageBillingItem, ...matchedFromConfig];
      }
      return [
        packageBillingItem,
        {
          id: 'cancel-package',
          label: '受講ルール・キャンセル規定に関する同意',
          text: '選択したパッケージの受講ルールおよびキャンセル規定を遵守することに同意します。',
          target: 'all',
        },
      ];
    }

    if (matchedFromConfig.length > 0) {
      // 月謝プランでは設定済み項目をそのまま返す
      return matchedFromConfig;
    }

    // 月謝プランの安全フォールバック
    return [
      {
        id: 'billing-monthly',
        label: '月謝・決済に関する同意',
        text: '継続プランの場合、翌月1日より毎月1日に当月分の月謝が登録クレジットカードより自動決済されることに同意します。（Stripeシステムを利用）',
        target: 'monthly',
      },
      {
        id: 'cancel-monthly',
        label: '変更・解約・受講ルールに関する同意',
        text: '選択したプランに記載の受講ルール（振替期間等）を遵守し、退会は最終受講月の【20日まで】、休会・プラン変更は変更希望月の【前月20日まで】に申請を行うことに同意します。',
        target: 'all',
      },
      {
        id: 'initial-lessons',
        label: '初月の先行受講および月謝の自動合算に関する同意',
        text: `体験レッスン受講後、翌月1日の本格スタートまでに先行受講したレッスンについては、実際の受講実績に基づき、翌月1日の初回月謝引き落とし時に自動合算されることに同意します。（月額 ¥${activePlan.price.toLocaleString()}）`,
        target: 'monthly',
      },
    ];
  }, [activePlan, parsedConsentTerms]);

  const uncheckedConsentCount = useMemo(
    () => activeConsentItems.filter((item) => !agreedTermIds[item.id]).length,
    [activeConsentItems, agreedTermIds]
  );

  const canSubmitAuth = Boolean(userId || loggedInStudent?.id || verifiedWebEmail);

  // 非LIFF Webユーザー向けメールOTP送信
  const handleSendWebOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = otpEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setOtpError('有効なメールアドレスを入力してください。');
      return;
    }
    setOtpError(null);
    setOtpMessage(null);
    setOtpLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: { shouldCreateUser: true },
      });
      if (error) {
        setOtpError(error.message || '確認コードの送信に失敗しました。');
        return;
      }
      setOtpSent(true);
      setOtpMessage(`${trimmedEmail} 宛に確認コードを送信しました。メールをご確認ください。`);
    } catch (err: any) {
      setOtpError(err?.message || '通信エラーが発生しました。時間をおいて再度お試しください。');
    } finally {
      setOtpLoading(false);
    }
  };

  // 非LIFF Webユーザー向けメールOTP検証
  const handleVerifyWebOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = otpEmail.trim();
    const trimmedCode = otpCode.trim();
    if (!trimmedCode || trimmedCode.length < 6) {
      setOtpError('メールに届いた6桁の確認コードをご入力ください。');
      return;
    }
    setOtpError(null);
    setOtpMessage(null);
    setOtpLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: trimmedCode,
        type: 'email',
      });
      if (error) {
        setOtpError('確認コードが正しくないか、有効期限が切れています。');
        return;
      }
      setVerifiedWebEmail(trimmedEmail);
      setLiffError(null);
      setOtpMessage(null);
    } catch (err: any) {
      setOtpError(err?.message || '本人確認中にエラーが発生しました。');
    } finally {
      setOtpLoading(false);
    }
  };

  // ボタンの活性化条件と不足理由メッセージ
  const isSubmitDisabled =
    !selectedParentPlan ||
    (activePlan && !activePlan.id) ||
    uncheckedConsentCount > 0 ||
    !canSubmitAuth ||
    isSubmitting;

  const disabledReasonText = useMemo(() => {
    if (isSubmitting) return null;
    if (!selectedParentPlan) return 'STEP 1 でご希望の入会プランを選択してください。';
    if (activePlan && !activePlan.id) return '選択されたコースは現在準備中のためお申し込みできません。他の時間・プランをお選びください。';
    if (!canSubmitAuth) return '本人確認が完了していません。ページを再読み込みするか、会員ログインをお試しください。';
    if (uncheckedConsentCount > 0) return `上の同意事項にあと ${uncheckedConsentCount} 項目のチェックが必要です。`;
    return null;
  }, [isSubmitting, selectedParentPlan, activePlan, canSubmitAuth, uncheckedConsentCount]);

  const showInlineError = (message: string) => {
    setSubmitError(message);
    if (!activePreview) {
      sendFormTrackingEvent({
        formType: 'enroll',
        step: 'submit_error',
        lineUserId: userId,
        metadata: { plan_id: activePlan?.id || null },
      });
    }
    setTimeout(() => {
      errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitDisabled || !activePlan || !canSubmitAuth) return;

    if (activePreview) {
      showInlineError('👁️ プレビューモードのため、実際の決済セッションは作成されません。本番URLからお手続きください。');
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      // 既存の2引数契約（planId, userId）を厳格に維持（Web会員ログイン時はサーバー側セッションで解決）
      const res = await createEnrollmentCheckoutSession(activePlan.id, userId || '');
      if (res.success && res.url) {
        hasSubmittedRef.current = true;
        sendFormTrackingEvent({
          formType: 'enroll',
          step: 'confirm',
          lineUserId: userId,
          metadata: { plan_id: activePlan.id },
        });
        // Stripe Checkout画面へリダイレクト
        window.location.href = res.url;
      } else {
        showInlineError(res.error || "決済画面の生成に失敗しました。時間をおいて再度お試しください。");
        setIsSubmitting(false);
      }
    } catch (err: any) {
      console.error("Submit error:", err);
      showInlineError("通信エラーが発生しました。接続状況を確認の上、再度お試しください。");
      setIsSubmitting(false);
    }
  };

  // 読み込み中の美しくリッチな表示
  if (!isLiffReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-100 p-8 text-center space-y-4">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-sm font-medium text-slate-600">LINE情報を確認中...</p>
        </div>
      </div>
    );
  }

  // 未ログイン・LINE環境外時の案内表示（インラインメールOTP認証・会員ログイン・公式LINE）
  if (liffError && !canSubmitAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-100 p-6 sm:p-8 space-y-5 text-center">
          <div className="w-12 h-12 bg-sky-50 text-sky-600 rounded-full flex items-center justify-center mx-auto text-lg font-bold border border-sky-100">
            🔐
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">お手続きの開始方法</h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words">
              入会・プラン決済にはご本人様確認が必要です。Webブラウザからそのままメール認証で進めるほか、会員ログインや公式LINEからもお手続きいただけます。
            </p>
          </div>

          {/* 非LIFF Webユーザー向け：インラインメールOTP本人確認 */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 text-left space-y-3">
            <p className="text-xs font-bold text-sky-900 break-words">
              Webからそのまま入会（メールで6桁コード確認）
            </p>
            {otpError && (
              <p role="alert" className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 break-words">
                {otpError}
              </p>
            )}
            {otpMessage && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 break-words">
                {otpMessage}
              </p>
            )}
            {!otpSent ? (
              <form onSubmit={handleSendWebOtp} className="space-y-2.5">
                <input
                  type="email"
                  value={otpEmail}
                  onChange={(e) => setOtpEmail(e.target.value)}
                  placeholder="メールアドレス（例：example@mail.com）"
                  autoComplete="email"
                  required
                  className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  disabled={otpLoading}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 transition-colors"
                >
                  {otpLoading ? '送信中...' : '確認コードを送って進む'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyWebOtp} className="space-y-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6桁の確認コードを入力"
                  maxLength={6}
                  required
                  className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm tracking-widest text-center font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  disabled={otpLoading}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 transition-colors"
                >
                  {otpLoading ? '確認中...' : '確認してプラン選択へ進む'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtpCode('');
                    setOtpError(null);
                    setOtpMessage(null);
                  }}
                  className="w-full text-xs text-slate-500 hover:text-slate-700 underline py-1"
                >
                  メールアドレスを変更する
                </button>
              </form>
            )}
          </div>

          <div className="space-y-3 pt-1">
            <Link
              href="/member/login?next=/enroll"
              className="w-full min-h-[44px] inline-flex items-center justify-center py-3 px-4 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors"
            >
              会員アカウントでログインして進む
            </Link>
            <a
              href="/go/line?type=inquiry&pos=enroll_auth&page=/enroll"
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="w-full min-h-[44px] inline-flex items-center justify-center py-3 px-4 rounded-xl text-sm font-bold text-[#059640] bg-[#06C755]/10 hover:bg-[#06C755]/20 border border-[#06C755]/30 transition-colors"
            >
              公式LINEからお手続き・ご相談
            </a>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed break-words">
            ※体験レッスン受講済みの方は、公式LINEに届いた「オンライン入会URL」から開くとログイン不要でスムーズにお手続きいただけます。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 sm:py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-md mx-auto bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden">

        {/* ヘッダー */}
        <div className="bg-gradient-to-r top-0 from-blue-700 to-cyan-500 p-6 text-center text-white">
          <h1 className="text-xl font-bold tracking-wider">Swim Partners</h1>
          <p className="text-xs opacity-90 mt-1">オンライン入会お手続き</p>
        </div>

        {/* プレビューモード通知バナー */}
        {activePreview && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 text-xs text-amber-900 font-medium text-center">
            👁️ <strong>プレビューモード表示中</strong>（実際の決済は行われません）
          </div>
        )}

        {/* 決済キャンセル戻り時の安心案内バナー */}
        {showCanceledBanner && (
          <div className="bg-sky-50 border-b border-sky-200 px-4 py-3 text-xs text-sky-900 leading-relaxed text-center">
            <strong>お支払いは完了していません</strong>（クレジットカードへのご請求は発生していません）。<br />
            ご希望のプランを選んで再度お手続きいただけます。
          </div>
        )}

        {/* 会員ログイン済み／メール認証済み本人確認バッジ */}
        {loggedInStudent ? (
          <div className="bg-emerald-50/80 border-b border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 font-medium text-center break-words">
            ✓ 会員アカウント（{loggedInStudent.fullName} 様）で本人確認済み
          </div>
        ) : verifiedWebEmail ? (
          <div className="bg-emerald-50/80 border-b border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 font-medium text-center break-words">
            ✓ メール認証済み（{verifiedWebEmail}）で本人確認済み
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-6">

          {/* インラインエラー通知 */}
          {submitError && (
            <div
              ref={errorBannerRef}
              role="alert"
              aria-live="polite"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold leading-relaxed"
            >
              {submitError}
            </div>
          )}

          {/* STEP 1: プラン選択 */}
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              ① ご希望の入会プランを選択してください
            </label>

            {/* 料金詳細ページへの補足テキストリンク */}
            <div className="mb-4">
              <a
                href="https://swim-partners.com/course-price"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline transition-colors"
              >
                <span className="mr-1">💡</span> 詳しい料金プランについてはこちら（料金表ページ） ➔
              </a>
            </div>

            <div className="space-y-3">
              {PARENT_PLANS.map((plan) => (
                <div key={plan.id} className="space-y-2">
                  <label
                    className={`block p-3.5 sm:p-4 rounded-xl border-2 cursor-pointer transition-all ${selectedParentPlan === plan.id
                      ? 'border-blue-500 bg-blue-50/50'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                  >
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <input
                          type="radio"
                          name="parentPlan"
                          value={plan.id}
                          checked={selectedParentPlan === plan.id}
                          onChange={() => {
                            setSelectedParentPlan(plan.id);
                            if (plan.id === 'monthly-1') {
                              setSelectedDuration('60');
                            }
                          }}
                          className="h-4 w-4 shrink-0 text-blue-600 border-slate-300 focus:ring-blue-500"
                        />
                        <span className="font-bold text-slate-800 text-sm sm:text-base min-w-0">{plan.name}</span>
                      </div>
                      <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                        {plan.priceLabel}
                      </span>
                    </div>
                  </label>

                  {/* 時間選択サブオプション（月4回・月2回が選択された場合に出現） */}
                  {selectedParentPlan === plan.id && (plan.id === 'monthly-4' || plan.id === 'monthly-2') && (
                    <div className="ml-4 sm:ml-7 p-3 bg-slate-100/80 rounded-xl border border-slate-200/60 animate-fadeIn space-y-2">
                      <span className="text-xs font-bold text-slate-500 block">⏱️ 1回のレッスン時間を選択してください</span>
                      <div className="grid grid-cols-3 gap-2">
                        {(['60', '90', '120'] as const).map((duration) => (
                          <button
                            key={duration}
                            type="button"
                            onClick={() => setSelectedDuration(duration)}
                            className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border whitespace-nowrap ${selectedDuration === duration
                              ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white border-transparent shadow-sm'
                              : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                          >
                            {duration}分
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 月1回プランのコース固定案内（60分固定・¥10,000/月） */}
                  {selectedParentPlan === plan.id && plan.id === 'monthly-1' && (
                    <div className="ml-4 sm:ml-7 p-3 bg-sky-50/80 rounded-xl border border-sky-200/80 animate-fadeIn space-y-1">
                      <p className="text-xs font-bold text-sky-900">
                        月1回・60分 ¥10,000（税込・60分コース固定）
                      </p>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        入会金・年会費・システム管理費0円／振替は翌月末まで1回／キャンセル前日正午まで無料
                      </p>
                    </div>
                  )}

                  {/* 先行受講回数選択オプションは実績報告ベースに統一するため廃止 */}
                </div>
              ))}
            </div>
          </div>

          {/* STEP 2: 動的な料金・ルール表示（プラン選択時のみ出現） */}
          {activePlan && (
            <div className="bg-slate-50 rounded-xl p-4 sm:p-5 border border-slate-200 space-y-4 animate-fadeIn">
              <div>
                <span className="text-xs font-bold bg-blue-600 text-white px-2 py-0.5 rounded">ご請求明細</span>

                {activePlan.id ? (
                  <div className="mt-3 space-y-3">
                    {activePlan.isPackage ? (
                      <>
                        {/* パッケージ: 本日一括決済 */}
                        <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-sm">
                          <div className="flex justify-between items-center text-xs text-slate-500 font-bold">
                            <span>① 本日の即時決済額（一括払い）</span>
                          </div>
                          <div className="mt-1 flex justify-between items-baseline gap-2">
                            <span className="text-xs font-bold text-slate-700">本日お支払い額 (税込)</span>
                            <span className="text-2xl font-black text-blue-600 whitespace-nowrap">
                              ¥{activePlan.price.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-sm">
                          <span className="text-xs text-slate-500 font-bold block mb-1">
                            ② 翌月以降のお支払い形式
                          </span>
                          <div className="flex justify-between items-baseline gap-2">
                            <span className="text-xs font-bold text-slate-700">追加の自動継続課金</span>
                            <span className="text-xs font-bold text-emerald-700 whitespace-nowrap">一括払い（追加継続課金なし）</span>
                          </div>
                        </div>
                      </>
                    ) : activePlan.isSingle ? (
                      <>
                        {/* 単発プラン: 年額一括即時決済 ＋ 受講分のみ後払い */}
                        <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-sm">
                          <div className="flex justify-between items-center text-xs text-slate-500 font-bold">
                            <span>① 本日の即時決済額（システム管理料・年会費）</span>
                          </div>
                          <div className="mt-1 flex flex-wrap justify-between items-baseline gap-2">
                            <span className="text-xs font-bold text-slate-700">本日お支払い額 (年額一括・税込)</span>
                            <span className="text-2xl font-black text-blue-600 whitespace-nowrap">
                              ¥{activePlan.price.toLocaleString()}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-blue-700 mt-1">
                            実質 ¥{Math.round(activePlan.price / 12).toLocaleString()} / 月相当（1年ごと自動更新・本日即時決済）
                          </p>
                          <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                            ※システム管理料・年会費は初回お手続き時に即時決済されます。
                          </p>
                        </div>

                        <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-sm space-y-2">
                          <span className="text-xs text-slate-500 font-bold block">
                            ② レッスン受講時のお支払い形式
                          </span>
                          <div className="flex flex-wrap justify-between items-baseline gap-1">
                            <span className="text-xs font-bold text-slate-700">レッスン受講料</span>
                            <span className="text-xs font-bold text-emerald-700">受講した分のみ後払い（次月5日決済）</span>
                          </div>
                          <p className="text-[10px] text-slate-500 leading-relaxed">
                            ※実際にレッスンを受講された分のみ、ご登録クレジットカードから次月5日に自動決済されます（システム都合により前後する場合があります）。
                          </p>
                        </div>

                        {/* 単発レッスン単価一覧（管理画面設定 ON 時） */}
                        {showSinglePrices && singleLessons.length > 0 && (
                          <div className="bg-white p-3 rounded-lg border border-blue-200/80 shadow-sm space-y-2">
                            <span className="text-xs font-bold text-blue-800 block">
                              🏊‍♂️ 標準レッスン受講料（1回あたり・税込）
                            </span>
                            <div className="divide-y divide-slate-100">
                              {singleLessons.map((lesson) => (
                                <div key={lesson.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                                  <span className="text-slate-700 font-medium min-w-0">
                                    {lesson.name.replace('【単発】', '').trim()}
                                  </span>
                                  <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">
                                    ¥{(lesson.unit_price || 0).toLocaleString()}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {/* 月謝プラン: 本日 ¥0 ＋ 翌月1日から毎月課金 */}
                        <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-sm">
                          <div className="flex justify-between items-center text-xs text-slate-500 font-bold">
                            <span>① 本日の即時決済額</span>
                          </div>
                          <div className="mt-1 flex justify-between items-baseline gap-2">
                            <span className="text-xs font-bold text-slate-700">
                              クレジットカード登録 (本日決済なし)
                            </span>
                            <span className="text-2xl font-black text-blue-600 whitespace-nowrap">
                              ¥0
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 mt-1.5 leading-relaxed">
                            ※本日は決済用クレジットカード情報の登録（安全なStripeシステム経由）のみを行います。本日時点で決済は発生いたしません。
                          </p>
                        </div>

                        <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-sm">
                          <span className="text-xs text-slate-500 font-bold block mb-1">
                            ② 翌月1日以降のお支払い (月謝 ＆ 先行受講分合算)
                          </span>
                          <div className="flex justify-between items-baseline gap-2">
                            <span className="text-xs font-bold text-slate-700">基本月額料金 (税込)</span>
                            <span className="text-xl font-bold text-slate-800 whitespace-nowrap">
                              ¥{activePlan.price.toLocaleString()}
                              <span className="text-xs font-bold text-slate-500 ml-1">/ 月</span>
                            </span>
                          </div>
                          <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-[10px] text-slate-500 leading-relaxed">
                            <p className="font-bold text-amber-600">📅 体験レッスン後〜翌月1日までに先行受講された場合：</p>
                            <p>
                              実際の受講実績に基づき、<strong>受講日（日付）が明記された状態で、翌月1日の初回月謝引き落とし時に自動合算（追加請求）</strong>されます。
                            </p>
                            <p className="mt-1 text-slate-400">
                              ※月会費の自動引き落としは翌月1日から開始されます。
                            </p>
                          </div>
                        </div>
                      </>
                    )}

                    {/* 最低継続条件の強調表示または説明文 */}
                    {activePlan.description && activePlan.description.includes('※最低2ヶ月以上のご継続が条件となります。') ? (
                      <div className="space-y-1.5 mt-1.5">
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {activePlan.description.replace('※最低2ヶ月以上のご継続が条件となります。', '').trim()}
                        </p>
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900">
                          ⚠️ 最低2ヶ月以上のご継続が条件となります。
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{activePlan.description}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">このプラン・時間は現在データベースに登録されていないか、準備中です。</p>
                )}
              </div>

              {activePlan.id && (
                <div className="border-t border-slate-200 pt-3">
                  <span className="text-xs font-bold text-slate-500 block mb-2">📋 このプランの受講ルール</span>
                  <ul className="space-y-1.5">
                    {activePlan.rules.map((rule, idx) => (
                      <li key={idx} className="text-xs text-slate-700 flex items-start">
                        <span className="text-cyan-500 mr-1.5 font-bold shrink-0">✓</span>
                        <span className="leading-normal">{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: 利用規約・同意事項（選択プランに応じた動的表示） */}
          <div className="space-y-3 border-t border-slate-100 pt-5">
            <label className="block text-sm font-bold text-slate-700 mb-2">
              ② 利用規約および重要事項への同意
            </label>

            {!activePlan ? (
              <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-3 border border-slate-200">
                ※STEP 1 で入会プランを選択すると、該当プランの重要同意事項が表示されます。
              </p>
            ) : (
              <div className="space-y-3">
                {activeConsentItems.map((item) => (
                  <label
                    key={item.id}
                    className={`flex items-start p-3 rounded-lg cursor-pointer transition-colors ${
                      item.id === 'initial-lessons'
                        ? 'bg-blue-50/60 hover:bg-blue-100/50 border border-blue-200'
                        : 'bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!!agreedTermIds[item.id]}
                      onChange={(e) =>
                        setAgreedTermIds((prev) => ({ ...prev, [item.id]: e.target.checked }))
                      }
                      className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="ml-3 text-xs text-slate-700 leading-relaxed min-w-0">
                      <strong>{item.label}：</strong><br />
                      {item.text}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* 送信（決済）ボタン ＋ 不足条件ガイド */}
          <div className="space-y-2.5">
            {disabledReasonText && (
              <p
                role="status"
                aria-live="polite"
                className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-medium text-center"
              >
                ℹ️ {disabledReasonText}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitDisabled}
              className={`w-full py-4 px-4 rounded-xl font-bold text-sm sm:text-base text-center tracking-wider transition-all shadow-md ${isSubmitDisabled
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                : 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white hover:opacity-95 active:scale-[0.98]'
                }`}
            >
              {isSubmitting
                ? '決済画面へ移動中...'
                : selectedParentPlan
                  ? 'クレジットカード決済登録へ進む'
                  : 'プランを選択してください'}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
