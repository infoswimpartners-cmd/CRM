'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { emailService } from '@/lib/email';
import { sanitizeEmail, isValidEmailFormat } from '@/lib/utils/emailValidation';
import {
    getMemberPortalBaseUrl,
    signPasswordResetToken,
    verifyPasswordResetTokenWithSupabase,
} from '@/lib/auth/password-reset-token';

export type LinkResult = {
    success: boolean;
    message: string;
    studentId?: string;
    error?: string;
};

export async function linkStudentData(): Promise<LinkResult> {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    const user = data?.user;

    if (!user) {
        return { success: false, message: 'ユーザーが見つかりません', error: 'User not found' };
    }

    try {
        // 1. Check if already linked
        const { data: existingStudent } = await supabase
            .from('students')
            .select('id')
            .eq('auth_user_id', user.id)
            .single();

        if (existingStudent) {
            return {
                success: true,
                message: '既に連携済みです',
                studentId: existingStudent.id
            };
        }

        // 2. Try to link by LINE User ID (Provider Metadata)
        const lineUserId = user.app_metadata.provider === 'line' ? user.user_metadata.sub : null;

        if (lineUserId) {
            const { data: studentByLine } = await supabase
                .from('students')
                .select('id')
                .eq('line_user_id', lineUserId)
                .single();

            if (studentByLine) {
                // Update auth_user_id
                const { error: updateError } = await supabase
                    .from('students')
                    .update({ auth_user_id: user.id })
                    .eq('id', studentByLine.id);

                if (updateError) throw updateError;

                return {
                    success: true,
                    message: 'LINEアカウントと連携しました',
                    studentId: studentByLine.id
                };
            }
        }

        // 3. Try to link by Email
        if (user.email) {
            const { data: studentByEmail } = await supabase
                .from('students')
                .select('id')
                .ilike('contact_email', user.email)
                .is('auth_user_id', null) // Only if not already linked
                .single();

            if (studentByEmail) {
                const { error: updateError } = await supabase
                    .from('students')
                    .update({ auth_user_id: user.id })
                    .eq('id', studentByEmail.id);

                if (updateError) throw updateError;

                return {
                    success: true,
                    message: 'メールアドレスで連携しました',
                    studentId: studentByEmail.id
                };
            }
        }

        // No match found
        return {
            success: false,
            message: '連携可能な会員データが見つかりませんでした。',
            error: 'No matching student record'
        };

    } catch (error: any) {
        console.error('Link Student Data Error:', error);
        return {
            success: false,
            message: 'システムエラーが発生しました',
            error: error.message
        };
    }
}

/**
 * NextAuthのLINEログインセッションを使用して生徒データを連携する
 */
export async function linkLineAccount(lineUserId: string, email?: string): Promise<LinkResult> {
    const admin = createAdminClient();

    try {
        // 1. すでに連携されているか確認
        const { data: existingStudent } = await admin
            .from('students')
            .select('id')
            .eq('line_user_id', lineUserId)
            .single();

        if (existingStudent) {
            return { success: true, message: '既に連携済みです', studentId: existingStudent.id };
        }

        // 2. メールアドレスで検索して連携
        if (email) {
            const { data: studentByEmail } = await admin
                .from('students')
                .select('id, full_name, status, coach_id')
                .ilike('contact_email', email)
                .is('line_user_id', null)
                .single();

            if (studentByEmail) {
                const { error: updateError } = await admin
                    .from('students')
                    .update({ line_user_id: lineUserId })
                    .eq('id', studentByEmail.id);

                if (updateError) throw updateError;

                const { syncLineDisplayNameForStudent } = await import('@/lib/line-display-name-service');
                await syncLineDisplayNameForStudent({
                    studentId: studentByEmail.id,
                    prev: {
                        name: studentByEmail.full_name,
                        lineUserId: null,
                        status: studentByEmail.status,
                        coachId: studentByEmail.coach_id || null,
                    },
                    next: {
                        name: studentByEmail.full_name,
                        lineUserId,
                        status: studentByEmail.status,
                        coachId: studentByEmail.coach_id || null,
                    },
                });

                return {
                    success: true,
                    message: 'LINEアカウントをメールアドレスで連携しました',
                    studentId: studentByEmail.id
                };
            }
        }

        return {
            success: false,
            message: '連携可能な会員データが見つかりませんでした。',
            error: 'No matching student record'
        };
    } catch (error: any) {
        console.error('Link LINE Account Error:', error);
        return {
            success: false,
            message: '連携処理中にエラーが発生しました',
            error: error.message
        };
    }
}
/**
 * 本人確認（メール・電話）を行い、有効化可能かチェックする
 */
