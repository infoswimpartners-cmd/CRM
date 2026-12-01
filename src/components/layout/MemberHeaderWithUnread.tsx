import MemberHeader from "@/components/layout/MemberHeader";
import { createClient } from "@/lib/supabase/server";

// 現行DBに public.notifications テーブルが未作成のため通常時はクエリを実行しない（将来テーブル作成時に true へ戻す）
const ENABLE_NOTIFICATIONS_QUERY = false;

interface MemberHeaderWithUnreadProps {
    studentId: string | null;
    studentName?: string;
    planName?: string;
    isTrioMember?: boolean;
    isMember?: boolean;
}

/**
 * 未読通知件数を非同期で取得して MemberHeader に渡すサーバーコンポーネント。
 * layout.tsx から Suspense でストリーミング分離することで、
 * 通知カウント取得が会員ポータル全体の初期描画をブロックするのを防ぐ。
 */
export default async function MemberHeaderWithUnread({
    studentId,
    studentName,
    planName,
    isTrioMember = false,
    isMember = false,
}: MemberHeaderWithUnreadProps) {
    let unreadCount = 0;

    if (ENABLE_NOTIFICATIONS_QUERY && studentId) {
        const supabase = await createClient();
        // 未読件数のみを head: true で軽量取得（行データ本体は転送しない）
        const { count } = await supabase
            .from("notifications")
            .select("id", { count: "exact", head: true })
            .eq("student_id", studentId)
            .eq("is_read", false);
        unreadCount = count || 0;
    }

    return (
        <MemberHeader
            unreadCount={unreadCount}
            studentName={studentName}
            planName={planName}
            isTrioMember={isTrioMember}
            isMember={isMember}
        />
    );
}
