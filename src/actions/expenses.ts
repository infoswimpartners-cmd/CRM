'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import {
    EXPENSE_CATEGORIES,
    ExpenseCategory,
    getExpenseCategoryMeta,
} from '@/lib/expense-constants'
import { sendGoogleChatMessage } from '@/lib/google-chat'

const RECEIPT_BUCKET = 'coach-expense-receipts'
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10MB
const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf',
])

const VALID_CATEGORIES = new Set<string>(EXPENSE_CATEGORIES.map((c) => c.value))

function isAdminRole(role?: string | null): boolean {
    return role === 'admin' || role === 'owner'
}

function getFileExtension(file: File): string {
    const extFromName = file.name.split('.').pop()?.toLowerCase()
    if (extFromName && /^[a-z0-9]{1,8}$/.test(extFromName)) {
        return extFromName
    }
    switch (file.type) {
        case 'image/jpeg':
            return 'jpg'
        case 'image/png':
            return 'png'
        case 'image/webp':
            return 'webp'
        case 'image/heic':
            return 'heic'
        case 'image/heif':
            return 'heif'
        case 'application/pdf':
            return 'pdf'
        default:
            return 'bin'
    }
}

function revalidateExpenseRelatedPaths() {
    revalidatePath('/coach/expenses')
    revalidatePath('/admin/finance/expenses')
    revalidatePath('/admin/finance/payouts')
    revalidatePath('/finance')
    revalidatePath('/admin')
    revalidatePath('/coach')
}

function parseAndValidateFormFields(
    formData: FormData,
    options: { requireReceipt: boolean; allowTargetMonthOverride: boolean }
):
    | {
          ok: true
          data: {
              expenseDate: string
              targetMonth: string
              category: ExpenseCategory
              amount: number
              vendorName: string
              description: string
              lessonId: string | null
              invoiceNumber: string | null
              receiptFile: File | null
          }
      }
    | { ok: false; error: string } {
    const expenseDate = String(formData.get('expense_date') || '').trim()
    const rawTargetMonth = String(formData.get('target_month') || '').trim()
    const category = String(formData.get('category') || '').trim()
    const rawAmount = String(formData.get('amount') || '').trim()
    const vendorName = String(formData.get('vendor_name') || '').trim()
    const description = String(formData.get('description') || '').trim()
    const rawLessonId = String(formData.get('lesson_id') || '').trim()
    const rawInvoiceNumber = String(formData.get('invoice_number') || '')
        .trim()
        .toUpperCase()
    const receiptEntry = formData.get('receipt')
    const receiptFile =
        receiptEntry instanceof File && receiptEntry.size > 0 ? receiptEntry : null

    if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
        return { ok: false, error: '利用日を正しく入力してください（YYYY-MM-DD）' }
    }

    const targetMonth =
        options.allowTargetMonthOverride && /^\d{4}-\d{2}$/.test(rawTargetMonth)
            ? rawTargetMonth
            : /^\d{4}-\d{2}$/.test(rawTargetMonth)
            ? rawTargetMonth
            : expenseDate.slice(0, 7)

    if (!VALID_CATEGORIES.has(category)) {
        return { ok: false, error: '有効な経費カテゴリを選択してください' }
    }

    const amount = Number(rawAmount)
    if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
        return { ok: false, error: '金額は1円〜1,000,000円の整数で入力してください' }
    }

    if (!vendorName) {
        return { ok: false, error: '支払先・利用区間を入力してください' }
    }

    const meta = getExpenseCategoryMeta(category)
    if (meta.reasonRequired && !description) {
        return {
            ok: false,
            error: `「${meta.label}」では利用理由・詳細の入力が必須です`,
        }
    }

    if (rawInvoiceNumber && !/^T\d{13}$/.test(rawInvoiceNumber)) {
        return {
            ok: false,
            error: '適格請求書登録番号は「T」+13桁の数字で入力してください（例: T1234567890123）',
        }
    }

    if (options.requireReceipt && meta.receiptRequired && !receiptFile) {
        return {
            ok: false,
            error: `「${meta.label}」では領収書・レシートの添付が必須です`,
        }
    }

    if (receiptFile) {
        if (receiptFile.size > MAX_FILE_SIZE_BYTES) {
            return { ok: false, error: '領収書ファイルは10MB以下にしてください' }
        }
        if (receiptFile.type && !ALLOWED_MIME_TYPES.has(receiptFile.type)) {
            return {
                ok: false,
                error: '領収書は画像（JPEG/PNG/WebP/HEIC）またはPDF形式のみ対応しています',
            }
        }
    }

    const lessonId =
        rawLessonId && rawLessonId !== 'none' && /^[0-9a-f-]{36}$/i.test(rawLessonId)
            ? rawLessonId
            : null

    return {
        ok: true,
        data: {
            expenseDate,
            targetMonth,
            category: category as ExpenseCategory,
            amount,
            vendorName,
            description,
            lessonId,
            invoiceNumber: rawInvoiceNumber || null,
            receiptFile,
        },
    }
}

