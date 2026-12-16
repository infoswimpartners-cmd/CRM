import { redirect } from 'next/navigation';

/**
 * 対象外ルート（お問い合わせ一覧）は会員マイページホームへリダイレクト
 */
export default function MemberContactRedirectPage() {
    redirect('/member/dashboard');
}
