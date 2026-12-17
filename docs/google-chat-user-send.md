# Google Chat ユーザー認証送信（本人表示: `info@swim-partners.com`）基盤 設計書＆オーナー手作業手順書

対象タスク：`task-20261211-007`  
対象リポジトリ：`swim-partners-manager`（CRM）

---

## 1. 目的と責務分離

- **目的**：コーチへの Google Chat 連絡を Incoming Webhook（Bot／Webhook 表示）やアプリ認証（App 表示）ではなく、`info@swim-partners.com` の **Google OAuth ユーザー認証**（`spaces.messages.create`）で送信し、Google Chat 上で送信者が本人表示になるようにする。
- **既存 Webhook との分離**：既存の Incoming Webhook（`google_chat_webhooks`・`src/lib/google-chat.ts`・`src/lib/gchat.ts` 等）は本部内部通知・自動リマインド・お知らせ用途としてそのまま維持し、変更・廃止しない。
- **フォールバック禁止**：本基盤の送信 API は `info@swim-partners.com` のユーザー認証のみで動作し、失敗時に Webhook やアプリ認証・環境変数トークンへ自動フォールバックしない。

---

## 2. アーキテクチャ・セキュリティ設計

### 2.1 Google OAuth 2.0 接続設計
- **許可アカウント固定**：`info@swim-partners.com`（`verified_email === true`）のみ接続可能。別アカウントで認可された場合は DB へ一切保存せず拒否し、発行された一時トークンも即座に Google Revoke エンドポイントへ失効要求して破棄する。
- **最小権限スコープ**：
  - `https://www.googleapis.com/auth/chat.messages.create`（スペースへのメッセージ投稿のみ。閲覧・削除・スペース作成権限は含まない）
  - `https://www.googleapis.com/auth/userinfo.email`（接続アカウントが `info@swim-partners.com` であることの本人確認用）
  - `include_granted_scopes=false` を指定し、過去に別用途で付与された広いスコープの暗黙マージを防止する。
- **CSRF・認可制御**：
  - 開始（`GET /api/admin/google-chat/user-send/auth`）・コールバック（`GET /api/admin/google-chat/user-send/callback`）・切断（`POST /api/admin/google-chat/user-send/disconnect`）すべてでサーバー側の管理者セッション（`profiles.role IN ('admin', 'owner')`）を必須検証する。
  - 32バイト CSPRNG の `state` を発行し、`HttpOnly; SameSite=Lax; Secure(本番); Max-Age=600; Path=/api/admin/google-chat/user-send/callback` の Cookie に `${adminUserId}:${state}` 形式でバインドして定数時間比較（`safeTimingEqual`）で検証する。

### 2.2 トークン暗号化保管と非露出設計
- **保存対象**：`refresh_token` のみを AES-256-GCM（12バイト乱数 IV ＋ 16バイト認証タグ ＋ AAD `system_secrets:google_chat_user_send_oauth_refresh_token` バインド）で暗号化し、`service_role` 専用テーブル `public.system_secrets` に保存する。
- **`access_token` 非永続化**：`access_token` は DB・Cookie・ファイルへ一切保存せず、送信リクエスト時にメモリ上でのみ一時発行して破棄する。
- **秘密情報マスキング**：`redactGoogleChatSecrets()` により、万一例外や上流エラーが発生しても `refresh_token` / `access_token` / `client_secret` / APIキー / Webhook `key`・`token` パラメータが画面・レスポンス・DBログ・サーバーログへ出力されない。

### 2.3 コーチ別 `spaces/{space}` 明示マッピングとテスト送信隔離
- **明示マッピング（`public.coach_google_chat_spaces`）**：
  - `coach_id`（PK）と `space_name`（UNIQUE, `^spaces/[A-Za-z0-9_-]{4,64}$` 制約）を 1対1 で対応付ける。
  - Incoming Webhook URL（`https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=...`）は API バリデーションおよび DB CHECK 制約の双方で拒否し、URL 内の `key` 等を保存・表示・流用しない。
  - 表示名（コーチ名・スペース名）による自動一致は一切行わない。未設定・無効・重複（曖昧）な場合は送信を拒否する。
  - 【全体】業務連絡スペース（`spaces/AAQApUyscrc`）は個別コーチの送信先にもテスト送信先にも設定できないよう DB・アプリ双方でブロックする。
- **テスト送信隔離**：
  - 管理画面のテスト送信（`POST /api/admin/google-chat/user-send/test-send`）は、`coach_id` パラメータを受け付けず、オーナーが登録したテスト専用スペースのみを対象とする。
  - 実コーチに紐付いている `spaces/{space}` はテスト送信先として登録・送信できない。

