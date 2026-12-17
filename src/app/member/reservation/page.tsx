import { redirect } from 'next/navigation';

/**
 * 対象外ルート（予約画面）は会員マイページホームへリダイレクト
 */
export default function MemberReservationRedirectPage() {
    redirect('/member/dashboard');
}
