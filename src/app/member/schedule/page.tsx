import { redirect } from 'next/navigation';

/**
 * 対象外ルート（スケジュール画面）は会員マイページホームへリダイレクト
 */
export default function MemberScheduleRedirectPage() {
    redirect('/member/dashboard');
}
