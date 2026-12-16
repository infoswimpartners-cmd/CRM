'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, MapPin, Sparkles, UserCheck } from 'lucide-react';
import {
  CASE_CHALLENGE_CATEGORIES,
  matchesChallengeCategory,
  type AioCaseStudyRecord,
  type CaseChallengeCategoryId,
} from '@/lib/aio-case-studies';

interface CasesFilterBarProps {
  cases: AioCaseStudyRecord[];
  initialArea?: string;
}

/**
 * 指導事例一覧のエリア・悩み別フィルタリングおよび記事カード一覧
 */
export function CasesFilterBar({ cases, initialArea = 'all' }: CasesFilterBarProps) {
  const [selectedArea, setSelectedArea] = useState<string>(initialArea);
  const [selectedChallenge, setSelectedChallenge] = useState<CaseChallengeCategoryId>('all');

  const areaOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of cases) {
      if (item.area_slug && !map.has(item.area_slug)) {
        map.set(item.area_slug, item.area_label || item.area_slug);
      }
    }
    return Array.from(map.entries()).map(([slug, label]) => ({ slug, label }));
  }, [cases]);

  const filteredCases = useMemo(() => {
    return cases.filter((item) => {
      if (selectedArea !== 'all' && item.area_slug !== selectedArea) {
        return false;
      }
      return matchesChallengeCategory(item, selectedChallenge);
    });
  }, [cases, selectedArea, selectedChallenge]);

  return (
    <div className="space-y-8">
      {/* フィルタコントロール（スマホ360px幅でも横スクロールで折り返し崩れを防止） */}
      <div className="bg-white rounded-2xl border border-sky-100 shadow-xs p-4 sm:p-6 space-y-4">
        <div>
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
            エリアで絞り込む
          </p>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedArea('all')}
              className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition ${
                selectedArea === 'all'
                  ? 'bg-[#0284c7] text-white border-[#0284c7] shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-sky-300'
              }`}
            >
              全エリア ({cases.length})
            </button>
            {areaOptions.map((area) => (
              <button
                key={area.slug}
                type="button"
                onClick={() => setSelectedArea(area.slug)}
                className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition ${
                  selectedArea === area.slug
                    ? 'bg-[#0284c7] text-white border-[#0284c7] shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-sky-300'
                }`}
              >
                {area.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
            課題・目的で絞り込む
          </p>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {CASE_CHALLENGE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedChallenge(cat.id)}
                className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition ${
                  selectedChallenge === cat.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 件数表示 */}
      <div className="flex items-center justify-between text-xs sm:text-sm text-slate-600 px-1">
        <span>
          該当事例：<strong className="text-slate-900">{filteredCases.length}</strong>件
        </span>
        {(selectedArea !== 'all' || selectedChallenge !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSelectedArea('all');
              setSelectedChallenge('all');
            }}
            className="text-[#0284c7] font-semibold hover:underline whitespace-nowrap shrink-0"
          >
            条件をリセット
          </button>
        )}
      </div>

      {/* 事例カード一覧 */}
      {filteredCases.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center space-y-3">
          <p className="text-base font-bold text-slate-900">
            選択された条件の公開事例はまだありません
          </p>
          <p className="text-sm text-slate-600">
            別のエリアや課題を選択するか、体験レッスンフォームより直接ご相談ください。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCases.map((item) => (
            <article
              key={item.id}
              className="group bg-white rounded-2xl border border-slate-200/90 hover:border-sky-300 shadow-xs hover:shadow-md transition-all flex flex-col justify-between p-5 sm:p-6 overflow-hidden"
            >
              <div>
                <header className="flex flex-wrap items-center gap-1.5 mb-3">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-[#0284c7] border border-sky-200/80 whitespace-nowrap shrink-0">
                    <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                    {item.area_label}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 whitespace-nowrap shrink-0">
                    <UserCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                    {item.target_profile}
                  </span>
                </header>

                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug mb-3 group-hover:text-[#0284c7] transition-colors">
                  <Link href={`/cases/${item.slug}`} className="focus:outline-none">
                    {item.title}
                  </Link>
                </h2>

                <dl className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-sky-50/60 border border-sky-100 text-xs mb-4">
                  <div className="min-w-0">
                    <dt className="text-[11px] font-semibold text-slate-500">受講回数</dt>
                    <dd className="font-bold text-slate-900 truncate">
                      {item.fact_summary.sessions_count}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-semibold text-slate-500">達成期間</dt>
                    <dd className="font-bold text-slate-900 truncate">
                      {item.fact_summary.period}
                    </dd>
                  </div>
                  <div className="col-span-2 min-w-0 pt-1 border-t border-sky-100/80">
                    <dt className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#0284c7] shrink-0" aria-hidden="true" />
                      達成結果
                    </dt>
                    <dd className="font-bold text-[#0284c7] line-clamp-2 mt-0.5">
                      {item.fact_summary.after_result}
                    </dd>
                  </div>
                </dl>

                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                  {item.meta_description}
                </p>
              </div>

              <footer className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {item.published_at
                    ? new Date(item.published_at).toLocaleDateString('ja-JP')
                    : new Date(item.created_at).toLocaleDateString('ja-JP')}
                </span>
                <Link
                  href={`/cases/${item.slug}`}
                  className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#0284c7] hover:text-sky-800 whitespace-nowrap shrink-0"
                >
                  事例の詳細を見る
                  <span className="sr-only">（{item.title}）</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>
              </footer>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
