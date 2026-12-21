'use client';

export const dynamic = 'force-dynamic';

import React, { useEffect, useState, useRef } from 'react';
import liff from '@line/liff';
import { createSwimStepCheckoutSession, getSwimStepSlotAvailability } from '@/actions/swim_step';
import { SWIM_STEP_PLANS } from '@/types/swim_step';
import type { SwimStepSlotSelection } from '@/types/swim_step';
import {
  filterUpcomingSwimStepSchedules,
  isPastSwimStepDate,
  type SwimStepScheduleOption,
} from '@/lib/swim-step-schedule';
import { sendFormTrackingEvent } from '@/lib/form-tracking-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  Waves, 
  Calendar, 
  CheckCircle2, 
  CreditCard, 
  ShieldCheck, 
  AlertCircle, 
  Clock, 
  MapPin, 
  Sparkles, 
  User, 
  Loader2 
} from 'lucide-react';
import { toast } from 'sonner';

// フリガナ検証用正規表現（ひらがな「ゔ」を含む）
const SWIM_STEP_KANA_REGEX = /^[ぁ-んゔァ-ヶー・\s　]+$/;

// 電話番号の半角正規化（全角数字・全角ハイフン類を半角化し、空白を除去、ハイフンは維持）
const normalizePhone = (raw: string): string =>
  raw
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[ー－―‐−]/g, '-')
    .replace(/[\s　]+/g, '');

// 決済キャンセル戻り等での再入力防止用 LocalStorage キー
const SWIM_STEP_DRAFT_KEY = 'swim_partners_swim_step_draft_v1';

// 開催日程・クラス定義
const SCHEDULE_OPTIONS = [
  {
    sessionNumber: 1,
    date: '2026-10-02',
    dateLabel: '第1回：10月2日（金）',
    slots: [
      {
        classType: 'water_familiarity' as const,
        timeRange: '17:00〜17:50',
        className: '水慣れ〜キック基礎',
        description: '水が苦手、顔つけや潜り・バタ足の基礎を楽しく習得',
      },
      {
        classType: 'crawl_breathing' as const,
        timeRange: '18:00〜18:50',
        className: 'クロール息継ぎ・25m挑戦',
        description: '息継ぎのコツを掴み、25m完泳を目指すステップアップ',
      },
    ],
  },
  {
    sessionNumber: 2,
    date: '2026-10-09',
    dateLabel: '第2回：10月9日（金）',
    slots: [
      {
        classType: 'water_familiarity' as const,
        timeRange: '17:00〜17:50',
        className: '水慣れ〜キック基礎',
        description: '水が苦手、顔つけや潜り・バタ足の基礎を楽しく習得',
      },
      {
        classType: 'crawl_breathing' as const,
        timeRange: '18:00〜18:50',
        className: 'クロール息継ぎ・25m挑戦',
        description: '息継ぎのコツを掴み、25m完泳を目指すステップアップ',
      },
    ],
  },
  {
    sessionNumber: 3,
    date: '2026-10-16',
    dateLabel: '第3回：10月16日（金）',
    slots: [
      {
        classType: 'water_familiarity' as const,
        timeRange: '17:00〜17:50',
        className: '水慣れ〜キック基礎',
        description: '水が苦手、顔つけや潜り・バタ足の基礎を楽しく習得',
      },
      {
        classType: 'crawl_breathing' as const,
        timeRange: '18:00〜18:50',
        className: 'クロール息継ぎ・25m挑戦',
        description: '息継ぎのコツを掴み、25m完泳を目指すステップアップ',
      },
    ],
  },
  {
    sessionNumber: 4,
    date: '2026-10-23',
    dateLabel: '第4回：10月23日（金）',
    slots: [
      {
        classType: 'water_familiarity' as const,
        timeRange: '17:00〜17:50',
        className: '水慣れ〜キック基礎',
        description: '水が苦手、顔つけや潜り・バタ足の基礎を楽しく習得',
      },
      {
        classType: 'crawl_breathing' as const,
        timeRange: '18:00〜18:50',
        className: 'クロール息継ぎ・25m挑戦',
        description: '息継ぎのコツを掴み、25m完泳を目指すステップアップ',
      },
    ],
  },
];

