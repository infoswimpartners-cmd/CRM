'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card'
import { ChevronLeft, MapPin, Calendar, Info, Lock, Car, Search, Sparkles, Building2, PenLine, Check } from 'lucide-react'
import Link from 'next/link'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { assignLeadAction, getDisplaySettingsAction } from '@/actions/leads'
import { getCoachLocationsAction } from '@/actions/coach-locations'
import {
    detectFlexibleLocationLead,
    parseCandidateLocations,
    isPlaceholderLocation,
} from '@/lib/lead-location-proposal'
import {
    LessonDurationMinutes,
    parseLeadDateTime,
    generateLeadTimeOptions,
    formatLeadDateLabel,
    hasConfirmedTimeRange,
} from '@/lib/lead-datetime'

interface Student {
    id: string
    full_name: string
    full_name_kana: string | null
    line_user_id: string | null
    contact_email: string | null
    contact_phone: string | null
    status: string | null
    student_number: string | null
    membership_type_id: string | null
    membership_types: { name: string } | null
}

interface Lead {
    id: string
    name: string
    full_name_kana: string | null
    gender: string | null
    birth_date: string | null
    email: string | null
    phone: string | null
    area: string | null
    lesson_location: string | null
    frequency: string | null
    available_times: string | null
    skill_level: string | null
    concern?: string | null
    notes: string | null
    status: string | null
    created_at: string
    datetime1: string | null
    datetime2: string | null
    datetime3: string | null
    second_student_name: string | null
    second_student_full_name_kana: string | null
    second_student_gender: string | null
    second_student_birth_date: string | null
    student?: Student | null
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

export default function CoachLeadsPage() {
    const [leads, setLeads] = useState<Lead[]>([])
    const [displaySettings, setDisplaySettings] = useState<Record<string, string>>({})
    const [loading, setLoading] = useState(true)

    // ダイアログ・アサイン用の状態
    const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
    const [selectedDateKey, setSelectedDateKey] = useState<string>('datetime1')
    const [selectedDuration, setSelectedDuration] = useState<LessonDurationMinutes>(60)
    const [showAllHours, setShowAllHours] = useState(false)
    const [customDateStr, setCustomDateStr] = useState('')
    const [selectedDate, setSelectedDate] = useState('')
    const [selectedLocation, setSelectedLocation] = useState('')
    const [assigning, setAssigning] = useState(false)
    const [dialogOpen, setDialogOpen] = useState(false)

    // コーチの場所提案用状態
    const [coachFacilities, setCoachFacilities] = useState<string[]>([])
    const [allFacilities, setAllFacilities] = useState<Array<{ id: string; name: string }>>([])
    const [locationMode, setLocationMode] = useState<'candidate' | 'propose'>('candidate')
    const [proposedLocation, setProposedLocation] = useState('')
    const [facilitySearch, setFacilitySearch] = useState('')
    const [locationProposalNote, setLocationProposalNote] = useState('')
    const [useCustomLocationInput, setUseCustomLocationInput] = useState(false)

    const supabase = createClient()

    useEffect(() => {
        fetchData()
    }, [])

    const fetchData = async () => {
        setLoading(true)
        try {
            // アサイン待ちの案件（status = '募集開始' かつ assigned_coach_id が null）
            const { data: leadsData } = await supabase
                .from('leads')
                .select('*')
                .eq('status', '募集開始')
                .is('assigned_coach_id', null)
                .order('created_at', { ascending: false })

            // 表示設定の取得
            const settingsRes = await getDisplaySettingsAction()
            if (settingsRes.success) {
                setDisplaySettings(settingsRes.value)
            }

            // コーチの対応可能施設および全施設マスタを取得（失敗しても案件一覧取得は継続）
            try {
                const locRes = await getCoachLocationsAction()
                if (locRes.success && locRes.data) {
                    const available = locRes.data.availableFacilities || []
                    setAllFacilities(available)
                    const facilityNameById = new Map(available.map(f => [f.id, f.name]))
                    const resolvedNames = [
                        ...(locRes.data.facilityIds || []).map(id => facilityNameById.get(id)).filter((n): n is string => !!n),
                        ...(locRes.data.customLocations || []),
                        ...(locRes.data.historicalLocations || []),
                    ]
                        .map(n => n.trim())
                        .filter(Boolean)
                    setCoachFacilities(Array.from(new Set(resolvedNames)))
                }
            } catch (locErr) {
                console.error('Error fetching coach locations:', locErr)
            }

            // 既存生徒情報を会員区分名付きで取得
            const { data: studentsData } = await supabase
                .from('students')
                .select(`
                    id,
                    full_name,
                    full_name_kana,
                    line_user_id,
                    contact_email,
                    contact_phone,
                    status,
                    student_number,
                    membership_type_id,
                    membership_types:membership_types!students_membership_type_id_fkey (
                        name
                    )
                `)

            // 生徒情報と案件（リード）の紐付けマッピング
            const matchedLeads = (leadsData || []).map(lead => {
                let matchedStudent: any = null
                if (studentsData) {
                    if (lead.line_user_id) {
                        matchedStudent = studentsData.find(s => s.line_user_id === lead.line_user_id)
                    }
                    if (!matchedStudent && lead.email) {
                        matchedStudent = studentsData.find(s => s.contact_email === lead.email)
                    }
                    if (!matchedStudent && lead.name) {
                        matchedStudent = studentsData.find(s => s.full_name === lead.name)
                    }
                }
                return {
                    ...lead,
                    student: matchedStudent
                }
            })

            setLeads(matchedLeads)
        } catch (error) {
            console.error('Error fetching leads:', error)
            toast.error('データの取得に失敗しました')
        } finally {
            setLoading(false)
        }
    }

    // 指定された条件に合わせて選択中の確定日時を再計算・同期するヘルパー
    const syncSelectedDateOption = (
        targetDt: string | null | undefined,
        duration: LessonDurationMinutes,
        allHours: boolean,
        dateOverride: string,
        prevSelected?: string
    ) => {
        const options = generateLeadTimeOptions(targetDt, {
            durationMinutes: duration,
            showAllHours: allHours,
            overrideDateStr: dateOverride,
        })
        if (options.length === 0) {
            setSelectedDate('')
            return
        }

        // 前回選んでいた開始時刻があれば同じ開始時刻を優先維持
        const prevStartMatch = prevSelected?.match(/(\d{2}:\d{2})〜/)
        if (prevStartMatch) {
            const matched = options.find((o) => o.timeRangeLabel.startsWith(prevStartMatch[1]))
            if (matched) {
                setSelectedDate(matched.value)
                return
            }
        }

        // 初回や希望日変更時は 10:00 開始枠があれば優先、なければ先頭枠を選択
        const preferred = options.find((o) => o.timeRangeLabel.startsWith('10:00'))
        setSelectedDate(preferred?.value || options[0].value)
    }

    // ダイアログを開く際の初期状態をセットアップするヘルパー
    const initializeDialogForLead = (lead: Lead) => {
        setSelectedLead(lead)
        let defaultKey = 'datetime1'
        if (!lead.datetime1) {
            if (lead.datetime2) defaultKey = 'datetime2'
            else if (lead.datetime3) defaultKey = 'datetime3'
            else defaultKey = 'custom'
        }
        setSelectedDateKey(defaultKey)

        const initDuration: LessonDurationMinutes = lead.notes?.includes('90分') ? 90 : 60
        setSelectedDuration(initDuration)
        setShowAllHours(false)

        const targetDateTime =
            defaultKey === 'custom'
                ? null
                : (lead[defaultKey as keyof Lead] as string | null)
        const parsed = parseLeadDateTime(targetDateTime)
        const fallbackTomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]
        const initDateStr = parsed?.dateStr || (defaultKey === 'custom' ? fallbackTomorrow : '')
        setCustomDateStr(initDateStr)
        syncSelectedDateOption(targetDateTime, initDuration, false, initDateStr)

        const candidates = parseCandidateLocations(lead.lesson_location).filter(
            loc => !isPlaceholderLocation(loc)
        )
        if (candidates.length > 0) {
            setLocationMode('candidate')
            setSelectedLocation(candidates[0])
        } else {
            setLocationMode('propose')
            setSelectedLocation('')
        }
        setProposedLocation('')
        setFacilitySearch('')
        setLocationProposalNote('')
        setUseCustomLocationInput(false)
    }

