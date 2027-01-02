'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import {
    FileText,
    CheckCircle2,
    User,
    CreditCard,
    Sparkles,
    Loader2,
    ShieldCheck,
    Camera,
    ChevronRight,
    ChevronLeft,
    MapPin,
    AlertCircle,
    MessageSquare,
    Smartphone,
    ExternalLink,
    ShieldAlert,
    Mail,
    Check,
    Clock,
    Calendar,
    Plus,
    Trash2,
    RefreshCw,
    Lock,
    ListChecks,
    ArrowRight,
    PartyPopper,
    Building2,
} from 'lucide-react'
import {
    BASIC_AGREEMENT,
    NDA_AGREEMENT,
    COMPANY_INFO,
} from '@/lib/constants/agreements'
import { CompensationMemorandumBody } from '@/components/coach/CompensationMemorandumBody'
import {
    buildCoachContractRewardTerms,
    type ResolvedAgreedContractRate,
} from '@/lib/coach-contract-reward'
import { agreeToCoachContracts } from '@/actions/coach-contract'
import {
    saveOnboardingProfileStep,
    saveOnboardingBankAndTaxStep,
    saveOnboardingAvailabilityStep4,
    confirmOnboardingLineAdminStep,
    saveOnboardingGoogleChatStep,
} from '@/actions/coach-onboarding'
import {
    addCoachAvailability,
    deleteCoachAvailability,
} from '@/actions/coach-availability'
import { AreaStationPicker } from '@/components/forms/AreaStationPicker'
import { ProfileImageCropperDialog } from '@/components/forms/ProfileImageCropperDialog'
import { validateAvatarSourceFile } from '@/lib/avatar-crop'
import { CoachLineSetupGuide } from '@/components/coach/CoachLineSetupGuide'
import { normalizeCoachGender } from '@/lib/lead-schedule-proposal'
import {
    COACH_ONBOARDING_STEPS,
    formatOnboardingDateTime,
    type CoachAvailabilityItem,
    type CoachBankInfoData,
    type CoachTaxInfoData,
    type ComputedOnboardingSummary,
    type OnboardingStepNumber,
    sanitizeHttpUrl,
} from '@/lib/coach-onboarding'

const DAYS_OF_WEEK = ['月', '火', '水', '木', '金', '土', '日']
const TIMES_OF_DAY = ['午前', '午後', '夕方', '終日']

export interface CoachOnboardingWizardProps {
    profile: {
        id: string
        full_name: string | null
        full_name_kana: string | null
        gender?: string | null
        email: string
        phone_number?: string | null
        address?: string | null
        avatar_url: string | null
        base_area?: string | null
        line_admin_invite_url?: string | null
        google_chat_email?: string | null
        override_coach_rank?: number | null
    }
    initialBankInfo?: CoachBankInfoData
    initialTaxInfo?: CoachTaxInfoData
    initialAvailabilities?: CoachAvailabilityItem[]
    initialSummary?: ComputedOnboardingSummary
    initialAgreedRewardRate?: ResolvedAgreedContractRate | null
    initialDemoRank?: number | null
    isDemo?: boolean
}

const STEP_ICONS: Record<OnboardingStepNumber, typeof User> = {
    1: User,
    2: FileText,
    3: CreditCard,
    4: Calendar,
    5: MessageSquare,
    6: Smartphone,
}

const GLOBAL_COACH_CHAT_ROOM_URL = 'https://chat.google.com/room/AAQApUyscrc'

