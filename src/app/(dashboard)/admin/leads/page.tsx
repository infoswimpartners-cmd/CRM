'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChevronLeft, Send, MapPin, AlertCircle, Plus, Trash2, CheckCircle, CreditCard, Copy, ExternalLink, Loader2, UserCheck, ChevronsUpDown, Check, Search, X, MessageCircle, CalendarCheck } from 'lucide-react'
import Link from 'next/link'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { toast } from 'sonner'
import { 
    sendLeadNotificationAction,
    createWebhookAction,
    deleteWebhookAction,
    toggleWebhookAction,
    getLeadNotificationTemplateAction,
    saveLeadNotificationTemplateAction,
    getLeadAssignedNotificationTemplateAction,
    saveLeadAssignedNotificationTemplateAction,
    getLeadAssignedAdditionalWebhookTemplateAction,
    saveLeadAssignedAdditionalWebhookTemplateAction,
    getLeadAssignedCoachNotificationTemplateAction,
    saveLeadAssignedCoachNotificationTemplateAction,
    getLeadAssignedWebhookUrlAction,
    saveLeadAssignedWebhookUrlAction,
    getDisplaySettingsAction,
    saveDisplaySettingsAction,
    getLineConfigAction,
    saveLineConfigAction,
    completeLeadManuallyAction,
    createLeadManuallyAction,
    updateLeadAction,
    cancelLeadAssignmentAction,
    adminAssignLeadAction,
    adminAssignCoachForConsultationAction,
    adminFinalizeConsultedLeadAction,
    adminApproveConsultationClaimAction,
    getPendingConsultationClaimsAction,
    getLeadWebhookMappingsAction,
    getOrCreateTrialPaymentUrlAction,
    approveAndDispatchLeadAction,
    getLeadApprovalWebhookConfigAction,
    saveLeadApprovalWebhookConfigAction,
    testSendLeadApprovalMessageAction,
    getLeadNotificationSummariesAction,
    type LeadNotificationSummaryItem,
} from '@/actions/leads'
import { suggestCandidateLocations } from '@/lib/location-matcher'
import {
    isPlaceholderLocation,
    parseCandidateLocations,
} from '@/lib/lead-location-proposal'
import {
    LEAD_CONSULTATION_STATUS,
    isUndecidedScheduleLead,
} from '@/lib/lead-schedule-proposal'
import { getAdminLeadProposalsAction } from '@/actions/lead-proposals'
import {
    LeadProposalsDialog,
    OpenProposalBroadcastDialog,
    ProposalAutomationSettingsCard,
    type AdminProposalRow,
} from '@/components/admin/LeadProposalsPanel'
import { LeadAreaFilterBar } from '@/components/leads/LeadAreaFilterBar'
import {
    AdminLeadsDesktopTable,
    type AdminLeadRecord,
    type PendingConsultationClaimItem,
} from '@/components/admin/leads/AdminLeadsDesktopTable'
import { AdminLeadsMobileCard } from '@/components/admin/leads/AdminLeadsMobileCard'
import {
    OSAKA_SUB_AREA_ORDER,
    countLeadsByRegion,
    countOsakaSubAreas,
    filterLeadsByRegion,
    type LeadAreaInput,
    type LeadRegionKey,
    type OsakaSubAreaKey,
} from '@/lib/lead-area-grouping'
import { PreDispatchLocationDialog } from '@/components/admin/PreDispatchLocationDialog'
import { CancelLeadAssignmentDialog } from '@/components/admin/CancelLeadAssignmentDialog'
import {
    LessonDurationMinutes,
    isNinetyMinuteLead,
    applyLeadDurationTag,
    parseLeadDateTime,
    hasConfirmedTimeRange,
    START_HOUR_OPTIONS,
    START_MINUTE_OPTIONS,
    getInitialStartTime,
    buildConfirmedDateTime,
    minutesToTime,
} from '@/lib/lead-datetime'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
    DialogFooter,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

const itemLabels: Record<string, string> = {
    name: '氏名',
    full_name_kana: 'フリガナ',
    gender: '性別',
    age: '年齢',
    email: 'メールアドレス',
    phone: '電話番号',
    area: '希望エリア/最寄駅',
    lesson_location: 'レッスン予定場所',
    frequency: '希望頻度',
    available_times: '可能な曜日・時間帯',
    skill_level: '泳力レベル・目標',
    notes: 'その他要望・メモ',
    datetime: '希望日時',
    second_student: '2人目の顧客情報'
}
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command"

type Lead = AdminLeadRecord

/** キーワード検索用のテキスト正規化（NFKC＋小文字化） */
function normalizeSearchText(raw: string | null | undefined): string {
    if (!raw) return ''
    return raw.normalize('NFKC').toLowerCase().trim()
}