export async function verifyMemberForActivation(email: string, phone: string) {
    const admin = createAdminClient();

    // 前後の空白を削除
    const targetEmail = email.trim();
    const targetPhone = phone.trim();

    try {
        const { data: student, error } = await admin
            .from('students')
            .select('id, full_name, auth_user_id')
            .ilike('contact_email', targetEmail)
            .eq('contact_phone', targetPhone)
            .single();

        if (error || !student) {
            return {
                success: false,
                message: 'ご入力いただいた情報と一致する会員登録が見つかりませんでした。スペルやハイフンの有無をご確認ください。'
            };
        }

        if (student.auth_user_id) {
            return {
                success: false,
                message: 'このアカウントは既に有効化されています。通常のログイン画面からログインしてください。',
                isAlreadyActivated: true
            };
        }

        return {
            success: true,
            studentId: student.id,
            fullName: student.full_name,
            email: targetEmail
        };
    } catch (e) {
        return { success: false, message: 'システムエラーが発生しました。' };
    }
}

/**
 * メールアドレス一致する Supabase Auth ユーザーを管理者権限で検索する
 */
async function findAuthUserByEmail(
    admin: ReturnType<typeof createAdminClient>,
    email: string
) {
    const normalized = email.trim().toLowerCase();
    const perPage = 1000;
    const maxPages = 10;

    for (let page = 1; page <= maxPages; page++) {
        const { data, error } = await admin.auth.admin.listUsers({
            page,
            perPage,
        });
        if (error || !data?.users) {
            if (error) {
                console.warn('[member/auth] auth.admin.listUsers warning:', error);
            }
            return null;
        }
        const matched = data.users.find(
            (u) => typeof u.email === 'string' && u.email.trim().toLowerCase() === normalized
        );
        if (matched) {
            return matched;
        }
        if (data.users.length < perPage) {
            break;
        }
    }

    return null;
}

/**
 * 既存の未連携 Auth ユーザーが安全に会員アカウントとして復旧・紐づけ可能か判定する
 */
async function canSafelyClaimExistingAuthUser(
    admin: ReturnType<typeof createAdminClient>,
    authUserId: string,
    emailConfirmedAt: string | null | undefined
): Promise<boolean> {
    // 他の生徒に紐づいている場合は上書き不可
    const { data: linkedStudent } = await admin
        .from('students')
        .select('id')
        .eq('auth_user_id', authUserId)
        .maybeSingle();

    if (linkedStudent) {
        return false;
    }

    // コーチ・管理者プロフィールに紐づいている場合は上書き不可
    const { data: linkedProfile } = await admin
        .from('profiles')
        .select('id, role')
        .eq('id', authUserId)
        .maybeSingle();

    if (linkedProfile && linkedProfile.role && ['admin', 'coach', 'staff'].includes(linkedProfile.role)) {
        return false;
    }

    // 未確認メールまたは他テーブル未連携のAuthユーザーであれば安全に復旧可能
    return !emailConfirmedAt || !linkedProfile;
}

export type ActivateMemberResult = {
    success: boolean;
    message?: string;
    autoLoginSucceeded?: boolean;
};

/**
 * 本人確認済みの会員アカウントをサーバー側で即時有効化し、生徒データと紐づける
 * （確認メールのリンク切れやLINE内ブラウザ→別ブラウザのPKCEエラーを防止）
 */
