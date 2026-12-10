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
            className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 overflow-hidden"
        >
            <div className="pb-4 border-b border-[#CFE7F5]">
                <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                    Coach
                </p>
                <h2
                    id="coach-contact-heading"
                    className="member-heading text-base sm:text-lg font-bold text-[#0F2940] mt-1"
                >
                    担当コーチ・ご連絡窓口
                </h2>
            </div>

            <div className="mt-4 sm:mt-5 flex items-start gap-3.5 sm:gap-4">
                {coach?.avatarUrl ? (
                    <img
                        src={coach.avatarUrl}
                        alt={`${coach.fullName} コーチ`}
                        className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[#CFE7F5] shrink-0 bg-[#F3FAFE]"
                    />
                ) : (
                    <CoachAvatarPlaceholder className="w-14 h-14 sm:w-20 sm:h-20" />
                )}

                <div className="min-w-0 flex-1">
                    {coach ? (
                        <>
                            <p className="member-heading text-base sm:text-lg font-bold text-[#0F2940]">
                                {coach.fullName}
                            </p>
                            <span className="inline-block mt-1.5 sm:mt-2 px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] max-w-full break-words">
                                {coach.title}
                            </span>
                            {coach.bio && (
                                <p className="mt-2.5 sm:mt-3 text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C]">
                                    {coach.bio}
                                </p>
                            )}
                        </>
                    ) : (
                        <>
                            <p className="member-heading text-base sm:text-lg font-bold text-[#0F2940]">
                                SWIM PARTNERS コーチチーム
                            </p>
                            <span className="inline-block mt-1.5 sm:mt-2 px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] max-w-full break-words">
                                運営事務局・専任担当
                            </span>
                            <p className="mt-2.5 sm:mt-3 text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C]">
                                レッスンに関するご相談は、公式LINEよりいつでもお気軽にお問い合わせください。
                            </p>
                        </>
                    )}
                </div>
            </div>

            <div className="mt-4 sm:mt-5 p-4 sm:p-5 bg-[#E8F6FD] border border-[#CFE7F5] rounded-xl overflow-hidden">
                <p className="text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#0F2940]">
                    レッスンの日程調整・振替・当日のご連絡は、担当コーチ公式LINEより直接やり取りいただけます。
                </p>

                <div className="mt-4">
                    <a
                        href={targetLineUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full sm:w-auto min-h-[48px] px-4 sm:px-6 py-3 rounded-full bg-[#06C755] hover:bg-[#05B34C] active:opacity-90 text-white font-bold text-xs sm:text-sm leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                    >
                        <LineOfficialIcon className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
                        <span>{hasCoachLine ? '担当コーチ公式LINEを開く' : '公式LINEで連絡する'}</span>
                    </a>
                </div>
            </div>
        </section>
    );
}
