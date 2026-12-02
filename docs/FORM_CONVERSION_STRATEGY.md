# 申し込みフォーム閲覧→見送り低減戦略＆UX改善設計書

**対象プロジェクト**: `swim-partners-manager`  
**策定日**: 2026-12-02  
**根拠基準**: リポジトリ内ソースコード・設定・既存テストの実査および実行結果（架空の仕様・未確認数値は使用せず、実コード・実測値のみに基づく）

---

## 1. 現状把握（全申し込みフォームと導線・計測の実態）

本リポジトリには、一般・見込み顧客向けの公開申し込みフォーム **4系統** と、関連導線・決済エンドポイント・既存会員向け手続きフォーム群が存在する。

### 1.1 公開申し込みフォーム4系統の構成・入力項目・導線・挙動

| # | フォーム名称 / ルート | 主要ファイル | 入力項目・ステップ構成 | バックエンド / 決済・完了導線 | 認証・環境分岐の実態 |
|---|---|---|---|---|---|
| 1 | **体験レッスン申し込み**<br>`/trial` | `src/app/trial/page.tsx`<br>`src/app/api/trial-booking/route.ts` | 入力画面（氏名・フリガナ・生年月日[8年代チップ]・性別・2人目[任意折りたたみ]・メール・電話・最寄駅/エリア・大まかな時間帯6択・第1〜3希望日時・泳力[10チップ+自由記述]・希望頻度・継続可能時間帯・備考・紹介者[任意折りたたみ]・規約同意）→ 確認画面(`isConfirming`) → 完了画面(`isSubmitted`) | `POST /api/trial-booking`（決済なし）。`leads` / `students` 登録、自動返信メール(`reception_completed`)、LINEカード送信、Google Chat、Google Sheets、Make Webhook、GA4 MP (`reserve_complete`) | 公開ページ（`src/proxy.ts` / `middleware.ts` で認証不要）。LIFF未設定・外部ブラウザでも `userId: null` で送信可。ただし LIFF内未ログイン時は `liff.login` 実行。`localStorage` (`swim_partners_trial_form_draft_v1`) で自動下書き保存。 |
| 2 | **オンライン入会お手続き**<br>`/enroll` | `src/app/enroll/page.tsx`<br>`src/components/forms/EnrollmentForm.tsx`<br>`src/actions/stripe_enrollment.ts` | プラン選択（月4回/月2回[60・90・120分]/単発/パッケージ）→ ご請求明細・受講ルール表示 → 重要事項チェック → Stripe Checkout 遷移 | `createEnrollmentCheckoutSession(planId, userId)` → Stripe Checkout (`payment` / `subscription`) → `/enroll/success`。Stripe Webhook (`membership_enrollment`, `src/app/api/webhooks/stripe/route.ts:494-591`) で生徒有効化・チケット付与 | `EnrollmentForm.tsx` が `NEXT_PUBLIC_ENROLL_LIFF_ID` / `NEXT_PUBLIC_LIFF_ID` を必須要求。未ログインかつ `?userId=` / `?preview=true` なしの場合は `liff.login()` 強制遷移、LIFF未設定時はエラー画面で遮断。 |
| 3 | **スイムステップ短期教室**<br>`/swim-step` | `src/app/swim-step/page.tsx`<br>`src/app/swim-step/success/page.tsx`<br>`src/actions/swim_step.ts`<br>LP: `public/swim-step.html` | STEP1: 保護者4項目＋お子様4項目（生年月日のみ任意）→ STEP2: チケット選択（1回 ¥6,500 / 2回 ¥12,000 / 4回 ¥22,000）→ STEP3: 日程枠選択（2026-10-02〜23の4日程×2枠=計8枠、定数配列 `SCHEDULE_OPTIONS`）→ STEP4: 泳力アンケート(任意)＋同意チェック → 即決済 | `createSwimStepCheckoutSession` → `swim_step_bookings` へ `pending` 仮保存 → Stripe Checkout (`mode: 'payment'`) → `/swim-step/success`。Webhook (`swim_step`, `api/webhooks/stripe/route.ts:283-409`) で確定・LINE/メール通知 | LIFF初期化を試行するが、未設定・未ログインでもエラー遮断せず Webブラウザから申込可能（`lineUserId: null`）。LIFFログイン時は `profile.displayName` を `parentName` に初期補完。 |
| 4 | **THE TRIO ポータル**<br>`/trio`<br>(`/trio/join` → `/trio` リダイレクト) | `src/app/trio/page.tsx`<br>`src/components/trio/TrioHeroPatterns.tsx`<br>`src/components/trio/TrioRegistrationModal.tsx`<br>`src/components/trio/WaitlistForm.tsx`<br>`src/actions/trio_matching.ts`<br>`src/actions/trio_onboarding.ts` | `/trio` トップから募集枠タップ → ログイン済みなら `TrioRegistrationModal`（未登録プロフィール時は苗字/名前/ミョウジ/ナマエ・泳力5択・お悩み・生年月日・電話・メールを入力）→ `confirmTrioSlot`（5分間有効の `pending` 枠確保）→ Stripe Checkout（¥5,000）or 保有チケット消費 | `registerAndEntryTrioSlot` / `confirmTrioSlot` → Stripe Checkout (`unit_amount: 5000`, `type: 'trio_trial'`) → `/trio?payment=success`。Webhook (`trio_trial`, `api/webhooks/stripe/route.ts:198-248`) で確定通知。会員チケット購入は `createTrioTicketCheckoutSession` (`src/actions/stripe.ts:598-624`) | 未ログイン（`!isPortalLoggedIn`）で募集枠をクリックすると、`localStorage('trio_intent_slot_id')` 保存のうえ即座に NextAuth LINE認証 (`/api/auth/signin/line`) へ POST 遷移（`trio/page.tsx:181-187, 215-237`）。 |

