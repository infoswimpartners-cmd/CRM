import { redirect } from 'next/navigation';

/**
 * 対象外ルート（新規お問い合わせ）は会員マイページホームへリダイレクト
 */
export default function MemberNewContactRedirectPage() {
    redirect('/member/dashboard');
}
