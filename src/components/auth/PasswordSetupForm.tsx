'use client'

import { useState } from 'react'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { completeRegistration } from '@/app/actions/auth-invite'
import { useRouter } from 'next/navigation'
import { Loader2, Eye, EyeOff, CheckCircle } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

interface PasswordSetupFormProps {
    token: string
    email: string
    name: string
}

export function PasswordSetupForm({ token, email, name }: PasswordSetupFormProps) {
    const router = useRouter()
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [gender, setGender] = useState<'male' | 'female' | ''>('')
    const [showPassword, setShowPassword] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')

        if (gender !== 'male' && gender !== 'female') {
            setError('お客様への日程提案に載せるため、性別（男性／女性）を選択してください。')
            return
        }

        // Basic Validation
        if (password.length < 8) {
            setError('パスワードは8文字以上で設定してください。')
            return
        }
        if (password !== confirmPassword) {
            setError('パスワードが一致しません。')
            return
        }

        setIsSubmitting(true)
        try {
            const result = await completeRegistration(token, password, gender)
            if (result.success) {
                setSuccess(true)
                setTimeout(() => {
                    router.push('/login')
                }, 3000)
            } else {
                setError(result.error || 'エラーが発生しました。')
            }
        } catch (err) {
            setError('予期せぬエラーが発生しました。')
        } finally {
            setIsSubmitting(false)
        }
    }

    if (success) {
        return (
            <div className="text-center py-8">
                <div className="flex justify-center mb-4">
                    <CheckCircle className="h-16 w-16 text-green-500" />
                </div>
                <h2 className="text-2xl font-bold text-slate-800 mb-2">登録完了</h2>
                <p className="text-slate-600 mb-6">パスワードの設定が完了しました。<br />ログイン画面へ移動します。</p>
                <Button onClick={() => router.push('/login')} className="w-full">
                    ログイン画面へ
                </Button>
            </div>
        )
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <div className="text-center mb-6">
                <p className="text-sm text-slate-500 mb-1">ようこそ</p>
                <h2 className="text-lg font-bold text-slate-800">{name} 様</h2>
                <p className="text-xs text-slate-400 mt-1">{email}</p>
            </div>

            <div className="space-y-4">
                <div className="space-y-2">
                    <Label>
                        性別 <span className="text-red-500">*</span>
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            aria-pressed={gender === 'male'}
                            onClick={() => {
                                setGender('male')
                                setError('')
                            }}
                            className={`min-h-[44px] px-3 py-2 rounded-lg border text-sm font-bold transition-colors ${
                                gender === 'male'
                                    ? 'bg-sky-700 text-white border-sky-700'
                                    : 'bg-white text-sky-900 border-sky-200 hover:bg-sky-50'
                            }`}
                        >
                            男性
                        </button>
                        <button
                            type="button"
                            aria-pressed={gender === 'female'}
                            onClick={() => {
                                setGender('female')
                                setError('')
                            }}
                            className={`min-h-[44px] px-3 py-2 rounded-lg border text-sm font-bold transition-colors ${
                                gender === 'female'
                                    ? 'bg-pink-700 text-white border-pink-700'
                                    : 'bg-white text-pink-900 border-pink-200 hover:bg-pink-50'
                            }`}
                        >
                            女性
                        </button>
                    </div>
                    <div className="rounded-lg bg-sky-50 border border-sky-200 p-2.5 text-[11px] text-sky-950 leading-relaxed space-y-1">
                        <p>
                            体験レッスンの日程提案をお客様にお送りする際、コーチのお名前は非公開のまま、ここで選択した性別（「男性コーチ」または「女性コーチ」）がお客様への日程提案に載ります。
                        </p>
                        {gender && (
                            <p className="font-bold text-sky-900">
                                日程提案での表示例：{gender === 'female' ? '女性コーチ' : '男性コーチ'}（氏名は非公開）
                            </p>
                        )}
                    </div>
                </div>

                <div className="space-y-2">
                    <Label htmlFor="password">新しいパスワード</Label>
                    <div className="relative">
                        <Input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            placeholder="8文字以上の英数字"
                            className="pr-10"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-1 top-1 h-8 w-8 text-slate-400"
                            onClick={() => setShowPassword(!showPassword)}
                        >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </Button>
                    </div>
                </div>

                <div className="space-y-2">
                    <Label htmlFor="confirmPassword">パスワード（確認）</Label>
                    <Input
                        id="confirmPassword"
                        type={showPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        placeholder="もう一度入力してください"
                    />
                </div>
            </div>

            {error && (
                <div className="text-sm text-red-500 bg-red-50 p-3 rounded-lg">
                    {error}
                </div>
            )}

            <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? (
                    <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        設定中...
                    </>
                ) : (
                    '登録を完了する'
                )}
            </Button>
        </form>
    )
}