async function uploadReceiptFile(
    coachId: string,
    file: File
): Promise<{ path: string; fileName: string; mimeType: string }> {
    const admin = createAdminClient()
    const ext = getFileExtension(file)
    const storagePath = `${coachId}/${Date.now()}_${crypto.randomUUID()}.${ext}`
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const { error } = await admin.storage
        .from(RECEIPT_BUCKET)
        .upload(storagePath, buffer, {
            contentType: file.type || 'application/octet-stream',
            upsert: false,
        })

    if (error) {
        console.error('[expenses] Receipt upload failed:', error)
        throw new Error('領収書ファイルのアップロードに失敗しました')
    }

    return {
        path: storagePath,
        fileName: file.name || `receipt.${ext}`,
        mimeType: file.type || 'application/octet-stream',
    }
}

async function removeReceiptFileQuietly(path: string | null | undefined) {
    if (!path) return
    try {
        const admin = createAdminClient()
        await admin.storage.from(RECEIPT_BUCKET).remove([path])
    } catch (e) {
        console.error('[expenses] Failed to remove old receipt:', e)
    }
}

/**
 * 管理者向けGoogle Chatへ経費申請通知をベストエフォートで送信する
 */
async function notifyAdminExpenseSubmission(params: {
    coachName: string
    categoryLabel: string
    amount: number
    expenseDate: string
    targetMonth: string
    vendorName: string
    description: string
}) {
    try {
        const admin = createAdminClient()
        let webhookUrl: string | null = null

        // email_triggers から既存の管理者通知向けWebhookを探す
        const { data: triggerRow } = await admin
            .from('email_triggers')
            .select('google_chat_webhook_url, google_chat_enabled')
            .in('id', ['expense_submitted', 'trial_form_admin', 'line_schedule_detected'])
            .not('google_chat_webhook_url', 'is', null)
            .limit(1)
            .maybeSingle()

        if (triggerRow && triggerRow.google_chat_enabled !== false && triggerRow.google_chat_webhook_url) {
            webhookUrl = triggerRow.google_chat_webhook_url
        }

        // フォールバック: 経理・管理関連スペース
        if (!webhookUrl) {
            const { data: gchatRow } = await admin
                .from('google_chat_webhooks')
                .select('webhook_url')
                .eq('active', true)
                .or('space_name.ilike.%経理%,space_name.ilike.%管理%,space_name.ilike.%経費%')
                .limit(1)
                .maybeSingle()
            if (gchatRow?.webhook_url) {
                webhookUrl = gchatRow.webhook_url
            }
        }

        if (!webhookUrl) return

        const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://member.swim-partners.com'
        const text = [
            `🧾 *【立替経費申請】${params.coachName} コーチ*`,
            `• カテゴリ: ${params.categoryLabel}`,
            `• 金額: ¥${params.amount.toLocaleString()}（非課税・源泉対象外）`,
            `• 利用日: ${params.expenseDate}（精算対象月: ${params.targetMonth}）`,
            `• 支払先・区間: ${params.vendorName}`,
            params.description ? `• 理由・詳細: ${params.description}` : null,
            `▼ 承認・領収書確認`,
            `${appUrl}/admin/finance/expenses`,
        ]
            .filter(Boolean)
            .join('\n')

        await sendGoogleChatMessage(webhookUrl, text)
    } catch (e) {
        console.error('[expenses] Google Chat notification failed (non-fatal):', e)
    }
}

