/**
 * 退会申請の締め日（毎月20日）
 * - 20日までの申請: 当月末日での退会適用
 * - 21日以降の申請: 翌月末日での退会適用
 */
export const WITHDRAWAL_DEADLINE_DAY = 20;

/**
 * 20日締めルールに基づき、JST基準で退会予定日（最終受講月末日）を算出する
 */
export function calculateScheduledWithdrawalDateJst(baseDate: Date = new Date()): {
  withdrawalDate: string; // YYYY-MM-DD
  withdrawalYearMonth: string; // YYYY-MM
  withdrawalDateLabel: string; // 例: "2026年12月末日"
  isAfterDeadline: boolean;
} {
  // JST (UTC+9) の年月日を取得
  const jstFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const [yStr, mStr, dStr] = jstFormatter.format(baseDate).split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10); // 1-12
  const day = parseInt(dStr, 10);

  const isAfterDeadline = day > WITHDRAWAL_DEADLINE_DAY;
  // month は 1-indexed のため、new Date(year, month, 0) が当月末日、new Date(year, month + 1, 0) が翌月末日
  const targetLastDay = isAfterDeadline
    ? new Date(year, month + 1, 0)
    : new Date(year, month, 0);

  const targetYear = targetLastDay.getFullYear();
  const targetMonth = targetLastDay.getMonth() + 1;
  const targetDay = targetLastDay.getDate();

  const withdrawalYearMonth = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
  const withdrawalDate = `${withdrawalYearMonth}-${String(targetDay).padStart(2, '0')}`;
  const withdrawalDateLabel = `${targetYear}年${targetMonth}月末日`;

  return {
    withdrawalDate,
    withdrawalYearMonth,
    withdrawalDateLabel,
    isAfterDeadline,
  };
}

/**
 * 退会予約受付完了時：生徒本人への自動確認通知（LINE / メール共通）を構築
 */
export function buildWithdrawalScheduledConfirmationMessage(params: {
  studentName: string;
  withdrawalDateLabel: string; // 例: "2026年12月末日"
  withdrawalYearMonth: string; // 例: "2026-12"
}): { subject: string; body: string } {
  const studentName = params.studentName.trim();
  const [yStr, mStr] = params.withdrawalYearMonth.split('-');
  const finalBillingMonthLabel =
    yStr && mStr ? `${parseInt(yStr, 10)}年${parseInt(mStr, 10)}月分` : '最終受講月分';

  const subject = `【Swim Partners】退会予約受付完了のご案内（${params.withdrawalDateLabel}退会）`;
  const body = `${studentName}様

いつもスイムパートナーズをご利用いただき、誠にありがとうございます。
以下の内容にて、退会のご予約を承りました。

■ 退会適用日（最終受講可能日）
${params.withdrawalDateLabel}

■ 最終のお支払い月
${finalBillingMonthLabel}（翌月以降の自動引き落としは停止されます）

【ご確認事項】
・退会適用日までは、引き続き通常通りレッスンをご受講いただけます。
・退会月の末日をもって、未消化レッスンおよび振替の権利は失効いたします（※コーチ・施設都合による中止分を除く）。
・退会予約のお取り消しや、休会・プラン変更への切り替えをご希望の場合は、退会適用日の前日までに公式LINEにてお気軽にご連絡ください。

これまでのご受講、誠にありがとうございました。
また機会がございましたら、いつでもお気軽にお声がけください。`;

  return { subject, body };
}

/**
 * 退会者向け：指定された再開時期（年月）に合わせたレッスン再開（復帰アプローチ）案内メッセージを構築
 */
export function buildWithdrawalResumeReminderMessage(params: {
  studentName: string;
  coachName?: string | null;
  resumeTargetMonth?: string | null; // 例: "2027-03", "2027-05" など
}): { subject: string; body: string } {
  const studentName = params.studentName.trim();
  const coachGreeting = params.coachName?.trim()
    ? `スタッフ・${params.coachName.trim()}コーチ一同`
    : 'スタッフ・コーチ一同';

  let timeText = '今後のレッスン再開';
  let seasonalGreeting = '水泳を気持ちよく再開するのにぴったりの時期となってまいりました。';

  if (params.resumeTargetMonth && /^\d{4}-\d{2}$/.test(params.resumeTargetMonth)) {
    const [y, m] = params.resumeTargetMonth.split('-');
    const yearNum = parseInt(y, 10);
    const monthNum = parseInt(m, 10);
    timeText = `${monthNum}月`;

    // 季節・月別の自然な挨拶文
    if (monthNum >= 3 && monthNum <= 5) {
      seasonalGreeting = '暖かくなってまいりましたので、水泳を気持ちよく再開するのにぴったりの季節となってまいりました。';
    } else if (monthNum >= 6 && monthNum <= 8) {
      seasonalGreeting = 'プールが心地よく、水泳を思いきり楽しめる最高の季節となってまいりました。';
    } else if (monthNum >= 9 && monthNum <= 11) {
      seasonalGreeting = '過ごしやすい気候となり、運動や水泳をマイペースに楽しむのにぴったりの季節となってまいりました。';
    } else {
      seasonalGreeting = '新たな目標に向けて、水泳のレッスンを再スタートするのに良い時期となってまいりました。';
    }
  }

  const subject = `【Swim Partners】${timeText}からのレッスン再開のご案内`;
  const body = `${studentName}様

いつもスイムパートナーズをご利用いただき、誠にありがとうございます。

以前の退会お手続きの際にお伺いしておりましたご希望に合わせて、${timeText}からのレッスン再開に向けたご案内をお送りいたしました。

${seasonalGreeting}
もしレッスンの再開をご検討いただけるようでしたら、ご都合の良い日程やコーチのご希望など、本メッセージへのご返信、または公式LINEにてお気軽にお知らせください。

また${studentName}様と一緒にレッスンができることを、${coachGreeting}心より楽しみにお待ちしております！

ご不明な点やスケジュールのご相談などがございましたら、いつでもお気軽にご連絡ください。
どうぞよろしくお願いいたします。`;

  return { subject, body };
}
