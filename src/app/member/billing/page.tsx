import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, FileText, Settings, User } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import { getMemberBillingData } from '@/lib/member-portal-data';
import MembershipBillingCard, {
    MemberLogoutButton,
} from '@/components/member/MembershipBillingCard';
import StripePortalButton from '@/app/member/profile/StripePortalButton';
import ProfileForm from '@/app/member/profile/ProfileForm';
import { LineOfficialIcon } from '@/components/member/MemberBrandLogo';

export default async function MemberBillingPage() {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        redirect('/member/dashboard');
    }

    const { quota, hasStripeCustomer, officeLineUrl } = await getMemberBillingData(student);

    return (
        <div className="space-y-6 pb-8">
            {/* ページヘッダー */}
            <header className="space-y-3">
                <Link
                    href="/member/dashboard"
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#64748B] hover:text-[#0E4D64] whitespace-nowrap transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>ホームへ戻る</span>
                </Link>

                <div className="space-y-1.5">
                    <p className="text-xs font-semibold tracking-widest uppercase text-[#0E4D64]">
                        Contract & Billing
                    </p>
                    <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#2D3748]">
                        ご契約・お支払い・設定
                    </h1>
                    <p className="text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#64748B]">
                        現在のご契約プラン、お支払い方法の確認・変更、ご登録情報の編集を行えます。
                    </p>
                </div>
            </header>

            {/* 1. ご契約プラン・今月の受講枠 */}
            <MembershipBillingCard quota={quota} />

            {/* 2. お支払い方法・領収書・請求履歴 */}
            <section
                aria-labelledby="billing-stripe-heading"
                className="bg-white border border-[#E6E2DC] rounded-2xl p-5 sm:p-6 space-y-4"
            >
                <div className="flex items-center gap-2.5 pb-4 border-b border-[#E6E2DC]">
                    <div className="w-9 h-9 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div>
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0E4D64]">
                            Billing
                        </p>
                        <h2
                            id="billing-stripe-heading"
                            className="member-heading text-lg font-bold text-[#2D3748]"
                        >
                            お支払い方法・領収書・請求履歴
                        </h2>
                    </div>
                </div>

                <p className="text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#64748B]">
                    クレジットカードの変更、過去のご請求履歴・領収書のダウンロードはStripeの専用画面よりいつでもお手続きいただけます。
                </p>

                <div>
                    <StripePortalButton hasStripeCustomer={hasStripeCustomer} />
                </div>
            </section>

            {/* 3. ご登録情報の確認・変更 */}
            <section
                id="profile"
                aria-labelledby="billing-profile-heading"
                className="scroll-mt-24 bg-white border border-[#E6E2DC] rounded-2xl p-5 sm:p-6 space-y-5"
            >
                <div className="flex items-center gap-2.5 pb-4 border-b border-[#E6E2DC]">
                    <div className="w-9 h-9 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div>
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0E4D64]">
                            Profile
                        </p>
                        <h2
                            id="billing-profile-heading"
                            className="member-heading text-lg font-bold text-[#2D3748]"
                        >
                            ご登録情報の確認・変更
                        </h2>
                    </div>
                </div>

                <ProfileForm student={student} officeLineUrl={officeLineUrl} />
            </section>

            {/* 4. プラン変更・その他のお手続き */}
            <section
                aria-labelledby="billing-other-heading"
                className="bg-white border border-[#E6E2DC] rounded-2xl p-5 sm:p-6 space-y-5"
            >
                <div className="flex items-center gap-2.5 pb-4 border-b border-[#E6E2DC]">
                    <div className="w-9 h-9 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div>
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0E4D64]">
                            Support
                        </p>
                        <h2
                            id="billing-other-heading"
                            className="member-heading text-lg font-bold text-[#2D3748]"
                        >
                            プラン変更・その他のお手続き
                        </h2>
                    </div>
                </div>

                <div className="rounded-xl border border-[#E6E2DC] bg-[#F3EFEA] p-4 sm:p-5 space-y-3">
                    <div className="space-y-1">
                        <h3 className="text-sm font-bold text-[#2D3748]">
                            プラン変更・休会等のご相談
                        </h3>
                        <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#64748B]">
                            コースの変更や休会のご相談は、事務局公式LINEよりお気軽にお問い合わせください。担当スタッフが順次ご案内いたします。
                        </p>
                    </div>

                    <a
                        href={officeLineUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#06C755] hover:bg-[#05B34C] text-white text-sm font-bold whitespace-nowrap transition-colors duration-300"
                    >
                        <LineOfficialIcon className="w-5 h-5 shrink-0" />
                        <span>事務局公式LINEで相談する</span>
                    </a>
                </div>

                {/* ログアウト・退会リンク */}
                <div className="pt-2 border-t border-[#E6E2DC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <MemberLogoutButton />

                    <Link
                        href="/withdraw"
                        className="inline-flex items-center justify-center sm:justify-end text-xs text-[#64748B] hover:text-[#2D3748] underline underline-offset-4 whitespace-nowrap"
                    >
                        退会のお手続きはこちら
                    </Link>
                </div>
            </section>
        </div>
    );
}