### 1.2 関連導線・決済・会員系フォームおよび計測基盤の実態

- **商圏LP（`src/app/personal_swim/[area]/page.tsx`）**:
  - `src/lib/area-seo-audit.ts:81-483` に定義された全12商圏を SSG 生成し、体験ボタンに `/trial?area=${slug}`（L106）および施設別ボタンに `&facility=${facility.name}`（L343）を付与して `/trial` へ送客する。
  - 一方、フッター（L903-908）の `/terms`・`/privacy` はアプリ内にルートが存在せず 404 となる。また体験料金を「6,600円（税込）」（L681）、予約導線を「Webから24時間即時予約」（L284）と表記している。
- **共通レイアウト・ポータル（`src/app/layout.tsx`, `src/app/page.tsx`）**:
  - `src/app/layout.tsx:12-19`（改修前）は全ページ共通で `maximumScale: 1, userScalable: false` を設定していた。
  - `src/app/page.tsx:19-38` は未ログイン時に「Swim Partners Manager / 関係者（管理者・コーチ・会員）専用のポータルです」と `/login` ボタンを表示する業務用入口（保護対象境界）。
- **計測・公式LINE導線（`src/app/go/line/route.ts`, `src/app/api/liff-tracking/route.ts`, `src/lib/line-marketing-service.ts`）**:
  - `GET /go/line`（`src/app/go/line/route.ts:6-70`）は `type=apply`（→ `https://lin.ee/Va5wa9s`）と `type=inquiry`（→ `https://lin.ee/j8yROYE`）を持ち、GA4 Measurement Protocol (`cta_line_click`) を非ブロッキング送信してから 302 リダイレクトする。
  - `POST /api/liff-tracking`（`src/app/api/liff-tracking/route.ts:5-68`）は体験フォームの閲覧(`view`)・確認(`confirm`)・確認離脱(`abandon`)・30分後チェック(`confirm_30m_check`) を記録し、`line-marketing-service.ts:1700-1722, 2546-2559` による LINE カゴ落ち／確認画面離脱フォローのトリガーとなる。
- **個別体験決済・会員系手続きフォーム（6系統）**:
  - **個別体験決済リダイレクト**（`src/app/pay/trial/[lessonId]/route.ts:149-155`）: Stripe Checkout へ 302 リダイレクトするが、`cancel_url` が未実装ルート `/cancel` を指している。
  - **会員レッスン予約（カレンダー）**（`src/app/member/reservation/page.tsx:48`, `client.tsx:75-102`）: 毎月20日〜25日のみ操作可。予約完了後に `https://line.me/R/msg/text/...` へ自動遷移し手動LINE送信を要求。
  - **会員予約リクエスト**（`src/app/member/schedule/_components/BookingRequestForm.tsx:15-45`）: `react-hook-form` + `zod` で日付・開始時間を送信。
  - **単発/回数チケット購入**（`src/app/member/tickets/page.tsx:80-122`）: 1回券(¥5,500) / 4回セット(¥20,000) の購入ボタンで Stripe Checkout へ遷移。
  - **契約変更・追加申請**（`src/components/member/MembershipBillingCard.tsx:323-336`）: 申請ダイアログ実装は残るが起動ボタンがなく、「公式LINE・事務局まで直接ご連絡ください」案内のみ表示。
  - **オンライン退会手続き**（`src/components/forms/WithdrawalForm.tsx:271-290`）: 非LIFF時にユーザーへ LINE内部ユーザーID（`U...`）の手入力を要求。
  - **会員有効化 / サインアップ / 問合せ**（`/member/activate`, `/member/signup`, `/member/contact/new`）: 本人確認・認証登録・問い合わせ受付。

---

## 2. 「閲覧→見送り」に至る主な要因の体系化（6軸）

実コードの精査から、フォーム閲覧ユーザーが申し込みを見送る構造的要因は以下の **6軸** に分類される。

### 軸1：期待値・料金ギャップ（金銭・条件の不透明さと矛盾）
1. **通常体験料金の3重不整合**: `/trial`（`src/app/trial/page.tsx:1174, 1210, 2199` / 改修前 `L879, 1827`）は「通常 6,000円」、商圏LP（`personal_swim/[area]/page.tsx:681`）は「6,600円（税込）」、GA4コンバージョン計測（`api/trial-booking/route.ts:751`）は通常 `5500` と、ブランド内で価格表記・計上が3通りに食い違っている。
2. **「24時間即時予約」vs「最大3日調整待ち」の乖離**: 商圏LP（`personal_swim/[area]/page.tsx:284, 858`）が「24時間即時予約」「空き枠の確認・ご予約が可能」と謳う一方、`/trial` は第1〜3希望日を出すリクエスト形式で、確認画面最下部や完了後に「最大3日程度」の調整期間が判明する。
3. **体験時の支払タイミング・現地実費の記載不足**: `/trial` フォーム上に「今ここでは決済されない」「コーチ交通費0円・現地プール入場料（本人＋コーチ分）は現地実費」「無理な勧誘なし」の明記がなく、料金・営業への警戒心から離脱が起きやすい。
4. **`/enroll` 単発プランの致命的表示矛盾（M1で修正済み）**: `EnrollmentForm.tsx`（改修前 L338-367）では単発プラン選択時に「本日決済なし ¥0」「基本月額料金 ¥3,300 / 月」と表示していたが、サーバー側（`stripe_enrollment.ts:236-246`）は**年額 ¥3,300 の即時決済（`trial_end` なし）**であり、UIと実課金が真逆だった。さらに `enroll/page.tsx:151-160` が渡す `singleLessons` / `showSinglePrices` / `consentTermsJson` / `consentRulesJson` / `defaultPlanId` が `EnrollmentForm.tsx` 側で受け取られておらず、1回単価やプラン別規約が正しく表示されなかった。またパッケージ・単発でも「毎月1日に月謝自動決済」への同意が強制されていた。
5. **`/trio` のゲスト価格非開示と1回券¥500ズレ**: `trio/page.tsx:309-359` の料金表示は本会員（`PATTERN_C`）ログイン後にしか現れず、ゲストに体験料金（¥5,000）が開示されていない。また会員1回券UI（`trio/page.tsx:340`）は `¥5,500 / Session` と表記しつつ実課金（`src/actions/stripe.ts:598`）は `TRIO_TICKET_PRICE = 5000` と ¥500 の齟齬がある。