### 2.4 承認済みテキスト送信 API・冪等性・`unknown` 制御
- **エンドポイント**：`POST /api/admin/google-chat/user-send/send`
- **認証**：管理者ログインセッション、または Muse サーバー間通信専用の API キー（`x-muse-api-key` または `Authorization: Bearer <key>`、32文字以上必須・定数時間比較、`CRON_SECRET` は流用不可）。
- **テキスト専用＆承認必須**：
  - ユーザー認証の Google Chat API 仕様に準拠し、`text` のみ許可（`cards` / `cardsV2` / `attachments` 等が含まれる場合は `400 text_only_violation` で拒否）。
  - `approval: { approved_by, approved_at, approval_reference?, approval_channel? }` が必須。
- **二重送信防止（`idempotency_key` 必須）と成否不明（`unknown`）時の再送防止**：
  - Google Chat API 呼び出し前に `public.google_chat_user_send_logs` の `idempotency_key`（UNIQUE）をアトミックに確保する。
  - 同一 `idempotency_key` の再送時は Google Chat API を再呼び出しせず、記録済みの既存結果（`idempotentReplay: true`）を返す。
  - `spaces.messages.create` 呼び出し後のタイムアウト・通信切断・HTTP 5xx・不正 2xx 応答時は、Google Chat 側で投稿が成立している可能性があるため **自動再送を一切行わず** `status = 'unknown'` として記録・停止する。以降、同じ `idempotency_key` で再リクエストされても再送せず `unknown` を返す。
- **原因別エラーコード**：
  - `oauth_not_connected`：`info@swim-partners.com` の OAuth 未接続（または切断済み）
  - `token_expired`：リフレッシュトークン失効・取り消し（要再接続）
  - `sender_not_in_space`：`info@swim-partners.com` が対象スペースに未参加、またはスペース／Chat API 構成が存在しない
  - `destination_not_configured`：対象コーチの `spaces/{space}` が未設定または一時停止
  - `ambiguous_destination`：スペース重複等で送信先が一意に定まらない
  - `delivery_outcome_unknown` / `upstream_timeout`：成否不明（自動再送停止）

---

## 3. オーナー手作業手順（本番反映・初期セットアップ）

> **注意**：環境変数の値・クライアントシークレット・APIキー等の秘密情報は、コード・PR・Notion・メール等には絶対に記載せず、Google Cloud Console および Vercel Dashboard 上でのみ直接扱ってください。

### Step 1: Google Cloud Console での設定

