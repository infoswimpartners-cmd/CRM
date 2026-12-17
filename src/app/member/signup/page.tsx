import { redirect } from 'next/navigation';

/**
 * サインアップルートはアカウント有効化ページへリダイレクト
 */
export default function MemberSignupRedirectPage() {
    redirect('/member/activate');
}