/**
 * コーチ本人が立替経費を新規申請する
 */
export async function submitCoachExpense(formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'ログインが必要です' }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('id, full_name, role')
        .eq('id', user.id)
        .single()

    if (!profile) {
        return { success: false, error: 'プロフィール情報が見つかりません' }
    }

    const validated = parseAndValidateFormFields(formData, {
        requireReceipt: true,
        allowTargetMonthOverride: true,
    })

    if (!validated.ok) {
        return { success: false, error: validated.error }
    }

    const {
        expenseDate,
        targetMonth,
        category,
        amount,
        vendorName,
        description,
        lessonId,
        invoiceNumber,
        receiptFile,
    } = validated.data

    let uploadedReceipt: { path: string; fileName: string; mimeType: string } | null = null

    try {
        if (receiptFile) {
            uploadedReceipt = await uploadReceiptFile(user.id, receiptFile)
        }

        const admin = createAdminClient()
        const { data: inserted, error: insertError } = await admin
            .from('coach_expenses')
            .insert({
                coach_id: user.id,
                lesson_id: lessonId,
                expense_date: expenseDate,
                target_month: targetMonth,
                category,
                amount,
                vendor_name: vendorName,
                description,
                receipt_path: uploadedReceipt?.path ?? null,
                receipt_file_name: uploadedReceipt?.fileName ?? null,
                receipt_mime_type: uploadedReceipt?.mimeType ?? null,
                invoice_number: invoiceNumber,
                status: 'pending',
                created_by: user.id,
            })
            .select()
            .single()

        if (insertError) {
            await removeReceiptFileQuietly(uploadedReceipt?.path)
            console.error('[expenses] Insert error:', insertError)
            return { success: false, error: '経費申請の登録に失敗しました' }
        }

        revalidateExpenseRelatedPaths()

        const meta = getExpenseCategoryMeta(category)
        await notifyAdminExpenseSubmission({
            coachName: profile.full_name || 'コーチ',
            categoryLabel: meta.label,
            amount,
            expenseDate,
            targetMonth,
            vendorName,
            description,
        })

        return { success: true, expense: inserted }
    } catch (error: unknown) {
        await removeReceiptFileQuietly(uploadedReceipt?.path)
        console.error('[expenses] submitCoachExpense error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '経費申請の処理中にエラーが発生しました',
        }
    }
}

/**
 * コーチ本人が承認待ち・差戻し済みの申請を修正して再申請する
 */
export async function resubmitCoachExpense(expenseId: string, formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'ログインが必要です' }
    }

    const admin = createAdminClient()
    const { data: existing, error: fetchError } = await admin
        .from('coach_expenses')
        .select('*')
        .eq('id', expenseId)
        .single()

    if (fetchError || !existing) {
        return { success: false, error: '対象の経費申請が見つかりません' }
    }

    if (existing.coach_id !== user.id) {
        return { success: false, error: 'この申請を編集する権限がありません' }
    }

    if (existing.status === 'approved') {
        return { success: false, error: '承認済みの申請は変更できません' }
    }

    const validated = parseAndValidateFormFields(formData, {
        requireReceipt: !existing.receipt_path,
        allowTargetMonthOverride: true,
    })

    if (!validated.ok) {
        return { success: false, error: validated.error }
    }

    const {
        expenseDate,
        targetMonth,
        category,
        amount,
        vendorName,
        description,
        lessonId,
        invoiceNumber,
        receiptFile,
    } = validated.data

    let newUpload: { path: string; fileName: string; mimeType: string } | null = null

    try {
        if (receiptFile) {
            newUpload = await uploadReceiptFile(user.id, receiptFile)
        }

        const { data: updated, error: updateError } = await admin
            .from('coach_expenses')
            .update({
                lesson_id: lessonId,
                expense_date: expenseDate,
                target_month: targetMonth,
                category,
                amount,
                vendor_name: vendorName,
                description,
                invoice_number: invoiceNumber,
                receipt_path: newUpload ? newUpload.path : existing.receipt_path,
                receipt_file_name: newUpload
                    ? newUpload.fileName
                    : existing.receipt_file_name,
                receipt_mime_type: newUpload
                    ? newUpload.mimeType
                    : existing.receipt_mime_type,
                status: 'pending',
                rejection_reason: null,
                reviewed_by: null,
                reviewed_at: null,
            })
            .eq('id', expenseId)
            .select()
            .single()

        if (updateError) {
            await removeReceiptFileQuietly(newUpload?.path)
            console.error('[expenses] resubmit error:', updateError)
            return { success: false, error: '経費申請の再送信に失敗しました' }
        }

        if (newUpload && existing.receipt_path) {
            await removeReceiptFileQuietly(existing.receipt_path)
        }

        revalidateExpenseRelatedPaths()
        return { success: true, expense: updated }
    } catch (error: unknown) {
        await removeReceiptFileQuietly(newUpload?.path)
        console.error('[expenses] resubmitCoachExpense error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '再申請の処理中にエラーが発生しました',
        }
    }
}

