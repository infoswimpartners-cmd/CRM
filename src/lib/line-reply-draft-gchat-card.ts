/**
 * 公式LINEメッセージ受信時 Google Chat 通知用 Card v2 ビルダー
 *
 * 受信メッセージとAI作成の返信下書きを1枚のカードへ併記し、
 * 承認（確認・編集フォーム経由POST送信）／チャット画面／破棄のボタンを提供します。
 */

import type { SavedLineReplyDraft } from '@/types/line-auto-reply';

export interface OfficialLineInquiryGChatCardParams {
    customerName: string;
    lineUserId: string;
    messageText: string;
    detectedAtJst?: string;
    statusNote?: string;
    chatUrl: string;
    draft?: SavedLineReplyDraft | null;
    approveUrl?: string | null;
    dismissUrl?: string | null;
}

function escapeCardHtml(input: string): string {
    return input
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatCardText(input: string, maxLength = 1200): string {
    const trimmed = (input || '').trim();
    const clipped = trimmed.length > maxLength ? `${trimmed.slice(0, maxLength)}…` : trimmed;
    return escapeCardHtml(clipped).replace(/\r?\n/g, '<br>');
}

/**
 * 公式LINE受信＋AI返信下書き併記の Google Chat Card v2 を構築する（純粋関数）
 */
export function buildOfficialLineInquiryGChatCard(
    params: OfficialLineInquiryGChatCardParams
): Record<string, unknown>[] {
    const customerName = (params.customerName || '').trim() || '公式LINEユーザー';
    const detectedAt =
        params.detectedAtJst?.trim() ||
        new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
    const statusNote =
        params.statusNote?.trim() ||
        '自動ステップ配信を停止し、ステータスを「問い合わせ・相談中」に更新しました。';

    const sections: Record<string, unknown>[] = [
        {
            header: '受信メッセージ',
            widgets: [
                {
                    textParagraph: {
                        text: `<b>「${formatCardText(params.messageText, 800)}」</b>`,
                    },
                },
                {
                    decoratedText: {
                        topLabel: 'LINE ID',
                        text: escapeCardHtml(params.lineUserId),
                        wrapText: true,
                    },
                },
                {
                    decoratedText: {
                        topLabel: '対応状況',
                        text: escapeCardHtml(statusNote),
                        wrapText: true,
                    },
                },
            ],
        },
    ];

    if (params.draft && params.draft.draftText?.trim()) {
        const draftLabel = params.draft.wasAiGenerated
            ? 'AI作成の下書き（未送信・承認待ち）'
            : '標準テンプレート案（未送信・承認待ち）';
        sections.push({
            header: '✨ AI作成の返信下書き（承認するまで送信されません）',
            widgets: [
                {
                    decoratedText: {
                        topLabel: draftLabel,
                        text: escapeCardHtml(params.draft.summary || '返信案を作成しました'),
                        wrapText: true,
                    },
                },
                {
                    textParagraph: {
                        text: formatCardText(params.draft.draftText, 1200),
                    },
                },
            ],
        });
    }

    const buttons: Record<string, unknown>[] = [];
    if (params.draft && params.approveUrl) {
        buttons.push({
            text: '✅ 承認してLINE送信',
            onClick: {
                openLink: {
                    url: params.approveUrl,
                },
            },
        });
    }
    buttons.push({
        text: params.draft ? '💬 チャットで編集・返信' : '💬 専用LINEチャットを開く',
        onClick: {
            openLink: {
                url: params.chatUrl,
            },
        },
    });
    if (params.draft && params.dismissUrl) {
        buttons.push({
            text: '🗑️ 下書きを破棄',
            onClick: {
                openLink: {
                    url: params.dismissUrl,
                },
            },
        });
    }

    sections.push({
        widgets: [
            {
                buttonList: {
                    buttons,
                },
            },
        ],
    });

    const cardIdSeed = params.draft?.draftId || `${params.lineUserId}-${Date.now()}`;
    return [
        {
            cardId: `official-line-inquiry-${cardIdSeed}`,
            card: {
                header: {
                    title: '💬 公式LINE メッセージ受信',
                    subtitle: `${customerName} 様 ｜ ${detectedAt}`,
                },
                sections,
            },
        },
    ];
}
