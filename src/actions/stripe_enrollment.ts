'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { stripe } from '@/lib/stripe'
import Stripe from 'stripe'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://member.swim-partners.com'

/**
 * 電話番号等の数字文字列を正規化する（全角数字の半角化＋数字以外の除去）
 */
function normalizeDigits(raw?: string | null): string {
    if (!raw) return ''
    return raw
        .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
        .replace(/[^\d]/g, '')
}

// 本番用価格IDとテスト環境用価格IDのマッピング辞書
const PRICE_ID_MAP: Record<string, string> = {
    // テスト環境ではすべてテスト用サブスクプラン（price_1TSX3TP0UQGtpYXmAfC6TLIO: TRIO会員月2回）に安全にマッピングします。
    // パッケージ（一括払い）は別途テスト用one_time価格にマッピングします。
    'price_1SwKVeP0UQGtpYXmSy0PGWDT': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    'price_1SwKVdP0UQGtpYXm59IYOlUQ': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    'price_1SwKVcP0UQGtpYXmhnr0o5EF': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    'price_1SwKVfP0UQGtpYXm9cgy3v1g': 'price_1Tc4e6P0UQGtpYXmufqAYO2o', // 新設されたパッケージテストプラン価格IDへマッピング
    'price_1SwKVcP0UQGtpYXmJqUXBecy': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    'price_1SwKVdP0UQGtpYXmjXxiPSK6': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    'price_1TNtfKP0UQGtpYXmwzZ3Bp4s': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    'price_1T10PIP0UQGtpYXmGylnrbuW': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    'price_1T10NRP0UQGtpYXm9a9qqBZK': 'price_1TSX3TP0UQGtpYXmAfC6TLIO',
    // パッケージプラン（one_time）- テスト環境用マッピング
    'price_1TbyknP0UQGtpYXmhBnVRsx6': 'price_1Tc4e6P0UQGtpYXmufqAYO2o',
    // 単発プラン（年会費・システム管理料）- テスト環境用マッピング
    'price_1UDkQlP0UQGtpYXmb0jVWVrp': 'price_1UDkQmP0UQGtpYXmMYM0n7FE',
    // 最新の入会用月謝プラン（Live -> Test）
    'price_1Tqo1hP0UQGtpYXm0H7gRS6m': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 月2回 60分
    'price_1Tqo1iP0UQGtpYXmSxp1dfJO': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 月4回 60分
    'price_1Tqo1kP0UQGtpYXmgau2am7q': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 月2回 90分
    'price_1Tqo1mP0UQGtpYXmfXtyTJge': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 月4回 90分
    'price_1Tqo1nP0UQGtpYXmNypRPLFL': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 月2回 120分
    'price_1Tqo1pP0UQGtpYXmNpyiuhGW': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 月4回 120分
    // 英語水泳プラン（Live -> Test）
    'price_1UnYpRP0UQGtpYXm6ghb6Nis': 'price_1UDkQmP0UQGtpYXmMYM0n7FE', // 英語水泳 単発プラン 年会費（3,300円）
    'price_1UnYpSP0UQGtpYXm4oNqFb0g': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 英語水泳 月4回プラン（60分・48,000円）
    'price_1UnYpTP0UQGtpYXmKT1Hjvix': 'price_1TSX3TP0UQGtpYXmAfC6TLIO', // 英語水泳 ペア月4回プラン（60分・72,000円）
}

// 月1回・60分（¥10,000/月）Stripeテスト環境用価格ID（本番反映はオーナー承認後）
const MONTHLY_1_TEST_PRICE_ID =
    process.env.STRIPE_PRICE_ID_MONTHLY_1_60_TEST || 'price_1Uoz5LP0UQGtpYXmmMzg2XkY'
const MONTHLY_1_PAIR_TEST_PRICE_ID =
    process.env.STRIPE_PRICE_ID_MONTHLY_1_60_PAIR_TEST || 'price_1Uoz5NP0UQGtpYXmUnpVj87z'

/**
 * オンライン入会手続き用の Stripe Checkout セッションを作成する
 */
