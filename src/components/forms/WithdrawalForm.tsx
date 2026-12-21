'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { submitWithdrawal, getStudentNameByLineId } from '@/actions/withdrawal';
import { calculateScheduledWithdrawalDateJst } from '@/lib/withdrawal';
import { Loader2, CheckCircle2, AlertCircle, Info, ArrowLeft, Star, Calendar, X } from 'lucide-react';
import Link from 'next/link';
import liff from '@line/liff';

// 退会理由の定義
const REASONS = [
  { id: 'time-finance', label: 'スケジュール・金銭的に継続が難しい' },
  { id: 'coach-match', label: 'コーチとの相性・レッスン内容が合わない' },
  { id: 'goal-achieved', label: '目標を達成した（25m完泳など）' },
  { id: 'other', label: 'その他（引っ越し・体調不良など）' },
];

interface WithdrawalFormProps {
  initialLineUserId?: string;
  studentName?: string;
}

export default function WithdrawalForm({ initialLineUserId = '', studentName = '' }: WithdrawalFormProps) {
  const searchParams = useSearchParams();
  
  // URLクエリパラメータまたは初期プロップスからLINEユーザーIDを決定
  const paramLineUserId = searchParams.get('line_user_id') || searchParams.get('userId') || '';
  const [lineUserId, setLineUserId] = useState(paramLineUserId || initialLineUserId);
  const [studentNameState, setStudentNameState] = useState(studentName);
  const [isAutoDetected, setIsAutoDetected] = useState(!!(paramLineUserId || initialLineUserId));
  
  const [reason, setReason] = useState('');
  const [satisfactionScore, setSatisfactionScore] = useState<number>(0);
  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [isInLiffClient, setIsInLiffClient] = useState(false);

  const [agreed, setAgreed] = useState({
    deadline: false,
    noRefund: false,
    expiry: false,
  });
  
  const [isPending, setIsPending] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedWithdrawalDateLabel, setSubmittedWithdrawalDateLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isRedirecting, setIsRedirecting] = useState(false);

  // 退会予定日（20日締め切りルールに基づく自動算出・JST基準）
  const {
    withdrawalDateLabel: withdrawalDateStr,
    isAfterDeadline: isAfter20th,
  } = calculateScheduledWithdrawalDateJst();

  // クエリパラメータやPropsが変化した際の自動同期
  useEffect(() => {
    const activeId = paramLineUserId || initialLineUserId;
    if (activeId) {
      setLineUserId(activeId);
      setIsAutoDetected(true);
    }
  }, [paramLineUserId, initialLineUserId]);

  useEffect(() => {
    if (studentName) {
      setStudentNameState(studentName);
    }
  }, [studentName]);

  // LIFF SDKの初期化とLINEユーザーIDの自動解決（おもてなし自動ログイン）
  useEffect(() => {
    const initLiffAndResolveUser = async () => {
      try {
        const liffId = process.env.NEXT_PUBLIC_WITHDRAW_LIFF_ID || process.env.NEXT_PUBLIC_LIFF_ID;
        if (!liffId) {
          console.warn("NEXT_PUBLIC_LIFF_ID is not defined");
          return;
        }

        if (typeof window !== 'undefined') {
          // 1. LIFF SDKの無条件初期化（以前の初期化前メソッド呼び出しバグを修正）
          if (liff.id === null) {
            await liff.init({ liffId });
          }

          const isLineBrowser = /Line/i.test(navigator.userAgent);
          if (liff.isInClient()) {
            setIsInLiffClient(true);
          }

          // 2. LINEアプリ内（LIFFアプリ内およびLINE内ブラウザ）の場合
          if (liff.isInClient() || isLineBrowser) {
            if (liff.isLoggedIn()) {
              const profile = await liff.getProfile();
              if (profile?.userId) {
                setLineUserId(profile.userId);
                setIsAutoDetected(true);
                const name = await getStudentNameByLineId(profile.userId);
                if (name) {
                  setStudentNameState(name);
                }
              }
            } else {
              // 未ログインの場合は自動的にLIFFログイン画面へ遷移（一瞬でセッション解決）
              setIsRedirecting(true);
              liff.login();
            }
          } else {
            // 3. 外部ブラウザ（PC/Safari等）の場合、既にログイン済セッションがあればIDを自動解決
            if (liff.isLoggedIn()) {
              const profile = await liff.getProfile();
              if (profile?.userId) {
                setLineUserId(profile.userId);
                setIsAutoDetected(true);
                const name = await getStudentNameByLineId(profile.userId);
                if (name) {
                  setStudentNameState(name);
                }
              }
            }
          }
        }
      } catch (error) {
        console.error("LIFF automatic initialization/login failed:", error);
      }
    };

    initLiffAndResolveUser();
  }, []);

  // ボタンの活性化条件（理由選択 ＋ LINEユーザーIDの入力 ＋ 3つのチェックすべて必須）
  const isSubmitDisabled = 
    !reason || 
    !lineUserId.trim() || 
    !agreed.deadline || 
    !agreed.noRefund || 
    !agreed.expiry || 
    isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitDisabled) return;

    setIsPending(true);
    setErrorMsg('');

    try {
      const res = await submitWithdrawal({
        line_user_id: lineUserId.trim(),
        withdrawal_reason: reason,
        satisfaction_score: satisfactionScore || undefined,
        feedback_comment: feedbackComment || undefined,
        student_name: studentNameState || undefined,
      });

      if (res.success) {
        setSubmittedWithdrawalDateLabel(res.withdrawalDateLabel || withdrawalDateStr);
        setIsSubmitted(true);
      } else {
        setErrorMsg(res.error || '送信に失敗しました。');
      }
    } catch (err: any) {
      setErrorMsg('通信エラーが発生しました。ネットワーク接続を確認してください。');
      console.error(err);
    } finally {
      setIsPending(false);
    }
  };

  if (isRedirecting) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-2xl text-center border border-slate-100/80">
          <div className="w-16 h-16 bg-slate-50 text-slate-800 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner animate-spin">
            <Loader2 className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-black text-slate-800 tracking-tight">LINEアカウントを認証中</h2>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            LINEアプリ内からのアクセスを検知しました。<br />
            自動的にログインを行い、受講生情報を読み込んでいます...
          </p>
        </div>
      </div>
    );
  }

  if (isSubmitted) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-2xl text-center border border-slate-100/80 transform scale-100 transition-transform duration-500">
          <div className="w-20 h-20 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner animate-bounce">
            <CheckCircle2 className="w-12 h-12" />
          </div>
          <h2 className="text-2xl font-black text-slate-800 tracking-tight">退会予約を受付ました</h2>
          <p className="text-sm text-slate-500 mt-4 leading-relaxed">
            退会適用予定日（<strong className="text-slate-700">{submittedWithdrawalDateLabel || withdrawalDateStr}</strong>）をもって退会・Stripeサブスクリプションの自動停止が行われます。<br />
            退会日までは引き続き通常通りレッスンをご受講いただけます。
          </p>
          
          <div className="mt-8 pt-6 border-t border-slate-100 space-y-4">
            <p className="text-xs text-slate-400">これまでの受講、誠にありがとうございました。</p>
            {studentNameState && (
              <p className="text-xs font-semibold text-slate-600">受講生: {studentNameState} 様</p>
            )}

            {isInLiffClient && (
              <button
                type="button"
                onClick={() => {
                  try {
                    liff.closeWindow();
                  } catch (e) {
                    console.error('Failed to close LIFF window:', e);
                  }
                }}
                className="w-full py-3 px-4 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors shadow-sm"
              >
                LINEに戻る（画面を閉じる）
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto bg-white rounded-3xl shadow-2xl border border-slate-100/60 overflow-hidden transition-all duration-300">
      
      {/* ヘッダー */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-700 p-8 text-center text-white relative">
        <Link 
          href="/member/dashboard" 
          className="absolute left-6 top-8 text-white/70 hover:text-white transition-colors"
          title="ダッシュボードへ戻る"
        >
          <ArrowLeft size={20} />
        </Link>
        <h1 className="text-2xl font-black tracking-wider">Swim Partners</h1>
        <p className="text-xs opacity-75 mt-1.5 font-medium tracking-widest uppercase">退会・各種変更手続き</p>
      </div>

      <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-6">
        
        {/* エラーメッセージ表示 */}
        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start space-x-3 text-xs sm:text-sm text-rose-800 animate-pulse">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">申請エラー</p>
              <p className="mt-0.5 leading-relaxed">{errorMsg}</p>
            </div>
          </div>
        )}

        {/* 生徒情報サマリー */}
        {studentNameState && (
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 flex items-center justify-between">
            <div className="space-y-0.5">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Student</p>
              <p className="text-sm font-black text-slate-700">{studentNameState} 様</p>
            </div>
            <span className="text-[10px] font-bold bg-slate-200 text-slate-600 px-2 py-1 rounded-full">
              認証済み
            </span>
          </div>
        )}

        {/* LINEユーザーID管理（手動入力が必要な場合のみ表示） */}
        {!isAutoDetected && (
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
              LINEユーザーID
            </label>
            <div>
              <input
                type="text"
                value={lineUserId}
                onChange={(e) => setLineUserId(e.target.value)}
                placeholder="U1234567890abcdef..."
                className="w-full p-3.5 border border-slate-200 rounded-xl text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-800/20 focus:border-slate-800 transition-all"
              />
              <p className="text-[10px] text-slate-400 mt-1.5 leading-normal flex items-start gap-1">
                <Info size={12} className="shrink-0 mt-0.5" />
                LINE IDが検出されなかったため、手動で入力してください。LINE連携時と同じIDが必要です。
              </p>
            </div>
          </div>
        )}

        {/* STEP 1: 理由の選択 */}
        <div className="space-y-3">
          <label className="block text-sm font-black text-slate-700 tracking-tight">
            ① 退会をご希望される理由を教えてください
          </label>
          <div className="space-y-2.5">
            {REASONS.map((r) => {
              const isSelected = reason === r.id;
              return (
                <label
                  key={r.id}
                  className={`block p-4 rounded-2xl border-2 cursor-pointer transition-all duration-200 ${
                    isSelected
                      ? 'border-slate-800 bg-slate-50/50 shadow-sm'
                      : 'border-slate-100 hover:border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center space-x-3.5">
                    <div className="relative flex items-center justify-center">
                      <input
                        type="radio"
                        name="reason"
                        value={r.id}
                        checked={isSelected}
                        onChange={() => setReason(r.id)}
                        className="sr-only" // 標準のラジオボタンを隠し、美しいカスタムラジオを作る
                      />
                      <div className={`h-5 w-5 rounded-full border-2 transition-all ${
                        isSelected 
                          ? 'border-slate-800 bg-slate-800' 
                          : 'border-slate-300 bg-white'
                      } flex items-center justify-center`}>
                        {isSelected && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </div>
                    </div>
                    <span className={`text-sm font-bold transition-colors ${
                      isSelected ? 'text-slate-800' : 'text-slate-600'
                    }`}>
                      {r.label}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* STEP 2: 動的な引き止め（解約抑止）アラート - 美しいアコーディオントランジション */}
        <div className="overflow-hidden transition-all duration-300">
          {reason === 'time-finance' && (
            <div className="bg-blue-50/70 border border-blue-200/50 rounded-2xl p-5 space-y-2 text-xs sm:text-sm text-blue-900 animate-[fadeIn_0.4s_ease-out]">
              <div className="flex items-center space-x-1 text-blue-800 font-black">
                <span>💡</span>
                <p>プラン変更のご提案</p>
              </div>
              <p className="leading-relaxed text-blue-700">
                毎週通うのが難しくなった方には、マイペースに続けられる<strong>「月2回継続プラン（60分 19,000円〜）」</strong>や、一時的にお休みできる<strong>「休会」・「単発利用プラン」</strong>への変更も承っております。これまで積み上げてきた泳力を維持するためにも、ペースを落として継続してみませんか？
              </p>
              <p className="text-blue-600 font-bold pt-2 border-t border-blue-100/50 mt-2 text-xs leading-normal">
                ※プラン変更をご希望の場合は、このまま退会フォームは送信せず、LINEチャットにて「プラン変更希望」と直接メッセージをお送りください。
              </p>
            </div>
          )}

          {reason === 'coach-match' && (
            <div className="bg-cyan-50/70 border border-cyan-200/50 rounded-2xl p-5 space-y-2 text-xs sm:text-sm text-cyan-900 animate-[fadeIn_0.4s_ease-out]">
              <div className="flex items-center space-x-1 text-cyan-800 font-black">
                <span>💡</span>
                <p>コーチ変更・無料お試しのご提案</p>
              </div>
              <p className="leading-relaxed text-cyan-700">
                ご期待に沿えず申し訳ございません。当スクールには他にも多様な指導実績を持つコーチが多数在籍しております。もしよろしければ、<strong>無料で別のコーチへの変更・お試しレッスン</strong>を手配させていただきます。
              </p>
              <p className="text-cyan-600 font-bold pt-2 border-t border-cyan-100/50 mt-2 text-xs leading-normal">
                ※コーチの変更をご希望の場合は、フォームは送信せずにLINEチャットにてお気軽にご相談ください。
              </p>
            </div>
          )}

          {reason === 'goal-achieved' && (
            <div className="bg-emerald-50/70 border border-emerald-200/50 rounded-2xl p-5 space-y-2 text-xs sm:text-sm text-emerald-900 animate-[fadeIn_0.4s_ease-out]">
              <div className="flex items-center space-x-1 text-emerald-800 font-black">
                <span>🎉</span>
                <p>25m完泳おめでとうございます！</p>
              </div>
              <p className="leading-relaxed text-emerald-700">
                目標達成、素晴らしいです！もしよろしければ、さらに綺麗なフォームで、長い距離を楽に泳げるようになる「中級・上級向けステップアッププログラム」もご用意しております。もう一歩先の美しい泳ぎを目指してみませんか？
              </p>
            </div>
          )}
        </div>

        {/* STEP 2: サービス向上アンケート（データ収集） */}
        <div className="space-y-4 border-t border-slate-100 pt-6">
          <div>
            <label className="block text-sm font-black text-slate-700 tracking-tight">
              ② サービス向上アンケート（任意）
            </label>
            <p className="text-xs text-slate-400 mt-1 leading-normal">
              今後のレッスン品質やサービス改善のため、率直なご意見をお聞かせいただけますと幸いです。
            </p>
          </div>

          {/* 満足度5段階スター */}
          <div className="bg-slate-50/70 p-4 rounded-2xl border border-slate-100 space-y-2">
            <span className="text-xs font-bold text-slate-600 block">これまでのレッスンの総合満足度</span>
            <div className="flex items-center gap-1.5 sm:gap-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = (hoveredStar || satisfactionScore) >= star;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setSatisfactionScore(star)}
                    onMouseEnter={() => setHoveredStar(star)}
                    onMouseLeave={() => setHoveredStar(0)}
                    className="p-1 text-slate-300 hover:scale-110 transition-transform focus:outline-none"
                    aria-label={`満足度 ${star}`}
                  >
                    <Star
                      className={`h-7 w-7 transition-colors ${
                        active
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-slate-200'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="text-xs font-bold text-slate-500 ml-2">
                {satisfactionScore === 5 && '大変満足'}
                {satisfactionScore === 4 && '満足'}
                {satisfactionScore === 3 && '普通'}
                {satisfactionScore === 2 && 'やや不満'}
                {satisfactionScore === 1 && '不満'}
              </span>
            </div>
          </div>

          {/* 自由記述テキストエリア */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600">
              改善へのご意見・ご要望・メッセージ（任意）
            </label>
            <textarea
              value={feedbackComment}
              onChange={(e) => setFeedbackComment(e.target.value)}
              rows={3}
              placeholder="「〇〇コーチの指導は分かりやすかった」「予約の取りやすさを改善してほしい」「また機会があれば利用したい」など"
              className="w-full p-3.5 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-800/20 focus:border-slate-800 transition-all resize-none"
            />
          </div>
        </div>

        {/* 退会適用時期のご案内 */}
        <div className="bg-amber-50/70 border border-amber-200/60 rounded-2xl p-4 flex items-start gap-3">
          <Calendar className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              退会適用予定日: <span className="underline decoration-amber-500 underline-offset-2 font-mono">{withdrawalDateStr}</span>
            </p>
            <p className="text-amber-800/80 leading-relaxed text-[11px]">
              {isAfter20th
                ? '本日（21日以降）のお手続きのため、翌月末での退会適用となります。'
                : '本日（20日まで）のお手続きのため、当月末での退会適用となります。'}
            </p>
          </div>
        </div>

        {/* STEP 3: 鉄壁のルール同意（共通必須項目） */}
        <div className="space-y-3.5 border-t border-slate-100 pt-6">
          <label className="block text-sm font-black text-slate-700 tracking-tight">
            ③ 退会規約への同意
          </label>
          <p className="text-xs text-slate-400 leading-normal">手続きを完了するには、すべての項目への同意が必要です。</p>
          
          <div className="space-y-3">
            <label className="flex items-start p-4 bg-slate-50/60 hover:bg-slate-50 rounded-2xl cursor-pointer transition-colors border border-slate-100/50">
              <div className="relative flex items-center justify-center mt-0.5">
                <input
                  type="checkbox"
                  checked={agreed.deadline}
                  onChange={(e) => setAgreed({ ...agreed, deadline: e.target.checked })}
                  className="h-4.5 w-4.5 rounded-md border-slate-300 text-slate-800 focus:ring-slate-800/20"
                />
              </div>
              <span className="ml-3 text-xs text-slate-600 leading-relaxed">
                退会希望月（最後に受講する月）の<strong>【20日まで】</strong>の申請に該当していることを確認しました。（21日以降の申請の場合、翌月末での退会となることに同意します）
              </span>
            </label>

            <label className="flex items-start p-4 bg-slate-50/60 hover:bg-slate-50 rounded-2xl cursor-pointer transition-colors border border-slate-100/50">
              <div className="relative flex items-center justify-center mt-0.5">
                <input
                  type="checkbox"
                  checked={agreed.noRefund}
                  onChange={(e) => setAgreed({ ...agreed, noRefund: e.target.checked })}
                  className="h-4.5 w-4.5 rounded-md border-slate-300 text-slate-800 focus:ring-slate-800/20"
                />
              </div>
              <span className="ml-3 text-xs text-slate-600 leading-relaxed">
                毎月5日前後に自動決済される当月分の月謝について、月の途中で受講を停止された場合でも、<strong>日割り返金は一切行われない</strong>ことに同意します。
              </span>
            </label>

            <label className="flex items-start p-4 bg-slate-50/60 hover:bg-slate-50 rounded-2xl cursor-pointer transition-colors border border-slate-100/50">
              <div className="relative flex items-center justify-center mt-0.5">
                <input
                  type="checkbox"
                  checked={agreed.expiry}
                  onChange={(e) => setAgreed({ ...agreed, expiry: e.target.checked })}
                  className="h-4.5 w-4.5 rounded-md border-slate-300 text-slate-800 focus:ring-slate-800/20"
                />
              </div>
              <span className="ml-3 text-xs text-slate-600 leading-relaxed">
                退会月の末日をもって、現在保有しているすべての<strong>未消化レッスンおよび振替の権利が自動的に完全失効する</strong>ことに同意します。（※コーチ・施設都合による中止分を除く）
              </span>
            </label>
          </div>
        </div>

        {/* 送信ボタン */}
        <button
          type="submit"
          disabled={isSubmitDisabled}
          className={`w-full py-4 px-6 rounded-2xl font-black text-center text-sm tracking-wider transition-all shadow-md flex items-center justify-center ${
            isSubmitDisabled
              ? 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200/50 shadow-none'
              : 'bg-slate-900 text-white hover:bg-slate-850 active:scale-[0.98] hover:shadow-lg'
          }`}
        >
          {isPending ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin mr-2" />
              退会申請を送信中...
            </>
          ) : (
            '確定して退会申請を送信する'
          )}
        </button>

      </form>
    </div>
  );
}
