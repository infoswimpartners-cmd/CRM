import React from 'react';
import { cn } from '@/lib/utils';

/**
 * スイムパートナーズ公式ロゴ画像URL
 */
export const SWIM_PARTNERS_LOGO_URL =
    'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-3051x731_v-frms_webp_f6aa6b27-8cdb-4b21-b342-431bb15fd246.png';

interface MemberBrandLogoProps {
    className?: string;
    imgClassName?: string;
    alt?: string;
}

/**
 * スイムパートナーズ公式ブランドロゴコンポーネント
 */
export function MemberBrandLogo({
    className,
    imgClassName,
    alt = 'Swim Partners',
}: MemberBrandLogoProps) {
    return (
        <span className={cn('inline-flex items-center shrink-0', className)}>
            <img
                src={SWIM_PARTNERS_LOGO_URL}
                alt={alt}
                width={3051}
                height={731}
                loading="eager"
                decoding="async"
                className={cn('h-7 w-auto object-contain select-none', imgClassName)}
            />
        </span>
    );
}

interface LineOfficialIconProps {
    className?: string;
}

/**
 * LINE公式アイコンSVGコンポーネント
 */
export function LineOfficialIcon({ className }: LineOfficialIconProps) {
    return (
        <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className={cn('w-5 h-5 fill-current shrink-0', className)}
        >
            <path d="M24 10.304c0-5.231-5.383-9.486-12-9.486-6.617 0-12 4.255-12 9.486 0 4.689 4.269 8.605 10.043 9.356.391.084.922.258 1.058.591.124.302.081.776.039 1.082l-.173 1.039c-.053.314-.256 1.226 1.104.669 1.36-.557 7.333-4.318 10.007-7.391 1.947-2.181 1.922-4.103 1.922-5.346zm-15.659 3.036h-1.895c-.156 0-.282-.126-.282-.282v-3.79c0-.156.126-.282.282-.282h1.895c.156 0 .282.126.282.282v.212c0 .156-.126.282-.282.282h-1.401v1.127h1.401c.156 0 .282.126.282.282v.212c0 .156-.126.282-.282.282h-1.401v1.127h1.401c.156 0 .282.126.282.282v.212c0 .157-.126.282-.282.282zm3.366 0h-1.895c-.156 0-.282-.126-.282-.282v-3.79c0-.156.126-.282.282-.282h.212c.156 0 .282.126.282.282v3.508h1.401c.156 0 .282.126.282.282v.212c0 .157-.126.282-.282.282zm1.611 0h-.212c-.156 0-.282-.126-.282-.282v-3.79c0-.156.126-.282.282-.282h.212c.156 0 .282.126.282.282v3.79c0 .156-.126.282-.282.282zm4.43 0h-1.895c-.156 0-.282-.126-.282-.282v-3.79c0-.156.126-.282.282-.282h.211c.156 0 .282.126.282.282v2.85l1.01-1.34c.05-.067.124-.105.203-.105h.219c.175 0 .296.166.254.336l-.768 1.022 1.02 1.488c.058.084.053.195-.011.274-.064.079-.163.125-.268.125h-.226c-.085 0-.164-.041-.212-.111l-.819-1.196v1.197c0 .156-.126.282-.282.282z" />
        </svg>
    );
}

interface CoachAvatarPlaceholderProps {
    className?: string;
}

/**
 * コーチ未設定時・写真非設定時用のクリーンな線画SVGプレースホルダー（LP準拠3色パレット）
 */
export function CoachAvatarPlaceholder({ className }: CoachAvatarPlaceholderProps) {
    return (
        <div
            aria-hidden="true"
            className={cn(
                'flex items-center justify-center rounded-2xl border border-[#E6E2DC] bg-[#F3EFEA] text-[#0E4D64] shrink-0',
                className
            )}
        >
            <svg
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="w-10 h-10"
            >
                <circle
                    cx="32"
                    cy="24"
                    r="10"
                    fill="#FFFFFF"
                    stroke="#0E4D64"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                />
                <path
                    d="M16 50C16 42.268 23.1634 36 32 36C40.8366 36 48 42.268 48 50"
                    stroke="#0E4D64"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                />
                <path
                    d="M14 56C18.5 54 23 54 27.5 56C32 58 36.5 58 41 56C44.5 54.5 47.5 54.5 50 56"
                    stroke="#A5D8E8"
                    strokeWidth="2"
                    strokeLinecap="round"
                />
            </svg>
        </div>
    );
}

interface VideoEmptyIllustrationProps {
    className?: string;
}

/**
 * フォーム動画・記録の空状態向けクリーンな線画SVGプレースホルダー（LP準拠3色パレット）
 */
export function VideoEmptyIllustration({ className }: VideoEmptyIllustrationProps) {
    return (
        <svg
            viewBox="0 0 120 80"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className={cn('w-24 h-16 text-[#0E4D64]', className)}
        >
            <rect
                x="14"
                y="14"
                width="92"
                height="52"
                rx="10"
                fill="#FAF9F6"
                stroke="#E6E2DC"
                strokeWidth="1.5"
            />
            <circle
                cx="60"
                cy="38"
                r="13"
                fill="#FFFFFF"
                stroke="#0E4D64"
                strokeWidth="1.5"
            />
            <path
                d="M56.5 33L65.5 38L56.5 43V33Z"
                stroke="#0E4D64"
                strokeWidth="1.5"
                strokeLinejoin="round"
            />
            <path
                d="M24 58C31 55.5 38 55.5 45 58C52 60.5 59 60.5 66 58C73 55.5 80 55.5 87 58C90.5 59.2 93.5 59.5 96 58.8"
                stroke="#A5D8E8"
                strokeWidth="2"
                strokeLinecap="round"
            />
        </svg>
    );
}
