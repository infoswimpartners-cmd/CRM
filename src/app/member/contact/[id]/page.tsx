import { redirect } from 'next/navigation';

/**
 * 対象外ルート（お問い合わせ詳細）は会員マイページホームへリダイレクト
 */
export default function MemberContactDetailRedirectPage() {
    redirect('/member/dashboard');
}