### 軸2：導線断絶・認証壁（入口・遷移・戻り先の摩擦）
1. **商圏LP → `/trial` の `?area`/`?facility` 引き継ぎ断絶（M1で修正済み）**: `personal_swim/[area]/page.tsx:106, 343` が付与する `?area`/`?facility` を `/trial` が無視していたうえ、`liff.login({ redirectUri })` で `window.location.search` が欠落し、せっかく選んだ施設名を再入力させていた。
2. **戻り先リンクの不適合・リンク切れ**: `/trial` の「トップページへ戻る」（改修前 L826, L842）が業務用ログイン画面 `src/app/page.tsx` に直飛びし、一般ユーザーを混乱させていた（M1で修正済み）。また商圏LPフッターの `/terms`, `/privacy` および `/pay/trial/[lessonId]` の `cancel_url` (`/cancel`) が未実装で 404 となる。
3. **`/enroll` のLIFF必須壁と本人確認のセキュリティ課題**: `EnrollmentForm.tsx` は LIFF（または `?userId=`）を前提としており、通常Webブラウザからのアクセスを遮断する。一方、サーバー側 `stripe_enrollment.ts:85-98` は電話番号 `endsWith` 部分一致と無検証での `line_user_id` 上書きを行う構造のため、認証設計なしにWeb入力を開放すると乗っ取りリスクが生じる。
4. **`/trio` の即LINEログイン強制と `WaitlistForm` 未接続**: 未ログイン状態で募集枠をタップすると、料金や詳細確認の前に NextAuth LINEログインへ強制遷移する（`trio/page.tsx:181-187`）。また定員到達時の `WaitlistForm.tsx` が未使用のまま死蔵されている。
5. **`public/swim-step.html` と `/swim-step` の分断**: iframe 埋め込み用本番LP（`public/swim-step.html:315, 369, 908, 1167, 1194` 等）の全CTAが `https://lin.ee/Va5wa9s` 直リンクに向いており、Web即時申込 `/swim-step` や計測中継 `/go/line` と接続されていない。

### 軸3：入力負荷・心理的不安（入力中の摩擦）
1. **入力ボリュームとゴール視認性のギャップ（改修前「60秒」コピー乖離を含む）**: 改修前（`HEAD:src/app/trial/page.tsx:868`）には「かんたん60秒で完了。」コピーが存在した一方、実態は最大17領域・必須11項目が縦長1ページに並び進捗表示もなかったため心理的ギャップが生じていた。M1で「60秒」コピーを削除（`src/app/trial/page.tsx:1096` 周辺）し3ステップ進捗バーを追加済みだが、入力項目の段階的圧縮自体は中長期（P1）施策として残存する。
2. **時間帯入力の重複感と「希望頻度」への警戒感**: 大まかな時間帯チェックボックス6択の直下に希望日時別プリセット4択が並び、さらに「レッスン希望頻度 *」に「まずは体験してから決めたい」選択肢がなく（M1で追加済み）、体験段階での継続営業への警戒感を招いていた。
3. **相談逃げ道（セーフティネット）の欠如**: 「希望日時が定まらない」「近くのプールが分からない」ユーザーがフォームを離脱せずに済む公式LINE相談導線（`/go/line?type=inquiry`）がフォーム内に配置されていなかった（M1で `/trial` と `/swim-step` に追加済み）。
4. **`/swim-step`・`/trio` の安心材料不足**: `/swim-step` では対象・初心者可否・持ち物・前日正午までの変更相談可否が申込前に見えず（M1で改善済み）、`/trio` では「仮予約期限5分」（`trio_matching.ts:134`）の緊張感と英語中心・ダークUIモーダル（`TrioRegistrationModal.tsx`）のギャップがある。

### 軸4：バリデーション・ボタン無反応・モバイル操作性（送信時の摩擦）
1. **`/trial` の送信経路不整合とスクロールバグ（M1で修正済み）**: `<form>` 内のボタンが `type="button"` だったため Enter送信とクリックで検証挙動が食い違い、`gender`/`frequency`・メール形式・電話番号桁数が `validateForm()` で未検証だった。さらに `<Textarea name="skillLevel">` に `id="skillLevel"` がなく自動スクロールが不発だった。
2. **`/enroll`・`/swim-step` の無言 `disabled` ボタンとエラー時無反応（M1で修正済み）**: 不足条件（未同意数、残り選択枠数）のガイドがなく、ボタンが押せない理由が利用者に伝わらなかった。
3. **モバイルピンチズーム禁止と入力補助不足（M1で修正済み）**: `layout.tsx` の `maximumScale: 1, userScalable: false` により注記・規約の拡大が不可であり、各フォームの `inputMode`/`autoComplete` および `text-base`（16px以上）指定が不足していた。