export function CoachOnboardingWizard({
    profile,
    initialBankInfo,
    initialTaxInfo,
    initialAvailabilities = [],
    initialSummary,
    initialAgreedRewardRate,
    initialDemoRank,
    isDemo = false,
}: CoachOnboardingWizardProps) {
    const router = useRouter()
    const supabase = createClient()
    const activePanelRef = useRef<HTMLDivElement | null>(null)

    // 完了済みステップ集合（サーバー保存された進捗から初期化）
    const [completedSteps, setCompletedSteps] = useState<OnboardingStepNumber[]>(() => {
        if (!initialSummary) return []
        return initialSummary.steps
            .filter((s) => s.status === 'completed')
            .map((s) => s.step)
    })

    const [activeStep, setActiveStep] = useState<OnboardingStepNumber | 'completed'>(() => {
        if (initialSummary?.isCompleted) return 'completed'
        return initialSummary?.currentStep ?? 1
    })

    const [showStepCards, setShowStepCards] = useState(true)
    const [loading, setLoading] = useState(false)
    const [refreshing, setRefreshing] = useState(false)

    // デモモード用: 本部による ⑤Chat URL / ⑥LINE URL / 報酬率 の登録状態をシミュレート可能にする
    const [demoLineEnabled, setDemoLineEnabled] = useState(true)
    const [demoChatEnabled, setDemoChatEnabled] = useState(true)
    const [demoRank, setDemoRank] = useState<number | null>(
        initialDemoRank !== undefined ? initialDemoRank : (profile.override_coach_rank ?? null)
    )
    const [agreedRewardSnapshot, setAgreedRewardSnapshot] = useState<ResolvedAgreedContractRate | null>(
        initialAgreedRewardRate ?? null
    )

    // --- STEP 1: プロフィールフォーム ---
    const [profileData, setProfileData] = useState({
        full_name: profile.full_name || '',
        full_name_kana: profile.full_name_kana || '',
        gender: normalizeCoachGender(profile.gender) || '',
        phone_number: profile.phone_number || '',
        avatar_url: profile.avatar_url || '',
        base_area: profile.base_area || '',
    })
    const [uploadingAvatar, setUploadingAvatar] = useState(false)
    const [cropDialogOpen, setCropDialogOpen] = useState(false)
    const [pendingImageSrc, setPendingImageSrc] = useState<string | null>(null)
    const pendingImageSrcRef = useRef<string | null>(null)
    const demoAvatarUrlRef = useRef<string | null>(null)

    // --- STEP 2: 契約書・覚書・NDA ---
    const [signerName, setSignerName] = useState(profile.full_name || '')
    const [signerAddress, setSignerAddress] = useState(profile.address || '')
    const [agreedBasic, setAgreedBasic] = useState(completedSteps.includes(2))
    const [agreedMemo, setAgreedMemo] = useState(completedSteps.includes(2))
    const [agreedNda, setAgreedNda] = useState(completedSteps.includes(2))

    // --- STEP 3: 口座・源泉徴収 ---
    const [bankData, setBankData] = useState<CoachBankInfoData>({
        bank_name: initialBankInfo?.bank_name || '',
        branch_name: initialBankInfo?.branch_name || '',
        account_type: initialBankInfo?.account_type || '普通',
        account_number: initialBankInfo?.account_number || '',
        account_holder_name: initialBankInfo?.account_holder_name || profile.full_name_kana || '',
    })
    const [entityType, setEntityType] = useState<'individual' | 'corporation'>(
        initialTaxInfo?.entity_type === 'corporation' || initialTaxInfo?.enabled === false
            ? 'corporation'
            : 'individual'
    )
    const [invoiceNumber, setInvoiceNumber] = useState(initialTaxInfo?.invoice_number || '')

    // --- STEP 6: 公式LINE管理者承認 ---
    const [lineAdminConfirmed, setLineAdminConfirmed] = useState(completedSteps.includes(6))
    const [step4NotifiedAt, setStep4NotifiedAt] = useState<string | null>(
        initialSummary?.step4NotifiedAt ?? null
    )
    const serverLineUrl = sanitizeHttpUrl(
        initialSummary?.effectiveLineAdminUrl ?? profile.line_admin_invite_url ?? null
    )
    const effectiveLineAdminUrl = isDemo
        ? demoLineEnabled
            ? 'https://manager.line.biz/invitation/demo-example-token'
            : null
        : serverLineUrl
    const isLineUrlExpired = isDemo ? false : Boolean(initialSummary?.isLineUrlExpired)
    const lineUrlUpdatedAt = initialSummary?.lineUrlUpdatedAt ?? null

    // --- STEP 1 / STEP 5: Google Chat用Gmail & スペース参加 ---
    const normalizedAccountEmail = (profile.email || '').toLowerCase().trim()
    const normalizedChatEmail = (profile.google_chat_email || '').toLowerCase().trim()
    const defaultIsGmail = normalizedAccountEmail.endsWith('@gmail.com')
    const [useAccountEmail, setUseAccountEmail] = useState<boolean>(
        !normalizedChatEmail
            ? defaultIsGmail
            : normalizedChatEmail === normalizedAccountEmail
    )
    const [customGmail, setCustomGmail] = useState<string>(
        profile.google_chat_email && normalizedChatEmail !== normalizedAccountEmail
            ? profile.google_chat_email
            : ''
    )
    const [googleChatJoinedConfirmed, setGoogleChatJoinedConfirmed] = useState(completedSteps.includes(5))
    const [provisionedChatUrl, setProvisionedChatUrl] = useState<string | null>(
        sanitizeHttpUrl(initialSummary?.effectiveGoogleChatSpaceUrl ?? null)
    )
    const [globalChatInviteStatus, setGlobalChatInviteStatus] = useState(
        initialSummary?.globalChatInviteStatus ?? null
    )
    const [savedChatEmail, setSavedChatEmail] = useState<string>(
        (profile.google_chat_email || '').trim().toLowerCase()
    )
    const serverChatSpaceUrl =
        provisionedChatUrl ?? sanitizeHttpUrl(initialSummary?.effectiveGoogleChatSpaceUrl ?? null)
    const effectiveGoogleChatSpaceUrl = isDemo
        ? demoChatEnabled
            ? 'https://chat.google.com/room/DEMO_SPACE_ID'
            : null
        : serverChatSpaceUrl

    // --- STEP 4: 稼働可能日時の登録 ---
    const [availabilities, setAvailabilities] = useState<CoachAvailabilityItem[]>(initialAvailabilities)
    const [selectedDays, setSelectedDays] = useState<string[]>([])
    const [timeMode, setTimeMode] = useState<'preset' | 'range' | 'until'>('preset')
    const [timeOfDayPreset, setTimeOfDayPreset] = useState('午前')
    const [startTime, setStartTime] = useState('09:00')
    const [endTime, setEndTime] = useState('17:00')
    const [slotArea, setSlotArea] = useState(profile.base_area || '')
    const [slotNotes, setSlotNotes] = useState('')
    const [addingSlot, setAddingSlot] = useState(false)
    const [deletingSlotId, setDeletingSlotId] = useState<string | null>(null)

    // 進捗計算
    const totalSteps = COACH_ONBOARDING_STEPS.length
    const completedCount = completedSteps.length
    const remainingSteps = Math.max(0, totalSteps - completedCount)
    const progressPercent = Math.round((completedCount / totalSteps) * 100)
    const remainingMinutes = COACH_ONBOARDING_STEPS.filter(
        (s) => !completedSteps.includes(s.step)
    ).reduce((acc, s) => acc + s.estimatedMinutes, 0)

    const markStepCompleted = (step: OnboardingStepNumber, nextStep?: OnboardingStepNumber | 'completed') => {
        setCompletedSteps((prev) => {
            if (prev.includes(step)) return prev
            return [...prev, step].sort((a, b) => a - b) as OnboardingStepNumber[]
        })
        if (nextStep) {
            setActiveStep(nextStep)
            setTimeout(() => {
                activePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }, 80)
        }
    }

    const handleSelectStep = (step: OnboardingStepNumber) => {
        setActiveStep(step)
        setTimeout(() => {
            activePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 80)
    }

    const handleRefreshStatus = async () => {
        setRefreshing(true)
        router.refresh()
        setTimeout(() => {
            setRefreshing(false)
            toast.info('最新の状態を確認しました')
        }, 600)
    }

    // トリミング用Object URLおよびデモ用プレビューURLを解放するヘルパー
    const clearPendingImage = () => {
        if (pendingImageSrcRef.current) {
            URL.revokeObjectURL(pendingImageSrcRef.current)
            pendingImageSrcRef.current = null
        }
        setPendingImageSrc(null)
    }

    useEffect(() => {
        setGlobalChatInviteStatus(initialSummary?.globalChatInviteStatus ?? null)
    }, [initialSummary?.globalChatInviteStatus])

    useEffect(() => {
        if (profile.google_chat_email) {
            setSavedChatEmail(profile.google_chat_email.trim().toLowerCase())
        }
    }, [profile.google_chat_email])

    useEffect(() => {
        return () => {
            if (pendingImageSrcRef.current) {
                URL.revokeObjectURL(pendingImageSrcRef.current)
                pendingImageSrcRef.current = null
            }
            if (demoAvatarUrlRef.current) {
                URL.revokeObjectURL(demoAvatarUrlRef.current)
                demoAvatarUrlRef.current = null
            }
        }
    }, [])

    const openCropperWithFile = (file: File) => {
        const validationError = validateAvatarSourceFile(file)
        if (validationError) {
            toast.error(validationError)
            return
        }
        clearPendingImage()
        const objectUrl = URL.createObjectURL(file)
        pendingImageSrcRef.current = objectUrl
        setPendingImageSrc(objectUrl)
        setCropDialogOpen(true)
    }

    // --- STEP 1 ハンドラ ---
    const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        // 同じファイルを再度選択できるように入力値をリセットする
        e.target.value = ''
        if (!file) return
        openCropperWithFile(file)
    }

    const handleCroppedAvatarConfirm = async (croppedFile: File) => {
        try {
            if (isDemo) {
                if (demoAvatarUrlRef.current) {
                    URL.revokeObjectURL(demoAvatarUrlRef.current)
                }
                const previewUrl = URL.createObjectURL(croppedFile)
                demoAvatarUrlRef.current = previewUrl
                setProfileData((prev) => ({ ...prev, avatar_url: previewUrl }))
                toast.success('【デモ】調整した顔写真を反映しました')
                setCropDialogOpen(false)
                clearPendingImage()
                return
            }
            setUploadingAvatar(true)
            const filePath = `${profile.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`

            const { error: uploadError } = await supabase.storage
                .from('avatars')
                .upload(filePath, croppedFile, { contentType: 'image/jpeg' })

            if (uploadError) throw uploadError

            const {
                data: { publicUrl },
            } = supabase.storage.from('avatars').getPublicUrl(filePath)

            setProfileData((prev) => ({ ...prev, avatar_url: publicUrl }))
            toast.success('写真をアップロードしました')
            setCropDialogOpen(false)
            clearPendingImage()
        } catch (error: unknown) {
            const errorMessage =
                error instanceof Error
                    ? error.message
                    : typeof error === 'object' && error !== null && 'message' in error
                        ? String((error as { message?: unknown }).message ?? '')
                        : '不明なエラー'
            toast.error('写真のアップロードに失敗しました: ' + errorMessage)
        } finally {
            setUploadingAvatar(false)
        }
    }

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!profileData.full_name.trim()) {
            toast.error('お名前（漢字）を入力してください')
            return
        }
        if (profileData.gender !== 'male' && profileData.gender !== 'female') {
            toast.error('お客様への日程提案に載せるため、性別（男性／女性）を選択してください')
            return
        }
        const finalGmail = getEffectiveGoogleChatEmail()
        if (!finalGmail || !finalGmail.includes('@')) {
            toast.error('Google Chat招待用のGmailアドレスを入力してください')
            return
        }

        if (isDemo) {
            toast.success('【デモ】ステップ1（プロフィール・Gmail登録）を保存しました')
            setSignerName((prev) => prev || profileData.full_name)
            setBankData((prev) => ({
                ...prev,
                account_holder_name: prev.account_holder_name || profileData.full_name_kana || '',
            }))
            setSlotArea((prev) => prev || profileData.base_area)
            markStepCompleted(1, 2)
            return
        }

        setLoading(true)
        try {
            const res = await saveOnboardingProfileStep({
                full_name: profileData.full_name,
                full_name_kana: profileData.full_name_kana,
                gender: profileData.gender,
                phone_number: profileData.phone_number,
                avatar_url: profileData.avatar_url,
                base_area: profileData.base_area,
                google_chat_email: finalGmail,
            })

            if (!res.success) {
                toast.error(res.error || 'プロフィールの保存に失敗しました')
                return
            }

            toast.success('ステップ1: プロフィールとGmailを保存しました')
            setSavedChatEmail(finalGmail.toLowerCase())
            setSignerName((prev) => prev || profileData.full_name)
            setBankData((prev) => ({
                ...prev,
                account_holder_name: prev.account_holder_name || profileData.full_name_kana || '',
            }))
            setSlotArea((prev) => prev || profileData.base_area)
            markStepCompleted(1, 2)
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setLoading(false)
        }
    }

    // --- STEP 2 ハンドラ ---
    const handleAgreeContracts = async () => {
        if (!signerName.trim() || !signerAddress.trim()) {
            toast.error('署名者氏名と現住所を入力してください。')
            return
        }
        if (!agreedBasic || !agreedMemo || !agreedNda) {
            toast.error('業務委託基本契約書・報酬に関する覚書・秘密保持契約書（NDA）のすべてにご同意ください。')
            return
        }

        if (isDemo) {
            toast.success('【デモ】ステップ2（契約書・覚書・NDA）の電子同意を記録しました')
            markStepCompleted(2, 3)
            return
        }

        setLoading(true)
        try {
            const res = await agreeToCoachContracts({
                signerName,
                signerAddress,
                includeNda: true,
                expectedOverrideCoachRank: profile.override_coach_rank ?? null,
            })
            if (!res.success) {
                toast.error(res.error || '契約同意の記録に失敗しました')
                return
            }
            if (res.agreedRateMode) {
                const agreedTerms = buildCoachContractRewardTerms(res.agreedRewardRate ?? null)
                setAgreedRewardSnapshot({
                    recorded: true,
                    mode: res.agreedRateMode,
                    rawRate: res.agreedRewardRate ?? null,
                    ratePercent: agreedTerms.ratePercent,
                    isSpecialTrial: agreedTerms.isSpecialTrial,
                    label: agreedTerms.shortRateLabel,
                    source: 'coach_contracts',
                })
            }
            toast.success('ステップ2: 契約書・覚書・NDAへの同意を記録しました')
            markStepCompleted(2, 3)
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setLoading(false)
        }
    }

    // --- STEP 3 ハンドラ ---
    const handleSaveBankAndTax = async (e: React.FormEvent) => {
        e.preventDefault()
        if (
            !bankData.bank_name.trim() ||
            !bankData.branch_name.trim() ||
            !bankData.account_number.trim() ||
            !bankData.account_holder_name.trim()
        ) {
            toast.error('振込先口座の必須項目をすべて入力してください。')
            return
        }

        if (isDemo) {
            toast.success('【デモ】ステップ3（報酬振込先・源泉徴収）を保存しました')
            markStepCompleted(3, 4)
            return
        }

        setLoading(true)
        try {
            const res = await saveOnboardingBankAndTaxStep({
                ...bankData,
                entity_type: entityType,
                invoice_number: invoiceNumber,
            })
            if (!res.success) {
                toast.error(res.error || '口座・税務情報の保存に失敗しました')
                return
            }
            toast.success('ステップ3: 振込先口座と源泉徴収設定を保存しました')
            markStepCompleted(3, 4)
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setLoading(false)
        }
    }

    // --- STEP 6 ハンドラ（公式LINE管理者承認・最終ステップ） ---
    const handleConfirmLineAdmin = async () => {
        if (!effectiveLineAdminUrl) {
            toast.error('公式LINEの招待URLが準備されるまでお待ちください。')
            return
        }
        if (!lineAdminConfirmed) {
            toast.error('管理者承認を完了したチェックボックスにチェックを入れてください。')
            return
        }

        if (isDemo) {
            setCompletedSteps([1, 2, 3, 4, 5, 6])
            toast.success('【デモ】全6ステップが完了しました！')
            markStepCompleted(6, 'completed')
            return
        }

        setLoading(true)
        try {
            const res = await confirmOnboardingLineAdminStep()
            if (!res.success) {
                toast.error(res.error || '更新に失敗しました')
                return
            }
            if (res.completedAll) {
                toast.success('すべての手続きが完了しました！スイムパートナーズへようこそ。')
                markStepCompleted(6, 'completed')
                router.refresh()
            } else {
                toast.success('ステップ6: 公式LINE管理者承認を記録しました（未完了のステップを仕上げてください）')
                const nextPending =
                    ([1, 2, 3, 4, 5] as OnboardingStepNumber[]).find(
                        (s) => !completedSteps.includes(s)
                    ) ?? 5
                markStepCompleted(6, nextPending)
            }
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setLoading(false)
        }
    }

    // --- STEP 5 ハンドラ（Google Chat参加） ---
    const getEffectiveGoogleChatEmail = () => {
        if (defaultIsGmail && useAccountEmail) {
            return (profile.email || '').trim()
        }
        return customGmail.trim()
    }

    const handleSaveGoogleChat = async (confirmJoined: boolean) => {
        const finalEmail = getEffectiveGoogleChatEmail()
        if (!finalEmail || !finalEmail.includes('@')) {
            toast.error('有効なGoogleアカウント（Gmail）を入力してください。')
            return
        }
        if (confirmJoined && !effectiveGoogleChatSpaceUrl) {
            toast.error('スペース参加リンクが準備されるまでお待ちください。')
            return
        }
        const isGlobalChatPending = !isDemo && globalChatInviteStatus === 'pending_approval'
        if (confirmJoined && !googleChatJoinedConfirmed) {
            toast.error(
                isGlobalChatPending
                    ? '①専用連絡スペースへの参加・通知・返信チェックを入れてください。'
                    : 'Google Chat 2スペースへの参加・通知・返信チェックを入れてください。'
            )
            return
        }

        if (isDemo) {
            if (confirmJoined) {
                toast.success('【デモ】ステップ5（Google Chatスペース参加）を完了しました')
                markStepCompleted(5, 6)
            } else {
                toast.success('【デモ】Google Chat用Gmailを保存しました')
            }
            return
        }

        setLoading(true)
        try {
            const res = await saveOnboardingGoogleChatStep({
                googleChatEmail: finalEmail,
                confirmJoined,
            })
            if (!res.success) {
                toast.error(res.error || '保存に失敗しました')
                return
            }
            if (res.chatSpaceUrl) {
                setProvisionedChatUrl(res.chatSpaceUrl)
            }
            if ('globalChatInviteStatus' in res && res.globalChatInviteStatus !== undefined) {
                setGlobalChatInviteStatus(res.globalChatInviteStatus)
            }
            setSavedChatEmail(finalEmail.toLowerCase())
            if (confirmJoined) {
                if (res.completedAll) {
                    toast.success('すべての手続きが完了しました！スイムパートナーズへようこそ。')
                    markStepCompleted(5, 'completed')
                    router.refresh()
                } else {
                    toast.success('ステップ5: Google Chatスペース参加を記録しました')
                    markStepCompleted(5, 6)
                }
            } else {
                toast.success('Gmailアドレスを保存し、Google Chatの設定を最新化しました。')
                router.refresh()
            }
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setLoading(false)
        }
    }

    // --- STEP 4 ハンドラ（稼働可能日時の登録） ---
    const toggleDay = (day: string) => {
        setSelectedDays((prev) =>
            prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
        )
    }

    const handleAddAvailabilitySlot = async () => {
        if (selectedDays.length === 0) {
            toast.error('稼働可能な曜日を1つ以上選択してください。')
            return
        }

        let timeVal = ''
        if (timeMode === 'preset') {
            timeVal = timeOfDayPreset
        } else if (timeMode === 'range') {
            if (!startTime || !endTime) {
                toast.error('開始時刻と終了時刻を入力してください。')
                return
            }
            timeVal = `${startTime}〜${endTime}`
        } else {
            if (!endTime) {
                toast.error('終了時刻を入力してください。')
                return
            }
            timeVal = `〜${endTime}`
        }

        const trimmedArea = (slotArea || profileData.base_area).trim()
        if (!trimmedArea) {
            toast.error('稼働可能エリアを入力してください。')
            return
        }

        if (isDemo) {
            const demoItems: CoachAvailabilityItem[] = selectedDays.map((day, idx) => ({
                id: `demo-${Date.now()}-${idx}`,
                day_of_week: day,
                time_of_day: timeVal,
                area: trimmedArea,
                notes: slotNotes.trim() || null,
            }))
            setAvailabilities((prev) => [...prev, ...demoItems])
            setSelectedDays([])
            setSlotNotes('')
            toast.success('【デモ】稼働可能日時を追加しました')
            return
        }

        setAddingSlot(true)
        try {
            const res = await addCoachAvailability(
                profile.id,
                selectedDays,
                timeVal,
                trimmedArea,
                slotNotes.trim() || null
            )
            if (!res.success) {
                toast.error(res.error || '稼働枠の追加に失敗しました')
                return
            }
            // DBから最新一覧を再取得
            const { data: latest } = await supabase
                .from('coach_availabilities')
                .select('id, day_of_week, time_of_day, area, notes')
                .eq('coach_id', profile.id)
                .order('created_at', { ascending: true })

            if (latest) {
                setAvailabilities(latest)
            }
            setSelectedDays([])
            setSlotNotes('')
            toast.success('稼働可能日時を追加しました')
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setAddingSlot(false)
        }
    }

    const handleDeleteAvailabilitySlot = async (id: string) => {
        if (isDemo) {
            setAvailabilities((prev) => prev.filter((item) => item.id !== id))
            toast.success('【デモ】稼働枠を削除しました')
            return
        }

        setDeletingSlotId(id)
        try {
            const res = await deleteCoachAvailability(id, profile.id)
            if (!res.success) {
                toast.error(res.error || '削除に失敗しました')
                return
            }
            setAvailabilities((prev) => prev.filter((item) => item.id !== id))
            toast.success('稼働枠を削除しました')
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setDeletingSlotId(null)
        }
    }

    const handleCompleteAvailabilityStep4 = async () => {
        if (availabilities.length === 0) {
            toast.error('稼働可能日時を1件以上登録してください。')
            return
        }

        if (isDemo) {
            toast.success('【デモ】ステップ4（稼働可能日時）を保存しました。STEP 5へ進みます')
            markStepCompleted(4, 5)
            return
        }

        setLoading(true)
        try {
            const res = await saveOnboardingAvailabilityStep4()
            if (!res.success) {
                toast.error(res.error || '稼働枠の保存に失敗しました')
                return
            }
            if (res.chatSpaceUrl) {
                setProvisionedChatUrl(res.chatSpaceUrl)
            }
            if (res.globalChatInviteStatus) {
                setGlobalChatInviteStatus(res.globalChatInviteStatus)
            }
            if (res.step4NotifiedAt) {
                setStep4NotifiedAt(res.step4NotifiedAt)
            }
            if (res.chatProvisioned) {
                toast.success('稼働枠を保存し、Google Chat専用スペースを自動準備しました！')
            } else {
                toast.success('ステップ4: 稼働可能日時を保存しました（本部へ準備通知を送信しました）')
            }
            markStepCompleted(4, 5)
            router.refresh()
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setLoading(false)
        }
    }

    const formatShortDateTime = (iso?: string | null) => formatOnboardingDateTime(iso)

    // 報酬覚書に表示する報酬率を解決する（未同意時は保存済み override_coach_rank、同意済みで記録ありの場合は同意時点の率を表示）
    const isStep2Completed = completedSteps.includes(2)
    const memorandumDisplayRate = isDemo
        ? demoRank
        : isStep2Completed && agreedRewardSnapshot?.recorded
            ? agreedRewardSnapshot.rawRate
            : (profile.override_coach_rank ?? null)
    const memorandumTermsHeading = isDemo
        ? 'デモ確認用'
        : isStep2Completed && agreedRewardSnapshot?.recorded
            ? '契約同意時の条件'
            : 'あなたの適用条件'
    const memorandumRewardTerms = buildCoachContractRewardTerms(memorandumDisplayRate)

    const getStepCardStatus = (step: OnboardingStepNumber) => {
        if (completedSteps.includes(step)) return 'completed' as const
        if (step === 5 && !effectiveGoogleChatSpaceUrl) return 'waiting_admin' as const
        if (step === 6 && !effectiveLineAdminUrl) return 'waiting_admin' as const
        if (activeStep === step) return 'in_progress' as const
        return 'not_started' as const
    }

    return (
        <div className="max-w-2xl mx-auto space-y-5 pb-16">
            {/* デモモードバナー */}
            {isDemo && (
                <div className="p-3.5 bg-amber-500 text-white rounded-2xl shadow-sm space-y-2.5">
                    <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-center">
                        <Sparkles className="h-4 w-4 shrink-0" />
                        <span>【デモ検証モード】実際のDBは更新されません</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
                        <button
                            type="button"
                            onClick={() => setDemoChatEnabled((v) => !v)}
                            className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors ${
                                demoChatEnabled
                                    ? 'bg-white text-blue-700 border-white'
                                    : 'bg-amber-600/80 text-white border-amber-300'
                            }`}
                        >
                            ⑤Chatリンク: {demoChatEnabled ? '準備済（有効）' : '準備中（待機）'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setDemoLineEnabled((v) => !v)}
                            className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors ${
                                demoLineEnabled
                                    ? 'bg-white text-emerald-700 border-white'
                                    : 'bg-amber-600/80 text-white border-amber-300'
                            }`}
                        >
                            ⑥LINE URL: {demoLineEnabled ? '本部登録済（有効）' : '未登録（待機中）'}
                        </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] pt-1 border-t border-amber-400/50">
                        <span className="font-semibold opacity-95">②報酬覚書レート確認:</span>
                        {[
                            { label: '自動判定(auto)', value: null },
                            { label: '50%', value: 0.5 },
                            { label: '55%', value: 0.55 },
                            { label: '60%', value: 0.6 },
                            { label: '65%', value: 0.65 },
                            { label: '70%', value: 0.7 },
                        ].map((opt) => {
                            const active =
                                opt.value === null
                                    ? demoRank === null
                                    : demoRank !== null && Math.abs(demoRank - opt.value) < 1e-8
                            return (
                                <button
                                    key={opt.label}
                                    type="button"
                                    onClick={() => setDemoRank(opt.value)}
                                    className={`px-2 py-0.5 rounded-md font-semibold border transition-colors ${
                                        active
                                            ? 'bg-white text-blue-700 border-white'
                                            : 'bg-amber-600/80 text-white border-amber-300'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}

            {/* ヘッダー */}
            <div className="text-center space-y-1.5 pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                    コーチ・オンボーディングガイド
                </span>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                    契約・稼働準備ガイド
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed px-2">
                    上から順番に6ステップを進めるだけで、契約から稼働準備までスマホで完結できます。途中で閉じても続きから再開できます。
                </p>
            </div>

            {/* 進捗バーカード（スマホでも常に進捗を把握） */}
            <div className="sticky top-2 z-30 rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-sm p-3.5 sm:p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <span className="text-sm sm:text-base font-extrabold text-slate-900">
                            {remainingSteps === 0 ? '全ステップ完了！' : `あと ${remainingSteps} ステップ`}
                        </span>
                        <Badge
                            variant="outline"
                            className={`text-[11px] font-bold ${
                                remainingSteps === 0
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                        >
                            {completedCount} / {totalSteps} 完了
                        </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                        {remainingSteps > 0 && (
                            <span className="text-[11px] text-slate-500 flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                残り約{remainingMinutes}分
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowStepCards((v) => !v)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg"
                        >
                            <ListChecks className="h-3.5 w-3.5" />
                            <span>{showStepCards ? '一覧を隠す' : '一覧を見る'}</span>
                        </button>
                    </div>
                </div>

                {/* プログレスバー */}
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                        className={`h-full rounded-full transition-all duration-500 ${
                            remainingSteps === 0 ? 'bg-emerald-500' : 'bg-blue-600'
                        }`}
                        style={{ width: `${progressPercent}%` }}
                    />
                </div>
            </div>

            {/* 手続きマニュアル（PDF）常設導線 */}
            <div className="rounded-2xl bg-blue-50/70 border border-blue-200/80 px-3.5 py-3 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-xl bg-white border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
                        <FileText className="h-4 w-4 shrink-0" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                            手続きで迷ったときはマニュアルを確認
                        </p>
                        <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed mt-0.5">
                            全6ステップの手順と画面例をまとめたガイド（全11ページ）です。
                        </p>
                    </div>
                </div>
                <a
                    href="/manuals/coach-onboarding-manual.pdf"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl bg-white hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-300 hover:border-blue-600 shadow-2xs transition-colors text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 shrink-0 touch-manipulation"
                >
                    <FileText className="h-4 w-4 shrink-0" />
                    <span>手続きマニュアルを見る（PDF）</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
            </div>

            {/* ステップカード一覧（6ステップ） */}
            {showStepCards && (
                <div className="space-y-2.5" aria-label="オンボーディングステップ一覧">
                    {COACH_ONBOARDING_STEPS.map((item) => {
                        const status = getStepCardStatus(item.step)
                        const isActive = activeStep === item.step
                        const Icon = STEP_ICONS[item.step]

                        return (
                            <div
                                key={item.step}
                                className={`rounded-2xl border p-3.5 sm:p-4 transition-all ${
                                    isActive
                                        ? 'bg-blue-50/60 border-blue-400 ring-2 ring-blue-500/15 shadow-sm'
                                        : status === 'completed'
                                            ? 'bg-emerald-50/40 border-emerald-200'
                                            : status === 'waiting_admin'
                                                ? 'bg-amber-50/40 border-amber-200'
                                                : 'bg-white border-slate-200'
                                }`}
                            >
                                <div className="flex items-start gap-3">
                                    {/* 番号 / 完了アイコン */}
                                    <div
                                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-bold text-sm ${
                                            status === 'completed'
                                                ? 'bg-emerald-500 text-white'
                                                : isActive
                                                    ? 'bg-blue-600 text-white'
                                                    : status === 'waiting_admin'
                                                        ? 'bg-amber-100 text-amber-700'
                                                        : 'bg-slate-100 text-slate-600'
                                        }`}
                                    >
                                        {status === 'completed' ? (
                                            <Check className="h-5 w-5 stroke-[2.5]" />
                                        ) : (
                                            <Icon className="h-4 w-4" />
                                        )}
                                    </div>

                                    <div className="flex-1 min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[11px] font-bold text-slate-500">
                                                STEP {item.step}
                                            </span>
                                            {status === 'completed' && (
                                                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-0 text-[10px] px-1.5 py-0">
                                                    完了
                                                </Badge>
                                            )}
                                            {status === 'in_progress' && (
                                                <Badge className="bg-blue-600 text-white hover:bg-blue-600 border-0 text-[10px] px-1.5 py-0">
                                                    進行中
                                                </Badge>
                                            )}
                                            {status === 'waiting_admin' && (
                                                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-0 text-[10px] px-1.5 py-0">
                                                    本部準備待ち
                                                </Badge>
                                            )}
                                            {status === 'not_started' && (
                                                <Badge variant="outline" className="text-slate-500 border-slate-200 text-[10px] px-1.5 py-0">
                                                    未着手
                                                </Badge>
                                            )}
                                            <span className="text-[11px] text-slate-400 flex items-center gap-0.5 ml-auto">
                                                <Clock className="h-3 w-3" />
                                                約{item.estimatedMinutes}分
                                            </span>
                                        </div>

                                        <div className="font-bold text-sm text-slate-900 leading-snug">
                                            {item.title}
                                        </div>
                                        <p className="text-xs text-slate-600 leading-relaxed">
                                            {item.description}
                                        </p>

                                        <div className="pt-1.5 flex flex-wrap items-center justify-end gap-2">
                                            {item.step === 5 && effectiveGoogleChatSpaceUrl && (
                                                <Button
                                                    asChild
                                                    size="sm"
                                                    className="h-8 text-xs font-bold rounded-lg px-3 bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
                                                >
                                                    <a
                                                        href={effectiveGoogleChatSpaceUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                    >
                                                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                                        スペースに参加する
                                                    </a>
                                                </Button>
                                            )}
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={isActive ? 'default' : status === 'completed' ? 'outline' : 'secondary'}
                                                onClick={() => handleSelectStep(item.step)}
                                                className={`h-8 text-xs font-bold rounded-lg px-3.5 ${
                                                    isActive
                                                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                                        : status === 'completed'
                                                            ? 'border-emerald-300 text-emerald-700 bg-white hover:bg-emerald-50'
                                                            : 'bg-slate-900 text-white hover:bg-slate-800'
                                                }`}
                                            >
                                                {isActive
                                                    ? '入力中'
                                                    : status === 'completed'
                                                        ? '確認・修正'
                                                        : status === 'waiting_admin'
                                                            ? '状況を見る'
                                                            : 'はじめる'}
                                                <ChevronRight className="ml-1 h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* アクティブステップ作業エリア */}
            <div ref={activePanelRef} className="scroll-mt-24">
                {/* ================= STEP 1: プロフィール登録 ================= */}
                {activeStep === 1 && (
                    <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                        <CardHeader className="bg-slate-50/80 border-b pb-4 px-4 sm:px-6">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5 text-blue-600 font-bold text-xs">
                                    <User className="h-4 w-4" />
                                    STEP 1 / 6（目安: 約2分）
                                </span>
                                {completedSteps.includes(1) && (
                                    <Badge className="bg-emerald-100 text-emerald-700 border-0 text-[10px]">
                                        保存済
                                    </Badge>
                                )}
                            </div>
                            <CardTitle className="text-base sm:text-lg text-slate-900">
                                プロフィール登録
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm text-slate-600">
                                生徒様との連絡や案件マッチングに使用する基本情報を登録します。
                            </CardDescription>
                        </CardHeader>

                        <form onSubmit={handleSaveProfile}>
                            <CardContent className="pt-5 px-4 sm:px-6 space-y-5">
                                {/* 顔写真 */}
                                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border bg-slate-50/60">
                                    <Avatar className="w-20 h-20 border-2 border-white shadow-md">
                                        <AvatarImage src={profileData.avatar_url || ''} />
                                        <AvatarFallback className="bg-blue-100 text-blue-700 text-lg font-bold">
                                            {profileData.full_name?.slice(0, 2) || '写真'}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="space-y-1.5 text-center sm:text-left flex-1">
                                        <Label className="text-xs font-semibold text-slate-700">
                                            プロフィール写真（顔写真）
                                        </Label>
                                        <p className="text-xs text-slate-500">
                                            生徒や保護者に安心感を与える明るい笑顔の写真を推奨します（選択後に丸枠の位置・大きさを調整できます）。
                                        </p>
                                        <div className="pt-1">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={uploadingAvatar}
                                                className="relative bg-white h-9 whitespace-nowrap inline-flex items-center"
                                            >
                                                <input
                                                    type="file"
                                                    accept="image/*"
                                                    onChange={handleAvatarFileSelect}
                                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                                />
                                                {uploadingAvatar ? (
                                                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin shrink-0" />
                                                ) : (
                                                    <Camera className="mr-2 h-3.5 w-3.5 shrink-0" />
                                                )}
                                                {uploadingAvatar
                                                    ? 'アップロード中...'
                                                    : profileData.avatar_url
                                                        ? '写真を変更・調整する'
                                                        : '写真を選択する'}
                                            </Button>
                                        </div>
                                    </div>
                                </div>

                                {/* 氏名・フリガナ */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="onb_full_name" className="text-xs font-semibold text-slate-700">
                                            お名前（漢字）<span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            id="onb_full_name"
                                            value={profileData.full_name}
                                            onChange={(e) =>
                                                setProfileData((p) => ({ ...p, full_name: e.target.value }))
                                            }
                                            placeholder="例: 山田 太郎"
                                            required
                                            className="h-11 bg-white"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="onb_full_name_kana" className="text-xs font-semibold text-slate-700">
                                            フリガナ（カタカナ）
                                        </Label>
                                        <Input
                                            id="onb_full_name_kana"
                                            value={profileData.full_name_kana}
                                            onChange={(e) =>
                                                setProfileData((p) => ({ ...p, full_name_kana: e.target.value }))
                                            }
                                            placeholder="例: ヤマダ タロウ"
                                            className="h-11 bg-white"
                                        />
                                    </div>
                                </div>

                                {/* 性別（体験日程提案に掲載） */}
                                <div className="space-y-2">
                                    <Label className="text-xs font-semibold text-slate-700">
                                        性別（お客様への日程提案に載ります）<span className="text-red-500">*</span>
                                    </Label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            aria-pressed={profileData.gender === 'male'}
                                            onClick={() =>
                                                setProfileData((p) => ({ ...p, gender: 'male' }))
                                            }
                                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-bold transition-colors ${
                                                profileData.gender === 'male'
                                                    ? 'bg-sky-700 text-white border-sky-700'
                                                    : 'bg-white text-sky-900 border-sky-200 hover:bg-sky-50'
                                            }`}
                                        >
                                            男性
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={profileData.gender === 'female'}
                                            onClick={() =>
                                                setProfileData((p) => ({ ...p, gender: 'female' }))
                                            }
                                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-bold transition-colors ${
                                                profileData.gender === 'female'
                                                    ? 'bg-pink-700 text-white border-pink-700'
                                                    : 'bg-white text-pink-900 border-pink-200 hover:bg-pink-50'
                                            }`}
                                        >
                                            女性
                                        </button>
                                    </div>
                                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs text-sky-950 leading-relaxed space-y-1">
                                        <p>
                                            体験レッスンの日程提案をお客様にお送りする際、コーチのお名前は非公開のまま、ここで選択した性別（「男性コーチ」または「女性コーチ」）がお客様への日程提案に載ります。
                                        </p>
                                        {profileData.gender && (
                                            <p className="font-bold text-sky-900">
                                                日程提案での表示例：{profileData.gender === 'female' ? '女性コーチ' : '男性コーチ'}（氏名は確定まで非公開）
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* 電話番号 */}
                                <div className="space-y-1.5">
                                    <Label htmlFor="onb_phone_number" className="text-xs font-semibold text-slate-700">
                                        電話番号（緊急連絡先）
                                    </Label>
                                    <Input
                                        id="onb_phone_number"
                                        type="tel"
                                        value={profileData.phone_number}
                                        onChange={(e) =>
                                            setProfileData((p) => ({ ...p, phone_number: e.target.value }))
                                        }
                                        placeholder="例: 090-1234-5678"
                                        className="h-11 bg-white"
                                    />
                                </div>

                                {/* 基本活動エリア */}
                                <div className="space-y-2 pt-2 border-t">
                                    <div>
                                        <Label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                                            <MapPin className="h-4 w-4 text-blue-600" />
                                            基本活動エリア・最寄り駅
                                        </Label>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            指導可能な都道府県・市区町村やアクセスしやすい路線・駅を選択してください。
                                        </p>
                                    </div>
                                    <AreaStationPicker
                                        value={profileData.base_area}
                                        onChange={(newVal) =>
                                            setProfileData((p) => ({ ...p, base_area: newVal }))
                                        }
                                    />
                                </div>

                                {/* Google Chat招待用Gmailアドレス（STEP 1で事前取得し自動スペース作成に備える） */}
                                <div className="space-y-2.5 pt-2 border-t">
                                    <div>
                                        <Label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                                            <Mail className="h-4 w-4 text-blue-600 shrink-0" />
                                            Google Chat用Gmailアドレス <span className="text-red-500">*</span>
                                        </Label>
                                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                            STEP 4完了と同時に専用チャットスペースを自動準備するため、Google Chatで使用するGmailをここで確認します。
                                        </p>
                                    </div>

                                    {defaultIsGmail ? (
                                        <div className="space-y-2">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setUseAccountEmail(true)}
                                                    className={`p-3 rounded-xl border text-left transition-all ${
                                                        useAccountEmail
                                                            ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20'
                                                            : 'border-slate-200 bg-white'
                                                    }`}
                                                >
                                                    <div className="text-xs font-bold text-slate-800">
                                                        登録メールをそのまま使う
                                                    </div>
                                                    <div className="text-[11px] font-mono text-slate-600 break-all mt-0.5">
                                                        {profile.email}
                                                    </div>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setUseAccountEmail(false)}
                                                    className={`p-3 rounded-xl border text-left transition-all ${
                                                        !useAccountEmail
                                                            ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20'
                                                            : 'border-slate-200 bg-white'
                                                    }`}
                                                >
                                                    <div className="text-xs font-bold text-slate-800">
                                                        別のGmailを指定する
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                                        別アカウントで参加する場合
                                                    </div>
                                                </button>
                                            </div>
                                            {!useAccountEmail && (
                                                <Input
                                                    type="email"
                                                    value={customGmail}
                                                    onChange={(e) => setCustomGmail(e.target.value)}
                                                    placeholder="例: yourname@gmail.com"
                                                    required
                                                    className="h-11 bg-white"
                                                />
                                            )}
                                        </div>
                                    ) : (
                                        <Input
                                            type="email"
                                            value={customGmail}
                                            onChange={(e) => setCustomGmail(e.target.value)}
                                            placeholder="例: yourname@gmail.com"
                                            required
                                            className="h-11 bg-white"
                                        />
                                    )}
                                </div>
                            </CardContent>

                            <CardFooter className="bg-slate-50/80 border-t py-4 px-4 sm:px-6 flex justify-end">
                                <Button
                                    type="submit"
                                    disabled={loading || !profileData.full_name.trim()}
                                    className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold h-11 px-4 sm:px-6 rounded-xl text-xs sm:text-sm"
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            保存中...
                                        </>
                                    ) : (
                                        <>
                                            保存してSTEP 2へ（契約書確認）
                                            <ChevronRight className="ml-1.5 h-4 w-4" />
                                        </>
                                    )}
                                </Button>
                            </CardFooter>
                        </form>
                    </Card>
                )}

                {/* ================= STEP 2: 契約書の確認・電子署名 ================= */}
                {activeStep === 2 && (
                    <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                        <CardHeader className="bg-slate-50/80 border-b pb-4 px-4 sm:px-6">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5 text-blue-600 font-bold text-xs">
                                    <ShieldCheck className="h-4 w-4" />
                                    STEP 2 / 6（目安: 約3分）
                                </span>
                                {completedSteps.includes(2) && (
                                    <Badge className="bg-emerald-100 text-emerald-700 border-0 text-[10px]">
                                        電子署名済
                                    </Badge>
                                )}
                            </div>
                            <CardTitle className="text-base sm:text-lg text-slate-900">
                                契約書の確認・電子署名（3通）
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm text-slate-600">
                                「業務委託基本契約書」「報酬に関する覚書」「秘密保持契約書（NDA）」の3通をご確認の上、ご署名ください。
                            </CardDescription>
                        </CardHeader>

                        <CardContent className="pt-5 px-4 sm:px-6 space-y-5">
                            <Tabs defaultValue="basic" className="w-full">
                                <TabsList className="grid w-full grid-cols-3 h-10 bg-slate-100 p-1">
                                    <TabsTrigger value="basic" className="text-[11px] sm:text-xs font-semibold px-1">
                                        ① 基本契約書
                                    </TabsTrigger>
                                    <TabsTrigger value="memo" className="text-[11px] sm:text-xs font-semibold px-1">
                                        ② 報酬覚書
                                    </TabsTrigger>
                                    <TabsTrigger value="nda" className="text-[11px] sm:text-xs font-semibold px-1">
                                        ③ NDA
                                    </TabsTrigger>
                                </TabsList>

                                {/* ① 業務委託基本契約書 */}
                                <TabsContent value="basic" className="mt-3">
                                    <div className="border rounded-xl p-4 bg-white max-h-[320px] overflow-y-auto space-y-3 text-xs leading-relaxed text-slate-700 shadow-inner">
                                        <h3 className="font-bold text-sm text-center text-slate-900 border-b pb-2">
                                            {BASIC_AGREEMENT.title}
                                        </h3>
                                        <p className="text-slate-600">{BASIC_AGREEMENT.preamble}</p>
                                        {BASIC_AGREEMENT.articles.map((art, idx) => (
                                            <div key={idx} className="space-y-1">
                                                <h4 className="font-bold text-slate-900">{art.title}</h4>
                                                {Array.isArray(art.content) ? (
                                                    <div className="space-y-0.5 pl-2">
                                                        {art.content.map((c, i) => (
                                                            <p key={i}>{c}</p>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <p className="pl-2">{art.content}</p>
                                                )}
                                            </div>
                                        ))}
                                        <div className="pt-3 border-t space-y-1 text-[11px] text-slate-500">
                                            <div className="font-semibold text-slate-700">【契約締結元（甲）】</div>
                                            <div>名称: {COMPANY_INFO.name} / 代表者: {COMPANY_INFO.representative}</div>
                                            <div>所在地: 〒{COMPANY_INFO.postalCode} {COMPANY_INFO.address}</div>
                                        </div>
                                    </div>
                                </TabsContent>

                                {/* ② 報酬に関する覚書 */}
                                <TabsContent value="memo" className="mt-3">
                                    <div className="border rounded-xl p-4 bg-white max-h-[380px] overflow-y-auto space-y-3 text-xs leading-relaxed text-slate-700 shadow-inner">
                                        <CompensationMemorandumBody
                                            overrideCoachRank={memorandumDisplayRate}
                                            coachName={signerName.trim() || profile.full_name}
                                            termsHeadingLabel={memorandumTermsHeading}
                                            compact={true}
                                        />
                                    </div>
                                </TabsContent>

                                {/* ③ 秘密保持契約書（NDA） */}
                                <TabsContent value="nda" className="mt-3">
                                    <div className="border rounded-xl p-4 bg-white max-h-[320px] overflow-y-auto space-y-3 text-xs leading-relaxed text-slate-700 shadow-inner">
                                        <h3 className="font-bold text-sm text-center text-slate-900 border-b pb-2">
                                            {NDA_AGREEMENT.title}
                                        </h3>
                                        <p className="text-slate-600">{NDA_AGREEMENT.preamble}</p>
                                        {NDA_AGREEMENT.articles.map((art, idx) => (
                                            <div key={idx} className="space-y-1">
                                                <h4 className="font-bold text-slate-900">{art.title}</h4>
                                                {Array.isArray(art.content) ? (
                                                    <div className="space-y-0.5 pl-2">
                                                        {art.content.map((c, i) => (
                                                            <p key={i}>{c}</p>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <p className="pl-2">{art.content}</p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </TabsContent>
                            </Tabs>

                            {/* 署名者情報 */}
                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                                <div className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                                    <User className="h-4 w-4 text-blue-600" />
                                    署名者（受託者: 乙）情報
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label htmlFor="onb_signer_name" className="text-xs font-semibold text-slate-700">
                                            氏名（本名）<span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            id="onb_signer_name"
                                            value={signerName}
                                            onChange={(e) => setSignerName(e.target.value)}
                                            placeholder="例: 山田 太郎"
                                            className="h-11 bg-white"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="onb_signer_address" className="text-xs font-semibold text-slate-700">
                                            現住所（番地・部屋番号まで）<span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            id="onb_signer_address"
                                            value={signerAddress}
                                            onChange={(e) => setSignerAddress(e.target.value)}
                                            placeholder="例: 東京都渋谷区〇〇 1-2-3"
                                            className="h-11 bg-white"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* 3通の同意チェック */}
                            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/50 space-y-3">
                                <div className="flex items-start gap-2.5">
                                    <Checkbox
                                        id="onb_agree_basic"
                                        checked={agreedBasic}
                                        onCheckedChange={(c) => setAgreedBasic(!!c)}
                                        className="mt-0.5 shrink-0"
                                    />
                                    <Label htmlFor="onb_agree_basic" className="text-xs font-medium text-slate-800 leading-relaxed cursor-pointer">
                                        「業務委託基本契約書」の全文を確認し、同意します。
                                    </Label>
                                </div>
                                <div className="flex items-start gap-2.5">
                                    <Checkbox
                                        id="onb_agree_memo"
                                        checked={agreedMemo}
                                        onCheckedChange={(c) => setAgreedMemo(!!c)}
                                        className="mt-0.5 shrink-0"
                                    />
                                    <Label htmlFor="onb_agree_memo" className="text-xs font-medium text-slate-800 leading-relaxed cursor-pointer">
                                        「報酬に関する覚書（2026年6月改定）」の内容（
                                        {memorandumRewardTerms.mode === 'fixed' && memorandumRewardTerms.ratePercent !== null ? (
                                            <strong className="text-blue-700">
                                                個別適用報酬率: {memorandumRewardTerms.ratePercent}%
                                            </strong>
                                        ) : (
                                            <span>報酬率: 自動判定（第2条スライド制）</span>
                                        )}
                                        ・体験レッスン報酬: {memorandumRewardTerms.trialRewardAmountLabel}・
                                        {memorandumRewardTerms.transportationSummary}）を確認し、同意します。
                                    </Label>
                                </div>
                                <div className="flex items-start gap-2.5">
                                    <Checkbox
                                        id="onb_agree_nda"
                                        checked={agreedNda}
                                        onCheckedChange={(c) => setAgreedNda(!!c)}
                                        className="mt-0.5 shrink-0"
                                    />
                                    <Label htmlFor="onb_agree_nda" className="text-xs font-medium text-slate-800 leading-relaxed cursor-pointer">
                                        「秘密保持契約書（NDA）」の内容を確認し、個人情報および秘密情報の厳格な管理に同意します。
                                    </Label>
                                </div>
                                <div className="text-[11px] text-slate-500 flex items-start gap-1.5 pt-2 border-t border-blue-100">
                                    <AlertCircle className="h-3.5 w-3.5 text-blue-500 shrink-0 mt-0.5" />
                                    <span>同意日時・IPアドレス・端末情報が電磁的記録（電子署名ログ）として安全に保存されます。</span>
                                </div>
                            </div>
                        </CardContent>

                        <CardFooter className="bg-slate-50/80 border-t py-4 px-4 sm:px-6 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setActiveStep(1)}
                                className="w-full sm:w-auto h-10"
                            >
                                <ChevronLeft className="mr-1 h-4 w-4" />
                                STEP 1へ戻る
                            </Button>
                            <Button
                                type="button"
                                onClick={handleAgreeContracts}
                                disabled={
                                    loading ||
                                    !agreedBasic ||
                                    !agreedMemo ||
                                    !agreedNda ||
                                    !signerName.trim() ||
                                    !signerAddress.trim()
                                }
                                className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold h-11 px-4 sm:px-6 rounded-xl text-xs sm:text-sm"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        記録中...
                                    </>
                                ) : (
                                    <>
                                        3通に同意してSTEP 3へ
                                        <ChevronRight className="ml-1.5 h-4 w-4" />
                                    </>
                                )}
                            </Button>
                        </CardFooter>
                    </Card>
                )}

                {/* ================= STEP 3: 報酬振込先・源泉徴収登録 ================= */}
                {activeStep === 3 && (
                    <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                        <CardHeader className="bg-slate-50/80 border-b pb-4 px-4 sm:px-6">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5 text-blue-600 font-bold text-xs">
                                    <CreditCard className="h-4 w-4" />
                                    STEP 3 / 6（目安: 約2分）
                                </span>
                                {completedSteps.includes(3) && (
                                    <Badge className="bg-emerald-100 text-emerald-700 border-0 text-[10px]">
                                        登録済
                                    </Badge>
                                )}
                            </div>
                            <CardTitle className="text-base sm:text-lg text-slate-900">
                                報酬振込先口座・源泉徴収の登録
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm text-slate-600">
                                毎月のレッスン報酬をお支払いする銀行口座と、源泉徴収の適用区分をご入力ください。
                            </CardDescription>
                        </CardHeader>

                        <form onSubmit={handleSaveBankAndTax}>
                            <CardContent className="pt-5 px-4 sm:px-6 space-y-5">
                                {/* 銀行口座 */}
                                <div className="space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="onb_bank_name" className="text-xs font-semibold text-slate-700">
                                                金融機関名 <span className="text-red-500">*</span>
                                            </Label>
                                            <Input
                                                id="onb_bank_name"
                                                value={bankData.bank_name}
                                                onChange={(e) =>
                                                    setBankData((b) => ({ ...b, bank_name: e.target.value }))
                                                }
                                                placeholder="例: 三菱UFJ銀行"
                                                required
                                                className="h-11 bg-white"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="onb_branch_name" className="text-xs font-semibold text-slate-700">
                                                支店名 / 支店番号 <span className="text-red-500">*</span>
                                            </Label>
                                            <Input
                                                id="onb_branch_name"
                                                value={bankData.branch_name}
                                                onChange={(e) =>
                                                    setBankData((b) => ({ ...b, branch_name: e.target.value }))
                                                }
                                                placeholder="例: 渋谷支店 (123)"
                                                required
                                                className="h-11 bg-white"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-semibold text-slate-700">口座種別</Label>
                                            <Select
                                                value={bankData.account_type}
                                                onValueChange={(val) =>
                                                    setBankData((b) => ({ ...b, account_type: val }))
                                                }
                                            >
                                                <SelectTrigger className="h-11 bg-white">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="普通">普通</SelectItem>
                                                    <SelectItem value="当座">当座</SelectItem>
                                                    <SelectItem value="貯蓄">貯蓄</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="onb_account_number" className="text-xs font-semibold text-slate-700">
                                                口座番号（半角数字） <span className="text-red-500">*</span>
                                            </Label>
                                            <Input
                                                id="onb_account_number"
                                                inputMode="numeric"
                                                value={bankData.account_number}
                                                onChange={(e) =>
                                                    setBankData((b) => ({ ...b, account_number: e.target.value }))
                                                }
                                                placeholder="例: 1234567"
                                                maxLength={8}
                                                required
                                                className="h-11 bg-white font-mono"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="onb_account_holder_name" className="text-xs font-semibold text-slate-700">
                                            口座名義（全角カタカナ） <span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            id="onb_account_holder_name"
                                            value={bankData.account_holder_name}
                                            onChange={(e) =>
                                                setBankData((b) => ({
                                                    ...b,
                                                    account_holder_name: e.target.value,
                                                }))
                                            }
                                            placeholder="例: ヤマダ タロウ"
                                            required
                                            className="h-11 bg-white"
                                        />
                                    </div>
                                </div>

                                {/* 源泉徴収区分 */}
                                <div className="pt-4 border-t space-y-3">
                                    <div className="flex items-center gap-1.5 font-bold text-sm text-slate-800">
                                        <Building2 className="h-4 w-4 text-blue-600" />
                                        源泉徴収（所得税 10.21%）の区分
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => setEntityType('individual')}
                                            className={`p-3.5 rounded-xl border text-left transition-all ${
                                                entityType === 'individual'
                                                    ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold text-slate-900">
                                                    個人（個人事業主・副業）
                                                </span>
                                                {entityType === 'individual' && (
                                                    <CheckCircle2 className="h-4 w-4 text-blue-600" />
                                                )}
                                            </div>
                                            <p className="text-[11px] text-slate-600 mt-1">
                                                源泉徴収あり（10.21%控除して振込）
                                            </p>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setEntityType('corporation')}
                                            className={`p-3.5 rounded-xl border text-left transition-all ${
                                                entityType === 'corporation'
                                                    ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold text-slate-900">
                                                    法人契約
                                                </span>
                                                {entityType === 'corporation' && (
                                                    <CheckCircle2 className="h-4 w-4 text-blue-600" />
                                                )}
                                            </div>
                                            <p className="text-[11px] text-slate-600 mt-1">
                                                源泉徴収なし（法人口座へ振込）
                                            </p>
                                        </button>
                                    </div>

                                    <div className="space-y-1.5 pt-1">
                                        <Label htmlFor="onb_invoice_number" className="text-xs font-semibold text-slate-700">
                                            インボイス登録番号（お持ちの場合のみ・任意）
                                        </Label>
                                        <Input
                                            id="onb_invoice_number"
                                            value={invoiceNumber}
                                            onChange={(e) => setInvoiceNumber(e.target.value)}
                                            placeholder="例: T1234567890123（未登録の方は空欄）"
                                            className="h-11 bg-white font-mono text-xs sm:text-sm"
                                        />
                                    </div>
                                </div>
                            </CardContent>

                            <CardFooter className="bg-slate-50/80 border-t py-4 px-4 sm:px-6 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => setActiveStep(2)}
                                    className="w-full sm:w-auto h-10"
                                >
                                    <ChevronLeft className="mr-1 h-4 w-4" />
                                    STEP 2へ戻る
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold h-11 px-4 sm:px-6 rounded-xl text-xs sm:text-sm"
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            保存中...
                                        </>
                                    ) : (
                                        <>
                                            保存してSTEP 4へ（稼働枠登録）
                                            <ChevronRight className="ml-1.5 h-4 w-4" />
                                        </>
                                    )}
                                </Button>
                            </CardFooter>
                        </form>
                    </Card>
                )}

                {/* ================= STEP 6: 公式LINE管理者承認（最終ステップ） ================= */}
                {activeStep === 6 && (
                    <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                        <CardHeader className="bg-emerald-50/70 border-b pb-4 px-4 sm:px-6">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-bold text-xs">
                                    <Smartphone className="h-4 w-4" />
                                    STEP 6 / 6（最終ステップ・目安: 約2分）
                                </span>
                                {effectiveLineAdminUrl ? (
                                    <Badge className="bg-emerald-600 text-white border-0 text-[10px]">
                                        招待URL有効
                                    </Badge>
                                ) : (
                                    <Badge className="bg-amber-100 text-amber-800 border-0 text-[10px]">
                                        本部準備中
                                    </Badge>
                                )}
                            </div>
                            <CardTitle className="text-base sm:text-lg text-slate-900">
                                公式LINE 管理者承認
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm text-slate-600">
                                生徒・保護者様との連絡に使用するコーチ専用公式LINEの管理者に参加します。
                            </CardDescription>
                        </CardHeader>

                        <CardContent className="pt-5 px-4 sm:px-6 space-y-4">
                            {effectiveLineAdminUrl ? (
                                <div className="p-4 rounded-xl border-2 border-emerald-300 bg-emerald-50/40 space-y-3.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="space-y-1">
                                            <div className="font-bold text-sm text-emerald-950 flex items-center gap-1.5">
                                                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                                招待URLが準備できました
                                            </div>
                                            <p className="text-xs text-slate-600 leading-relaxed">
                                                下のボタンをタップし、LINE公式アカウントの管理者承認を完了してください。
                                            </p>
                                            {lineUrlUpdatedAt && (
                                                <p className="text-[11px] text-slate-500">
                                                    発行日時: {formatShortDateTime(lineUrlUpdatedAt)}（有効期限24時間）
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {isLineUrlExpired && (
                                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                                            <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                                            <span>
                                                登録から24時間以上経過しているため、招待URLが期限切れの可能性があります。開けない場合は新吉へ再発行をご依頼ください。
                                            </span>
                                        </div>
                                    )}

                                    <Button
                                        asChild
                                        className="w-full bg-[#06C755] hover:bg-[#05b34c] text-white font-bold h-12 rounded-xl shadow-sm gap-2 text-sm"
                                    >
                                        <a href={effectiveLineAdminUrl} target="_blank" rel="noopener noreferrer">
                                            <ExternalLink className="h-4 w-4 shrink-0" />
                                            公式LINEの管理者に参加する
                                        </a>
                                    </Button>

                                    <div className="flex items-start gap-2.5 pt-2 border-t border-emerald-200/70">
                                        <Checkbox
                                            id="onb_line_confirm"
                                            checked={lineAdminConfirmed}
                                            onCheckedChange={(c) => setLineAdminConfirmed(c === true)}
                                            className="mt-0.5 shrink-0 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                                        />
                                        <Label
                                            htmlFor="onb_line_confirm"
                                            className="text-xs font-semibold text-slate-800 cursor-pointer leading-relaxed"
                                        >
                                            公式LINEの管理者招待を開き、承認（管理者追加）を完了しました
                                        </Label>
                                    </div>
                                </div>
                            ) : (
                                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-3">
                                    <div className="flex items-start gap-2.5">
                                        <Lock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                                        <div className="space-y-1">
                                            <div className="font-bold text-sm text-amber-950">
                                                公式LINEの準備完了をお待ちください
                                            </div>
                                            <p className="text-xs text-slate-600 leading-relaxed">
                                                公式LINEの管理者招待URLは<strong>24時間で失効</strong>するため、STEP 4完了後に専用アカウントを準備してすぐにお送りします。準備ができると専用チャット・メールでお知らせが届き、下のボタンが有効になります。
                                            </p>
                                            {!isDemo && step4NotifiedAt && (
                                                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1 pt-0.5">
                                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                                    準備依頼を自動通知済みです
                                                    {formatShortDateTime(step4NotifiedAt)
                                                        ? `（${formatShortDateTime(step4NotifiedAt)}）`
                                                        : ''}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <Button
                                        type="button"
                                        disabled
                                        className="w-full h-11 rounded-xl bg-slate-200 text-slate-500 font-bold"
                                    >
                                        <Lock className="mr-2 h-4 w-4" />
                                        招待URL準備中（登録後に自動有効化）
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleRefreshStatus}
                                        disabled={refreshing}
                                        className="w-full h-9 text-xs bg-white border-amber-300 text-amber-900 hover:bg-amber-50"
                                    >
                                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                                        最新の状態を確認する
                                    </Button>
                                </div>
                            )}

                            {/* 公式LINE 管理者参加（承認）手順ガイド・アプリDL・FAQ */}
                            <CoachLineSetupGuide variant="onboarding" />

                            <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                                <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                                <span>
                                    <strong>重要:</strong> 個人LINEの交換は契約上禁止されています。生徒様との連絡は必ず専用公式LINEをご使用ください。
                                </span>
                            </div>
                        </CardContent>

                        <CardFooter className="bg-slate-50/80 border-t py-4 px-4 sm:px-6 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setActiveStep(5)}
                                className="w-full sm:w-auto h-10"
                            >
                                <ChevronLeft className="mr-1 h-4 w-4" />
                                STEP 5へ戻る
                            </Button>
                            <Button
                                type="button"
                                onClick={handleConfirmLineAdmin}
                                disabled={loading || !effectiveLineAdminUrl || !lineAdminConfirmed}
                                className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-11 px-4 sm:px-6 rounded-xl shadow-sm text-xs sm:text-sm"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        記録中...
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle2 className="mr-1.5 h-4 w-4" />
                                        承認完了してセットアップを完了する
                                    </>
                                )}
                            </Button>
                        </CardFooter>
                    </Card>
                )}

                {/* ================= STEP 5: Google Chatスペース参加 ================= */}
                {activeStep === 5 && (
                    <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                        <CardHeader className="bg-blue-50/70 border-b pb-4 px-4 sm:px-6">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5 text-blue-700 font-bold text-xs">
                                    <MessageSquare className="h-4 w-4" />
                                    STEP 5 / 6（目安: 約2分）
                                </span>
                                {effectiveGoogleChatSpaceUrl ? (
                                    <Badge className="bg-blue-600 text-white border-0 text-[10px]">
                                        参加リンク有効
                                    </Badge>
                                ) : (
                                    <Badge className="bg-amber-100 text-amber-800 border-0 text-[10px]">
                                        本部登録待ち
                                    </Badge>
                                )}
                            </div>
                            <CardTitle className="text-base sm:text-lg text-slate-900">
                                Google Chatスペース参加
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm text-slate-600">
                                レッスン依頼・本部緊急連絡に使用するGoogle Chatスペースへ参加します。
                            </CardDescription>
                        </CardHeader>

                        <CardContent className="pt-5 px-4 sm:px-6 space-y-4">
                            {/* Gmailアドレス確認 */}
                            <div className="p-4 rounded-xl border border-blue-200 bg-white space-y-3">
                                <div className="font-bold text-xs sm:text-sm text-slate-800 flex items-center gap-1.5">
                                    <Mail className="h-4 w-4 text-blue-600" />
                                    Google Chatで使用するGmailアドレス
                                </div>

                                {defaultIsGmail ? (
                                    <div className="space-y-2.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setUseAccountEmail(true)}
                                                className={`p-3 rounded-xl border text-left transition-all ${
                                                    useAccountEmail
                                                        ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20'
                                                        : 'border-slate-200 bg-white'
                                                }`}
                                            >
                                                <div className="text-xs font-bold text-slate-800">
                                                    現在のGmailを使用
                                                </div>
                                                <div className="text-[11px] font-mono text-slate-600 break-all mt-0.5">
                                                    {profile.email}
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setUseAccountEmail(false)}
                                                className={`p-3 rounded-xl border text-left transition-all ${
                                                    !useAccountEmail
                                                        ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20'
                                                        : 'border-slate-200 bg-white'
                                                }`}
                                            >
                                                <div className="text-xs font-bold text-slate-800">
                                                    別のGmailを指定
                                                </div>
                                                <div className="text-[11px] text-slate-500 mt-0.5">
                                                    別アカウントで参加する場合
                                                </div>
                                            </button>
                                        </div>
                                        {!useAccountEmail && (
                                            <Input
                                                type="email"
                                                value={customGmail}
                                                onChange={(e) => setCustomGmail(e.target.value)}
                                                placeholder="例: yourname@gmail.com"
                                                className="h-11 bg-white"
                                            />
                                        )}
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <Input
                                            type="email"
                                            value={customGmail}
                                            onChange={(e) => setCustomGmail(e.target.value)}
                                            placeholder="例: yourname@gmail.com"
                                            className="h-11 bg-white"
                                        />
                                        <p className="text-[11px] text-slate-500">
                                            ログイン用メール（{profile.email}）以外のGoogleアカウントをご入力ください。
                                        </p>
                                    </div>
                                )}

                                {(!effectiveGoogleChatSpaceUrl ||
                                    (savedChatEmail !== '' &&
                                        getEffectiveGoogleChatEmail().toLowerCase() !== savedChatEmail)) && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={loading}
                                        onClick={() => handleSaveGoogleChat(false)}
                                        className="w-full sm:w-auto h-9 text-xs border-blue-200 text-blue-700 hover:bg-blue-50"
                                    >
                                        {effectiveGoogleChatSpaceUrl
                                            ? 'Gmailアドレスを変更して再招待する'
                                            : 'Gmailアドレスを先に保存する'}
                                    </Button>
                                )}
                            </div>

                            {/* スペース参加ボタン（本部登録で有効化） */}
                            {effectiveGoogleChatSpaceUrl ? (
                                <div className="p-4 rounded-xl border-2 border-blue-300 bg-blue-50/40 space-y-3.5">
                                    <div className="space-y-1">
                                        <div className="font-bold text-sm text-blue-950 flex items-center gap-1.5">
                                            <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                                            {!isDemo && globalChatInviteStatus === 'pending_approval'
                                                ? 'Google Chat 専用スペースの準備ができました'
                                                : 'Google Chat 2スペースの準備ができました'}
                                        </div>
                                        <p className="text-xs text-slate-600 leading-relaxed">
                                            {!isDemo && globalChatInviteStatus === 'pending_approval'
                                                ? 'まず①専用連絡スペースへ参加し、通知設定を「すべて」にして「参加しました」と一言返信してください（②【全体】業務連絡スペースは本部承認後にご案内します）。'
                                                : <>ルール上、以下の<strong>2つのスペース両方</strong>への参加が必要です。参加後、各スペースの通知設定を「すべて」にして「参加しました」と一言返信してください。</>}
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <Button
                                            asChild
                                            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold h-12 rounded-xl shadow-sm gap-2 text-xs sm:text-sm"
                                        >
                                            <a href={effectiveGoogleChatSpaceUrl} target="_blank" rel="noopener noreferrer">
                                                <ExternalLink className="h-4 w-4 shrink-0" />
                                                ① 専用連絡スペースに参加
                                            </a>
                                        </Button>

                                        {!isDemo && globalChatInviteStatus === 'pending_approval' ? (
                                            <Button
                                                type="button"
                                                disabled
                                                variant="outline"
                                                className="w-full bg-slate-100 text-slate-500 border-slate-200 font-bold h-12 rounded-xl gap-2 text-xs sm:text-sm"
                                            >
                                                <Lock className="h-4 w-4 shrink-0" />
                                                ② 【全体】本部承認待ち
                                            </Button>
                                        ) : (
                                            <Button
                                                asChild
                                                variant="outline"
                                                className="w-full bg-white hover:bg-blue-50 text-blue-800 border-blue-300 font-bold h-12 rounded-xl shadow-xs gap-2 text-xs sm:text-sm"
                                            >
                                                <a href={GLOBAL_COACH_CHAT_ROOM_URL} target="_blank" rel="noopener noreferrer">
                                                    <ExternalLink className="h-4 w-4 shrink-0" />
                                                    ② 【全体】業務連絡に参加
                                                </a>
                                            </Button>
                                        )}
                                    </div>

                                    {!isDemo && globalChatInviteStatus === 'pending_approval' && (
                                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-2">
                                            <div className="flex items-start gap-2">
                                                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                                                <span>
                                                    登録メールと異なるGmailを指定されたため、②【全体】業務連絡スペースの招待は本部確認後（数時間以内）に有効になります。先に①専用スペースへご参加ください。
                                                </span>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={handleRefreshStatus}
                                                disabled={refreshing}
                                                className="w-full h-8 text-xs bg-white border-amber-300 text-amber-900 hover:bg-amber-50"
                                            >
                                                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                                                最新の状態を確認する
                                            </Button>
                                        </div>
                                    )}

                                    <div className="flex items-start gap-2.5 pt-2 border-t border-blue-200/70">
                                        <Checkbox
                                            id="onb_gchat_confirm"
                                            checked={googleChatJoinedConfirmed}
                                            onCheckedChange={(c) => setGoogleChatJoinedConfirmed(c === true)}
                                            className="mt-0.5 shrink-0 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                                        />
                                        <Label
                                            htmlFor="onb_gchat_confirm"
                                            className="text-xs font-semibold text-slate-800 cursor-pointer leading-relaxed"
                                        >
                                            {!isDemo && globalChatInviteStatus === 'pending_approval'
                                                ? '①専用連絡スペースへ参加し、通知を「すべて」に設定して「参加しました」と返信しました（②全体スペースは本部承認後に参加します）'
                                                : '2つのスペースへ参加し、通知を「すべて」に設定して「参加しました」と返信しました'}
                                        </Label>
                                    </div>
                                </div>
                            ) : (
                                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-3">
                                    <div className="flex items-start gap-2.5">
                                        <Lock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                                        <div className="space-y-1">
                                            <div className="font-bold text-sm text-amber-950">
                                                Google Chatスペースの準備をお待ちください
                                            </div>
                                            <p className="text-xs text-slate-600 leading-relaxed">
                                                STEP 4完了時の自動作成、または本部から参加リンクが登録されるとスペース参加ボタンが表示されます（別のGmailに変更した場合は「Gmailアドレスを先に保存する」を押してください）。
                                            </p>
                                        </div>
                                    </div>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleRefreshStatus}
                                        disabled={refreshing}
                                        className="w-full h-9 text-xs bg-white border-amber-300 text-amber-900 hover:bg-amber-50"
                                    >
                                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                                        最新の状態を確認する
                                    </Button>
                                </div>
                            )}

                            {/* Google Chatアプリ案内 */}
                            <div className="p-3.5 rounded-xl border bg-slate-50/80 space-y-2">
                                <div className="font-semibold text-xs text-slate-800">
                                    Google Chatアプリ（通知を「許可」に設定してください）
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <Button variant="outline" size="sm" asChild className="bg-white text-xs h-9">
                                        <a
                                            href="https://apps.apple.com/jp/app/google-chat/id1163852619"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            <ExternalLink className="mr-1 h-3.5 w-3.5 text-blue-600" />
                                            iOS版
                                        </a>
                                    </Button>
                                    <Button variant="outline" size="sm" asChild className="bg-white text-xs h-9">
                                        <a
                                            href="https://play.google.com/store/apps/details?id=com.google.android.apps.dynamite"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            <ExternalLink className="mr-1 h-3.5 w-3.5 text-blue-600" />
                                            Android版
                                        </a>
                                    </Button>
                                </div>
                            </div>
                        </CardContent>

                        <CardFooter className="bg-slate-50/80 border-t py-4 px-4 sm:px-6 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setActiveStep(4)}
                                className="w-full sm:w-auto h-10"
                            >
                                <ChevronLeft className="mr-1 h-4 w-4" />
                                STEP 4へ戻る
                            </Button>
                            <Button
                                type="button"
                                onClick={() => handleSaveGoogleChat(true)}
                                disabled={loading || !effectiveGoogleChatSpaceUrl || !googleChatJoinedConfirmed}
                                className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold h-11 px-4 sm:px-6 rounded-xl text-xs sm:text-sm"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        記録中...
                                    </>
                                ) : (
                                    <>
                                        参加完了してSTEP 6へ（公式LINE）
                                        <ChevronRight className="ml-1.5 h-4 w-4" />
                                    </>
                                )}
                            </Button>
                        </CardFooter>
                    </Card>
                )}

                {/* ================= STEP 4: 稼働可能日時の登録 ================= */}
                {activeStep === 4 && (
                    <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                        <CardHeader className="bg-cyan-50/70 border-b pb-4 px-4 sm:px-6">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5 text-cyan-700 font-bold text-xs">
                                    <Calendar className="h-4 w-4" />
                                    STEP 4 / 6（目安: 約2分）
                                </span>
                                <Badge variant="outline" className="bg-white text-cyan-700 border-cyan-200 text-[10px]">
                                    登録済: {availabilities.length}件
                                </Badge>
                            </div>
                            <CardTitle className="text-base sm:text-lg text-slate-900">
                                稼働可能日時の登録
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm text-slate-600">
                                レッスンを担当できる曜日・時間帯・エリアを1件以上登録してください（保存するとGoogle Chatスペースが自動で用意されます）。
                            </CardDescription>
                        </CardHeader>

                        <CardContent className="pt-5 px-4 sm:px-6 space-y-5">
                            {/* スマホ向け 稼働枠追加フォーム */}
                            <div className="p-4 rounded-xl border border-cyan-200 bg-slate-50/70 space-y-4">
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-bold text-slate-800">
                                            1. 曜日を選択（複数選択可）
                                        </Label>
                                        <div className="flex gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setSelectedDays(['月', '火', '水', '木', '金'])}
                                                className="text-[11px] font-semibold text-cyan-700 bg-cyan-50 border border-cyan-200 px-2 py-0.5 rounded-md"
                                            >
                                                平日
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedDays(['土', '日'])}
                                                className="text-[11px] font-semibold text-cyan-700 bg-cyan-50 border border-cyan-200 px-2 py-0.5 rounded-md"
                                            >
                                                土日
                                            </button>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-7 gap-1.5">
                                        {DAYS_OF_WEEK.map((day) => {
                                            const active = selectedDays.includes(day)
                                            return (
                                                <button
                                                    key={day}
                                                    type="button"
                                                    onClick={() => toggleDay(day)}
                                                    className={`h-10 rounded-xl font-bold text-xs border transition-all ${
                                                        active
                                                            ? 'bg-cyan-600 text-white border-cyan-600 shadow-xs'
                                                            : 'bg-white text-slate-700 border-slate-200 hover:border-cyan-300'
                                                    }`}
                                                >
                                                    {day}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label className="text-xs font-bold text-slate-800">2. 時間帯</Label>
                                    <Tabs value={timeMode} onValueChange={(v: any) => setTimeMode(v)}>
                                        <TabsList className="grid grid-cols-3 w-full h-9 bg-slate-200/70 p-0.5">
                                            <TabsTrigger value="preset" className="text-xs font-semibold">
                                                時間帯
                                            </TabsTrigger>
                                            <TabsTrigger value="range" className="text-xs font-semibold">
                                                時間指定
                                            </TabsTrigger>
                                            <TabsTrigger value="until" className="text-xs font-semibold">
                                                〜何時まで
                                            </TabsTrigger>
                                        </TabsList>
                                        <TabsContent value="preset" className="pt-2">
                                            <div className="grid grid-cols-4 gap-1.5">
                                                {TIMES_OF_DAY.map((t) => (
                                                    <button
                                                        key={t}
                                                        type="button"
                                                        onClick={() => setTimeOfDayPreset(t)}
                                                        className={`h-9 rounded-lg text-xs font-semibold border transition-all ${
                                                            timeOfDayPreset === t
                                                                ? 'bg-cyan-600 text-white border-cyan-600'
                                                                : 'bg-white text-slate-700 border-slate-200'
                                                        }`}
                                                    >
                                                        {t}
                                                    </button>
                                                ))}
                                            </div>
                                        </TabsContent>
                                        <TabsContent value="range" className="pt-2">
                                            <div className="flex items-center gap-2">
                                                <Input
                                                    type="time"
                                                    value={startTime}
                                                    onChange={(e) => setStartTime(e.target.value)}
                                                    className="h-10 bg-white flex-1 min-w-0"
                                                />
                                                <span className="text-slate-400 text-xs">〜</span>
                                                <Input
                                                    type="time"
                                                    value={endTime}
                                                    onChange={(e) => setEndTime(e.target.value)}
                                                    className="h-10 bg-white flex-1 min-w-0"
                                                />
                                            </div>
                                        </TabsContent>
                                        <TabsContent value="until" className="pt-2">
                                            <div className="flex items-center gap-2">
                                                <Input
                                                    type="time"
                                                    value={endTime}
                                                    onChange={(e) => setEndTime(e.target.value)}
                                                    className="h-10 bg-white flex-1 min-w-0"
                                                />
                                                <span className="text-xs font-semibold text-slate-600">まで</span>
                                            </div>
                                        </TabsContent>
                                    </Tabs>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label htmlFor="onb_slot_area" className="text-xs font-bold text-slate-800">
                                            3. 指導可能エリア <span className="text-red-500">*</span>
                                        </Label>
                                        <Input
                                            id="onb_slot_area"
                                            value={slotArea}
                                            onChange={(e) => setSlotArea(e.target.value)}
                                            placeholder="例: 渋谷・新宿・世田谷エリア"
                                            className="h-10 bg-white text-xs sm:text-sm"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="onb_slot_notes" className="text-xs font-bold text-slate-800">
                                            メモ（任意）
                                        </Label>
                                        <Input
                                            id="onb_slot_notes"
                                            value={slotNotes}
                                            onChange={(e) => setSlotNotes(e.target.value)}
                                            placeholder="例: 隔週のみ可、15時以降可"
                                            className="h-10 bg-white text-xs sm:text-sm"
                                        />
                                    </div>
                                </div>

                                <Button
                                    type="button"
                                    onClick={handleAddAvailabilitySlot}
                                    disabled={addingSlot}
                                    className="w-full h-10 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-xs sm:text-sm"
                                >
                                    {addingSlot ? (
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Plus className="mr-1.5 h-4 w-4" />
                                    )}
                                    この条件で稼働枠を追加する
                                </Button>
                            </div>

                            {/* 登録済み稼働枠リスト */}
                            <div className="space-y-2">
                                <div className="text-xs font-bold text-slate-700">
                                    登録済みの稼働可能枠（{availabilities.length}件）
                                </div>
                                {availabilities.length === 0 ? (
                                    <div className="p-4 rounded-xl border border-dashed text-center text-xs text-slate-500 bg-slate-50/50">
                                        まだ稼働可能枠が登録されていません。上のフォームから1件以上追加してください。
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {availabilities.map((slot) => (
                                            <div
                                                key={slot.id}
                                                className="flex items-center justify-between gap-2 p-3 rounded-xl border bg-white"
                                            >
                                                <div className="min-w-0 space-y-0.5">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <Badge className="bg-cyan-100 text-cyan-800 hover:bg-cyan-100 border-0 text-xs font-bold">
                                                            {slot.day_of_week}曜日
                                                        </Badge>
                                                        <span className="text-xs font-bold text-slate-800">
                                                            {slot.time_of_day}
                                                        </span>
                                                    </div>
                                                    <div className="text-xs text-slate-600 truncate">
                                                        エリア: {slot.area}
                                                        {slot.notes ? `（${slot.notes}）` : ''}
                                                    </div>
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => handleDeleteAvailabilitySlot(slot.id)}
                                                    disabled={deletingSlotId === slot.id}
                                                    className="text-red-500 hover:text-red-700 hover:bg-red-50 shrink-0 h-8 w-8"
                                                    aria-label="削除"
                                                >
                                                    {deletingSlotId === slot.id ? (
                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="h-4 w-4" />
                                                    )}
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </CardContent>

                        <CardFooter className="bg-slate-50/80 border-t py-4 px-4 sm:px-6 flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setActiveStep(3)}
                                className="w-full sm:w-auto h-10"
                            >
                                <ChevronLeft className="mr-1 h-4 w-4" />
                                STEP 3へ戻る
                            </Button>
                            <Button
                                type="button"
                                onClick={handleCompleteAvailabilityStep4}
                                disabled={loading || availabilities.length === 0}
                                className="w-full sm:w-auto bg-cyan-600 hover:bg-cyan-700 text-white font-bold h-11 px-6 rounded-xl shadow-sm"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        保存・スペース準備中...
                                    </>
                                ) : (
                                    <>
                                        保存してSTEP 5へ（Google Chat）
                                        <ChevronRight className="ml-1.5 h-4 w-4" />
                                    </>
                                )}
                            </Button>
                        </CardFooter>
                    </Card>
                )}

                {/* ================= 完了画面（次の流れの案内） ================= */}
                {activeStep === 'completed' && (
                    <Card className="border-emerald-200 bg-gradient-to-b from-white to-emerald-50/40 shadow-md rounded-2xl overflow-hidden">
                        <CardContent className="pt-8 pb-8 px-4 sm:px-6 text-center space-y-6">
                            <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto text-emerald-600 shadow-inner">
                                <PartyPopper className="h-9 w-9" />
                            </div>

                            <div className="space-y-2 max-w-md mx-auto">
                                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                                    オンボーディングが完了しました！
                                </h2>
                                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                                    全6ステップの手続きが正常に完了しました。ご登録ありがとうございます！
                                </p>
                            </div>

                            {/* 次の流れの案内 */}
                            <div className="max-w-md mx-auto p-4 sm:p-5 rounded-2xl bg-white border border-emerald-200 text-left space-y-3.5 shadow-xs">
                                <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5 border-b pb-2">
                                    <ArrowRight className="h-4 w-4 text-emerald-600" />
                                    これからの流れ（Next Steps）
                                </div>
                                <ol className="space-y-3 text-xs text-slate-700">
                                    <li className="flex items-start gap-2.5">
                                        <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">
                                            1
                                        </span>
                                        <div>
                                            <div className="font-bold text-slate-900">新吉による最終確認（1〜2営業日以内）</div>
                                            <p className="text-slate-600 mt-0.5">
                                                ご登録いただいた口座情報・契約ログ・稼働可能日時を確認し、順次ご案内を開始します。
                                            </p>
                                        </div>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">
                                            2
                                        </span>
                                        <div>
                                            <div className="font-bold text-slate-900">Google Chatでの案件紹介・調整開始</div>
                                            <p className="text-slate-600 mt-0.5">
                                                ご希望エリア・稼働枠に合う体験レッスンのご案内をGoogle Chatにてお送りします。
                                            </p>
                                        </div>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">
                                            3
                                        </span>
                                        <div>
                                            <div className="font-bold text-slate-900">レッスン実施・SPポータルでの報告</div>
                                            <p className="text-slate-600 mt-0.5">
                                                レッスン終了後はポータルの「レッスン報告」から報告すると報酬が自動集計されます。
                                            </p>
                                        </div>
                                    </li>
                                </ol>
                            </div>

                            {/* ログイン情報のご案内 */}
                            <div className="max-w-md mx-auto p-4 sm:p-5 rounded-2xl bg-blue-50/70 border border-blue-200 text-left space-y-2.5 shadow-xs">
                                <div className="font-bold text-sm text-blue-950 flex items-center gap-1.5 border-b border-blue-200/80 pb-2">
                                    <Mail className="h-4 w-4 text-blue-600 shrink-0" />
                                    ログイン情報のご案内（ブックマーク・保存推奨）
                                </div>
                                <div className="space-y-1 text-xs text-slate-700">
                                    <span className="text-[11px] font-semibold text-blue-900 block">
                                        ログイン用メールアドレス（ID）
                                    </span>
                                    <span className="font-mono text-xs sm:text-sm font-bold text-slate-900 break-all block bg-white/80 px-2.5 py-1.5 rounded-lg border border-blue-100">
                                        {profile.email}
                                    </span>
                                </div>
                                <p className="text-xs text-slate-700 leading-relaxed">
                                    コーチポータルおよびレッスン報告フォームは、すべて初期登録時にご自身で設定されたメールアドレスとパスワードでログインできます。
                                </p>
                                <div className="pt-0.5">
                                    <Link
                                        href="/forgot-password"
                                        className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                                    >
                                        <Lock className="h-3.5 w-3.5 shrink-0" />
                                        パスワードを忘れた場合の再設定はこちら
                                    </Link>
                                </div>
                            </div>

                            <div className="pt-2">
                                <Button
                                    onClick={() => {
                                        if (isDemo) {
                                            toast.success('【デモ完了】管理画面へ戻ります')
                                            router.push('/admin/coaches/onboarding')
                                        } else {
                                            router.push('/coach')
                                            router.refresh()
                                        }
                                    }}
                                    className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-12 px-8 rounded-xl shadow-md text-sm sm:text-base"
                                >
                                    {isDemo ? '管理画面（進捗一覧）へ戻る' : 'コーチダッシュボードへ進む'}
                                    <ChevronRight className="ml-2 h-5 w-5" />
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )}
            </div>
            <ProfileImageCropperDialog
                open={cropDialogOpen}
                imageSrc={pendingImageSrc}
                onOpenChange={(nextOpen) => {
                    setCropDialogOpen(nextOpen)
                    if (!nextOpen) {
                        clearPendingImage()
                    }
                }}
                onConfirm={handleCroppedAvatarConfirm}
                onReselectFile={openCropperWithFile}
                saving={uploadingAvatar}
            />
        </div>
    )
}