/**
 * 経費申請を取り消す（コーチ本人は承認待ちのみ、管理者は全件可）
 */
export async function deleteCoachExpense(expenseId: string) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'ログインが必要です' }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    const isAdmin = isAdminRole(profile?.role)
    const admin = createAdminClient()

    const { data: existing, error: fetchError } = await admin
        .from('coach_expenses')
        .select('id, coach_id, status, receipt_path')
        .eq('id', expenseId)
        .single()

    if (fetchError || !existing) {
        return { success: false, error: '対象の経費申請が見つかりません' }
    }

    if (!isAdmin) {
        if (existing.coach_id !== user.id) {
            return { success: false, error: '削除権限がありません' }
        }
        if (existing.status !== 'pending') {
            return {
                success: false,
                error: '承認済みまたは差戻し済みの申請は取り消せません',
            }
        }
    }

    const { error: deleteError } = await admin
        .from('coach_expenses')
        .delete()
        .eq('id', expenseId)

    if (deleteError) {
        console.error('[expenses] delete error:', deleteError)
        return { success: false, error: '経費申請の削除に失敗しました' }
    }

    await removeReceiptFileQuietly(existing.receipt_path)
    revalidateExpenseRelatedPaths()
    return { success: true }
}

/**
 * 管理者がLINE等で受け取った立替経費（緊急タクシー代等）を代理登録する
 */
export async function createAdminExpenseOnBehalf(formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'ログインが必要です' }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (!isAdminRole(profile?.role)) {
        return { success: false, error: '管理者権限が必要です' }
    }

    const coachId = String(formData.get('coach_id') || '').trim()
    if (!/^[0-9a-f-]{36}$/i.test(coachId)) {
        return { success: false, error: '対象コーチを選択してください' }
    }

    const rawStatus = String(formData.get('status') || 'approved').trim()
    const initialStatus = rawStatus === 'pending' ? 'pending' : 'approved'

    // 代理登録では後から証憑を添付するケースも想定し領収書は任意（推奨）とする
    const validated = parseAndValidateFormFields(formData, {
        requireReceipt: false,
        allowTargetMonthOverride: true,
    })

    if (!validated.ok) {
        return { success: false, error: validated.error }
    }

    const {
        expenseDate,
        targetMonth,
        category,
        amount,
        vendorName,
        description,
        lessonId,
        invoiceNumber,
        receiptFile,
    } = validated.data

    let uploadedReceipt: { path: string; fileName: string; mimeType: string } | null = null

    try {
        if (receiptFile) {
            uploadedReceipt = await uploadReceiptFile(coachId, receiptFile)
        }

        const admin = createAdminClient()
        const { data: inserted, error: insertError } = await admin
            .from('coach_expenses')
            .insert({
                coach_id: coachId,
                lesson_id: lessonId,
                expense_date: expenseDate,
                target_month: targetMonth,
                category,
                amount,
                vendor_name: vendorName,
                description,
                receipt_path: uploadedReceipt?.path ?? null,
                receipt_file_name: uploadedReceipt?.fileName ?? null,
                receipt_mime_type: uploadedReceipt?.mimeType ?? null,
                invoice_number: invoiceNumber,
                status: initialStatus,
                reviewed_by: initialStatus === 'approved' ? user.id : null,
                reviewed_at:
                    initialStatus === 'approved' ? new Date().toISOString() : null,
                created_by: user.id,
            })
            .select()
            .single()

        if (insertError) {
            await removeReceiptFileQuietly(uploadedReceipt?.path)
            console.error('[expenses] Admin insert error:', insertError)
            return { success: false, error: '代理登録に失敗しました' }
        }

        revalidateExpenseRelatedPaths()
        return { success: true, expense: inserted }
    } catch (error: unknown) {
        await removeReceiptFileQuietly(uploadedReceipt?.path)
        console.error('[expenses] createAdminExpenseOnBehalf error:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '代理登録の処理中にエラーが発生しました',
        }
    }
}

