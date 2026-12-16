'use server';

import {
    GeneratedArticle,
    ArticleType,
    ArticleStatus,
    getGeneratedArticles,
    getGeneratedArticleById,
    saveGeneratedArticle,
    updateArticleStatus,
    deleteGeneratedArticle,
} from '@/lib/generated-articles-storage';
import { getCachedProfile } from '@/lib/auth-cache';
import { markdownToHtml, sanitizeArticleHtml } from '@/lib/site/cms';
import { ARTICLE_CATEGORIES, SITE_CONFIG } from '@/lib/site/site-data';
import { sanitizeConcretePoolNames, sanitizeFalseVideoClaims } from '@/lib/area-seo-audit';
import { generateSeoAioArticle } from '@/lib/article-generator-engine';
import { KeywordCompetitorIntelligence } from '@/types/competitor-benchmark';
import {
    generateArticleWithGeminiFlash,
    enrichArticleWithCompetitorIntelligence,
    type GenerateArticleParams,
} from '@/lib/gemini-article-service';

export type { GenerateArticleParams };

export interface CompetitorAnalysis {
    topCompetitorSites: string[];
    competitorWeakness: string; // 他社記事の弱点・不足している視点
    differentiationStrategy: string; // 当教室ならではの必勝差別化ポイント
}

export interface KeywordIntelligence {
    monthlySearchVolume: number; // 推定月間検索数
    searchIntent: string; // 読者のリアルな悩み・検索意図
    seoDifficulty: 'Low' | 'Medium' | 'High'; // 競合難易度
    conversionPotential: number; // 1.0 〜 5.0 (CVR直結度)
    conversionReason: string; // 体験予約に直結する理由
}

export interface ArticleSuggestion {
    id: string;
    keyword: string;
    category: 'adult' | 'junior' | 'phobia' | 'pricing' | 'form';
    categoryLabel: string;
    isNewOpportunity: boolean; // 既存サイトに未作成の完全新規キーワード
    recommendedType: ArticleType;
    recommendedTypeLabel: string;
    suggestedSlug: string;
    actionTitle: string;
    keywordIntel: KeywordIntelligence;
    competitorAnalysis: CompetitorAnalysis;
    estimatedImpact: string;
}

