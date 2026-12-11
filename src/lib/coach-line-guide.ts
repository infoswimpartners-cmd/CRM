/**
 * コーチ向け「公式LINE 管理者招待・初期設定ガイド」共通データ＆テンプレート生成ユーティリティ
 * オンボーディング画面・コーチマニュアル・案内文テンプレートで共通利用する。
 * 文面はすべてスイムパートナーズ代表 新吉航大の本人の口調（一人称）で統一する。
 */

/** LINE Official Account 管理アプリ（iOS App Store 正しいURL） */
export const LINE_OA_APP_IOS_URL = 'https://apps.apple.com/jp/app/line-official-account/id1450599059'

/** LINE Official Account 管理アプリ（Android Google Play 正しいURL） */
export const LINE_OA_APP_ANDROID_URL = 'https://play.google.com/store/apps/details?id=com.linecorp.lineoa'

/** LINE公式アカウント管理者招待URLの標準プレースホルダー */
export const LINE_ADMIN_INVITE_URL_PLACEHOLDER = 'https://manager.line.biz/invitation/...'

export interface CoachLineFaqItem {
    id: string
    question: string
    answer: string
}

/**
 * 新規コーチからよくある公式LINE関連の質問（FAQ）
 */
export const COACH_LINE_FAQ_ITEMS: readonly CoachLineFaqItem[] = [
    {
        id: 'no-new-account',
        question: '自分で新しく公式LINEアカウント（ページ）を開設する必要がありますか？',
        answer:
            'いいえ、ご自身での開設は不要です。コーチ専用の公式LINEアカウントはすでにこちらで作成済みのため、お送りした招待URLから「管理者として参加（承認）」するだけで利用を開始できます。',
    },
    {
        id: 'no-personal-line',
        question: '現在の個人LINEアカウントには紐付けたくないのですが、可能ですか？',
        answer:
            'はい、可能です。招待URLを開いた画面で「アカウントを作成」→「ビジネスアカウント（メールアドレスで登録）」を選択すると、個人LINEを一切使わずにメールアドレスとパスワードのみでアカウント管理ができます（※管理画面からのテスト配信など一部機能は個人LINE未連携だと使用できませんが、お客様との1対1チャット連絡には一切支障ありません）。',
    },
    {
        id: 'privacy-with-personal-line',
        question: '普段の個人LINEでログインした場合、お客様に個人アカウントが見えたりトークが混ざったりしませんか？',
        answer:
            'いいえ、お客様に個人LINEの情報（名前・アイコン・ID等）が表示されることは一切なく、プライベートのトークと混ざることもありません。個人LINEはあくまで管理画面に入るための「ログインの鍵」として使われ、やり取りはすべて専用アプリ「LINE Official Account」上で行われます。',
    },
    {
        id: 'which-app',
        question: 'どのアプリをダウンロードすればいいですか？',
        answer:
            '普段お使いの「LINE」アプリとは別の、公式管理アプリ「LINE Official Account」をダウンロードしてください。招待URLで管理者承認を完了させたあと、承認時に使ったID（ビジネスアカウントのメール、または個人LINE）でアプリにログインすると、専用公式アカウントが自動的に表示されます。',
    },
    {
        id: 'expired-url',
        question: '招待URLを開いたらエラーになった／24時間過ぎてしまった場合はどうすればいいですか？',
        answer:
            '管理者招待URLはセキュリティ上、発行から24時間・1回のみ有効です。期限切れやエラーが出た場合はご自身で新規アカウントを作成せず、新吉（Google Chatまたは info@swim-partners.com）まで再発行をお知らせください。',
    },
] as const

export interface CoachInviteMessageParams {
    coachName?: string
    lineInviteUrl?: string
}

/**
 * 採用決定時の SPポータルアカウント招待メール本文（新吉本人の口調）
 */
