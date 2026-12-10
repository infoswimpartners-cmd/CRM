'use client';

import { useTransition } from 'react';
import { updateMemberProfile } from '@/actions/member/profile';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, Phone, User } from 'lucide-react';

const DEFAULT_OFFICE_LINE_URL = 'https://lin.ee/qBxQj0v';

const normalizeGender = (gender: string | null | undefined): string => {
    if (gender === '男') return '男性';
    if (gender === '女') return '女性';
    if (!gender) return '未回答';
    return gender;
};

const formatDateInputValue = (value: string | null | undefined): string => {
    if (!value) return '';
    return String(value).split('T')[0];
};

interface ProfileFormProps {
    student: any;
    officeLineUrl?: string;
}

/**
 * ご登録情報の確認・変更フォーム
 */
export default function ProfileForm({
    student,
    officeLineUrl = DEFAULT_OFFICE_LINE_URL,
}: ProfileFormProps) {
    const [isPending, startTransition] = useTransition();

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);

        startTransition(async () => {
            const result = await updateMemberProfile(null, formData);
            if (result.error) {
                toast.error(result.error);
            } else if (result.success) {
                toast.success(result.success);
            }
        });
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {/* ご本人情報 */}
            <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="full_name" className="text-xs font-bold text-[#4A657C]">
                            氏名（必須）
                        </Label>
                        <Input
                            id="full_name"
                            name="full_name"
                            defaultValue={student.full_name || ''}
                            required
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] focus-visible:ring-2 focus-visible:ring-[#0277B6]"
                        />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="full_name_kana" className="text-xs font-bold text-[#4A657C]">
                            フリガナ
                        </Label>
                        <Input
                            id="full_name_kana"
                            name="full_name_kana"
                            defaultValue={student.full_name_kana || ''}
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] focus-visible:ring-2 focus-visible:ring-[#0277B6]"
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 min-w-0">
                        <Label
                            htmlFor="contact_phone"
                            className="text-xs font-bold text-[#4A657C] inline-flex items-center gap-1.5"
                        >
                            <Phone className="w-3.5 h-3.5 text-[#0277B6] shrink-0" aria-hidden="true" />
                            <span>電話番号</span>
                        </Label>
                        <Input
                            id="contact_phone"
                            name="contact_phone"
                            type="tel"
                            defaultValue={student.contact_phone || ''}
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] member-tabular tabular-nums focus-visible:ring-2 focus-visible:ring-[#0277B6]"
                        />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="contact_email_readonly" className="text-xs font-bold text-[#4A657C]">
                            メールアドレス
                        </Label>
                        <Input
                            id="contact_email_readonly"
                            value={student.contact_email || ''}
                            disabled
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#E8F6FD] text-sm text-[#4A657C] cursor-not-allowed"
                        />
                        <p className="text-xs text-[#4A657C] leading-relaxed">
                            メールアドレスの変更は
                            <a
                                href={officeLineUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#0369A1] font-bold underline underline-offset-2 mx-1"
                            >
                                事務局公式LINE
                            </a>
                            までご連絡ください。
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="gender" className="text-xs font-bold text-[#4A657C]">
                            性別
                        </Label>
                        <Select name="gender" defaultValue={normalizeGender(student.gender)}>
                            <SelectTrigger
                                id="gender"
                                className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] focus:ring-2 focus:ring-[#0277B6]"
                            >
                                <SelectValue placeholder="性別を選択" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="男性">男性</SelectItem>
                                <SelectItem value="女性">女性</SelectItem>
                                <SelectItem value="その他">その他</SelectItem>
                                <SelectItem value="未回答">未回答</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="birth_date" className="text-xs font-bold text-[#4A657C]">
                            生年月日
                        </Label>
                        <Input
                            id="birth_date"
                            name="birth_date"
                            type="date"
                            defaultValue={formatDateInputValue(student.birth_date)}
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] member-tabular tabular-nums focus-visible:ring-2 focus-visible:ring-[#0277B6]"
                        />
                    </div>
                </div>
            </div>

            {/* ペア生徒情報 */}
            <div className="pt-6 border-t border-[#CFE7F5] space-y-4">
                <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-[#0277B6] shrink-0" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-[#0F2940]">
                        ペア生徒情報（ご兄弟・ご友人と受講される場合）
                    </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="second_student_name" className="text-xs font-bold text-[#4A657C]">
                            ペア氏名
                        </Label>
                        <Input
                            id="second_student_name"
                            name="second_student_name"
                            defaultValue={student.second_student_name || ''}
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] focus-visible:ring-2 focus-visible:ring-[#0277B6]"
                        />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="second_student_name_kana" className="text-xs font-bold text-[#4A657C]">
                            ペアフリガナ
                        </Label>
                        <Input
                            id="second_student_name_kana"
                            name="second_student_name_kana"
                            defaultValue={student.second_student_name_kana || ''}
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] focus-visible:ring-2 focus-visible:ring-[#0277B6]"
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="second_student_gender" className="text-xs font-bold text-[#4A657C]">
                            ペア性別
                        </Label>
                        <Select
                            name="second_student_gender"
                            defaultValue={normalizeGender(student.second_student_gender)}
                        >
                            <SelectTrigger
                                id="second_student_gender"
                                className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] focus:ring-2 focus:ring-[#0277B6]"
                            >
                                <SelectValue placeholder="性別を選択" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="男性">男性</SelectItem>
                                <SelectItem value="女性">女性</SelectItem>
                                <SelectItem value="その他">その他</SelectItem>
                                <SelectItem value="未回答">未回答</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="second_student_birth_date" className="text-xs font-bold text-[#4A657C]">
                            ペア生年月日
                        </Label>
                        <Input
                            id="second_student_birth_date"
                            name="second_student_birth_date"
                            type="date"
                            defaultValue={formatDateInputValue(student.second_student_birth_date)}
                            className="h-12 px-4 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] text-sm text-[#0F2940] member-tabular tabular-nums focus-visible:ring-2 focus-visible:ring-[#0277B6]"
                        />
                    </div>
                </div>
            </div>

            <div className="pt-2">
                <Button
                    type="submit"
                    disabled={isPending}
                    className="w-full sm:w-auto sm:min-w-[200px] min-h-[48px] bg-[#0277B6] hover:bg-[#036096] active:opacity-90 text-white font-bold px-4 sm:px-6 py-3 rounded-full text-xs sm:text-sm leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                >
                    {isPending ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                            <span>保存中...</span>
                        </>
                    ) : (
                        <>
                            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>変更内容を保存する</span>
                        </>
                    )}
                </Button>
            </div>
        </form>
    );
}