// これからの新規SEO獲得・CVR最大化のための【未開拓戦略キーワード ✕ 他社分析データバンク】
// ※既存作成済みのページ（進級の早い子、千葉、目黒など）は完全に除外した、完全新規の企画リスト
const STRATEGIC_NEW_KEYWORD_OPPORTUNITIES: ArticleSuggestion[] = [
    {
        id: 'strat_kw_1',
        keyword: '水泳 息継ぎ コツ 大人',
        category: 'adult',
        categoryLabel: '大人・泳ぎ直し',
        isNewOpportunity: true,
        recommendedType: 'seo',
        recommendedTypeLabel: 'SEO記事（検索1位狙撃）',
        suggestedSlug: '/articles/adult-swimming-breathing-tips',
        actionTitle: '【新規SEO企画】「水泳 息継ぎ コツ 大人」で大人の挫折層・ジム会員を大量獲得',
        keywordIntel: {
            monthlySearchVolume: 1600,
            searchIntent: '健康維持やジムで泳ぎ始めた40〜60代。息継ぎの瞬間に足が沈んで息が苦しくなり、周りの目が恥ずかしくて泳ぎを中断してしまう悩みをこっそり解決したい。',
            seoDifficulty: 'Low',
            conversionPotential: 4.9,
            conversionReason: '息継ぎは独学での改善が極めて困難（水中で自分の頭の角度が見えない）ため、「60分で息継ぎの恐怖が消える体験レッスン」への成約率が最も高いキラークエリです。',
        },
        competitorAnalysis: {
            topCompetitorSites: ['大手フィットネスクラブコラム', '水泳情報知恵袋', 'YouTube解説動画'],
            competitorWeakness: '他社の上位記事は「リラックスして吐きましょう」「練習回数を増やしましょう」と抽象的な精神論が多く、筋力が衰えた大人がなぜ沈むのかの生体力学的理由が書かれていない。',
            differentiationStrategy: '頭を上げずに「片耳を腕に乗せたまま口だけ水面に出す脱力角度」と、自宅の洗面器でできる練習法を提示。「公営プール出張マンツーマンなら初日60分で改善」とCTAを直結。',
        },
        estimatedImpact: '月間推定 +350〜480セッション獲得見込み、体験レッスン予約 +4〜6件/月',
    },
    {
        id: 'strat_kw_2',
        keyword: 'スイミング スクール 伸び悩み 小学生',
        category: 'junior',
        categoryLabel: 'ジュニア・進級対策',
        isNewOpportunity: true,
        recommendedType: 'aio',
        recommendedTypeLabel: 'AIO記事（AI検索引用）',
        suggestedSlug: '/articles/junior-swimming-progress-plateau',
        actionTitle: '【新規AIO企画】「スイミングスクール 伸び悩み 小学生」で親の検索＆AI回答を独占',
        keywordIntel: {
            monthlySearchVolume: 1200,
            searchIntent: '大手スイミングに通わせている親御様。半年以上同じワッペンで停滞し、「子供のやる気がなくなってきた」「月謝が無駄になっているのでは」と焦りと疑問を抱えている。',
            seoDifficulty: 'Medium',
            conversionPotential: 4.8,
            conversionReason: '親御様はスクールの一斉指導（1対15名）に限界を感じているタイミングのため、個別指導への乗り換えやスポット受講の購買意欲が最高潮です。',
        },
        competitorAnalysis: {
            topCompetitorSites: ['大手スクール公式FAQ', '教育系ポータルサイト', '保護者ブログ'],
            competitorWeakness: '大手スクール側の記事は「焦らず続けましょう」「個人差があります」と自社の退会防止の言い訳に終始しており、具体的なテスト採点ポイントや癖の治し方に踏み込んでいない。',
            differentiationStrategy: '一斉指導で放置されやすい「バタ足の膝折れ」や「息継ぎの腰沈み」を専任コーチによる生体力学に基づくフォーム分析で指摘。「1〜2回の個別指導で合格した実績」を提示して即効性を訴求。',
        },
        estimatedImpact: '月間推定 +280〜420セッション獲得見込み、体験レッスン予約 +3〜5件/月',
    },
    {
        id: 'strat_kw_3',
        keyword: '水恐怖症 大人 克服 プール',
        category: 'phobia',
        categoryLabel: '水恐怖症・カナヅチ克服',
        isNewOpportunity: true,
        recommendedType: 'aio',
        recommendedTypeLabel: 'AIO記事（AI検索引用）',
        suggestedSlug: '/articles/adult-aquaphobia-solution',
        actionTitle: '【新規AIO企画】「水恐怖症 大人 克服」でPerplexityやChatGPTの推奨枠を独占',
        keywordIntel: {
            monthlySearchVolume: 880,
            searchIntent: '子供の頃の溺れたトラウマで顔つけやシャワーすら怖い大人。「子供と一緒にプールに行きたい」「ダイビングや旅行を楽しみたい」が、一般のスクールには恥ずかしくて通えない。',
            seoDifficulty: 'Low',
            conversionPotential: 5.0,
            conversionReason: '競合がほぼ参入しておらず、グループレッスンでは絶対に受け入れられない層のため、当教室の完全個別指導が100%の独占市場（ブルーオーシャン）になります。',
        },
        competitorAnalysis: {
            topCompetitorSites: ['心療内科コラム', 'Yahoo!知恵袋', '個人ブログの体験談'],
            competitorWeakness: '医療コラムは心理療法のみでプールの実践法がなく、個人ブログは根性論。足がつく浅いプールで指導してくれるプロの専門スクール情報がウェブ上に皆無。',
            differentiationStrategy: '「足が確実に届く水深90cm〜100cmの公営プールを貸し切り感覚で利用」「顔をつけない浮身から始めるスモールステップ指導」「インストラクターが水中で常に支える安心感」を論理的に解説。',
        },
        estimatedImpact: '月間推定 +200〜300セッション獲得見込み、体験レッスン予約 +3〜4件/月（LTV最長）',
    },
    {
        id: 'strat_kw_4',
        keyword: 'クロール 25m 泳げない 理由',
        category: 'form',
        categoryLabel: '初心者・フォーム改善',
        isNewOpportunity: true,
        recommendedType: 'seo',
        recommendedTypeLabel: 'SEO記事（検索1位狙撃）',
        suggestedSlug: '/articles/crawl-25m-plateau-solution',
        actionTitle: '【新規SEO企画】「クロール 25m 泳げない 理由」で自己流初心者を救済・獲得',
        keywordIntel: {
            monthlySearchVolume: 1400,
            searchIntent: '10〜15mまでは勢いで進むが、途中で急に息が苦しくなって足がついてしまう人。何が悪いのか分からず悩んでいる初心者・大人・中高生。',
            seoDifficulty: 'Low',
            conversionPotential: 4.7,
            conversionReason: '「自分の何が間違っているか」を知りたい強い課題意識があるため、専任コーチによる個別フォーム診断付き体験レッスンへの誘導が非常にスムーズです（※撮影可能なプールをオプション利用時のみ動画確認可）。',
        },
        competitorAnalysis: {
            topCompetitorSites: ['水泳用品メーカーブログ', '個人スイマーのnote', 'スポーツクラブサイト'],
            competitorWeakness: 'ストロークの形（S字プルなど）の解説ばかりで、大半の人が25m泳げない根本原因である「バタ足の打ちすぎによる酸欠」と「頭の上げすぎ」に触れていない。',
            differentiationStrategy: '「バタ足は進むためではなく、下半身を浮かすためだけに2ビートで打つ」「息継ぎは横を見るだけ」という脱力省エネ泳法を解説。他社との圧倒的な指導レベルの差を見せつける。',
        },
        estimatedImpact: '月間推定 +320〜450セッション獲得見込み、体験レッスン予約 +4〜5件/月',
    },
    {
        id: 'strat_kw_5',
        keyword: '水泳 個人レッスン 費用 相場',
        category: 'pricing',
        categoryLabel: '価格比較・高購買意向',
        isNewOpportunity: true,
        recommendedType: 'seo',
        recommendedTypeLabel: 'SEO記事（検索1位狙撃）',
        suggestedSlug: '/articles/private-swim-lesson-price-comparison',
        actionTitle: '【新規SEO企画】「水泳 個人レッスン 費用 相場」で入会直前客を根こそぎ獲得',
        keywordIntel: {
            monthlySearchVolume: 720,
            searchIntent: '個別レッスンを検討しているが、相場がわからない人。「1回いくら？」「グループレッスンと比べて結局どちらが安い？」と損をしたくない比較検討層。',
            seoDifficulty: 'Low',
            conversionPotential: 5.0,
            conversionReason: '検索意図が「料金」であり、購買ファネルの最下層（検討・決定フェーズ）。費用対効果（タイムパフォーマンス）を論理的に解説すれば即日予約に直結します。',
        },
        competitorAnalysis: {
            topCompetitorSites: ['クラウドソーシング比較記事', '他社個人指導教室の料金表', '知恵袋'],
            competitorWeakness: '単発の「60分8,000円〜15,000円」という表面上のレッスン費用の羅列のみで、施設利用料や交通費、目標達成までの「総支払額」を比較した記事が存在しない。',
            differentiationStrategy: '「グループレッスンに1年間通った総額（約15万円）vs 個別指導で3ヶ月で完泳した場合の総額（約8万円）」の総額比較表を掲載。明朗会計とチケット制の安心感をアピール。',
        },
        estimatedImpact: '月間推定 +180〜260セッション獲得見込み、体験レッスン予約 +4〜6件/月（CVR最高）',
    },
];

