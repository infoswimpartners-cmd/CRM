import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendDirectLineChatMessage } from '@/lib/line-chat-service';
import { buildLineChatAppUrl } from '@/lib/line-channel-store';
import {
    getSavedReplyDraftRecord,
    updateSavedReplyDraftStatus,
} from '@/lib/line-auto-reply-service';
import { verifyLineReplyDraftApprovalToken } from '@/lib/line-reply-draft-token';

function escapeHtml(input: string): string {
    return (input || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function renderPage(title: string, bodyHtml: string): NextResponse {
    const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow">
  <title>${escapeHtml(title)} - Swim Partners</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px 14px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      min-height: 100vh;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: #ffffff;
      border-radius: 16px;
      border: 1px solid #e2e8f0;
      box-shadow: 0 8px 28px rgba(15, 23, 42, 0.08);
      padding: 24px 20px;
    }
    .badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 10px;
    }
    .badge-ok { background: #dcfce7; color: #166534; }
    .badge-info { background: #e0f2fe; color: #075985; }
    .badge-warn { background: #fef3c7; color: #92400e; }
    .badge-err { background: #fee2e2; color: #991b1b; }
    h1 { font-size: 18px; margin: 0 0 8px; line-height: 1.4; }
    p { font-size: 13px; color: #475569; margin: 0 0 14px; line-height: 1.6; }
    .box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 16px;
      font-size: 13px;
      line-height: 1.6;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .label {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 6px;
    }
    textarea {
      width: 100%;
      min-height: 180px;
      padding: 12px;
      border-radius: 12px;
      border: 1px solid #cbd5e1;
      font-size: 15px;
      line-height: 1.6;
      font-family: inherit;
      resize: vertical;
      margin-bottom: 16px;
      color: #0f172a;
    }
    textarea:focus {
      outline: none;
      border-color: #06c755;
      box-shadow: 0 0 0 3px rgba(6, 199, 85, 0.15);
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    button, a.btn {
      display: inline-flex;
      justify-content: center;
      align-items: center;
      width: 100%;
      min-height: 46px;
      padding: 12px 16px;
      border-radius: 12px;
      font-size: 14px;
      font-weight: 700;
      text-decoration: none;
      border: none;
      cursor: pointer;
    }
    button:disabled { opacity: 0.6; cursor: not-allowed; }
    .btn-send { background: #06c755; color: #ffffff; }
    .btn-send:hover { background: #05b34c; }
    .btn-dismiss { background: #ffffff; color: #b91c1c; border: 1px solid #fecaca; }
    .btn-dismiss:hover { background: #fef2f2; }
    .btn-chat { background: #f1f5f9; color: #0f172a; border: 1px solid #e2e8f0; }
    .btn-chat:hover { background: #e2e8f0; }
  </style>
</head>
<body>
  <main class="card">${bodyHtml}</main>
  <script>
    const form = document.getElementById('reply-draft-form');
    if (form) {
      form.addEventListener('submit', function () {
        const buttons = form.querySelectorAll('button');
        buttons.forEach(function (b) { b.disabled = true; });
      });
    }
  </script>
</body>
</html>`;

    return new NextResponse(html, {
        status: 200,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, max-age=0',
        },
    });
}

function renderStatusHtml(params: {
    badgeClass: string;
    badgeText: string;
    title: string;
    message: string;
    previewText?: string;
    chatUrl?: string;
}): string {
    return `
      <span class="badge ${params.badgeClass}">${escapeHtml(params.badgeText)}</span>
      <h1>${escapeHtml(params.title)}</h1>
      <p>${escapeHtml(params.message)}</p>
      ${params.previewText ? `<div class="label">内容</div><div class="box">${escapeHtml(params.previewText)}</div>` : ''}
      <div class="actions">
        ${params.chatUrl ? `<a class="btn btn-chat" href="${escapeHtml(params.chatUrl)}">💬 専用LINEチャットを開く</a>` : ''}
      </div>
    `;
}

/**
 * GET: 承認・編集・破棄の確認画面を表示するのみ（クローラー先読みでの誤送信防止のため絶対にLINE送信しない）
 */
export async function GET(request: NextRequest) {
    const token = request.nextUrl.searchParams.get('t') || '';
    const mode = request.nextUrl.searchParams.get('mode') === 'dismiss' ? 'dismiss' : 'approve';

    const verified = verifyLineReplyDraftApprovalToken(token);
    if (!verified.valid) {
        const msg =
            verified.reason === 'expired'
                ? 'この承認リンクは有効期限（72時間）を過ぎています。専用LINEチャット画面から直接ご対応ください。'
                : '承認リンクが無効です。専用LINEチャット画面から直接ご対応ください。';
        return renderPage(
            'リンク無効',
            renderStatusHtml({
                badgeClass: 'badge-err',
                badgeText: 'エラー',
                title: verified.reason === 'expired' ? '承認リンクの期限切れ' : '無効な承認リンク',
                message: msg,
                chatUrl: buildLineChatAppUrl({ channel: 'official' }),
            })
        );
    }

    const record = await getSavedReplyDraftRecord(verified.lineUserId);
    const chatUrl = buildLineChatAppUrl({ channel: 'official', user: verified.lineUserId });

    if (!record || record.draftId !== verified.draftId) {
        return renderPage(
            '下書きなし',
            renderStatusHtml({
                badgeClass: 'badge-info',
                badgeText: '更新済み',
                title: '新しい下書きに更新されています',
                message:
                    'このメッセージに対する下書きは、既に削除されたか新しい返信案に差し替えられています。専用LINEチャット画面から最新状況をご確認ください。',
                chatUrl,
            })
        );
    }

    if (record.status === 'approved') {
        return renderPage(
            '送信済み',
            renderStatusHtml({
                badgeClass: 'badge-ok',
                badgeText: '送信済み',
                title: 'すでに承認・送信済みです',
                message: '二重送信は行われませんでした。',
                previewText: record.draftText,
                chatUrl,
            })
        );
    }

    if (record.status === 'dismissed') {
        return renderPage(
            '破棄済み',
            renderStatusHtml({
                badgeClass: 'badge-warn',
                badgeText: '破棄済み',
                title: 'この下書きはすでに破棄されています',
                message: '別の返信を送る場合は、専用LINEチャット画面から操作してください。',
                chatUrl,
            })
        );
    }

    if (record.status === 'sending') {
        return renderPage(
            '送信処理中',
            renderStatusHtml({
                badgeClass: 'badge-info',
                badgeText: '処理中',
                title: '現在LINEへ送信処理中です',
                message: 'しばらく待ってから画面を再読み込みするか、専用LINEチャットで履歴をご確認ください。',
                chatUrl,
            })
        );
    }

    const customerName = record.customerName?.trim() || 'お客様';
    const sourceBadge = record.wasAiGenerated ? 'AI作成の下書き' : '標準テンプレート案';

    const bodyHtml = `
      <span class="badge ${mode === 'dismiss' ? 'badge-warn' : 'badge-info'}">${escapeHtml(sourceBadge)} ｜ 未送信</span>
      <h1>${mode === 'dismiss' ? '返信下書きの破棄確認' : `${escapeHtml(customerName)} 様への返信承認`}</h1>
      <p>${
          mode === 'dismiss'
              ? 'この返信下書きを破棄しますか？（お客様へのLINE送信は行われません）'
              : '内容を確認・必要に応じて修正のうえ、「承認してLINEへ送信する」を押してください。'
      }</p>

      <span class="label">お客様の受信メッセージ</span>
      <div class="box">${escapeHtml(record.triggerMessageText)}</div>

      <form id="reply-draft-form" method="POST" action="/api/line/reply-draft/approve">
        <input type="hidden" name="t" value="${escapeHtml(token)}">
        <label class="label" for="draft-message-text">送信するLINE返信本文（編集可）</label>
        <textarea id="draft-message-text" name="messageText" required>${escapeHtml(record.draftText)}</textarea>
        <div class="actions">
          ${
              mode === 'dismiss'
                  ? `<button type="submit" name="action" value="dismiss" class="btn-dismiss">🗑️ この下書きを破棄する</button>
                     <button type="submit" name="action" value="approve" class="btn-send">✅ 破棄せず承認してLINEへ送信する</button>`
                  : `<button type="submit" name="action" value="approve" class="btn-send">✅ 承認してLINEへ送信する</button>
                     <button type="submit" name="action" value="dismiss" class="btn-dismiss">🗑️ この下書きを破棄する</button>`
          }
          <a class="btn btn-chat" href="${escapeHtml(chatUrl)}">💬 専用LINEチャットで詳細確認</a>
        </div>
      </form>
    `;

    return renderPage('返信下書きの確認', bodyHtml);
}

/**
 * POST: 明示的なフォーム送信時のみLINE送信または破棄を実行する
 */
export async function POST(request: NextRequest) {
    let token = '';
    let action = 'approve';
    let messageText = '';

    try {
        const formData = await request.formData();
        token = String(formData.get('t') || '');
        action = String(formData.get('action') || 'approve');
        messageText = String(formData.get('messageText') || '').trim();
    } catch {
        return renderPage(
            '入力エラー',
            renderStatusHtml({
                badgeClass: 'badge-err',
                badgeText: 'エラー',
                title: 'リクエストの読み取りに失敗しました',
                message: 'もう一度Google Chatのボタンから開き直してください。',
            })
        );
    }

    const verified = verifyLineReplyDraftApprovalToken(token);
    if (!verified.valid) {
        return renderPage(
            'リンク無効',
            renderStatusHtml({
                badgeClass: 'badge-err',
                badgeText: 'エラー',
                title: verified.reason === 'expired' ? '承認リンクの期限切れ' : '無効な承認リンク',
                message: '専用LINEチャット画面から直接ご対応ください。',
                chatUrl: buildLineChatAppUrl({ channel: 'official' }),
            })
        );
    }

    const chatUrl = buildLineChatAppUrl({ channel: 'official', user: verified.lineUserId });
    const record = await getSavedReplyDraftRecord(verified.lineUserId);

    if (!record || record.draftId !== verified.draftId) {
        return renderPage(
            '下書きなし',
            renderStatusHtml({
                badgeClass: 'badge-info',
                badgeText: '更新済み',
                title: '新しい下書きに更新されています',
                message: '二重送信・古い返信の誤送信を防ぐため処理を中止しました。',
                chatUrl,
            })
        );
    }

    if (record.status === 'approved') {
        return renderPage(
            '送信済み',
            renderStatusHtml({
                badgeClass: 'badge-ok',
                badgeText: '送信済み',
                title: 'すでに承認・送信済みです',
                message: '二重送信は行われませんでした。',
                previewText: record.draftText,
                chatUrl,
            })
        );
    }

    if (record.status === 'dismissed') {
        return renderPage(
            '破棄済み',
            renderStatusHtml({
                badgeClass: 'badge-warn',
                badgeText: '破棄済み',
                title: 'この下書きはすでに破棄されています',
                message: '送信は行われませんでした。',
                chatUrl,
            })
        );
    }

    if (record.status === 'sending') {
        return renderPage(
            '送信処理中',
            renderStatusHtml({
                badgeClass: 'badge-info',
                badgeText: '処理中',
                title: '現在送信処理中です',
                message: '二重送信を防ぐため待機してください。',
                chatUrl,
            })
        );
    }

    if (action === 'dismiss') {
        await updateSavedReplyDraftStatus(verified.lineUserId, 'dismissed');
        return renderPage(
            '破棄完了',
            renderStatusHtml({
                badgeClass: 'badge-warn',
                badgeText: '破棄完了',
                title: '返信下書きを破棄しました',
                message: 'お客様へのLINE送信は行われていません。',
                chatUrl,
            })
        );
    }

    const finalMessage = messageText || record.draftText;
    if (!finalMessage.trim()) {
        return renderPage(
            '入力エラー',
            renderStatusHtml({
                badgeClass: 'badge-err',
                badgeText: 'エラー',
                title: '送信メッセージが空です',
                message: '本文を入力してから送信してください。',
                chatUrl,
            })
        );
    }

    // 二重送信防止のため sending 状態へロック
    await updateSavedReplyDraftStatus(verified.lineUserId, 'sending', {
        finalText: finalMessage,
    });

    try {
        const supabase = createAdminClient();
        const { data: student } = await supabase
            .from('students')
            .select('id, student_number, full_name')
            .eq('line_user_id', verified.lineUserId)
            .maybeSingle();

        const sendRes = await sendDirectLineChatMessage({
            lineUserId: verified.lineUserId,
            studentId: student?.id || null,
            studentNumber: student?.student_number || null,
            studentName: student?.full_name || record.customerName || 'お客様',
            rawMessage: finalMessage,
            skipClearReplyDraft: true,
        });

        if (!sendRes.success) {
            await updateSavedReplyDraftStatus(verified.lineUserId, 'ready');
            return renderPage(
                '送信失敗',
                renderStatusHtml({
                    badgeClass: 'badge-err',
                    badgeText: '送信失敗',
                    title: 'LINE送信に失敗しました',
                    message:
                        sendRes.error ||
                        '時間をおいて再試行するか、専用LINEチャット画面から送信してください。',
                    previewText: finalMessage,
                    chatUrl,
                })
            );
        }

        await updateSavedReplyDraftStatus(verified.lineUserId, 'approved', {
            approvedAt: new Date().toISOString(),
            sentMessageId: sendRes.messageId || null,
            finalText: finalMessage,
        });

        return renderPage(
            '送信完了',
            renderStatusHtml({
                badgeClass: 'badge-ok',
                badgeText: '承認・送信完了',
                title: `${student?.full_name || record.customerName || 'お客様'} 様へLINE送信しました`,
                message:
                    '公式LINEへメッセージが送信され、個別トーク履歴へ記録されました。',
                previewText: finalMessage,
                chatUrl,
            })
        );
    } catch (err: unknown) {
        await updateSavedReplyDraftStatus(verified.lineUserId, 'ready');
        return renderPage(
            '送信エラー',
            renderStatusHtml({
                badgeClass: 'badge-err',
                badgeText: 'エラー',
                title: '送信中にエラーが発生しました',
                message: err instanceof Error ? err.message : '予期せぬエラーが発生しました。',
                chatUrl,
            })
        );
    }
}
