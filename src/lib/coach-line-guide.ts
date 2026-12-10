/**
 * コーチ向け「公式LINE 管理者招待・初期設定ガイド」共通データ＆テンプレート生成ユーティリティ
 * オンボーディング画面・コーチマニュアル・事務局案内文テンプレートで共通利用する。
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
            'いいえ、ご自身での開設は不要です。コーチ専用の公式LINEアカウントはすでに本部で作成済みのため、お送りした招待URLから「管理者として参加（承認）」するだけで利用を開始できます。',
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
            '管理者招待URLはセキュリティ上、発行から24時間・1回のみ有効です。期限切れやエラーが出た場合はご自身で新規アカウントを作成せず、事務局（Google Chatまたはメール）まで再発行をご依頼ください。',
    },
] as const

export interface CoachInviteMessageParams {
    coachName?: string
    lineInviteUrl?: string
}

/**
 * 公式LINE管理者招待URLのみを個別案内する際のメッセージを生成（手順・個人LINE非連携ガイド付き）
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

お世話になっております。Swim Partners 事務局でございます。
お客様とのやり取りに使用するコーチ専用のLINE公式アカウント「${accountLabel}」を作成いたしました。

※公式アカウント自体は本部で作成済みですので、ご自身で新しく公式アカウント（ページ）を開設いただく必要はございません。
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

※もし招待URLの有効期限（24時間）が切れてしまった場合は、ご自身で新規アカウントを作成せず、すぐに事務局まで再発行をお知らせください。

よろしくお願いいたします。

--------------------------------------------------
Swim Partners 運営事務局
Email: support@swim-partners.com
--------------------------------------------------`
}

/**
 * 採用・契約締結〜初期設定（全6ステップ）の初回フル案内文を生成
 */
export function buildCoachOnboardingFullMessage({
    coachName,
    lineInviteUrl,
}: CoachInviteMessageParams): string {
    const trimmedName = coachName?.trim()
    const targetName = trimmedName ? `${trimmedName} コーチ` : '〇〇 コーチ'
    const targetLineUrl = lineInviteUrl?.trim()
        ? lineInviteUrl.trim()
        : 'https://manager.line.biz/invitation/xxxxxx（※発行したURLを貼り付け、またはSPポータルSTEP 4に別途登録）'

    return `【重要】Swim Partners 業務委託契約締結および初期設定（オンボーディング）のお願い

${targetName}

お世話になっております。Swim Partners 事務局でございます。
先日はお忙しい中、面談のお時間をいただき誠にありがとうございました。

選考の結果、ぜひ ${targetName} に Swim Partners のパートナーコーチとしてご参画いただきたく存じます。
つきましては、レッスン稼働に向けた「業務委託契約の締結」および「初期設定」のお手続きをお願いいたします。

本システム（SPポータル）上で、画面の案内に沿って約10〜15分程度でお手続きが完了いたします。
以下の手順に沿ってご対応をお願い申し上げます。

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ 初期設定・契約手続きの流れ（全6ステップ）
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

【お手続き用URL（SPポータル）】
https://manager.swim-partners.com/coach/onboarding
（※ログイン後、自動的に設定画面が表示されます）

▼ STEP 1: プロフィール登録
・氏名・ご連絡先・顔写真・基本活動エリアをご登録ください。

▼ STEP 2: 契約書・覚書・NDAの確認と電子同意
・「業務委託基本契約書」「報酬に関する覚書」「秘密保持契約書（NDA）」をご確認の上、ご署名（氏名・現住所のご入力）と同意をお願いいたします。

▼ STEP 3: 報酬振込先口座・源泉徴収登録
・毎月のレッスン報酬をお支払いする銀行口座情報と源泉徴収区分をご登録ください。

▼ STEP 4: お客様連絡用「公式LINE」の管理者承認
・専用公式アカウント自体はすでに本部で作成済みのため、ご自身で新しく公式アカウントを開設する必要はありません。
・SPポータルSTEP 4に表示されるボタン（または下記招待URL）から「管理者として参加（承認）」を行ってください。

【公式LINE 管理者招待URL（※発行から24時間有効）】
${targetLineUrl}

※個人LINEに紐付けたくない場合も安心です：
招待URLを開いた画面で「アカウントを作成」→「ビジネスアカウント（メールアドレスで登録）」を選べば、個人LINEを一切使わずメールアドレスのみで管理できます。（なお、個人LINEでログインした場合も認証専用であり、お客様に個人アカウントの情報が見えることは一切ありません）

※事前にお使いのスマホへ管理アプリ「LINE Official Account」のダウンロードをお願いいたします（普段のLINEとは別アプリです）。
・iPhone (App Store): ${LINE_OA_APP_IOS_URL}
・Android (Google Play): ${LINE_OA_APP_ANDROID_URL}

▼ STEP 5: 本部連絡用「Google Chat」スペース参加
・初期設定画面にて、Googleチャットで使用するGoogleアカウント（Gmailアドレス）をご入力いただきます。
・事前にスマートフォンアプリ「Google Chat」のダウンロードおよびログインをお願いいたします。
・本部にてスペースリンクを設定後、SPポータルSTEP 5のボタンよりスペースへご参加ください。

▼ STEP 6: 稼働可能日時の登録・セットアップ完了
・指導可能な曜日・時間帯・エリアをご登録いただくと初期設定が完了し、すべてのポータル機能が利用可能になります。

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

お手続きの途中でご不明な点やご質問（招待URLの期限切れ等）がございましたら、お気軽に事務局までご連絡ください。
${targetName} と一緒にレッスンをお届けできることを、スタッフ一同楽しみにしております。

何卒よろしくお願い申し上げます。

--------------------------------------------------
Swim Partners 運営事務局
Email: support@swim-partners.com
--------------------------------------------------`
}