export async function activateMemberAccount(
    email: string,
    phone: string,
    password: string
): Promise<ActivateMemberResult> {
    const targetEmail = email.trim();
    const targetPhone = phone.trim();

    if (!targetEmail || !targetPhone) {
        return {
            success: false,
            message: 'メールアドレスと電話番号を入力してください。',
        };
    }

    if (!password || password.length < 8) {
        return {
            success: false,
            message: 'パスワードは8文字以上で設定してください。',
        };
    }

    const admin = createAdminClient();

    try {
        // 1. サーバー側で改めてメール・電話番号の本人確認を実施
        const { data: student, error: studentError } = await admin
            .from('students')
            .select('id, full_name, auth_user_id')
            .ilike('contact_email', targetEmail)
            .eq('contact_phone', targetPhone)
            .single();

        if (studentError || !student) {
            return {
                success: false,
                message: 'ご入力いただいた情報と一致する会員登録が見つかりませんでした。最初からやり直してください。',
            };
        }

        if (student.auth_user_id) {
            return {
                success: false,
                message: 'このアカウントは既に有効化されています。ログイン画面からログインしてください。',
            };
        }

        // 2. Supabase Auth ユーザーをメール確認済み（email_confirm: true）で作成
        let authUserId: string | null = null;
        const { data: createdData, error: createError } = await admin.auth.admin.createUser({
            email: targetEmail,
            password,
            email_confirm: true,
            user_metadata: {
                full_name: student.full_name,
            },
        });

        if (!createError && createdData?.user) {
            authUserId = createdData.user.id;
        } else {
            // 過去に確認メール途中で止まった未連携ユーザーが存在する場合は安全確認の上で復旧
            const existingUser = await findAuthUserByEmail(admin, targetEmail);
            if (!existingUser) {
                console.error('[member/auth.activateMemberAccount] createUser error:', createError);
                return {
                    success: false,
                    message: 'アカウントの作成に失敗しました。時間をおいて再度お試しください。',
                };
            }

            const claimable = await canSafelyClaimExistingAuthUser(
                admin,
                existingUser.id,
                existingUser.email_confirmed_at
            );

            if (!claimable) {
                return {
                    success: false,
                    message: 'このメールアドレスは既に別のアカウントで使用されています。ログイン画面からログインするか、事務局へお問い合わせください。',
                };
            }

            const { error: updateError } = await admin.auth.admin.updateUserById(existingUser.id, {
                password,
                email_confirm: true,
                user_metadata: {
                    ...(existingUser.user_metadata || {}),
                    full_name: student.full_name,
                },
            });

            if (updateError) {
                console.error('[member/auth.activateMemberAccount] updateUserById error:', updateError);
                return {
                    success: false,
                    message: 'アカウントの有効化に失敗しました。時間をおいて再度お試しください。',
                };
            }

            authUserId = existingUser.id;
        }

        // 3. 生徒データに auth_user_id を即時紐づけ
        const { error: linkError } = await admin
            .from('students')
            .update({ auth_user_id: authUserId })
            .eq('id', student.id);

        if (linkError) {
            console.error('[member/auth.activateMemberAccount] student link error:', linkError);
            return {
                success: false,
                message: '会員データの連携中にエラーが発生しました。事務局へお問い合わせください。',
            };
        }

        // 4. そのままログイン状態にする（失敗しても有効化自体は完了）
        let autoLoginSucceeded = false;
        try {
            const supabase = await createClient(true);
            const { error: signInError } = await supabase.auth.signInWithPassword({
                email: targetEmail,
                password,
            });
            if (!signInError) {
                autoLoginSucceeded = true;
                revalidatePath('/member', 'layout');
            }
        } catch (loginErr) {
            console.warn('[member/auth.activateMemberAccount] auto-login warning:', loginErr);
        }

        return {
            success: true,
            autoLoginSucceeded,
        };
    } catch (error) {
        console.error('[member/auth.activateMemberAccount] Unexpected error:', error);
        return {
            success: false,
            message: 'システムエラーが発生しました。時間をおいて再度お試しください。',
        };
    }
}

/**
 * 会員向けパスワード再設定メール送信（署名付きワンタイムトークン方式）
 * LINE内ブラウザや別ブラウザで開いても確実に動作し、SupabaseのSite URL設定に依存しない
 */