export async function createEnrollmentCheckoutSession(
    planId: string,
    lineUserId?: string | null,
    email?: string,
    phone?: string
) {
    const supabase = createAdminClient()

    try {
        if (!planId) {
            return { success: false, error: 'プランIDが指定されていません。' }
        }

        // ログイン済みWeb会員セッションの確認（非LIFFブラウザからの安全な入会手続き対応）
        let authenticatedAuthUser: { id: string; email: string | null } | null = null
        let authenticatedStudent: { id: string; line_user_id: string | null } | null = null
        try {
            const supabaseServer = await createClient()
            const { data: { user: authUser } } = await supabaseServer.auth.getUser()
            if (authUser) {
                authenticatedAuthUser = {
                    id: authUser.id,
                    email: authUser.email || null,
                }
                const { data: authStd } = await supabase
                    .from('students')
                    .select('id, line_user_id')
                    .eq('auth_user_id', authUser.id)
                    .maybeSingle()
                if (authStd) {
                    authenticatedStudent = authStd
                } else if (authUser.email) {
                    // Supabase Auth で所有確認済みのメールアドレスで既存生徒を照合
                    const { data: matchedByEmail } = await supabase
                        .from('students')
                        .select('id, line_user_id, auth_user_id')
                        .ilike('contact_email', authUser.email.trim())
                        .limit(2)
                    if (matchedByEmail && matchedByEmail.length === 1) {
                        const matched = matchedByEmail[0]
                        authenticatedStudent = {
                            id: matched.id,
                            line_user_id: matched.line_user_id,
                        }
                        if (!matched.auth_user_id) {
                            await supabase
                                .from('students')
                                .update({ auth_user_id: authUser.id })
                                .eq('id', matched.id)
                        }
                    }
                }
            }
        } catch (authErr) {
            console.warn('[Stripe Checkout] Server auth check skipped:', authErr)
        }

        const effectiveLineUserId = (lineUserId || '').trim() || authenticatedStudent?.line_user_id || ''

        if (!effectiveLineUserId && !authenticatedStudent && !authenticatedAuthUser) {
            return {
                success: false,
                error: '本人確認情報が取得できませんでした。LINEアプリから開くか、メール認証・会員ログイン後に再度お試しください。',
            }
        }

        let priceId = ''
        let planName = ''
        let plan: any = null

        const isNonProdTestMonthly1 =
            process.env.NODE_ENV !== 'production' && planId === 'monthly-1-60-test'

        if (isNonProdTestMonthly1) {
            // 本番DBマイグレーション適用前のローカル／テスト環境での月1回プラン疎通検証用（テストモード限定）
            plan = {
                id: 'monthly-1-60-test',
                name: '月1回プラン（60分）',
                fee: 10000,
                pair_fee: 15000,
                is_package: false,
                stripe_price_id: MONTHLY_1_TEST_PRICE_ID,
                stripe_pair_price_id: MONTHLY_1_PAIR_TEST_PRICE_ID,
            }
            priceId = MONTHLY_1_TEST_PRICE_ID
            planName = plan.name
        } else {
            // DBからプランを取得（月次・パッケージ共通）
            const { data: fetchedPlan, error: planError } = await supabase
                .from('membership_types')
                .select('*')
                .eq('id', planId)
                .single()

            if (planError || !fetchedPlan) {
                console.error('Plan fetch error:', planError)
                return { success: false, error: '選択されたプランが見つかりませんでした。' }
            }

            plan = fetchedPlan
            priceId = plan.stripe_price_id
            planName = plan.name
        }
        const isPackage = !!plan.is_package

        // --- 既存生徒の特定（ログイン済み会員を最優先し、未ログイン時は正規化完全一致のみ許可） ---
        let targetStudentId = authenticatedStudent?.id || ''

        if (!targetStudentId && email && phone) {
            const formattedPhone = normalizeDigits(phone)

            // 10〜11桁の有効な電話番号のみ照合を許可（短桁や部分一致での誤照合・乗っ取りを防止）
            if (formattedPhone.length >= 10 && formattedPhone.length <= 11) {
                // 入力されたメールアドレス（大文字小文字無視）で生徒を検索
                const { data: studentsByEmail } = await supabase
                    .from('students')
                    .select('id, contact_phone, line_user_id, full_name, status, coach_id')
                    .ilike('contact_email', email.trim())

                if (studentsByEmail && studentsByEmail.length > 0) {
                    // 正規化電話番号の完全一致のみ許可（endsWith 部分一致は禁止）
                    const matchStudent = studentsByEmail.find((s) => {
                        const dbPhone = normalizeDigits(s.contact_phone)
                        return dbPhone.length >= 10 && dbPhone === formattedPhone
                    })

                    if (matchStudent) {
                        console.log(`[Stripe Checkout] Student identified via exact email/phone match: ${matchStudent.id}`)
                        targetStudentId = matchStudent.id

                        // LINE ID が未設定（空）の場合にのみ補完リンクを行い、既存別IDの無検証上書きを防止
                        if (!matchStudent.line_user_id && effectiveLineUserId) {
                            console.log(`[Stripe Checkout] Backfilling LINE ID ${effectiveLineUserId} to Student ${matchStudent.id}`)
                            const { error: linkError } = await supabase
                                .from('students')
                                .update({ line_user_id: effectiveLineUserId })
                                .eq('id', matchStudent.id)

                            if (linkError) {
                                console.error('[Stripe Checkout] Backfill LINE ID failed:', linkError)
                            } else {
                                const { syncLineDisplayNameForStudent } = await import('@/lib/line-display-name-service')
                                await syncLineDisplayNameForStudent({
                                    studentId: matchStudent.id,
                                    prev: {
                                        name: matchStudent.full_name,
                                        lineUserId: null,
                                        status: matchStudent.status,
                                        coachId: matchStudent.coach_id || null,
                                    },
                                    next: {
                                        name: matchStudent.full_name,
                                        lineUserId: effectiveLineUserId,
                                        status: matchStudent.status,
                                        coachId: matchStudent.coach_id || null,
                                    },
                                })
                            }
                        }
                    }
                }
            }

            if (!targetStudentId) {
                console.log('[Stripe Checkout] Student NOT identified via exact verification. Proceeding with LINE/session lookup.')
            }
        }

        // 既存の生徒情報を取得 (特定されたIDがある場合はそれを使用、なければLINE IDから検索)
        let student = null
        const selectFields = 'id, stripe_customer_id, contact_email, full_name, apply_pair_pricing, is_two_person_lesson, apply_pair_membership_fee'
        if (targetStudentId) {
            const { data: fetchedStudent } = await supabase
                .from('students')
                .select(selectFields)
                .eq('id', targetStudentId)
                .single()
            student = fetchedStudent
        } else if (effectiveLineUserId) {
            const { data: fetchedStudent } = await supabase
                .from('students')
                .select(selectFields)
                .eq('line_user_id', effectiveLineUserId)
                .maybeSingle() // LINEが未連携の場合はnullを返す
            student = fetchedStudent
        }

        // ペア月謝会費の自動判定と適用（月次プランのみ）
        if (student && plan && !isPackage) {
            const isPairStudent = !!student.apply_pair_pricing || !!student.is_two_person_lesson
            const applyPairFee = isPairStudent && (student.apply_pair_membership_fee !== false)
            
            if (applyPairFee && plan.stripe_pair_price_id) {
                priceId = plan.stripe_pair_price_id
                planName = `${plan.name}（ペア）`
                console.log(`[Stripe Checkout] Applying Pair Price ID: ${priceId} for student ${student.id}`)
            }
        }

        if (!priceId) {
            return { success: false, error: 'このプランはStripeと連携されていません。' }
        }

        // 環境に応じた価格IDのマッピング（テスト環境で本番用価格IDを差し替える）
        let targetPriceId = priceId
        // ※ STRIPE_SECRET_KEY_TEST が設定されていること自体はテストモードの条件には含めない（本番環境でもテスト用に設定されているため）
        const isStripeTestKey = process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')
        
        // 堅牢なテストモード判定（ローカル環境、またはテスト用の価格ID）
        // ※「テスト太郎」や管理者メールアドレスでの強制テストモード切り替え機能を一時的に無効化し、本番の決済テストができるようにします。
        const isTestStudent = student?.full_name?.includes('テスト太郎') || student?.contact_email === 'shinshin980312kodai@gmail.com'
        const isTestPrice =
            targetPriceId.startsWith('price_1Tc4') ||
            targetPriceId.startsWith('price_1TSX') ||
            targetPriceId === MONTHLY_1_TEST_PRICE_ID ||
            targetPriceId === MONTHLY_1_PAIR_TEST_PRICE_ID
        const isTestMode = process.env.NODE_ENV !== 'production' || isStripeTestKey || isTestPrice
        
        if (isTestMode) {
            if (PRICE_ID_MAP[targetPriceId]) {
                console.log(`[Stripe Checkout] Mapping Live Price -> Test Price: ${targetPriceId} -> ${PRICE_ID_MAP[targetPriceId]}`)
                targetPriceId = PRICE_ID_MAP[targetPriceId]
            } else if (
                plan?.name?.includes('月1回') &&
                targetPriceId !== MONTHLY_1_TEST_PRICE_ID &&
                targetPriceId !== MONTHLY_1_PAIR_TEST_PRICE_ID
            ) {
                // 月1回プランの本番価格IDはテスト環境では月1回専用テスト価格（¥10,000/月）へ安全マッピング
                const mappedMonthly1 = planName.includes('ペア')
                    ? MONTHLY_1_PAIR_TEST_PRICE_ID
                    : MONTHLY_1_TEST_PRICE_ID
                console.log(`[Stripe Checkout] Mapping Monthly-1 Live Price -> Test Price: ${targetPriceId} -> ${mappedMonthly1}`)
                targetPriceId = mappedMonthly1
            }
        }

        // テスト用の価格IDまたはテストモードが有効な場合、Stripeテストシークレットキーを用いて動的クライアントを作成
        let stripeClient = stripe
        if (isTestMode) {
            // 本番環境で誤って本番用鍵がテストキー環境変数に指定されたり、空だったりする場合の対策として
            // 明示的に sk_test_ で始まるキーのみを使用し、そうでない場合は安全なデフォルトテストキーにフォールバックします。
            let testSecretKey = process.env.STRIPE_SECRET_KEY_TEST
            if (!testSecretKey || !testSecretKey.startsWith('sk_test_')) {
                console.log(`[Stripe Checkout] STRIPE_SECRET_KEY_TEST is invalid, missing, or set to a live key. Trying default STRIPE_SECRET_KEY fallback if it's test mode.`)
                if (process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')) {
                    testSecretKey = process.env.STRIPE_SECRET_KEY
                } else {
                    throw new Error('Stripeテスト用シークレットキー(STRIPE_SECRET_KEY_TEST)が環境変数に設定されていません。管理画面から設定してください。')
                }
            }
            console.log(`[Stripe Checkout] Initializing Stripe client with Test Secret Key dynamically...`)
            stripeClient = new Stripe(testSecretKey, {
                apiVersion: '2025-12-15.clover' as any,
                typescript: true,
            })
        }

        // Stripe Checkout Session パラメータ
        const sessionConfig: any = {
            mode: isPackage ? 'payment' : 'subscription',
            payment_method_types: ['card'],
            success_url: `${APP_URL}/enroll/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${APP_URL}/enroll?cancel=true`,
            metadata: {
                type: 'membership_enrollment',
                line_user_id: effectiveLineUserId,
                auth_user_id: authenticatedAuthUser?.id || '',
                email: authenticatedAuthUser?.email || student?.contact_email || '',
                membership_type_id: planId,  // 月次・パッケージ共通でDBのIDを使用
                studentId: student?.id || '',
            },
        }

        // 既存の Stripe Customer ID があれば再利用（ただし、モード不一致によるエラーを防ぐため事前に存在をチェック）
        let stripeCustomerValid = false
        if (student?.stripe_customer_id) {
            try {
                const customer = await stripeClient.customers.retrieve(student.stripe_customer_id)
                // 削除済みのカスタマーでないことを確認
                if (customer && !customer.deleted) {
                    stripeCustomerValid = true
                }
            } catch (err) {
                console.log(`[Stripe Checkout] Stripe customer ${student.stripe_customer_id} not found in this Stripe mode/account. Will fallback to email.`)
            }
        }

        if (stripeCustomerValid && student?.stripe_customer_id) {
            sessionConfig.customer = student.stripe_customer_id
        } else if (student?.contact_email) {
            // なければメールアドレスをプレフィル
            sessionConfig.customer_email = student.contact_email
        } else if (authenticatedAuthUser?.email) {
            // 非LIFFメール認証済みユーザーのメールアドレスをプレフィル
            sessionConfig.customer_email = authenticatedAuthUser.email.trim()
        } else if (email) {
            // またはフォームで入力されたメールアドレスを利用
            sessionConfig.customer_email = email.trim()
        }

        // line_items の追加
        sessionConfig.line_items = [
            {
                price: targetPriceId,
                quantity: 1,
            },
        ]

        // サブスクリプションの場合は subscription_data にもメタデータを格納
        if (!isPackage) {
            const isSingle = planName.includes('単発') || plan.name?.includes('単発')

            if (isSingle) {
                // 単発プラン（年会費・システム管理料）は入会時に即時決済（1年ごとの自動更新サブスクリプション）
                console.log(`[Stripe Checkout] Single plan detected. Charging annual fee immediately (no trial_end).`)
                sessionConfig.subscription_data = {
                    metadata: {
                        type: 'membership_enrollment',
                        line_user_id: effectiveLineUserId,
                        auth_user_id: authenticatedAuthUser?.id || '',
                        email: authenticatedAuthUser?.email || student?.contact_email || '',
                        membership_type_id: planId,
                        studentId: student?.id || '',
                    },
                }
            } else {
                // 月謝プランの場合は日本時間の翌月1日0:00のUNIXタイムスタンプを算出（初月無料トライアル）
                const now = new Date()
                // サーバーのタイムゾーンに影響されないよう、JST（UTC+9）ベースで計算
                const jstNow = new Date(now.getTime() + (9 * 60 * 60 * 1000))
                let nextYear = jstNow.getUTCFullYear()
                let nextMonth = jstNow.getUTCMonth() + 2; // getUTCMonthは0-11のため、当月は+1、翌月は+2
                if (nextMonth > 12) {
                    nextMonth = 1
                    nextYear += 1
                }
                
                // JSTの翌月1日0:00:00は、UTCでは前日（当月末日）の15:00:00
                const utcNextMonthFirst = Date.UTC(nextYear, nextMonth - 1, 1, 0, 0, 0)
                let jstNextMonthFirstUnix = Math.floor((utcNextMonthFirst - (9 * 60 * 60 * 1000)) / 1000)

                // Stripeの制限「trial_endは少なくとも48時間未来でなければならない」への対応
                // 月末に入会した場合、翌月1日が48時間以内になるためエラーが発生します。
                const nowUnix = Math.floor(Date.now() / 1000)
                const minTrialEnd = nowUnix + (48 * 60 * 60) + 3600 // 48時間 + 1時間の安全バッファ

                if (jstNextMonthFirstUnix < minTrialEnd) {
                    console.log(`[Stripe Checkout] trial_end (${jstNextMonthFirstUnix}) is less than 48 hours away. Shifting to minTrialEnd (${minTrialEnd}).`)
                    jstNextMonthFirstUnix = minTrialEnd
                }

                sessionConfig.subscription_data = {
                    trial_end: jstNextMonthFirstUnix,
                    metadata: {
                        type: 'membership_enrollment',
                        line_user_id: effectiveLineUserId,
                        auth_user_id: authenticatedAuthUser?.id || '',
                        email: authenticatedAuthUser?.email || student?.contact_email || '',
                        membership_type_id: planId,
                        studentId: student?.id || '',
                    },
                }
            }
        }

        console.log(`[Stripe Checkout] Creating session: mode=${sessionConfig.mode}, plan=${planName}, priceId=${targetPriceId}`)
        const session = await stripeClient.checkout.sessions.create(sessionConfig)

        return { success: true, url: session.url }
    } catch (error: any) {
        console.error('Create Enrollment Checkout Session Error:', error)
        return { success: false, error: error.message || '決済画面の作成に失敗しました。' }
    }
}

/**
 * LINEユーザーIDがすでに登録されている（連携済み）生徒情報を取得する
 */
export async function getLinkedStudent(lineUserId: string) {
    const supabase = createAdminClient()
    try {
        if (!lineUserId) return { success: false, isLinked: false }

        const { data: student, error } = await supabase
            .from('students')
            .select('id, contact_email, contact_phone')
            .eq('line_user_id', lineUserId)
            .maybeSingle()

        if (error) {
            console.error('getLinkedStudent error:', error)
            return { success: false, isLinked: false }
        }

        if (student) {
            return {
                success: true,
                isLinked: true,
                studentId: student.id,
                email: student.contact_email || '',
                phone: student.contact_phone || ''
            }
        }

        return { success: true, isLinked: false }
    } catch (err: any) {
        console.error('getLinkedStudent exception:', err)
        return { success: false, isLinked: false }
    }
}
