import type { PortalCoachInfo } from '@/lib/member-portal-data';
import { CoachAvatarPlaceholder, LineOfficialIcon } from './MemberBrandLogo';

interface CoachContactCardProps {
    /** 担当コーチ情報（未割当の場合はnull） */
    coach: PortalCoachInfo | null;
    /** 事務局公式LINE URL */
    officeLineUrl: string;
}

/**
 * 担当コーチプロフィールと公式LINE連絡窓口を表示するカード。
 * マイページ内チャットは設けず、コーチ公式LINEとの役割分担を明記する。
 */
export default function CoachContactCard({ coach, officeLineUrl }: CoachContactCardProps) {
    const targetLineUrl = coach?.lineUrl || officeLineUrl;
    const hasCoachLine = Boolean(coach?.lineUrl);

    return (
        <section
            aria-labelledby="coach-contact-heading"
            className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
        >
            <div className="pb-4 border-b border-slate-200">
                <h2
                    id="coach-contact-heading"
                    className="member-heading text-base sm:text-lg font-bold text-[#0F172A]"
                >
                    担当コーチ・ご連絡窓口
                </h2>
            </div>

            <div className="mt-5 flex items-start gap-4">
                {coach?.avatarUrl ? (
                    <img
                        src={coach.avatarUrl}
                        alt={`${coach.fullName} コーチ`}
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-md object-cover border border-slate-200 shrink-0 bg-[#F8FAFC]"
                    />
                ) : (
                    <CoachAvatarPlaceholder className="w-16 h-16 sm:w-20 sm:h-20" />
                )}

                <div className="min-w-0 flex-1">
                    {coach ? (
                        <>
                            <p className="member-heading text-lg font-bold text-[#0F172A]">
                                {coach.fullName}
                            </p>
                            <span className="inline-block mt-1 px-2.5 py-0.5 rounded bg-[#F1F5F9] border border-slate-200 text-xs font-semibold text-[#0E4D64]">
                                {coach.title}
                            </span>
                            {coach.bio && (
                                <p className="mt-3 text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569]">
                                    {coach.bio}
                                </p>
                            )}
                        </>
                    ) : (
                        <>
                            <p className="member-heading text-lg font-bold text-[#0F172A]">
                                SWIM PARTNERS コーチチーム
                            </p>
                            <span className="inline-block mt-1 px-2.5 py-0.5 rounded bg-[#F1F5F9] border border-slate-200 text-xs font-semibold text-[#0E4D64]">
                                運営事務局・専任担当
                            </span>
                            <p className="mt-3 text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569]">
                                レッスンに関するご相談は、公式LINEよりいつでもお気軽にお問い合わせください。
                            </p>
                        </>
                    )}
                </div>
            </div>

            <div className="mt-5 p-4 bg-[#F8FAFC] border border-slate-200 rounded-md">
                <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569]">
                    レッスンの日程調整・振替・当日のご連絡は、担当コーチ公式LINEより直接やり取りいただけます。
                </p>

                <div className="mt-4">
                    <a
                        href={targetLineUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full sm:w-auto px-5 py-3.5 rounded-md bg-[#06C755] hover:bg-[#05B34C] text-white font-bold text-sm whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                    >
                        <LineOfficialIcon className="w-5 h-5 shrink-0" />
                        <span>{hasCoachLine ? '担当コーチ公式LINEを開く' : '公式LINEで連絡する'}</span>
                    </a>
                </div>
            </div>
        </section>
    );
}