export async function requestMemberPasswordReset(
    rawEmail: string
): Promise<{ success?: boolean; error?: string }> {
    const sanitizedEmail = sanitizeEmail(rawEmail || '');

    if (!sanitizedEmail) {
        return { error: 'メールアドレスを入力してください。' };
    }

    if (!isValidEmailFormat(sanitizedEmail)) {
        return { error: '正しいメールアドレスの形式で入力してください。' };
    }

    try {
        const admin = createAdminClient();

        // 登録済み生徒を検索（大文字・小文字の揺れを許容）
        const { data: student, error: studentError } = await admin
            .from('students')
            .select('id, full_name, contact_email, auth_user_id')
            .ilike('contact_email', sanitizedEmail)
            .limit(1)
            .maybeSingle();

        if (studentError) {
            console.error('[member/auth.requestMemberPasswordReset] student lookup error:', studentError);
            return { error: '確認中にエラーが発生しました。時間をおいて再度お試しください。' };
        }

        // アカウントの存在有無を第三者に漏洩しないよう、未登録でも成功扱いにする
        if (!student) {
            return { success: true };
        }

        let targetAuthUser: { id: string; email?: string; updated_at?: string; created_at?: string } | null = null;

        if (student.auth_user_id) {
            const { data: authData, error: authError } = await admin.auth.admin.getUserById(
                student.auth_user_id
            );
            if (!authError && authData?.user?.email) {
                targetAuthUser = authData.user;
            }
        } else {
            // 過去にメール確認途中で止まった未連携ユーザーも復旧対象に含める
            const existingUser = await findAuthUserByEmail(admin, sanitizedEmail);
            if (existingUser) {
                const claimable = await canSafelyClaimExistingAuthUser(
                    admin,
                    existingUser.id,
                    existingUser.email_confirmed_at
                );
                if (claimable) {
                    targetAuthUser = existingUser;
                }
            }
        }

        if (!targetAuthUser || !targetAuthUser.email) {
            return { success: true };
        }

        const userUpdatedAt = targetAuthUser.updated_at || targetAuthUser.created_at || '';
        const token = signPasswordResetToken({
            userId: targetAuthUser.id,
            email: targetAuthUser.email,
            userUpdatedAt,
        });

        const baseUrl = getMemberPortalBaseUrl();
        const resetUrl = `${baseUrl}/member/update-password?token=${encodeURIComponent(token)}`;
        const displayName = student.full_name?.trim() || '会員';

        const sent = await emailService.sendEmail({
            to: targetAuthUser.email,
            subject: '【Swim Partners】会員マイページ パスワード再設定のご案内',
            text: `${displayName} 様

Swim Partners 会員マイページのパスワード再設定リクエストを受け付けました。
下記のURLより、新しいパスワードを設定してください。

■ パスワード再設定URL（有効期限：60分）
${resetUrl}

※どのブラウザ・スマホアプリからでもそのまま開いて設定できます。
※このメールに心当たりがない場合は、このまま破棄してください（パスワードは変更されません）。

--------------------------------------------------
Swim Partners 事務局
`,
        });

        if (!sent) {
            return {
                error: 'メールの送信に失敗しました。時間をおいて再度お試しいただくか、事務局へご連絡ください。',
            };
        }

        return { success: true };
    } catch (error) {
        console.error('[member/auth.requestMemberPasswordReset] Unexpected error:', error);
        return {
            error: 'メールの送信に失敗しました。時間をおいて再度お試しいただくか、事務局へご連絡ください。',
        };
    }
}

/**
 * 会員パスワード再設定トークンの有効性を検証する（GET表示用・トークン非消費）
 */
export async function verifyMemberPasswordResetToken(
    token: string
): Promise<{ valid: boolean; error?: string }> {
    const result = await verifyPasswordResetTokenWithSupabase(token);
    if (!result.valid) {
        return {
            valid: false,
            error: result.error || '再設定リンクが無効または期限切れです。',
        };
    }
    return { valid: true };
}

/**
 * 署名付きワンタイムトークンを使って会員パスワードを更新し、未確認メール・生徒紐づけも自動修復する
 */
