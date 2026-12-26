'use client';

/**
 * LINE キーワード自動返信管理 & AI自動作成タブ
 *
 * 1. マスターON/OFF・静穏時間・既定クールダウン管理
 * 2. AI自動返信ルールビルダー（自然言語指示→キーワード＋返信文を自動生成）＋ よくある質問4種一括下書き作成
 * 3. ライブ・シミュレーター（実送信なしで一致ルール＆置換後返信を確認）
 * 4. ルール一覧・編集モーダル・0035テスト太郎宛て実送信テスト
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
    Bot,
    CheckCircle2,
    Clock,
    FileEdit,
    Loader2,
    Play,
    Plus,
    Send,
    ShieldCheck,
    Sparkles,
    Trash2,
    Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    aiGenerateAutoReplyRuleAction,
    aiGeneratePresetAutoReplyRulesAction,
    deleteLineAutoReplyRuleAction,
    getLineAutoReplyConfigAction,
    saveLineAutoReplySettingsAction,
    simulateAutoReplyMatchAction,
    testSendAutoReplyRuleAction,
    toggleLineAutoReplyRuleAction,
    upsertLineAutoReplyRuleAction,
} from '@/actions/line-auto-reply';
import {
    DEFAULT_AUTO_REPLY_SETTINGS,
    type AiGeneratedAutoReplyRuleDraft,
    type AutoReplySimulationResult,
    type LineAutoReplyGlobalSettings,
    type LineAutoReplyMatchType,
    type LineAutoReplyRule,
} from '@/types/line-auto-reply';

const QUICK_AI_PROMPTS = [
    { label: '料金・プラン案内', prompt: '料金・月謝・プランの違いについて質問された時の親切な自動返信を作って' },
    { label: '体験レッスン予約', prompt: '体験レッスンの内容や予約方法を聞かれた時の自動返信を作って' },
    { label: '出張プール・エリア', prompt: '自宅近くで使えるプールがあるか相談された時の自動返信を作って' },
    { label: 'キャンセル・振替', prompt: '体調不良や都合でキャンセル・振替の連絡が来た時の一次返信を作って' },
];

const MATCH_TYPE_LABELS: Record<LineAutoReplyMatchType, string> = {
    contains: '部分一致',
    exact: '完全一致',
    regex: '正規表現',
};

interface AutoReplySettingsTabProps {
    onActiveCountChange?: (count: number) => void;
}

export function AutoReplySettingsTab({ onActiveCountChange }: AutoReplySettingsTabProps) {
    const [settings, setSettings] = useState<LineAutoReplyGlobalSettings>(DEFAULT_AUTO_REPLY_SETTINGS);
    const [rules, setRules] = useState<LineAutoReplyRule[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSavingSettings, setIsSavingSettings] = useState(false);

    // AIルールビルダー
    const [aiPrompt, setAiPrompt] = useState('');
    const [isGeneratingRule, setIsGeneratingRule] = useState(false);
    const [isAddingPresets, setIsAddingPresets] = useState(false);
    const [aiPreviewDraft, setAiPreviewDraft] = useState<AiGeneratedAutoReplyRuleDraft | null>(null);

    // シミュレーター
    const [simInput, setSimInput] = useState('');
    const [isSimulating, setIsSimulating] = useState(false);
    const [simResult, setSimResult] = useState<AutoReplySimulationResult | null>(null);

    // 作成/編集モーダル
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
    const [formName, setFormName] = useState('');
    const [formDescription, setFormDescription] = useState('');
    const [formMatchType, setFormMatchType] = useState<LineAutoReplyMatchType>('contains');
    const [formKeywordsText, setFormKeywordsText] = useState('');
    const [formExcludeKeywordsText, setFormExcludeKeywordsText] = useState('');
    const [formReplyText, setFormReplyText] = useState('');
    const [formAssignTag, setFormAssignTag] = useState('none');
    const [formPriority, setFormPriority] = useState(70);
    const [formCooldownMinutes, setFormCooldownMinutes] = useState(120);
    const [formIsActive, setFormIsActive] = useState(false);
    const [formAiInstruction, setFormAiInstruction] = useState('');
    const [isSavingRule, setIsSavingRule] = useState(false);
    const [isRefiningReply, setIsRefiningReply] = useState(false);
    const [isTestSending, setIsTestSending] = useState(false);

    // 削除確認
    const [deletingRule, setDeletingRule] = useState<LineAutoReplyRule | null>(null);

    const loadConfig = useCallback(async () => {
        setIsLoading(true);
        try {
            const res = await getLineAutoReplyConfigAction();
            if (res.success && res.data) {
                setSettings(res.data.settings);
                setRules(res.data.rules);
                onActiveCountChange?.(
                    res.data.settings.enabled
                        ? res.data.rules.filter((r) => r.isActive).length
                        : 0
                );
            } else {
                toast.error(res.error || '自動返信設定の読み込みに失敗しました');
            }
        } catch {
            toast.error('自動返信設定の取得中にエラーが発生しました');
        } finally {
            setIsLoading(false);
        }
    }, [onActiveCountChange]);

    useEffect(() => {
        void loadConfig();
    }, [loadConfig]);

    const activeRulesCount = rules.filter((r) => r.isActive).length;

    useEffect(() => {
        onActiveCountChange?.(settings.enabled ? activeRulesCount : 0);
    }, [settings.enabled, activeRulesCount, onActiveCountChange]);

    const handleSaveSettings = async (partial: Partial<LineAutoReplyGlobalSettings>) => {
        setIsSavingSettings(true);
        try {
            const res = await saveLineAutoReplySettingsAction(partial);
            if (res.success && res.settings) {
                setSettings(res.settings);
                toast.success('自動返信設定を保存しました');
            } else {
                toast.error(res.error || '設定保存に失敗しました');
            }
        } finally {
            setIsSavingSettings(false);
        }
    };

    const handleAiGenerateRule = async (promptOverride?: string) => {
        const promptToUse = (promptOverride ?? aiPrompt).trim();
        if (!promptToUse) {
            toast.error('作成したい自動返信の内容を入力してください');
            return;
        }
        setIsGeneratingRule(true);
        try {
            const res = await aiGenerateAutoReplyRuleAction({ prompt: promptToUse });
            if (res.success && res.draft) {
                setAiPreviewDraft(res.draft);
                toast.success(
                    res.draft.wasAiGenerated
                        ? 'AIが自動返信ルールを作成しました。内容を確認してください。'
                        : '標準テンプレートからルール案を作成しました。内容を確認してください。'
                );
            } else {
                toast.error(res.error || 'AI生成に失敗しました');
            }
        } finally {
            setIsGeneratingRule(false);
        }
    };

    const handleAddPresets = async () => {
        setIsAddingPresets(true);
        try {
            const res = await aiGeneratePresetAutoReplyRulesAction();
            if (res.success && res.rules) {
                setRules(res.rules);
                toast.success(
                    res.addedCount && res.addedCount > 0
                        ? `よくある質問 ${res.addedCount}件を下書き（OFF）状態で追加しました`
                        : 'プリセット4種はすでに登録済みです'
                );
            } else {
                toast.error(res.error || '一括作成に失敗しました');
            }
        } finally {
            setIsAddingPresets(false);
        }
    };

    const openCreateModal = (draft?: AiGeneratedAutoReplyRuleDraft) => {
        setEditingRuleId(null);
        setFormName(draft?.name || '');
        setFormDescription(draft?.description || '');
        setFormMatchType(draft?.matchType || 'contains');
        setFormKeywordsText(draft?.keywords.join(', ') || '');
        setFormExcludeKeywordsText(draft?.excludeKeywords.join(', ') || '');
        setFormReplyText(draft?.replyText || '');
        setFormAssignTag(draft?.assignTag || 'none');
        setFormPriority(draft?.priority ?? 70);
        setFormCooldownMinutes(draft?.cooldownMinutes ?? settings.defaultCooldownMinutes);
        setFormIsActive(false); // 安全のため新規登録時は初期OFF
        setFormAiInstruction('');
        setIsEditorOpen(true);
    };

    const openEditModal = (rule: LineAutoReplyRule) => {
        setEditingRuleId(rule.id);
        setFormName(rule.name);
        setFormDescription(rule.description || '');
        setFormMatchType(rule.matchType);
        setFormKeywordsText(rule.keywords.join(', '));
        setFormExcludeKeywordsText((rule.excludeKeywords || []).join(', '));
        setFormReplyText(rule.replyText);
        setFormAssignTag(rule.assignTag || 'none');
        setFormPriority(rule.priority);
        setFormCooldownMinutes(rule.cooldownMinutes);
        setFormIsActive(rule.isActive);
        setFormAiInstruction('');
        setIsEditorOpen(true);
    };

    const handleRegisterDraftDirectly = async (draft: AiGeneratedAutoReplyRuleDraft) => {
        setIsSavingRule(true);
        try {
            const res = await upsertLineAutoReplyRuleAction({
                name: draft.name,
                description: draft.description,
                isActive: false,
                matchType: draft.matchType,
                keywords: draft.keywords,
                excludeKeywords: draft.excludeKeywords,
                replyText: draft.replyText,
                assignTag: draft.assignTag,
                priority: draft.priority,
                cooldownMinutes: draft.cooldownMinutes,
                createdByAi: true,
                aiPrompt: aiPrompt.trim() || null,
            });
            if (res.success && res.rules) {
                setRules(res.rules);
                setAiPreviewDraft(null);
                setAiPrompt('');
                toast.success('下書き（OFF）状態で登録しました。確認後にONにしてください。');
            } else {
                toast.error(res.error || '登録に失敗しました');
            }
        } finally {
            setIsSavingRule(false);
        }
    };

    const handleSaveRuleModal = async () => {
        const keywords = formKeywordsText
            .split(/[,、\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        const excludeKeywords = formExcludeKeywordsText
            .split(/[,、\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);

        setIsSavingRule(true);
        try {
            const res = await upsertLineAutoReplyRuleAction({
                id: editingRuleId || undefined,
                name: formName,
                description: formDescription,
                isActive: formIsActive,
                matchType: formMatchType,
                keywords,
                excludeKeywords,
                replyText: formReplyText,
                assignTag: formAssignTag === 'none' ? null : formAssignTag,
                priority: formPriority,
                cooldownMinutes: formCooldownMinutes,
            });
            if (res.success && res.rules) {
                setRules(res.rules);
                setIsEditorOpen(false);
                toast.success(editingRuleId ? '自動返信ルールを更新しました' : '自動返信ルールを作成しました');
            } else {
                toast.error(res.error || '保存に失敗しました');
            }
        } finally {
            setIsSavingRule(false);
        }
    };

    const handleRefineReplyInModal = async () => {
        const promptText =
            formAiInstruction.trim() ||
            `ルール「${formName || '自動返信'}」向けに、親切で簡潔なLINE返信文を作成してください`;
        setIsRefiningReply(true);
        try {
            const res = await aiGenerateAutoReplyRuleAction({
                prompt: promptText,
                currentReplyText: formReplyText || undefined,
            });
            if (res.success && res.draft) {
                setFormReplyText(res.draft.replyText);
                if (!formName.trim()) setFormName(res.draft.name);
                if (!formKeywordsText.trim()) setFormKeywordsText(res.draft.keywords.join(', '));
                toast.success(
                    res.draft.wasAiGenerated
                        ? 'AIで返信文を生成しました'
                        : '標準テンプレートで返信文を生成しました'
                );
            } else {
                toast.error(res.error || '返信文の生成に失敗しました');
            }
        } finally {
            setIsRefiningReply(false);
        }
    };

    const handleToggleRule = async (rule: LineAutoReplyRule) => {
        const nextActive = !rule.isActive;
        const res = await toggleLineAutoReplyRuleAction(rule.id, nextActive);
        if (res.success && res.rules) {
            setRules(res.rules);
            toast.success(nextActive ? `「${rule.name}」を有効化しました` : `「${rule.name}」を停止しました`);
        } else {
            toast.error(res.error || '更新に失敗しました');
        }
    };

    const handleDeleteRule = async () => {
        if (!deletingRule) return;
        const res = await deleteLineAutoReplyRuleAction(deletingRule.id);
        if (res.success && res.rules) {
            setRules(res.rules);
            toast.success(`「${deletingRule.name}」を削除しました`);
            setDeletingRule(null);
        } else {
            toast.error(res.error || '削除に失敗しました');
        }
    };

    const handleSimulate = async () => {
        if (!simInput.trim()) return;
        setIsSimulating(true);
        try {
            const res = await simulateAutoReplyMatchAction({
                messageText: simInput,
                sampleCustomerName: 'テスト太郎',
                ignoreGlobalToggle: true,
            });
            if (res.success && res.result) {
                setSimResult(res.result);
            } else {
                toast.error(res.error || 'シミュレーションに失敗しました');
            }
        } finally {
            setIsSimulating(false);
        }
    };

    const handleTestSend = async (ruleName: string, replyText: string) => {
        setIsTestSending(true);
        try {
            const res = await testSendAutoReplyRuleAction({ ruleName, replyText });
            if (res.success) {
                toast.success(`${res.recipient} 宛てにテスト送信しました`);
            } else {
                toast.error(res.error || 'テスト送信に失敗しました');
            }
        } finally {
            setIsTestSending(false);
        }
    };

    return (
        <div className="space-y-5 sm:space-y-6">
            {/* ヘッダー＆全体スイッチ */}
            <div className="rounded-2xl bg-gradient-to-r from-indigo-700 via-violet-700 to-emerald-700 p-4 sm:p-5 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="p-1.5 rounded-lg bg-white/20 shrink-0">
                            <Bot className="w-5 h-5" aria-hidden="true" />
                        </span>
                        <h2 className="text-base sm:text-lg font-bold tracking-tight">
                            自動返信ルール管理・AI自動作成
                        </h2>
                        <Badge className="bg-white/25 text-white hover:bg-white/30 text-[11px] border-none tabular-nums">
                            有効 {activeRulesCount} / 全 {rules.length} 件
                        </Badge>
                    </div>
                    <p className="text-xs text-white/90 leading-relaxed max-w-3xl">
                        事務局公式LINE宛てのメッセージに自動で返信するルールを、AIで作成・シミュレーション・管理できます。コーチ用LINEボット（監視専用）には一切送信しません。
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-black/20 px-3.5 py-2.5 border border-white/15 backdrop-blur-xs">
                        <div className="text-left">
                            <div className="text-xs font-bold leading-tight">
                                受信時にAI下書きを自動作成
                            </div>
                            <div className="text-[10px] text-white/80">
                                {settings.autoDraftOnInbound
                                    ? 'Google Chatへ返信案＋承認ボタンを通知'
                                    : '停止中（手動作成のみ）'}
                            </div>
                        </div>
                        <Switch
                            checked={settings.autoDraftOnInbound}
                            disabled={isSavingSettings}
                            onCheckedChange={(checked) =>
                                void handleSaveSettings({ autoDraftOnInbound: checked })
                            }
                            aria-label="受信時にAI返信下書きを自動作成する切り替え"
                        />
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-black/20 px-3.5 py-2.5 border border-white/15 backdrop-blur-xs">
                        <div className="text-left">
                            <div className="text-xs font-bold leading-tight">
                                キーワード自動送信（任意）
                            </div>
                            <div className="text-[10px] text-white/80">
                                {settings.enabled ? '受信時に自動判定・送信' : '停止中（テストのみ可）'}
                            </div>
                        </div>
                        <Switch
                            checked={settings.enabled}
                            disabled={isSavingSettings}
                            onCheckedChange={(checked) => void handleSaveSettings({ enabled: checked })}
                            aria-label="自動返信全体の有効・無効切り替え"
                        />
                    </div>
                </div>
            </div>

            {/* 静穏時間・クールダウン設定 */}
            <Card className="p-4 border-slate-200 shadow-2xs">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                        <div className="flex items-center gap-2 font-semibold text-slate-800">
                            <Clock className="w-4 h-4 text-indigo-600 shrink-0" aria-hidden="true" />
                            <span>静穏時間（自動返信しない時間帯）</span>
                            <Switch
                                checked={settings.quietHoursEnabled}
                                disabled={isSavingSettings}
                                onCheckedChange={(checked) =>
                                    void handleSaveSettings({ quietHoursEnabled: checked })
                                }
                            />
                        </div>
                        {settings.quietHoursEnabled && (
                            <div className="flex items-center gap-1.5">
                                <Input
                                    type="time"
                                    value={settings.quietHoursStart}
                                    onChange={(e) =>
                                        void handleSaveSettings({ quietHoursStart: e.target.value })
                                    }
                                    className="h-8 w-28 text-xs"
                                    aria-label="静穏時間開始"
                                />
                                <span className="text-slate-400">〜</span>
                                <Input
                                    type="time"
                                    value={settings.quietHoursEnd}
                                    onChange={(e) =>
                                        void handleSaveSettings({ quietHoursEnd: e.target.value })
                                    }
                                    className="h-8 w-28 text-xs"
                                    aria-label="静穏時間終了"
                                />
                            </div>
                        )}
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                        <Label htmlFor="auto-reply-cooldown" className="text-slate-600 whitespace-nowrap">
                            既定クールダウン:
                        </Label>
                        <Input
                            id="auto-reply-cooldown"
                            type="number"
                            min={0}
                            max={1440}
                            value={settings.defaultCooldownMinutes}
                            onChange={(e) =>
                                setSettings((prev) => ({
                                    ...prev,
                                    defaultCooldownMinutes: Number(e.target.value) || 0,
                                }))
                            }
                            onBlur={() =>
                                void handleSaveSettings({
                                    defaultCooldownMinutes: settings.defaultCooldownMinutes,
                                })
                            }
                            className="h-8 w-20 text-xs tabular-nums"
                        />
                        <span className="text-slate-500">分</span>
                    </div>
                </div>
            </Card>

            {/* 2カラム: AI自動返信ルールビルダー & ライブ・シミュレーター */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <Card className="lg:col-span-7 p-4 sm:p-5 border-violet-200 bg-gradient-to-br from-violet-50/60 via-white to-indigo-50/40 shadow-2xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className="p-1.5 rounded-lg bg-violet-600 text-white shrink-0">
                                <Sparkles className="w-4 h-4" aria-hidden="true" />
                            </span>
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    AIで自動返信ルールを作成
                                </h3>
                                <p className="text-[11px] text-slate-500">
                                    作りたい対応内容を一言で入力すると、キーワードと返信文を自動生成します
                                </p>
                            </div>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleAddPresets()}
                            disabled={isAddingPresets}
                            className="w-full sm:w-auto min-h-[40px] sm:h-8 text-xs border-violet-200 text-violet-700 hover:bg-violet-50 whitespace-nowrap"
                        >
                            {isAddingPresets ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5 shrink-0" aria-hidden="true" />
                            ) : (
                                <Wand2 className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
                            )}
                            よくある質問4種を自動追加
                        </Button>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {QUICK_AI_PROMPTS.map((item) => (
                            <button
                                key={item.label}
                                type="button"
                                onClick={() => {
                                    setAiPrompt(item.prompt);
                                    void handleAiGenerateRule(item.prompt);
                                }}
                                className="shrink-0 whitespace-nowrap rounded-full border border-violet-200 bg-white px-3 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-50 transition-colors"
                            >
                                +{item.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
                        <Textarea
                            value={aiPrompt}
                            onChange={(e) => setAiPrompt(e.target.value)}
                            placeholder="例: 夏休み短期レッスンや親子ペア受講について聞かれた時の自動返信ルールを作成..."
                            rows={2}
                            className="text-base sm:text-xs bg-white flex-1"
                        />
                        <Button
                            type="button"
                            onClick={() => void handleAiGenerateRule()}
                            disabled={isGeneratingRule || !aiPrompt.trim()}
                            className="w-full sm:w-auto min-h-[44px] sm:h-10 px-4 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold whitespace-nowrap shrink-0"
                        >
                            {isGeneratingRule ? (
                                <Loader2 className="w-4 h-4 animate-spin mr-1.5 shrink-0" aria-hidden="true" />
                            ) : (
                                <Sparkles className="w-4 h-4 mr-1.5 shrink-0" aria-hidden="true" />
                            )}
                            AI生成
                        </Button>
                    </div>

                    {/* 生成プレビュー */}
                    {aiPreviewDraft && (
                        <div className="rounded-xl border border-violet-200 bg-white p-3.5 space-y-2.5 animate-in fade-in">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Badge className="bg-violet-100 text-violet-800 hover:bg-violet-100 text-[10px] border-none shrink-0">
                                        {aiPreviewDraft.wasAiGenerated ? 'AI作成案' : '標準テンプレート案'}
                                    </Badge>
                                    <span className="text-xs font-bold text-slate-900 truncate">
                                        {aiPreviewDraft.name}
                                    </span>
                                </div>
                                <span className="text-[10px] text-slate-400">
                                    優先度 {aiPreviewDraft.priority} / {MATCH_TYPE_LABELS[aiPreviewDraft.matchType]}
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {aiPreviewDraft.keywords.map((kw) => (
                                    <span
                                        key={kw}
                                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                                    >
                                        {kw}
                                    </span>
                                ))}
                            </div>
                            <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed max-h-36 overflow-y-auto border border-slate-100">
                                {aiPreviewDraft.replyText}
                            </div>
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setAiPreviewDraft(null)}
                                    className="min-h-[40px] sm:h-8 text-xs"
                                >
                                    破棄
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openCreateModal(aiPreviewDraft)}
                                    className="min-h-[40px] sm:h-8 text-xs border-slate-300"
                                >
                                    <FileEdit className="w-3.5 h-3.5 mr-1 shrink-0" aria-hidden="true" />
                                    編集してから登録
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={isSavingRule}
                                    onClick={() => void handleRegisterDraftDirectly(aiPreviewDraft)}
                                    className="min-h-[40px] sm:h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                >
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1 shrink-0" aria-hidden="true" />
                                    下書き(OFF)で登録
                                </Button>
                            </div>
                        </div>
                    )}
                </Card>

                {/* ライブシミュレーター */}
                <Card className="lg:col-span-5 p-4 sm:p-5 border-slate-200 shadow-2xs space-y-3">
                    <div className="flex items-center gap-2">
                        <span className="p-1.5 rounded-lg bg-emerald-600 text-white shrink-0">
                            <Play className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div>
                            <h3 className="text-sm font-bold text-slate-900">
                                動作シミュレーター（実送信なし）
                            </h3>
                            <p className="text-[11px] text-slate-500">
                                お客様の入力例を入れて、一致するルールを確認できます
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <Input
                            value={simInput}
                            onChange={(e) => setSimInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    void handleSimulate();
                                }
                            }}
                            placeholder="例: 体験レッスンの料金を教えてください"
                            className="text-base sm:text-xs h-10 sm:h-9 flex-1"
                        />
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleSimulate()}
                            disabled={isSimulating || !simInput.trim()}
                            className="min-h-[40px] sm:h-9 px-3.5 bg-slate-900 hover:bg-slate-800 text-white text-xs whitespace-nowrap"
                        >
                            {isSimulating ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                            ) : (
                                '判定'
                            )}
                        </Button>
                    </div>

                    {simResult && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
                            {simResult.matched && simResult.rule ? (
                                <>
                                    <div className="flex flex-wrap items-center gap-1.5 text-emerald-700 font-bold">
                                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>一致: {simResult.rule.name}</span>
                                        <span className="text-[10px] font-medium bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                                            語句: {simResult.matchedKeyword}
                                        </span>
                                    </div>
                                    <div className="rounded-lg bg-white p-2.5 border border-emerald-100 text-slate-800 whitespace-pre-wrap leading-relaxed max-h-36 overflow-y-auto">
                                        {simResult.renderedReply}
                                    </div>
                                </>
                            ) : (
                                <p className="text-slate-600">
                                    有効な自動返信ルールに一致しませんでした（通常の個別対応になります）。
                                </p>
                            )}
                        </div>
                    )}
                </Card>
            </div>

            {/* ルール一覧 */}
            <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                        登録済み自動返信ルール（優先度順）
                    </h3>
                    <Button
                        type="button"
                        size="sm"
                        onClick={() => openCreateModal()}
                        className="w-full sm:w-auto min-h-[44px] sm:h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap"
                    >
                        <Plus className="w-4 h-4 mr-1 shrink-0" aria-hidden="true" />
                        ルールを手動追加
                    </Button>
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin mr-2" aria-hidden="true" />
                        自動返信ルールを読み込み中...
                    </div>
                ) : rules.length === 0 ? (
                    <Card className="p-10 text-center border-dashed border-slate-300 space-y-2">
                        <Bot className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                        <p className="text-sm font-bold text-slate-700">
                            自動返信ルールがまだ登録されていません
                        </p>
                        <p className="text-xs text-slate-500">
                            上の「よくある質問4種を自動追加」またはAIビルダーからすぐに作成できます。
                        </p>
                    </Card>
                ) : (
                    <div className="grid grid-cols-1 gap-3">
                        {rules.map((rule) => (
                            <Card
                                key={rule.id}
                                className={`p-4 rounded-2xl border transition-all ${
                                    rule.isActive
                                        ? 'border-emerald-200 bg-white shadow-2xs'
                                        : 'border-slate-200 bg-slate-50/60'
                                }`}
                            >
                                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                                    <div className="space-y-2 min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-bold text-slate-900">
                                                {rule.name}
                                            </span>
                                            <Badge
                                                variant="outline"
                                                className={`text-[10px] ${
                                                    rule.isActive
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : 'bg-slate-100 text-slate-600 border-slate-200'
                                                }`}
                                            >
                                                {rule.isActive ? '有効' : '停止中'}
                                            </Badge>
                                            <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                                                {MATCH_TYPE_LABELS[rule.matchType]} / 優先度 {rule.priority}
                                            </span>
                                            {rule.createdByAi && (
                                                <span className="inline-flex items-center gap-0.5 text-[10px] px-2 py-0.5 rounded bg-violet-50 text-violet-700 font-semibold border border-violet-200">
                                                    <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                                    AI作成
                                                </span>
                                            )}
                                            <span className="text-[10px] text-slate-400 tabular-nums">
                                                応答 {rule.hitCount || 0}回
                                            </span>
                                        </div>

                                        {rule.description && (
                                            <p className="text-xs text-slate-500">{rule.description}</p>
                                        )}

                                        <div className="flex flex-wrap gap-1.5">
                                            {rule.keywords.map((kw) => (
                                                <span
                                                    key={kw}
                                                    className="rounded-md bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                                                >
                                                    {kw}
                                                </span>
                                            ))}
                                        </div>

                                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2.5 whitespace-pre-wrap line-clamp-3">
                                            {rule.replyText}
                                        </p>
                                    </div>

                                    <div className="flex flex-wrap sm:flex-row lg:flex-col items-center lg:items-end gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                                            <span className="text-[11px] font-semibold text-slate-600">
                                                {rule.isActive ? 'ON' : 'OFF'}
                                            </span>
                                            <Switch
                                                checked={rule.isActive}
                                                onCheckedChange={() => void handleToggleRule(rule)}
                                            />
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => openEditModal(rule)}
                                                className="min-h-[38px] sm:h-8 text-xs"
                                            >
                                                <FileEdit className="w-3.5 h-3.5 mr-1 shrink-0" aria-hidden="true" />
                                                編集
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={isTestSending}
                                                onClick={() => void handleTestSend(rule.name, rule.replyText)}
                                                className="min-h-[38px] sm:h-8 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50 whitespace-nowrap"
                                                title="会員番号0035（テスト太郎）宛てに実送信テスト"
                                            >
                                                <Send className="w-3.5 h-3.5 mr-1 shrink-0" aria-hidden="true" />
                                                テスト
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => setDeletingRule(rule)}
                                                aria-label={`「${rule.name}」を削除`}
                                                className="min-h-[38px] min-w-[38px] sm:h-8 sm:w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </Card>
                        ))}
                    </div>
                )}
            </div>

            {/* 作成・編集モーダル */}
            <Dialog open={isEditorOpen} onOpenChange={setIsEditorOpen}>
                <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
                    <DialogHeader className="text-left pr-6">
                        <DialogTitle className="text-base font-bold text-slate-900">
                            {editingRuleId ? '自動返信ルールの編集' : '自動返信ルールの作成'}
                        </DialogTitle>
                        <DialogDescription className="text-xs text-slate-500">
                            キーワード一致時の自動返信内容を設定します。AIで文面をブラッシュアップすることも可能です。
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="ar-name" className="text-xs font-semibold">
                                    ルール名 <span className="text-rose-500">*</span>
                                </Label>
                                <Input
                                    id="ar-name"
                                    value={formName}
                                    onChange={(e) => setFormName(e.target.value)}
                                    placeholder="例: 料金・プラン案内"
                                    className="text-base sm:text-xs"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">一致方式</Label>
                                <Select
                                    value={formMatchType}
                                    onValueChange={(v) => setFormMatchType(v as LineAutoReplyMatchType)}
                                >
                                    <SelectTrigger className="h-10 sm:h-9 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="contains" className="text-xs">部分一致（おすすめ）</SelectItem>
                                        <SelectItem value="exact" className="text-xs">完全一致</SelectItem>
                                        <SelectItem value="regex" className="text-xs">正規表現</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="ar-keywords" className="text-xs font-semibold">
                                トリガーキーワード（カンマまたは改行区切り） <span className="text-rose-500">*</span>
                            </Label>
                            <Input
                                id="ar-keywords"
                                value={formKeywordsText}
                                onChange={(e) => setFormKeywordsText(e.target.value)}
                                placeholder="例: 料金, 値段, 費用, 月謝, いくら"
                                className="text-base sm:text-xs"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="ar-exclude" className="text-xs font-semibold">
                                除外キーワード（任意・誤爆防止）
                            </Label>
                            <Input
                                id="ar-exclude"
                                value={formExcludeKeywordsText}
                                onChange={(e) => setFormExcludeKeywordsText(e.target.value)}
                                placeholder="例: 領収書, 振込済"
                                className="text-base sm:text-xs"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="ar-priority" className="text-xs font-semibold">優先度 (1-100)</Label>
                                <Input
                                    id="ar-priority"
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={formPriority}
                                    onChange={(e) => setFormPriority(Number(e.target.value) || 1)}
                                    className="text-base sm:text-xs tabular-nums"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="ar-cooldown" className="text-xs font-semibold">クールダウン (分)</Label>
                                <Input
                                    id="ar-cooldown"
                                    type="number"
                                    min={0}
                                    max={1440}
                                    value={formCooldownMinutes}
                                    onChange={(e) => setFormCooldownMinutes(Number(e.target.value) || 0)}
                                    className="text-base sm:text-xs tabular-nums"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">自動付与タグ</Label>
                                <Select value={formAssignTag} onValueChange={setFormAssignTag}>
                                    <SelectTrigger className="h-10 sm:h-9 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none" className="text-xs">付与しない</SelectItem>
                                        <SelectItem value="inquired" className="text-xs">inquired（相談中）</SelectItem>
                                        <SelectItem value="trial_form_viewed" className="text-xs">trial_form_viewed</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {/* AI 文面自動作成・改善ミニバー */}
                        <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-900">
                                <Sparkles className="w-3.5 h-3.5 text-violet-600 shrink-0" aria-hidden="true" />
                                <span>AIで返信文を自動作成・ブラッシュアップ</span>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                                <Input
                                    value={formAiInstruction}
                                    onChange={(e) => setFormAiInstruction(e.target.value)}
                                    placeholder="例: もっと親しみやすく短くして、体験URLを強調して..."
                                    className="text-base sm:text-xs bg-white flex-1"
                                />
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={isRefiningReply}
                                    onClick={() => void handleRefineReplyInModal()}
                                    className="min-h-[40px] sm:h-9 bg-violet-600 hover:bg-violet-700 text-white text-xs whitespace-nowrap"
                                >
                                    {isRefiningReply ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin mr-1 shrink-0" aria-hidden="true" />
                                    ) : (
                                        <Sparkles className="w-3.5 h-3.5 mr-1 shrink-0" aria-hidden="true" />
                                    )}
                                    AIで生成
                                </Button>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label htmlFor="ar-reply" className="text-xs font-semibold">
                                    返信メッセージ本文 <span className="text-rose-500">*</span>
                                </Label>
                                <div className="flex items-center gap-1">
                                    {['{{name}}', '{{trial_url}}'].map((v) => (
                                        <button
                                            key={v}
                                            type="button"
                                            onClick={() => setFormReplyText((prev) => `${prev}${v}`)}
                                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-mono text-slate-700 hover:bg-indigo-50"
                                        >
                                            +{v}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <Textarea
                                id="ar-reply"
                                value={formReplyText}
                                onChange={(e) => setFormReplyText(e.target.value)}
                                rows={7}
                                placeholder="{{name}} 様、お問い合わせありがとうございます！..."
                                className="text-base sm:text-xs leading-relaxed"
                            />
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                            <div className="text-xs">
                                <span className="font-bold text-slate-800 block">このルールを有効にする</span>
                                <span className="text-[11px] text-slate-500">
                                    全体スイッチもONのとき、受信時に自動で返信します
                                </span>
                            </div>
                            <Switch checked={formIsActive} onCheckedChange={setFormIsActive} />
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>テスト送信の宛先は「会員番号0035（テスト太郎様）」のみに固定されています。</span>
                        </div>
                    </div>

                    <DialogFooter className="flex-col-reverse sm:flex-row justify-between gap-2 pt-3 border-t border-slate-100">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isTestSending || !formReplyText.trim()}
                            onClick={() => void handleTestSend(formName, formReplyText)}
                            className="w-full sm:w-auto min-h-[44px] sm:h-9 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                        >
                            {isTestSending ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5 shrink-0" aria-hidden="true" />
                            ) : (
                                <Send className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
                            )}
                            テスト太郎（0035）へ送信
                        </Button>
                        <div className="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setIsEditorOpen(false)}
                                className="w-full sm:w-auto min-h-[44px] sm:h-9 text-xs"
                            >
                                キャンセル
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={isSavingRule}
                                onClick={() => void handleSaveRuleModal()}
                                className="w-full sm:w-auto min-h-[44px] sm:h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                            >
                                {isSavingRule ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5 shrink-0" aria-hidden="true" />
                                ) : null}
                                保存する
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 削除確認ダイアログ */}
            <AlertDialog open={Boolean(deletingRule)} onOpenChange={(open) => !open && setDeletingRule(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-base font-bold">
                            自動返信ルールの削除
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-xs text-slate-600">
                            ルール「<strong>{deletingRule?.name}</strong>」を削除しますか？この操作は取り消せません。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>キャンセル</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => void handleDeleteRule()}
                            className="bg-rose-600 hover:bg-rose-700 text-white"
                        >
                            削除する
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