    const handleAssign = async () => {
        if (!selectedLead) return

        if (!selectedDate || !hasConfirmedTimeRange(selectedDate)) {
            toast.error('具体的なレッスン日時（開始〜終了時間）を選択してください')
            return
        }

        const isProposal = locationMode === 'propose'
        const finalLocation = (isProposal ? proposedLocation : selectedLocation).trim()
        if (!finalLocation || isPlaceholderLocation(finalLocation)) {
            toast.error('具体的なレッスン場所を選択または入力してください')
            return
        }

        setAssigning(true)
        try {
            const res = await assignLeadAction(selectedLead.id, selectedDate, finalLocation, {
                isLocationProposal: isProposal,
                locationProposalNote:
                    isProposal && locationProposalNote.trim() ? locationProposalNote.trim() : undefined,
            })
            if (res.success) {
                toast.success('アサインが確定しました！')
                setDialogOpen(false)
                fetchData() // 案件リストを更新
            } else {
                toast.error(res.error || 'アサインに失敗しました')
            }
        } catch (error) {
            toast.error('エラーが発生しました')
            console.error(error)
        } finally {
            setAssigning(false)
        }
    }

    // 個人情報のマスク処理
    const maskName = (name: string | null | undefined): string => {
        if (!name) return '-'
        const trimmed = name.trim()
        if (trimmed.length === 0) return '-'
        return trimmed[0] + '*'
    }

    const maskPhone = (phone: string | null): string => {
        if (!phone) return '-'
        const p = phone.trim()
        if (p.length < 8) return '****'
        return p.substring(0, 3) + '****' + p.substring(p.length - 4)
    }

    const maskEmail = (email: string | null): string => {
        if (!email) return '-'
        const e = email.trim()
        const parts = e.split('@')
        if (parts.length !== 2) return '****'
        const local = parts[0]
        const domain = parts[1]
        if (local.length <= 2) {
            return local[0] + '***@' + domain
        }
        return local.substring(0, 2) + '***@' + domain
    }

    const formatAge = (birthDate: string | null | undefined, mode: string | undefined): string => {
        const age = calculateAge(birthDate)
        if (age === null) return '-'
        if (mode === 'mask') {
            return `${Math.floor(age / 10) * 10}代`
        }
        return `${age}歳`
    }