### 軸5：決済キャンセル・確認画面離脱・会員導線の詰まり
1. **確認画面到達後の離脱**: `/trial` 確認画面で「まだ完了していません」注意を出しつつ最下部までボタンがなく、確認画面到達後30分未完了向けの自動フォロー機構（`confirm_30m_check`）が実装されるほど確認画面離脱が課題となっている。
2. **決済キャンセル時の入力消失**: Stripe Checkout の `cancel_url` から `/enroll`・`/swim-step` に戻った際、`/swim-step` には `localStorage` 下書き保存がなく全入力が消滅し、`/pay/trial/[lessonId]` は `/cancel`（404）へ飛ばされる。
3. **会員手続き導線の摩擦**: `/member/reservation` の20〜25日限定＋手動LINE送信、`/withdraw` の LINE ID 手入力要求、`/member/billing` のプラン変更フォーム休止（LINE連絡誘導のみ）が自己完結性を下げている。

### 軸6：計測の盲点（ボトルネック特定不能）
1. **Web流入（`userId === null`）の離脱計測・フォロー不能**: `src/app/trial/page.tsx:459（改修前 L367）` の `pagehide` 離脱ビーコン（`step: "abandon"`）は `if (userId)` 時のみ送信され、LINE自動フォローも `line_user_id` 保有者のみ対象。
2. **フィールド別・他フォームの計測欠如**: `/trial` 内のどの項目で入力が止まったかを測るイベントがなく、`/enroll`・`/swim-step`・`/trio` には `liff-tracking` 相当の閲覧・離脱計測が未接続。また管理画面 `src/components/admin/geo-seo/CroOptimizationPanel.tsx:6-25` の「完了率68%（離脱率32%）」等は静的定数であり実DB集計ではない。

---

## 3. 見送り低減戦略・施策マトリクス

| 優先度 | 対象フォーム | 要因（6軸） | 具体的な施策内容 | 想定される改善効果 | 実施区分 |
|---|---|---|---|---|---|
| **P0** | `/layout.tsx` | 軸4（ズーム不可） | `viewport` から `maximumScale: 1` と `userScalable: false` を除去しピンチズームを許可（`viewportFit`, `interactiveWidget`, `bg-background` は維持） | モバイルでの注記・規約の視認性・操作性向上 | **今回M1で実装済み** |
| **P0** | `/trial` | 軸2・軸4（LP断絶・戻り先破綻） | `getAreaBySlugOrId` で `?area`/`?facility` を下書き復元と同期で読み込み `station` 補完＋コンテキストバッジ表示。`liff.login` にクエリ保持。`href="/"` をエリアLP or `swim-partners.com`（LIFF完了時は `closeWindow`）へ是正 | エリアLPからの熱量維持、入力手間削減、誤遷移離脱の防止 | **今回M1で実装済み** |
| **P0** | `/trial` | 軸1・軸3・軸4（不安・負荷・検証バグ） | 3ステップ進捗バー、安心ポイントカード（料金・交通費0円・現地実費・今決済なし・最大3日・勧誘なし）、公式LINE相談導線(`/go/line?type=inquiry`)追加。`frequency` に「まずは体験してから決めたい」追加、`id="skillLevel"` 付与、`validateForm()` 統合・`blur` 補助・`inputMode`/`autoComplete`/`text-base sm:text-sm` 適用 | 料金・営業不安の解消、迷ったユーザーのLINE救済、送信時エラー詰まり解消 | **今回M1で実装済み** |
| **P0** | `/enroll` | 軸1・軸4（Props未接続・単発矛盾・無言disabled） | `enroll/page.tsx` の全7Props受信・型補完、`defaultPlanId` 初期選択、DBパッケージ対応、単発プラン「本日即時年額¥3,300（実質¥275/月）＋受講分後払い＋単価表」整合、パッケージ/単発への「毎月1日課金」誤同意排除、`isPreview` ガード、カード価格表示、`disabled` 理由ガイド・インラインエラー追加 | 料金齟齬による不信離脱と「毎月課金される」誤認の根絶、ボタン無反応解消 | **今回M1で実装済み** |
| **P0** | `/swim-step` | 軸3・軸4（安心不足・無言disabled） | 送信ボタン直上に不足理由ガイド（残枠数・規約同意）常時表示、必須未入力のインラインエラー＋該当STEPスクロール、`inputMode`/`autoComplete`/`text-base sm:text-sm`、LINE表示名補完の本名注記、安心サマリーと「前日正午まで変更・キャンセル相談可」注記整合 | 選択漏れによる離脱防止、初心者保護者の安心感向上 | **今回M1で実装済み** |
| **P0** | ブランド全体 (`/trial`, LP, GA4) | 軸1（価格・予約表現ギャップ） | 通常体験価格（`/trial` 6,000円 vs LP 6,600円 vs GA4 5,500円）とキャンセル締切（18:00 vs 12:00）の事業定義統一、LPの「24時間即時予約」→「24時間Web受付」表現整合、ペア体験料金の明示 | 流入元とフォーム間の信頼ギャップ解消 | **事業・運用判断後に実装** |
| **P1** | `/trial` | 軸3（入力項目過多） | 初回フォームを「名前・連絡先・エリア・ざっくり希望日時」等の最小4〜5項目へ圧縮し、生年月日・性別・泳力詳細は申込後LINEまたは第2ステップで取得する段階的EFO設計 | フォーム着手率・完了率の大幅改善 | **事業・運用判断後に実装** |
| **P1** | `/enroll` | 軸2・軸5（Web非LIFF遮断・認証穴） | `stripe_enrollment.ts` の `endsWith` 部分一致と無条件 `line_user_id` 上書きを廃止し、OTP/メール認証付き本人確認＋`?userId=` 検証を導入した上で非LIFF Webハイブリッド化。`EnrollmentGuide.tsx:89` 修正 | Webブラウザ流入の取りこぼし解消と会員乗っ取り防止の両立 | **事業・運用判断後に実装** |
| **P1** | `/swim-step` & LP | 軸2・軸5（LP分断・固定日程・キャンセル消失） | `public/swim-step*.html` の CTA を `/swim-step` または `/go/line` へ接続。`SCHEDULE_OPTIONS` のDB駆動・残席表示・満席制御と `localStorage` 下書き保存を実装 | LPからのシームレス送客と過去日程・満席事故の防止 | **事業・運用判断後に実装** |
| **P1** | `/terms`, `/privacy`, `/cancel` | 軸2・軸5（404リンク切れ） | アプリ内に `/terms`, `/privacy`, `/cancel` ルートを新設（または `/pay/trial/[lessonId]` の `cancel_url` 見直し＋決済キャンセル時案内UI整備） | 規約確認時・決済中断時の404離脱ゼロ化 | **事業・運用判断後に実装** |
| **P2** | `/trio` | 軸1・軸2・軸3（価格非開示・強制認証・未接続） | ゲストへの体験価格(¥5,000)開示、会員1回券UI(¥5,500)と実課金(¥5,000)の統一、`WaitlistForm.tsx` 接続、未ログイン時のLINE認証前説明シート導入、5分仮予約の猶予/返金説明、`trio_enrollment` Webhook実装 | 初見ゲストの認証離脱抑止と満席時見込み客の取り込み | **事業・運用判断後に実装** |
| **P2** | 全体（計測基盤） | 軸6（計測の盲点） | Web流入(`userId: null`)向けの匿名セッションIDによるステップ/フィールド離脱計測（GA4イベント＋`liff-tracking` 拡張）、`/enroll`・`/swim-step`・`/trio` への計測横展開 | ボトルネック項目の定量特定と改善サイクル確立 | **事業・運用判断後に実装** |