export function buildCoachAccountInviteEmailText({
    coachName,
    inviteUrl,
}: {
    coachName?: string
    inviteUrl: string
}): string {
    const trimmedName = coachName?.trim()
    const targetName = trimmedName ? `${trimmedName} さん` : 'コーチ'

    return `${targetName}

スイムパートナーズの新吉です。
このたびはパートナーコーチとしてご参画いただき、誠にありがとうございます！

コーチ専用システム（SPポータル）のアカウントをご用意いたしました。
以下のリンクからパスワードを設定し、初期設定（オンボーディング）へお進みください。

■ パスワード設定URL（24時間有効）
${inviteUrl}

※パスワード設定後、そのまま画面の案内に沿って
「プロフィール・Google Chat用Gmail → 契約書3通 → 振込口座 → 稼働可能日時」まで
約5〜10分で一気に進めることができます。

もしリンクの有効期限が切れてしまった場合やご不明点があれば、
いつでもこのメール（info@swim-partners.com）までご連絡ください！

--------------------------------------------------
スイムパートナーズ 代表 新吉航大
Email: info@swim-partners.com
--------------------------------------------------`
}

/**
 * 公式LINE管理者招待URLのみを個別案内する際のメッセージを生成（新吉本人の口調・手順・個人LINE非連携ガイド付き）
 */
export function buildCoachLineOnlyInviteMessage({
    coachName,
    lineInviteUrl,
}: CoachInviteMessageParams): string {
    const trimmedName = coachName?.trim()
    const targetName = trimmedName ? `${trimmedName} コーチ` : '〇〇 コーチ'
    const accountLabel = trimmedName ? `${trimmedName}コーチ（スイムパートナーズ）` : 'コーチ専用（スイムパートナーズ）'
    const targetLineUrl = lineInviteUrl?.trim()
        ? lineInviteUrl.trim()
        : 'https://manager.line.biz/invitation/xxxxxx（※発行したURLを貼り付け）'

    return `${targetName}

スイムパートナーズの新吉です。
お客様とのやり取りに使用する、専用のLINE公式アカウント「${accountLabel}」を作成いたしました！

※公式アカウント自体はすでにこちらで作成済みですので、ご自身で新しく公式アカウント（ページ）を開設いただく必要はございません。
以下の手順に沿って「管理者としての参加（承認）」をお願いいたします。

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ 管理者招待URL（発行から24時間・1回のみ有効）
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${targetLineUrl}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ 設定手順（3ステップ）
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
① 管理アプリ「LINE Official Account」をダウンロード
（普段お使いのLINEとは別の公式管理アプリです）
・iPhone (App Store): ${LINE_OA_APP_IOS_URL}
・Android (Google Play): ${LINE_OA_APP_ANDROID_URL}

② 上記の招待URLをブラウザ（Safari / Chrome等）で開き、ログインして「承認」を押す
ログイン方法は以下のどちらでもお選びいただけます。

【方法A：個人LINEと紐付けずに使いたい場合】
1. ログイン画面下の「アカウントを作成」をタップ
2. 「ビジネスアカウントで登録（メールアドレスで登録）」を選択
3. 任意のメールアドレス・パスワードを登録し、そのまま招待を「承認」
→ 個人LINEを一切使わずに管理できます。

【方法B：手軽にかんたんログインしたい場合】
・「LINEアカウントでログイン」から普段のLINEで認証して「承認」
→ 認証の鍵として使うだけで、お客様に個人LINEの名前やアイコン・IDが見えたり、トークが混ざったりすることは一切ありません。

③ ①でダウンロードした「LINE Official Account」アプリを開く
手順②で承認に使ったアカウント（方法Aのメールアドレス、または方法BのLINEログイン）でログインすると、自動的に「${accountLabel}」が表示され、お客様とのやり取りができるようになります。

承認が終わりましたら、SPポータル（https://manager.swim-partners.com/coach/onboarding）の最終ステップで「承認完了」のチェックを入れて完了してください！
もし招待URLの有効期限（24時間）が切れてしまった場合は、ご自身で新規アカウントを作成せず、すぐにこのチャットまたはメールでお知らせください。

よろしくお願いいたします！

--------------------------------------------------
スイムパートナーズ 代表 新吉航大
Email: info@swim-partners.com
--------------------------------------------------`
}

/**
 * 採用・契約締結〜初期設定（新6ステップ順）の初回フル案内文を生成（新吉本人の口調）
 */
