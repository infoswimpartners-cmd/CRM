# 【SP週次分析】2026-12-14 サイト分析・4大改善実行・自動評価登録レポート

- **作成日**: 2026-12-14
- **対象ブランド**: Swim Partners（スイムパートナーズ / `https://swim-partners.com`）
- **参照SSoT**: Notion `【SP】スイムパートナーズ SSoT（確定仕様書）＆実施済み施策ログ` (`42c2a0d2-66eb-8166-a56b-d0b94caed496`)
- **関連コミット**: `397e91e`（および直前KGI統合 `d84ce7c` / `4ef50d9`）

---

## 1. `[実測]` KGI 進捗サマリー（2027年7月必達：月商220万円・年所得1,000万円超）

| 指標 | 今週実測（直近30日 / 7日） | 2027年7月目標 | ギャップ |
| :--- | :--- | :--- | :--- |
| 月間売上（直近30日） | ¥595,300（69回） | ¥2,200,000 | 達成率 27.1%（残 ¥1,604,700 / 残り7ヶ月） |
| 粗利 / 粗利率（直近30日） | ¥204,350（34.3%） | 粗利率 46.0%以上 | -11.7pt（年所得見込概算 ¥995,030 → 要改善） |
| 平均レッスン単価 | ¥8,628 / 回 | ¥11,000 / 回（月200回時） | 現単価では月255回が必要 |
| 新規体験申込数 | 2件 / 週（30日計 9件） | 7件 / 週（月約30件） | 週 5件不足 |
| Search Console（30日） | 91クリック / 777表示 / CTR 11.7% / 平均12位 | — | — |
| GA4（30日） | 1,058セッション（自然検索 715・68% / AI検索 14・1%） | — | chatgpt.com 12 / gemini 1 / perplexity 1 |

### 直近30日プラン構成のボトルネック（69回）
- 60分月謝プラン: 38回（55%・粗利率 21〜38%）
- 単発プラン: 16回（23%・粗利率 32%）
- 体験レッスン: 12回（17%・粗利率 45%）
- 25m完泳パッケージ（全12回・粗利率 55.0%）: 1回（1.4%）
- 90分 / 120分プラン: 0回（0%）

---

## 2. 本日実行した 4 大改善＆本番反映内容（コミット `397e91e`）

1. **主力記事6本のタイトル・`meta_description` 最適化（Supabase `generated_articles`）**
   - `swimming_tips_up`: サイト表示の44%を占める主力記事のタイトルを「スイミングでセンスのある子・進級が早い子の共通点5選｜上達するサポート法」（36文字）へ刷新、`meta_description`（108文字）を最適化。
   - 目次・導入ラベル露出（「目次」「導入：」「はじめに：」「この記事は…」）を解消：`swim-school-level-test-stuck`, `breaststroke-kick`, `crawl-breathing`, `adult-swimming-lessons-tokyo-one-on-one`, `q22vi3lU`。
2. **流入元（UTM）・初回ランディングページ自動帰属復旧（`src/lib/ga4-attribution.ts`）**
   - 外部リファラーが `landingPage` を上書きしていた不具合を修正（自社パスのみ許可）。
   - `inferSourceMediumFromReferrer` を追加し、`google/organic`、`chatgpt/ai_search`、`gemini/ai_search`、`perplexity/ai_search`、`instagram/social`、および `gclid` 時 `google/cpc` を自動補完。
3. **料金ページ（`/course-price`）高粗利メニュー訴求＆構造化データ強化（`src/app/site/course-price/page.tsx`）**
   - 料金正本値（`PRICING_DATA`）は一切変更せず、「目的別おすすめプラン3選」「25m完泳パッケージ直結CTA」「60分と90分の選び方比較」「`FAQPage` + `Service` JSON-LD」を実装。
4. **トップページ（`/`）と地域LPのビッグワード「水泳 個人レッスン」SEO再設計（`src/app/site/page.tsx`, `src/app/personal_swim/[area]/page.tsx`）**
   - トップページ `<title>` を「水泳個人レッスン・出張マンツーマン指導｜スイムパートナーズ」へ最適化し、大人向けLP・料金ページ・主力記事への内部リンクを強化。

---

## 3. 週次自動効果評価エンジン＆登録済みベースライン（`weekly_seo_experiments_v1`）

`src/lib/site/seo-experiments.ts` を実装し、`weekly-seo-growth.ts`（毎週月曜 05:00 JST Cron `/api/cron/optimize-area-lps`）・`/admin/analytics`（`WeeklySeoGrowthCard.tsx`）・`/api/analytics/weekly-summary` で毎週自動評価を実行するよう構築した。14日以上経過して `横ばい` または `要見直し` の施策は自動で次週の優先改善アクション（P1）へ再起票される。

| 施策ID | 施策名 | 登録ベースライン（2026-12-14時点） | 自動評価基準 |
| :--- | :--- | :--- | :--- |
| `exp-2026-12-14-article-ctr-meta` | 主力記事6本 タイトル・meta最適化 | クリック 28 / 表示 400 / CTR 7.0% / 順位 6.4位 | クリック+20%超（or +3）・CTR+1.5pt・順位1.5位改善 |
| `exp-2026-12-14-attribution-fix` | UTM・初回LP自動帰属復旧 | 体験リード帰属率 0% / 週間体験申込 2件 | 帰属率 50%以上で効果あり / 7日後20%未満で要見直し |
| `exp-2026-12-14-pricing-high-margin` | `/course-price` 高粗利訴求＆FAQ | 粗利率 34.3% / 単価 ¥8,628 / 週間体験 2件 | 粗利率+2.0pt・単価+¥500・週間体験+2件以上 |
| `exp-2026-12-14-top-bigword-seo` | トップ「水泳個人レッスン」SEO強化 | クリック 36 / 表示 78 / CTR 46.2% / 順位 18.7位 | クリック+20%超（or +3）・CTR+1.5pt・順位1.5位改善 |

## 4. 本番検証結果（2026-12-14 実施済み）
- `https://swim-partners.com/`：新 `<title>` 反映確認（HTTP 200）
- `https://swim-partners.com/course-price`：「目的別・失敗しないプランの選び方」および `FAQPage` JSON-LD 反映確認（HTTP 200）
- `https://swim-partners.com/articles/swimming_tips_up` 他：更新後タイトル・`meta_description` 反映確認（HTTP 200）
- `https://manager.swim-partners.com/api/cron/optimize-area-lps`：HTTP 200、`experimentEvaluations` 4件すべて `計測中（初週）` で保存確認