---

## 4. 事業判断・追加設計を要する中長期施策の詳細設計

### 4.1 通常体験価格・ペア料金・キャンセル規定・予約コピーの統一設計
- **現状の乖離箇所**:
  - 通常体験料金: `/trial`（`src/app/trial/page.tsx:1174, 1210, 2199` / 改修前 `L879, 1827`）= **6,000円**、商圏LP（`personal_swim/[area]/page.tsx:681`）= **6,600円（税込）**、GA4 MP（`api/trial-booking/route.ts:751`）= **5,500円**。
  - 予約確定方式: 商圏LP（`personal_swim/[area]/page.tsx:284, 858`）= 「Webから24時間即時予約」「空き枠の確認・ご予約が可能」 vs `/trial`（`src/app/trial/page.tsx:966, 1186, 1395` / 改修前 `L787, 1059`）= 第1〜3希望リクエスト後に最大3日調整。
  - キャンセル締切: `enroll/page.tsx:38-41` (`defaultTerms`) = **前日18:00以降100%** vs `member/cancel/page.tsx:72-80` ＆ `/swim-step` = **前日12:00（正午）以降100%**。
- **設計方針**:
  1. 事業責任者にて正規の体験定価（例：6,000円または6,600円）およびペア体験時の合計料金を確定し、LP・`/trial`・`api/trial-booking`（GA4 `value`）・LINEカードテンプレートの4箇所を単一設定（`app_configs` または共有定数）から参照させる。
  2. 商圏LP側の表現を「24時間Web受付（専任コーチを手配して24時間〜3日以内に確定連絡）」へ統一し、着地後の期待ギャップを解消する。
  3. キャンセル締切時刻を「前日12:00（正午）」か「前日18:00」に統一し、`enroll/page.tsx` フォールバック文言・`app_configs`・`/member/cancel` を揃える。

### 4.2 `/trial` の段階的4項目EFO ＋ LINE後続ヒアリングモデル
- **現状**: `src/components/admin/geo-seo/CroOptimizationPanel.tsx:14-18` で「名前・メール・希望日時・年齢の4項目のみにし、詳細は申込完了後にLINEで取得」案が提示されており、`line-marketing-service.ts:1709-1715` のカゴ落ちテンプレートも「希望曜日時間帯・最寄駅の2点」での仮受付を想定している。
- **導入時の設計要件**:
  - 現行の `POST /api/trial-booking` は `leads` / `students` / `counseling_sheets` / Google Sheets マスター（T列等）に全項目を書き込む設計のため、4項目化時は **「Step1（最小入力で仮予約受付）→ サンクス画面/LINEで泳力・希望詳細を追加回答する後続フォーム（`/trial/details/[leadId]` 等）」** を設けることで、管理画面・コーチ配車フロー（`coach-matching.ts`）に必要な泳力・生年月日情報を欠損なく補完できる。

### 4.3 `/enroll` のWebハイブリッド化に向けたサーバー側認証強化と関連整合
- **現状のリスク（なぜM1でUI解放を見送ったか）**:
  - `src/actions/stripe_enrollment.ts:85-98` は `email`（`ilike`）と `phone`（`dbPhone.endsWith(formattedPhone) || formattedPhone.endsWith(dbPhone)` の部分一致）で既存生徒を特定し、一致すると**認証なしに `students.line_user_id` を引数 `lineUserId` で上書き**し、既存の `stripe_customer_id`（登録済カードや顧客情報）を Checkout に紐づける（L214-215）。
  - さらに `EnrollmentForm.tsx` は URLクエリ `?userId=` を受け入れる構造となっている。
