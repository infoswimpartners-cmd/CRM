import Link from 'next/link'
import { CheckCircle2, ArrowRight, BookOpen, MessageCircle } from 'lucide-react'
import { stripe } from '@/lib/stripe'

export default async function SuccessPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const sessionId = typeof params.session_id === 'string' ? params.session_id : null
    const isAlreadyPaid = params.already_paid === 'true'

    let type = 'unknown'
    if (sessionId) {
        try {
            const session = await stripe.checkout.sessions.retrieve(sessionId)
            type = session.metadata?.type || 'unknown'
        } catch (e) {
            console.error('Failed to fetch stripe session:', e)
        }
    }

    const isTrial = type === 'trial_fee' || type === 'trio_trial'
    const isTicket = type === 'ticket_purchase' || type === 'trio_ticket_purchase'
    const showTrialGuide = isTrial || isAlreadyPaid

    return (
        <div className="min-h-screen bg-[#F2F9FC] flex items-center justify-center p-4 sm:p-6">
            <div className="max-w-lg w-full bg-white/94 rounded-2xl border border-[#D6EAF2] overflow-hidden">
                <div className="bg-[#0E4D64] h-1.5" />
                <div className="p-6 sm:p-8 text-center space-y-6">
                    <img
                        src="/logo_wide.png"
                        alt="Swim Partners（スイムパートナーズ）"
                        width={140}
                        height={34}
                        className="h-6 sm:h-7 w-auto object-contain mx-auto"
                    />

                    <div className="mx-auto bg-[#E6F4F9] border border-[#CBE6F0] w-16 h-16 rounded-full flex items-center justify-center">
                        <CheckCircle2 className="w-8 h-8 text-[#0E4D64]" />
                    </div>

                    <div className="space-y-2.5">
                        <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#0E4D64]">
                            PAYMENT COMPLETED
                        </p>
                        <h1 className="text-xl sm:text-2xl font-bold text-[#2D3748] leading-snug">
                            {isAlreadyPaid ? 'お支払いは完了しています' : 'お支払いが完了しました'}
                        </h1>
                        <p className="text-sm text-[#475569] leading-relaxed">
                            {showTrialGuide ? (
                                <>体験レッスンのお申し込み・お支払いありがとうございます。<br /></>
                            ) : isTicket ? (
                                <>チケットのご購入ありがとうございます。<br /></>
                            ) : (
                                <>ご利用ありがとうございます。<br /></>
                            )}
                            ご登録のメールまたは公式LINE宛てに詳細をお送りしておりますのでご確認ください。
                        </p>
                    </div>

                    {showTrialGuide ? (
                        <>
                            <div className="bg-[#F3F9FB] rounded-2xl p-5 text-sm text-[#475569] border border-[#D6EAF2] text-left space-y-2">
                                <p className="font-bold text-[#0E4D64] flex items-center gap-1.5">
                                    <BookOpen className="w-4 h-4 shrink-0" />
                                    <span>次のステップ（レッスン前のご確認）</span>
                                </p>
                                <p className="text-xs sm:text-sm leading-relaxed">
                                    レッスン前に、当日の持ち物・公営プールでの大切なお願い・キャンセル規定をまとめた「初めての方へ」ガイドを必ずご確認ください。
                                </p>
                            </div>

                            <div className="space-y-3 pt-1">
                                <Link
                                    href="/for-firsttime"
                                    className="w-full px-5 py-3.5 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white font-bold transition-colors"
                                >
                                    <span>「初めての方へ」ガイドを確認する</span>
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                </Link>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <a
                                        href="/go/line?type=inquiry&pos=payment_success&page=/success"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="w-full px-4 py-3 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white font-bold transition-colors"
                                    >
                                        <MessageCircle className="w-4 h-4 shrink-0" />
                                        <span>公式LINEで相談する</span>
                                    </a>
                                    <a
                                        href="https://swim-partners.com/"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="w-full px-4 py-3 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-full border border-[#D6EAF2] bg-white text-[#2D3748] font-bold transition-colors hover:border-[#0E4D64] hover:bg-[#E6F4F9] hover:text-[#0E4D64]"
                                    >
                                        <span>公式サイトへ</span>
                                        <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                                    </a>
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="bg-[#F3F9FB] rounded-2xl p-5 text-sm text-[#475569] border border-[#D6EAF2] text-left space-y-1.5">
                                <p className="font-bold text-[#0E4D64]">次のステップ</p>
                                <p className="text-xs sm:text-sm leading-relaxed">
                                    レッスン当日は、指定のプールにてお待ちしております。ご不明な点は公式LINEまたはマイページよりお問い合わせください。
                                </p>
                            </div>

                            <div className="space-y-3 pt-1">
                                <Link
                                    href="/member/dashboard"
                                    className="w-full px-5 py-3.5 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white font-bold transition-colors"
                                >
                                    <span>会員マイページへ進む</span>
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                </Link>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <Link
                                        href="/for-firsttime"
                                        className="w-full px-4 py-3 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-full border border-[#D6EAF2] bg-white text-[#2D3748] font-bold transition-colors hover:border-[#0E4D64] hover:bg-[#E6F4F9] hover:text-[#0E4D64]"
                                    >
                                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                        <span>初めての方へガイド</span>
                                    </Link>
                                    <a
                                        href="/go/line?type=inquiry&pos=payment_success&page=/success"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="w-full px-4 py-3 text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white font-bold transition-colors"
                                    >
                                        <MessageCircle className="w-4 h-4 shrink-0" />
                                        <span>公式LINEで相談する</span>
                                    </a>
                                </div>
                            </div>
                        </>
                    )}
                </div>

                <div className="bg-[#F4FAFC] px-6 py-4 text-center border-t border-[#D6EAF2]">
                    <p className="text-xs text-[#64748B]">
                        Swim Partners Payment System
                    </p>
                </div>
            </div>
        </div>
    )
}
