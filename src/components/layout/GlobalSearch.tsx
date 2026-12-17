"use client"

import * as React from "react"
import {
    Calendar,
    CreditCard,
    LayoutDashboard,
    Settings,
    User,
    Users,
    Search,
    PlusCircle,
    LogOut,
    ShieldCheck,
    DollarSign,
    FileCheck,
    UserPlus,
    Crown,
    History,
    Megaphone,
    Mail,
    BookOpen,
    Loader2
} from "lucide-react"
import { useRouter } from "next/navigation"

import {
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandSeparator,
} from "@/components/ui/command"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

interface GlobalSearchProps {
    students?: {
        id: string
        full_name: string
        full_name_kana?: string | null
        avatar_url: string | null
        student_number?: string | null
        contact_email?: string | null
        contact_phone?: string | null
    }[]
    coaches?: {
        id: string
        full_name: string
        avatar_url: string | null
        coach_number?: string | null
    }[]
    leads?: {
        id: string
        name: string | null
        full_name_kana: string | null
        email: string | null
        phone: string | null
        isAssigned?: boolean
    }[]
    announcements?: {
        id: string
        title: string
        content: string | null
        published_at?: string | null
    }[]
    isAdmin: boolean
}

export function GlobalSearch({
    students: initialStudents,
    coaches: initialCoaches,
    leads: initialLeads,
    announcements: initialAnnouncements,
    isAdmin,
}: GlobalSearchProps) {
    const [open, setOpen] = React.useState(false)
    const [students, setStudents] = React.useState(initialStudents || [])
    const [coaches, setCoaches] = React.useState(initialCoaches || [])
    const [leads, setLeads] = React.useState(initialLeads || [])
    const [announcements, setAnnouncements] = React.useState(initialAnnouncements || [])
    const [hasFetched, setHasFetched] = React.useState(Boolean(initialStudents))
    const [isLoadingIndex, setIsLoadingIndex] = React.useState(false)
    const router = useRouter()

    // 検索モーダルを初めて開いた時のみ認証済みAPIから検索インデックスを取得する
    React.useEffect(() => {
        if (!open || hasFetched || isLoadingIndex) return
        let cancelled = false
        setIsLoadingIndex(true)
        fetch('/api/search-index', { cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (cancelled || !data) return
                setStudents(data.students || [])
                setCoaches(data.coaches || [])
                setLeads(data.leads || [])
                setAnnouncements(data.announcements || [])
                setHasFetched(true)
            })
            .catch((err) => {
                console.error('[GlobalSearch] Failed to load search index:', err)
            })
            .finally(() => {
                if (!cancelled) setIsLoadingIndex(false)
            })
        return () => {
            cancelled = true
        }
    }, [open, hasFetched, isLoadingIndex])

    const pages = React.useMemo(() => {
        if (isAdmin) {
            return [
                { title: "ダッシュボード", path: "/admin", icon: LayoutDashboard },
                { title: "分析・集計", path: "/admin/analytics", icon: DollarSign },
                { title: "全レッスン報告", path: "/admin/reports", icon: Calendar },
                { title: "報酬支払管理", path: "/admin/finance/payouts", icon: CreditCard },
                { title: "請求・決済履歴", path: "/admin/approvals", icon: CreditCard },
                { title: "体験申込リード管理", path: "/admin/leads", icon: UserPlus },
                { title: "全体スケジュール", path: "/admin/schedule", icon: Calendar },
                { title: "会員管理", path: "/customers", icon: Users },
                { title: "TRIO管理", path: "/admin/trio", icon: Crown },
                { title: "コーチ管理", path: "/admin/coaches", icon: User },
                { title: "レッスン履歴", path: "/coach/history", icon: History },
                { title: "レッスン報告", path: "/coach/report", icon: PlusCircle },
                { title: "マスタ設定", path: "/admin/masters", icon: Settings },
                { title: "お知らせ管理", path: "/admin/announcements", icon: Megaphone },
                { title: "メッセージ設定", path: "/admin/email-templates", icon: Mail },
                { title: "全体設定", path: "/admin/settings", icon: Settings },
                { title: "管理者マニュアル", path: "/admin/manual", icon: BookOpen },
                { title: "コーチマニュアル", path: "/coach/manual", icon: BookOpen },
            ]
        } else {
            return [
                { title: "ダッシュボード", path: "/coach", icon: LayoutDashboard },
                { title: "生徒一覧", path: "/students", icon: Users },
                { title: "案件紹介一覧", path: "/coach/leads", icon: UserPlus },
                { title: "スケジュール管理", path: "/coach/schedule", icon: Calendar },
                { title: "レッスン履歴", path: "/coach/history", icon: History },
                { title: "レッスン報告", path: "/coach/report", icon: PlusCircle },
                { title: "支払い通知書一覧", path: "/finance", icon: DollarSign },
                { title: "アカウント設定", path: "/settings", icon: Settings },
                { title: "コーチマニュアル", path: "/coach/manual", icon: BookOpen },
            ]
        }
    }, [isAdmin])

    React.useEffect(() => {
        const down = (e: KeyboardEvent) => {
            if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                setOpen((open) => !open)
            }
        }

        document.addEventListener("keydown", down)
        return () => document.removeEventListener("keydown", down)
    }, [])

    const runCommand = React.useCallback((command: () => unknown) => {
        setOpen(false)
        command()
    }, [])

    return (
        <>
            <Button
                variant="outline"
                className="h-10 w-full max-w-md min-w-0 justify-start gap-2.5 bg-slate-50/90 border-slate-200/90 text-sm text-slate-500 hover:bg-white hover:border-sky-300 hover:text-slate-800 hover:shadow-2xs px-3.5 rounded-xl shadow-none transition-all duration-150 group"
                onClick={() => setOpen(true)}
            >
                <Search className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-sky-600 transition-colors" />
                <span className="font-medium truncate">生徒・ページ・お知らせを検索...</span>
                <kbd className="hidden h-5 shrink-0 select-none items-center gap-0.5 rounded-md bg-white px-1.5 font-mono text-[10px] font-semibold text-slate-500 sm:inline-flex ml-auto border border-slate-200 shadow-2xs group-hover:border-sky-200 group-hover:text-sky-700 transition-colors">
                    <span className="text-[11px]">⌘</span>K
                </kbd>
            </Button>
            <CommandDialog
                open={open}
                onOpenChange={setOpen}
                title="グローバル検索"
                description="名前、ID、ページ名、お知らせから検索できます"
            >
                <CommandInput placeholder="名前、ID、ページ名、お知らせで検索..." />
                <CommandList className="max-h-[450px]">
                    {/* インデックス取得中のステータスバー */}
                    {isLoadingIndex && (
                        <div
                            role="status"
                            className="flex items-center gap-2 px-3 py-2 text-xs text-sky-700 bg-sky-50/80 border-b border-sky-100"
                        >
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-600" />
                            <span className="truncate">生徒・お知らせの検索データを読み込み中...</span>
                        </div>
                    )}

                    <CommandEmpty className="py-10 px-4 text-center">
                        {isLoadingIndex ? (
                            <div className="flex flex-col items-center justify-center gap-2 text-slate-500">
                                <Loader2 className="h-5 w-5 animate-spin text-sky-600" />
                                <p className="text-sm font-medium text-slate-700">検索データを読み込み中...</p>
                                <p className="text-xs text-slate-400">生徒・リード・お知らせを取得しています</p>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center gap-1.5 text-slate-500">
                                <Search className="h-5 w-5 text-slate-300" />
                                <p className="text-sm font-medium text-slate-700">該当する結果が見つかりませんでした</p>
                                <p className="text-xs text-slate-400">名前・かな・会員番号・ページ名など別のキーワードでお試しください</p>
                            </div>
                        )}
                    </CommandEmpty>

                    <CommandGroup heading="ページ・機能">
                        {pages.map((page) => (
                            <CommandItem
                                key={page.path}
                                onSelect={() => runCommand(() => router.push(page.path))}
                                value={page.title}
                            >
                                <page.icon className="mr-2 h-4 w-4 shrink-0 text-slate-500" />
                                <span className="truncate">{page.title}</span>
                            </CommandItem>
                        ))}
                    </CommandGroup>

                    <CommandSeparator />

                    {announcements.length > 0 && (
                        <>
                            <CommandGroup heading="お知らせ">
                                {announcements.map((announcement) => (
                                    <CommandItem
                                        key={announcement.id}
                                        onSelect={() => runCommand(() => {
                                            const targetUrl = isAdmin
                                                ? `/admin/announcements/${announcement.id}/edit`
                                                : `/coach?announcementId=${announcement.id}`
                                            router.push(targetUrl)
                                        })}
                                        value={`${announcement.title} ${announcement.content || ''}`}
                                    >
                                        <Megaphone className="mr-2 h-4 w-4 text-blue-500 shrink-0" />
                                        <div className="flex flex-col min-w-0 flex-1">
                                            <span className="font-medium truncate">{announcement.title}</span>
                                            {announcement.content && (
                                                <span className="text-[10px] text-slate-400 line-clamp-1 truncate">
                                                    {announcement.content}
                                                </span>
                                            )}
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                            <CommandSeparator />
                        </>
                    )}

                    <CommandGroup heading="生徒・既存顧客">
                        {students.map((student) => (
                            <CommandItem
                                key={student.id}
                                onSelect={() => runCommand(() => router.push(isAdmin ? `/customers/${student.id}` : `/students?studentId=${student.id}`))}
                                value={`${student.full_name} ${student.full_name_kana || ''} ${student.student_number || ''} ${student.contact_email || ''} ${student.contact_phone || ''}`}
                            >
                                <Avatar className="mr-2 h-6 w-6 shrink-0">
                                    <AvatarImage src={student.avatar_url || undefined} />
                                    <AvatarFallback className="text-[10px] bg-slate-100">
                                        {student.full_name[0]}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="flex flex-col min-w-0 flex-1">
                                    <span className="font-medium truncate flex items-center gap-2">
                                        {student.full_name}
                                        {student.full_name_kana && (
                                            <span className="text-[10px] text-slate-400 font-normal">({student.full_name_kana})</span>
                                        )}
                                    </span>
                                    <div className="flex gap-2 text-[10px] text-slate-400">
                                        {student.student_number && <span className="font-mono">#{student.student_number}</span>}
                                        {student.contact_phone && <span>{student.contact_phone}</span>}
                                    </div>
                                </div>
                            </CommandItem>
                        ))}
                    </CommandGroup>

                    <CommandSeparator />

                    {leads.length > 0 && (
                        <>
                            <CommandGroup heading="体験申込リード（案件・見込み顧客）">
                                {leads.map((lead) => (
                                    <CommandItem
                                        key={lead.id}
                                        onSelect={() =>
                                            runCommand(() => {
                                                if (isAdmin) {
                                                    router.push(`/admin/leads?search=${encodeURIComponent(lead.name || '')}`)
                                                } else {
                                                    const tab = lead.isAssigned ? 'assigned' : 'open'
                                                    router.push(`/coach/leads?tab=${tab}&leadId=${lead.id}`)
                                                }
                                            })
                                        }
                                        value={`${lead.name || ''} ${lead.full_name_kana || ''} ${lead.email || ''} ${lead.phone || ''} ${lead.id}`}
                                    >
                                        <UserPlus className="mr-2 h-4 w-4 text-emerald-500 shrink-0" />
                                        <div className="flex flex-col min-w-0 flex-1">
                                            <span className="font-medium truncate flex items-center gap-2">
                                                <span className="truncate">{lead.name || '名前未設定'}</span>
                                                {lead.full_name_kana && (
                                                    <span className="text-[10px] text-slate-400 font-normal shrink-0">({lead.full_name_kana})</span>
                                                )}
                                                {!isAdmin && (
                                                    <span
                                                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${
                                                            lead.isAssigned
                                                                ? 'bg-sky-50 text-sky-700 border border-sky-200/80'
                                                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                                        }`}
                                                    >
                                                        {lead.isAssigned ? '担当確定' : '募集中'}
                                                    </span>
                                                )}
                                            </span>
                                            {(lead.email || lead.phone) && (
                                                <span className="text-[10px] text-slate-400 truncate">
                                                    {[lead.phone, lead.email].filter(Boolean).join(' | ')}
                                                </span>
                                            )}
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                            <CommandSeparator />
                        </>
                    )}

                    {isAdmin && coaches.length > 0 && (
                        <>
                            <CommandSeparator />
                            <CommandGroup heading="コーチ・スタッフ">
                                {coaches.map((coach) => (
                                    <CommandItem
                                        key={coach.id}
                                        onSelect={() => runCommand(() => router.push(`/admin/coaches/${coach.id}`))}
                                        value={`${coach.full_name} ${coach.coach_number || ''}`}
                                    >
                                        <Avatar className="mr-2 h-6 w-6 shrink-0">
                                            <AvatarImage src={coach.avatar_url || undefined} />
                                            <AvatarFallback className="text-[10px] bg-indigo-50 text-indigo-700">
                                                {coach.full_name[0]}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="flex flex-col min-w-0 flex-1">
                                            <span className="font-medium truncate flex items-center gap-1">
                                                {coach.full_name}
                                                <ShieldCheck className="h-3 w-3 shrink-0 text-indigo-500" />
                                            </span>
                                            {coach.coach_number && (
                                                <span className="text-[10px] text-slate-400 font-mono">ID: {coach.coach_number}</span>
                                            )}
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </>
                    )}
                </CommandList>
            </CommandDialog>
        </>
    )
}