function calculateAge(birthDateString: string | null | undefined): number | null {
    if (!birthDateString) return null
    const birthDate = new Date(birthDateString)
    if (isNaN(birthDate.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const m = today.getMonth() - birthDate.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--
    }
    return age
}

interface Facility {
    id: string
    name: string
    facility_fee?: number | null
    is_facility_fee_applied?: boolean | null
}

interface Webhook {
    id: string
    space_name: string
    webhook_url: string
    active: boolean
    created_at: string
}

interface Student {
    id: string
    full_name: string
    full_name_kana: string | null
    birth_date: string | null
    gender: string | null
    contact_email: string | null
    contact_phone: string | null
    line_user_id: string | null
    second_student_name: string | null
    second_student_name_kana: string | null
    second_student_birth_date: string | null
    second_student_gender: string | null
}

function AdminLeadsContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [leads, setLeads] = useState<Lead[]>([])
    const [facilities, setFacilities] = useState<Facility[]>([])
    const [webhooks, setWebhooks] = useState<Webhook[]>([])
    const [loading, setLoading] = useState(true)
    const [coaches, setCoaches] = useState<any[]>([])
    const [statusFilter, setStatusFilter] = useState<'unassigned' | 'assigned' | 'all'>('unassigned')
    // キーワード検索・エリア絞り込み・ディープリンクハイライト用の状態
    const [searchQuery, setSearchQuery] = useState('')
    const [regionFilter, setRegionFilter] = useState<'all' | LeadRegionKey>('all')
    const [osakaSubFilter, setOsakaSubFilter] = useState<'all' | OsakaSubAreaKey>('all')
    const [highlightedLeadId, setHighlightedLeadId] = useState<string | null>(null)
    const lastHandledQueryRef = useRef<string | null>(null)
    const lastHandledModalQueryRef = useRef<string | null>(null)

    // 各リードごとの設定状態
    const [selectedLocations, setSelectedLocations] = useState<Record<string, string>>({})
    const [selectedWebhooks, setSelectedWebhooks] = useState<Record<string, string[]>>({})
    const [sendingStates, setSendingStates] = useState<Record<string, boolean>>({})
    const [completingStates, setCompletingStates] = useState<Record<string, boolean>>({})
    const [cancelingStates, setCancelingStates] = useState<Record<string, boolean>>({})
    const [copyingPaymentUrl, setCopyingPaymentUrl] = useState<Record<string, boolean>>({})
    const [modalPaymentLink, setModalPaymentLink] = useState<string>('')
    const [loadingModalPaymentLink, setLoadingModalPaymentLink] = useState<boolean>(false)

    // 新規Webhook追加用フォームのステート
    const [newSpaceName, setNewSpaceName] = useState('')
    const [newWebhookUrl, setNewWebhookUrl] = useState('')
    const [creatingWebhook, setCreatingWebhook] = useState(false)

    // 事務局 承認確認通知先Webhookのステート
    const [approvalWebhookId, setApprovalWebhookId] = useState<string>('')
    const [savingApprovalWebhook, setSavingApprovalWebhook] = useState(false)
    const [testingApprovalWebhook, setTestingApprovalWebhook] = useState(false)

    // ポップオーバーの開閉制御
    const [openPopoverId, setOpenPopoverId] = useState<string | null>(null)
    const [openWebhookPopoverId, setOpenWebhookPopoverId] = useState<string | null>(null)

    // テンプレート設定のステート
    const [notificationTemplate, setNotificationTemplate] = useState('')
    const [savingTemplate, setSavingTemplate] = useState(false)
    const [assignedNotificationTemplate, setAssignedNotificationTemplate] = useState('')
    const [savingAssignedTemplate, setSavingAssignedTemplate] = useState(false)
    const [assignedCoachNotificationTemplate, setAssignedCoachNotificationTemplate] = useState('')
    const [savingAssignedCoachTemplate, setSavingAssignedCoachTemplate] = useState(false)
    const [assignedWebhookUrl, setAssignedWebhookUrl] = useState('')
    const [savingAssignedWebhookUrl, setSavingAssignedWebhookUrl] = useState(false)
    const [assignedAdditionalTemplate, setAssignedAdditionalTemplate] = useState('')
    const [savingAssignedAdditionalTemplate, setSavingAssignedAdditionalTemplate] = useState(false)

    // 表示設定のステート
    const [displaySettings, setDisplaySettings] = useState<Record<string, string>>({})
    const [savingSettings, setSavingSettings] = useState(false)

    // LINE通知設定のステート
    const [hasLineEnvToken, setHasLineEnvToken] = useState(false)
    const [lineTemplate, setLineTemplate] = useState('')
    const [linePaymentTemplate, setLinePaymentTemplate] = useState('')
    const [savingLineConfig, setSavingLineConfig] = useState(false)

    // 新規手動案件作成用のステート
    const [students, setStudents] = useState<Student[]>([])
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
    const [creatingLead, setCreatingLead] = useState(false)

    // 管理者直接アサイン用のステート
    const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false)
    const [assigningLead, setAssigningLead] = useState<Lead | null>(null)
    const [assignMode, setAssignMode] = useState<'confirmed' | 'consultation'>('confirmed')
    const [assignConsultationNote, setAssignConsultationNote] = useState('')
    const [assignTargetCoachId, setAssignTargetCoachId] = useState('')
    const [assignConfirmedDate, setAssignConfirmedDate] = useState('')
    const [assignDatePart, setAssignDatePart] = useState('')
    const [assignStartHour, setAssignStartHour] = useState<number>(10)
    const [assignStartMinute, setAssignStartMinute] = useState<number>(0)
    const [approvalDurations, setApprovalDurations] = useState<Record<string, LessonDurationMinutes>>({})
    const [assignConfirmedLocation, setAssignConfirmedLocation] = useState('')
    const [assignSplitIndividual, setAssignSplitIndividual] = useState(true)
    const [isAssigning, setIsAssigning] = useState(false)
    const [assignCoachSearchOpen, setAssignCoachSearchOpen] = useState(false)
    const [assignLocationSearchOpen, setAssignLocationSearchOpen] = useState(false)

    // 日程逆提案管理モーダル・全コーチ募集モーダル・集計用のステート
    const [allLeadProposals, setAllLeadProposals] = useState<AdminProposalRow[]>([])
    const [proposalDialogLead, setProposalDialogLead] = useState<Lead | null>(null)
    const [isProposalDialogOpen, setIsProposalDialogOpen] = useState(false)
    const [broadcastDialogLead, setBroadcastDialogLead] = useState<Lead | null>(null)
    const [isBroadcastDialogOpen, setIsBroadcastDialogOpen] = useState(false)

    // 案件通知前の場所確認・選択モーダル＆アサイン解除モーダル＆コーチ通知履歴サマリーのステート
    const [preDispatchDialogLead, setPreDispatchDialogLead] = useState<Lead | null>(null)
    const [preDispatchDialogMode, setPreDispatchDialogMode] = useState<'dispatch' | 'save_only'>('dispatch')
    const [isPreDispatchDialogOpen, setIsPreDispatchDialogOpen] = useState(false)
    const [cancelDialogLead, setCancelDialogLead] = useState<Lead | null>(null)
    const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false)
    const [leadNotificationSummaries, setLeadNotificationSummaries] = useState<
        Record<string, LeadNotificationSummaryItem[]>
    >({})
    const [pendingConsultationClaims, setPendingConsultationClaims] = useState<
        Record<string, PendingConsultationClaimItem[]>
    >({})
    const [approvingClaimStates, setApprovingClaimStates] = useState<Record<string, boolean>>({})
    const [editFacilitySearchOpen, setEditFacilitySearchOpen] = useState(false)

    // 案件編集用のステート
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
    const [editingLeadId, setEditingLeadId] = useState<string | null>(null)
    const [updatingLead, setUpdatingLead] = useState(false)
    const [editFormName, setEditFormName] = useState('')
    const [editFormFullNameKana, setEditFormFullNameKana] = useState('')
    const [editFormGender, setEditFormGender] = useState('')
    const [editFormBirthDate, setEditFormBirthDate] = useState('')
    const [editFormEmail, setEditFormEmail] = useState('')
    const [editFormPhone, setEditFormPhone] = useState('')
    const [editFormLineUserId, setEditFormLineUserId] = useState('')
    const [editFormArea, setEditFormArea] = useState('')
    const [editFormLessonLocation, setEditFormLessonLocation] = useState('')
    const [editFormDatetime1, setEditFormDatetime1] = useState('')
    const [editFormDatetime2, setEditFormDatetime2] = useState('')
    const [editFormDatetime3, setEditFormDatetime3] = useState('')
    const [editFormAvailableTimes, setEditFormAvailableTimes] = useState('')
    const [editFormFrequency, setEditFormFrequency] = useState('')
    const [editFormSkillLevel, setEditFormSkillLevel] = useState('')
    const [editFormNotes, setEditFormNotes] = useState('')
    const [editFormSecondStudentName, setEditFormSecondStudentName] = useState('')
    const [editFormSecondStudentKana, setEditFormSecondStudentKana] = useState('')
    const [editFormSecondStudentGender, setEditFormSecondStudentGender] = useState('')
    const [editFormSecondStudentBirthDate, setEditFormSecondStudentBirthDate] = useState('')
    const [editFormSendCustomerNotification, setEditFormSendCustomerNotification] = useState(true)
    const [editFormIs90Min, setEditFormIs90Min] = useState(false)
    const [editFormStatus, setEditFormStatus] = useState('')
    const [studentSearchOpen, setStudentSearchOpen] = useState(false)
    const [studentSearchQuery, setStudentSearchQuery] = useState('')
    const [facilitySearchOpen, setFacilitySearchOpen] = useState(false)

    const [formStudentId, setFormStudentId] = useState<string>('')
    const [formName, setFormName] = useState('')
    const [formFullNameKana, setFormFullNameKana] = useState('')
    const [formGender, setFormGender] = useState('')
    const [formBirthDate, setFormBirthDate] = useState('')
    const [formEmail, setFormEmail] = useState('')
    const [formPhone, setFormPhone] = useState('')
    const [formLineUserId, setFormLineUserId] = useState('')
    const [formArea, setFormArea] = useState('')
    const [formLessonLocation, setFormLessonLocation] = useState('')
    const [formDatetime1, setFormDatetime1] = useState('')
    const [formDatetime2, setFormDatetime2] = useState('')
    const [formDatetime3, setFormDatetime3] = useState('')
    const [formAvailableTimes, setFormAvailableTimes] = useState('')
    const [formFrequency, setFormFrequency] = useState('')
    const [formSkillLevel, setFormSkillLevel] = useState('')
    const [formNotes, setFormNotes] = useState('')
    
    // 2人目情報
    const [formSecondStudentName, setFormSecondStudentName] = useState('')
    const [formSecondStudentKana, setFormSecondStudentKana] = useState('')
    const [formSecondStudentGender, setFormSecondStudentGender] = useState('')
    const [formSecondStudentBirthDate, setFormSecondStudentBirthDate] = useState('')
    const [formSendCustomerNotification, setFormSendCustomerNotification] = useState(true)

    const supabase = createClient()

    useEffect(() => {
        fetchData()
    }, [])

    const idParam = searchParams.get('id')
    const searchParam = searchParams.get('search')
    const adjustLeadParam = searchParams.get('adjust_lead')
    const proposalLeadParam = searchParams.get('proposal_lead')
    const proposeBroadcastParam = searchParams.get('propose_broadcast')

    // ディープリンク（?id=, ?search=, ?adjust_lead=, ?proposal_lead=, ?propose_broadcast=）時の絞り込み解除・検索・ハイライト同期
    useEffect(() => {
        const queryKey = `${idParam || ''}|${searchParam || ''}|${adjustLeadParam || ''}|${proposalLeadParam || ''}|${proposeBroadcastParam || ''}`
        if (queryKey === '||||') return
        if (lastHandledQueryRef.current === queryKey) return
        lastHandledQueryRef.current = queryKey

        // エリア絞り込みにより対象案件が隠れるのを防ぐため常にリセット
        setRegionFilter('all')
        setOsakaSubFilter('all')

        if (searchParam !== null && searchParam !== '') {
            setSearchQuery(searchParam)
            setStatusFilter('all')
        } else if (idParam) {
            setSearchQuery('')
        }

        if (idParam) {
            setStatusFilter('all')
            setHighlightedLeadId(idParam)
        }
    }, [idParam, searchParam, adjustLeadParam, proposalLeadParam, proposeBroadcastParam])

    // ハイライト対象の行またはカードへスクロールし、一定時間後に強調表示を解除する
    useEffect(() => {
        if (!highlightedLeadId || loading) return
        const scrollTimer = window.setTimeout(() => {
            const isDesktop = window.innerWidth >= 768
            const targetId = isDesktop
                ? `admin-lead-row-${highlightedLeadId}`
                : `admin-lead-card-${highlightedLeadId}`
            const targetEl = document.getElementById(targetId)
            if (targetEl) {
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
        }, 150)

        const clearTimer = window.setTimeout(() => {
            setHighlightedLeadId(null)
        }, 4000)

        return () => {
            window.clearTimeout(scrollTimer)
            window.clearTimeout(clearTimer)
        }
    }, [highlightedLeadId, loading])

    // Google Chatからの調整リンク（?adjust_lead=xxx）・提案確認リンク（?proposal_lead=xxx）・全コーチ募集リンク（?propose_broadcast=xxx）で自動的にモーダルを開く
    useEffect(() => {
        if (leads.length === 0) return
        const modalKey = `${adjustLeadParam || ''}|${proposalLeadParam || ''}|${proposeBroadcastParam || ''}`
        if (modalKey === '||') return
        if (lastHandledModalQueryRef.current === modalKey) return

        if (adjustLeadParam) {
            const targetLead = leads.find((l) => l.id === adjustLeadParam)
            if (targetLead && !isEditDialogOpen && !editingLeadId) {
                lastHandledModalQueryRef.current = modalKey
                setRegionFilter('all')
                setOsakaSubFilter('all')
                handleOpenEditDialog(targetLead)
                router.replace('/admin/leads', { scroll: false })
            }
        } else if (proposalLeadParam) {
            const targetLead = leads.find((l) => l.id === proposalLeadParam)
            if (targetLead && !isProposalDialogOpen) {
                lastHandledModalQueryRef.current = modalKey
                setRegionFilter('all')
                setOsakaSubFilter('all')
                setProposalDialogLead(targetLead)
                setIsProposalDialogOpen(true)
                router.replace('/admin/leads', { scroll: false })
            }
        } else if (proposeBroadcastParam) {
            const targetLead = leads.find((l) => l.id === proposeBroadcastParam)
            if (targetLead && !isBroadcastDialogOpen) {
                lastHandledModalQueryRef.current = modalKey
                setRegionFilter('all')
                setOsakaSubFilter('all')
                setBroadcastDialogLead(targetLead)
                setIsBroadcastDialogOpen(true)
                router.replace('/admin/leads', { scroll: false })
            }
        }
    }, [
        leads,
        adjustLeadParam,
        proposalLeadParam,
        proposeBroadcastParam,
        isEditDialogOpen,
        editingLeadId,
        isProposalDialogOpen,
        isBroadcastDialogOpen,
        router,
    ])

    const handleSelectStudent = (studentId: string) => {
        const student = students.find(s => s.id === studentId)
        if (!student) return

        const normalizeGender = (g: string | null | undefined): string => {
            if (!g) return ''
            if (g.includes('男')) return '男'
            if (g.includes('女')) return '女'
            return 'その他'
        }

        setFormStudentId(student.id)
        setFormName(student.full_name || '')
        setFormFullNameKana(student.full_name_kana || '')
        setFormGender(normalizeGender(student.gender))
        setFormBirthDate(student.birth_date || '')
        setFormEmail(student.contact_email || '')
        setFormPhone(student.contact_phone || '')
        setFormLineUserId(student.line_user_id || '')
        setFormSecondStudentName(student.second_student_name || '')
        setFormSecondStudentKana(student.second_student_name_kana || '')
        setFormSecondStudentGender(normalizeGender(student.second_student_gender))
        setFormSecondStudentBirthDate(student.second_student_birth_date || '')
        
        setStudentSearchOpen(false)
        setStudentSearchQuery(student.full_name || '')
    }

    const resetForm = () => {
        setFormStudentId('')
        setFormName('')
        setFormFullNameKana('')
        setFormGender('')
        setFormBirthDate('')
        setFormEmail('')
        setFormPhone('')
        setFormLineUserId('')
        setFormArea('')
        setFormLessonLocation('')
        setFormDatetime1('')
        setFormDatetime2('')
        setFormDatetime3('')
        setFormAvailableTimes('')
        setFormFrequency('')
        setFormSkillLevel('')
        setFormNotes('')
        setFormSecondStudentName('')
        setFormSecondStudentKana('')
        setFormSecondStudentGender('')
        setFormSecondStudentBirthDate('')
        setFormSendCustomerNotification(true)
        setStudentSearchQuery('')
    }

    const formatJapaneseDate = (dateStr: string) => {
        if (!dateStr) return ''
        const date = new Date(dateStr)
        if (isNaN(date.getTime())) return ''
        const weekdays = ['日', '月', '火', '水', '木', '金', '土']
        const m = date.getMonth() + 1
        const d = date.getDate()
        const w = weekdays[date.getDay()]
        return `${m}月${d}日(${w})`
    }

    const appendToDatetime = (num: 1 | 2 | 3, text: string) => {
        if (num === 1) setFormDatetime1(prev => (prev ? prev + ' ' : '') + text)
        if (num === 2) setFormDatetime2(prev => (prev ? prev + ' ' : '') + text)
        if (num === 3) setFormDatetime3(prev => (prev ? prev + ' ' : '') + text)
    }

    const appendToAvailableTimes = (text: string) => {
        setFormAvailableTimes(prev => (prev ? prev + ', ' : '') + text)
    }

    const handleCreateLead = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!formName.trim()) {
            toast.error('名前を入力してください')
            return
        }

        setCreatingLead(true)
        try {
            const res = await createLeadManuallyAction({
                name: formName.trim(),
                full_name_kana: formFullNameKana.trim() || null,
                gender: formGender || null,
                birth_date: formBirthDate || null,
                email: formEmail.trim() || null,
                phone: formPhone.trim() || null,
                line_user_id: formLineUserId.trim() || null,
                area: formArea.trim() || null,
                lesson_location: formLessonLocation.trim() || null,
                datetime1: formDatetime1.trim() || null,
                datetime2: formDatetime2.trim() || null,
                datetime3: formDatetime3.trim() || null,
                available_times: formAvailableTimes.trim() || null,
                frequency: formFrequency.trim() || null,
                skill_level: formSkillLevel.trim() || null,
                notes: formNotes.trim() || null,
                second_student_name: formSecondStudentName.trim() || null,
                second_student_kana: formSecondStudentKana.trim() || null,
                second_student_gender: formSecondStudentGender || null,
                second_student_birth_date: formSecondStudentBirthDate || null,
                send_customer_notification: formSendCustomerNotification,
            })

            if (res.success) {
                toast.success('案件（リード）を手動作成しました')
                setIsCreateDialogOpen(false)
                resetForm()
                await fetchData()
            } else {
                toast.error(res.error || '作成に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setCreatingLead(false)
        }
    }

    const handleCopyPaymentUrl = async (leadId: string) => {
        setCopyingPaymentUrl(prev => ({ ...prev, [leadId]: true }))
        try {
            const res = await getOrCreateTrialPaymentUrlAction(leadId)
            if (res.success && res.paymentLink) {
                await navigator.clipboard.writeText(res.paymentLink)
                toast.success('💳 体験料決済URLをコピーしました！', {
                    description: `${res.studentName || 'お客様'}様 (${res.amount ? res.amount.toLocaleString() + '円' : ''})\n${res.paymentLink}`
                })
            } else {
                toast.error(res.error || '決済URLの取得・発行に失敗しました')
            }
        } catch (err: any) {
            console.error('Failed to copy payment URL:', err)
            toast.error('決済URLのコピーに失敗しました')
        } finally {
            setCopyingPaymentUrl(prev => ({ ...prev, [leadId]: false }))
        }
    }

    const handleOpenEditDialog = (lead: any) => {
        setEditingLeadId(lead.id)
        setEditFormName(lead.name || '')
        setEditFormFullNameKana(lead.full_name_kana || '')
        setEditFormGender(lead.gender || '')
        setEditFormBirthDate(lead.birth_date || '')
        setEditFormEmail(lead.email || '')
        setEditFormPhone(lead.phone || '')
        setEditFormLineUserId(lead.line_user_id || '')
        setEditFormArea(lead.area || '')
        setEditFormLessonLocation(lead.lesson_location || '')
        setEditFormDatetime1(lead.datetime1 || '')
        setEditFormDatetime2(lead.datetime2 || '')
        setEditFormDatetime3(lead.datetime3 || '')
        setEditFormAvailableTimes(lead.available_times || '')
        setEditFormFrequency(lead.frequency || '')
        setEditFormSkillLevel(lead.skill_level || '')
        setEditFormNotes(lead.notes || '')
        setEditFormSecondStudentName(lead.second_student_name || '')
        setEditFormSecondStudentKana(lead.second_student_kana || '')
        setEditFormSecondStudentGender(lead.second_student_gender || '')
        setEditFormSecondStudentBirthDate(lead.second_student_birth_date || '')
        setEditFormSendCustomerNotification(lead.send_customer_notification !== false)
        setEditFormIs90Min(isNinetyMinuteLead(lead.notes))
        setEditFormStatus(lead.status || '')

        // アサイン済みリードの場合、決済URLを非同期取得
        if (lead.assigned_coach_id || lead.status === '体験確定') {
            setLoadingModalPaymentLink(true)
            getOrCreateTrialPaymentUrlAction(lead.id).then(res => {
                if (res.success && res.paymentLink) {
                    setModalPaymentLink(res.paymentLink)
                } else {
                    setModalPaymentLink('')
                }
            }).catch(() => {
                setModalPaymentLink('')
            }).finally(() => {
                setLoadingModalPaymentLink(false)
            })
        } else {
            setModalPaymentLink('')
        }

        setIsEditDialogOpen(true)
    }

    const resetEditForm = () => {
        setEditingLeadId(null)
        setEditFormName('')
        setEditFormFullNameKana('')
        setEditFormGender('')
        setEditFormBirthDate('')
        setEditFormEmail('')
        setEditFormPhone('')
        setEditFormLineUserId('')
        setEditFormArea('')
        setEditFormLessonLocation('')
        setEditFormDatetime1('')
        setEditFormDatetime2('')
        setEditFormDatetime3('')
        setEditFormAvailableTimes('')
        setEditFormFrequency('')
        setEditFormSkillLevel('')
        setEditFormNotes('')
        setEditFormSecondStudentName('')
        setEditFormSecondStudentKana('')
        setEditFormSecondStudentGender('')
        setEditFormSecondStudentBirthDate('')
        setEditFormSendCustomerNotification(true)
        setEditFormIs90Min(false)
        setEditFormStatus('')
    }

    const handleUpdateLead = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingLeadId) return
        if (!editFormName.trim()) {
            toast.error('名前を入力してください')
            return
        }

        setUpdatingLead(true)
        try {
            const res = await updateLeadAction(editingLeadId, {
                name: editFormName.trim(),
                full_name_kana: editFormFullNameKana.trim() || null,
                gender: editFormGender || null,
                birth_date: editFormBirthDate || null,
                email: editFormEmail.trim() || null,
                phone: editFormPhone.trim() || null,
                line_user_id: editFormLineUserId.trim() || null,
                area: editFormArea.trim() || null,
                lesson_location: editFormLessonLocation.trim() || null,
                datetime1: editFormDatetime1.trim() || null,
                datetime2: editFormDatetime2.trim() || null,
                datetime3: editFormDatetime3.trim() || null,
                available_times: editFormAvailableTimes.trim() || null,
                frequency: editFormFrequency.trim() || null,
                skill_level: editFormSkillLevel.trim() || null,
                notes: applyLeadDurationTag(editFormNotes.trim() || null, editFormIs90Min ? 90 : 60),
                second_student_name: editFormSecondStudentName.trim() || null,
                second_student_kana: editFormSecondStudentKana.trim() || null,
                second_student_gender: editFormSecondStudentGender || null,
                second_student_birth_date: editFormSecondStudentBirthDate || null,
                send_customer_notification: editFormSendCustomerNotification,
                status: editFormStatus || null,
            })

            if (res.success) {
                toast.success('案件（リード）を更新しました')
                setIsEditDialogOpen(false)
                resetEditForm()
                await fetchData()
            } else {
                toast.error(res.error || '更新に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setUpdatingLead(false)
        }
    }

    const fetchData = async () => {
        setLoading(true)
        try {
            const fetchFacilitiesWithFallback = async (): Promise<{ data: Facility[] | null }> => {
                const res = await supabase
                    .from('facilities')
                    .select('id, name, facility_fee, is_facility_fee_applied')
                    .order('name', { ascending: true })
                if (!res.error && res.data) {
                    return { data: res.data as Facility[] }
                }
                const fallback = await supabase
                    .from('facilities')
                    .select('id, name')
                    .order('name', { ascending: true })
                return { data: (fallback.data as Facility[]) || null }
            }

            // リード一覧表示に必要なデータを最優先で並列取得
            const primaryPromise = Promise.all([
                supabase
                    .from('leads')
                    .select('*')
                    .order('created_at', { ascending: false }),
                supabase
                    .from('profiles')
                    .select('id, full_name, role, gender'),
                fetchFacilitiesWithFallback(),
                supabase
                    .from('google_chat_webhooks')
                    .select('*')
                    .order('space_name', { ascending: true }),
                getLeadWebhookMappingsAction(),
            ])

            // 別タブ・モーダル用の設定データを並行取得（リード一覧の初期表示をブロックしない）
            const secondaryPromise = Promise.all([
                supabase
                    .from('students')
                    .select('*')
                    .order('full_name', { ascending: true }),
                getLeadNotificationTemplateAction(),
                getLeadAssignedNotificationTemplateAction(),
                getLeadAssignedWebhookUrlAction(),
                getLeadAssignedAdditionalWebhookTemplateAction(),
                getLeadAssignedCoachNotificationTemplateAction(),
                getDisplaySettingsAction(),
                getLineConfigAction(),
                getLeadApprovalWebhookConfigAction(),
                getAdminLeadProposalsAction(),
            ])

            // 最優先のリード一覧データを待機
            const [
                leadsRes,
                profilesRes,
                facilitiesRes,
                webhooksRes,
                webhookMappings,
            ] = await primaryPromise

            const leadsData = leadsRes.data
            const profilesData = profilesRes.data
            const facilitiesData = facilitiesRes.data
            const webhooksData = webhooksRes.data

            if (profilesData) setCoaches(profilesData)
            if (facilitiesData) setFacilities(facilitiesData)

            if (leadsData) {
                setLeads(leadsData)
                // 初期値設定（未設定の場合は顧客の希望エリアから候補プールを自動選定）
                const locations: Record<string, string> = {}
                const facilityNames = (facilitiesData || []).map(f => f.name.trim())
                leadsData.forEach(l => {
                    locations[l.id] = l.lesson_location || suggestCandidateLocations(l.area, facilityNames)
                })
                setSelectedLocations(locations)

                // 各案件のコーチ通知送信履歴・既読状況および担当立候補状況を非ブロッキング取得
                const leadIdsForMeta = leadsData.map((l) => l.id)
                getLeadNotificationSummariesAction(leadIdsForMeta)
                    .then((notifRes) => {
                        if (notifRes.success) {
                            setLeadNotificationSummaries(notifRes.summaries || {})
                        }
                    })
                    .catch(() => {})
                getPendingConsultationClaimsAction(leadIdsForMeta)
                    .then((claimsRes) => {
                        if (claimsRes.success) {
                            setPendingConsultationClaims(claimsRes.claims || {})
                        }
                    })
                    .catch(() => {})
            }

            if (webhooksData) {
                setWebhooks(webhooksData)
                
                // 有効なWebhookを抽出して初期値設定
                const activeWebhooks = webhooksData.filter(w => w.active)
                const defaultWebhooks: Record<string, string[]> = {}
                leadsData?.forEach(l => {
                    if (webhookMappings[l.id] && webhookMappings[l.id].length > 0) {
                        defaultWebhooks[l.id] = webhookMappings[l.id]
                    } else if (l.notification_webhook_id) {
                        defaultWebhooks[l.id] = [l.notification_webhook_id]
                    } else if (activeWebhooks.length > 0) {
                        defaultWebhooks[l.id] = [activeWebhooks[0].id]
                    } else {
                        defaultWebhooks[l.id] = []
                    }
                })
                setSelectedWebhooks(defaultWebhooks)
            }

            // リード一覧データが揃った時点で即座に画面を描画
            setLoading(false)

            // 並行取得していた別タブ・モーダル用のデータを反映
            const [
                studentsRes,
                templateRes,
                assignedTemplateRes,
                assignedWebhookUrlRes,
                assignedAdditionalTemplateRes,
                assignedCoachTemplateRes,
                settingsRes,
                lineConfigRes,
                approvalWebhookRes,
                adminProposalsRes,
            ] = await secondaryPromise

            if (adminProposalsRes?.success) {
                setAllLeadProposals((adminProposalsRes.proposals || []) as AdminProposalRow[])
            }

            if (approvalWebhookRes?.success && approvalWebhookRes.webhookId) {
                setApprovalWebhookId(approvalWebhookRes.webhookId)
            }

            if (studentsRes.data) setStudents(studentsRes.data)
            if (templateRes.success) {
                setNotificationTemplate(templateRes.value || '')
            }
            if (assignedTemplateRes.success) {
                setAssignedNotificationTemplate(assignedTemplateRes.value || '')
            }
            if (assignedWebhookUrlRes.success) {
                setAssignedWebhookUrl(assignedWebhookUrlRes.value || '')
            }
            if (assignedAdditionalTemplateRes.success) {
                setAssignedAdditionalTemplate(assignedAdditionalTemplateRes.value || '')
            }
            if (assignedCoachTemplateRes.success) {
                setAssignedCoachNotificationTemplate(assignedCoachTemplateRes.value || '')
            }
            if (settingsRes.success) {
                setDisplaySettings(settingsRes.value)
            }
            if (lineConfigRes.success) {
                setHasLineEnvToken(Boolean(lineConfigRes.hasEnvToken))
                setLineTemplate(lineConfigRes.template || '')
                setLinePaymentTemplate(lineConfigRes.paymentTemplate || '')
            }
        } catch (error) {
            console.error('Error fetching data:', error)
            toast.error('データの取得に失敗しました')
        } finally {
            setLoading(false)
        }
    }

    const handleSaveTemplate = async () => {
        setSavingTemplate(true)
        try {
            const res = await saveLeadNotificationTemplateAction(notificationTemplate)
            if (res.success) {
                toast.success('案件通知テンプレートを保存しました')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingTemplate(false)
        }
    }

    const handleSaveAssignedTemplate = async () => {
        setSavingAssignedTemplate(true)
        try {
            const res = await saveLeadAssignedNotificationTemplateAction(assignedNotificationTemplate)
            if (res.success) {
                toast.success('アサイン確定通知テンプレートを保存しました')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingAssignedTemplate(false)
        }
    }

    const handleSaveAssignedWebhookUrl = async () => {
        setSavingAssignedWebhookUrl(true)
        try {
            const res = await saveLeadAssignedWebhookUrlAction(assignedWebhookUrl)
            if (res.success) {
                toast.success('追加通知先Webhook URLを保存しました')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingAssignedWebhookUrl(false)
        }
    }

    const handleSaveAssignedAdditionalTemplate = async () => {
        setSavingAssignedAdditionalTemplate(true)
        try {
            const res = await saveLeadAssignedAdditionalWebhookTemplateAction(assignedAdditionalTemplate)
            if (res.success) {
                toast.success('追加通知用テンプレートを保存しました')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingAssignedAdditionalTemplate(false)
        }
    }

    const handleSaveAssignedCoachTemplate = async () => {
        setSavingAssignedCoachTemplate(true)
        try {
            const res = await saveLeadAssignedCoachNotificationTemplateAction(assignedCoachNotificationTemplate)
            if (res.success) {
                toast.success('コーチ宛て詳細通知テンプレートを保存しました')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingAssignedCoachTemplate(false)
        }
    }

    const handleUpdateSetting = (key: string, value: 'show' | 'mask' | 'hide') => {
        setDisplaySettings(prev => ({
            ...prev,
            [key]: value
        }))
    }

    const handleSaveDisplaySettings = async () => {
        setSavingSettings(true)
        try {
            const res = await saveDisplaySettingsAction(displaySettings)
            if (res.success) {
                toast.success('表示設定を保存しました')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingSettings(false)
        }
    }

    const handleSaveLineConfig = async () => {
        setSavingLineConfig(true)
        try {
            const res = await saveLineConfigAction(lineTemplate, linePaymentTemplate)
            if (res.success) {
                toast.success('LINE通知設定を保存しました')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingLineConfig(false)
        }
    }

    const handleCreateWebhook = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newSpaceName.trim() || !newWebhookUrl.trim()) return

        setCreatingWebhook(true)
        try {
            const res = await createWebhookAction(newSpaceName.trim(), newWebhookUrl.trim())
            if (res.success) {
                toast.success('通知先スペース（Webhook）を追加しました')
                setNewSpaceName('')
                setNewWebhookUrl('')
                await fetchData()
            } else {
                toast.error(res.error || '追加に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setCreatingWebhook(false)
        }
    }

    const handleDeleteWebhook = async (id: string) => {
        if (!confirm('この通知先スペース（Webhook）を削除してもよろしいですか？')) return

        try {
            const res = await deleteWebhookAction(id)
            if (res.success) {
                toast.success('通知先スペース（Webhook）を削除しました')
                await fetchData()
            } else {
                toast.error(res.error || '削除に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        }
    }

    const handleSaveApprovalWebhook = async () => {
        if (!approvalWebhookId) {
            toast.error('承認通知先のスペースを選択してください')
            return
        }

        setSavingApprovalWebhook(true)
        try {
            const res = await saveLeadApprovalWebhookConfigAction(approvalWebhookId)
            if (res.success) {
                toast.success('事務局 承認確認通知先スペースを登録・保存しました！')
                await fetchData()
            } else {
                toast.error(res.error || '保存に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setSavingApprovalWebhook(false)
        }
    }

    const handleTestApprovalWebhook = async () => {
        if (!approvalWebhookId) {
            toast.error('テスト送信先のスペースを選択してください')
            return
        }

        setTestingApprovalWebhook(true)
        try {
            const res = await testSendLeadApprovalMessageAction(approvalWebhookId)
            if (res.success) {
                toast.success(`「${res.spaceName}」へテスト通知を送信しました。Google Chatをご確認ください。`)
            } else {
                toast.error(res.error || 'テスト送信に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        } finally {
            setTestingApprovalWebhook(false)
        }
    }

    const handleToggleWebhook = async (id: string, active: boolean) => {
        try {
            const res = await toggleWebhookAction(id, active)
            if (res.success) {
                toast.success(active ? '有効にしました' : '無効にしました')
                await fetchData()
            } else {
                toast.error(res.error || '更新に失敗しました')
            }
        } catch (error) {
            console.error(error)
            toast.error('エラーが発生しました')
        }
    }

    const handleApproveAndDispatch = async (
        leadId: string,
        customLoc?: string,
        overrideDuration?: LessonDurationMinutes
    ) => {
        setSendingStates(prev => ({ ...prev, [leadId]: true }))

        const targetLead = leads.find(l => l.id === leadId)
        const duration: LessonDurationMinutes =
            overrideDuration ??
            approvalDurations[leadId] ??
            (isNinetyMinuteLead(targetLead?.notes) ? 90 : 60)

        try {
            const res = await approveAndDispatchLeadAction(leadId, customLoc, duration)
            if (res.success) {
                if (res.sentIndividualCount > 0) {
                    toast.success(
                        `条件に合致したコーチへ案件案内を配信しました！（${res.sentIndividualCount}名）`
                    )
                } else {
                    toast.warning(
                        '募集開始に更新しましたが、稼働可能エリア・過去実績に合致するコーチが見つからず配信は行われませんでした'
                    )
                }
                await fetchData()
                if (isEditDialogOpen && editingLeadId === leadId) {
                    setIsEditDialogOpen(false)
                }
            } else {
                toast.error(res.error || '案件の案内配信に失敗しました')
            }
        } catch (error) {
            toast.error('エラーが発生しました')
            console.error(error)
        } finally {
            setSendingStates(prev => ({ ...prev, [leadId]: false }))
        }
    }

    const handleSendNotification = async (leadId: string) => {
        const lead = leads.find(l => l.id === leadId)
        const facilityNames = facilities.map(f => f.name.trim())
        const location = selectedLocations[leadId]?.trim() || suggestCandidateLocations(lead?.area, facilityNames)
        const webhookIds = selectedWebhooks[leadId] || []

        if (!location) {
            toast.error('レッスン予定場所を入力または選択してください')
            return
        }

        if (webhookIds.length === 0) {
            toast.error('通知先 Google Chat スペースを1つ以上選択してください')
            return
        }

        setSendingStates(prev => ({ ...prev, [leadId]: true }))

        try {
            const res = await sendLeadNotificationAction(leadId, location, webhookIds)
            if (res.success) {
                toast.success('Google Chatへ案件を通知しました')
                await fetchData() // リロードしてステータス更新を反映
            } else {
                toast.error(res.error || '通知の送信に失敗しました')
            }
        } catch (error) {
            toast.error('エラーが発生しました')
            console.error(error)
        } finally {
            setSendingStates(prev => ({ ...prev, [leadId]: false }))
        }
    }

    const handleCompleteManually = async (leadId: string) => {
        if (!confirm('この案件を手動で完了にしてもよろしいですか？\nリード一覧から非表示になります。')) return

        setCompletingStates(prev => ({ ...prev, [leadId]: true }))
        try {
            const res = await completeLeadManuallyAction(leadId)
            if (res.success) {
                toast.success('案件を完了にしました')
                await fetchData()
            } else {
                toast.error(res.error || '完了処理に失敗しました')
            }
        } catch (error) {
            toast.error('エラーが発生しました')
            console.error(error)
        } finally {
            setCompletingStates(prev => ({ ...prev, [leadId]: false }))
        }
    }

    const handleOpenPreDispatchDialog = (
        lead: Lead,
        mode: 'dispatch' | 'save_only' = 'dispatch',
        draftLocationOverride?: string
    ) => {
        setPreDispatchDialogLead(
            draftLocationOverride !== undefined
                ? { ...lead, lesson_location: draftLocationOverride }
                : lead
        )
        setPreDispatchDialogMode(mode)
        setIsPreDispatchDialogOpen(true)
    }

    const handleOpenCancelDialog = (lead: Lead) => {
        setCancelDialogLead(lead)
        setIsCancelDialogOpen(true)
    }

    const handleOpenAssignDialog = (lead: Lead) => {
        setAssigningLead(lead)
        setAssignTargetCoachId(lead.assigned_coach_id || '')
        setAssignConsultationNote('')

        const leadIsUndecided = isUndecidedScheduleLead(lead)
        const isAlreadyConsulting = lead.status === LEAD_CONSULTATION_STATUS

        // 未アサインかつ日程未定の案件は「日程相談中として担当割当」を初期選択にし、未合意の誤確定・誤請求を防止
        // すでに「日程相談中」の案件で「本確定（日時入力）」を押した際は「体験確定」モードを初期選択にする
        setAssignMode(
            isAlreadyConsulting
                ? 'confirmed'
                : !lead.assigned_coach_id && leadIsUndecided
                  ? 'consultation'
                  : 'confirmed'
        )

        const duration: LessonDurationMinutes =
            isNinetyMinuteLead(lead.notes) || lead.confirmed_datetime?.includes('90分') ? 90 : 60

        const concreteBaseDt =
            [lead.confirmed_datetime, lead.datetime1, lead.datetime2, lead.datetime3].find(
                (dt) => dt && !isUndecidedScheduleLead({ datetime1: dt })
            ) || ''

        const parsed = parseLeadDateTime(concreteBaseDt)
        const initTime = getInitialStartTime(concreteBaseDt)
        const initDatePart = parsed?.dateStr || ''
        setAssignDatePart(initDatePart)
        setAssignStartHour(initTime.hour)
        setAssignStartMinute(initTime.minute)
        setAssignConfirmedDate(
            lead.confirmed_datetime && !isUndecidedScheduleLead({ datetime1: lead.confirmed_datetime })
                ? lead.confirmed_datetime
                : initDatePart
                  ? buildConfirmedDateTime(initDatePart, initTime.hour, initTime.minute, duration)
                  : hasConfirmedTimeRange(concreteBaseDt)
                    ? concreteBaseDt
                    : ''
        )

        const firstCleanCandidate = parseCandidateLocations(lead.lesson_location).find(
            (loc) => !isPlaceholderLocation(loc)
        )
        setAssignConfirmedLocation(
            lead.confirmed_location || firstCleanCandidate || lead.lesson_location || lead.area || ''
        )
        setAssignSplitIndividual(!!lead.second_student_name)
        setIsAssignDialogOpen(true)
    }

    const handleApproveConsultationClaim = async (
        leadId: string,
        coachId: string,
        coachName: string
    ) => {
        const key = `${leadId}:${coachId}`
        if (approvingClaimStates[key]) return
        setApprovingClaimStates((prev) => ({ ...prev, [key]: true }))
        try {
            const res = await adminApproveConsultationClaimAction({ leadId, coachId })
            if (res.success) {
                toast.success(
                    `${coachName} コーチを「日程相談中」の担当に承認しました！（お客様へコーチ公式LINEを案内済）`
                )
                await fetchData()
            } else {
                toast.error(res.error || '立候補の承認に失敗しました')
            }
        } catch (err) {
            console.error(err)
            toast.error('承認処理中にエラーが発生しました')
        } finally {
            setApprovingClaimStates((prev) => ({ ...prev, [key]: false }))
        }
    }

    const handleExecuteAdminAssign = async () => {
        if (!assigningLead) return
        if (!assignTargetCoachId) {
            toast.error('担当コーチを選択してください')
            return
        }

        // モードA：日時未定のまま「日程相談中」として担当割当（決済リンクなし・コーチ公式LINE先行案内）
        if (assignMode === 'consultation') {
            setIsAssigning(true)
            try {
                const res = await adminAssignCoachForConsultationAction({
                    leadId: assigningLead.id,
                    coachId: assignTargetCoachId,
                    note: assignConsultationNote.trim() || null,
                })

                if (res.success) {
                    toast.success(
                        `${res.coachName || '担当'} コーチを「日程相談中」として割り当てました（お客様へコーチ公式LINEを案内済）`
                    )
                    setLeads((prev) =>
                        prev.map((l) =>
                            l.id === assigningLead.id
                                ? {
                                      ...l,
                                      status: LEAD_CONSULTATION_STATUS,
                                      assigned_coach_id: assignTargetCoachId,
                                      assigned_at: new Date().toISOString(),
                                      confirmed_datetime: null,
                                      confirmed_location: null,
                                  }
                                : l
                        )
                    )
                    setIsAssignDialogOpen(false)
                    setAssigningLead(null)
                    fetchData()
                } else {
                    toast.error(res.error || '日程相談担当の割り当てに失敗しました')
                }
            } catch (err) {
                console.error(err)
                toast.error('エラーが発生しました')
            } finally {
                setIsAssigning(false)
            }
            return
        }

        // モードB：合意済み日時で「体験確定」（スケジュール・Googleカレンダー登録・¥6,000決済リンク送信）
        const trimmedDate = assignConfirmedDate.trim()
        if (
            !trimmedDate ||
            !hasConfirmedTimeRange(trimmedDate) ||
            isUndecidedScheduleLead({ datetime1: trimmedDate })
        ) {
            toast.error(
                '具体的な体験日時（日付と開始〜終了時刻）を選択してください。日時未定のまま割り当てる場合は「日程相談中として担当割当」を選択してください。'
            )
            return
        }
        if (!assignConfirmedLocation.trim()) {
            toast.error('確定体験場所を入力または選択してください')
            return
        }

        setIsAssigning(true)
        try {
            const isFinalizingSameConsultingCoach =
                assigningLead.status === LEAD_CONSULTATION_STATUS &&
                assigningLead.assigned_coach_id &&
                String(assigningLead.assigned_coach_id) === String(assignTargetCoachId)

            if (isFinalizingSameConsultingCoach) {
                const startTimeStr = `${String(assignStartHour).padStart(2, '0')}:${String(assignStartMinute).padStart(2, '0')}`
                const duration: 60 | 90 =
                    isNinetyMinuteLead(assigningLead.notes) ||
                    assigningLead.confirmed_datetime?.includes('90分')
                        ? 90
                        : 60
                const finRes = await adminFinalizeConsultedLeadAction({
                    leadId: assigningLead.id,
                    coachId: assignTargetCoachId,
                    confirmedDate: assignDatePart || trimmedDate,
                    confirmedStartTime: startTimeStr,
                    durationMinutes: duration,
                    splitIndividual: assignSplitIndividual,
                    confirmedLocation: assignConfirmedLocation.trim(),
                })

                if (finRes.success) {
                    toast.success(
                        '体験日時を本確定しました！（スケジュール登録・お客様への予約確定＆決済リンク送信完了）'
                    )
                    setLeads((prev) =>
                        prev.map((l) =>
                            l.id === assigningLead.id
                                ? {
                                      ...l,
                                      status: '体験確定',
                                      assigned_coach_id: assignTargetCoachId,
                                      confirmed_datetime: finRes.confirmedDatetime || trimmedDate,
                                      confirmed_location:
                                          finRes.confirmedLocation || assignConfirmedLocation.trim(),
                                  }
                                : l
                        )
                    )
                    setIsAssignDialogOpen(false)
                    setAssigningLead(null)
                    fetchData()
                } else {
                    toast.error(finRes.error || '本確定に失敗しました')
                }
                return
            }

            const res = await adminAssignLeadAction(
                assigningLead.id,
                assignTargetCoachId,
                trimmedDate,
                assignConfirmedLocation.trim(),
                assignSplitIndividual
            )

            if (res.success) {
                if (res.isReassign) {
                    toast.success(
                        res.oldCoachName
                            ? `担当コーチを「${res.oldCoachName}」から「${res.coachName}」に変更（再アサイン）しました`
                            : `担当コーチを「${res.coachName}」に変更（再アサイン）しました`
                    )
                } else {
                    toast.success(`${res.coachName} コーチにアサインしました`)
                }

                setLeads((prev) =>
                    prev.map((l) => {
                        if (l.id === assigningLead.id) {
                            return {
                                ...l,
                                status: '体験確定',
                                assigned_coach_id: assignTargetCoachId,
                                assigned_at: new Date().toISOString(),
                                confirmed_datetime: trimmedDate,
                                confirmed_location: assignConfirmedLocation.trim(),
                            }
                        }
                        return l
                    })
                )

                setIsAssignDialogOpen(false)
                setAssigningLead(null)

                // バックグラウンドで最新データを同期（画面待機させない）
                fetchData().catch(console.error)
            } else {
                toast.error(res.error || 'アサインに失敗しました')
            }
        } catch (error: any) {
            toast.error(error.message || 'アサイン処理中にエラーが発生しました')
        } finally {
            setIsAssigning(false)
        }
    }

    const maskUrl = (url: string) => {
        if (!url) return ''
        if (url.length <= 40) return '***'
        return `${url.substring(0, 35)}...${url.substring(url.length - 12)}`
    }

    // ステータス別件数（タブバッジ表示用）
    const statusCounts = useMemo(
        () => ({
            unassigned: leads.filter((l) => !l.assigned_coach_id).length,
            assigned: leads.filter((l) => !!l.assigned_coach_id).length,
            all: leads.length,
        }),
        [leads]
    )

    // 1. ステータスフィルタ適用
    const statusFilteredLeads = useMemo(() => {
        return leads.filter((lead) => {
            if (statusFilter === 'unassigned') return !lead.assigned_coach_id
            if (statusFilter === 'assigned') return !!lead.assigned_coach_id
            return true
        })
    }, [leads, statusFilter])

    // 2. キーワード検索適用（氏名・フリガナ・エリア・予定プール・電話番号）
    const statusAndSearchLeads = useMemo(() => {
        const normalizedQuery = normalizeSearchText(searchQuery)
        if (!normalizedQuery) return statusFilteredLeads
        const compactQuery = normalizedQuery.replace(/[\s\-()（）]/g, '')

        return statusFilteredLeads.filter((lead) => {
            const targets = [
                lead.name,
                lead.full_name_kana,
                lead.area,
                lead.lesson_location,
                lead.confirmed_location,
                lead.phone,
            ]
            return targets.some((val) => {
                const normVal = normalizeSearchText(val)
                if (!normVal) return false
                if (normVal.includes(normalizedQuery)) return true
                if (compactQuery) {
                    return normVal.replace(/[\s\-()（）]/g, '').includes(compactQuery)
                }
                return false
            })
        })
    }, [statusFilteredLeads, searchQuery])

    const getLeadAreaInput = useCallback(
        (lead: Lead): LeadAreaInput => ({
            area: lead.area,
            lesson_location: lead.lesson_location,
            confirmed_location: lead.confirmed_location,
        }),
        []
    )

    // 3. statusFilter＋キーワード検索後の配列を基準に地域別・大阪サブエリア件数を算出
    const regionCounts = useMemo(
        () => countLeadsByRegion(statusAndSearchLeads, getLeadAreaInput),
        [statusAndSearchLeads, getLeadAreaInput]
    )

    const osakaSubCounts = useMemo(
        () => countOsakaSubAreas(statusAndSearchLeads, getLeadAreaInput),
        [statusAndSearchLeads, getLeadAreaInput]
    )

    const activeOsakaSubAreaCount = useMemo(
        () => OSAKA_SUB_AREA_ORDER.filter((key) => osakaSubCounts[key] > 0).length,
        [osakaSubCounts]
    )

    const effectiveOsakaSubFilter: 'all' | OsakaSubAreaKey =
        regionFilter === 'osaka' && activeOsakaSubAreaCount >= 2 ? osakaSubFilter : 'all'

    // 大阪の有効サブエリア数が2未満のときは古い選択値による0件固着を防ぐため自動リセット
    useEffect(() => {
        if (
            osakaSubFilter !== 'all' &&
            (regionFilter !== 'osaka' || activeOsakaSubAreaCount < 2)
        ) {
            setOsakaSubFilter('all')
        }
    }, [osakaSubFilter, regionFilter, activeOsakaSubAreaCount])

    // 4. 地域＋大阪サブエリア絞り込み適用
    const filteredLeads = useMemo(
        () =>
            filterLeadsByRegion(
                statusAndSearchLeads,
                getLeadAreaInput,
                regionFilter,
                effectiveOsakaSubFilter
            ),
        [statusAndSearchLeads, getLeadAreaInput, regionFilter, effectiveOsakaSubFilter]
    )

    const hasActiveFilter =
        searchQuery.trim().length > 0 ||
        regionFilter !== 'all' ||
        effectiveOsakaSubFilter !== 'all'

    const handleResetAllFilters = () => {
        setSearchQuery('')
        setRegionFilter('all')
        setOsakaSubFilter('all')
    }

    const activeWebhooks = webhooks.filter(w => w.active)

    return (
        <div className="space-y-6 min-w-0">
            <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
                <Button
                    variant="ghost"
                    size="icon"
                    asChild
                    className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0"
                >
                    <Link href="/admin" aria-label="管理者ダッシュボードに戻る">
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </Link>
                </Button>
                <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">体験申込リード管理</h1>
                    <p className="text-xs sm:text-sm text-gray-500">新規申込案件のレッスン場所選定と通知スペース設定の管理</p>
                </div>
            </div>

            <Tabs defaultValue="leads" className="w-full min-w-0">
                <TabsList className="flex w-full max-w-[950px] h-auto justify-start overflow-x-auto no-scrollbar mb-6 bg-gray-100/80 p-1 rounded-lg gap-1">
                    <TabsTrigger
                        value="leads"
                        className="shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 sm:flex-1 h-auto text-xs font-semibold py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:shadow-xs"
                    >
                        申込リード一覧
                    </TabsTrigger>
                    <TabsTrigger
                        value="webhooks"
                        className="shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 sm:flex-1 h-auto text-xs font-semibold py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:shadow-xs"
                    >
                        通知先スペース（Webhook）設定
                    </TabsTrigger>
                    <TabsTrigger
                        value="template"
                        className="shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 sm:flex-1 h-auto text-xs font-semibold py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:shadow-xs"
                    >
                        通知テンプレート設定
                    </TabsTrigger>
                    <TabsTrigger
                        value="settings"
                        className="shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 sm:flex-1 h-auto text-xs font-semibold py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:shadow-xs"
                    >
                        案件表示設定
                    </TabsTrigger>
                    <TabsTrigger
                        value="line"
                        className="shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 sm:flex-1 h-auto text-xs font-semibold py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:shadow-xs"
                    >
                        LINE通知設定
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="leads" className="outline-none space-y-4 min-w-0">
                    <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 min-w-0">
                            <p className="text-xs text-gray-500">
                                レッスン場所を確認・選定してコーチへ案件案内を行ってください。
                            </p>
                            <div
                                role="group"
                                aria-label="アサイン状態絞り込み"
                                className="inline-flex items-center gap-1 bg-gray-100 p-1 rounded-lg border border-gray-200/50 overflow-x-auto no-scrollbar max-w-full"
                            >
                                <button
                                    type="button"
                                    aria-pressed={statusFilter === 'unassigned'}
                                    onClick={() => setStatusFilter('unassigned')}
                                    className={`min-h-[44px] sm:min-h-[36px] text-xs font-bold px-3 py-1.5 rounded-md transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                                        statusFilter === 'unassigned'
                                            ? 'bg-white text-slate-900 shadow-xs'
                                            : 'text-gray-500 hover:text-gray-700'
                                    }`}
                                >
                                    <span>未アサイン</span>
                                    <span className="tabular-nums text-[11px] opacity-80">
                                        ({statusCounts.unassigned})
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={statusFilter === 'assigned'}
                                    onClick={() => setStatusFilter('assigned')}
                                    className={`min-h-[44px] sm:min-h-[36px] text-xs font-bold px-3 py-1.5 rounded-md transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                                        statusFilter === 'assigned'
                                            ? 'bg-white text-slate-900 shadow-xs'
                                            : 'text-gray-500 hover:text-gray-700'
                                    }`}
                                >
                                    <span>アサイン済み</span>
                                    <span className="tabular-nums text-[11px] opacity-80">
                                        ({statusCounts.assigned})
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={statusFilter === 'all'}
                                    onClick={() => setStatusFilter('all')}
                                    className={`min-h-[44px] sm:min-h-[36px] text-xs font-bold px-3 py-1.5 rounded-md transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                                        statusFilter === 'all'
                                            ? 'bg-white text-slate-900 shadow-xs'
                                            : 'text-gray-500 hover:text-gray-700'
                                    }`}
                                >
                                    <span>すべて</span>
                                    <span className="tabular-nums text-[11px] opacity-80">
                                        ({statusCounts.all})
                                    </span>
                                </button>
                            </div>
                        </div>
                        <Dialog open={isCreateDialogOpen} onOpenChange={(open) => {
                            setIsCreateDialogOpen(open)
                            if (!open) resetForm()
                        }}>
                            <DialogTrigger asChild>
                                <Button size="sm" className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0">
                                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>手動で案件を作成</span>
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle>手動で案件（体験リード）を作成</DialogTitle>
                                </DialogHeader>
                                <form onSubmit={handleCreateLead} className="space-y-6 py-4">
                                    {/* 既存顧客の選択 */}
                                    <div className="space-y-2">
                                        <Label className="text-xs font-semibold text-gray-700">対象顧客を選択（既存顧客の場合のみ。新規は空欄のまま手入力）</Label>
                                        <div className="relative">
                                            <Input
                                                placeholder="既存顧客から検索（名前・フリガナ）..."
                                                className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                value={studentSearchQuery}
                                                onChange={(e) => {
                                                    setStudentSearchQuery(e.target.value)
                                                    setStudentSearchOpen(true)
                                                }}
                                                onFocus={() => setStudentSearchOpen(true)}
                                            />
                                            {formStudentId && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="absolute right-2 top-1.5 h-6 text-[10px] text-gray-500 hover:bg-gray-100"
                                                    onClick={() => {
                                                        resetForm()
                                                    }}
                                                >
                                                    選択解除
                                                </Button>
                                            )}
                                        </div>
                                        {studentSearchOpen && (
                                            <>
                                                <div 
                                                    className="fixed inset-0 z-40" 
                                                    onClick={() => setStudentSearchOpen(false)}
                                                />
                                                <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg max-h-[200px] overflow-y-auto">
                                                    {students
                                                        .filter(s => {
                                                            const query = studentSearchQuery.toLowerCase().trim()
                                                            if (!query) return true
                                                            return (
                                                                s.full_name.toLowerCase().includes(query) ||
                                                                (s.full_name_kana && s.full_name_kana.toLowerCase().includes(query))
                                                            )
                                                        })
                                                        .map((student) => (
                                                            <div
                                                                key={student.id}
                                                                className="text-xs px-3 py-2 hover:bg-gray-100 cursor-pointer flex justify-between items-center border-b border-gray-50 last:border-b-0"
                                                                onClick={() => handleSelectStudent(student.id)}
                                                            >
                                                                <span className="font-semibold text-gray-800">{student.full_name}</span>
                                                                <span className="text-[10px] text-gray-400 font-mono">{student.full_name_kana || '-'}</span>
                                                            </div>
                                                        ))}
                                                    {students.filter(s => {
                                                        const query = studentSearchQuery.toLowerCase().trim()
                                                        if (!query) return true
                                                        return (
                                                            s.full_name.toLowerCase().includes(query) ||
                                                            (s.full_name_kana && s.full_name_kana.toLowerCase().includes(query))
                                                        )
                                                    }).length === 0 && (
                                                        <div className="text-xs text-gray-500 text-center py-4">
                                                            顧客が見つかりません
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        )}
                                    </div>

                                    {/* 基本情報 */}
                                    <div className="border border-gray-100 rounded-lg p-4 bg-gray-50/20 space-y-4">
                                        <h3 className="text-xs font-bold text-gray-800">基本情報（生徒情報）</h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formName" className="text-xs font-semibold text-gray-700">氏名 <span className="text-rose-500">*</span></Label>
                                                <Input
                                                    id="formName"
                                                    required
                                                    value={formName}
                                                    onChange={(e) => setFormName(e.target.value)}
                                                    placeholder="例: 山田 太郎"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formFullNameKana" className="text-xs font-semibold text-gray-700">フリガナ</Label>
                                                <Input
                                                    id="formFullNameKana"
                                                    value={formFullNameKana}
                                                    onChange={(e) => setFormFullNameKana(e.target.value)}
                                                    placeholder="例: ヤマダ タロウ"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formGender" className="text-xs font-semibold text-gray-700">性別</Label>
                                                <Select value={formGender} onValueChange={setFormGender}>
                                                    <SelectTrigger id="formGender" className="h-9 text-xs">
                                                        <SelectValue placeholder="性別を選択" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="男" className="text-xs">男</SelectItem>
                                                        <SelectItem value="女" className="text-xs">女</SelectItem>
                                                        <SelectItem value="その他" className="text-xs">その他</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formBirthDate" className="text-xs font-semibold text-gray-700">生年月日</Label>
                                                <Input
                                                    id="formBirthDate"
                                                    type="date"
                                                    value={formBirthDate}
                                                    onChange={(e) => setFormBirthDate(e.target.value)}
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formEmail" className="text-xs font-semibold text-gray-700">メールアドレス</Label>
                                                <Input
                                                    id="formEmail"
                                                    type="email"
                                                    value={formEmail}
                                                    onChange={(e) => setFormEmail(e.target.value)}
                                                    placeholder="example@email.com"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formPhone" className="text-xs font-semibold text-gray-700">電話番号</Label>
                                                <Input
                                                    id="formPhone"
                                                    value={formPhone}
                                                    onChange={(e) => setFormPhone(e.target.value)}
                                                    placeholder="090-0000-0000"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5 md:col-span-2">
                                                <Label htmlFor="formLineUserId" className="text-xs font-semibold text-gray-700">LINE User ID (任意)</Label>
                                                <Input
                                                    id="formLineUserId"
                                                    value={formLineUserId}
                                                    onChange={(e) => setFormLineUserId(e.target.value)}
                                                    placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* 2人目の情報（ペアレッスン用） */}
                                    <div className="border border-gray-100 rounded-lg p-4 bg-gray-50/20 space-y-4">
                                        <h3 className="text-xs font-bold text-gray-800">2人目の情報（ペアレッスンの場合のみ入力）</h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formSecondStudentName" className="text-xs font-semibold text-gray-700">2人目氏名</Label>
                                                <Input
                                                    id="formSecondStudentName"
                                                    value={formSecondStudentName}
                                                    onChange={(e) => setFormSecondStudentName(e.target.value)}
                                                    placeholder="例: 山田 次郎"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formSecondStudentKana" className="text-xs font-semibold text-gray-700">2人目フリガナ</Label>
                                                <Input
                                                    id="formSecondStudentKana"
                                                    value={formSecondStudentKana}
                                                    onChange={(e) => setFormSecondStudentKana(e.target.value)}
                                                    placeholder="例: ヤマダ ジロウ"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formSecondStudentGender" className="text-xs font-semibold text-gray-700">2人目性別</Label>
                                                <Select value={formSecondStudentGender} onValueChange={setFormSecondStudentGender}>
                                                    <SelectTrigger id="formSecondStudentGender" className="h-9 text-xs">
                                                        <SelectValue placeholder="性別を選択" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="男" className="text-xs">男</SelectItem>
                                                        <SelectItem value="女" className="text-xs">女</SelectItem>
                                                        <SelectItem value="その他" className="text-xs">その他</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formSecondStudentBirthDate" className="text-xs font-semibold text-gray-700">2人目生年月日</Label>
                                                <Input
                                                    id="formSecondStudentBirthDate"
                                                    type="date"
                                                    value={formSecondStudentBirthDate}
                                                    onChange={(e) => setFormSecondStudentBirthDate(e.target.value)}
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* 体験レッスン希望条件 */}
                                    <div className="border border-gray-100 rounded-lg p-4 bg-gray-50/20 space-y-4">
                                        <h3 className="text-xs font-bold text-gray-800">体験レッスン希望条件</h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formArea" className="text-xs font-semibold text-gray-700">希望エリア/最寄駅</Label>
                                                <Input
                                                    id="formArea"
                                                    value={formArea}
                                                    onChange={(e) => setFormArea(e.target.value)}
                                                    placeholder="例: 新宿駅、目黒区周辺"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label className="text-xs font-semibold text-gray-700">レッスン予定場所の選定 (複数可)</Label>
                                                <Popover open={facilitySearchOpen} onOpenChange={setFacilitySearchOpen} modal={false}>
                                                    <PopoverTrigger asChild>
                                                        <Button variant="outline" className="w-full justify-between h-9 text-xs bg-gray-50/50 border-gray-200">
                                                            <span className="truncate">{formLessonLocation || '施設を選択...'}</span>
                                                        </Button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-[300px] p-0" align="start">
                                                        <Command>
                                                            <CommandInput placeholder="施設を検索..." className="h-8 text-xs" />
                                                            <CommandList>
                                                                <CommandEmpty className="py-2 text-center text-xs text-gray-500">見つかりません</CommandEmpty>
                                                                <CommandGroup>
                                                                    {facilities.map((facility) => {
                                                                        const selectedList = formLessonLocation.split(',').map(s => s.trim()).filter(Boolean)
                                                                        const isChecked = selectedList.includes(facility.name)
                                                                        return (
                                                                            <CommandItem
                                                                                key={facility.id}
                                                                                value={facility.name}
                                                                                onSelect={() => {
                                                                                    let newList = [...selectedList]
                                                                                    if (isChecked) {
                                                                                        newList = newList.filter(n => n !== facility.name)
                                                                                    } else {
                                                                                        newList.push(facility.name)
                                                                                    }
                                                                                    setFormLessonLocation(newList.join(', '))
                                                                                }}
                                                                                className="text-xs flex items-center justify-between cursor-pointer py-1.5 px-2"
                                                                            >
                                                                                <span>{facility.name}</span>
                                                                                {isChecked && <span className="text-primary font-bold">✓</span>}
                                                                            </CommandItem>
                                                                        )
                                                                    })}
                                                                </CommandGroup>
                                                            </CommandList>
                                                        </Command>
                                                    </PopoverContent>
                                                </Popover>
                                                <Input
                                                    value={formLessonLocation}
                                                    onChange={(e) => setFormLessonLocation(e.target.value)}
                                                    placeholder="直接入力も可能です"
                                                    className="text-[11px] h-8 mt-1"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formFrequency" className="text-xs font-semibold text-gray-700">希望頻度</Label>
                                                <Input
                                                    id="formFrequency"
                                                    value={formFrequency}
                                                    onChange={(e) => setFormFrequency(e.target.value)}
                                                    placeholder="例: 月4回、単発"
                                                    className="text-xs h-9"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="formSkillLevel" className="text-xs font-semibold text-gray-700">泳力レベル・目標</Label>
                                                <Input
                                                    id="formSkillLevel"
                                                    value={formSkillLevel}
                                                    onChange={(e) => setFormSkillLevel(e.target.value)}
                                                    placeholder="例: クロールで25m泳げるようになりたい"
                                                    className="text-xs h-9"
                                                />
                                            </div>

                                            {/* 希望日時1 */}
                                            <div className="space-y-1.5 md:col-span-2 border-t pt-3 mt-1">
                                                <div className="flex justify-between items-center">
                                                    <Label htmlFor="formDatetime1" className="text-xs font-bold text-gray-800">希望日時①</Label>
                                                    <div className="flex items-center gap-1.5">
                                                        <Input
                                                            type="date"
                                                            className="h-7 text-xs w-[130px] p-1 py-0.5"
                                                            onChange={(e) => {
                                                                const jDate = formatJapaneseDate(e.target.value)
                                                                if (jDate) appendToDatetime(1, jDate)
                                                                e.target.value = '' // リセットして再選択可能に
                                                            }}
                                                        />
                                                        <span className="text-[10px] text-gray-400">←日付追加</span>
                                                    </div>
                                                </div>
                                                <Input
                                                    id="formDatetime1"
                                                    value={formDatetime1}
                                                    onChange={(e) => setFormDatetime1(e.target.value)}
                                                    placeholder="例: 6月20日(土) 10:00〜12:00"
                                                    className="text-xs h-9"
                                                />
                                                <div className="flex flex-wrap gap-1 mt-1">
                                                    {['10:00〜12:00', '13:00〜15:00', '15:00〜17:00', '18:00〜20:00', '午前中', '午後'].map((t) => (
                                                        <Button
                                                            key={t}
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => appendToDatetime(1, t)}
                                                            className="h-5 text-[9px] px-1.5 text-gray-500 border-gray-200"
                                                        >
                                                            +{t}
                                                        </Button>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* 希望日時2 */}
                                            <div className="space-y-1.5 md:col-span-2 border-t pt-3">
                                                <div className="flex justify-between items-center">
                                                    <Label htmlFor="formDatetime2" className="text-xs font-bold text-gray-800">希望日時②</Label>
                                                    <div className="flex items-center gap-1.5">
                                                        <Input
                                                            type="date"
                                                            className="h-7 text-xs w-[130px] p-1 py-0.5"
                                                            onChange={(e) => {
                                                                const jDate = formatJapaneseDate(e.target.value)
                                                                if (jDate) appendToDatetime(2, jDate)
                                                                e.target.value = ''
                                                            }}
                                                        />
                                                        <span className="text-[10px] text-gray-400">←日付追加</span>
                                                    </div>
                                                </div>
                                                <Input
                                                    id="formDatetime2"
                                                    value={formDatetime2}
                                                    onChange={(e) => setFormDatetime2(e.target.value)}
                                                    placeholder="例: 6月21日(日) 13:00〜15:00"
                                                    className="text-xs h-9"
                                                />
                                                <div className="flex flex-wrap gap-1 mt-1">
                                                    {['10:00〜12:00', '13:00〜15:00', '15:00〜17:00', '18:00〜20:00', '午前中', '午後'].map((t) => (
                                                        <Button
                                                            key={t}
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => appendToDatetime(2, t)}
                                                            className="h-5 text-[9px] px-1.5 text-gray-500 border-gray-200"
                                                        >
                                                            +{t}
                                                        </Button>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* 希望日時3 */}
                                            <div className="space-y-1.5 md:col-span-2 border-t pt-3">
                                                <div className="flex justify-between items-center">
                                                    <Label htmlFor="formDatetime3" className="text-xs font-bold text-gray-800">希望日時③</Label>
                                                    <div className="flex items-center gap-1.5">
                                                        <Input
                                                            type="date"
                                                            className="h-7 text-xs w-[130px] p-1 py-0.5"
                                                            onChange={(e) => {
                                                                const jDate = formatJapaneseDate(e.target.value)
                                                                if (jDate) appendToDatetime(3, jDate)
                                                                e.target.value = ''
                                                            }}
                                                        />
                                                        <span className="text-[10px] text-gray-400">←日付追加</span>
                                                    </div>
                                                </div>
                                                <Input
                                                    id="formDatetime3"
                                                    value={formDatetime3}
                                                    onChange={(e) => setFormDatetime3(e.target.value)}
                                                    placeholder="例: 6月24日(水) 18:00〜20:00"
                                                    className="text-xs h-9"
                                                />
                                                <div className="flex flex-wrap gap-1 mt-1">
                                                    {['10:00〜12:00', '13:00〜15:00', '15:00〜17:00', '18:00〜20:00', '午前中', '午後'].map((t) => (
                                                        <Button
                                                            key={t}
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => appendToDatetime(3, t)}
                                                            className="h-5 text-[9px] px-1.5 text-gray-500 border-gray-200"
                                                        >
                                                            +{t}
                                                        </Button>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* 可能な曜日・時間帯 */}
                                            <div className="space-y-1.5 md:col-span-2 border-t pt-3">
                                                <Label htmlFor="formAvailableTimes" className="text-xs font-semibold text-gray-700">可能な曜日・時間帯 (自由入力可)</Label>
                                                <Textarea
                                                    id="formAvailableTimes"
                                                    value={formAvailableTimes}
                                                    onChange={(e) => setFormAvailableTimes(e.target.value)}
                                                    placeholder="例: 土日の午前中、平日の夜19時以降 など"
                                                    className="text-xs min-h-[60px]"
                                                />
                                                <div className="flex flex-wrap gap-1 mt-1">
                                                    {['月曜', '火曜', '水曜', '木曜', '金曜', '土曜', '日曜', '平日', '土日祝', '午前', '午後', '夕方', '夜', '終日'].map((w) => (
                                                        <Button
                                                            key={w}
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => appendToAvailableTimes(w)}
                                                            className="h-5 text-[9px] px-1.5 text-gray-500 border-gray-200"
                                                        >
                                                            +{w}
                                                        </Button>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* その他要望・メモ */}
                                            <div className="space-y-1.5 md:col-span-2 border-t pt-3">
                                                <Label htmlFor="formNotes" className="text-xs font-semibold text-gray-700">その他要望・メモ</Label>
                                                <Textarea
                                                    id="formNotes"
                                                    value={formNotes}
                                                    onChange={(e) => setFormNotes(e.target.value)}
                                                    placeholder="特記事項があれば入力してください"
                                                    className="text-xs min-h-[60px]"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* 顧客通知設定 */}
                                    <div className="flex items-center space-x-2 border-t pt-4">
                                        <Switch
                                            id="formSendCustomerNotification"
                                            checked={formSendCustomerNotification}
                                            onCheckedChange={setFormSendCustomerNotification}
                                        />
                                        <Label htmlFor="formSendCustomerNotification" className="text-xs font-semibold text-gray-700 cursor-pointer">
                                            アサイン確定時に顧客へ自動LINE通知を送信する（デフォルトON）
                                        </Label>
                                    </div>

                                    <DialogFooter className="border-t pt-4">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="text-xs h-9 px-4 font-semibold"
                                            onClick={() => setIsCreateDialogOpen(false)}
                                        >
                                            キャンセル
                                        </Button>
                                        <Button
                                            type="submit"
                                            size="sm"
                                            disabled={creatingLead}
                                            className="text-xs h-9 px-5 font-semibold"
                                        >
                                            {creatingLead ? '作成中...' : '案件を作成する'}
                                        </Button>
                                    </DialogFooter>
                                </form>
                            </DialogContent>
                        </Dialog>

                        <Dialog open={isEditDialogOpen} onOpenChange={(open) => {
                            setIsEditDialogOpen(open)
                            if (!open) resetEditForm()
                        }}>
                            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle>案件（体験リード）の編集</DialogTitle>
                                </DialogHeader>
                                <form onSubmit={handleUpdateLead} className="space-y-6 py-4">
                                    {/* 基本情報 */}
                                    <div className="space-y-4">
                                        <h3 className="text-xs font-bold text-gray-900 border-b pb-1">基本情報</h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editName" className="text-xs font-semibold text-gray-700">お名前 <span className="text-destructive">*</span></Label>
                                                <Input
                                                    id="editName"
                                                    placeholder="例: 山田 太郎"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormName}
                                                    onChange={(e) => setEditFormName(e.target.value)}
                                                    required
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editFullNameKana" className="text-xs font-semibold text-gray-700">フリガナ</Label>
                                                <Input
                                                    id="editFullNameKana"
                                                    placeholder="例: ヤマダ タロウ"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormFullNameKana}
                                                    onChange={(e) => setEditFormFullNameKana(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editGender" className="text-xs font-semibold text-gray-700">性別</Label>
                                                <Select value={editFormGender} onValueChange={setEditFormGender}>
                                                    <SelectTrigger id="editGender" className="text-xs h-9 bg-gray-50/50 border-gray-200">
                                                        <SelectValue placeholder="性別を選択" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="男性" className="text-xs">男性</SelectItem>
                                                        <SelectItem value="女性" className="text-xs">女性</SelectItem>
                                                        <SelectItem value="その他" className="text-xs">その他</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editBirthDate" className="text-xs font-semibold text-gray-700">生年月日</Label>
                                                <Input
                                                    id="editBirthDate"
                                                    type="date"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormBirthDate}
                                                    onChange={(e) => setEditFormBirthDate(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editEmail" className="text-xs font-semibold text-gray-700">メールアドレス</Label>
                                                <Input
                                                    id="editEmail"
                                                    type="email"
                                                    placeholder="example@email.com"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormEmail}
                                                    onChange={(e) => setEditFormEmail(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editPhone" className="text-xs font-semibold text-gray-700">電話番号</Label>
                                                <Input
                                                    id="editPhone"
                                                    placeholder="090-1234-5678"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormPhone}
                                                    onChange={(e) => setEditFormPhone(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editLineUserId" className="text-xs font-semibold text-gray-700">LINE User ID</Label>
                                                <Input
                                                    id="editLineUserId"
                                                    placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormLineUserId}
                                                    onChange={(e) => setEditFormLineUserId(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editStatus" className="text-xs font-semibold text-gray-700">ステータス</Label>
                                                <Select value={editFormStatus} onValueChange={setEditFormStatus}>
                                                    <SelectTrigger id="editStatus" className="text-xs h-9 bg-gray-50/50 border-gray-200">
                                                        <SelectValue placeholder="ステータスを選択" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {['新規', '募集開始', '体験確定', '手動完了', 'キャンセル'].map((status) => (
                                                            <SelectItem key={status} value={status} className="text-xs">
                                                                {status}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            {/* 担当コーチ確認・再アサイン・解除導線 */}
                                            {(() => {
                                                const currentLead = leads.find(l => l.id === editingLeadId)
                                                const assignedCoach = currentLead?.assigned_coach_id ? coaches.find(c => c.id === currentLead.assigned_coach_id) : null
                                                return (
                                                    <div className="space-y-1.5">
                                                        <Label className="text-xs font-semibold text-gray-700">担当コーチ（アサイン）</Label>
                                                        <div className="flex items-center gap-1.5 h-9 px-3 bg-gray-50/50 border border-gray-200 rounded-md text-xs justify-between">
                                                            <span className="font-medium text-gray-900 truncate">
                                                                {assignedCoach ? `${assignedCoach.full_name} コーチ` : '未アサイン'}
                                                            </span>
                                                            <div className="flex items-center gap-1 shrink-0">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    className="h-6 text-[10px] font-bold text-blue-700 border-blue-200 hover:bg-blue-50 px-2 flex items-center gap-1 cursor-pointer"
                                                                    onClick={() => {
                                                                        if (currentLead) {
                                                                            setIsEditDialogOpen(false)
                                                                            handleOpenAssignDialog(currentLead)
                                                                        }
                                                                    }}
                                                                >
                                                                    <UserCheck className="h-3 w-3 text-blue-600" />
                                                                    {assignedCoach ? '再アサイン' : 'アサインする'}
                                                                </Button>
                                                                {assignedCoach && currentLead && (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        className="h-6 text-[10px] font-bold text-rose-700 border-rose-200 hover:bg-rose-50 px-2 cursor-pointer"
                                                                        onClick={() => {
                                                                            setIsEditDialogOpen(false)
                                                                            handleOpenCancelDialog(currentLead)
                                                                        }}
                                                                    >
                                                                        解除
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                )
                                            })()}
                                        </div>
                                    </div>

                                    {/* レッスン希望条件 */}
                                    <div className="space-y-4">
                                        <h3 className="text-xs font-bold text-gray-900 border-b pb-1">レッスン希望条件</h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editArea" className="text-xs font-semibold text-gray-700">希望エリア / 駅</Label>
                                                <Input
                                                    id="editArea"
                                                    placeholder="例: 新宿・渋谷"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormArea}
                                                    onChange={(e) => setEditFormArea(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <Label htmlFor="editLessonLocation" className="text-xs font-semibold text-gray-700">
                                                        予定プール・候補施設（複数選択可）
                                                    </Label>
                                                    <button
                                                        type="button"
                                                        className="text-[10px] font-semibold text-sky-700 hover:underline cursor-pointer"
                                                        onClick={() => {
                                                            const rec = suggestCandidateLocations(editFormArea, facilities)
                                                            if (rec) setEditFormLessonLocation(rec)
                                                        }}
                                                    >
                                                        エリア推奨を自動セット
                                                    </button>
                                                </div>
                                                <Popover open={editFacilitySearchOpen} onOpenChange={setEditFacilitySearchOpen} modal={false}>
                                                    <PopoverTrigger asChild>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            className="w-full justify-between h-9 text-xs bg-gray-50/50 border-gray-200 font-normal"
                                                        >
                                                            <span className="truncate">
                                                                {editFormLessonLocation || '施設マスタから候補プールを選択...'}
                                                            </span>
                                                            <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                                                        </Button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-[340px] p-0" align="start">
                                                        <Command>
                                                            <CommandInput placeholder="プール・施設名で検索..." className="h-8 text-xs" />
                                                            <CommandList className="max-h-64 overflow-y-auto">
                                                                <CommandEmpty className="py-2 text-center text-xs text-gray-500">
                                                                    該当する施設が見つかりません
                                                                </CommandEmpty>
                                                                {(() => {
                                                                    const recRaw = suggestCandidateLocations(editFormArea, facilities)
                                                                    const recList = parseCandidateLocations(recRaw).filter(
                                                                        (loc) => !isPlaceholderLocation(loc)
                                                                    )
                                                                    const recSet = new Set(recList)
                                                                    const selectedList = parseCandidateLocations(editFormLessonLocation)

                                                                    const toggleEditFacility = (name: string) => {
                                                                        const clean = name.trim()
                                                                        const exists = selectedList.includes(clean)
                                                                        const next = exists
                                                                            ? selectedList.filter((n) => n !== clean)
                                                                            : [
                                                                                  ...selectedList.filter(
                                                                                      (n) => !isPlaceholderLocation(n)
                                                                                  ),
                                                                                  clean,
                                                                              ]
                                                                        setEditFormLessonLocation(next.join(', '))
                                                                    }

                                                                    return (
                                                                        <>
                                                                            {recList.length > 0 && (
                                                                                <CommandGroup heading="希望エリアからの推奨プール">
                                                                                    {recList.map((recName) => {
                                                                                        const isChecked = selectedList.includes(recName)
                                                                                        return (
                                                                                            <CommandItem
                                                                                                key={`edit-rec-${recName}`}
                                                                                                value={`推奨 ${recName}`}
                                                                                                onSelect={() => toggleEditFacility(recName)}
                                                                                                className="text-xs flex items-center justify-between cursor-pointer py-1.5 px-2"
                                                                                            >
                                                                                                <span className="font-semibold text-sky-900">
                                                                                                    ★ {recName}
                                                                                                </span>
                                                                                                {isChecked && (
                                                                                                    <Check className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                                                                                )}
                                                                                            </CommandItem>
                                                                                        )
                                                                                    })}
                                                                                </CommandGroup>
                                                                            )}
                                                                            <CommandGroup heading="全施設マスタ">
                                                                                {facilities
                                                                                    .filter((f) => !recSet.has(f.name.trim()))
                                                                                    .map((facility) => {
                                                                                        const cleanName = facility.name.trim()
                                                                                        const isChecked = selectedList.includes(cleanName)
                                                                                        return (
                                                                                            <CommandItem
                                                                                                key={facility.id}
                                                                                                value={cleanName}
                                                                                                onSelect={() => toggleEditFacility(cleanName)}
                                                                                                className="text-xs flex items-center justify-between cursor-pointer py-1.5 px-2"
                                                                                            >
                                                                                                <span className="truncate">{cleanName}</span>
                                                                                                {isChecked && (
                                                                                                    <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                                                                                                )}
                                                                                            </CommandItem>
                                                                                        )
                                                                                    })}
                                                                            </CommandGroup>
                                                                        </>
                                                                    )
                                                                })()}
                                                            </CommandList>
                                                        </Command>
                                                    </PopoverContent>
                                                </Popover>
                                                <Input
                                                    id="editLessonLocation"
                                                    placeholder="自由入力・カンマ区切りで複数指定も可能です"
                                                    className="text-[11px] h-8 bg-gray-50/50 border-gray-200 mt-1"
                                                    value={editFormLessonLocation}
                                                    onChange={(e) => setEditFormLessonLocation(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editDatetime1" className="text-xs font-semibold text-gray-700">希望日時 ①</Label>
                                                <Input
                                                    id="editDatetime1"
                                                    placeholder="例: 6/20 10:00-11:00"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormDatetime1}
                                                    onChange={(e) => setEditFormDatetime1(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editDatetime2" className="text-xs font-semibold text-gray-700">希望日時 ②</Label>
                                                <Input
                                                    id="editDatetime2"
                                                    placeholder="例: 6/21 13:00-14:00"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormDatetime2}
                                                    onChange={(e) => setEditFormDatetime2(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editDatetime3" className="text-xs font-semibold text-gray-700">希望日時 ③</Label>
                                                <Input
                                                    id="editDatetime3"
                                                    placeholder="例: 6/22 15:00-16:00"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormDatetime3}
                                                    onChange={(e) => setEditFormDatetime3(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editAvailableTimes" className="text-xs font-semibold text-gray-700">対応可能時間帯（テキスト自由入力）</Label>
                                                <Input
                                                    id="editAvailableTimes"
                                                    placeholder="例: 土日祝終日、平日18時以降"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormAvailableTimes}
                                                    onChange={(e) => setEditFormAvailableTimes(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editFrequency" className="text-xs font-semibold text-gray-700">希望頻度</Label>
                                                <Input
                                                    id="editFrequency"
                                                    placeholder="例: 月2回、毎週水曜日など"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormFrequency}
                                                    onChange={(e) => setEditFormFrequency(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editSkillLevel" className="text-xs font-semibold text-gray-700">泳力レベル</Label>
                                                <Input
                                                    id="editSkillLevel"
                                                    placeholder="例: クロール25m完泳目標"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormSkillLevel}
                                                    onChange={(e) => setEditFormSkillLevel(e.target.value)}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* 2人目の情報（ペアレッスン用） */}
                                    <div className="space-y-4">
                                        <h3 className="text-xs font-bold text-gray-900 border-b pb-1">2人目の情報（ペアレッスンの場合のみ入力）</h3>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editSecondStudentName" className="text-xs font-semibold text-gray-700">2人目のお名前</Label>
                                                <Input
                                                    id="editSecondStudentName"
                                                    placeholder="例: 山田 花子"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormSecondStudentName}
                                                    onChange={(e) => setEditFormSecondStudentName(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editSecondStudentKana" className="text-xs font-semibold text-gray-700">2人目のフリガナ</Label>
                                                <Input
                                                    id="editSecondStudentKana"
                                                    placeholder="例: ヤマダ ハナコ"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormSecondStudentKana}
                                                    onChange={(e) => setEditFormSecondStudentKana(e.target.value)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editSecondStudentGender" className="text-xs font-semibold text-gray-700">2人目の性別</Label>
                                                <Select value={editFormSecondStudentGender} onValueChange={setEditFormSecondStudentGender}>
                                                    <SelectTrigger id="editSecondStudentGender" className="text-xs h-9 bg-gray-50/50 border-gray-200">
                                                        <SelectValue placeholder="性別を選択" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="男性" className="text-xs">男性</SelectItem>
                                                        <SelectItem value="女性" className="text-xs">女性</SelectItem>
                                                        <SelectItem value="その他" className="text-xs">その他</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editSecondStudentBirthDate" className="text-xs font-semibold text-gray-700">2人目の生年月日</Label>
                                                <Input
                                                    id="editSecondStudentBirthDate"
                                                    type="date"
                                                    className="text-xs h-9 bg-gray-50/50 border-gray-200"
                                                    value={editFormSecondStudentBirthDate}
                                                    onChange={(e) => setEditFormSecondStudentBirthDate(e.target.value)}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* 特記事項・その他 */}
                                    <div className="space-y-4">
                                        <h3 className="text-xs font-bold text-gray-900 border-b pb-1">その他情報</h3>
                                        <div className="space-y-4">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="editNotes" className="text-xs font-semibold text-gray-700">特記事項 / ご要望 / 課題感</Label>
                                                <Textarea
                                                    id="editNotes"
                                                    value={editFormNotes}
                                                    onChange={(e) => setEditFormNotes(e.target.value)}
                                                    placeholder="特記事項があれば入力してください"
                                                    className="text-xs min-h-[60px]"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                     {/* 体験料支払いURL（アサイン確定時・担当コーチ設定時） */}
                                    {(editFormStatus === '体験確定' || modalPaymentLink) && (
                                        <div className="bg-emerald-50/70 p-3.5 rounded-lg border border-emerald-200 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <Label className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                                                    <CreditCard className="w-4 h-4 text-emerald-600" />
                                                    体験レッスン決済URL（クレジットカード事前決済）
                                                </Label>
                                                {modalPaymentLink && (
                                                    <a
                                                        href={modalPaymentLink}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-[11px] text-emerald-700 hover:text-emerald-900 font-semibold flex items-center gap-1 hover:underline"
                                                    >
                                                        <ExternalLink className="w-3 h-3" />
                                                        決済ページを開く
                                                    </a>
                                                )}
                                            </div>
                                            <div className="flex gap-2 items-center">
                                                <Input
                                                    readOnly
                                                    value={loadingModalPaymentLink ? '決済URLを取得・生成中...' : (modalPaymentLink || '未発行（右のボタンで発行できます）')}
                                                    className="text-xs font-mono bg-white h-9 border-emerald-200 text-gray-700 select-all"
                                                />
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-9 px-3.5 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1 shadow-2xs"
                                                    disabled={loadingModalPaymentLink || !editingLeadId}
                                                    onClick={async () => {
                                                        if (!editingLeadId) return
                                                        setLoadingModalPaymentLink(true)
                                                        try {
                                                            const res = await getOrCreateTrialPaymentUrlAction(editingLeadId)
                                                            if (res.success && res.paymentLink) {
                                                                setModalPaymentLink(res.paymentLink)
                                                                await navigator.clipboard.writeText(res.paymentLink)
                                                                toast.success('💳 体験料決済URLをコピーしました！', {
                                                                    description: `${res.studentName || 'お客様'}様 (${res.amount ? res.amount.toLocaleString() + '円' : ''})\n${res.paymentLink}`
                                                                })
                                                            } else {
                                                                toast.error(res.error || '決済URLの発行に失敗しました')
                                                            }
                                                        } catch {
                                                            toast.error('エラーが発生しました')
                                                        } finally {
                                                            setLoadingModalPaymentLink(false)
                                                        }
                                                    }}
                                                >
                                                    {loadingModalPaymentLink ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : (
                                                        <Copy className="w-3.5 h-3.5" />
                                                    )}
                                                    {modalPaymentLink ? 'URLをコピー' : 'URLを発行してコピー'}
                                                </Button>
                                            </div>
                                            <p className="text-[10px] text-emerald-700/80">
                                                ※顧客へ手動で案内する場合や、LINE以外の方法（メール・SMS等）でお支払いリンクを渡す際にご使用ください。
                                            </p>
                                        </div>
                                    )}

                                    {/* 顧客通知・レッスン時間設定 */}
                                    <div className="space-y-2 border-t pt-4">
                                        <div className="flex items-center space-x-2">
                                            <Switch
                                                id="editSendCustomerNotification"
                                                checked={editFormSendCustomerNotification}
                                                onCheckedChange={setEditFormSendCustomerNotification}
                                            />
                                            <Label htmlFor="editSendCustomerNotification" className="text-xs font-semibold text-gray-700 cursor-pointer">
                                                アサイン確定時に顧客へ自動LINE通知を送信する
                                            </Label>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                            <Switch
                                                id="editIs90Min"
                                                checked={editFormIs90Min}
                                                onCheckedChange={setEditFormIs90Min}
                                            />
                                            <Label htmlFor="editIs90Min" className="text-xs font-semibold text-amber-800 cursor-pointer">
                                                90分体験レッスン希望（希望がある場合のみON／標準は60分）
                                            </Label>
                                        </div>
                                    </div>

                                    <DialogFooter className="border-t pt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                                        <div className="flex items-center gap-2 w-full sm:w-auto">
                                            {(() => {
                                                const currentLead = leads.find(l => l.id === editingLeadId)
                                                if (!currentLead || currentLead.assigned_coach_id) return null
                                                const isSending = sendingStates[currentLead.id]
                                                return (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="text-xs h-9 px-4 font-semibold bg-blue-600 hover:bg-blue-700 text-white gap-1 w-full sm:w-auto"
                                                        disabled={isSending}
                                                        onClick={() => {
                                                            setApprovalDurations((prev) => ({
                                                                ...prev,
                                                                [currentLead.id]: editFormIs90Min ? 90 : 60,
                                                            }))
                                                            setIsEditDialogOpen(false)
                                                            handleOpenPreDispatchDialog(
                                                                {
                                                                    ...currentLead,
                                                                    area: editFormArea.trim() || currentLead.area,
                                                                    notes: applyLeadDurationTag(
                                                                        editFormNotes.trim() || currentLead.notes,
                                                                        editFormIs90Min ? 90 : 60
                                                                    ),
                                                                },
                                                                'dispatch',
                                                                editFormLessonLocation
                                                            )
                                                        }}
                                                    >
                                                        {isSending ? (
                                                            <Loader2 className="h-3 w-3 animate-spin" />
                                                        ) : (
                                                            <Send className="h-3 w-3" />
                                                        )}
                                                        {currentLead.status === '募集開始' ? '場所を確認して再案内' : '場所を確認して一斉案内（承認）'}
                                                    </Button>
                                                )
                                            })()}
                                        </div>
                                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="text-xs h-9 px-4 font-semibold"
                                                onClick={() => setIsEditDialogOpen(false)}
                                            >
                                                キャンセル
                                            </Button>
                                            <Button
                                                type="submit"
                                                size="sm"
                                                disabled={updatingLead}
                                                className="text-xs h-9 px-5 font-semibold"
                                            >
                                                {updatingLead ? '更新中...' : '案件を更新する'}
                                            </Button>
                                        </div>
                                    </DialogFooter>
                                </form>
                            </DialogContent>
                        </Dialog>

                        {/* アサイン実行ダイアログ */}
                        <Dialog open={isAssignDialogOpen} onOpenChange={(open) => {
                            setIsAssignDialogOpen(open)
                            if (!open) setAssigningLead(null)
                        }}>
                            <DialogContent className="max-w-md">
                                {(() => {
                                    const isCurrentAssigned = Boolean(assigningLead?.assigned_coach_id)
                                    const isConsultingLead = assigningLead?.status === LEAD_CONSULTATION_STATUS
                                    const currentCoach = assigningLead?.assigned_coach_id ? coaches.find(c => c.id === assigningLead.assigned_coach_id) : null
                                    const selectedCoach = coaches.find(c => c.id === assignTargetCoachId)
                                    const isChangingCoach = Boolean(isCurrentAssigned && assignTargetCoachId && assignTargetCoachId !== assigningLead?.assigned_coach_id)
                                    const leadIsUndecided = assigningLead ? isUndecidedScheduleLead(assigningLead) : false

                                    return (
                                        <>
                                            <DialogHeader>
                                                <DialogTitle className="text-base font-bold flex items-center gap-2">
                                                    {isConsultingLead ? (
                                                        <>
                                                            <CalendarCheck className="h-4 w-4 text-indigo-600 shrink-0" />
                                                            <span>日程相談中の本確定 ／ 担当変更</span>
                                                        </>
                                                    ) : isCurrentAssigned ? (
                                                        <>
                                                            <span className="p-1 rounded bg-blue-100 text-blue-700">🔄</span>
                                                            担当コーチの変更（再アサイン）
                                                        </>
                                                    ) : (
                                                        '体験レッスンの担当アサイン'
                                                    )}
                                                </DialogTitle>
                                                <p className="text-xs text-gray-500 mt-1">
                                                    {isConsultingLead
                                                        ? '相談で決まった日時・会場を入力して「体験確定（決済リンク送信）」にするか、別のコーチへ変更できます。'
                                                        : isCurrentAssigned
                                                          ? 'アサイン済みの案件です。別のコーチに変更してスケジュールと通知を更新します。'
                                                          : '「日程相談中として担当先行割当（コーチLINE開示）」または「合意済み日時で体験確定（決済リンク送信）」を選べます。'}
                                                </p>
                                            </DialogHeader>

                                            {assigningLead && (
                                                <div className="space-y-4 py-2">
                                                    {/* アサインモード選択（未確定案件または日程相談中案件で切替可能） */}
                                                    {assigningLead.status !== '体験確定' && (
                                                        <div className="space-y-1.5">
                                                            <Label className="text-xs font-semibold text-gray-700">
                                                                アサイン方式を選択
                                                            </Label>
                                                            <div className="grid grid-cols-1 gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setAssignMode('consultation')}
                                                                    className={`text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                                                                        assignMode === 'consultation'
                                                                            ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500'
                                                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                                                    }`}
                                                                >
                                                                    <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                                                                        <MessageCircle className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                                                                        <span>
                                                                            日時未定のまま「日程相談中」として担当割当
                                                                        </span>
                                                                        {leadIsUndecided && !isConsultingLead && (
                                                                            <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-bold">
                                                                                推奨
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                                                                        担当コーチの公式LINE URLをお客様へ先行案内し、直接日程・プールを相談してもらいます（決済リンクはまだ送りません）。
                                                                    </p>
                                                                </button>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => setAssignMode('confirmed')}
                                                                    className={`text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                                                                        assignMode === 'confirmed'
                                                                            ? 'border-emerald-600 bg-emerald-50/60 ring-1 ring-emerald-600'
                                                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                                                    }`}
                                                                >
                                                                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                                                                        <CalendarCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                                                        <span>
                                                                            合意済み日時で「体験確定」（決済リンク送信）
                                                                        </span>
                                                                    </div>
                                                                    <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                                                                        具体的な日時・会場を確定し、スケジュール・Googleカレンダー登録と¥6,000事前決済リンクの送信を行います。
                                                                    </p>
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* アサイン済みアラート表示 */}
                                                    {isCurrentAssigned && currentCoach && (
                                                        <div className="p-2.5 rounded-lg bg-blue-50/80 border border-blue-200 text-xs space-y-1">
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-[11px] font-bold text-blue-800">現在の担当:</span>
                                                                <span className="font-bold text-blue-950 text-xs">
                                                                    {currentCoach.full_name} コーチ
                                                                    {isConsultingLead ? '（日程相談中）' : ''}
                                                                </span>
                                                            </div>
                                                            {isChangingCoach && selectedCoach && (
                                                                <div className="pt-1 text-[11px] font-bold text-emerald-700 flex items-center gap-1 border-t border-blue-200/60">
                                                                    <span>➔ 変更先:</span>
                                                                    <span className="underline">{selectedCoach.full_name} コーチ</span>
                                                                    <span>に変更されます</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* 顧客情報カード */}
                                                    <div className="bg-gray-50 p-3 rounded-md border border-gray-100 space-y-1">
                                                        <div className="flex items-center justify-between">
                                                            <span className="font-bold text-xs text-gray-900">
                                                                {assigningLead.name} 様
                                                            </span>
                                                            <span className="text-[11px] text-gray-500">
                                                                {assigningLead.gender || '性別未設定'} {calculateAge(assigningLead.birth_date) ? `(${calculateAge(assigningLead.birth_date)}歳)` : ''}
                                                            </span>
                                                        </div>
                                                        {assigningLead.area && (
                                                            <div className="text-[11px] text-gray-600 flex items-center gap-1">
                                                                <MapPin className="h-3 w-3 text-gray-400 shrink-0" />
                                                                <span>希望エリア: {assigningLead.area}</span>
                                                            </div>
                                                        )}
                                                        {assigningLead.available_times && (
                                                            <div className="text-[11px] text-indigo-800 font-medium whitespace-pre-wrap">
                                                                希望時間帯: {assigningLead.available_times}
                                                            </div>
                                                        )}
                                                        {assigningLead.skill_level && (
                                                            <div className="text-[11px] text-gray-500">
                                                                泳力: {assigningLead.skill_level}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* 担当コーチ選択（検索・自動フィルタリング対応） */}
                                                    <div className="space-y-1.5">
                                                        <Label htmlFor="assignCoachSelect" className="text-xs font-semibold text-gray-700">
                                                            {isCurrentAssigned && !isConsultingLead ? '新しい担当コーチを選択' : '担当コーチ'} <span className="text-destructive">*</span>
                                                        </Label>
                                                        <Popover open={assignCoachSearchOpen} onOpenChange={setAssignCoachSearchOpen} modal={false}>
                                                            <PopoverTrigger asChild>
                                                                <Button
                                                                    id="assignCoachSelect"
                                                                    type="button"
                                                                    variant="outline"
                                                                    role="combobox"
                                                                    aria-expanded={assignCoachSearchOpen}
                                                                    className="w-full justify-between text-xs h-9 bg-white border-gray-200 font-normal"
                                                                >
                                                                    {selectedCoach ? (
                                                                        <span className="truncate font-medium">
                                                                            {selectedCoach.full_name}
                                                                            {isCurrentAssigned && selectedCoach.id === assigningLead.assigned_coach_id ? '（現在の担当）' : ''}
                                                                            {' '}
                                                                            <span className="text-[10px] text-gray-400 font-normal">
                                                                                ({selectedCoach.role === 'admin' ? '管理者' : selectedCoach.role === 'owner' ? 'オーナー' : 'コーチ'})
                                                                            </span>
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-muted-foreground">担当コーチを選択してください</span>
                                                                    )}
                                                                    <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                                                                </Button>
                                                            </PopoverTrigger>
                                                            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                                                                <Command>
                                                                    <CommandInput placeholder="コーチ名で検索..." className="h-8 text-xs" autoFocus />
                                                                    <CommandList className="max-h-60 overflow-y-auto">
                                                                        <CommandEmpty className="py-3 text-center text-xs text-gray-500">
                                                                            該当するコーチが見つかりません
                                                                        </CommandEmpty>
                                                                        <CommandGroup>
                                                                            {coaches.map((c) => {
                                                                                const roleLabel = c.role === 'admin' ? '管理者' : c.role === 'owner' ? 'オーナー' : 'コーチ'
                                                                                const isSelected = assignTargetCoachId === c.id
                                                                                return (
                                                                                    <CommandItem
                                                                                        key={c.id}
                                                                                        value={`${c.full_name || ''} ${c.full_name_kana || ''} ${roleLabel}`}
                                                                                        onSelect={() => {
                                                                                            setAssignTargetCoachId(c.id)
                                                                                            setAssignCoachSearchOpen(false)
                                                                                        }}
                                                                                        className="text-xs flex items-center justify-between cursor-pointer py-2 px-2"
                                                                                    >
                                                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                                                            <Check
                                                                                                className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'opacity-100 text-primary' : 'opacity-0'}`}
                                                                                            />
                                                                                            <span className="font-medium truncate">
                                                                                                {c.full_name}
                                                                                                {isCurrentAssigned && c.id === assigningLead.assigned_coach_id ? '（現在の担当）' : ''}
                                                                                            </span>
                                                                                        </div>
                                                                                        <span className="text-[10px] text-gray-400 shrink-0 ml-2">
                                                                                            {roleLabel}
                                                                                        </span>
                                                                                    </CommandItem>
                                                                                )
                                                                            })}
                                                                        </CommandGroup>
                                                                    </CommandList>
                                                                </Command>
                                                            </PopoverContent>
                                                        </Popover>
                                                    </div>

                                                    {assignMode === 'consultation' ? (
                                                        <div className="space-y-3">
                                                            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-xs text-indigo-950 space-y-1">
                                                                <p className="font-bold">
                                                                    日程相談開始時の自動アクション
                                                                </p>
                                                                <p className="text-[11px] text-indigo-900 leading-relaxed">
                                                                    ・お客様へ担当コーチの公式LINE追加ボタン＋Web日程相談URLを自動送信します。
                                                                    <br />
                                                                    ・担当コーチへお客様詳細と「日時本確定（ログイン不要）」リンクを送信します。
                                                                    <br />
                                                                    ・日時が決まるまで体験料の請求スケジュールは作成されません。
                                                                </p>
                                                            </div>
                                                            <div className="space-y-1">
                                                                <Label htmlFor="assignConsultNote" className="text-xs font-semibold text-gray-700">
                                                                    引き継ぎ・相談メモ（任意）
                                                                </Label>
                                                                <Textarea
                                                                    id="assignConsultNote"
                                                                    rows={2}
                                                                    value={assignConsultationNote}
                                                                    onChange={(e) => setAssignConsultationNote(e.target.value)}
                                                                    placeholder="例：土曜午前または水曜夕方で調整ご希望です"
                                                                    className="text-xs bg-white border-gray-200"
                                                                />
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            {/* 2名申込時の受講形式選択 */}
                                                            {assigningLead.second_student_name && (
                                                                <div className="space-y-2 p-2.5 bg-blue-50/60 rounded-md border border-blue-200">
                                                                    <div className="flex items-center justify-between">
                                                                        <Label className="text-xs font-bold text-blue-900">
                                                                            受講形式（2名申込）
                                                                        </Label>
                                                                        <span className="text-[10px] text-blue-600 bg-blue-100 px-1.5 py-0.5 rounded font-medium">
                                                                            2人目: {assigningLead.second_student_name} 様
                                                                        </span>
                                                                    </div>
                                                                    <RadioGroup
                                                                        value={assignSplitIndividual ? 'individual' : 'pair'}
                                                                        onValueChange={(val) => setAssignSplitIndividual(val === 'individual')}
                                                                        className="space-y-1.5"
                                                                    >
                                                                        <div className="flex items-start space-x-2 bg-white p-2 rounded border border-blue-100 cursor-pointer">
                                                                            <RadioGroupItem value="individual" id="r-indiv" className="mt-0.5" />
                                                                            <Label htmlFor="r-indiv" className="text-xs cursor-pointer flex-1">
                                                                                <div className="font-semibold text-gray-900">
                                                                                    一人ずつ1時間（個別受講・計2時間）
                                                                                </div>
                                                                                <div className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                                                                                    1人目 1時間 / 2人目 1時間 でスケジュールを2枠連続で自動登録します。
                                                                                </div>
                                                                            </Label>
                                                                        </div>
                                                                        <div className="flex items-start space-x-2 bg-white p-2 rounded border border-gray-100 cursor-pointer">
                                                                            <RadioGroupItem value="pair" id="r-pair" className="mt-0.5" />
                                                                            <Label htmlFor="r-pair" className="text-xs cursor-pointer flex-1">
                                                                                <div className="font-semibold text-gray-900">
                                                                                    2名同時受講（ペアレッスン・1枠）
                                                                                </div>
                                                                                <div className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                                                                                    1つの枠（60分または90分）で2名同時に受講します。
                                                                                </div>
                                                                            </Label>
                                                                        </div>
                                                                    </RadioGroup>
                                                                </div>
                                                            )}

                                                            {/* 確定体験日時 */}
                                                            {(() => {
                                                                const assignDuration: LessonDurationMinutes =
                                                                    isNinetyMinuteLead(assigningLead.notes) ||
                                                                    assigningLead.confirmed_datetime?.includes('90分')
                                                                        ? 90
                                                                        : 60
                                                                const endTimeLabel = minutesToTime(
                                                                    assignStartHour * 60 + assignStartMinute + assignDuration
                                                                )
                                                                const concreteChoices = [
                                                                    { label: '第1希望', val: assigningLead.datetime1 },
                                                                    { label: '第2希望', val: assigningLead.datetime2 },
                                                                    { label: '第3希望', val: assigningLead.datetime3 },
                                                                ].filter(
                                                                    (d) =>
                                                                        d.val &&
                                                                        !isUndecidedScheduleLead({ datetime1: d.val })
                                                                )

                                                                return (
                                                                    <div className="space-y-2">
                                                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                                                            <Label htmlFor="assignDate" className="text-xs font-semibold text-gray-700">
                                                                                確定体験日時 <span className="text-destructive">*</span>
                                                                            </Label>
                                                                            {assignDuration === 90 ? (
                                                                                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded whitespace-nowrap">
                                                                                    90分希望案件（自動設定）
                                                                                </span>
                                                                            ) : (
                                                                                <span className="text-[10px] text-gray-400">
                                                                                    標準60分・開始時刻を選ぶと自動反映
                                                                                </span>
                                                                            )}
                                                                        </div>

                                                                        {concreteChoices.length > 0 && (
                                                                            <div className="flex flex-wrap gap-1">
                                                                                {concreteChoices.map((d, idx) => (
                                                                                    <button
                                                                                        key={idx}
                                                                                        type="button"
                                                                                        className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 hover:bg-blue-100 transition-colors text-left cursor-pointer font-medium"
                                                                                        onClick={() => {
                                                                                            const parsed = parseLeadDateTime(d.val)
                                                                                            const initTime = getInitialStartTime(d.val)
                                                                                            const nextDatePart = parsed?.dateStr || assignDatePart
                                                                                            setAssignDatePart(nextDatePart)
                                                                                            setAssignStartHour(initTime.hour)
                                                                                            setAssignStartMinute(initTime.minute)
                                                                                            if (nextDatePart) {
                                                                                                setAssignConfirmedDate(
                                                                                                    buildConfirmedDateTime(
                                                                                                        nextDatePart,
                                                                                                        initTime.hour,
                                                                                                        initTime.minute,
                                                                                                        assignDuration
                                                                                                    )
                                                                                                )
                                                                                            } else if (d.val && hasConfirmedTimeRange(d.val)) {
                                                                                                setAssignConfirmedDate(d.val)
                                                                                            }
                                                                                        }}
                                                                                    >
                                                                                        {d.label}: {d.val}
                                                                                    </button>
                                                                                ))}
                                                                            </div>
                                                                        )}

                                                                        {/* 日付＋開始時刻（時・分）設定UI */}
                                                                        <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                                                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                                                                                <div>
                                                                                    <span className="text-[10px] font-semibold text-gray-600 block mb-1">レッスン日</span>
                                                                                    <Input
                                                                                        type="date"
                                                                                        value={assignDatePart}
                                                                                        onChange={(e) => {
                                                                                            const nextDate = e.target.value
                                                                                            setAssignDatePart(nextDate)
                                                                                            setAssignConfirmedDate(
                                                                                                buildConfirmedDateTime(
                                                                                                    nextDate,
                                                                                                    assignStartHour,
                                                                                                    assignStartMinute,
                                                                                                    assignDuration
                                                                                                )
                                                                                            )
                                                                                        }}
                                                                                        className="h-8 text-xs bg-white border-gray-200"
                                                                                    />
                                                                                </div>
                                                                                <div>
                                                                                    <span className="text-[10px] font-semibold text-gray-600 block mb-1">開始時刻</span>
                                                                                    <div className="flex items-center gap-1">
                                                                                        <Select
                                                                                            value={String(assignStartHour)}
                                                                                            onValueChange={(val) => {
                                                                                                const nextH = Number(val)
                                                                                                setAssignStartHour(nextH)
                                                                                                if (assignDatePart) {
                                                                                                    setAssignConfirmedDate(
                                                                                                        buildConfirmedDateTime(
                                                                                                            assignDatePart,
                                                                                                            nextH,
                                                                                                            assignStartMinute,
                                                                                                            assignDuration
                                                                                                        )
                                                                                                    )
                                                                                                }
                                                                                            }}
                                                                                        >
                                                                                            <SelectTrigger className="h-8 text-xs bg-white border-gray-200 flex-1">
                                                                                                <SelectValue />
                                                                                            </SelectTrigger>
                                                                                            <SelectContent className="max-h-56">
                                                                                                {START_HOUR_OPTIONS.map((h) => (
                                                                                                    <SelectItem key={h} value={String(h)} className="text-xs">
                                                                                                        {String(h).padStart(2, '0')}時
                                                                                                    </SelectItem>
                                                                                                ))}
                                                                                            </SelectContent>
                                                                                        </Select>
                                                                                        <span className="text-xs font-bold text-slate-500">:</span>
                                                                                        <Select
                                                                                            value={String(assignStartMinute)}
                                                                                            onValueChange={(val) => {
                                                                                                const nextM = Number(val)
                                                                                                setAssignStartMinute(nextM)
                                                                                                if (assignDatePart) {
                                                                                                    setAssignConfirmedDate(
                                                                                                        buildConfirmedDateTime(
                                                                                                            assignDatePart,
                                                                                                            assignStartHour,
                                                                                                            nextM,
                                                                                                            assignDuration
                                                                                                        )
                                                                                                    )
                                                                                                }
                                                                                            }}
                                                                                        >
                                                                                            <SelectTrigger className="h-8 text-xs bg-white border-gray-200 flex-1">
                                                                                                <SelectValue />
                                                                                            </SelectTrigger>
                                                                                            <SelectContent className="max-h-56">
                                                                                                {START_MINUTE_OPTIONS.map((m) => (
                                                                                                    <SelectItem key={m} value={String(m)} className="text-xs">
                                                                                                        {String(m).padStart(2, '0')}分
                                                                                                    </SelectItem>
                                                                                                ))}
                                                                                            </SelectContent>
                                                                                        </Select>
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                            <div className="text-[11px] font-semibold text-slate-700">
                                                                                終了時刻（自動）: 〜 {endTimeLabel}（{assignDuration}分）
                                                                            </div>
                                                                        </div>

                                                                        <Input
                                                                            id="assignDate"
                                                                            placeholder="上のカレンダーからレッスン日を選択してください（例: 2026-12-28 10:00〜11:00）"
                                                                            className="text-xs h-9 bg-white border-gray-200"
                                                                            value={assignConfirmedDate}
                                                                            onChange={(e) => setAssignConfirmedDate(e.target.value)}
                                                                        />
                                                                    </div>
                                                                )
                                                            })()}

                                                            {/* 確定体験場所（施設マスタから検索・自動フィルタリング選択） */}
                                                            <div className="space-y-1.5">
                                                                <div className="flex items-center justify-between">
                                                                    <Label htmlFor="assignLocation" className="text-xs font-semibold text-gray-700">
                                                                        確定体験場所 <span className="text-destructive">*</span>
                                                                    </Label>
                                                                    {assigningLead.lesson_location && (
                                                                        <button
                                                                            type="button"
                                                                            className="text-[10px] text-blue-600 hover:underline cursor-pointer"
                                                                            onClick={() => setAssignConfirmedLocation(assigningLead.lesson_location || '')}
                                                                        >
                                                                            設定済場所を反映
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                <Popover open={assignLocationSearchOpen} onOpenChange={setAssignLocationSearchOpen} modal={false}>
                                                                    <PopoverTrigger asChild>
                                                                        <Button
                                                                            id="assignLocation"
                                                                            type="button"
                                                                            variant="outline"
                                                                            role="combobox"
                                                                            aria-expanded={assignLocationSearchOpen}
                                                                            className="w-full justify-between text-xs h-9 bg-white border-gray-200 font-normal"
                                                                        >
                                                                            {assignConfirmedLocation ? (
                                                                                <span className="truncate font-medium">
                                                                                    {assignConfirmedLocation}
                                                                                </span>
                                                                            ) : (
                                                                                <span className="text-muted-foreground">施設マスタから選択してください</span>
                                                                            )}
                                                                            <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                                                                        </Button>
                                                                    </PopoverTrigger>
                                                                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                                                                        <Command>
                                                                            <CommandInput placeholder="施設名で検索..." className="h-8 text-xs" autoFocus />
                                                                            <CommandList className="max-h-60 overflow-y-auto">
                                                                                <CommandEmpty className="py-3 text-center text-xs text-gray-500">
                                                                                    該当する施設が見つかりません
                                                                                </CommandEmpty>
                                                                                <CommandGroup>
                                                                                    {facilities.map((facility) => {
                                                                                        const isSelected = assignConfirmedLocation === facility.name
                                                                                        return (
                                                                                            <CommandItem
                                                                                                key={facility.id}
                                                                                                value={facility.name}
                                                                                                onSelect={() => {
                                                                                                    setAssignConfirmedLocation(facility.name)
                                                                                                    setAssignLocationSearchOpen(false)
                                                                                                }}
                                                                                                className="text-xs flex items-center justify-between cursor-pointer py-2 px-2"
                                                                                            >
                                                                                                <div className="flex items-center gap-1.5 min-w-0">
                                                                                                    <Check
                                                                                                        className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'opacity-100 text-primary' : 'opacity-0'}`}
                                                                                                    />
                                                                                                    <span className="font-medium truncate">
                                                                                                        {facility.name}
                                                                                                    </span>
                                                                                                </div>
                                                                                            </CommandItem>
                                                                                        )
                                                                                    })}
                                                                                </CommandGroup>
                                                                            </CommandList>
                                                                        </Command>
                                                                    </PopoverContent>
                                                                </Popover>
                                                            </div>
                                                        </>
                                                    )}
                                                </div>
                                            )}

                                            <DialogFooter className="gap-2 pt-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => setIsAssignDialogOpen(false)}
                                                    className="text-xs h-9"
                                                >
                                                    キャンセル
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    disabled={isAssigning}
                                                    onClick={handleExecuteAdminAssign}
                                                    className={`text-xs h-9 px-5 font-semibold ${
                                                        assignMode === 'consultation'
                                                            ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                                            : isCurrentAssigned && !isConsultingLead
                                                              ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                                              : ''
                                                    }`}
                                                >
                                                    {isAssigning
                                                        ? '処理中...'
                                                        : assignMode === 'consultation'
                                                          ? '「日程相談中」として担当割当する'
                                                          : isConsultingLead && !isChangingCoach
                                                            ? 'この日時・場所で体験確定する'
                                                            : isCurrentAssigned
                                                              ? '別のコーチに変更して確定する'
                                                              : '体験確定としてアサインする'}
                                                </Button>
                                            </DialogFooter>
                                        </>
                                    )
                                })()}
                            </DialogContent>
                        </Dialog>
                    </div>

                    {/* キーワード検索ボックス */}
                    <div className="relative min-w-0">
                        <Search
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                            aria-hidden="true"
                        />
                        <Input
                            type="search"
                            aria-label="申込リードをキーワード検索"
                            placeholder="氏名・フリガナ・エリア・予定プール・電話番号で検索..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="h-11 sm:h-10 pl-9 pr-11 text-sm sm:text-xs bg-white border-slate-200/80 rounded-xl shadow-2xs"
                        />
                        {searchQuery.length > 0 && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="検索キーワードをクリア"
                                onClick={() => setSearchQuery('')}
                                className="absolute right-0 top-1/2 -translate-y-1/2 h-11 w-11 min-h-[44px] min-w-[44px] text-slate-400 hover:text-slate-700 rounded-xl"
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </Button>
                        )}
                    </div>

                    {/* 共通エリア絞り込みバー（statusFilter＋検索後の件数を基準に算出） */}
                    <LeadAreaFilterBar
                        regionFilter={regionFilter}
                        onRegionFilterChange={(next) => {
                            setRegionFilter(next)
                            if (next !== 'osaka') {
                                setOsakaSubFilter('all')
                            }
                        }}
                        osakaSubFilter={effectiveOsakaSubFilter}
                        onOsakaSubFilterChange={setOsakaSubFilter}
                        regionCounts={regionCounts}
                        osakaSubCounts={osakaSubCounts}
                        totalCount={statusAndSearchLeads.length}
                    />

                    {/* デスクトップ向けテーブルビュー（768px以上） */}
                    <AdminLeadsDesktopTable
                        loading={loading}
                        leads={filteredLeads}
                        coaches={coaches}
                        facilities={facilities}
                        allLeadProposals={allLeadProposals}
                        leadNotificationSummaries={leadNotificationSummaries}
                        pendingConsultationClaims={pendingConsultationClaims}
                        approvingClaimStates={approvingClaimStates}
                        onApproveConsultationClaim={handleApproveConsultationClaim}
                        regionFilter={regionFilter}
                        onSelectRegionFilter={(next) => {
                            setRegionFilter(next)
                            if (next !== 'osaka') {
                                setOsakaSubFilter('all')
                            }
                        }}
                        onResetAllFilters={handleResetAllFilters}
                        hasActiveFilter={hasActiveFilter}
                        highlightedLeadId={highlightedLeadId}
                        approvalDurations={approvalDurations}
                        onApprovalDurationChange={(leadId, duration) =>
                            setApprovalDurations((prev) => ({ ...prev, [leadId]: duration }))
                        }
                        sendingStates={sendingStates}
                        completingStates={completingStates}
                        cancelingStates={cancelingStates}
                        copyingPaymentUrl={copyingPaymentUrl}
                        onOpenEditDialog={handleOpenEditDialog}
                        onOpenAssignDialog={handleOpenAssignDialog}
                        onOpenProposalDialog={(lead) => {
                            setProposalDialogLead(lead)
                            setIsProposalDialogOpen(true)
                        }}
                        onOpenPreDispatchDialog={(lead, mode) =>
                            handleOpenPreDispatchDialog(lead, mode)
                        }
                        onOpenBroadcastDialog={(lead) => {
                            setBroadcastDialogLead(lead)
                            setIsBroadcastDialogOpen(true)
                        }}
                        onApproveAndDispatch={(leadId) => {
                            const target = leads.find((l) => l.id === leadId)
                            if (target) handleOpenPreDispatchDialog(target, 'dispatch')
                        }}
                        onCompleteManually={handleCompleteManually}
                        onCancelAssignment={(leadId) => {
                            const target = leads.find((l) => l.id === leadId)
                            if (target) handleOpenCancelDialog(target)
                        }}
                        onCopyPaymentUrl={handleCopyPaymentUrl}
                    />

                    {/* モバイル向けカードビュー（360px〜767px） */}
                    <AdminLeadsMobileCard
                        loading={loading}
                        leads={filteredLeads}
                        coaches={coaches}
                        facilities={facilities}
                        allLeadProposals={allLeadProposals}
                        leadNotificationSummaries={leadNotificationSummaries}
                        pendingConsultationClaims={pendingConsultationClaims}
                        approvingClaimStates={approvingClaimStates}
                        onApproveConsultationClaim={handleApproveConsultationClaim}
                        regionFilter={regionFilter}
                        onSelectRegionFilter={(next) => {
                            setRegionFilter(next)
                            if (next !== 'osaka') {
                                setOsakaSubFilter('all')
                            }
                        }}
                        onResetAllFilters={handleResetAllFilters}
                        hasActiveFilter={hasActiveFilter}
                        highlightedLeadId={highlightedLeadId}
                        approvalDurations={approvalDurations}
                        onApprovalDurationChange={(leadId, duration) =>
                            setApprovalDurations((prev) => ({ ...prev, [leadId]: duration }))
                        }
                        sendingStates={sendingStates}
                        completingStates={completingStates}
                        cancelingStates={cancelingStates}
                        copyingPaymentUrl={copyingPaymentUrl}
                        onOpenEditDialog={handleOpenEditDialog}
                        onOpenAssignDialog={handleOpenAssignDialog}
                        onOpenProposalDialog={(lead) => {
                            setProposalDialogLead(lead)
                            setIsProposalDialogOpen(true)
                        }}
                        onOpenPreDispatchDialog={(lead, mode) =>
                            handleOpenPreDispatchDialog(lead, mode)
                        }
                        onOpenBroadcastDialog={(lead) => {
                            setBroadcastDialogLead(lead)
                            setIsBroadcastDialogOpen(true)
                        }}
                        onApproveAndDispatch={(leadId) => {
                            const target = leads.find((l) => l.id === leadId)
                            if (target) handleOpenPreDispatchDialog(target, 'dispatch')
                        }}
                        onCompleteManually={handleCompleteManually}
                        onCancelAssignment={(leadId) => {
                            const target = leads.find((l) => l.id === leadId)
                            if (target) handleOpenCancelDialog(target)
                        }}
                        onCopyPaymentUrl={handleCopyPaymentUrl}
                    />
                </TabsContent>

                <TabsContent value="webhooks" className="outline-none space-y-6">
                    {/* 事務局 承認確認メッセージ送信先スペース設定カード */}
                    <div className="bg-gradient-to-r from-blue-50/90 via-white to-indigo-50/70 p-5 rounded-lg border border-blue-200 shadow-xs space-y-4">
                        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                            <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="p-1 rounded-md bg-blue-600 text-white text-xs">🔔</span>
                                    <h2 className="text-sm font-bold text-gray-900">
                                        事務局 承認確認通知先スペース（体験申込受信時の通知先）
                                    </h2>
                                    <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-full border border-blue-200">
                                        最優先設定
                                    </span>
                                </div>
                                <p className="text-xs text-gray-600 mt-1">
                                    お客様がWebフォーム等から体験レッスンを申し込んだ際に、<strong>「承認・調整メニュー（ワンクリック承認リンク等）」</strong>が届くGoogle Chatスペースを特定・指定します。
                                </p>
                            </div>
                            {approvalWebhookId && (
                                <div className="text-right shrink-0">
                                    <span className="text-[11px] text-gray-500 font-medium">現在の設定先: </span>
                                    <span className="text-xs font-bold text-blue-700 bg-white px-2.5 py-1 rounded-md border border-blue-200 shadow-2xs inline-block">
                                        {webhooks.find(w => w.id === approvalWebhookId)?.space_name || '設定済み'}
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                            <div className="flex-1">
                                <Select value={approvalWebhookId} onValueChange={setApprovalWebhookId}>
                                    <SelectTrigger className="h-9 text-xs bg-white border-blue-300 focus:ring-blue-500">
                                        <SelectValue placeholder="承認メッセージを受信するスペースを選択してください" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {webhooks.filter(w => w.webhook_url?.startsWith('http') && !w.space_name.startsWith('SP_')).map((w) => (
                                            <SelectItem key={w.id} value={w.id} className="text-xs">
                                                {w.space_name} {w.active ? '' : '（現在無効）'}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-9 text-xs px-4 font-semibold bg-blue-600 hover:bg-blue-700 text-white gap-1.5 shadow-2xs cursor-pointer"
                                    disabled={savingApprovalWebhook || !approvalWebhookId}
                                    onClick={handleSaveApprovalWebhook}
                                >
                                    {savingApprovalWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle className="h-3.5 w-3.5" />}
                                    送信先として保存
                                </Button>

                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-9 text-xs px-3 font-semibold border-blue-200 text-blue-700 hover:bg-blue-50 gap-1.5 shadow-2xs cursor-pointer"
                                    disabled={testingApprovalWebhook || !approvalWebhookId}
                                    onClick={handleTestApprovalWebhook}
                                    title="選択したスペースへテストメッセージを送信して受信確認します"
                                >
                                    {testingApprovalWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                                    テスト通知を送信
                                </Button>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* 新規追加フォーム */}
                        <div className="lg:col-span-1 bg-white p-5 rounded-lg border border-gray-200 shadow-xs h-fit space-y-4">
                            <div>
                                <h2 className="text-sm font-bold text-gray-950">新規Webhook登録</h2>
                                <p className="text-[11px] text-gray-400 mt-0.5">Google ChatのWebhook通知先を登録します。</p>
                            </div>
                            
                            <form onSubmit={handleCreateWebhook} className="space-y-3.5">
                                <div className="space-y-1.5">
                                    <Label htmlFor="spaceName" className="text-xs font-semibold text-gray-700">スペース名</Label>
                                    <Input
                                        id="spaceName"
                                        placeholder="例: レッスン案件周知用"
                                        value={newSpaceName}
                                        onChange={(e) => setNewSpaceName(e.target.value)}
                                        required
                                        className="text-xs h-9 bg-gray-50/50 border-gray-200 focus:bg-white transition-colors"
                                    />
                                </div>
                                
                                <div className="space-y-1.5">
                                    <Label htmlFor="webhookUrl" className="text-xs font-semibold text-gray-700">Webhook URL</Label>
                                    <Input
                                        id="webhookUrl"
                                        type="url"
                                        placeholder="https://chat.googleapis.com/v1/spaces/..."
                                        value={newWebhookUrl}
                                        onChange={(e) => setNewWebhookUrl(e.target.value)}
                                        required
                                        className="text-xs h-9 bg-gray-50/50 border-gray-200 focus:bg-white transition-colors"
                                    />
                                </div>
                                
                                <Button type="submit" size="sm" className="w-full text-xs h-9 gap-1 font-semibold mt-4 transition-colors" disabled={creatingWebhook}>
                                    <Plus className="h-3.5 w-3.5" />
                                    登録する
                                </Button>
                            </form>
                        </div>

                        {/* Webhookマスタ一覧テーブル */}
                        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 shadow-xs overflow-hidden">
                            <div className="overflow-x-auto">
                                <Table className="min-w-[650px]">
                                    <TableHeader className="bg-gray-50/70 border-b border-gray-100">
                                        <TableRow>
                                            <TableHead className="w-[180px]">スペース名</TableHead>
                                            <TableHead>Webhook URL</TableHead>
                                            <TableHead className="w-[100px] text-center">有効/無効</TableHead>
                                            <TableHead className="w-[80px] text-right">操作</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {loading ? (
                                            <TableRow>
                                                <TableCell colSpan={4} className="h-24 text-center text-xs text-gray-500">
                                                    読み込み中...
                                                </TableCell>
                                            </TableRow>
                                        ) : webhooks.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={4} className="h-24 text-center text-gray-500 text-xs">
                                                    登録されている通知スペースはありません
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            webhooks.map((w) => (
                                                <TableRow key={w.id} className="hover:bg-gray-50/30 border-b border-gray-100 last:border-b-0">
                                                    <TableCell className="font-semibold text-xs text-gray-950 align-middle">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span>{w.space_name}</span>
                                                            {w.id === approvalWebhookId && (
                                                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-300 shadow-2xs">
                                                                    👑 承認通知先
                                                                </span>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="font-mono text-[10px] text-gray-400 break-all select-all align-middle">
                                                        {maskUrl(w.webhook_url)}
                                                    </TableCell>
                                                    <TableCell className="text-center align-middle">
                                                        <div className="flex justify-center items-center">
                                                            <Switch
                                                                checked={w.active}
                                                                onCheckedChange={(checked) => handleToggleWebhook(w.id, checked)}
                                                            />
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right align-middle">
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-rose-500 hover:text-rose-700 hover:bg-rose-50/50 transition-colors"
                                                            onClick={() => handleDeleteWebhook(w.id)}
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent value="template" className="outline-none">
                    <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-xs space-y-6 max-w-4xl">
                        <div>
                            <h2 className="text-sm font-bold text-gray-950">案件通知テンプレート設定</h2>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                                Google Chatへ案件を通知する際のメッセージ文面を設定します。プレースホルダー（<code>{"{{...}}"}</code>）は自動でリード情報に置換されます。
                            </p>
                        </div>

                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="templateText" className="text-xs font-semibold text-gray-700">テンプレート本文</Label>
                                <textarea
                                    id="templateText"
                                    rows={15}
                                    value={notificationTemplate}
                                    onChange={(e) => setNotificationTemplate(e.target.value)}
                                    placeholder="テンプレートを入力してください..."
                                    className="w-full text-xs font-mono p-3 rounded-md border border-gray-200 bg-gray-50/50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
                                />
                            </div>

                            <div className="bg-gray-50 rounded-lg p-4 border border-gray-100 space-y-2">
                                <h3 className="text-xs font-bold text-gray-800">利用可能なプレースホルダー</h3>
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 text-[11px]">
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{name}}"}</code>
                                        <span className="text-gray-500">顧客氏名</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{gender}}"}</code>
                                        <span className="text-gray-500">顧客性別</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{age}}"}</code>
                                        <span className="text-gray-500">顧客年齢（動的計算）</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{area}}"}</code>
                                        <span className="text-gray-500">希望エリア/駅</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{location}}"}</code>
                                        <span className="text-gray-500">レッスン予定場所</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{datetime1}}"}</code>
                                        <span className="text-gray-500">第1希望日時</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{datetime2}}"}</code>
                                        <span className="text-gray-500">第2希望日時</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{datetime3}}"}</code>
                                        <span className="text-gray-500">第3希望日時</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{skill_level}}"}</code>
                                        <span className="text-gray-500">泳力レベル</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{frequency}}"}</code>
                                        <span className="text-gray-500">希望頻度</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{notes}}"}</code>
                                        <span className="text-gray-500">その他メモ</span>
                                    </div>
                                </div>
                            </div>
                            <div className="flex justify-end pt-2">
                                <Button
                                    onClick={handleSaveTemplate}
                                    disabled={savingTemplate}
                                    className="text-xs h-9 px-6 font-semibold"
                                >
                                    {savingTemplate ? '保存中...' : 'テンプレートを保存'}
                                </Button>
                            </div>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-xs space-y-6 max-w-4xl mt-6">
                        <div>
                            <h2 className="text-sm font-bold text-gray-950">アサイン確定通知テンプレート設定（Google Chat）</h2>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                                コーチがアサイン確定された際に Google Chat へ送信する通知メッセージの文面を設定します。プレースホルダー（<code>{"{{...}}"}</code>）は自動で顧客情報に置換されます。
                            </p>
                        </div>

                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="assignedTemplateText" className="text-xs font-semibold text-gray-700">テンプレート本文</Label>
                                <textarea
                                    id="assignedTemplateText"
                                    rows={10}
                                    value={assignedNotificationTemplate}
                                    onChange={(e) => setAssignedNotificationTemplate(e.target.value)}
                                    placeholder="テンプレートを入力してください..."
                                    className="w-full text-xs font-mono p-3 rounded-md border border-gray-200 bg-gray-50/50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
                                />
                            </div>

                            <div className="bg-gray-50 rounded-lg p-4 border border-gray-100 space-y-2">
                                <h3 className="text-xs font-bold text-gray-800">利用可能なプレースホルダー</h3>
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 text-[11px]">
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{name}}"}</code>
                                        <span className="text-gray-500">顧客氏名</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{coach_name}}"}</code>
                                        <span className="text-gray-500">アサインコーチ氏名</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{confirmed_datetime}}"}</code>
                                        <span className="text-gray-500">確定体験日時</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{confirmed_location}}"}</code>
                                        <span className="text-gray-500">確定体験場所</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{second_student_info}}"}</code>
                                        <span className="text-gray-500">2人目の名前（存在時のみ改行付きで出力）</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{amount}}"}</code>
                                        <span className="text-gray-500">体験レッスン料金</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{payment_link}}"}</code>
                                        <span className="text-gray-500">体験料決済リンクURL</span>
                                    </div>
                                </div>
                            </div>
                            <div className="flex justify-end pt-2">
                                <Button
                                    onClick={handleSaveAssignedTemplate}
                                    disabled={savingAssignedTemplate}
                                    className="text-xs h-9 px-6 font-semibold"
                                >
                                    {savingAssignedTemplate ? '保存中...' : 'テンプレートを保存'}
                                </Button>
                            </div>

                            <div className="border-t pt-4 mt-4 space-y-3">
                                <div>
                                    <h3 className="text-xs font-bold text-gray-900">アサイン確定通知の追加送信先（指定Webhook）</h3>
                                    <p className="text-[10px] text-gray-400 mt-0.5">
                                        元のスレッド返信とは別に、指定したWebhookへ新規メッセージ（スレッド指定なし）として同じアサイン確定通知を送信できます。
                                    </p>
                                </div>
                                <div className="flex gap-2 items-end">
                                    <div className="flex-1 space-y-1.5">
                                        <Label htmlFor="assignedWebhookUrl" className="text-xs font-semibold text-gray-700">追加送信先 Webhook URL</Label>
                                        <Input
                                            id="assignedWebhookUrl"
                                            type="url"
                                            placeholder="https://chat.googleapis.com/v1/spaces/..."
                                            value={assignedWebhookUrl}
                                            onChange={(e) => setAssignedWebhookUrl(e.target.value)}
                                            className="text-xs h-9 bg-gray-50/50 border-gray-200 focus:bg-white transition-colors"
                                        />
                                    </div>
                                    <Button
                                        onClick={handleSaveAssignedWebhookUrl}
                                        disabled={savingAssignedWebhookUrl}
                                        className="text-xs h-9 px-6 font-semibold shrink-0"
                                    >
                                        {savingAssignedWebhookUrl ? '保存中...' : 'Webhookを保存'}
                                    </Button>
                                </div>
                            </div>

                            <div className="border-t pt-4 mt-4 space-y-3">
                                <div>
                                    <h3 className="text-xs font-bold text-gray-900">アサイン確定追加通知（追加送信先・指定Webhook）テンプレート設定</h3>
                                    <p className="text-[10px] text-gray-400 mt-0.5">
                                        追加送信先（指定Webhook）へ送信するアサイン確定メッセージの文面を設定します。未設定の場合は、上記のスレッド返信用テンプレートと同じ内容が送信されます。
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="assignedAdditionalTemplateText" className="text-xs font-semibold text-gray-700">追加通知用テンプレート本文</Label>
                                    <textarea
                                        id="assignedAdditionalTemplateText"
                                        rows={8}
                                        value={assignedAdditionalTemplate}
                                        onChange={(e) => setAssignedAdditionalTemplate(e.target.value)}
                                        placeholder="テンプレートを入力してください..."
                                        className="w-full text-xs font-mono p-3 rounded-md border border-gray-200 bg-gray-50/50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
                                    />
                                </div>
                                <div className="flex justify-end pt-1">
                                    <Button
                                        onClick={handleSaveAssignedAdditionalTemplate}
                                        disabled={savingAssignedAdditionalTemplate}
                                        className="text-xs h-9 px-6 font-semibold"
                                    >
                                        {savingAssignedAdditionalTemplate ? '保存中...' : '追加通知用テンプレートを保存'}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-xs space-y-6 max-w-4xl mt-6">
                        <div>
                            <h2 className="text-sm font-bold text-gray-950">コーチ連絡用スペース宛て アサイン詳細通知テンプレート設定（Google Chat）</h2>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                                アサイン確定時に、担当コーチ個別のGoogle Chatスペースへ送信する案件詳細メッセージの文面を設定します。プレースホルダー（<code>{"{{...}}"}</code>）は自動で顧客情報に置換されます。
                            </p>
                        </div>

                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="assignedCoachTemplateText" className="text-xs font-semibold text-gray-700">テンプレート本文</Label>
                                <textarea
                                    id="assignedCoachTemplateText"
                                    rows={14}
                                    value={assignedCoachNotificationTemplate}
                                    onChange={(e) => setAssignedCoachNotificationTemplate(e.target.value)}
                                    placeholder="🏊‍♂️ *【体験レッスンアサイン確定・案件詳細】*&#10;担当コーチとして体験レッスンのアサインが確定いたしました。&#10;&#10;*■ レッスン基本情報*&#10;・担当コーチ： {{coach_name}}&#10;・確定体験日時： {{confirmed_datetime}}&#10;・確定レッスン場所： {{confirmed_location}}&#10;・体験レッスン料金： {{amount}}円&#10;&#10;*■ お客様（生徒）情報*&#10;・お名前： {{name}} 様{{second_student_info}}&#10;・性別 / 年齢： {{age_gender}}&#10;・希望エリア： {{area}}&#10;・現在の泳力レベル： {{skill_level}}&#10;・お悩み・課題： {{concern}}&#10;・希望頻度： {{frequency}}&#10;・可能な曜日・時間帯： {{available_times}}&#10;・ご要望・備考メモ： {{notes}}&#10;&#10;※お客様へは公式LINEより担当コーチへのご連絡案内を自動送信しております。&#10;集合場所等の事前確認のため、お客様からのLINE追加・ご連絡をお待ちください。"
                                    className="w-full text-xs font-mono p-3 rounded-md border border-gray-200 bg-gray-50/50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
                                />
                            </div>

                            <div className="bg-gray-50 rounded-lg p-4 border border-gray-100 space-y-2">
                                <h3 className="text-xs font-bold text-gray-800">利用可能なプレースホルダー</h3>
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 text-[11px]">
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{coach_name}}"}</code>
                                        <span className="text-gray-500">担当コーチ名</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{name}}"}</code>
                                        <span className="text-gray-500">顧客氏名</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{confirmed_datetime}}"}</code>
                                        <span className="text-gray-500">確定レッスン日時</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{confirmed_location}}"}</code>
                                        <span className="text-gray-500">確定レッスン場所</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{amount}}"}</code>
                                        <span className="text-gray-500">体験レッスン料金</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{area}}"}</code>
                                        <span className="text-gray-500">希望エリア</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{age_gender}}"}</code>
                                        <span className="text-gray-500">性別 / 年齢</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{second_student_info}}"}</code>
                                        <span className="text-gray-500">2人目の顧客情報</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{skill_level}}"}</code>
                                        <span className="text-gray-500">泳力レベル</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{concern}}"}</code>
                                        <span className="text-gray-500">お悩み・課題</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{frequency}}"}</code>
                                        <span className="text-gray-500">希望頻度</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{available_times}}"}</code>
                                        <span className="text-gray-500">可能な曜日・時間帯</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{notes}}"}</code>
                                        <span className="text-gray-500">ご要望・備考メモ</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{phone}}"}</code>
                                        <span className="text-gray-500">電話番号</span>
                                    </div>
                                    <div className="flex gap-1.5 items-start">
                                        <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{email}}"}</code>
                                        <span className="text-gray-500">メールアドレス</span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end pt-1">
                                <Button
                                    onClick={handleSaveAssignedCoachTemplate}
                                    disabled={savingAssignedCoachTemplate}
                                    className="text-xs h-9 px-6 font-semibold"
                                >
                                    {savingAssignedCoachTemplate ? '保存中...' : 'コーチ宛てテンプレートを保存'}
                                </Button>
                            </div>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent value="settings" className="outline-none space-y-6">
                    <ProposalAutomationSettingsCard />
                    <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-xs space-y-6 max-w-2xl">
                        <div>
                            <h2 className="text-sm font-bold text-gray-950">コーチページ案件表示設定</h2>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                                コーチ用案件紹介ページ（/coach/leads）に表示される各項目の公開範囲（表示、一部伏せ字、非表示）を設定します。
                            </p>
                        </div>

                        <div className="border rounded-lg overflow-hidden bg-white shadow-xs">
                            <Table className="min-w-full">
                                <TableHeader className="bg-gray-50/70 border-b border-gray-100">
                                    <TableRow>
                                        <TableHead className="w-[180px] text-xs font-semibold text-gray-700">項目名</TableHead>
                                        <TableHead className="text-xs font-semibold text-gray-700">公開設定</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {Object.entries(itemLabels).map(([key, label]) => {
                                        const currentVal = displaySettings[key] || 'show'
                                        return (
                                            <TableRow key={key} className="hover:bg-gray-50/30 border-b border-gray-100 last:border-0">
                                                <TableCell className="align-middle py-3">
                                                    <span className="text-xs font-semibold text-gray-800">{label}</span>
                                                </TableCell>
                                                <TableCell className="align-middle py-2">
                                                    <div className="inline-flex bg-gray-100 p-0.5 rounded-lg border border-gray-200/50">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleUpdateSetting(key, 'show')}
                                                            className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-all ${
                                                                currentVal === 'show'
                                                                    ? 'bg-white text-slate-900 shadow-xs'
                                                                    : 'text-gray-400 hover:text-gray-600'
                                                            }`}
                                                        >
                                                            表示
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleUpdateSetting(key, 'mask')}
                                                            className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-all ${
                                                                currentVal === 'mask'
                                                                    ? 'bg-white text-slate-900 shadow-xs'
                                                                    : 'text-gray-400 hover:text-gray-600'
                                                            }`}
                                                        >
                                                            隠して一部表示
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleUpdateSetting(key, 'hide')}
                                                            className={`text-[10px] font-bold px-3 py-1.5 rounded-md transition-all ${
                                                                currentVal === 'hide'
                                                                    ? 'bg-white text-rose-600 shadow-xs'
                                                                    : 'text-gray-400 hover:text-gray-600'
                                                            }`}
                                                        >
                                                            非表示
                                                        </button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                        <div className="flex justify-end pt-2">
                            <Button
                                onClick={handleSaveDisplaySettings}
                                disabled={savingSettings}
                                className="text-xs h-9 px-6 font-semibold"
                            >
                                {savingSettings ? '保存中...' : '表示設定を保存'}
                            </Button>
                        </div>
                    </div>
                </TabsContent>

                <TabsContent value="line" className="outline-none">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* 左：アクセストークン設定 */}
                        <div className="lg:col-span-1 bg-white p-5 rounded-lg border border-gray-200 shadow-xs h-fit space-y-4">
                            <div>
                                <h2 className="text-sm font-bold text-gray-950">LINE API設定</h2>
                                <p className="text-[11px] text-gray-400 mt-0.5">事務局公式LINEの認証トークンは環境変数で管理されています。</p>
                            </div>
                            
                            <div className="space-y-3.5">
                                <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50/70 p-3.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-gray-700">チャンネルアクセストークン</span>
                                        {hasLineEnvToken ? (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                                                <CheckCircle className="h-3 w-3" />
                                                環境変数で設定済み
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-200">
                                                <AlertCircle className="h-3 w-3" />
                                                未設定（Vercel環境変数を確認してください）
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[11px] text-gray-500 leading-relaxed">
                                        セキュリティ保護のため、事務局公式LINEトークンのDB保存および画面上での平文表示は廃止しました。トークンの更新・ローテーションは Vercel の環境変数 <code className="rounded bg-gray-200/70 px-1 py-0.5 font-mono text-[10px] text-gray-800">LINE_CHANNEL_ACCESS_TOKEN</code> から実施してください。
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* 右：メッセージテンプレート設定 */}
                        <div className="lg:col-span-2 space-y-6">
                            {/* 1通目：アサイン連絡テンプレート */}
                            <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-xs space-y-5">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center justify-center bg-blue-100 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded-full">1通目</span>
                                        <h2 className="text-sm font-bold text-gray-950">コーチ確定・アサイン連絡LINEテンプレート設定</h2>
                                    </div>
                                    <p className="text-[11px] text-gray-400 mt-0.5">
                                        コーチのアサインが確定した際に、担当コーチや確定日時を顧客のLINEへ送信するメッセージ文面です（1通目）。
                                    </p>
                                </div>

                                <div className="space-y-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="lineTemplateText" className="text-xs font-semibold text-gray-700">アサイン連絡メッセージ本文</Label>
                                        <textarea
                                            id="lineTemplateText"
                                            rows={10}
                                            value={lineTemplate}
                                            onChange={(e) => setLineTemplate(e.target.value)}
                                            placeholder="アサイン連絡テンプレートを入力してください..."
                                            className="w-full text-xs font-mono p-3 rounded-md border border-gray-200 bg-gray-50/50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
                                        />
                                    </div>

                                    <div className="bg-gray-50 rounded-lg p-4 border border-gray-100 space-y-2">
                                        <h3 className="text-xs font-bold text-gray-800">利用可能なプレースホルダー</h3>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 text-[11px]">
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{name}}"}</code>
                                                <span className="text-gray-500">顧客氏名</span>
                                            </div>
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{coach_name}}"}</code>
                                                <span className="text-gray-500">担当コーチ名</span>
                                            </div>
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{lesson_date}}"}</code>
                                                <span className="text-gray-500">確定レッスン日時</span>
                                            </div>
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{location}}"}</code>
                                                <span className="text-gray-500">レッスン場所</span>
                                            </div>
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{second_student_info}}"}</code>
                                                <span className="text-gray-500">2人目の顧客情報</span>
                                            </div>
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{coach_line_url}}"}</code>
                                                <span className="text-gray-500">コーチLINE追加URL</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* 2通目：確定・体験料お支払い案内テンプレート */}
                            <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-xs space-y-5">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center justify-center bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-full">2通目</span>
                                        <h2 className="text-sm font-bold text-gray-950">体験料お支払い案内LINEテンプレート設定</h2>
                                    </div>
                                    <p className="text-[11px] text-gray-400 mt-0.5">
                                        アサイン確定と同時に、体験レッスンの料金と専用クレジットカード決済URLを顧客のLINEへ送信するメッセージ文面です（2通目）。
                                    </p>
                                </div>

                                <div className="space-y-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="linePaymentTemplateText" className="text-xs font-semibold text-gray-700">お支払い案内メッセージ本文</Label>
                                        <textarea
                                            id="linePaymentTemplateText"
                                            rows={8}
                                            value={linePaymentTemplate}
                                            onChange={(e) => setLinePaymentTemplate(e.target.value)}
                                            placeholder="お支払い案内テンプレートを入力してください..."
                                            className="w-full text-xs font-mono p-3 rounded-md border border-gray-200 bg-gray-50/50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-colors"
                                        />
                                    </div>

                                    <div className="bg-gray-50 rounded-lg p-4 border border-gray-100 space-y-2">
                                        <h3 className="text-xs font-bold text-gray-800">利用可能なプレースホルダー</h3>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 text-[11px]">
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{name}}"}</code>
                                                <span className="text-gray-500">顧客氏名</span>
                                            </div>
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{amount}}"}</code>
                                                <span className="text-gray-500">体験料金</span>
                                            </div>
                                            <div className="flex gap-1.5 items-start">
                                                <code className="text-primary font-mono font-semibold bg-primary/5 px-1 rounded">{"{{payment_link}}"}</code>
                                                <span className="text-gray-500">決済リンクURL</span>
                                            </div>
                                        </div>
                                        <p className="text-[10px] text-gray-400 mt-1">
                                            ※ メッセージ内に {"{{payment_link}}"} が含まれていない場合でも、決済URLはメッセージ末尾に自動付与されます。
                                        </p>
                                    </div>
                                </div>

                                <div className="flex justify-end pt-2 border-t border-gray-100">
                                    <Button
                                        onClick={handleSaveLineConfig}
                                        disabled={savingLineConfig}
                                        className="text-xs h-9 px-6 font-semibold"
                                    >
                                        {savingLineConfig ? '保存中...' : 'LINE設定を保存'}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </TabsContent>
            </Tabs>
            {/* 日程逆提案管理モーダル（品質ゲート確認・1タップ送信・代理登録・代理確定・相談スレッド） */}
            <LeadProposalsDialog
                open={isProposalDialogOpen}
                onOpenChange={setIsProposalDialogOpen}
                lead={proposalDialogLead}
                coaches={coaches}
                facilities={facilities}
                onUpdated={fetchData}
                onRequestCancelAssignment={
                    proposalDialogLead?.assigned_coach_id
                        ? () => handleOpenCancelDialog(proposalDialogLead)
                        : undefined
                }
                onRequestFinalizeConsultation={
                    proposalDialogLead?.status === LEAD_CONSULTATION_STATUS
                        ? () => handleOpenAssignDialog(proposalDialogLead)
                        : undefined
                }
            />

            {/* 案件通知前の場所（予定プール・施設）確認・選択＆マッチングプレビューモーダル */}
            <PreDispatchLocationDialog
                open={isPreDispatchDialogOpen}
                onOpenChange={setIsPreDispatchDialogOpen}
                lead={preDispatchDialogLead}
                facilities={facilities}
                mode={preDispatchDialogMode}
                initialDurationMinutes={
                    preDispatchDialogLead
                        ? approvalDurations[preDispatchDialogLead.id] ??
                          (isNinetyMinuteLead(preDispatchDialogLead.notes) ? 90 : 60)
                        : 60
                }
                onCompleted={fetchData}
            />

            {/* アサイン解除（キャンセル）確認＆前担当コーチ通知モーダル */}
            <CancelLeadAssignmentDialog
                open={isCancelDialogOpen}
                onOpenChange={setIsCancelDialogOpen}
                lead={cancelDialogLead}
                coachName={
                    cancelDialogLead?.assigned_coach_id
                        ? coaches.find((c) => c.id === cancelDialogLead.assigned_coach_id)
                              ?.full_name || null
                        : null
                }
                onCancelled={async ({ leadId, nextStatus, openRedispatchDialog }) => {
                    const snapshot = cancelDialogLead
                    await fetchData()
                    if (openRedispatchDialog && nextStatus === '募集開始' && snapshot) {
                        handleOpenPreDispatchDialog(
                            {
                                ...snapshot,
                                id: leadId,
                                status: '募集開始',
                                assigned_coach_id: null,
                                confirmed_datetime: null,
                                confirmed_location: null,
                            },
                            'dispatch'
                        )
                    }
                }}
            />
            {/* 日程未定・全コーチ一斉募集モーダル（会場決定 → 全アクティブコーチへ募集送信） */}
            <OpenProposalBroadcastDialog
                open={isBroadcastDialogOpen}
                onOpenChange={setIsBroadcastDialogOpen}
                lead={broadcastDialogLead}
                facilities={facilities}
                onStarted={fetchData}
            />
        </div>
    )
}

export default function AdminLeadsPage() {
    return (
        <Suspense
            fallback={
                <div className="p-6 text-xs text-slate-500">
                    体験申込リード管理を読み込み中...
                </div>
            }
        >
            <AdminLeadsContent />
        </Suspense>
    )
}