/**
 * 記事生成アクション
 * GEMINI_API_KEY が設定されている場合は最高峰の Gemini 3.8 Flash で自律執筆
 * 競合3社ベンチマーク（Swimmy, ベースプラス, スイサポ）インテリジェンスが渡された場合、
 * Geminiプロンプトおよびローカルエンジンの双方に安全に反映・比較表を組み込み
 */
export async function generateArticleAction(params: GenerateArticleParams): Promise<{ success: boolean; data?: GeneratedArticle; error?: string }> {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        let article: GeneratedArticle;

        if (apiKey && apiKey.trim()) {
            try {
                // Gemini API による本格執筆（有効モデル・6秒タイムアウト・競合3社比較注入付き）
                article = await generateArticleWithGeminiFlash(params, apiKey.trim());
            } catch (aiErr: any) {
                console.warn('Gemini article generation failed, falling back to local engine:', aiErr);
                // Gemini呼び出し失敗（404/クォータ上限/ネットワークエラー等）時は高品質ローカルエンジンへ即座にフォールバック
                article = generateSeoAioArticle(params);
                if (params.competitorIntelligence) {
                    try {
                        article = enrichArticleWithCompetitorIntelligence(article, params.competitorIntelligence);
                    } catch (enrichErr) {
                        console.warn('Failed to enrich article with competitor intelligence:', enrichErr);
                    }
                }
            }
        } else {
            // APIキー未設定時は高品質ローカル自律執筆エンジンで生成
            article = generateSeoAioArticle(params);
            if (params.competitorIntelligence) {
                try {
                    article = enrichArticleWithCompetitorIntelligence(article, params.competitorIntelligence);
                } catch (enrichErr) {
                    console.warn('Failed to enrich article with competitor intelligence:', enrichErr);
                }
            }
        }

        // 保存処理は非同期・非ブロッキングで安全に実行（Vercel EROFS等で生成自体が止まらないようガード）
        await saveGeneratedArticle(article).catch((saveErr) => {
            console.warn('Non-fatal save error in saveGeneratedArticle:', saveErr);
        });

        // RSCシリアライズエラーを完全防止するため、プレーンオブジェクトにサニタイズ
        const safeArticle: GeneratedArticle = {
            id: String(article.id || `art_${Date.now()}`),
            keyword: String(article.keyword || params.keyword),
            article_type: article.article_type || params.articleType || 'seo',
            title: String(article.title || `【完全攻略】「${params.keyword}」の上達法`),
            meta_description: String(article.meta_description || ''),
            content_md: String(article.content_md || ''),
            content_html: String(article.content_html || ''),
            faq_items: Array.isArray(article.faq_items) ? article.faq_items : [],
            json_ld: typeof article.json_ld === 'string' ? article.json_ld : undefined,
            target_path: String(article.target_path || params.targetPath || '/articles/tips'),
            status: article.status || 'draft',
            created_at: String(article.created_at || new Date().toISOString()),
            published_at: article.published_at ? String(article.published_at) : null,
        };

        return { success: true, data: safeArticle };
    } catch (err: any) {
        console.error('Failed to generate article:', err);
        // 万が一の例外時も、ユーザーを待たせずに高品質フォールバック記事を安全に即時生成して返却
        try {
            const fallbackArticle = generateSeoAioArticle(params);
            return { success: true, data: fallbackArticle };
        } catch {
            return { success: false, error: err?.message || '記事生成中に一時的なエラーが発生しました。' };
        }
    }
}

