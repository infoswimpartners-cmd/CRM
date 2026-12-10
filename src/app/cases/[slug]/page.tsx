import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  HelpCircle,
  MapPin,
  MessageCircle,
  Quote,
  Sparkles,
  UserCheck,
  Waves,
} from 'lucide-react';
import {
  buildAioCaseStudyJsonLd,
  getMatchingAreaSlugsForLp,
  getPublicSiteOrigin,
  getPublishedCaseStudies,
  getPublishedCaseStudyBySlug,
  resolveAreaLpPath,
  serializeJsonLd,
} from '@/lib/aio-case-studies';

export const revalidate = 3600;

interface CaseDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: CaseDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const record = await getPublishedCaseStudyBySlug(slug);
  const origin = getPublicSiteOrigin();

  if (!record) {
    return {
      title: '指導事例が見つかりません｜Swim Partners',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const canonicalUrl = `${origin}/cases/${record.slug}`;
  return {
    title: `${record.title}｜Swim Partners 指導事例`,
    description: record.meta_description,
    robots: {
      index: false,
      follow: false,
    },
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: record.title,
      description: record.meta_description,
      url: canonicalUrl,
      siteName: 'Swim Partners（スイムパートナーズ）',
      locale: 'ja_JP',
      type: 'article',
    },
  };
}

