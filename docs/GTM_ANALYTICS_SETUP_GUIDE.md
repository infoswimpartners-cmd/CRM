# GTM（Google Tag Manager）アクセス解析・計測運用ガイド

Swim Partners（公開サイト・商圏LP・申込フォーム・会員マイページ）における **Google Tag Manager（`GTM-NS4WBD7K`）経由の計測設計・二重計測防止・確認ポイント** をまとめた運用ガイドです。

---

## 1. アーキテクチャ概要（GTM と既存タグの役割分担）

本システムでは、**`NEXT_PUBLIC_GTM_ID` が設定されている場合**、以下のように役割分担を行って二重計測を防ぎます。

| コンポーネント | ファイル | GTM 有効時の動作 |
|---|---|---|
| **GoogleTagManager** | `src/components/analytics/GoogleTagManager.tsx`<br>`src/components/analytics/GoogleTagManagerClient.tsx` | 公開サイト・LP・フォーム・会員ページでのみ GTM コンテナ（例: `GTM-NS4WBD7K`）を読み込み、初回 `page_group` 設定＋遷移時 `sp_page_view` を送信 |
| **GoogleAnalytics** | `src/components/analytics/GoogleAnalytics.tsx` | **GA4 の直接 `gtag('config', G-XXXX)` を自動抑止**し、Google 広告（`AW-XXXX`）および LINE クリック計測（`GoogleAdsLineClickTracker`）のみ維持 |
| **SiteEngagementTracker** | `src/components/analytics/SiteEngagementTracker.tsx` | スクロール深度（`scroll_depth`）・CTA クリック（`cta_click`）・FAQ 開閉（`faq_toggle`）を `window.gtag` 経由で `dataLayer` へ送信 |
| **MicrosoftClarity** | `src/components/analytics/MicrosoftClarity.tsx` | `NEXT_PUBLIC_CLARITY_PROJECT_ID` 未設定時は無効（GTM 側から Clarity を配信する場合は Vercel 側環境変数を設定しないことで二重読込を防止） |
| **GA4 Measurement Protocol** | `src/app/api/trial-booking/route.ts`<br>`src/app/go/line/route.ts` | フロントエンドの `_ga` Cookie（`client_id` / `session_id`）と UTM を引き継ぎ、サーバーサイドから `reserve_complete` / `cta_line_click` を送信 |

---

## 2. レイアウト別配置一覧（計測対象と除外境界）

`<GoogleTagManager />` は対象レイアウトにのみ配置しており、業務用画面・認証画面ではタグを読み込みません。

| レイアウト / ルート | GTM 配置 | 主な `page_group` 値 |
|---|---|---|
| `src/app/site/layout.tsx`（公開サイト `swim-partners.com/` 等） | **あり** | `/`・`/site` → `public_home`、その他 → `public` |
| `src/app/personal_swim/layout.tsx`（商圏エリアLP） | **あり** | `area_lp` |
| `src/app/trial/layout.tsx`（体験予約フォーム） | **あり** | `form_trial` |
| `src/app/enroll/layout.tsx`（オンライン入会フォーム） | **あり** | `form_enroll` |
| `src/app/swim-step/layout.tsx`（スイムステップ申込フォーム） | **あり** | `form_swim_step` |
| `src/app/member/layout.tsx`（会員マイページ `/member/*`） | **あり** | `member` |
| `src/app/withdraw/layout.tsx`（退会申請 `/withdraw`） | **あり** | `member` |
| `src/app/(dashboard)/*`（`/admin/*`, `/coach/*`, `/customers/*`, `/students/*`, `/finance/*`, `/settings/*`） | **なし（除外）** | ― |
| `src/app/(auth)/*`, `/login`, `/auth/*`, `manager.swim-partners.com/` | **なし（除外）** | ― |

> **SPA・レイアウト跨ぎ遷移への対応**: `buildGtmInitScript` 内で記録した `window.__spLastGtmUrl` を `GoogleTagManagerClient.tsx` で参照しており、例えば `/personal_swim/shinagawa`（`personal_swim/layout.tsx`）から `/trial`（`trial/layout.tsx`）へ遷移した場合も、GTM の再注入を抑止しつつ `sp_page_view`（`page_group: 'form_trial'`）を確実に 1 回送信します。

---

## 3. 自動送信される `dataLayer` イベント・変数

PII（氏名・電話番号・メールアドレス・LINE ユーザーID 等）は一切 `dataLayer` に含めません。

| タイミング / イベント名 | 内容・主なパラメータ |
|---|---|
| 初回ロード時（`gtm.js` 直前） | `page_group`, `page_path` を同期プッシュし、直後の `gtm.js` 初期化時に属性を参照可能にする |
| `sp_page_view`（初回ロード時 `gtm.js` 直後、および SPA・レイアウト跨ぎ遷移時） | `page_path`, `page_location`, `page_title`, `page_group`（直接アクセス初回ロード時も自動送出され、`window.__spLastGtmUrl` により重複送信を防止） |
| `sp_form_event`（フォーム入力・確認・離脱） | `form_type`, `form_step`, `is_liff` |
| `trial_booking_complete`（`/trial` 送信完了） | `form_type: 'trial'`, `is_liff`, `lesson_area` |
| `swim_step_complete`（`/swim-step/success` 表示） | `form_type: 'swim_step'` |
| `enrollment_complete`（`/enroll/success` 表示） | `form_type: 'enroll'` |

---

## 4. Vercel 環境変数とデプロイ時の注意

Vercel（`swim-partners-manager` / `crm`）の Environment Variables に以下を設定済みです：
- **Key**: `NEXT_PUBLIC_GTM_ID`
- **Value**: `GTM-NS4WBD7K`
- **Target**: Production, Preview

> `NEXT_PUBLIC_` 変数はビルド時にフロントエンドへ埋め込まれるため、本コード変更を含むコミットを `main` へマージして Vercel の本番ビルド／デプロイを完了させることで公開ページに反映されます。

---

## 5. `GTM-NS4WBD7K` での本番動作確認チェックリスト

1. **品川LP（`/personal_swim/shinagawa`）**
   - `gtm.js?id=GTM-NS4WBD7K` が読み込まれていること。
   - GA4 直接の `gtag/js?id=G-...` による二重 PV が発生していないこと（Google 広告の `AW-...` のみ別枠で読まれていれば正常）。
   - Data Layer に `page_group: 'area_lp'` が設定されていること。
2. **品川LP → `/trial` への画面遷移**
   - `sp_page_view`（`page_group: 'form_trial'`）およびフォーム操作時の `sp_form_event` が発火すること。
   - テスト送信時（テスト太郎 / 会員番号 0035）に `trial_booking_complete` が発火し、サーバー側の `reserve_complete` に `_ga` の `client_id` が引き継がれること。
3. **会員ページ（`/member/login`・`/member/dashboard`）**
   - `GTM-NS4WBD7K` が読み込まれ、`page_group: 'member'` が送信されること。
4. **除外ページ（`/admin`・`/login`）**
   - `GTM-NS4WBD7K` が読み込まれず、Tag Assistant にも接続されないこと。
5. **個人情報の非送信**
   - Data Layer・GA4 DebugView に氏名・メール・電話番号が含まれていないこと。
