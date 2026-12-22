# LINEチャット別アプリ化（Phase 1 完了・Phase 2 移行計画書）

本ドキュメントは、Swim Partners の個別チャット機能を CRM 本体から切り出して **Lステップ／エルメ／プロライン型の専用アプリ（例：`line.swim-partners.com`）** へ進化させるための Phase 1 実装仕様と、Phase 2 移行ガイドをまとめたものです。

---

## 1. 背景と設計方針

### 解決したい課題
1. **事務局公式LINEとコーチ用LINEボットの混在**
   - 従来は [line-chat-service.ts](../src/lib/line-chat-service.ts) が公式LINE履歴（`app_configs`）とコーチボット監視ログ（`line_monitoring_logs`）を同一スレッド一覧に統合していたため、どちらのアカウント宛てか・返信可能かが判別しづらかった。
2. **JSON保存による拡張性・速度の限界**
   - `app_configs` の JSON 配列保存は、検索・未読管理・ページング・Realtime購読に向かない。

### 採用アーキテクチャ
- **UI／アプリは CRM から切り出す（`line.swim-partners.com`）**
- **DB（Supabase）は完全分離せず共有し、`line_channels` 単位で物理分離する**
  - 既存の `students` / `leads` / Stripe / 日程提案 / リッチメニュー自動切替との 100% リアルタイム連携を維持しながら、事務局・コーチの境界を DB 制約と RLS で厳格に分離する。

---

## 2. Phase 1 テーブル設計（ER図・制約・RLS）

マイグレーション: [20261222120000_create_line_chat_channel_tables.sql](../supabase/migrations/20261222120000_create_line_chat_channel_tables.sql)

```mermaid
erDiagram
    line_bot_configs ||--o| line_channels : "bot_config_id (自動同期)"
    profiles ||--o{ line_channels : "coach_id"
    line_channels ||--o{ line_contacts : "channel_id"
    students ||--o{ line_contacts : "student_id"
    leads ||--o{ line_contacts : "lead_id"
    line_contacts ||--o{ line_messages : "contact_id"
    line_channels ||--o{ line_messages : "channel_id"
```

### 2.1 `public.line_channels`（アカウント／ボットマスタ）
| カラム | 役割 |
| --- | --- |
| `channel_type` | `'official'`（事務局公式・1件限定部分UNIQUE） / `'coach'`（コーチボット） |
| `channel_key` | `'official'` または `'coach:<bot_config_id>'`（UNIQUE） |
| `bot_config_id` | `line_bot_configs.id`（`AFTER INSERT OR UPDATE` トリガーで自動同期） |
| `coach_id` | 担当コーチの `profiles.id` |
| `destination_user_id` | LINE Webhook の `destination`（`U` + 32hex、部分UNIQUE） |
| `basic_id` | `@` で始まる Basic ID |
| `reply_enabled` | **`official` = `true`（返信可） / `coach` = `false`（閲覧・監視専用固定）** |

### 2.2 `public.line_contacts`（チャンネル別コンタクト／スレッド管理）
- `(channel_id, line_user_id)` に UNIQUE 制約。同一の保護者が事務局公式LINEと担当コーチLINEの両方を追加していても、別コンタクトとして物理分離される。
- `student_id` / `lead_id` / `unread_count` / `needs_reply` / `assigned_staff_id` / `custom_status` / `custom_notes` / `last_message_*` を保持。
- 複合・部分インデックスでチャンネル別の最新順・要対応・未読フィルタを高速化。

### 2.3 `public.line_messages`（チャンネル別メッセージ履歴）
- `line_message_id`（Webhook重複排除用部分UNIQUE）と `legacy_source_key`（バックフィル冪等キー用部分UNIQUE）を保持。
- `(contact_id, sent_at DESC, id DESC)` の複合インデックスで履歴ページングを高速化。

### 2.4 RLS（Row Level Security）
| ロール | 権限 |
| --- | --- |
| `service_role` | 全テーブル全操作可 |
| `authenticated`（`admin` / `owner`） | 全テーブル `SELECT` / `INSERT` / `UPDATE` / `DELETE` |
| `authenticated`（コーチ本人） | 自身の `channel_type = 'coach' AND coach_id = (SELECT auth.uid())` に紐づく行の **`SELECT` のみ**（公式LINE・他コーチチャンネルは遮断） |
| `anon` | 全拒否（ポリシー未作成） |

### 2.5 Supabase Realtime
- `supabase_realtime` publication に `public.line_contacts` と `public.line_messages` を登録済み（ロック競合回避のためマイグレーション本体から分離し、`SET LOCAL lock_timeout = '5s'` で個別適用済み）。

---

## 3. デュアルライト & 既存データバックフィル実績

