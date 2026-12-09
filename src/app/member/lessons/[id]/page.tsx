import { redirect } from 'next/navigation';

/**
 * 対象外ルート（旧レッスン詳細）は会員マイページホームへリダイレクト
 */
export default function MemberLessonDetailRedirectPage() {
    redirect('/member/dashboard');
}