export default async function CaseStudyDetailPage({ params }: CaseDetailPageProps) {
  const { slug } = await params;
  const record = await getPublishedCaseStudyBySlug(slug);

  if (!record) {
    notFound();
  }

  const origin = getPublicSiteOrigin();
  const jsonLdPayload = serializeJsonLd(buildAioCaseStudyJsonLd(record, origin));
  const areaLpPath = resolveAreaLpPath(record.area_slug);
  const lpSlug = areaLpPath?.replace('/personal_swim/', '');
  const matchingSlugs = lpSlug ? getMatchingAreaSlugsForLp(lpSlug) : [record.area_slug];

  const relatedCandidates = await getPublishedCaseStudies({
    areaSlugs: matchingSlugs,
    limit: 4,
  });
  const relatedCases = relatedCandidates.filter((item) => item.id !== record.id).slice(0, 3);

  const trialUrl = `/trial?area=${encodeURIComponent(lpSlug || record.area_slug)}&from_case=${encodeURIComponent(record.slug)}`;
  const lineCtaUrl = `/go/line?type=cases&pos=case_footer&page=${encodeURIComponent(`/cases/${record.slug}`)}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* AIO / 検索エンジン向け構造化データ (Article + FAQPage + Service + BreadcrumbList) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdPayload }}
      />

      {/* ヘッダー */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-sky-100">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="flex items-center gap-2 font-extrabold text-slate-900 text-base sm:text-lg min-w-0"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0284c7] text-white inline-flex items-center justify-center shrink-0">
              <Waves className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="truncate">Swim Partners</span>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/cases"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              指導事例一覧
            </Link>
            <Link
              href={trialUrl}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-bold text-white bg-[#0284c7] hover:bg-sky-700 transition whitespace-nowrap shrink-0"
            >
              <span>体験予約</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 py-8 sm:py-12">
        <article className="max-w-4xl mx-auto px-4 space-y-8 sm:space-y-10">
          {/* パンくず & ヘッダー */}
          <header className="space-y-4">
            <nav
              aria-label="パンくずリスト"
              className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap"
            >
              <Link href="/" className="hover:text-[#0284c7]">
                ホーム
              </Link>
              <span aria-hidden="true">/</span>
              <Link href="/cases" className="hover:text-[#0284c7]">
                指導事例一覧
              </Link>
              <span aria-hidden="true">/</span>
              {areaLpPath ? (
                <Link href={areaLpPath} className="hover:text-[#0284c7]">
                  {record.area_label}
                </Link>
              ) : (
                <span>{record.area_label}</span>
              )}
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-sky-100 text-[#0284c7]">
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {record.area_label}
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-slate-200/80 text-slate-800">
                <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {record.target_profile}
              </span>
              {record.published_at && (
                <time
                  dateTime={record.published_at}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 ml-auto"
                >
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  公開日: {new Date(record.published_at).toLocaleDateString('ja-JP')}
                </time>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 leading-tight tracking-tight">
              {record.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {record.meta_description}
            </p>
          </header>

          {/* 冒頭 30秒ファクトサマリーボックス */}
          <section
            aria-labelledby="fact-summary-heading"
            className="bg-white rounded-2xl border-2 border-[#0284c7]/25 shadow-sm overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#0284c7] to-sky-700 px-5 sm:px-6 py-3.5 flex items-center justify-between gap-2 text-white">
              <h2
                id="fact-summary-heading"
                className="text-sm sm:text-base font-extrabold flex items-center gap-2"
              >
                <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>30秒でわかる指導ファクトサマリー</span>
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/20 whitespace-nowrap shrink-0">
                一次情報データ
              </span>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-slate-200/80">
              <div className="bg-white p-4 sm:p-5">
                <dt className="text-xs font-bold text-slate-500 mb-1">受講者属性</dt>
                <dd className="text-sm sm:text-base font-extrabold text-slate-900">
                  {record.fact_summary.age_grade}
                </dd>
              </div>
              <div className="bg-white p-4 sm:p-5">
                <dt className="text-xs font-bold text-slate-500 mb-1 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-[#0284c7] shrink-0" aria-hidden="true" />
                  <span>利用施設</span>
                </dt>
                <dd className="text-sm sm:text-base font-extrabold text-slate-900">
                  {record.fact_summary.facility_type}
                </dd>
              </div>
              <div className="bg-white p-4 sm:p-5">
                <dt className="text-xs font-bold text-slate-500 mb-1">受講回数・期間</dt>
                <dd className="text-sm sm:text-base font-extrabold text-slate-900">
                  {record.fact_summary.sessions_count} / {record.fact_summary.period}
                </dd>
              </div>
              <div className="bg-white p-4 sm:p-5 sm:col-span-2 lg:col-span-3">
                <dt className="text-xs font-bold text-slate-500 mb-1">受講前の課題（Before）</dt>
                <dd className="text-sm sm:text-base font-semibold text-slate-800 leading-relaxed">
                  {record.fact_summary.before_issue}
                </dd>
              </div>
              <div className="bg-sky-50/70 p-4 sm:p-5 sm:col-span-2 lg:col-span-3">
                <dt className="text-xs font-bold text-[#0284c7] mb-1 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>達成結果（After）</span>
                </dt>
                <dd className="text-base sm:text-lg font-black text-slate-900 leading-relaxed">
                  {record.fact_summary.after_result}
                </dd>
              </div>
            </dl>
          </section>

          {/* 逆ピラミッド構造の本文 */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-8 space-y-8">
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-black text-slate-900 pb-2 border-b border-sky-100 flex items-center gap-2">
                <span className="w-1.5 h-5 rounded-full bg-[#0284c7] shrink-0" aria-hidden="true" />
                <span>受講前の課題：なぜ伸び悩んでいたか</span>
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {record.body_sections.before_challenge}
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-black text-slate-900 pb-2 border-b border-sky-100 flex items-center gap-2">
                <span className="w-1.5 h-5 rounded-full bg-[#0284c7] shrink-0" aria-hidden="true" />
                <span>専任コーチの動作分析と具体的な修正アプローチ</span>
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {record.body_sections.coach_analysis_and_approach}
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-black text-slate-900 pb-2 border-b border-sky-100 flex items-center gap-2">
                <span className="w-1.5 h-5 rounded-full bg-[#0284c7] shrink-0" aria-hidden="true" />
                <span>受講後の定量的な変化と達成結果</span>
              </h2>
              <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-100 flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#0284c7] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-sm sm:text-base text-slate-800 leading-relaxed whitespace-pre-line font-medium">
                  {record.body_sections.after_change}
                </p>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Quote className="w-4 h-4 text-[#0284c7] shrink-0" aria-hidden="true" />
                <span>受講者・保護者様のコメント</span>
              </h3>
              <blockquote className="p-4 sm:p-5 rounded-xl bg-slate-50 border-l-4 border-[#0284c7] text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {record.body_sections.parent_voice}
              </blockquote>
            </section>
          </div>

          {/* AIO特化 一問一答 Q&A セクション */}
          {record.faq_items && record.faq_items.length > 0 && (
            <section aria-labelledby="case-faq-heading" className="space-y-4">
              <h2
                id="case-faq-heading"
                className="text-xl sm:text-2xl font-black text-slate-900"
              >
                この指導事例に関するよくある質問（Q&A）
              </h2>
              <div className="space-y-3">
                {record.faq_items.map((faq, idx) => (
                  <details
                    key={`${idx}-${faq.question.slice(0, 16)}`}
                    open={idx === 0}
                    className="group bg-white rounded-2xl border border-slate-200 shadow-xs open:border-[#0284c7]/40 transition"
                  >
                    <summary className="list-none cursor-pointer p-4 sm:p-5 flex items-center gap-2.5 font-bold text-sm sm:text-base text-slate-900 select-none [&::-webkit-details-marker]:hidden">
                      <ChevronRight
                        className="w-4 h-4 text-[#0284c7] shrink-0 transition-transform group-open:rotate-90"
                        aria-hidden="true"
                      />
                      <HelpCircle
                        className="w-4 h-4 text-[#0284c7] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">{faq.question}</span>
                    </summary>
                    <div className="px-5 pb-5 pt-2 border-t border-slate-100 text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {faq.answer}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}

          {/* 地域LPへの内部リンク & 体験・LINE CTA */}
          <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-[#0c4a6e] to-[#0284c7] text-white p-6 sm:p-8 shadow-md space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-bold text-sky-200 uppercase tracking-wider">
                {record.area_label} 出張マンツーマン水泳指導
              </p>
              <h2 className="text-xl sm:text-2xl font-black leading-snug">
                同じお悩みをお持ちの方も、まずは60分の体験レッスンから
              </h2>
              <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
                専任コーチが現在の泳力を動画・動作で分析し、目標達成までの最適プランをご提案します。
              </p>
            </div>

            <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
              <Link
                href={trialUrl}
                className="w-full sm:w-auto px-4 sm:px-6 py-3.5 rounded-xl text-xs sm:text-sm font-black text-slate-900 bg-amber-400 hover:bg-amber-300 transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>Webから体験レッスンに申し込む</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Link>
              <a
                href={lineCtaUrl}
                rel="nofollow"
                className="w-full sm:w-auto px-4 sm:px-6 py-3.5 rounded-xl text-xs sm:text-sm font-black text-slate-900 bg-white hover:bg-sky-50 transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 text-[#06C755] shrink-0" aria-hidden="true" />
                <span>公式LINEで空き枠を相談する</span>
              </a>
            </div>

            {areaLpPath && (
              <div className="pt-3 border-t border-white/15">
                <Link
                  href={areaLpPath}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-sky-100 hover:text-white underline underline-offset-4"
                >
                  <span>{record.area_label}周辺の対応プール・料金案内ページを見る</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            )}
          </section>

          {/* 関連指導事例 */}
          {relatedCases.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-black text-slate-900">
                  {record.area_label}エリアの関連指導事例
                </h2>
                <Link
                  href="/cases"
                  className="text-xs sm:text-sm font-bold text-[#0284c7] hover:underline whitespace-nowrap shrink-0"
                >
                  すべての指導事例を見る →
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {relatedCases.map((rel) => (
                  <article
                    key={rel.id}
                    className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between hover:border-sky-300 transition"
                  >
                    <div>
                      <span className="inline-block text-[11px] font-bold text-[#0284c7] bg-sky-50 px-2 py-0.5 rounded-full mb-2">
                        {rel.target_profile}
                      </span>
                      <h3 className="text-sm font-extrabold text-slate-900 leading-snug mb-2">
                        <Link href={`/cases/${rel.slug}`} className="hover:text-[#0284c7]">
                          {rel.title}
                        </Link>
                      </h3>
                    </div>
                    <p className="text-xs text-slate-600">
                      {rel.fact_summary.sessions_count} / {rel.fact_summary.period}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}

          <div>
            <Link
              href="/cases"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-600 hover:text-[#0284c7]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>指導事例一覧へ戻る</span>
            </Link>
          </div>
        </article>
      </main>

      <footer className="bg-slate-950 text-slate-400 py-8 text-xs border-t border-slate-800">
        <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} Swim Partners. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <Link href="/cases" className="hover:text-white">
              指導事例一覧
            </Link>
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