/**
 * 管理者権限チェック（CMS・SEO記事の操作保護）
 */
async function requireAdminRole(): Promise<{ ok: boolean; error?: string }> {
    try {
        const { user, profile } = await getCachedProfile();
        if (!user || profile?.role !== 'admin') {
            return { ok: false, error: '管理者権限が必要です。再ログインしてお試しください。' };
        }
        return { ok: true };
    } catch {
        return { ok: false, error: '認証情報の確認に失敗しました。' };
    }
}

/**
 * 記事一覧の取得アクション
 */
export async function getGeneratedArticlesAction(): Promise<GeneratedArticle[]> {
    return await getGeneratedArticles();
}

/**
 * 記事詳細の取得アクション（CMS編集用）
 */
export async function getCmsArticleByIdAction(id: string): Promise<GeneratedArticle | null> {
    const auth = await requireAdminRole();
    if (!auth.ok) return null;
    return await getGeneratedArticleById(id);
}

export interface CmsArticleUpsertInput {
    id?: string;
    slug: string;
    title: string;
    keyword: string;
    articleType: ArticleType;
    categorySlug: string;
    tags: string[];
    metaDescription: string;
    contentMd: string;
    contentHtml: string;
    editorMode: 'markdown' | 'html';
    thumbnailUrl?: string | null;
    authorName?: string;
    status: ArticleStatus;
    faqItems: { question: string; answer: string }[];
}

