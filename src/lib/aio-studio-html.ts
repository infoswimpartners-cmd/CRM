import type { AioCaseStudyRecord } from '@/lib/aio-case-studies';

export interface BuildAioStudioHtmlOptions {
  studioOrigin?: string;
  portalOrigin?: string;
  includeJsonLd?: boolean;
}

/**
 * HTML特殊文字をエスケープし、STUDIO貼り付け時の崩れ・XSSを防ぐ
 */
export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 複数段落テキストを空行で分割して <p> タグ化し、単一改行は <br> に変換する
 */
function formatParagraphsHtml(text: string): string {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return '<p></p>';
  }

  return normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p style="margin: 0 0 1em;">${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('\n    ');
}

function normalizeOrigin(origin: string, fallback: string): string {
  const raw = (origin || fallback).trim().replace(/\/+$/, '');
  return raw || fallback;
}

/**
 * STUDIO公式サイト貼り付け用の構造化HTML（30秒ファクトサマリー・逆ピラミッド本文・FAQ・CTA・JSON-LD）を生成する
 * クライアントコンポーネントから安全に呼び出せるよう、Node/Supabase依存を持たない純粋関数として実装している
 */
export function buildAioCaseStudyStudioHtml(
  record: AioCaseStudyRecord,
  options?: BuildAioStudioHtmlOptions
): string {
  const studioOrigin = normalizeOrigin(options?.studioOrigin ?? '', 'https://swim-partners.com');
  const portalOrigin = normalizeOrigin(
    options?.portalOrigin ?? '',
    'https://manager.swim-partners.com'
  );
  const includeJsonLd = options?.includeJsonLd !== false;

  const studioPathUrl = `${studioOrigin}/cases/${encodeURIComponent(record.slug)}`;
  const pageUrl = record.studio_url?.trim() || studioPathUrl;
  const trialUrl = `${portalOrigin}/trial?area=${encodeURIComponent(record.area_slug || '')}`;
  const lineUrl = 'https://lin.ee/qBxQj0v';

  const summaryRows: Array<{ label: string; value: string }> = [
    { label: '対象者', value: record.fact_summary?.age_grade || record.target_profile },
    { label: '受講前の課題', value: record.fact_summary?.before_issue || '' },
    { label: '受講回数', value: record.fact_summary?.sessions_count || '' },
    { label: '達成期間', value: record.fact_summary?.period || '' },
    { label: '受講場所', value: record.fact_summary?.facility_type || '' },
    { label: '指導成果', value: record.fact_summary?.after_result || '' },
  ];

  const factSummaryHtml = summaryRows
    .map(
      (row) =>
        `      <div style="display: flex; flex-wrap: wrap; gap: 8px; padding: 8px 0; border-bottom: 1px solid #bae6fd;">
        <dt style="font-weight: 700; color: #0369a1; min-width: 120px; margin: 0;">${escapeHtml(row.label)}</dt>
        <dd style="margin: 0; color: #0f172a; flex: 1;">${escapeHtml(row.value)}</dd>
      </div>`
    )
    .join('\n');

  const validFaqs = (record.faq_items || []).filter(
    (item) => item?.question?.trim() && item?.answer?.trim()
  );

  const faqSectionHtml =
    validFaqs.length > 0
      ? `
  <section style="margin: 36px 0;">
    <h2 style="font-size: 1.35rem; font-weight: 800; color: #0f172a; border-left: 4px solid #0284c7; padding-left: 12px; margin: 0 0 16px;">よくある質問（Q&amp;A）</h2>
    ${validFaqs
      .map(
        (faq) => `<div style="margin-bottom: 16px; padding: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;">
      <h3 style="font-size: 1.05rem; font-weight: 700; color: #0f172a; margin: 0 0 8px;">Q. ${escapeHtml(faq.question.trim())}</h3>
      <p style="margin: 0; color: #334155;"><strong>A.</strong> ${escapeHtml(faq.answer.trim()).replace(/\n/g, '<br>')}</p>
    </div>`
      )
      .join('\n    ')}
  </section>`
      : '';

  let jsonLdBlock = '';
  if (includeJsonLd) {
    const publishedIso = record.published_at || record.created_at || new Date().toISOString();
    const modifiedIso = record.updated_at || publishedIso;

    const graph: Array<Record<string, unknown>> = [
      {
        '@type': 'Article',
        '@id': `${pageUrl}#article`,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': pageUrl,
        },
        headline: record.title,
        description: record.meta_description,
        inLanguage: 'ja',
        datePublished: publishedIso,
        dateModified: modifiedIso,
        author: {
          '@type': 'Organization',
          name: 'Swim Partners（スイムパートナーズ）指導編集部',
          url: studioOrigin,
        },
        publisher: {
          '@type': 'Organization',
          name: 'Swim Partners（スイムパートナーズ）',
          url: studioOrigin,
        },
        about: [
          record.area_label,
          record.target_profile,
          record.fact_summary?.before_issue,
          record.fact_summary?.after_result,
        ].filter(Boolean),
      },
      {
        '@type': 'Service',
        '@id': `${pageUrl}#service`,
        name: `${record.area_label} 出張マンツーマン水泳個人レッスン`,
        serviceType: '水泳個人レッスン・マンツーマン指導',
        areaServed: {
          '@type': 'Place',
          name: record.area_label,
        },
        provider: {
          '@type': 'SportsActivityLocation',
          '@id': `${studioOrigin}/#organization`,
          name: 'Swim Partners（スイムパートナーズ）',
          url: studioOrigin,
        },
        offers: {
          '@type': 'Offer',
          price: 6000,
          priceCurrency: 'JPY',
          description: '初回体験レッスン（60分・公営温水プール出張指導）',
          url: trialUrl,
        },
      },
    ];

    if (validFaqs.length > 0) {
      graph.push({
        '@type': 'FAQPage',
        '@id': `${pageUrl}#faq`,
        mainEntity: validFaqs.map((item) => ({
          '@type': 'Question',
          name: item.question.trim(),
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer.trim(),
          },
        })),
      });
    }

    // </script> インジェクション防止のため `<` を Unicode エスケープする
    const serialized = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': graph,
    }).replace(/</g, '\\u003c');

    jsonLdBlock = `\n<script type="application/ld+json">${serialized}</script>`;
  }

  return `<article class="sp-aio-case" style="font-family: 'Noto Sans JP', -apple-system, BlinkMacSystemFont, sans-serif; color: #0f172a; line-height: 1.8; max-width: 780px; margin: 0 auto;">
  <header style="margin-bottom: 24px;">
    <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;">
      <span style="display: inline-block; padding: 4px 10px; font-size: 0.75rem; font-weight: 700; color: #0369a1; background: #e0f2fe; border-radius: 9999px;">${escapeHtml(record.area_label)}</span>
      <span style="display: inline-block; padding: 4px 10px; font-size: 0.75rem; font-weight: 700; color: #334155; background: #f1f5f9; border-radius: 9999px;">${escapeHtml(record.target_profile)}</span>
    </div>
    <h1 style="font-size: 1.6rem; font-weight: 900; line-height: 1.4; color: #0f172a; margin: 0 0 12px;">${escapeHtml(record.title)}</h1>
    <p style="font-size: 0.95rem; color: #475569; margin: 0;">${escapeHtml(record.meta_description)}</p>
  </header>

  <section style="background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 12px; padding: 20px; margin: 24px 0;">
    <h2 style="font-size: 1.1rem; font-weight: 800; color: #0284c7; margin: 0 0 12px;">30秒ファクトサマリー</h2>
    <dl style="margin: 0;">
${factSummaryHtml}
    </dl>
  </section>

  <section style="margin: 32px 0;">
    <h2 style="font-size: 1.35rem; font-weight: 800; color: #0f172a; border-left: 4px solid #0284c7; padding-left: 12px; margin: 0 0 12px;">受講前の課題（Before）</h2>
    ${formatParagraphsHtml(record.body_sections?.before_challenge || '')}
  </section>

  <section style="margin: 32px 0;">
    <h2 style="font-size: 1.35rem; font-weight: 800; color: #0f172a; border-left: 4px solid #0284c7; padding-left: 12px; margin: 0 0 12px;">プロコーチのフォーム分析と指導アプローチ</h2>
    ${formatParagraphsHtml(record.body_sections?.coach_analysis_and_approach || '')}
  </section>

  <section style="margin: 32px 0;">
    <h2 style="font-size: 1.35rem; font-weight: 800; color: #0f172a; border-left: 4px solid #0284c7; padding-left: 12px; margin: 0 0 12px;">受講後の変化と成果（After）</h2>
    ${formatParagraphsHtml(record.body_sections?.after_change || '')}
  </section>

  <section style="margin: 32px 0;">
    <h2 style="font-size: 1.35rem; font-weight: 800; color: #0f172a; border-left: 4px solid #0284c7; padding-left: 12px; margin: 0 0 12px;">受講者・保護者の声</h2>
    <blockquote style="margin: 0; padding: 16px 20px; background: #f8fafc; border-left: 4px solid #94a3b8; border-radius: 0 8px 8px 0; color: #334155;">
      ${formatParagraphsHtml(record.body_sections?.parent_voice || '')}
    </blockquote>
  </section>${faqSectionHtml}

  <aside style="margin: 40px 0 16px; padding: 24px; background: #0f172a; color: #ffffff; border-radius: 14px; text-align: center;">
    <p style="font-size: 1.15rem; font-weight: 800; margin: 0 0 8px;">${escapeHtml(record.area_label)}での出張マンツーマン体験レッスン</p>
    <p style="font-size: 0.9rem; color: #cbd5e1; margin: 0 0 20px;">お近くの公営温水プールへ専属プロコーチが出張し、60分で課題を言語化・改善します。</p>
    <div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 12px;">
      <a href="${escapeHtml(trialUrl)}" style="display: inline-block; padding: 12px 24px; background: #0284c7; color: #ffffff; font-weight: 700; text-decoration: none; border-radius: 9999px;">体験レッスンを申し込む</a>
      <a href="${escapeHtml(lineUrl)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 12px 24px; background: #06c755; color: #ffffff; font-weight: 700; text-decoration: none; border-radius: 9999px;">公式LINEで相談する</a>
    </div>
  </aside>
</article>${jsonLdBlock}`;
}