1. **プロジェクト選択と Google Chat API の有効化**
   - [Google Cloud Console](https://console.cloud.google.com/) に Google Workspace 管理者（`info@swim-partners.com`）でログインし、CRM で利用するプロジェクトを選択します。
   - **「API とサービス」＞「ライブラリ」** から **「Google Chat API」** を検索し、**「有効にする」** をクリックします。

2. **Google Chat API「構成（Configuration）」タブの初期登録（重要）**
   - ユーザー認証で `spaces.messages.create` を呼び出す場合でも、Google Chat API のアプリ基本構成が未保存だと API が `404` を返す仕様になっています。
   - **「API とサービス」＞「有効な API とサービス」＞「Google Chat API」＞「構成（Configuration）」** を開き、最低限以下を登録して保存してください（送信時のメッセージ横の補助表記「〇〇経由」に使われますが、送信者名・アイコン自体は `info@swim-partners.com` 本人として表示されます）：
     - **アプリ名**：`スイムパートナーズ業務管理`（任意）
     - **アバターの URL**：スイムパートナーズのロゴ画像 HTTPS URL（例：`https://manager.swim-partners.com/icon.png`）
     - **説明**：`スイムパートナーズ コーチ連絡連携`
     - **インタラクティブ機能（Interactive features）**：OFF のままで構いません（Bot としての対話機能や Webhook フォールバックは使用しません）。

3. **OAuth 同意画面（Google Auth Platform）の設定**
   - **「API とサービス」＞「OAuth 同意画面」** を開きます。
   - **User Type（対象）**：**「内部（Internal）」**（`swim-partners.com` Google Workspace 組織内ユーザー限定。これにより `info@swim-partners.com` での認可時に未確認アプリの警告なしで利用でき、組織外アカウントの認可も Google 側で遮断できます）。
   - **スコープ（データアクセス）** に以下の2つのみを追加して保存します：
     - `https://www.googleapis.com/auth/chat.messages.create`
     - `https://www.googleapis.com/auth/userinfo.email`

4. **Web アプリケーション用 OAuth 2.0 クライアントの作成**
   - **「API とサービス」＞「認証情報」＞「＋認証情報を作成」＞「OAuth クライアント ID」** をクリックします。
   - **アプリケーションの種類**：**「ウェブ アプリケーション」**
   - **名前**：`CRM Google Chat User Send (info@swim-partners.com)`
   - **承認済みのリダイレクト URI** に以下を追加して作成します：
     - 本番用：`https://manager.swim-partners.com/api/admin/google-chat/user-send/callback`
     - （任意・ローカル開発確認用）：`http://localhost:3000/api/admin/google-chat/user-send/callback`
   - 発行された **クライアント ID** と **クライアント シークレット** を控えます（Vercel 登録に使用します）。

---

### Step 2: Vercel へ登録する環境変数

Vercel Dashboard（対象プロジェクト ＞ **Settings ＞ Environment Variables**）に以下の環境変数を登録します（**値は本ドキュメントには記載しません**）。

| 環境変数名 | 必須 / 任意 | 用途・形式 |
| :--- | :--- | :--- |
| `GOOGLE_CHAT_USER_SEND_CLIENT_ID` | **推奨（または既存共用）** | Step 1-4 で作成した Web アプリ用 OAuth クライアント ID。未設定時は `GOOGLE_CHAT_CLIENT_ID` → `GOOGLE_CLIENT_ID` の順に参照します（権限分離のため専用クライアント設定を推奨）。 |
| `GOOGLE_CHAT_USER_SEND_CLIENT_SECRET` | **推奨（または既存共用）** | Step 1-4 で作成した Web アプリ用 OAuth クライアント シークレット。未設定時は `GOOGLE_CHAT_CLIENT_SECRET` → `GOOGLE_CLIENT_SECRET` の順に参照します。 |
| `GOOGLE_CHAT_SECRET_ENCRYPTION_KEY` | **推奨（または既存共用）** | `refresh_token` を AES-256-GCM 暗号化するための 32バイト鍵（64桁 Hex または 32バイト Base64 推奨、最低16文字以上）。未設定時は既存の `SYSTEM_SECRETS_ENCRYPTION_KEY` を使用します（`SUPABASE_SERVICE_ROLE_KEY` へはフォールバックしません）。 |
| `MUSE_GOOGLE_CHAT_API_KEY` | **推奨（または既存共用）** | Muse がサーバー間通信で `POST /api/admin/google-chat/user-send/send` を呼び出すための専用 API キー（**32文字以上必須**）。未設定時は既存の `MUSE_PROVISION_API_KEY` を受け付けます（`CRON_SECRET` は使用不可）。 |
| `NEXT_PUBLIC_APP_URL` | **必須（既存）** | OAuth リダイレクト URI のベース URL（本番：`https://manager.swim-partners.com`）。 |

※ 環境変数の追加・変更後は Vercel の再デプロイ（または本番マージデプロイ）で反映されます。

---

### Step 3: Supabase マイグレーションの適用

本番デプロイ時に Supabase SQL Editor（または CLI）で以下のマイグレーションを適用します：

- 対象ファイル：`supabase/migrations/20261211150000_google_chat_user_send.sql`
  - `public.system_secrets`（べき等確認・RLS 有効・`anon`/`authenticated` 完全遮断）
  - `public.coach_google_chat_spaces`（コーチ別 `spaces/{space}` 明示マッピング・管理者専用 RLS）
  - `public.google_chat_user_send_logs`（`idempotency_key` 一意制約・送信監査ログ・管理者閲覧専用 RLS）

---

### Step 4: 初回 OAuth 接続・テストスペース設定・実機での本人表示確認手順

> **重要**：検証時は必ずオーナー作成の**テスト専用スペース**のみを使用し、実コーチのスペースへは送信しないでください。

1. **テスト専用 Google Chat スペースの準備と `spaces/{space}` の確認**
   - Google Chat（`info@swim-partners.com` でログインしたブラウザ）で、オーナー確認用のテスト専用スペース（例：`【検証用】本人表示テストスペース`）を1つ作成します（`info@swim-partners.com` 自身がメンバーとして参加している状態になります）。
   - ブラウザでそのスペースを開いた際の URL を確認します：
     - `https://chat.google.com/room/AAAA1234xyz` または `https://mail.google.com/chat/u/0/#chat/space/AAAA1234xyz` の末尾 ID が `AAAA1234xyz` の場合、Space Resource Name は **`spaces/AAAA1234xyz`** です。
   - ※ スペースの「アプリと統合 ＞ Webhook」は作成不要です。Webhook URL（`?key=...` 付き）は登録できません。

2. **CRM 管理画面での初回 OAuth 接続**
   - CRM に管理者アカウントでログインし、**「システム設定」＞「本人送信・Space管理を開く」**（URL: `/admin/google-chat-user-send`）を開きます。
   - 「1. Google OAuth 接続状態」で `OAuth Client: 設定済`・`AES-256暗号鍵: 設定済` になっていることを確認し、**「`info@swim-partners.com` で接続する」** をクリックします。
   - Google アカウント選択画面で必ず **`info@swim-partners.com`** を選択し、Google Chat メッセージ作成権限に同意します。
   - 管理画面へ戻り、ステータスが **「接続済み（有効）」**（`info@swim-partners.com`）になったことを確認します。

3. **テスト送信先スペースの登録と実機での送信者表示確認**
   - 同じ画面の「2. テスト送信先スペース設定＆本人表示テスト送信」に、手順 1 で確認した `spaces/AAAA1234xyz` を入力して **「テスト先を保存」** をクリックします。
   - **「テスト専用スペースへ送信する」** をクリックします。
   - 画面上に `テスト送信成功` と `Google Chat Message Resource: spaces/AAAA1234xyz/messages/...` が表示されることを確認します。
   - Google Chat 実機（Web またはスマホアプリ）でテスト専用スペースを開き、以下を確認します：
     1. 投稿の送信者アイコン・表示名が Bot／Webhook ではなく **`info@swim-partners.com`（本人アカウント）** になっていること（ユーザー認証仕様により名前の横に小さくアプリ名が併記されます）。
     2. 管理画面下部「4. 直近のユーザー認証送信ログ」に、`種別: テスト`・`状態: sent`・`Message Resource`・`本文SHA-256` が記録され、トークン等の秘密情報が一切表示されていないこと。

4. **（本番運用開始時）コーチ別 `spaces/{space}` の登録**
   - 各コーチとの連絡スペースに **`info@swim-partners.com` がメンバーとして参加していること** を確認したうえで、「3. コーチ別 Google Chat Space 設定状態」の **「Space登録」** から各コーチの `spaces/{space}` を明示登録します。

---

## 4. トークン失効・切断・再接続・成否不明（`unknown`）時の復旧手順

### 4.1 トークン失効時（`token_expired`）の復旧
Google Workspace 側でのパスワード変更、セキュリティポリシーによるセッション失効、または Google アカウントの「サードパーティ製のアプリとサービス」からのアクセス権削除が行われると、送信時に `token_expired` エラーで停止し、管理画面のステータスが **「トークン失効（要再接続）」** に変わります。

1. `/admin/google-chat-user-send` を管理者で開きます。
2. **「再接続する（トークン更新）」** をクリックします。
3. Google 同意画面で **`info@swim-partners.com`** を選択して再認可します。
4. 新しい暗号化 `refresh_token` で上書き保存され、ステータスが **「接続済み（有効）」** に復帰します。
5. 必要に応じて「2. テスト送信先スペース設定＆本人表示テスト送信」で疎通を確認したあと、停止していた送信を**新しい `idempotency_key`** で再実行します。

### 4.2 緊急時の手動切断（保存トークン削除）と再接続
1. `/admin/google-chat-user-send` の **「切断（保存トークン削除）」** ボタンをクリックし、確認ダイアログで実行します。
2. Google Revoke エンドポイントへの失効要求が行われるとともに、DB（`public.system_secrets`）から暗号化トークンレコードが物理削除され、以降のユーザー認証送信 API は即座に `oauth_not_connected` で停止します（内部通知用の既存 Webhook には影響しません）。
3. 再開する場合は **「`info@swim-partners.com` で接続する」** から再度認可を行ってください。

### 4.3 `sender_not_in_space` エラー発生時の対処
- 原因：`info@swim-partners.com` が該当コーチの `spaces/{space}` に参加していないか、`spaces/{space}` の ID 誤り、または Google Cloud Console で Step 1-2 の「Google Chat API ＞ 構成（Configuration）」が未保存の場合に発生します。
- 対処：Google Chat で `info@swim-partners.com` が該当スペースに参加していることと `spaces/{space}` の ID を確認してください。

### 4.4 タイムアウト等による `unknown`（成否不明）発生時の対処
- Google Chat API 呼び出し中のタイムアウトや 5xx エラー時は、二重送信事故を防ぐため自動再送を行わず `status = 'unknown'` として記録され、同一 `idempotency_key` での再送もブロックされます。
- 対処：
  1. 対象スペースを Google Chat 上で目視確認し、該当メッセージが投稿されているか確認します。
  2. **既に投稿されていた場合**：追加対応は不要です（二重送信が防止されています）。
  3. **投稿されていなかった場合**：承認内容を確認のうえ、**新しい `idempotency_key`** を発行して再送信してください。