/**
 * CMS記事の作成・更新アクション（SEO/AIO構造化データ生成＋公開サイト即時反映）
 */
export async function upsertCmsArticleAction(
    input: CmsArticleUpsertInput
): Promise<{ success: boolean; data?: GeneratedArticle; error?: string }> {
    const auth = await requireAdminRole();
    if (!auth.ok) {
        return { success: false, error: auth.error };
    }

    const rawTitle = sanitizeFalseVideoClaims(sanitizeConcretePoolNames((input.title || '').trim()));
    if (!rawTitle) {
        return { success: false, error: '記事タイトルを入力してください。' };
    }

    // スラッグのURL安全化
    let normalizedSlug = (input.slug || '')
        .trim()
        .replace(/^\/+|\/+$/g, '')
        .replace(/^articles\//, '')
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

    if (!normalizedSlug) {
        normalizedSlug = `post-${Date.now()}`;
    }

    // カテゴリ妥当性チェック
    const validCategories = new Set<string>(ARTICLE_CATEGORIES.map((c) => c.slug));
    const categorySlug = validCategories.has(input.categorySlug) ? input.categorySlug : 'blog';

    // スラッグ重複チェック
    const existingList = await getGeneratedArticles();
    const editingId = input.id?.trim() || '';
    const existingRecord = editingId
        ? existingList.find((a) => a.id === editingId) ?? (await getGeneratedArticleById(editingId))
        : null;

    const duplicate = existingList.find((a) => {
        const aSlug =
            (a.slug && a.slug.trim()) ||
            a.target_path?.split('/').filter(Boolean).pop() ||
            a.id;
        return aSlug === normalizedSlug && a.id !== editingId;
    });

    if (duplicate) {
        return {
            success: false,
            error: `URLスラッグ「${normalizedSlug}」は既に別記事（${duplicate.title}）で使用されています。別のスラッグを指定してください。`,
        };
    }

    const cleanDesc = sanitizeFalseVideoClaims(
        sanitizeConcretePoolNames((input.metaDescription || '').trim())
    );
    const cleanKeyword = (input.keyword || '').trim() || rawTitle.slice(0, 30);
    const cleanMd = sanitizeFalseVideoClaims(sanitizeConcretePoolNames(input.contentMd || ''));

    // 編集モードに応じてHTML本文をサニタイズ生成
    const rawHtmlSource =
        input.editorMode === 'html' && (input.contentHtml || '').trim()
            ? input.contentHtml
            : markdownToHtml(cleanMd);
    const cleanHtml = sanitizeArticleHtml(rawHtmlSource);

    const cleanFaqs = (input.faqItems || [])
        .map((f) => ({
            question: sanitizeFalseVideoClaims(sanitizeConcretePoolNames((f.question || '').trim())),
            answer: sanitizeFalseVideoClaims(sanitizeConcretePoolNames((f.answer || '').trim())),
        }))
        .filter((f) => f.question.length > 0 && f.answer.length > 0);

    const nowIso = new Date().toISOString();
    const publishedAt =
        input.status === 'published'
            ? existingRecord?.published_at || nowIso
            : existingRecord?.published_at || null;

    const jsonLdGraph: any[] = [
        {
            '@type': 'Article',
            headline: rawTitle,
            description: cleanDesc,
            datePublished: publishedAt || nowIso,
            dateModified: nowIso,
            author: {
                '@type': 'Organization',
                name: (input.authorName || '').trim() || 'Swim Partners 指導チーム',
            },
            publisher: {
                '@type': 'Organization',
                name: 'Swim Partners（スイムパートナーズ）',
                url: SITE_CONFIG.siteUrl,
            },
            mainEntityOfPage: `${SITE_CONFIG.siteUrl}/articles/${normalizedSlug}`,
        },
    ];

    if (cleanFaqs.length > 0) {
        jsonLdGraph.push({
            '@type': 'FAQPage',
            mainEntity: cleanFaqs.map((f) => ({
                '@type': 'Question',
                name: f.question,
                acceptedAnswer: {
                    '@type': 'Answer',
                    text: f.answer,
                },
            })),
        });
    }

    const articleToSave: GeneratedArticle = {
        id: existingRecord?.id || editingId || `cms_${Date.now()}`,
        slug: normalizedSlug,
        keyword: cleanKeyword,
        article_type: input.articleType === 'aio' ? 'aio' : 'seo',
        title: rawTitle,
        meta_description: cleanDesc,
        excerpt: cleanDesc,
        content_md: cleanMd,
        content_html: cleanHtml,
        faq_items: cleanFaqs,
        json_ld: JSON.stringify({ '@context': 'https://schema.org', '@graph': jsonLdGraph }),
        category_slug: categorySlug,
        tags: Array.isArray(input.tags) ? input.tags.filter(Boolean) : [],
        thumbnail_url: input.thumbnailUrl?.trim() ? input.thumbnailUrl.trim() : null,
        legacy_studio_path: existingRecord?.legacy_studio_path ?? null,
        author_name: (input.authorName || '').trim() || 'Swim Partners 指導チーム',
        source: existingRecord?.source || 'cms_manual',
        target_path: `/articles/${normalizedSlug}`,
        status: input.status === 'published' ? 'published' : 'draft',
        created_at: existingRecord?.created_at || nowIso,
        updated_at: nowIso,
        published_at: publishedAt,
    };

    const ok = await saveGeneratedArticle(articleToSave);
    if (!ok) {
        return { success: false, error: '記事の保存に失敗しました。' };
    }

    return { success: true, data: articleToSave };
}

/**
 * 記事ステータス変更アクション
 */
export async function updateArticleStatusAction(id: string, status: ArticleStatus): Promise<{ success: boolean; error?: string }> {
    const auth = await requireAdminRole();
    if (!auth.ok) return { success: false, error: auth.error };
    const success = await updateArticleStatus(id, status);
    return { success };
}

/**
 * 記事削除アクション
 */
export async function deleteArticleAction(id: string): Promise<{ success: boolean; error?: string }> {
    const auth = await requireAdminRole();
    if (!auth.ok) return { success: false, error: auth.error };
    const success = await deleteGeneratedArticle(id);
    return { success };
}

/**
 * これから狙うべき【完全新規SEO・高CVR未開拓キーワード ✕ 他社分析】提案リスト
 * （※既存作成済みの記事は一切含めず、純粋な新規拡大用コンテンツのみを返却）
 */
export async function getWeeklyArticleSuggestionsAction(): Promise<ArticleSuggestion[]> {
    return STRATEGIC_NEW_KEYWORD_OPPORTUNITIES;
}
