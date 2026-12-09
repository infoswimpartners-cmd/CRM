import { redirect } from 'next/navigation';

/**
 * 対象外ルート（チケット画面）は会員マイページホームへリダイレクト
 */
export default function MemberTicketsRedirectPage() {
    redirect('/member/dashboard');
}
