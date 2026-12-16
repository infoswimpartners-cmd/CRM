import { cache } from 'react';
import { getServerSession } from 'next-auth/next';
import { authOptions } from './auth';
import { createAdminClient } from './supabase/admin';
import { getCachedAuthUser } from './auth-cache';

/** 会員ポータル共通で参照する生徒データ型 */
export interface CachedMemberStudent {
    id: string;
    auth_user_id: string | null;
    line_user_id: string | null;
    full_name: string | null;
    full_name_kana: string | null;
    contact_email: string | null;
    contact_phone: string | null;
    gender: string | null;
    birth_date: string | null;
    second_student_name: string | null;
    second_student_name_kana: string | null;
    second_student_gender: string | null;
    second_student_birth_date: string | null;
    status: string | null;
    student_number: string | null;
    membership_type_id: string | null;
    is_trio: boolean | null;
    trio_ticket_balance: number | null;
    current_tickets: number | null;
    coach_id: string | null;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    membership_lock_until: string | null;
    membership_started_at: string | null;
    is_two_person_lesson: boolean | null;
    apply_pair_pricing: boolean | null;
    current_level?: number | null;
    membership_types: {
        id: string;
        name: string;
        monthly_lesson_limit: number | null;
        max_rollover_limit: number | null;
        fee: number;
        is_package: boolean;
    } | null;
}

/**
 * ログイン中のユーザー情報と生徒情報をキャッシュ付きで取得します。
 * Next.jsのlayoutとpageで同じデータを取得する際の無駄な重複リクエストを防ぎます。
 */
export const getCachedMemberData = cache(async () => {
    // 1. NextAuthセッションとSupabase Authユーザーを並列で取得（往復レイテンシを削減）
    const [nextAuthSession, { user: supabaseUser }] = await Promise.all([
        getServerSession(authOptions),
        getCachedAuthUser(),
    ]);

    const lineUserId = nextAuthSession?.user ? (nextAuthSession.user as any).id : null;
    const authUserId = supabaseUser?.id || null;

    if (!lineUserId && !authUserId) {
        return { user: null, student: null, isTrioMember: false, isPersonalMember: false };
    }

    // 2. 会員ポータル全画面で参照されるカラムのみ明示指定して生徒データを取得
    const supabaseAdmin = createAdminClient();

    const baseSelect = `
            id,
            auth_user_id,
            line_user_id,
            full_name,
            full_name_kana,
            contact_email,
            contact_phone,
            gender,
            birth_date,
            second_student_name,
            second_student_name_kana,
            second_student_gender,
            second_student_birth_date,
            status,
            student_number,
            membership_type_id,
            is_trio,
            trio_ticket_balance,
            current_tickets,
            coach_id,
            stripe_customer_id,
            stripe_subscription_id,
            membership_lock_until,
            membership_started_at,
            is_two_person_lesson,
            apply_pair_pricing,
            current_level,
            membership_types!students_membership_type_id_fkey(
                id, name, monthly_lesson_limit, max_rollover_limit, fee, is_package
            )
        `;

    // 同一ブラウザに別アカウントのセッションが混在しても PGRST116 複数行エラーを起こさないよう優先順で単一取得
    let rawStudent: any = null;
    let studentError: any = null;

    if (authUserId) {
        const resByAuth = await supabaseAdmin
            .from('students')
            .select(baseSelect)
            .eq('auth_user_id', authUserId)
            .maybeSingle();
        rawStudent = resByAuth.data;
        studentError = resByAuth.error;
    }

    if (!rawStudent && !studentError && lineUserId) {
        const resByLine = await supabaseAdmin
            .from('students')
            .select(baseSelect)
            .eq('line_user_id', lineUserId)
            .maybeSingle();
        rawStudent = resByLine.data;
        studentError = resByLine.error;
    }

    if (studentError || !rawStudent) {
        if (studentError && studentError.code !== 'PGRST116') {
            console.error('Error fetching cached student data:', studentError.message || studentError);
        }
        return {
            user: supabaseUser || (nextAuthSession?.user as any) || null,
            student: null,
            isTrioMember: false,
            isPersonalMember: false,
        };
    }

    // PostgRESTの多対1リレーションを安全なオブジェクト形式に正規化
    const normalizedMembershipType = Array.isArray(rawStudent.membership_types)
        ? (rawStudent.membership_types[0] ?? null)
        : (rawStudent.membership_types ?? null);

    const student: CachedMemberStudent = {
        ...(rawStudent as any),
        membership_types: normalizedMembershipType,
    };

    // 会員種別の判定（独立したフラグとして管理）
    // Trio会員: is_trioフラグがtrueであること
    const isTrioMember = !!student.is_trio;

    // 個人レッスン会員: 有効なプラン（membership_type_id）が設定されていること
    const isPersonalMember = !!student.membership_type_id;

    return {
        user: supabaseUser || (nextAuthSession?.user as any),
        student,
        isTrioMember,
        isPersonalMember,
    };
});