export function buildCoachOnboardingFullMessage({
    coachName,
    lineInviteUrl,
}: CoachInviteMessageParams): string {
    const trimmedName = coachName?.trim()
    const targetName = trimmedName ? `${trimmedName} コーチ` : '〇〇 コーチ'
    const targetLineUrl = lineInviteUrl?.trim()
        ? lineInviteUrl.trim()
        : 'https://manager.line.biz/invitation/xxxxxx（※発行したURLを貼り付け、または準備完了後に自動でお送りします）'

    return `【重要】スイムパートナーズ 業務委託契約締結および初期設定のお願い

${targetName}

スイムパートナーズの新吉です。
先日はお忙しい中、面談のお時間をいただき誠にありがとうございました！

ぜひ ${targetName} にパートナーコーチとしてご参画いただきたく、
レッスン稼働に向けた「業務委託契約の締結」および「初期設定」のお手続きをお願いいたします。

SPポータル上で画面の案内に沿って進めるだけで、最初の入力は待ち時間なしで約10分で完了します。

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ 初期設定・契約手続きの流れ（全6ステップ）
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

【お手続き用URL（SPポータル）】
https://manager.swim-partners.com/coach/onboarding
（※ログイン後、自動的に設定画面が表示されます）

▼ STEP 1: プロフィール ＆ Google Chat用Gmailの登録
・氏名・ご連絡先・顔写真・基本活動エリアをご登録ください。
・Google Chatの招待に使うGmailアドレスもここで確認・登録いただきます。

▼ STEP 2: 契約書・覚書・NDAの確認と電子同意
・「業務委託基本契約書」「報酬に関する覚書」「秘密保持契約書（NDA）」をご確認の上、ご署名（氏名・現住所のご入力）と同意をお願いいたします。

▼ STEP 3: 報酬振込先口座・源泉徴収登録
・毎月のレッスン報酬をお支払いする銀行口座情報と源泉徴収区分をご登録ください。

▼ STEP 4: 稼働可能日時の登録
・指導可能な曜日・時間帯・エリアをご登録ください。
（※ここまで止まらず一気に進められます！保存するとGoogle Chatスペースの準備が自動で進みます）

▼ STEP 5: 「Google Chat」2つのスペースへ参加
・事前にスマホアプリ「Google Chat」のダウンロードをお願いいたします。
・以下の2つのスペースに参加し、通知を「すべて」にして「参加しました」と返信してください。
  ① あなた専用の連絡スペース（SPポータルSTEP 5のボタンから参加）
  ② 【全体】業務連絡スペース（https://chat.google.com/room/AAQApUyscrc）

▼ STEP 6: お客様連絡用「公式LINE」の管理者承認
・専用公式アカウント自体はすでにこちらで作成済みのため、ご自身で新しく公式アカウントを開設する必要はありません。
・SPポータルSTEP 6に表示されるボタン（または下記招待URL）から「管理者として参加（承認）」を行ってください。

【公式LINE 管理者招待URL（※発行から24時間有効）】
${targetLineUrl}

※個人LINEに紐付けたくない場合も安心です：
招待URLを開いた画面で「アカウントを作成」→「ビジネスアカウント（メールアドレスで登録）」を選べば、個人LINEを一切使わずメールアドレスのみで管理できます。（なお、個人LINEでログインした場合も認証専用であり、お客様に個人アカウントの情報が見えることは一切ありません）

※事前にお使いのスマホへ管理アプリ「LINE Official Account」のダウンロードをお願いいたします（普段のLINEとは別アプリです）。
・iPhone (App Store): ${LINE_OA_APP_IOS_URL}
・Android (Google Play): ${LINE_OA_APP_ANDROID_URL}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

お手続きの途中でご不明な点やご質問（招待URLの期限切れ等）がございましたら、いつでもお気軽にご連絡ください。
${targetName} と一緒にレッスンをお届けできることを楽しみにしております！

よろしくお願いいたします。

--------------------------------------------------
スイムパートナーズ 代表 新吉航大
Email: info@swim-partners.com
--------------------------------------------------`
}