- **安全にWebハイブリッド化するための必須設計**:
  1. **部分一致の廃止と正規化完全一致**: 電話番号は数字正規化後の完全一致のみ許可し、空文字・短桁（9桁以下）での照合を禁止する。
  2. **OTP / サインイン検証の導入**: 非LIFF（Webブラウザ）から既存会員を紐づける場合は、Supabase Auth ログイン済みセッションまたはメール/SMSワンタイムパスコード（OTP）検証を必須とし、未検証のWebリクエストによる `line_user_id` 上書きおよび `stripe_customer_id` 流用を遮断する。
  3. **`?userId=` クエリパラメータの署名化・廃止**: LIFFトークン（`liff.getIDToken()` をサーバーで LINE Verify API 検証）または署名付き一時トークンへ移行する。
  4. **ドキュメント整合**: `src/components/admin/manual/EnrollmentGuide.tsx:89` の「単発プランの場合は登録時の決済金額は0円〜」という古い記載を「年額システム管理料3,300円の即時決済＋都度後払い」へ更新する。

### 4.4 `/swim-step` の `public/swim-step*.html` CTA接続・日程DB化・残席連動
- **現状**:
  - `public/swim-step.html`（外部STUDIO iframe埋め込み用本番LP）および派生LP6ファイルは全CTAが `https://lin.ee/Va5wa9s` 直リンクであり、`/swim-step` への導線も `/go/line` 計測も通らない。また2回・4回チケットカードにはCTAボタンがない（L916-949）。
  - `src/app/swim-step/page.tsx:45-122`（改修前 `L34-111`）の `SCHEDULE_OPTIONS` は「2026-10-02〜23・城東小学校プール」がハードコードされており、DB残席数（`capacity: 3`, `src/types/swim_step.ts:102`）や過去日付・満席制御と連動していない。
  - さらに `public/swim-step.html:363` は「東京駅直結・定員4名」と記載しており、`/swim-step`（城東小学校プール・`capacity: 3`）と会場・定員表現が異なっている。
  - **【検証で判明した潜在不備】`src/actions/swim_step.ts:111` の Stripe `metadata` 500文字上限超過リスク**: `src/app/swim-step/page.tsx` の `SCHEDULE_OPTIONS` 形式で4枠（`full` 完走パック）を選択した場合、`JSON.stringify(payload.selectedSlots)` の文字数が **651〜659文字** となり、Stripe Checkout `metadata` 値の最大文字数 **500文字** を超過する（L112 の `swimmingExperience` には `.slice(0, 450)` 対策があるが、L111 の `selectedSlotsJson` には未実装）。なお、M1では契約保護境界として `src/actions/swim_step.ts` 自体は変更していない。
- **詳細設計**:
  1. 対象会場・定員表記を事業仕様に合わせて統一した上で、`public/swim-step.html` の主CTAを `/go/line?type=apply&pos=...&page=/swim-step.html` または Web即時予約 `/swim-step`（2回・4回カードにも `?plan=double` / `?plan=full` 付与）へ接続する。
  2. `swim_step_slots` テーブル（または管理画面 `/admin/swim-step` 設定）から有効な開催日程・残席数をサーバー取得し、残席0の枠は選択不可表示・過去日程は自動非表示化する。
  3. `swim-step/page.tsx` に `localStorage` 下書き保存を追加し、Stripe `cancel_url` 戻り時の入力再入力を防止する。また `/swim-step/success` で非LIFF申込者には「メール控え送信」中心の文言に切り替える。
  4. `src/actions/swim_step.ts:111` については、Webhook（`src/app/api/webhooks/stripe/route.ts:306, 352`）の通知生成に必要な最小項目（`dateLabel`, `className` 等）のみへの圧縮・メタデータ分割、または DB `bookingId` 経由参照への移行により 500文字上限超過を解消する。

### 4.5 `/trio` のゲスト価格開示・1回券ズレ解消・`WaitlistForm` 接続・Webhook実装
- **現状課題**:
  1. `trio/page.tsx:340` の1回券UI表記 `¥5,500` に対し `src/actions/stripe.ts:598` の実課金は `TRIO_TICKET_PRICE = 5000`。
  2. 未ログインのゲストに対し体験価格（`unit_amount: 5000`, `trio_matching.ts:391`）と不成立時の返金/振替ルールが画面上に非開示。
  3. `trioStatus?.isFull` 取得済みにもかかわらず `src/components/trio/WaitlistForm.tsx` が未接続。
  4. `createTrioEnrollmentSession`（`trio_onboarding.ts:90, 106`）の `STRIPE_TRIO_ENROLLMENT_PRICE_ID` 本番設定および `api/webhooks/stripe/route.ts` 内の `type === 'trio_enrollment'` 処理が未実装。
- **詳細設計**:
  - 会員1回券の正規価格を事業決定し、UIと `TRIO_TICKET_PRICE` を一致させる。
  - 未ログイン時は枠タップ前に「体験¥5,000・開催条件（2名以上成立/不成立時対応）・LINE連携メリット」をライト基調カードで提示してから `/api/auth/signin/line` へ誘導し、`trioStatus?.isFull` 時に `WaitlistForm` を描画、`trio_enrollment` Webhook を実装する。