### 3.1 デュアルライト層
- 実装: [line-channel-store.ts](../src/lib/line-channel-store.ts)
- 組み込み箇所（既存挙動非破壊・エラーは握りつぶして既存処理を止めないフェイルセーフ設計）:
  - [route.ts](../src/app/api/webhooks/line/route.ts): `follow` / `unfollow` のコンタクト更新、およびコーチボット宛てテキスト／非テキストメッセージの `coach` チャンネル記録
  - [line-chat-service.ts](../src/lib/line-chat-service.ts): `recordLineChatMessage`（公式宛てのみ `official` チャンネルへ記録）、`markLineChatRead`、`toggleLineChatNeedsReply`、`updateLineChatUserProfile` の状態同期

### 3.2 バックフィルスクリプト（冪等・再実行可）
- [backfill_line_channels_phase1.ts](../scripts/backfill_line_channels_phase1.ts)（`--dry-run` 対応）
- `app_configs`（`line_chat_history:*`）からコーチ由来レコード（`metadata.is_official_bot === false` / `sender_type === 'coach'` / `(*コーチ*)` 等ラベル）を除外し、`official` チャンネルへ登録。
- `line_monitoring_logs` 全件を `(顧客): ` / `(コーチ): ` プレフィックス除去のうえ、各コーチチャンネルへ登録。

### 3.3 本番 Supabase（`svsmgjulytmhlxcaczge`）投入検証結果（2026-12-22 時点）

| `channel_type` | `reply_enabled` | チャンネル数 | コンタクト数 | メッセージ数 | `coach` 送信 | `admin` 送信 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `official` | `true`（返信可） | 1 | 72 | 389 | 0 | 7 |
| `coach` | `false`（監視専用） | 18 | 74 | 272 | 10 | 0 |

- 既存 `line_monitoring_logs` 272件と `coach` チャンネル 272件が完全一致。
- 事務局とコーチの間でメッセージ・送信種別の混入は 0件。
- Supabase Security Advisor：今回追加3テーブルの指摘 **0件**。
- Supabase Performance Advisor：未インデックスFK・RLS再評価・重複ポリシーの指摘 **0件**（投入直後の `unused_index` INFO のみ）。

---

## 4. Phase 2 移行計画（専用チャットアプリ `line.swim-partners.com`）

### 4.1 推奨ディレクトリ・構成
- 同一 Supabase プロジェクトを共有する独立 Next.js アプリ（またはモノレポ内サブアプリ）として `line.swim-partners.com` を配置。
- 認証は既存の Supabase Auth（`profiles.role`）をそのまま利用し、管理者（`admin`/`owner`）のみ全チャンネル表示・公式LINE返信可、コーチは自身チャンネル閲覧のみ（RLSで自動強制）。

### 4.2 3ペイン＋アカウント切替バー UI 構成（Lステップ／エルメ型）
1. **左端: アカウント（チャンネル）切替バー**
   - 上段固定: **事務局公式LINE（返信可・未読合計バッジ）**
   - 下段グループ: **コーチ用LINEボット一覧（監視専用バッジ・各未読件数）**
   - `listNormalizedLineChannels()` をそのまま利用可能。
2. **左中: スレッド一覧ペイン**
   - フィルタ（すべて／未読／要対応）＋検索＋無限スクロール
   - `listNormalizedThreadsByChannel(channelId, options)` を利用。
3. **中央: チャットタイムライン＆入力ペイン**
   - `listNormalizedMessagesByContact(contactId, options)` ＋ Supabase Realtime 購読（`line_messages` INSERT / `line_contacts` UPDATE）。
   - `channel.replyEnabled === false`（コーチボット）のときは入力欄を非活性にし、「閲覧・監視専用チャンネル」であることを明示。
   - 公式LINEでは定型文テンプレート・画像送信・既読/要対応ワンクリック切替を提供。
4. **右端: CRM生徒カルテペイン**
   - `line_contacts.student_id` / `lead_id` を起点に、`students`（ステータス・受講プラン・担当コーチ）、`leads`（申込経緯・日程提案）、`line_user_tags`（タグ付け替え）、自動ステップ配信停止スイッチをリアルタイム表示・更新。

### 4.3 切り替え・廃止手順
1. Phase 2 アプリをリリースし、Google Chat 通知の案内リンク先を `https://line.swim-partners.com/?channel=official&contact=...`（コーチボットは `?channel=<id>&contact=...`）へ統一する。
2. 一定期間のデュアルライトで件数一致を確認した後、CRM本体側の個別トークタブは新アプリへのリンクに置き換える。
3. 読み取り元を `line_channels` / `line_contacts` / `line_messages` へ完全移行し、`app_configs` の `line_chat_history:*` / `line_chat_threads_index_v1` の書き込みを段階的に廃止する。