    const handleDateKeyChange = (key: string, lead: Lead) => {
        setSelectedDateKey(key)
        setShowAllHours(false)
        const targetDateTime =
            key === 'custom' ? null : (lead[key as keyof Lead] as string | null)
        const parsed = parseLeadDateTime(targetDateTime)
        const fallbackTomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]
        const nextDateStr = parsed?.dateStr || (key === 'custom' ? (customDateStr || fallbackTomorrow) : '')
        setCustomDateStr(nextDateStr)
        syncSelectedDateOption(targetDateTime, selectedDuration, false, nextDateStr)
    }

    const handleDurationChange = (duration: LessonDurationMinutes, lead: Lead) => {
        setSelectedDuration(duration)
        const targetDateTime =
            selectedDateKey === 'custom'
                ? null
                : (lead[selectedDateKey as keyof Lead] as string | null)
        syncSelectedDateOption(targetDateTime, duration, showAllHours, customDateStr, selectedDate)
    }

    const handleToggleAllHours = (nextShowAll: boolean, lead: Lead) => {
        setShowAllHours(nextShowAll)
        const targetDateTime =
            selectedDateKey === 'custom'
                ? null
                : (lead[selectedDateKey as keyof Lead] as string | null)
        syncSelectedDateOption(targetDateTime, selectedDuration, nextShowAll, customDateStr, selectedDate)
    }

    const handleCustomDateChange = (nextDateStr: string, lead: Lead) => {
        setCustomDateStr(nextDateStr)
        const targetDateTime =
            selectedDateKey === 'custom'
                ? null
                : (lead[selectedDateKey as keyof Lead] as string | null)
        syncSelectedDateOption(targetDateTime, selectedDuration, showAllHours, nextDateStr, selectedDate)
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" asChild>
                    <Link href="/coach">
                        <ChevronLeft className="h-4 w-4" />
                    </Link>
                </Button>
                <div className="flex flex-col gap-2">
                    <h1 className="text-3xl font-bold tracking-tight">案件紹介一覧</h1>
                    <p className="text-gray-500">現在募集中の新規体験レッスン案件</p>
                </div>
            </div>

            {loading ? (
                <div className="text-center py-12 text-gray-500 font-medium">読み込み中...</div>
            ) : leads.length === 0 ? (
                <div className="text-center py-12 border border-gray-200 rounded-md bg-white text-gray-500">
                    現在アサイン可能な案件はありません。
                </div>
            ) : (
                <div className="grid gap-6 md:grid-cols-2">
                    {leads.map((lead) => {
                        const nameMode = displaySettings.name || 'show'
                        const nameKanaMode = displaySettings.full_name_kana || 'show'
                        const genderMode = displaySettings.gender || 'show'
                        const ageMode = displaySettings.age || 'show'
                        const emailMode = displaySettings.email || 'show'
                        const phoneMode = displaySettings.phone || 'show'
                        const areaMode = displaySettings.area || 'show'
                        const locationMode = displaySettings.lesson_location || 'show'
                        const frequencyMode = displaySettings.frequency || 'show'
                        const availableTimesMode = displaySettings.available_times || 'show'
                        const skillLevelMode = displaySettings.skill_level || 'show'
                        const notesMode = displaySettings.notes || 'show'
                        const datetimeMode = displaySettings.datetime || 'show'
                        const secondStudentMode = displaySettings.second_student || 'show'

                        const isNameMasked = nameMode === 'mask'
                        const isNameHidden = nameMode === 'hide'
                        const flexInfo = detectFlexibleLocationLead(lead)
                        const candidates = parseCandidateLocations(lead.lesson_location).filter(
                            loc => !isPlaceholderLocation(loc)
                        )

                        return (
                            <Card key={lead.id} className="bg-white border border-gray-200 shadow-sm overflow-hidden flex flex-col">
                                <CardHeader className="bg-slate-50 border-b border-gray-100 py-4">
                                    <div className="flex justify-between items-start gap-2">
                                        <div className="flex flex-col gap-1 min-w-0">
                                            <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                                {isNameHidden ? (
                                                    <span>匿名希望</span>
                                                ) : isNameMasked ? (
                                                    <>
                                                        <Lock className="h-4 w-4 text-slate-400" />
                                                        <span>{maskName(lead.name)} 氏</span>
                                                    </>
                                                ) : (
                                                    <span>{lead.name} 様</span>
                                                )}
                                            </CardTitle>
                                            {nameKanaMode !== 'hide' && lead.full_name_kana && (
                                                <span className="text-[10px] text-gray-400">
                                                    {nameKanaMode === 'mask' ? maskName(lead.full_name_kana) : lead.full_name_kana}
                                                </span>
                                            )}
                                            {flexInfo.isFlexible && flexInfo.badgeLabel && (
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        flexInfo.isCarAvailable
                                                            ? 'w-fit mt-0.5 text-[10px] font-bold bg-amber-50 text-amber-800 border-amber-200 gap-1 whitespace-normal break-words'
                                                            : 'w-fit mt-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-800 border-emerald-200 gap-1 whitespace-normal break-words'
                                                    }
                                                >
                                                    {flexInfo.isCarAvailable ? (
                                                        <Car className="h-3 w-3 shrink-0" />
                                                    ) : (
                                                        <MapPin className="h-3 w-3 shrink-0" />
                                                    )}
                                                    <span>{flexInfo.badgeLabel}</span>
                                                </Badge>
                                            )}
                                        </div>
                                        <span className="text-xs text-slate-400 font-medium whitespace-nowrap shrink-0">
                                            申込日: {new Date(lead.created_at).toLocaleDateString('ja-JP')}
                                        </span>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-5 flex-1 space-y-4 text-sm">
                                    {/* 基本プロフィール：性別・年齢 */}
                                    {(genderMode !== 'hide' || ageMode !== 'hide') && (
                                        <div className="flex gap-4 text-xs text-gray-600 bg-slate-50/50 p-2 rounded border border-gray-100/50">
                                            {genderMode !== 'hide' && (
                                                <div>
                                                    <span className="text-gray-400 mr-1">性別:</span>
                                                    <span className="font-semibold text-slate-700">
                                                        {genderMode === 'mask' ? '*' : (lead.gender || '未設定')}
                                                    </span>
                                                </div>
                                            )}
                                            {ageMode !== 'hide' && (
                                                <div>
                                                    <span className="text-gray-400 mr-1">年齢:</span>
                                                    <span className="font-semibold text-slate-700">
                                                        {formatAge(lead.birth_date, ageMode)}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {(areaMode !== 'hide' || locationMode !== 'hide') && (
                                        <div className="grid grid-cols-2 gap-4">
                                            {areaMode !== 'hide' && (
                                                <div className="space-y-1">
                                                    <span className="text-xs text-gray-400 font-medium">希望エリア/駅</span>
                                                    <div className="flex items-center gap-1 text-gray-700">
                                                        <MapPin className="h-4 w-4 text-gray-400 shrink-0" />
                                                        <span className="font-medium truncate">
                                                            {areaMode === 'mask' ? '***' : (lead.area || '未設定')}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}
                                            {locationMode !== 'hide' && (
                                                <div className="space-y-1">
                                                    <span className="text-xs text-gray-400 font-medium">レッスン予定場所</span>
                                                    <div className="flex items-center gap-1 text-gray-700">
                                                        <MapPin className="h-4 w-4 text-blue-500 shrink-0" />
                                                        <span className="font-semibold text-blue-600 truncate">
                                                            {locationMode === 'mask' ? '***' : (lead.lesson_location || '未設定')}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {datetimeMode !== 'hide' && (
                                        <div className="space-y-1.5 border-t border-gray-100 pt-3">
                                            <span className="text-xs text-gray-400 font-medium flex items-center gap-1">
                                                <Calendar className="h-3.5 w-3.5" />
                                                希望日時リスト
                                            </span>
                                            <div className="bg-slate-50 rounded p-2.5 font-mono text-xs text-gray-600 space-y-1">
                                                {datetimeMode === 'mask' ? (
                                                    <div>***</div>
                                                ) : (
                                                    <>
                                                        <div>① {lead.datetime1 || '-'}</div>
                                                        <div>② {lead.datetime2 || '-'}</div>
                                                        <div>③ {lead.datetime3 || '-'}</div>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {(phoneMode !== 'hide' || emailMode !== 'hide') && (
                                        <div className="grid grid-cols-2 gap-4 border-t border-gray-100 pt-3">
                                            {phoneMode !== 'hide' && (
                                                <div className="space-y-1">
                                                    <span className="text-xs text-gray-400 font-medium">電話番号</span>
                                                    <div className="text-gray-700 font-medium">
                                                        {phoneMode === 'mask' ? maskPhone(lead.phone) : (lead.phone || '-')}
                                                    </div>
                                                </div>
                                            )}
                                            {emailMode !== 'hide' && (
                                                <div className="space-y-1">
                                                    <span className="text-xs text-gray-400 font-medium">メールアドレス</span>
                                                    <div className="text-gray-700 truncate font-medium">
                                                        {emailMode === 'mask' ? maskEmail(lead.email) : (lead.email || '-')}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {(frequencyMode !== 'hide' || availableTimesMode !== 'hide') && (
                                        <div className="grid grid-cols-2 gap-4 border-t border-gray-100 pt-3">
                                            {frequencyMode !== 'hide' && (
                                                <div className="space-y-1">
                                                    <span className="text-xs text-gray-400 font-medium">希望頻度</span>
                                                    <div className="text-gray-700 font-medium font-mono">
                                                        {frequencyMode === 'mask' ? '***' : (lead.frequency || '未設定')}
                                                    </div>
                                                </div>
                                            )}
                                            {availableTimesMode !== 'hide' && (
                                                <div className="space-y-1">
                                                    <span className="text-xs text-gray-400 font-medium">可能な曜日・時間帯</span>
                                                    <div className="text-gray-700 font-medium truncate">
                                                        {availableTimesMode === 'mask' ? '***' : (lead.available_times || '未設定')}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {(skillLevelMode !== 'hide' || notesMode !== 'hide') && (
                                        <div className="border-t border-gray-100 pt-3 space-y-2">
                                            {skillLevelMode !== 'hide' && lead.skill_level && (
                                                <div className="space-y-0.5">
                                                    <span className="text-xs text-gray-400 font-medium">泳力/スキル</span>
                                                    <p className="text-gray-700 text-xs bg-slate-50 p-2 rounded">
                                                        {skillLevelMode === 'mask' ? '***' : lead.skill_level}
                                                    </p>
                                                </div>
                                            )}
                                            {notesMode !== 'hide' && lead.notes && (
                                                <div className="space-y-0.5">
                                                    <span className="text-xs text-gray-400 font-medium">その他要望・メモ</span>
                                                    <p className="text-gray-700 text-xs bg-slate-50 p-2 rounded whitespace-pre-wrap">
                                                        {notesMode === 'mask' ? '***' : lead.notes}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {secondStudentMode !== 'hide' && lead.second_student_name && (
                                        <div className="border-t border-gray-100 pt-3 space-y-2">
                                            <span className="text-xs text-gray-400 font-bold flex items-center gap-1">
                                                👥 2人目の顧客情報
                                            </span>
                                            <div className="bg-slate-50 p-2.5 rounded text-xs space-y-1.5 border border-slate-100">
                                                <div>
                                                    <span className="text-gray-400 mr-1.5">氏名:</span>
                                                    <span className="font-semibold text-slate-700">
                                                        {secondStudentMode === 'mask' ? `${maskName(lead.second_student_name)} 氏` : `${lead.second_student_name} 様`}
                                                    </span>
                                                </div>
                                                {lead.second_student_full_name_kana && (
                                                    <div>
                                                        <span className="text-gray-400 mr-1.5">フリガナ:</span>
                                                        <span className="text-gray-600">
                                                            {secondStudentMode === 'mask' ? maskName(lead.second_student_full_name_kana) : lead.second_student_full_name_kana}
                                                        </span>
                                                    </div>
                                                )}
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <span className="text-gray-400 mr-1.5">性別:</span>
                                                        <span className="font-semibold text-slate-700">
                                                            {secondStudentMode === 'mask' ? '*' : (lead.second_student_gender || '未設定')}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="text-gray-400 mr-1.5">年齢:</span>
                                                        <span className="font-semibold text-slate-700">
                                                            {formatAge(lead.second_student_birth_date, secondStudentMode)}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    {flexInfo.isFlexible && (
                                        <div className="bg-amber-50/70 border border-amber-200/80 rounded-md p-2.5 text-xs text-amber-900 flex items-start gap-2 min-w-0">
                                            <Sparkles className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                                            <span className="leading-relaxed break-words">
                                                車等で移動可能な案件です。アサイン時にご自身の対応可能プールを提案できます。
                                            </span>
                                        </div>
                                    )}
                                </CardContent>
                            <CardFooter className="bg-slate-50 border-t border-gray-100 p-4 flex justify-end">
                                <Dialog open={dialogOpen && selectedLead?.id === lead.id} onOpenChange={(open) => {
                                    setDialogOpen(open)
                                    if (open) {
                                        initializeDialogForLead(lead)
                                    } else {
                                        setSelectedLead(null)
                                        setSelectedDate('')
                                        setSelectedLocation('')
                                        setProposedLocation('')
                                        setFacilitySearch('')
                                        setLocationProposalNote('')
                                        setUseCustomLocationInput(false)
                                    }
                                }}>
                                    <DialogTrigger asChild>
                                        <Button
                                            size="sm"
                                            className="font-medium bg-slate-900 text-white hover:bg-slate-800"
                                            onClick={() => {
                                                initializeDialogForLead(lead)
                                                setDialogOpen(true)
                                            }}
                                        >
                                            アサインする
                                        </Button>
                                    </DialogTrigger>
                                    <DialogContent className="sm:max-w-[460px] max-h-[90vh] overflow-y-auto bg-white">
                                        {(() => {
                                            const isExisting = selectedLead?.student ? (() => {
                                                const s = selectedLead.student
                                                const isStatusTrialDoneOrActive = s.status === 'trial_done' || s.status === 'active'
                                                const hasStudentNumber = !!s.student_number?.trim()
                                                const isNotTrialMembership = s.membership_types?.name ? !s.membership_types.name.includes('体験') : false
                                                return isStatusTrialDoneOrActive || hasStudentNumber || isNotTrialMembership
                                            })() : false

                                            return (
                                                <>
                                                    <DialogHeader>
                                                        <DialogTitle>{isExisting ? 'レッスン案件のアサイン（既存顧客）' : '案件のアサイン'}</DialogTitle>
                                                        <DialogDescription>
                                                            {isExisting 
                                                                ? '既存のレッスン案件をご自身が担当すること（アサイン）を確定します。'
                                                                : 'この体験レッスン案件をご自身が担当すること（アサイン）を確定します。'}
                                                        </DialogDescription>
                                                    </DialogHeader>
                                                    <div className="grid gap-4 py-4">
                                                        {isExisting ? (
                                                            <div className="flex flex-col gap-1.5 bg-amber-50 border border-amber-100 rounded-md p-3 text-xs text-amber-800">
                                                                <div className="flex items-center gap-1.5 font-bold">
                                                                    <Info className="h-4 w-4 shrink-0 text-amber-600" />
                                                                    <span>【体験終了済み・既存顧客情報】</span>
                                                                </div>
                                                                <div className="space-y-1 pl-6">
                                                                    <div>・現在のステータス: <span className="font-semibold">{selectedLead?.student?.status === 'trial_done' ? '体験終了' : selectedLead?.student?.status === 'active' ? '本会員' : selectedLead?.student?.status || '未設定'}</span></div>
                                                                    <div>・会員番号: <span className="font-semibold">{selectedLead?.student?.student_number || '未発行'}</span></div>
                                                                    <div>・会員区分: <span className="font-semibold">{selectedLead?.student?.membership_types?.name || '未設定'}</span></div>
                                                                    <div className="text-[10px] text-amber-700/80 mt-1">※この顧客は体験レッスンが終了しているため、通常レッスン日時として確定されます。</div>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <div className="flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-md p-3 text-xs text-blue-800">
                                                                <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
                                                                <div>
                                                                    確定後、お客様へ自動的に「担当コーチ決定通知」メールが送信されます。<br/>
                                                                    また、案件はあなたの担当としてCRMに連動登録されます。
                                                                </div>
                                                            </div>
                                                        )}
                                                        <div className="space-y-3.5">
                                                            {(() => {
                                                                const currentTargetDt =
                                                                    selectedDateKey === 'custom'
                                                                        ? null
                                                                        : (lead[selectedDateKey as keyof Lead] as string | null)
                                                                const parsedTarget = parseLeadDateTime(currentTargetDt)
                                                                const needsDatePicker =
                                                                    selectedDateKey === 'custom' || !parsedTarget?.dateStr
                                                                const timeOptions = generateLeadTimeOptions(currentTargetDt, {
                                                                    durationMinutes: selectedDuration,
                                                                    showAllHours,
                                                                    overrideDateStr: customDateStr,
                                                                })
                                                                const canToggleAllHours =
                                                                    selectedDateKey !== 'custom' &&
                                                                    parsedTarget !== null &&
                                                                    !parsedTarget.isFullDayOrUnspecified

                                                                return (
                                                                    <>
                                                                        <div className="space-y-1.5">
                                                                            <label className="text-xs font-semibold text-gray-700">
                                                                                {isExisting ? '希望レッスン日の選択' : '希望日の選択'}
                                                                            </label>
                                                                            <Select
                                                                                value={selectedDateKey}
                                                                                onValueChange={(key) => handleDateKeyChange(key, lead)}
                                                                            >
                                                                                <SelectTrigger className="h-9 text-xs bg-gray-50/50 border-gray-200">
                                                                                    <SelectValue placeholder="希望日を選択してください" />
                                                                                </SelectTrigger>
                                                                                <SelectContent>
                                                                                    {lead.datetime1 && (
                                                                                        <SelectItem value="datetime1" className="text-xs">
                                                                                            ① {formatLeadDateLabel(lead.datetime1)}
                                                                                        </SelectItem>
                                                                                    )}
                                                                                    {lead.datetime2 && (
                                                                                        <SelectItem value="datetime2" className="text-xs">
                                                                                            ② {formatLeadDateLabel(lead.datetime2)}
                                                                                        </SelectItem>
                                                                                    )}
                                                                                    {lead.datetime3 && (
                                                                                        <SelectItem value="datetime3" className="text-xs">
                                                                                            ③ {formatLeadDateLabel(lead.datetime3)}
                                                                                        </SelectItem>
                                                                                    )}
                                                                                    <SelectItem value="custom" className="text-xs">
                                                                                        別の日程を指定する
                                                                                    </SelectItem>
                                                                                </SelectContent>
                                                                            </Select>
                                                                        </div>

                                                                        {needsDatePicker && (
                                                                            <div className="space-y-1.5">
                                                                                <label className="text-xs font-semibold text-gray-700">
                                                                                    レッスン実施日の指定
                                                                                </label>
                                                                                <Input
                                                                                    type="date"
                                                                                    value={customDateStr}
                                                                                    onChange={(e) => handleCustomDateChange(e.target.value, lead)}
                                                                                    className="h-9 text-xs bg-white border-gray-200"
                                                                                />
                                                                            </div>
                                                                        )}

                                                                        <div className="space-y-1.5">
                                                                            <label className="text-xs font-semibold text-gray-700">
                                                                                レッスン時間（所要時間）
                                                                            </label>
                                                                            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleDurationChange(60, lead)}
                                                                                    className={`text-xs py-1.5 px-2 rounded-md whitespace-nowrap transition-all ${
                                                                                        selectedDuration === 60
                                                                                            ? 'bg-white text-slate-900 shadow-xs font-bold'
                                                                                            : 'text-slate-600 hover:text-slate-900'
                                                                                    }`}
                                                                                >
                                                                                    60分（標準）
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleDurationChange(90, lead)}
                                                                                    className={`text-xs py-1.5 px-2 rounded-md whitespace-nowrap transition-all ${
                                                                                        selectedDuration === 90
                                                                                            ? 'bg-white text-slate-900 shadow-xs font-bold'
                                                                                            : 'text-slate-600 hover:text-slate-900'
                                                                                    }`}
                                                                                >
                                                                                    90分
                                                                                </button>
                                                                            </div>
                                                                        </div>

                                                                        <div className="space-y-1.5">
                                                                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                                                <label className="text-xs font-semibold text-gray-700">
                                                                                    {isExisting ? 'レッスン時間の決定' : '体験時間の決定'}
                                                                                </label>
                                                                                {canToggleAllHours && (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => handleToggleAllHours(!showAllHours, lead)}
                                                                                        className="text-[11px] font-medium text-blue-600 hover:underline whitespace-nowrap"
                                                                                    >
                                                                                        {showAllHours ? '希望時間帯に戻す' : '全時間帯から選ぶ'}
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                            <Select
                                                                                value={selectedDate}
                                                                                onValueChange={setSelectedDate}
                                                                                disabled={timeOptions.length === 0}
                                                                            >
                                                                                <SelectTrigger className="h-9 text-xs bg-gray-50/50 border-gray-200">
                                                                                    <SelectValue
                                                                                        placeholder={
                                                                                            needsDatePicker && !customDateStr
                                                                                                ? '先に日付を選択してください'
                                                                                                : '時間を選択してください'
                                                                                        }
                                                                                    />
                                                                                </SelectTrigger>
                                                                                <SelectContent className="max-h-60">
                                                                                    {timeOptions.map((opt) => (
                                                                                        <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                                                                            {opt.label}
                                                                                        </SelectItem>
                                                                                    ))}
                                                                                </SelectContent>
                                                                            </Select>
                                                                            {(currentTargetDt || lead.available_times) && (
                                                                                <div className="rounded bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-[11px] text-slate-600 space-y-0.5 leading-relaxed">
                                                                                    {currentTargetDt && (
                                                                                        <div>選択中の希望: {currentTargetDt}</div>
                                                                                    )}
                                                                                    {lead.available_times && (
                                                                                        <div className="whitespace-pre-wrap">可能な曜日・時間: {lead.available_times}</div>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </>
                                                                )
                                                            })()}

                                                            <div className="space-y-2.5">
                                                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                                                    <label className="text-xs font-semibold text-gray-700">
                                                                        レッスン場所の決定
                                                                    </label>
                                                                    {flexInfo.isFlexible && (
                                                                        <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded flex items-center gap-1">
                                                                            <Car className="h-3 w-3 shrink-0" />
                                                                            場所提案推奨
                                                                        </span>
                                                                    )}
                                                                </div>

                                                                {flexInfo.isFlexible && (
                                                                    <div className="bg-amber-50 border border-amber-200 rounded-md p-2.5 text-[11px] text-amber-900 leading-relaxed">
                                                                        お車等で移動可能なため、対応しやすいプールをご提案いただけます。
                                                                    </div>
                                                                )}

                                                                {/* モード切替タブ */}
                                                                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg">
                                                                    <button
                                                                        type="button"
                                                                        disabled={candidates.length === 0}
                                                                        onClick={() => {
                                                                            setLocationMode('candidate')
                                                                            if (!selectedLocation && candidates.length > 0) {
                                                                                setSelectedLocation(candidates[0])
                                                                            }
                                                                        }}
                                                                        className={`text-xs py-1.5 px-2 rounded-md font-medium transition-all ${
                                                                            candidates.length === 0
                                                                                ? 'text-slate-400 cursor-not-allowed opacity-60'
                                                                                : locationMode === 'candidate'
                                                                                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                                                                                    : 'text-slate-600 hover:text-slate-900'
                                                                        }`}
                                                                    >
                                                                        候補から選択
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setLocationMode('propose')}
                                                                        className={`text-xs py-1.5 px-2 rounded-md font-medium transition-all flex items-center justify-center gap-1 ${
                                                                            locationMode === 'propose'
                                                                                ? 'bg-white text-sky-700 shadow-xs font-bold'
                                                                                : 'text-slate-600 hover:text-slate-900'
                                                                        }`}
                                                                    >
                                                                        <span>別の場所を提案する</span>
                                                                        {flexInfo.isFlexible && (
                                                                            <span className="text-[9px] bg-amber-100 text-amber-800 px-1 rounded font-bold">
                                                                                推奨
                                                                            </span>
                                                                        )}
                                                                    </button>
                                                                </div>

                                                                {locationMode === 'candidate' && candidates.length > 0 ? (
                                                                    <Select
                                                                        value={selectedLocation}
                                                                        onValueChange={setSelectedLocation}
                                                                    >
                                                                        <SelectTrigger className="h-9 text-xs bg-gray-50/50 border-gray-200">
                                                                            <SelectValue placeholder="場所を選択してください" />
                                                                        </SelectTrigger>
                                                                        <SelectContent>
                                                                            {candidates.map((loc, idx) => (
                                                                                <SelectItem key={idx} value={loc} className="text-xs">
                                                                                    {loc}
                                                                                </SelectItem>
                                                                            ))}
                                                                        </SelectContent>
                                                                    </Select>
                                                                ) : (
                                                                    <div className="space-y-3 border border-sky-200/80 bg-sky-50/30 rounded-lg p-3">
                                                                        {/* 1. コーチ自身の対応可能・実績プール */}
                                                                        {coachFacilities.length > 0 && (
                                                                            <div className="space-y-1.5">
                                                                                <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                                                                                    <Building2 className="h-3.5 w-3.5 text-sky-600" />
                                                                                    あなたの対応可能・実績プール
                                                                                </span>
                                                                                <div className="flex flex-wrap gap-1.5">
                                                                                    {coachFacilities.map((facName) => {
                                                                                        const isSelected = proposedLocation === facName
                                                                                        return (
                                                                                            <button
                                                                                                key={facName}
                                                                                                type="button"
                                                                                                onClick={() => {
                                                                                                    setProposedLocation(facName)
                                                                                                    setUseCustomLocationInput(false)
                                                                                                }}
                                                                                                className={`text-[11px] px-2.5 py-1 rounded-md border transition-colors flex items-center gap-1 ${
                                                                                                    isSelected
                                                                                                        ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                                                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-300'
                                                                                                }`}
                                                                                            >
                                                                                                {isSelected && <Check className="h-3 w-3 shrink-0" />}
                                                                                                <span>{facName}</span>
                                                                                            </button>
                                                                                        )
                                                                                    })}
                                                                                </div>
                                                                            </div>
                                                                        )}

                                                                        {/* 2. 全登録施設マスタ検索 or 自由入力切替 */}
                                                                        <div className="space-y-1.5">
                                                                            <div className="flex items-center justify-between gap-2">
                                                                                <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                                                                                    <Search className="h-3.5 w-3.5 text-slate-500" />
                                                                                    {useCustomLocationInput ? '施設名を手入力' : '全登録プールから検索'}
                                                                                </span>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setUseCustomLocationInput(prev => !prev)}
                                                                                    className="text-[11px] text-sky-700 hover:underline flex items-center gap-1 font-medium"
                                                                                >
                                                                                    <PenLine className="h-3 w-3" />
                                                                                    {useCustomLocationInput ? '登録リストから選ぶ' : 'リストにない施設を手入力'}
                                                                                </button>
                                                                            </div>

                                                                            {useCustomLocationInput ? (
                                                                                <Input
                                                                                    type="text"
                                                                                    value={proposedLocation}
                                                                                    onChange={(e) => setProposedLocation(e.target.value)}
                                                                                    placeholder="例：横浜国際プール、〇〇市民プールなど"
                                                                                    className="h-9 text-xs bg-white"
                                                                                />
                                                                            ) : (
                                                                                <div className="space-y-1.5">
                                                                                    <Input
                                                                                        type="text"
                                                                                        value={facilitySearch}
                                                                                        onChange={(e) => setFacilitySearch(e.target.value)}
                                                                                        placeholder="プール名で絞り込み..."
                                                                                        className="h-8 text-xs bg-white"
                                                                                    />
                                                                                    <div className="max-h-40 overflow-y-auto rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
                                                                                        {(() => {
                                                                                            const kw = facilitySearch.trim().toLowerCase()
                                                                                            const filtered = allFacilities.filter(f =>
                                                                                                !kw || f.name.toLowerCase().includes(kw)
                                                                                            )
                                                                                            if (filtered.length === 0) {
                                                                                                return (
                                                                                                    <div className="p-2.5 text-center text-[11px] text-slate-400">
                                                                                                        一致する登録プールがありません（「手入力」切替で自由入力できます）
                                                                                                    </div>
                                                                                                )
                                                                                            }
                                                                                            return filtered.map((fac) => {
                                                                                                const isSelected = proposedLocation === fac.name
                                                                                                return (
                                                                                                    <button
                                                                                                        key={fac.id}
                                                                                                        type="button"
                                                                                                        onClick={() => setProposedLocation(fac.name)}
                                                                                                        className={`w-full text-left px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                                                                                                            isSelected
                                                                                                                ? 'bg-sky-50 text-sky-800 font-bold'
                                                                                                                : 'text-slate-700 hover:bg-slate-50'
                                                                                                        }`}
                                                                        >
                                                                                                        <span className="truncate">{fac.name}</span>
                                                                                                        {isSelected && <Check className="h-3.5 w-3.5 text-sky-600 shrink-0" />}
                                                                                                    </button>
                                                                                                )
                                                                                            })
                                                                                        })()}
                                                                                    </div>
                                                                                </div>
                                                                            )}
                                                                        </div>

                                                                        {/* 選択中の提案場所プレビュー */}
                                                                        {proposedLocation.trim() && (
                                                                            <div className="rounded bg-white border border-sky-200 px-2.5 py-1.5 text-xs flex items-center gap-1.5 text-sky-900">
                                                                                <MapPin className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                                                                <span className="text-slate-500">提案する会場:</span>
                                                                                <span className="font-bold truncate">{proposedLocation.trim()}</span>
                                                                            </div>
                                                                        )}

                                                                        {/* 提案メモ（任意） */}
                                                                        <div className="space-y-1">
                                                                            <label className="text-[11px] font-semibold text-slate-600">
                                                                                お客様への提案メモ（任意）
                                                                            </label>
                                                                            <Input
                                                                                type="text"
                                                                                value={locationProposalNote}
                                                                                onChange={(e) => setLocationProposalNote(e.target.value)}
                                                                                placeholder="例：無料駐車場あり・お車で約20分です"
                                                                                className="h-8 text-xs bg-white"
                                                                            />
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <DialogFooter>
                                                        <Button variant="ghost" size="sm" onClick={() => setDialogOpen(false)} disabled={assigning}>
                                                            キャンセル
                                                        </Button>
                                                        <Button size="sm" onClick={handleAssign} disabled={assigning}>
                                                            {assigning ? '処理中...' : isExisting ? 'アサインを確定する（既存生徒）' : 'アサインを確定する'}
                                                        </Button>
                                                    </DialogFooter>
                                                </>
                                            )
                                        })()}
                                    </DialogContent>
                                </Dialog>
                            </CardFooter>
                        </Card>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
