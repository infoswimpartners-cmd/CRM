/**
 * 公開記事ページの「あわせて読みたい記事」関連度ベース選定モジュール
 * - 読者ターゲット（子ども・大人・英語水泳・一般）の一致を最重視
 * - タグ一致・トピック語彙一致・カテゴリ一致でスコア付け
 * - サムネイル重複禁止ルールに基づき、現在記事および選出済み記事と同一サムネイルの重複を回避
 */

export type ArticleAudience = 'kids' | 'adult' | 'english' | 'general';

export interface RelatedArticleCandidate {
    slug: string;
    title: string;
    keyword?: string;
    categorySlug: string;
    tags: string[];
    thumbnailUrl: string;
    publishedAt: string;
}

const GENERIC_TAGS = new Set(['private-lesson']);
const LIGHT_TAGS = new Set(['beginner']);
const SPECIALIZED_TAGS = new Set([
    'elementary',
    'junior',
    'school-pool',
    'school-exam',
    'water-phobia',
    'crawl',
    'breaststroke',
    '25m-complete',
    'form-improvement',
    'adult',
    'english-swim',
    'diet',
]);

const TOPIC_CLUSTERS: readonly RegExp[] = [
    /(進級|テスト|伸び悩み|足踏み|受からない|落ちた|合格)/,
    /(クロール|息継ぎ|呼吸|息切れ)/,
    /(平泳ぎ|あおり足|ブレスト)/,
    /(水嫌い|水が怖い|怖が|泣く|恐怖症|カナヅチ)/,
    /(25m|完泳|泳ぎ切)/,
    /(料金|相場|価格|総額|追加費用|比較|選び方)/,
];

/**
 * 記事の主な読者ターゲットを判定する
 */
export function classifyAudience(article: RelatedArticleCandidate): ArticleAudience {
    const tags = new Set(article.tags || []);
    const title = article.title || '';
    const slug = (article.slug || '').toLowerCase();

    if (tags.has('english-swim') || slug.includes('english-swim') || /英語\s*[×x]/.test(title)) {
        return 'english';
    }

    const hasKidsWord = /(子ども|子供|小学生|キッズ|低学年|小[1-6]|進級|プール授業)/.test(title);
    const hasAdultWord =
        /(大人|30・40代|40代・50代|ダイエット|ストレス解消)/.test(title) ||
        slug.includes('adult');

    if (hasAdultWord && !hasKidsWord) {
        return 'adult';
    }

    if (
        hasKidsWord ||
        tags.has('elementary') ||
        tags.has('junior') ||
        tags.has('school-pool') ||
        tags.has('school-exam') ||
        tags.has('water-phobia')
    ) {
        if (!title.includes('大人')) {
            return 'kids';
        }
    }

    if (tags.has('adult')) {
        return 'adult';
    }

    return 'general';
}

/**
 * 2記事間の関連度スコアを算出する
 */
export function scoreRelatedArticle(
    current: RelatedArticleCandidate,
    candidate: RelatedArticleCandidate
): number {
    let score = 0;

    // 1. 読者ターゲット一致（最重要）
    const currentAudience = classifyAudience(current);
    const candidateAudience = classifyAudience(candidate);

    if (currentAudience !== 'general' && candidateAudience === currentAudience) {
        score += 30;
    } else if (
        (currentAudience === 'kids' && candidateAudience === 'adult') ||
        (currentAudience === 'adult' && candidateAudience === 'kids') ||
        (currentAudience !== 'english' && candidateAudience === 'english') ||
        (currentAudience === 'english' && candidateAudience !== 'english')
    ) {
        score -= 25;
    }

    // 2. タグ一致
    const currentTags = new Set(current.tags || []);
    for (const tag of candidate.tags || []) {
        if (!currentTags.has(tag)) continue;
        if (GENERIC_TAGS.has(tag)) {
            score += 1;
        } else if (LIGHT_TAGS.has(tag)) {
            score += 3;
        } else if (SPECIALIZED_TAGS.has(tag)) {
            score += 10;
        } else {
            score += 5;
        }
    }

    // 3. トピック語彙一致（タイトル・キーワード）
    const currentText = `${current.title || ''} ${current.keyword || ''}`;
    const candidateText = `${candidate.title || ''} ${candidate.keyword || ''}`;
    for (const pattern of TOPIC_CLUSTERS) {
        if (pattern.test(currentText) && pattern.test(candidateText)) {
            score += 12;
        }
    }

    // 4. カテゴリ一致
    if (current.categorySlug && candidate.categorySlug === current.categorySlug) {
        score += 5;
    }

    return score;
}

/**
 * 現在の記事に最も関連度の高い記事を最大 limit 件選出する
 * - 現在表示中の記事と同一サムネイル、および選出済み記事と同一サムネイルを第1パスで除外する
 */
export function selectRelatedArticles<T extends RelatedArticleCandidate>(
    currentArticle: T,
    allArticles: T[],
    limit = 3
): T[] {
    if (limit <= 0) return [];

    const scored = allArticles
        .filter((a) => a.slug !== currentArticle.slug)
        .map((article) => ({
            article,
            score: scoreRelatedArticle(currentArticle, article),
            publishedMs: Date.parse(article.publishedAt || '') || 0,
        }))
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return b.publishedMs - a.publishedMs;
        });

    const selected: T[] = [];
    const selectedSlugs = new Set<string>();
    const usedThumbnails = new Set<string>();
    if (currentArticle.thumbnailUrl) {
        usedThumbnails.add(currentArticle.thumbnailUrl);
    }

    // 第1パス：サムネイルが重複しない高スコア記事を優先選出
    for (const item of scored) {
        if (selected.length >= limit) break;
        const thumb = item.article.thumbnailUrl || '';
        if (thumb && usedThumbnails.has(thumb)) continue;
        selected.push(item.article);
        selectedSlugs.add(item.article.slug);
        if (thumb) usedThumbnails.add(thumb);
    }

    // 第2パス：候補数が足りない場合のみスコア順で補完
    if (selected.length < limit) {
        for (const item of scored) {
            if (selected.length >= limit) break;
            if (selectedSlugs.has(item.article.slug)) continue;
            selected.push(item.article);
            selectedSlugs.add(item.article.slug);
        }
    }

    return selected;
}
