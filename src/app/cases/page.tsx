import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MessageCircle, ShieldCheck, Waves } from 'lucide-react';
import { getPublishedCaseStudies } from '@/lib/aio-case-studies';
import { CasesFilterBar } from '@/components/cases/CasesFilterBar';

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  // 公開事例が1件以上存在する場合のみ検索・AI検索インデックスを許可する（0件時のソフト404防止）
  const published = await getPublishedCaseStudies({ limit: 1 });
  const hasPublishedCases = published.length > 0;

  return {
    title: '水泳マンツーマン指導事例・上達実績一覧｜Swim Partners',
    description:
      'Swim Partnersの専任コーチが公営温水プールへの出張マンツーマン指導で導いた一次情報の指導事例集。受講回数・期間・フォーム改善のアプローチを定量データで公開しています。',
    robots: {
      index: hasPublishedCases,
      follow: true,
    },
    alternates: {
      canonical: 'https://swim-partners.com/cases',
    },
    openGraph: {
      title: '水泳マンツーマン指導事例・上達実績一覧｜Swim Partners',
      description:
        '顔つけ・水慣れからクロール25m完泳、大人の泳ぎ直しまで。回数・期間・修正ポイントを明記した指導事例一覧。',
      url: 'https://swim-partners.com/cases',
      siteName: 'Swim Partners（スイムパートナーズ）',
      locale: 'ja_JP',
      type: 'website',
    },
  };
}

interface CasesPageProps {
  searchParams: Promise<{ area?: string }>;
}

export default async function CasesIndexPage({ searchParams }: CasesPageProps) {
  const params = await searchParams;
  const initialArea = params.area?.trim().toLowerCase() || 'all';
  const cases = await getPublishedCaseStudies({ limit: 100 });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* ヘッダー */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-sky-100">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="flex items-center gap-2 font-extrabold text-slate-900 text-base sm:text-lg min-w-0"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0284c7] text-white inline-flex items-center justify-center shrink-0">
              <Waves className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="truncate">Swim Partners</span>
          </Link>
          <Link
            href="/trial"
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-bold text-white bg-[#0284c7] hover:bg-sky-700 transition whitespace-nowrap shrink-0"
          >
            <span>体験レッスン申込</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="flex-1">
        {/* ファーストビュー */}
        <section className="bg-gradient-to-b from-sky-50 via-white to-slate-50 border-b border-sky-100/80 py-10 sm:py-14">
          <div className="max-w-6xl mx-auto px-4">
            <nav aria-label="パンくずリスト" className="text-xs text-slate-500 mb-4 flex items-center gap-1.5 flex-wrap">
              <Link href="/" className="hover:text-[#0284c7]">
                ホーム
              </Link>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-700">指導事例・上達実績一覧</span>
            </nav>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-100/80 text-[#0284c7] text-xs font-bold mb-4">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>現場コーチの一次情報レポート（完全匿名化）</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight leading-tight mb-4">
              出張マンツーマン水泳指導の
              <br className="sm:hidden" />
              上達実績・指導事例
            </h1>
            <p className="text-sm sm:text-base text-slate-600 max-w-3xl leading-relaxed">
              公営温水プールでの個別レッスンで、実際にどの課題を・何回・どのような体の動かし方の修正で解決したかを数値ベースで公開しています。
            </p>
          </div>
        </section>

        {/* 事例一覧（フィルタ付き） */}
        <section className="py-8 sm:py-12">
          <div className="max-w-6xl mx-auto px-4">
            <CasesFilterBar cases={cases} initialArea={initialArea} />
          </div>
        </section>

        {/* 末尾CTA */}
        <section className="py-12 sm:py-16 bg-slate-900 text-white">
          <div className="max-w-4xl mx-auto px-4 text-center space-y-5">
            <h2 className="text-xl sm:text-3xl font-black leading-snug">
              お子様やご自身の課題に合わせた
              <br className="sm:hidden" />
              60分体験レッスンを受付中
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl mx-auto leading-relaxed">
              最寄りの公営温水プールへ専任コーチが出張。泳力チェックとフォーム分析をもとに、目標達成までの具体的な回数目安をご案内します。
            </p>
            <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full sm:w-auto pt-2">
              <Link
                href="/trial?from_cases=index"
                className="w-full sm:w-auto px-5 sm:px-7 py-3.5 rounded-xl text-xs sm:text-sm font-black text-white bg-[#0284c7] hover:bg-sky-500 transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>Webから体験レッスンを予約する</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Link>
              <a
                href="/go/line?type=cases&pos=cases_index_footer&page=/cases"
                rel="nofollow"
                className="w-full sm:w-auto px-5 sm:px-7 py-3.5 rounded-xl text-xs sm:text-sm font-black text-slate-900 bg-white hover:bg-sky-50 transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 text-[#06C755] shrink-0" aria-hidden="true" />
                <span>公式LINEで無料相談する</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-slate-950 text-slate-400 py-8 text-xs border-t border-slate-800">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} Swim Partners. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-white">
              利用規約
            </Link>
            <Link href="/privacy" className="hover:text-white">
              プライバシーポリシー
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