### 4.6 `/terms`, `/privacy`, `/cancel` ルート整備と Web流入含む離脱計測基盤
- **未実装ルートの整備**:
  - `src/app/terms/page.tsx`, `src/app/privacy/page.tsx`, `src/app/cancel/page.tsx` を新設（または `/pay/trial/[lessonId]/route.ts:155` の `cancel_url` を専用再案内画面へ接続）し、商圏LPフッターおよび決済中断時の404を解消する。
  - `/enroll` の `cancel_url`（`?cancel=true`）戻り時に「決済は完了していません・お好きなプランから再開できます」案内バナーを表示する。
- **計測基盤の拡張設計**:
  - Web流入（`userId === null`）でもブラウザ `sessionStorage` に匿名セッションUUIDを発行し、`/api/liff-tracking` へ `sessionId`, `step`（`view` / `field_focus:<name>` / `confirm` / `abandon` / `submit_error`）, `formType`（`trial` / `enroll` / `swim_step` / `trio`）を送信可能にする。これにより「どのフォームのどの項目でWebユーザーが離脱したか」を実データで可視化できる。

---

## 5. KPI・検証計画 および 今回M1で実施した即時改善サマリー

### 5.1 KPI・検証計画

| 指標区分 | KPI定義 | 計測ソース（現状 / 拡張後） | 検証計画・目標評価方法 |
|---|---|---|---|
| **主CVR** | `/trial` 閲覧 → 申込完了率<br>（`trial_applied` / `trial_form_viewed`） | `line_access_logs` + `leads` + GA4 (`reserve_complete`) | M1適用前後4週間の比較。商圏LP経由（`?area=` 付与）と一般Web流入をセグメント別に計測 |
| **確認画面通過率** | 確認画面到達 → 最終送信完了率<br>（`trial_applied` / `trial_form_confirmed`） | `line_access_logs`（`trial_confirm` vs `trial_applied`） | M1での確認画面エラー時スクロール・LINE相談逃し・安心カード追加後の離脱減を確認 |
| **LINE救済遷移率** | フォーム内公式LINE相談クリック率<br>（`cta_line_click` where `pos=trial_form` / `swim_step_form`） | `GET /go/line` → GA4 MP (`cta_line_click`) | 必須日時やクラス選びで迷った離脱予備軍をLINE相談へ何件救済できたか計測 |
| **本入会・短期決済完了率** | `/enroll`・`/swim-step` のページ表示 → Stripe Checkout 完了率 | Stripe Checkout Sessions (`completed` / `expired`) | M1での単発表示矛盾修正・同意整合・`disabled` 理由ガイド後のチェックアウト遷移率・決済完了率を比較 |
| **中長期フィールド計測** | 各ステップ・主要フィールド（`kana`, `dob`, `station`, `date1`, `agreed`）離脱率 | `liff-tracking` 匿名セッション拡張（4.6実装後） | 離脱最頻項目を特定し、4.2（4項目EFO）のA/Bテスト効果測定に利用 |

※顧客データを用いたテスト・検証時は、システム安全規約に基づき **会員番号 `0035`（テスト太郎）** のみを使用すること。

### 5.2 今回M1（Iteration 1〜2）で実施した即時改善サマリー（実コード変更内容と検証結果）

M1では、決済サーバー契約（`stripe_enrollment.ts`, `swim_step.ts`, `api/trial-booking/route.ts`, `api/webhooks/stripe/route.ts`）および業務認証ポータル（`src/app/page.tsx`）を一切変更せず、以下の **5つの実装ファイルのみ** に対して非破壊のUX・バグ修正・回帰修復を実施した。

1. **`src/app/layout.tsx`**:
   - `viewport` から `maximumScale: 1` と `userScalable: false` を除去し、モバイルでのピンチズームを許可（`viewportFit: "cover"`, `interactiveWidget: "resizes-content"`, `bg-background`, `<AuthProvider>`, `<Toaster />` は完全維持）。
2. **`src/app/trial/page.tsx`**:
   - `getAreaBySlugOrId`（`src/lib/area-seo-audit`）を用い、下書き復元と同一マウント時 `useEffect` 内で `?area`/`?facility`/`?ref`/`?userId` を同期解析（`!liffId` 環境でも動作）。Iteration 2 で `localStorage` 下書き読込（破損時は `removeItem` して続行）と `URLSearchParams` 解析を独立 `try/catch` に分離し、未知 `?area=` 指定時に文字列がそのまま `station` やコンテキストバッジへ補完されないよう制御（`facilityParam` 単独時の不要な先頭括弧も解消）。
   - `liff.login({ redirectUri })` に `+ window.location.search` を追加し、ログイン遷移時のクエリ消失を解消。
   - 2箇所の `<Link href="/">` を撤去し、エリアLP経由時は `/personal_swim/${slug}`、通常Web時は `https://swim-partners.com/`、LIFF完了画面では `liff.closeWindow()` 優先＋フォールバック（`catch {` で未使用変数警告も解消）へ変更。
   - 3ステップ進捗インジケータ（`1. 入力 → 2. 確認 → 3. 完了`）、「お申し込み前の安心ポイント」カード（通常6,000円/紹介3,500円・交通費0円・現地入場料実費・今決済なし・最大3日・勧誘なし）、公式LINE事前相談導線 `/go/line?type=inquiry&pos=trial_form&page=/trial` を実装。
   - `<form noValidate>` と `<Button type="submit">` への一本化、`id="skillLevel"` 付与、`validateForm()` へ `gender`・`email` 形式・`phone` 桁数・`frequency`（「まずは体験してから決めたい」選択肢追加）を追加。Iteration 2 で `TRIAL_KANA_REGEX`（ひらがな `ゔ` 許容）および `normalizePhoneInput` / `isValidPhoneInput`（全角数字・全角ハイフン半角化、空白除去・ハイフン維持、英字混入や `+81` 等を遮断、`blur` 時正規化反映）を統一適用し、`showSecondStudent` 時の `kana2` 単独入力抜け道および `@` / 英字（ローマ字）リアルタイムエラー文言を解消。
   - 不変境界（`TRIAL_FORM_DRAFT_KEY`, `/api/liff-tracking` 4系統, `POST /api/trial-booking` ペイロード, `QUICK_SKILL_CHIPS`, `isSubmitted`, `受け付けました`）を完全維持。
