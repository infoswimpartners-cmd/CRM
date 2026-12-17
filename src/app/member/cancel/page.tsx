import { redirect } from 'next/navigation';

/**
 * 対象外ルート（キャンセル画面）は会員マイページホームへリダイレクト
 */
export default function MemberCancelRedirectPage() {
    redirect('/member/dashboard');
}
