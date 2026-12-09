import { redirect } from 'next/navigation';

/**
 * 登録情報設定ページは「契約」タブ内の設定セクションへ統合
 */
export default function MemberProfilePage() {
    redirect('/member/billing#profile');
}