/**
 * 管理者が申請を承認または差戻しする
 */
export async function reviewCoachExpense(input: {
    id: string
    action: 'approve' | 'reject'
    target_month?: string
    rejection_reason?: string
}) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'ログインが必要です' }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (!isAdminRole(profile?.role)) {
        return { success: false, error: '管理者権限が必要です' }
    }

    if (input.action === 'reject' && !input.rejection_reason?.trim()) {
        return { success: false, error: '差戻し理由を入力してください' }
    }

    if (input.target_month && !/^\d{4}-\d{2}$/.test(input.target_month)) {
        return {
            success: false,
            error: '精算対象月は YYYY-MM 形式で指定してください',
        }
    }

    const admin = createAdminClient()
    const updatePayload: {
        status: 'approved' | 'rejected'
        rejection_reason: string | null
        reviewed_by: string
        reviewed_at: string
        target_month?: string
    } = {
        status: input.action === 'approve' ? 'approved' : 'rejected',
        rejection_reason:
            input.action === 'reject' ? input.rejection_reason!.trim() : null,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
    }

    if (input.target_month) {
        updatePayload.target_month = input.target_month
    }

    const { data: updated, error } = await admin
        .from('coach_expenses')
        .update(updatePayload)
        .eq('id', input.id)
        .select()
        .single()

    if (error) {
        console.error('[expenses] reviewCoachExpense error:', error)
        return { success: false, error: 'ステータス更新に失敗しました' }
    }

    revalidateExpenseRelatedPaths()
    return { success: true, expense: updated }
}

/**
 * 領収書ファイルの署名付きURL（1時間有効）を発行する
 */
export async function getReceiptSignedUrl(expenseId: string) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'ログインが必要です' }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    const isAdmin = isAdminRole(profile?.role)
    const admin = createAdminClient()

    const { data: expense, error } = await admin
        .from('coach_expenses')
        .select('id, coach_id, receipt_path, receipt_file_name, receipt_mime_type')
        .eq('id', expenseId)
        .single()

    if (error || !expense) {
        return { success: false, error: '経費レコードが見つかりません' }
    }

    if (!isAdmin && expense.coach_id !== user.id) {
        return { success: false, error: '領収書を閲覧する権限がありません' }
    }

    if (!expense.receipt_path) {
        return { success: false, error: 'この申請には領収書が添付されていません' }
    }

    const { data: signedData, error: signedError } = await admin.storage
        .from(RECEIPT_BUCKET)
        .createSignedUrl(expense.receipt_path, 3600)

    if (signedError || !signedData?.signedUrl) {
        console.error('[expenses] Signed URL error:', signedError)
        return { success: false, error: '領収書URLの発行に失敗しました' }
    }

    return {
        success: true,
        url: signedData.signedUrl,
        fileName: expense.receipt_file_name || 'receipt',
        mimeType: expense.receipt_mime_type || 'image/jpeg',
    }
}