3. **`src/app/enroll/page.tsx` ＆ `src/components/forms/EnrollmentForm.tsx`**:
   - `enroll/page.tsx`（L67-71）の `defaultRules` 内 `rule-no-admission-fee` を `target: "all"` → `target: "monthly"` に是正し、単発プランとの定義矛盾を解消。
   - `EnrollmentForm.tsx` で `enroll/page.tsx` から渡される全7Props（`dbPlans`, `defaultPlanId`, `isPreview`, `consentTermsJson`, `consentRulesJson`, `singleLessons`, `showSinglePrices`）を受信・型補完し、`defaultPlanId` 初期選択・DBパッケージ動的展開・`consentRulesJson` / `consentTermsJson` 動的適用を実装。
   - Iteration 2 で `safeParseConsentJson` の要素構造・`target` 型検証を強化し、`getDynamicRules` で `single` 選択時の `rule-no-admission-fee`・年会費不要/0円/無料系（`3,300円` 誤爆防止の負の後読み付き）・月謝/パッケージ専用ルール・`!r.target` 旧形式を除外したうえで `defaultSingleRules` の年額管理料・次月5日後払いルールを必ず先頭保証。さらに `activeConsentItems` でも `package`/`single` の `!item.target`・月謝専用項目・対向プラン専用IDを除外し、両プランとも必須決済同意を先頭保証。
   - 単発プランの矛盾表示を是正し、「本日お支払い額（年額一括・税込 ¥3,300 / 実質 ¥275/月相当・即時決済）」「レッスン受講分のみ後払い（次月5日決済）」および `showSinglePrices && singleLessons.length > 0` 時の標準単価一覧を描画。`isPreview` バナー＆実決済ブロック、インラインエラー＋スクロール、`disabled` 不足理由ガイドを実装（`createEnrollmentCheckoutSession(activePlan.id, userId)` 2引数契約は完全維持）。
4. **`src/app/swim-step/page.tsx`**:
   - 送信ボタン直上への `disabled` 不足条件ガイド（残り枠数・同意未チェック）、必須未入力時のインラインエラー＋該当項目・STEPへのスクロール＆フォーカス、`inputMode`/`autoComplete`/`text-base sm:text-sm` を追加。
   - Iteration 2 で `<form noValidate>` 維持のまま `handleSubmit` 冒頭に `if (isSubmitting) return;` ガードおよび `parentKana` / `childKana`（`SWIM_STEP_KANA_REGEX`）・`phone`（`normalizePhone` ＋ `/^[0-9-]+$/` ＋ 10〜11桁）・`email`（形式検証）を追加して `showFieldError(...)` へ接続し、`createSwimStepCheckoutSession` へ `.trim()` / 正規化済み値を渡すよう修正（契約・`SCHEDULE_OPTIONS`・金額は完全維持）。
   - `lineDisplayName` 初期補完時の控えめな本名確認注記、「お申し込み前の安心ポイント」カード（対象・初心者OK・少人数制・持ち物・前日正午までLINE相談可＋`/go/line?type=inquiry&pos=swim_step_form&page=/swim-step`）、STEP 4 注記の「キャンセル・日程変更のご連絡〜」整合を追加。

### 5.3 M1 Iteration 2 最終改修後のビルド・テスト検証結果（実測値）

- **`npx tsc --noEmit`**: Exit code `0`（型エラー 0件）
- **`npx eslint src/app/layout.tsx src/app/trial/page.tsx src/components/forms/EnrollmentForm.tsx src/app/swim-step/page.tsx src/app/enroll/page.tsx`**: 新規追加コードに起因するエラー/警告 **0件**（既存の `catch (error: any)`・既存未使用変数等 19件 [8 errors, 11 warnings] のみ残存。Iteration 1 で指摘された `trial/page.tsx:969`（現行 `L1010`）の `catch (_)` warning は解消済み）。※リポジトリ全体の `npm run lint` は `.vercel/` や既存テストファイル群の既知違反により Exit code `1`。
- **`npm run build`**: Exit code `0`（Next.js 16.1.1 Turbopack ビルド成功、93/93 静的ページ生成完了）
- **`npm test` (`npx tsx tests/e2e/runner.ts`)**: Exit code `0`、**86 / 86 PASS**
- **`npx tsx scripts/test_e2e_seo_funnel.ts`**: **39 / 41 PASS**（対象 `R2-01`〜`R2-06`・`R3-04`〜`R3-06`・`Tier 2`〜`Tier 4` 全項目 PASS。`R3-01`〜`R3-02` のみ変更禁止境界である `src/app/page.tsx` が認証ポータル仕様である既存の仕様差異により FAIL）
- **境界値隔離プローブ検証（`EnrollmentForm` 単発ルール/旧形式JSON防御、`swim-step` メール/電話/カナ検証、`trial` 下書き破損/未知`?area=`/電話正規化/`ゔ`/`kana2`）**: **全ケース PASS**
