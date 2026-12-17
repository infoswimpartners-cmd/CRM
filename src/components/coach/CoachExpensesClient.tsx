'use client'

import { useState, useMemo } from 'react'
import { format } from 'date-fns'
import Link from 'next/link'
import {
    Receipt,
    Plus,
    ShieldCheck,
    FileImage,
    AlertCircle,
    Clock,
    CheckCircle2,
    XCircle,
    Trash2,
    Edit3,
    ExternalLink,
    Loader2,
    ArrowLeft,
    Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import {
    EXPENSE_CATEGORIES,
    EXPENSE_STATUS_META,
    CoachExpenseRecord,
    ExpenseCategory,
    getExpenseCategoryMeta,
} from '@/lib/expense-constants'
import {
    submitCoachExpense,
    resubmitCoachExpense,
    deleteCoachExpense,
    getReceiptSignedUrl,
} from '@/actions/expenses'

interface RecentLessonOption {
    id: string
    lesson_date: string
    location: string
    student_name: string
}

interface CoachExpensesClientProps {
    initialExpenses: CoachExpenseRecord[]
    recentLessons: RecentLessonOption[]
    currentMonth: string
}

export function CoachExpensesClient({
    initialExpenses,
    recentLessons,
    currentMonth,
}: CoachExpensesClientProps) {
    const [expenses, setExpenses] = useState<CoachExpenseRecord[]>(initialExpenses)
    const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all')

    // 申請・再申請ダイアログ状態
    const [formOpen, setFormOpen] = useState(false)
    const [editingExpense, setEditingExpense] = useState<CoachExpenseRecord | null>(null)
    const [submitting, setSubmitting] = useState(false)

    // フォーム入力値
    const todayStr = format(new Date(), 'yyyy-MM-dd')
    const [category, setCategory] = useState<ExpenseCategory>('emergency_taxi')
    const [expenseDate, setExpenseDate] = useState(todayStr)
    const [targetMonth, setTargetMonth] = useState(currentMonth)
    const [amount, setAmount] = useState('')
    const [vendorName, setVendorName] = useState('')
    const [description, setDescription] = useState('')
    const [lessonId, setLessonId] = useState<string>('none')
    const [invoiceNumber, setInvoiceNumber] = useState('')
    const [receiptFile, setReceiptFile] = useState<File | null>(null)
    const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null)

    // 領収書閲覧ダイアログ
    const [viewerOpen, setViewerOpen] = useState(false)
    const [viewerLoading, setViewerLoading] = useState(false)
    const [viewerData, setViewerData] = useState<{
        url: string
        fileName: string
        mimeType: string
    } | null>(null)

    const [deletingId, setDeletingId] = useState<string | null>(null)

    const categoryMeta = useMemo(() => getExpenseCategoryMeta(category), [category])

    // サマリー集計
    const summary = useMemo(() => {
        const thisMonthApproved = expenses
            .filter((e) => e.target_month === currentMonth && e.status === 'approved')
            .reduce((sum, e) => sum + e.amount, 0)
        const pendingList = expenses.filter((e) => e.status === 'pending')
        const rejectedCount = expenses.filter((e) => e.status === 'rejected').length
        return {
            thisMonthApproved,
            pendingCount: pendingList.length,
            pendingAmount: pendingList.reduce((sum, e) => sum + e.amount, 0),
            rejectedCount,
        }
    }, [expenses, currentMonth])

    const filteredExpenses = useMemo(() => {
        if (statusFilter === 'all') return expenses
        return expenses.filter((e) => e.status === statusFilter)
    }, [expenses, statusFilter])

    const openNewModal = () => {
        setEditingExpense(null)
        setCategory('emergency_taxi')
        setExpenseDate(todayStr)
        setTargetMonth(currentMonth)
        setAmount('')
        setVendorName('')
        setDescription('')
        setLessonId('none')
        setInvoiceNumber('')
        setReceiptFile(null)
        setReceiptPreviewUrl(null)
        setFormOpen(true)
    }

    const openEditModal = (exp: CoachExpenseRecord) => {
        setEditingExpense(exp)
        setCategory(exp.category)
        setExpenseDate(exp.expense_date)
        setTargetMonth(exp.target_month)
        setAmount(String(exp.amount))
        setVendorName(exp.vendor_name)
        setDescription(exp.description || '')
        setLessonId(exp.lesson_id || 'none')
        setInvoiceNumber(exp.invoice_number || '')
        setReceiptFile(null)
        setReceiptPreviewUrl(null)
        setFormOpen(true)
    }

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0] || null
        setReceiptFile(file)
        if (receiptPreviewUrl) {
            URL.revokeObjectURL(receiptPreviewUrl)
        }
        if (file && file.type.startsWith('image/')) {
            setReceiptPreviewUrl(URL.createObjectURL(file))
        } else {
            setReceiptPreviewUrl(null)
        }
    }

    const handleDateChange = (val: string) => {
        setExpenseDate(val)
        if (!editingExpense && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
            setTargetMonth(val.slice(0, 7))
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setSubmitting(true)

        try {
            const fd = new FormData()
            fd.append('category', category)
            fd.append('expense_date', expenseDate)
            fd.append('target_month', targetMonth)
            fd.append('amount', amount)
            fd.append('vendor_name', vendorName)
            fd.append('description', description)
            fd.append('lesson_id', lessonId)
            fd.append('invoice_number', invoiceNumber)
            if (receiptFile) {
                fd.append('receipt', receiptFile)
            }

            const res = editingExpense
                ? await resubmitCoachExpense(editingExpense.id, fd)
                : await submitCoachExpense(fd)

            if (!res.success || !res.expense) {
                toast.error(res.error || '送信に失敗しました')
                return
            }

            const updatedExp = res.expense as CoachExpenseRecord
            if (editingExpense) {
                setExpenses((prev) =>
                    prev.map((item) => (item.id === updatedExp.id ? updatedExp : item))
                )
                toast.success('経費申請を修正して再提出しました')
            } else {
                setExpenses((prev) => [updatedExp, ...prev])
                toast.success('立替経費を申請しました')
            }
            setFormOpen(false)
        } catch (err) {
            console.error(err)
            toast.error('通信エラーが発生しました')
        } finally {
            setSubmitting(false)
        }
    }

    const handleDelete = async (id: string) => {
        if (!confirm('この承認待ちの経費申請を取り消しますか？')) return
        setDeletingId(id)
        try {
            const res = await deleteCoachExpense(id)
            if (!res.success) {
                toast.error(res.error || '取り消しに失敗しました')
                return
            }
            setExpenses((prev) => prev.filter((e) => e.id !== id))
            toast.success('申請を取り消しました')
        } finally {
            setDeletingId(null)
        }
    }

    const handleViewReceipt = async (expenseId: string) => {
        setViewerOpen(true)
        setViewerLoading(true)
        setViewerData(null)
        try {
            const res = await getReceiptSignedUrl(expenseId)
            if (!res.success || !res.url) {
                toast.error(res.error || '領収書の表示に失敗しました')
                setViewerOpen(false)
                return
            }
            setViewerData({
                url: res.url,
                fileName: res.fileName || 'receipt',
                mimeType: res.mimeType || 'image/jpeg',
            })
        } catch {
            toast.error('領収書の取得に失敗しました')
            setViewerOpen(false)
        } finally {
            setViewerLoading(false)
        }
    }

    return (
        <div className="max-w-4xl mx-auto space-y-6 pb-10 animate-fade-in-up min-w-0">
            {/* ヘッダー */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <Button variant="outline" size="icon" asChild className="shrink-0">
                        <Link href="/finance" aria-label="支払い通知書一覧へ戻る">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div className="min-w-0 flex-1">
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900 flex items-center gap-2">
                            <Receipt className="h-5 w-5 text-emerald-600 shrink-0" />
                            <span>立替経費精算</span>
                        </h1>
                        <p className="text-xs md:text-sm text-slate-500 mt-0.5">
                            緊急タクシー代や実費立替の申請・領収書提出を行えます
                        </p>
                    </div>
                </div>
                <Button
                    onClick={openNewModal}
                    className="w-full sm:w-auto px-4 sm:px-6 py-3 text-xs sm:text-sm whitespace-nowrap bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
                >
                    <Plus className="h-4 w-4 shrink-0" />
                    <span>新しく経費を申請する</span>
                </Button>
            </div>

            {/* コンプラ・満額返金ガイド */}
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs md:text-sm text-emerald-950 space-y-1 min-w-0 flex-1">
                    <p className="font-bold">立替経費は源泉徴収（10.21%）の対象外・100%満額返金されます</p>
                    <p className="text-emerald-800 leading-relaxed">
                        承認された立替経費は、精算対象月のレッスン報酬振込に「立替経費精算」として合算して振り込まれます。
                        緊急タクシー代や施設入場料は、<strong>領収書の写真</strong>と<strong>理由・区間</strong>を添えて申請してください。
                    </p>
                </div>
            </div>

            {/* サマリーカード */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Card className="bg-white border-slate-200 shadow-xs">
                    <CardContent className="p-4">
                        <p className="text-xs font-medium text-slate-500">今月（{currentMonth}）承認済</p>
                        <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                            ¥{summary.thisMonthApproved.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">次回報酬振込に満額合算</p>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200 shadow-xs">
                    <CardContent className="p-4">
                        <p className="text-xs font-medium text-slate-500">承認待ち</p>
                        <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">
                            {summary.pendingCount}件
                            <span className="text-sm font-medium text-slate-500 ml-2">
                                (¥{summary.pendingAmount.toLocaleString()})
                            </span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">管理者が領収書を確認中</p>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200 shadow-xs">
                    <CardContent className="p-4">
                        <p className="text-xs font-medium text-slate-500">差戻し（要修正）</p>
                        <p className={`text-2xl font-bold mt-1 tabular-nums ${summary.rejectedCount > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                            {summary.rejectedCount}件
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                            {summary.rejectedCount > 0 ? '内容修正して再提出してください' : '対応が必要な申請はありません'}
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* フィルタタブ（スマホ横1行スクロール） */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {[
                    { key: 'all', label: `すべて (${expenses.length})` },
                    { key: 'pending', label: `承認待ち (${summary.pendingCount})` },
                    {
                        key: 'approved',
                        label: `承認済 (${expenses.filter((e) => e.status === 'approved').length})`,
                    },
                    { key: 'rejected', label: `差戻し (${summary.rejectedCount})` },
                ].map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        onClick={() => setStatusFilter(tab.key as 'all' | 'pending' | 'approved' | 'rejected')}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                            statusFilter === tab.key
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* 申請履歴リスト */}
            <Card className="bg-white border-slate-200 shadow-xs overflow-hidden">
                <CardHeader className="pb-3 border-b border-slate-100">
                    <CardTitle className="text-base font-bold text-slate-800">申請履歴</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    {filteredExpenses.length === 0 ? (
                        <div className="p-10 text-center text-slate-400 text-sm">
                            該当する立替経費の申請はありません。
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {filteredExpenses.map((exp) => {
                                const catMeta = getExpenseCategoryMeta(exp.category)
                                const statusMeta = EXPENSE_STATUS_META[exp.status]
                                return (
                                    <div key={exp.id} className="p-4 md:p-5 space-y-3 hover:bg-slate-50/50 transition-colors">
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                            <div className="space-y-1 min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Badge variant="outline" className={`text-[11px] ${statusMeta.badgeClass}`}>
                                                        {exp.status === 'pending' && <Clock className="w-3 h-3 mr-1" />}
                                                        {exp.status === 'approved' && <CheckCircle2 className="w-3 h-3 mr-1" />}
                                                        {exp.status === 'rejected' && <XCircle className="w-3 h-3 mr-1" />}
                                                        {statusMeta.label}
                                                    </Badge>
                                                    <Badge variant="outline" className="text-[11px] bg-slate-50 text-slate-700 border-slate-200">
                                                        {catMeta.label}
                                                    </Badge>
                                                    <span className="text-xs text-slate-500">
                                                        利用日: {exp.expense_date}
                                                    </span>
                                                    <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-50 text-cyan-700 font-medium">
                                                        精算月: {exp.target_month}
                                                    </span>
                                                </div>
                                                <p className="font-bold text-slate-900 text-sm md:text-base break-words">
                                                    {exp.vendor_name}
                                                </p>
                                                {exp.description && (
                                                    <p className="text-xs md:text-sm text-slate-600 break-words">
                                                        {exp.description}
                                                    </p>
                                                )}
                                                {exp.invoice_number && (
                                                    <p className="text-[11px] text-slate-400 font-mono">
                                                        登録番号: {exp.invoice_number}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="sm:text-right shrink-0">
                                                <p className="text-lg md:text-xl font-bold text-slate-900 tabular-nums">
                                                    ¥{exp.amount.toLocaleString()}
                                                </p>
                                                <p className="text-[11px] text-emerald-600 font-medium">
                                                    非課税・源泉対象外
                                                </p>
                                            </div>
                                        </div>

                                        {exp.status === 'rejected' && exp.rejection_reason && (
                                            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start gap-2 text-xs text-rose-800">
                                                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                                <div>
                                                    <span className="font-bold">差戻し理由：</span>
                                                    {exp.rejection_reason}
                                                </div>
                                            </div>
                                        )}

                                        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 pt-1">
                                            {exp.receipt_path && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => handleViewReceipt(exp.id)}
                                                    className="gap-1.5 text-xs whitespace-nowrap"
                                                >
                                                    <FileImage className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
                                                    <span>領収書を確認</span>
                                                </Button>
                                            )}
                                            {(exp.status === 'pending' || exp.status === 'rejected') && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => openEditModal(exp)}
                                                    className="gap-1.5 text-xs whitespace-nowrap border-amber-200 text-amber-700 hover:bg-amber-50"
                                                >
                                                    <Edit3 className="h-3.5 w-3.5 shrink-0" />
                                                    <span>{exp.status === 'rejected' ? '修正して再申請' : '内容を編集'}</span>
                                                </Button>
                                            )}
                                            {exp.status === 'pending' && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    disabled={deletingId === exp.id}
                                                    onClick={() => handleDelete(exp.id)}
                                                    className="gap-1.5 text-xs whitespace-nowrap text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                                >
                                                    {deletingId === exp.id ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                                                    ) : (
                                                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                                                    )}
                                                    <span>申請を取り消す</span>
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* 申請・修正モーダル */}
            <Dialog open={formOpen} onOpenChange={setFormOpen}>
                <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {editingExpense ? '立替経費の修正・再申請' : '立替経費の申請'}
                        </DialogTitle>
                        <DialogDescription>
                            領収書（レシート・GOアプリ電子領収書等）全体が鮮明に写るように添付してください。
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label>経費カテゴリ <span className="text-rose-500">*</span></Label>
                            <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory)}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {EXPENSE_CATEGORIES.map((c) => (
                                        <SelectItem key={c.value} value={c.value}>
                                            {c.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="expense_date">利用日 <span className="text-rose-500">*</span></Label>
                                <Input
                                    id="expense_date"
                                    type="date"
                                    required
                                    value={expenseDate}
                                    onChange={(e) => handleDateChange(e.target.value)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="target_month">精算希望月 <span className="text-rose-500">*</span></Label>
                                <Input
                                    id="target_month"
                                    type="month"
                                    required
                                    value={targetMonth}
                                    onChange={(e) => setTargetMonth(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="amount">立替金額（税込実費・円） <span className="text-rose-500">*</span></Label>
                            <Input
                                id="amount"
                                type="number"
                                min={1}
                                max={1000000}
                                required
                                placeholder="例：3200"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="vendor_name">支払先・区間 <span className="text-rose-500">*</span></Label>
                            <Input
                                id="vendor_name"
                                type="text"
                                required
                                placeholder={categoryMeta.vendorPlaceholder}
                                value={vendorName}
                                onChange={(e) => setVendorName(e.target.value)}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="description">
                                利用理由・詳細{' '}
                                {categoryMeta.reasonRequired ? (
                                    <span className="text-rose-500">*（必須）</span>
                                ) : (
                                    <span className="text-slate-400 text-xs">（任意）</span>
                                )}
                            </Label>
                            <Textarea
                                id="description"
                                rows={3}
                                required={categoryMeta.reasonRequired}
                                placeholder={categoryMeta.descriptionPlaceholder}
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                            />
                        </div>

                        {recentLessons.length > 0 && (
                            <div className="space-y-1.5">
                                <Label>関連レッスン（任意）</Label>
                                <Select value={lessonId} onValueChange={setLessonId}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="紐づけるレッスンを選択（任意）" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">指定なし</SelectItem>
                                        {recentLessons.map((l) => (
                                            <SelectItem key={l.id} value={l.id}>
                                                {l.lesson_date.slice(0, 10)} / {l.student_name}様（{l.location || '施設未指定'}）
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="receipt">
                                領収書・レシート画像またはPDF{' '}
                                {categoryMeta.receiptRequired && !editingExpense?.receipt_path ? (
                                    <span className="text-rose-500">*（必須）</span>
                                ) : (
                                    <span className="text-slate-400 text-xs">
                                        {editingExpense?.receipt_path ? '（差し替える場合のみ選択）' : '（任意）'}
                                    </span>
                                )}
                            </Label>
                            <label
                                htmlFor="receipt"
                                className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl p-4 cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors text-center"
                            >
                                <Upload className="h-5 w-5 text-slate-400 mb-1.5" />
                                <span className="text-xs font-medium text-slate-700">
                                    {receiptFile ? receiptFile.name : 'ここをタップして写真・PDFを選択'}
                                </span>
                                <span className="text-[11px] text-slate-400 mt-0.5">
                                    JPEG / PNG / WebP / HEIC / PDF（最大10MB）
                                </span>
                                <input
                                    id="receipt"
                                    type="file"
                                    accept="image/*,application/pdf"
                                    className="hidden"
                                    onChange={handleFileChange}
                                />
                            </label>
                            {receiptPreviewUrl && (
                                <div className="mt-2 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 max-h-48 flex items-center justify-center">
                                    <img
                                        src={receiptPreviewUrl}
                                        alt="領収書プレビュー"
                                        className="max-h-48 object-contain"
                                    />
                                </div>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="invoice_number">
                                適格請求書登録番号 <span className="text-slate-400 text-xs">（任意・領収書に記載がある場合）</span>
                            </Label>
                            <Input
                                id="invoice_number"
                                type="text"
                                placeholder="例：T1234567890123"
                                value={invoiceNumber}
                                onChange={(e) => setInvoiceNumber(e.target.value)}
                            />
                        </div>

                        <DialogFooter className="grid grid-cols-1 sm:flex sm:flex-row gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setFormOpen(false)}
                                disabled={submitting}
                            >
                                キャンセル
                            </Button>
                            <Button
                                type="submit"
                                disabled={submitting}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 whitespace-nowrap"
                            >
                                {submitting && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                                <span>{editingExpense ? '修正して再申請する' : '申請を送信する'}</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* 領収書ビューアモーダル */}
            <Dialog open={viewerOpen} onOpenChange={setViewerOpen}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>領収書プレビュー</DialogTitle>
                        <DialogDescription>
                            {viewerData?.fileName || '読み込み中...'}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="min-h-[240px] flex items-center justify-center bg-slate-50 rounded-xl border border-slate-200 p-4">
                        {viewerLoading ? (
                            <div className="flex flex-col items-center gap-2 text-slate-500 text-sm">
                                <Loader2 className="h-6 w-6 animate-spin" />
                                <span>領収書を読み込み中...</span>
                            </div>
                        ) : viewerData ? (
                            viewerData.mimeType === 'application/pdf' ? (
                                <div className="text-center space-y-3">
                                    <p className="text-sm text-slate-600">PDF形式の領収書です。</p>
                                    <Button asChild variant="outline" className="gap-2">
                                        <a href={viewerData.url} target="_blank" rel="noopener noreferrer">
                                            <ExternalLink className="h-4 w-4" />
                                            新しいタブでPDFを開く
                                        </a>
                                    </Button>
                                </div>
                            ) : (
                                <img
                                    src={viewerData.url}
                                    alt="領収書"
                                    className="max-h-[65vh] w-auto object-contain rounded"
                                />
                            )
                        ) : null}
                    </div>
                    <DialogFooter>
                        {viewerData && (
                            <Button asChild variant="outline" className="gap-2">
                                <a href={viewerData.url} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-4 w-4" />
                                    別タブで拡大表示
                                </a>
                            </Button>
                        )}
                        <Button onClick={() => setViewerOpen(false)}>閉じる</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
