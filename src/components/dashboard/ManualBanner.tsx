import { BookOpen } from "lucide-react";
import Link from "next/link";

export function ManualBanner() {
    return (
        <Link
            href="/coach/manual"
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-2.5 bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200/90 hover:border-orange-300 rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-2xs transition-all animate-fade-in-up"
        >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full border border-red-200 font-bold whitespace-nowrap shrink-0">
                        重要
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-orange-950 truncate">
                        コーチ運用マニュアル
                    </span>
                    <span className="hidden md:inline text-xs text-orange-800/80 truncate">
                        振替ルール・指導報告の入力方法
                    </span>
                </div>
            </div>
            <span className="shrink-0 inline-flex items-center px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-orange-600 group-hover:bg-orange-700 text-white text-[11px] sm:text-xs font-bold shadow-xs whitespace-nowrap transition-colors">
                確認する →
            </span>
        </Link>
    );
}