export async function completeMemberPasswordResetWithToken(
    token: string,
    password: string,
    confirmPassword: string
): Promise<{ success?: boolean; error?: string; autoLoginSucceeded?: boolean }> {
    if (!token) {
        return { error: '再設定リンクが無効です。再度パスワード再設定メールを送信してください。' };
    }

    if (!password || password.length < 8) {
        return { error: 'パスワードは8文字以上で設定してください。' };
    }

    if (password !== confirmPassword) {
        return { error: 'パスワードが一致しません。' };
    }

    const verification = await verifyPasswordResetTokenWithSupabase(token);
    if (!verification.valid || !verification.userId || !verification.email) {
        return { error: verification.error || '再設定リンクが無効または期限切れです。' };
    }

    try {
        const admin = createAdminClient();

        // 1. パスワードを更新し、未確認メールだった場合も同時に確認済みへ修復
        const { error: updateError } = await admin.auth.admin.updateUserById(verification.userId, {
            password,
            email_confirm: true,
        });

        if (updateError) {
            console.error('[member/auth.completeMemberPasswordResetWithToken] updateUserById error:', updateError);
            return { error: 'パスワードの更新に失敗しました。時間をおいて再度お試しください。' };
        }

        // 2. 未紐づけの生徒レコードがあれば自動連携
        const { data: unlinkedStudent } = await admin
            .from('students')
            .select('id')
            .ilike('contact_email', verification.email)
            .is('auth_user_id', null)
            .limit(1)
            .maybeSingle();

        if (unlinkedStudent) {
            await admin
                .from('students')
                .update({ auth_user_id: verification.userId })
                .eq('id', unlinkedStudent.id);
        }

        // 3. 自動ログインを試行
        let autoLoginSucceeded = false;
        try {
            const supabase = await createClient(true);
            const { error: signInError } = await supabase.auth.signInWithPassword({
                email: verification.email,
                password,
            });
            if (!signInError) {
                autoLoginSucceeded = true;
                revalidatePath('/member', 'layout');
            }
        } catch (loginErr) {
            console.warn('[member/auth.completeMemberPasswordResetWithToken] auto-login warning:', loginErr);
        }

        return {
            success: true,
            autoLoginSucceeded,
        };
    } catch (error) {
        console.error('[member/auth.completeMemberPasswordResetWithToken] Unexpected error:', error);
        return { error: '予期せぬエラーが発生しました。時間をおいて再度お試しください。' };
    }
}
/**
 * 現在ログインしているユーザーのLINE連携情報を生徒データに反映させる
 */
export async function syncLineId(): Promise<LinkResult> {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    const user = data?.user;

    if (!user) return { success: false, message: 'ユーザーが見つかりません' };

    // identities または user_metadata から LINE ID を取得
    const lineUserId = user.identities?.find(id => id.provider === 'line')?.id ||
        (user.app_metadata.provider === 'line' ? user.user_metadata.sub : null);

    if (!lineUserId) {
        return { success: false, message: 'LINE連携情報が見つかりません' };
    }

    try {
        const { data: prevStudent } = await supabase
            .from('students')
            .select('id, full_name, status, coach_id, line_user_id')
            .eq('auth_user_id', user.id)
            .maybeSingle();

        const { error } = await supabase
            .from('students')
            .update({ line_user_id: lineUserId })
            .eq('auth_user_id', user.id);

        if (error) throw error;

        if (prevStudent) {
            const { syncLineDisplayNameForStudent } = await import('@/lib/line-display-name-service');
            await syncLineDisplayNameForStudent({
                studentId: prevStudent.id,
                prev: {
                    name: prevStudent.full_name,
                    lineUserId: prevStudent.line_user_id,
                    status: prevStudent.status,
                    coachId: prevStudent.coach_id || null,
                },
                next: {
                    name: prevStudent.full_name,
                    lineUserId,
                    status: prevStudent.status,
                    coachId: prevStudent.coach_id || null,
                },
            });
        }

        return { success: true, message: 'LINE IDを同期しました' };
    } catch (error: any) {
        console.error('Sync LINE ID Error:', error);
        return { success: false, message: '同期に失敗しました', error: error.message };
    }
}

/**
 * ログアウト処理
 */
export async function memberSignOut() {
    try {
        const supabase = await createClient();
        // セッションがある場合のみサインアウトを試行
        const { data } = await supabase.auth.getSession();
        const session = data?.session;
        if (session) {
            await supabase.auth.signOut();
        }
    } catch (error) {
        console.error('SignOut error:', error);
    } finally {
        redirect('/member/login');
    }
}
