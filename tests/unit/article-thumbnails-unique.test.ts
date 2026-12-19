import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { UNIQUE_ARTICLE_THUMBNAIL_BY_SLUG, getPublishedArticles } from '../../src/lib/site/cms';
import { ENGLISH_SWIM_ARTICLES } from '../../src/lib/site/english-swim-articles';

async function run() {
    const publicDir = path.resolve(__dirname, '../../public');
    const seen = new Map<string, string>();
    const entries: Array<{ slug: string; thumbnailUrl: string }> = [
        ...Object.entries(UNIQUE_ARTICLE_THUMBNAIL_BY_SLUG).map(([slug, thumbnailUrl]) => ({
            slug,
            thumbnailUrl,
        })),
        ...ENGLISH_SWIM_ARTICLES.map((a) => ({
            slug: a.slug,
            thumbnailUrl: a.thumbnailUrl,
        })),
    ];

    assert.equal(entries.length, 39, `Expected 39 mapped articles, got ${entries.length}`);

    for (const { slug, thumbnailUrl } of entries) {
        assert.ok(thumbnailUrl.startsWith('/images/site/articles/'), `Invalid path for ${slug}: ${thumbnailUrl}`);
        if (seen.has(thumbnailUrl)) {
            assert.fail(`Duplicate thumbnail ${thumbnailUrl} used by ${seen.get(thumbnailUrl)} and ${slug}`);
        }
        seen.set(thumbnailUrl, slug);

        const fullPath = path.join(publicDir, thumbnailUrl.replace(/^\//, ''));
        assert.ok(fs.existsSync(fullPath), `Missing image file for ${slug}: ${fullPath}`);
        const stat = fs.statSync(fullPath);
        assert.ok(stat.size > 10_000, `Image too small for ${slug}: ${stat.size} bytes`);
    }

    // 環境変数がある場合は本番DB含む getPublishedArticles() 全件での重複ゼロも検証
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const published = await getPublishedArticles();
        const liveSeen = new Map<string, string>();
        for (const a of published) {
            if (liveSeen.has(a.thumbnailUrl)) {
                assert.fail(
                    `Live duplicate thumbnail ${a.thumbnailUrl} used by ${liveSeen.get(a.thumbnailUrl)} and ${a.slug}`
                );
            }
            liveSeen.set(a.thumbnailUrl, a.slug);
        }
        console.log(`✅ Live published articles verified unique: ${published.length}/${published.length}`);
    }

    console.log(`✅ All ${entries.length} static article thumbnails are unique and exist on disk!`);
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