export default function SwimStepBookingPage() {
  // LIFF & LINE Profile
  const [isLiffReady, setIsLiffReady] = useState(false);
  const [lineUserId, setLineUserId] = useState<string | null>(null);
  const [lineDisplayName, setLineDisplayName] = useState<string | null>(null);

  // フォームステート
  const [parentName, setParentName] = useState('');
  const [parentKana, setParentKana] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [childName, setChildName] = useState('');
  const [childKana, setChildKana] = useState('');
  const [childAge, setChildAge] = useState('');
  const [birthDate, setBirthDate] = useState('');

  const [planType, setPlanType] = useState<'single' | 'double' | 'full'>('single');
  const [selectedSlots, setSelectedSlots] = useState<SwimStepSlotSelection[]>([]);
  const [swimmingExperience, setSwimmingExperience] = useState('');
  const [termsAgreed, setTermsAgreed] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isNamePrefilledFromLine, setIsNamePrefilledFromLine] = useState(false);
  const [isDraftRestored, setIsDraftRestored] = useState(false);
  const [isCanceledBanner, setIsCanceledBanner] = useState(false);
  const [slotCounts, setSlotCounts] = useState<Record<string, number>>({});
  const [slotCapacities, setSlotCapacities] = useState<Record<string, number>>({});
  const [upcomingSchedules, setUpcomingSchedules] = useState<SwimStepScheduleOption[]>(() =>
    filterUpcomingSwimStepSchedules(SCHEDULE_OPTIONS)
  );
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(true);
  const hasTrackedViewRef = useRef(false);
  const hasSubmittedRef = useRef(false);

  // 初回マウント時: URLパラメータ確認(?cancel=true, ?plan=...)・下書き安全復元・残席取得
  useEffect(() => {
    if (typeof window === 'undefined') {
      setIsDraftRestored(true);
      return;
    }

    let planFromUrl: 'single' | 'double' | 'full' | null = null;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('cancel') === 'true') {
        setIsCanceledBanner(true);
      }
      const planParam = urlParams.get('plan');
      if (planParam === 'single' || planParam === 'double' || planParam === 'full') {
        planFromUrl = planParam;
      }
    } catch {
      // ignore
    }

    let restoredSlots: SwimStepSlotSelection[] = [];
    try {
      const rawDraft = localStorage.getItem(SWIM_STEP_DRAFT_KEY);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          if (typeof parsed.parentName === 'string') setParentName(parsed.parentName);
          if (typeof parsed.parentKana === 'string') setParentKana(parsed.parentKana);
          if (typeof parsed.phone === 'string') setPhone(parsed.phone);
          if (typeof parsed.email === 'string') setEmail(parsed.email);
          if (typeof parsed.childName === 'string') setChildName(parsed.childName);
          if (typeof parsed.childKana === 'string') setChildKana(parsed.childKana);
          if (typeof parsed.childAge === 'string') setChildAge(parsed.childAge);
          if (typeof parsed.birthDate === 'string') setBirthDate(parsed.birthDate);
          if (parsed.planType === 'single' || parsed.planType === 'double' || parsed.planType === 'full') {
            setPlanType(parsed.planType);
          }
          if (Array.isArray(parsed.selectedSlots)) {
            const validDraftSlots = (parsed.selectedSlots as SwimStepSlotSelection[]).filter(
              (slot) => slot && !isPastSwimStepDate(slot.date)
            );
            restoredSlots = validDraftSlots;
            setSelectedSlots(validDraftSlots);
          }
          if (typeof parsed.swimmingExperience === 'string') {
            setSwimmingExperience(parsed.swimmingExperience);
          }
        } else {
          localStorage.removeItem(SWIM_STEP_DRAFT_KEY);
        }
      }
    } catch {
      try {
        localStorage.removeItem(SWIM_STEP_DRAFT_KEY);
      } catch {
        // ignore
      }
    } finally {
      if (planFromUrl) {
        setPlanType(planFromUrl);
        const maxForUrlPlan = SWIM_STEP_PLANS[planFromUrl].slotsCount;
        if (restoredSlots.length > maxForUrlPlan) {
          setSelectedSlots(restoredSlots.slice(0, maxForUrlPlan));
        }
      }
      setIsDraftRestored(true);
    }

    getSwimStepSlotAvailability()
      .then(({ slotCounts: counts, capacities: caps, schedules }) => {
        setSlotCounts(counts || {});
        setSlotCapacities(caps || {});
        const safeSchedules = Array.isArray(schedules)
          ? filterUpcomingSwimStepSchedules(schedules)
          : [];
        setUpcomingSchedules(safeSchedules);
        setSelectedSlots((prev) => {
          const validKeys = new Set(
            safeSchedules.flatMap((sess) =>
              sess.slots.map((slot) => `${sess.sessionNumber}_${slot.classType}_${sess.date}`)
            )
          );
          const filtered = prev.filter((s) => {
            if (isPastSwimStepDate(s.date)) return false;
            const key = `${s.sessionNumber}_${s.classType}`;
            if (!validKeys.has(`${key}_${s.date}`)) return false;
            const cap = caps[key] ?? 3;
            return (counts[key] ?? 0) < cap;
          });
          if (filtered.length < prev.length) {
            toast.warning('下書きで選択されていた枠の中に終了または満席の日程があったため、選択を解除しました。');
          }
          return filtered;
        });
      })
      .catch(() => {
        setUpcomingSchedules([]);
      })
      .finally(() => {
        setIsLoadingSchedules(false);
      });
  }, []);

  // 入力内容変更時: 端末内へ自動下書き保存（決済キャンセル戻り時の再入力防止）
  useEffect(() => {
    if (!isDraftRestored || typeof window === 'undefined') return;
    try {
      const hasInput =
        parentName.trim() ||
        parentKana.trim() ||
        phone.trim() ||
        email.trim() ||
        childName.trim() ||
        childKana.trim() ||
        childAge.trim() ||
        birthDate ||
        selectedSlots.length > 0 ||
        swimmingExperience.trim();

      if (hasInput) {
        localStorage.setItem(
          SWIM_STEP_DRAFT_KEY,
          JSON.stringify({
            parentName,
            parentKana,
            phone,
            email,
            childName,
            childKana,
            childAge,
            birthDate,
            planType,
            selectedSlots,
            swimmingExperience,
            updatedAt: new Date().toISOString(),
          })
        );
      }
    } catch {
      // ignore
    }
  }, [
    isDraftRestored,
    parentName,
    parentKana,
    phone,
    email,
    childName,
    childKana,
    childAge,
    birthDate,
    planType,
    selectedSlots,
    swimmingExperience,
  ]);

  // LIFF初期化
  useEffect(() => {
    const initLiff = async () => {
      try {
        const liffId =
          process.env.NEXT_PUBLIC_SWIM_STEP_LIFF_ID ||
          process.env.NEXT_PUBLIC_LIFF_ID ||
          process.env.NEXT_PUBLIC_TRIAL_LIFF_ID;

        if (liffId) {
          await liff.init({ liffId });
          if (liff.isLoggedIn()) {
            const profile = await liff.getProfile();
            setLineUserId(profile.userId);
            setLineDisplayName(profile.displayName);
            if (profile.displayName) {
              // 既に入力または下書き復元されている場合は上書きしない
              setParentName((prev) => {
                if (prev.trim()) return prev;
                setIsNamePrefilledFromLine(true);
                return profile.displayName;
              });
            }
          }
        }
      } catch (err) {
        console.warn('LIFF initialization notice:', err);
      } finally {
        setIsLiffReady(true);
      }
    };

    initLiff();
  }, []);

  // 閲覧計測（LIFF準備完了後の初回のみ）
  useEffect(() => {
    if (!isLiffReady || hasTrackedViewRef.current) return;
    hasTrackedViewRef.current = true;
    sendFormTrackingEvent({
      formType: 'swim_step',
      step: 'view',
      lineUserId,
      displayName: lineDisplayName,
    });
  }, [isLiffReady, lineUserId, lineDisplayName]);

  // ページ離脱計測（決済遷移前に閉じた場合）
  useEffect(() => {
    if (!isLiffReady) return;
    const handlePageHide = () => {
      if (hasSubmittedRef.current) return;
      sendFormTrackingEvent({
        formType: 'swim_step',
        step: 'abandon',
        lineUserId,
        displayName: lineDisplayName,
        metadata: {
          plan_type: planType,
          selected_slots_count: selectedSlots.length,
        },
        useBeacon: true,
      });
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isLiffReady, lineUserId, lineDisplayName, planType, selectedSlots.length]);

  const currentPlan = SWIM_STEP_PLANS[planType] || SWIM_STEP_PLANS.single;
  const targetSlotCount = currentPlan.slotsCount;
  const remainingCount = targetSlotCount - selectedSlots.length;

  // スロット選択トグル処理（アトミックな関数型更新で二重実行・競合を防止）
  const toggleSlot = (
    sessionNumber: number,
    date: string,
    dateLabel: string,
    classType: 'water_familiarity' | 'crawl_breathing',
    timeRange: string,
    className: string
  ) => {
    const slotKey = `${sessionNumber}_${classType}`;
    const capacity = slotCapacities[slotKey] ?? 3;
    const booked = slotCounts[slotKey] ?? 0;
    const isSlotFull = booked >= capacity;

    setSelectedSlots((prev) => {
      const isSelected = prev.some(
        (s) => s.sessionNumber === sessionNumber && s.classType === classType
      );

      if (isSelected) {
        // 選択解除
        return prev.filter(
          (s) => !(s.sessionNumber === sessionNumber && s.classType === classType)
        );
      } else {
        if (isSlotFull) {
          toast.warning('この枠は満席のため選択できません。別の枠をお選びください。');
          return prev;
        }
        // 追加
        if (prev.length >= targetSlotCount) {
          try {
            toast.warning(
              `選択されたチケット（${currentPlan.name}）は最大${targetSlotCount}枠まで選択可能です。変更したい枠のチェックを外してから選択してください。`
            );
          } catch (e) {
            console.warn(e);
          }
          return prev;
        }

        return [
          ...prev,
          {
            sessionNumber,
            date,
            dateLabel,
            classType,
            className: `${className}（${timeRange}）`,
            timeRange,
          },
        ];
      }
    });
  };

  // プラン変更時に枠数が超過している場合は末尾から自動調整
  const handlePlanChange = (newPlan: 'single' | 'double' | 'full') => {
    setPlanType(newPlan);
    const maxCount = SWIM_STEP_PLANS[newPlan]?.slotsCount ?? 1;
    setSelectedSlots((prev) => {
      if (prev.length > maxCount) {
        return prev.slice(0, maxCount);
      }
      return prev;
    });
  };

  // エラー表示＋該当項目へのスクロール・フォーカス移動
  const showFieldError = (elementId: string, message: string) => {
    setFormError(message);
    sendFormTrackingEvent({
      formType: 'swim_step',
      step: 'submit_error',
      lineUserId,
      metadata: { field: elementId || 'unknown' },
    });
    toast.error(message);
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (typeof (el as HTMLElement).focus === 'function') {
        (el as HTMLElement).focus();
      }
    }
  };

  // フォーム送信＆Stripe決済画面へ遷移
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const trimmedParentName = parentName.trim();
    const trimmedParentKana = parentKana.trim();
    const normalizedPhone = normalizePhone(phone);
    const phoneDigits = normalizedPhone.replace(/[^\d]/g, '');
    const trimmedEmail = email.trim();
    const trimmedChildName = childName.trim();
    const trimmedChildKana = childKana.trim();
    const trimmedChildAge = childAge.trim();

    if (!trimmedParentName) {
      showFieldError('parentName', '保護者様のお名前を入力してください。');
      return;
    }
    if (!trimmedParentKana) {
      showFieldError('parentKana', '保護者様のフリガナを入力してください。');
      return;
    }
    if (!SWIM_STEP_KANA_REGEX.test(trimmedParentKana)) {
      showFieldError('parentKana', '保護者様のフリガナは全角カタカナまたはひらがなで入力してください。');
      return;
    }
    if (!normalizedPhone) {
      showFieldError('phone', '当日連絡の取れる電話番号を入力してください。');
      return;
    }
    if (!/^[0-9-]+$/.test(normalizedPhone) || phoneDigits.length < 10 || phoneDigits.length > 11) {
      showFieldError('phone', '電話番号は10〜11桁の半角数字（ハイフン可）で入力してください。');
      return;
    }
    if (!trimmedEmail) {
      showFieldError('email', 'メールアドレス（控え送信用）を入力してください。');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showFieldError('email', '有効なメールアドレス形式（例：example@mail.com）で入力してください。');
      return;
    }

    if (!trimmedChildName) {
      showFieldError('childName', 'お子様のお名前を入力してください。');
      return;
    }
    if (!trimmedChildKana) {
      showFieldError('childKana', 'お子様のフリガナを入力してください。');
      return;
    }
    if (!SWIM_STEP_KANA_REGEX.test(trimmedChildKana)) {
      showFieldError('childKana', 'お子様のフリガナは全角カタカナまたはひらがなで入力してください。');
      return;
    }
    if (!trimmedChildAge) {
      showFieldError('childAge', 'お子様の学年 / 年齢を入力してください。');
      return;
    }

    if (selectedSlots.length !== targetSlotCount) {
      showFieldError(
        'step-slots',
        `希望日程・クラスを${targetSlotCount}枠選択してください。（現在${selectedSlots.length}枠選択されています）`
      );
      return;
    }

    if (!termsAgreed) {
      showFieldError('step-terms', '利用規約・キャンセルポリシーへの同意が必要です。');
      return;
    }

    setIsSubmitting(true);
    toast.loading('決済画面を準備しています...');

    try {
      const res = await createSwimStepCheckoutSession({
        parentName: trimmedParentName,
        parentKana: trimmedParentKana,
        phone: normalizedPhone,
        email: trimmedEmail,
        childName: trimmedChildName,
        childKana: trimmedChildKana,
        childAge: trimmedChildAge,
        birthDate: birthDate || undefined,
        planType,
        selectedSlots,
        swimmingExperience: swimmingExperience.trim(),
        termsAgreed,
        lineUserId: lineUserId || undefined,
        lineDisplayName: lineDisplayName || undefined,
      });

      if (res.success && res.url) {
        hasSubmittedRef.current = true;
        sendFormTrackingEvent({
          formType: 'swim_step',
          step: 'confirm',
          lineUserId,
          metadata: { plan_type: planType },
        });
        toast.success('決済画面へ移動します...');
        window.location.href = res.url;
      } else {
        toast.dismiss();
        const errMsg = res.error || '決済の開始に失敗しました。もう一度お試しください。';
        setFormError(errMsg);
        toast.error(errMsg);
        setIsSubmitting(false);
      }
    } catch (error: any) {
      toast.dismiss();
      console.error('Submit error:', error);
      const errMsg = '通信エラーが発生しました。時間をおいて再度お試しください。';
      setFormError(errMsg);
      toast.error(errMsg);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50/70 via-white to-slate-50 py-6 px-4 sm:px-6 md:py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* LINE連携ステータスバー */}
        {lineDisplayName && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl sm:rounded-full px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-800 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="truncate">LINE連携中：<strong>{lineDisplayName}</strong> 様</span>
            </div>
            <Badge variant="outline" className="bg-white/80 text-emerald-700 text-[10px] whitespace-nowrap shrink-0">
              予約完了時にLINE通知
            </Badge>
          </div>
        )}

        {/* 決済キャンセル戻り時の安心案内バナー */}
        {isCanceledBanner && (
          <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs sm:text-sm text-sky-900 leading-relaxed text-center shadow-xs">
            <strong>お支払いは完了していません</strong>（ご請求は発生していません）。<br />
            入力内容はそのまま保持されていますので、内容をご確認のうえ再度お手続きいただけます。
          </div>
        )}

        {/* 教室ヘッダーバナー */}
        <div className="bg-gradient-to-r from-blue-600 via-sky-600 to-teal-500 rounded-2xl p-5 sm:p-8 text-white shadow-lg relative overflow-hidden">
          <div className="absolute -right-6 -bottom-6 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <Badge className="bg-amber-400 text-slate-900 hover:bg-amber-300 font-bold text-xs px-2.5 py-0.5 whitespace-nowrap">
              10月限定・城東小学校プール開催
            </Badge>
            <span className="text-xs text-blue-100 flex items-center gap-1 whitespace-nowrap">
              <Sparkles className="w-3.5 h-3.5 shrink-0" /> 少人数制レッスン
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight mb-2 flex items-center gap-2">
            <Waves className="w-6 h-6 sm:w-7 sm:h-7 text-sky-200 shrink-0" />
            <span>スイムステップ 申し込み</span>
          </h1>
          <p className="text-blue-100 text-xs sm:text-sm leading-relaxed">
            小学生向け水泳短期クラス。水慣れからクロールの息継ぎ・25m完泳まで、お子様一人ひとりに合わせた丁寧な少人数レッスンです。
          </p>
          <div className="mt-4 pt-3 border-t border-white/20 flex flex-wrap gap-x-4 gap-y-2 text-xs text-blue-50">
            <span className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-amber-300 shrink-0" /> 城東小学校プール
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-sky-200 shrink-0" /> 1回50分（金曜夕方）
            </span>
            <span className="flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-emerald-300 shrink-0" /> クレジットカード事前決済
            </span>
          </div>
        </div>

        {/* お申し込み前の安心ポイント */}
        <Card className="border-sky-200/80 bg-white shadow-xs">
          <CardContent className="p-4 sm:p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-800">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>お申し込み前の安心ポイント</span>
              </div>
              <a
                href="/go/line?type=inquiry&pos=swim_step_form&page=/swim-step"
                target="_blank"
                rel="nofollow noopener noreferrer"
                className="text-[11px] font-bold text-emerald-700 hover:underline whitespace-nowrap"
              >
                クラス選びをLINEで相談 →
              </a>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] sm:text-xs text-slate-600 leading-relaxed">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                <span><strong>対象：</strong>小学生（水が苦手・初心者のお子様も大歓迎）</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                <span><strong>形式：</strong>少人数制の丁寧な個別フォロー指導</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                <span><strong>持ち物：</strong>水着・水泳帽・ゴーグル・タオル・飲み物</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                <span><strong>変更・キャンセル：</strong>前日正午までLINEでご相談可</span>
              </li>
            </ul>
          </CardContent>
        </Card>

        <form noValidate onSubmit={handleSubmit} className="space-y-6">
          {/* インラインエラー通知 */}
          {formError && (
            <div
              role="alert"
              aria-live="polite"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-bold flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* STEP 1: 保護者様・お子様情報 */}
          <Card id="step-basic-info" className="border-slate-200/80 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
              <div className="flex items-center gap-2 text-blue-600 font-bold text-sm">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs shrink-0">1</span>
                <span>基本情報のご入力</span>
              </div>
              <CardTitle className="text-lg">保護者様・お子様情報</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              {/* 保護者様情報 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="parentName" className="text-xs font-bold text-slate-700">
                    保護者様のお名前 <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="parentName"
                    placeholder="例：山田 太郎"
                    value={parentName}
                    onChange={(e) => {
                      setParentName(e.target.value);
                      if (isNamePrefilledFromLine) setIsNamePrefilledFromLine(false);
                    }}
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    className="bg-white text-base sm:text-sm"
                  />
                  {isNamePrefilledFromLine && (
                    <p className="text-[11px] text-amber-700 leading-tight">
                      ※LINE表示名を自動入力しています。ニックネームの場合は本名にご修正ください。
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="parentKana" className="text-xs font-bold text-slate-700">
                    保護者様 フリガナ <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="parentKana"
                    placeholder="例：ヤマダ タロウ"
                    value={parentKana}
                    onChange={(e) => setParentKana(e.target.value)}
                    autoComplete="off"
                    enterKeyHint="next"
                    required
                    className="bg-white text-base sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="phone" className="text-xs font-bold text-slate-700">
                    当日連絡の取れる電話番号 <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    enterKeyHint="next"
                    placeholder="例：090-1234-5678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    className="bg-white text-base sm:text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-xs font-bold text-slate-700">
                    メールアドレス（控え送信用） <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    placeholder="例：taro.yamada@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="bg-white text-base sm:text-sm"
                  />
                </div>
              </div>

              {/* お子様情報 */}
              <div className="pt-3 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-500 mb-3">受講されるお子様について</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="childName" className="text-xs font-bold text-slate-700">
                      お子様のお名前 <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="childName"
                      placeholder="例：山田 一郎"
                      value={childName}
                      onChange={(e) => setChildName(e.target.value)}
                      enterKeyHint="next"
                      required
                      className="bg-white text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="childKana" className="text-xs font-bold text-slate-700">
                      お子様 フリガナ <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="childKana"
                      placeholder="例：ヤマダ イチロウ"
                      value={childKana}
                      onChange={(e) => setChildKana(e.target.value)}
                      autoComplete="off"
                      enterKeyHint="next"
                      required
                      className="bg-white text-base sm:text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="childAge" className="text-xs font-bold text-slate-700">
                      学年 / 年齢 <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="childAge"
                      placeholder="例：小学2年生（8歳）"
                      value={childAge}
                      onChange={(e) => setChildAge(e.target.value)}
                      enterKeyHint="next"
                      required
                      className="bg-white text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="birthDate" className="text-xs font-medium text-slate-600">
                      生年月日（任意）
                    </Label>
                    <Input
                      id="birthDate"
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="bg-white text-base sm:text-sm"
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* STEP 2: 参加プラン（チケット選択） */}
          <Card className="border-slate-200/80 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
              <div className="flex items-center gap-2 text-blue-600 font-bold text-sm">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs">2</span>
                <span>参加プランの選択</span>
              </div>
              <CardTitle className="text-lg">ご希望の参加プラン（チケット）</CardTitle>
              <CardDescription>受講したい回数に合わせてチケットをお選びください。</CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <RadioGroup
                value={planType}
                onValueChange={(v) => handlePlanChange(v as 'single' | 'double' | 'full')}
                className="grid grid-cols-1 gap-3"
              >
                {/* 1回チケット */}
                <Label
                  htmlFor="plan-single"
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-4 rounded-xl border-2 transition-all cursor-pointer ${
                    planType === 'single'
                      ? 'border-blue-600 bg-blue-50/40 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <RadioGroupItem value="single" id="plan-single" className="shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 text-sm sm:text-base">1回チケット</div>
                      <div className="text-xs text-slate-500">まずはお試しで1回参加したい方に</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-auto">
                    <div className="text-base sm:text-lg font-extrabold text-blue-700 whitespace-nowrap">6,500円</div>
                    <div className="text-[10px] text-slate-400 whitespace-nowrap">税込 / 1枠選択</div>
                  </div>
                </Label>

                {/* 2回チケット */}
                <Label
                  htmlFor="plan-double"
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-4 rounded-xl border-2 transition-all cursor-pointer ${
                    planType === 'double'
                      ? 'border-blue-600 bg-blue-50/40 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <RadioGroupItem value="double" id="plan-double" className="shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 text-sm sm:text-base">2回チケット</div>
                      <div className="text-xs text-slate-500">基礎＋ステップアップの2回受講</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-auto">
                    <div className="text-base sm:text-lg font-extrabold text-blue-700 whitespace-nowrap">12,000円</div>
                    <div className="text-[10px] text-emerald-600 font-semibold whitespace-nowrap">1,000円お得 / 2枠選択</div>
                  </div>
                </Label>

                {/* 4回完走パック */}
                <Label
                  htmlFor="plan-full"
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-4 pt-6 sm:pt-4 rounded-xl border-2 transition-all cursor-pointer relative overflow-hidden ${
                    planType === 'full'
                      ? 'border-amber-500 bg-amber-50/40 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="absolute top-0 right-0 bg-amber-500 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-bl-lg">
                    1番人気・推奨
                  </div>
                  <div className="flex items-center gap-3 min-w-0">
                    <RadioGroupItem value="full" id="plan-full" className="shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 text-sm sm:text-base">
                        4回チケット（10月完走パック）
                      </div>
                      <div className="text-xs text-slate-500">10月の全4回で確実に泳力をステップアップ！</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-auto">
                    <div className="text-base sm:text-lg font-extrabold text-amber-600 whitespace-nowrap">22,000円</div>
                    <div className="text-[10px] text-amber-700 font-bold whitespace-nowrap">4,000円お得 / 4枠選択</div>
                  </div>
                </Label>
              </RadioGroup>
            </CardContent>
          </Card>

          {/* STEP 3: 希望日程・クラス選択 */}
          <Card id="step-slots" className="border-slate-200/80 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-blue-600 font-bold text-sm">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs shrink-0">3</span>
                  <span>希望日程・クラスの選択</span>
                </div>
                <div className="text-xs font-semibold whitespace-nowrap">
                  選択状況：
                  <span className={remainingCount === 0 ? 'text-emerald-600 font-bold' : 'text-blue-600 font-bold'}>
                    {selectedSlots.length} / {targetSlotCount} 枠
                  </span>
                </div>
              </div>
              <CardTitle className="text-lg">受講枠の選択</CardTitle>
              <CardDescription>
                選択中のプラン（<strong>{currentPlan.name}</strong>）に合わせて、
                <strong>{targetSlotCount}枠</strong> にチェックを入れてください。
                {remainingCount > 0 ? (
                  <span className="text-blue-600 font-medium ml-1">（あと {remainingCount} 枠選択してください）</span>
                ) : (
                  <span className="text-emerald-600 font-medium ml-1">（必要枠数が選択されました！）</span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              {isLoadingSchedules ? (
                <div className="p-6 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                  <span>最新の開催日程を確認しています...</span>
                </div>
              ) : upcomingSchedules.length === 0 ? (
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-5 sm:p-6 text-center space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      現在、次回開催日程を調整中です
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words">
                      直近の少人数クラスは受付を終了しています。次回開催の先行案内は公式LINEでお受け取りいただけます。お急ぎの方は1対1の個別体験レッスンをご利用ください。
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 pt-1">
                    <a
                      href="/go/line?type=inquiry&pos=swim_step_waitlist&page=/swim-step"
                      target="_blank"
                      rel="nofollow noopener noreferrer"
                      className="w-full min-h-[44px] inline-flex items-center justify-center py-3 px-4 rounded-xl text-sm font-bold text-white bg-[#06C755] hover:bg-[#05b34c] transition-colors break-words text-center"
                    >
                      公式LINEで次回開催の先行案内を受け取る
                    </a>
                    <a
                      href="/trial?pos=swim_step_fallback&utm_source=site&utm_medium=swim_step&utm_campaign=waitlist"
                      className="w-full min-h-[44px] inline-flex items-center justify-center py-3 px-4 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 transition-colors break-words text-center"
                    >
                      今すぐ1対1マンツーマン体験を予約する
                    </a>
                  </div>
                </div>
              ) : upcomingSchedules.map((opt) => (
                <div key={opt.sessionNumber} className="border border-slate-200 rounded-xl p-3.5 sm:p-4 bg-slate-50/40">
                  <div className="flex items-center gap-2 font-bold text-slate-800 text-sm sm:text-base mb-2.5 pb-2 border-b border-slate-200">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <span>{opt.dateLabel}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {opt.slots.map((slot) => {
                      const slotKey = `${opt.sessionNumber}_${slot.classType}`;
                      const capacity = slotCapacities[slotKey] ?? 3;
                      const booked = slotCounts[slotKey] ?? 0;
                      const remainingSeats = Math.max(0, capacity - booked);
                      const isFull = remainingSeats <= 0;
                      const isChecked = selectedSlots.some(
                        (s) => s.sessionNumber === opt.sessionNumber && s.classType === slot.classType
                      );
                      return (
                        <div
                          key={slot.classType}
                          onClick={() => {
                            if (isFull && !isChecked) return;
                            toggleSlot(
                              opt.sessionNumber,
                              opt.date,
                              opt.dateLabel,
                              slot.classType,
                              slot.timeRange,
                              slot.className
                            );
                          }}
                          role="button"
                          aria-disabled={isFull && !isChecked}
                          tabIndex={isFull && !isChecked ? -1 : 0}
                          onKeyDown={(e) => {
                            if (isFull && !isChecked) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleSlot(
                                opt.sessionNumber,
                                opt.date,
                                opt.dateLabel,
                                slot.classType,
                                slot.timeRange,
                                slot.className
                              );
                            }
                          }}
                          className={`p-3 rounded-lg border-2 transition-all select-none ${
                            isFull && !isChecked
                              ? 'border-slate-200 bg-slate-100/80 text-slate-400 cursor-not-allowed opacity-75'
                              : isChecked
                                ? 'border-blue-600 bg-blue-50 text-blue-900 shadow-sm ring-1 ring-blue-600/20 cursor-pointer'
                                : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <div
                              className={`h-4 w-4 shrink-0 rounded border flex items-center justify-center mt-0.5 transition-colors ${
                                isChecked
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : isFull
                                    ? 'border-slate-300 bg-slate-200'
                                    : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isChecked && <CheckCircle2 className="w-3.5 h-3.5 fill-current" />}
                            </div>
                            <div className="space-y-1 flex-1 min-w-0">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <Badge variant="outline" className="text-[11px] font-bold bg-white">
                                  {slot.timeRange}
                                </Badge>
                                {isFull ? (
                                  <Badge className="bg-slate-500 text-white hover:bg-slate-500 text-[10px] font-bold">
                                    満席
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] font-bold ${
                                      remainingSeats === 1
                                        ? 'border-amber-300 bg-amber-50 text-amber-700'
                                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    }`}
                                  >
                                    残り{remainingSeats}名
                                  </Badge>
                                )}
                              </div>
                              <div className="font-bold text-xs sm:text-sm">{slot.className}</div>
                              <p className={`text-[11px] leading-tight ${isFull && !isChecked ? 'text-slate-400' : 'text-slate-500'}`}>
                                {slot.description}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* STEP 4: お子様の泳力・お悩み相談 ＆ 同意事項 */}
          <Card id="step-terms" className="border-slate-200/80 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/50">
              <div className="flex items-center gap-2 text-blue-600 font-bold text-sm">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs shrink-0">4</span>
                <span>アンケート ＆ 同意事項</span>
              </div>
              <CardTitle className="text-lg">お子様の現在の泳力・同意</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="swimmingExperience" className="text-xs font-bold text-slate-700">
                  お子様の現在の泳力・お悩み（任意）
                </Label>
                <Textarea
                  id="swimmingExperience"
                  placeholder="例：顔つけが少し苦手で水に入るのを怖がります。/ バタ足はできるがクロールの息継ぎで沈んでしまいます 等"
                  value={swimmingExperience}
                  onChange={(e) => setSwimmingExperience(e.target.value)}
                  rows={3}
                  className="bg-white text-base sm:text-sm"
                />
                <p className="text-[11px] text-slate-500">
                  ※事前にお知らせいただくことで、当日の指導をスムーズに調整いたします。
                </p>
              </div>

              {/* 利用規約・キャンセルポリシー同意 */}
              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2">
                <div className="flex items-start gap-2.5">
                  <Checkbox
                    id="termsAgreed"
                    checked={termsAgreed}
                    onCheckedChange={(c) => setTermsAgreed(Boolean(c))}
                    className="mt-0.5 shrink-0"
                    required
                  />
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="termsAgreed" className="text-xs font-bold text-slate-800 cursor-pointer">
                      利用規約・キャンセルポリシーに同意する <span className="text-rose-500">*</span>
                    </Label>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      「前日正午以降のキャンセルは100%のキャンセル料が発生することに同意します」
                    </p>
                    <p className="text-[11px] text-amber-800 font-medium">
                      ※キャンセル・日程変更のご連絡は、LINE公式アカウントのトーク画面より前日正午までにお申し付けください。
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 送信＆決済ボタン ＋ 不足条件ガイド */}
          <div className="space-y-3 pt-2">
            {formError && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {!isSubmitting && (selectedSlots.length !== targetSlotCount || !termsAgreed) && (
              <div
                role="status"
                aria-live="polite"
                className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium space-y-1"
              >
                <div className="font-bold">あと以下の確認で決済へ進めます：</div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                  {remainingCount > 0 && (
                    <li>希望日程・クラスをあと <strong>{remainingCount}</strong> 枠選択してください</li>
                  )}
                  {!termsAgreed && (
                    <li>「利用規約・キャンセルポリシーに同意する」にチェックを入れてください</li>
                  )}
                </ul>
              </div>
            )}

            <Button
              type="submit"
              disabled={
                isSubmitting ||
                upcomingSchedules.length === 0 ||
                selectedSlots.length !== targetSlotCount ||
                !termsAgreed
              }
              className="w-full py-6 text-sm sm:text-base font-bold bg-gradient-to-r from-blue-600 to-sky-600 hover:from-blue-700 hover:to-sky-700 shadow-md transition-all rounded-xl"
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>決済画面へ移動中...</span>
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 shrink-0" />
                  <span>クレジットカードで決済する（{currentPlan.price.toLocaleString()}円）</span>
                </span>
              )}
            </Button>

            <p className="text-center text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Stripeによる暗号化された安全な決済。カード情報は当サイトに保存されません。</span>
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
