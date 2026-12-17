export type ExpenseCategory =
    | 'emergency_taxi'
    | 'transit'
    | 'facility_fee'
    | 'parking'
    | 'supplies'
    | 'other'

export type ExpenseStatus = 'pending' | 'approved' | 'rejected'

export interface ExpenseCategoryMeta {
    value: ExpenseCategory
    label: string
    accountTitle: string
    receiptRequired: boolean
    reasonRequired: boolean
    vendorPlaceholder: string
    descriptionPlaceholder: string
}

export const EXPENSE_CATEGORIES: readonly ExpenseCategoryMeta[] = [
    {
        value: 'emergency_taxi',
        label: '緊急タクシー代',
        accountTitle: '旅費交通費',
        receiptRequired: true,
        reasonRequired: true,
        vendorPlaceholder: '例：〇〇交通（〇〇駅→〇〇プール）',
        descriptionPlaceholder: '例：電車遅延のためレッスン開始に間に合わせるための緊急乗車',
    },
    {
        value: 'transit',
        label: '公共交通機関（電車・バス）',
        accountTitle: '旅費交通費',
        receiptRequired: false,
        reasonRequired: false,
        vendorPlaceholder: '例：JR線・〇〇バス（〇〇駅〜〇〇駅 往復）',
        descriptionPlaceholder: '例：〇〇様レッスンに伴う通常外移動・振替移動など',
    },
    {
        value: 'facility_fee',
        label: '施設利用料（実費）',
        accountTitle: '施設利用料',
        receiptRequired: true,
        reasonRequired: false,
        vendorPlaceholder: '例：〇〇市民プール 券売機',
        descriptionPlaceholder: '例：レッスン時の入場料・コース貸切実費など',
    },
    {
        value: 'parking',
        label: '駐車場代',
        accountTitle: '旅費交通費',
        receiptRequired: true,
        reasonRequired: false,
        vendorPlaceholder: '例：〇〇コインパーキング',
        descriptionPlaceholder: '例：〇〇様レッスンに伴う車両駐車料金',
    },
    {
        value: 'supplies',
        label: '備品・消耗品',
        accountTitle: '消耗品費',
        receiptRequired: true,
        reasonRequired: true,
        vendorPlaceholder: '例：〇〇スポーツ用品店',
        descriptionPlaceholder: '例：レッスン用ビート板・ゴーグル等の購入用途',
    },
    {
        value: 'other',
        label: 'その他立替経費',
        accountTitle: '雑費',
        receiptRequired: true,
        reasonRequired: true,
        vendorPlaceholder: '例：支払先店舗・施設名',
        descriptionPlaceholder: '例：業務上の立替理由・詳細をご記入ください',
    },
] as const

export const EXPENSE_STATUS_META: Record<
    ExpenseStatus,
    { label: string; badgeClass: string }
> = {
    pending: {
        label: '承認待ち',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    },
    approved: {
        label: '承認済',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    rejected: {
        label: '差戻し',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    },
}

export function getExpenseCategoryMeta(category: string): ExpenseCategoryMeta {
    return (
        EXPENSE_CATEGORIES.find((c) => c.value === category) ||
        EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]
    )
}

export interface CoachExpenseRecord {
    id: string
    coach_id: string
    lesson_id: string | null
    expense_date: string
    target_month: string
    category: ExpenseCategory
    amount: number
    vendor_name: string
    description: string
    receipt_path: string | null
    receipt_file_name: string | null
    receipt_mime_type: string | null
    invoice_number: string | null
    status: ExpenseStatus
    rejection_reason: string | null
    reviewed_by: string | null
    reviewed_at: string | null
    created_by: string | null
    created_at: string
    updated_at: string
}

export interface ExpenseReimbursementDetail {
    id?: string
    date: string
    categoryLabel: string
    title: string
    vendorName?: string
    amount: number
    source: 'lesson_facility' | 'expense_claim'
}
