'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Archive,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AREA_SLUG_OPTIONS,
  type AioCaseStudyRecord,
  type AioCaseStudyStatus,
} from '@/lib/aio-case-studies';
import { buildAioCaseStudyStudioHtml } from '@/lib/aio-studio-html';
import {
  archiveAioCaseStudyAction,
  deleteAioCaseStudyAction,
  publishAioCaseStudyAction,
  unpublishAioCaseStudyAction,
  updateAioCaseStudyStudioUrlAction,
} from '@/actions/aio-case-studies';

export interface LessonCandidateSummary {
  id: string;
  lesson_date: string;
  location: string;
  feedback_good: string | null;
  feedback_next: string | null;
  menu_description: string | null;
}

interface AioCaseStudiesManagerProps {
  initialCases: AioCaseStudyRecord[];
  recentLessons: LessonCandidateSummary[];
}

const STATUS_BADGE: Record<AioCaseStudyStatus, { label: string; className: string }> = {
  draft: {
    label: '下書き（確認待ち）',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  published: {
    label: '公開中',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  archived: {
    label: 'アーカイブ',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

const SAMPLE_EXTERNAL_JSON = JSON.stringify(
  {
    title: '【港区芝浦・小3】息継ぎ苦手から全4回（約1ヶ月）でクロール25m完泳',
    meta_description:
      '港区芝浦の公営温水プールで全4回・約1ヶ月の指導により、息継ぎ時の頭上がり癖を修正しクロール25m完泳を達成した指導事例です。',
    fact_summary: {
      age_grade: '小学3年生・男児',
      before_issue: '息継ぎ時に頭が上がり5m付近で失速していた',
      facility_type: '港区内の公営温水プール',
      sessions_count: '全4回（各60分）',
      period: '約1ヶ月',
      after_result: '息継ぎ付きクロール25mを安定して完泳',
    },
    body_sections: {
      before_challenge:
        '受講前は顔を上げる意識が強く、息継ぎのたびに腰が沈んで5mほどで足をついてしまう状態でした。',
      coach_analysis_and_approach:
        '水中での鼻からの息吐きと片手クロールのローリング姿勢を分解練習し、水面と平行な呼吸ポジションを習得しました。',
      after_change:
        '4回目（約1ヶ月）終了時点で呼吸リズムが安定し、25mを余裕を持って完泳できるようになりました。',
      parent_voice:
        '「毎回60分で課題が明確になり、親子ともに納得しながら25m完泳まで到達できました。」',
    },
    faq_items: [
      {
        question: 'どのくらいの回数で25m完泳できましたか？',
        answer: '本事例では全4回（約1ヶ月・各60分）のマンツーマン指導で25m完泳を達成しました。',
      },
    ],
  },
  null,
  2
);

export function AioCaseStudiesManager({
  initialCases,
  recentLessons: _recentLessons,
}: AioCaseStudiesManagerProps) {
  const [cases, setCases] = useState<AioCaseStudyRecord[]>(initialCases);
  const [activeTab, setActiveTab] = useState<'draft' | 'published' | 'archived' | 'all'>('draft');
  const [previewTarget, setPreviewTarget] = useState<AioCaseStudyRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [studioUrlDrafts, setStudioUrlDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const item of initialCases) {
      initial[item.id] = item.studio_url || '';
    }
    return initial;
  });
  const [savingStudioUrlId, setSavingStudioUrlId] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  /**
   * 選択した事例のSTUDIO貼り付け用HTMLをクリップボードへコピーする
   */
  const handleCopyStudioHtml = async (item: AioCaseStudyRecord) => {
    const html = buildAioCaseStudyStudioHtml(item);
    let copied = false;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(html);
        copied = true;
      } catch {
        // Clipboard API が制限される環境では textarea フォールバックへ進む
      }
    }

    if (!copied && typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = html;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      } finally {
        document.body.removeChild(textarea);
      }
    }

    if (!copied) {
      toast.error('HTMLのコピーに失敗しました');
      return;
    }

    setCopiedId(item.id);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedId((current) => (current === item.id ? null : current));
    }, 2000);
    toast.success('STUDIO用HTMLをコピーしました');
  };

  // 外部生成済み記事の直接登録フォーム状態（Gemini API課金なし）
  const [rawText, setRawText] = useState('');
  const [title, setTitle] = useState('');
  const [areaSlug, setAreaSlug] = useState<string>('minato');
  const [areaLabel, setAreaLabel] = useState<string>('港区');
  const [targetProfile, setTargetProfile] = useState<string>('');
  const [initialStatus, setInitialStatus] = useState<'draft' | 'published'>('draft');
  const [studioUrl, setStudioUrl] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const counts = {
    all: cases.length,
    draft: cases.filter((c) => c.status === 'draft').length,
    published: cases.filter((c) => c.status === 'published').length,
    archived: cases.filter((c) => c.status === 'archived').length,
  };

  const visibleCases =
    activeTab === 'all' ? cases : cases.filter((c) => c.status === activeTab);

  const handleAreaChange = (val: string) => {
    setAreaSlug(val);
    const found = AREA_SLUG_OPTIONS.find((o) => o.slug === val);
    if (found) {
      setAreaLabel(found.label);
    }
  };

  const handleRegisterExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim() && !title.trim()) {
      toast.error('生成済み記事テキスト / JSON またはタイトルを入力してください');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/aio/case-studies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_text: rawText.trim() || undefined,
          title: title.trim() || undefined,
          area_slug: areaSlug,
          area_label: areaLabel.trim() || undefined,
          target_profile: targetProfile.trim() || undefined,
          studio_url: studioUrl.trim() || undefined,
          status: initialStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || '事例の登録に失敗しました');
        return;
      }

      const created = json.caseStudy as AioCaseStudyRecord;
      setCases((prev) => [created, ...prev]);
      setStudioUrlDrafts((prev) => ({
        ...prev,
        [created.id]: created.studio_url || '',
      }));
      setRawText('');
      setTitle('');
      setTargetProfile('');
      setStudioUrl('');
      setActiveTab(created.status === 'published' ? 'published' : 'draft');
      toast.success(
        created.status === 'published'
          ? '外部生成済みAIO事例を「公開中」として登録しました'
          : '外部生成済みAIO事例を「下書き」として登録しました'
      );
      if (Array.isArray(json.qualityWarnings) && json.qualityWarnings.length > 0) {
        toast.info(`確認メモ: ${json.qualityWarnings.join(' / ')}`);
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveStudioUrl = async (id: string) => {
    const draftUrl = studioUrlDrafts[id] ?? '';
    setSavingStudioUrlId(id);
    try {
      const res = await updateAioCaseStudyStudioUrlAction(id, draftUrl.trim() || null);
      if (!res.success || !res.caseStudy) {
        toast.error(res.error || 'STUDIO公開URLの保存に失敗しました');
        return;
      }
      const updated = res.caseStudy;
      setCases((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setStudioUrlDrafts((prev) => ({ ...prev, [id]: updated.studio_url || '' }));
      setPreviewTarget((prev) => (prev?.id === id ? updated : prev));
      toast.success(
        updated.studio_url
          ? 'STUDIO公開URLを保存しました'
          : 'STUDIO公開URLをクリアしました'
      );
    } finally {
      setSavingStudioUrlId(null);
    }
  };

  const handlePublish = (id: string) => {
    startTransition(async () => {
      const res = await publishAioCaseStudyAction(id);
      if (!res.success || !res.caseStudy) {
        toast.error(res.error || '公開に失敗しました');
        return;
      }
      setCases((prev) => prev.map((c) => (c.id === id ? res.caseStudy! : c)));
      toast.success('事例を公開しました（確認ページ・エリアLPを再生成）');
    });
  };

  const handleUnpublish = (id: string) => {
    startTransition(async () => {
      const res = await unpublishAioCaseStudyAction(id);
      if (!res.success || !res.caseStudy) {
        toast.error(res.error || '下書き戻しに失敗しました');
        return;
      }
      setCases((prev) => prev.map((c) => (c.id === id ? res.caseStudy! : c)));
      toast.success('下書きへ戻しました');
    });
  };

  const handleArchive = (id: string) => {
    startTransition(async () => {
      const res = await archiveAioCaseStudyAction(id);
      if (!res.success || !res.caseStudy) {
        toast.error(res.error || 'アーカイブに失敗しました');
        return;
      }
      setCases((prev) => prev.map((c) => (c.id === id ? res.caseStudy! : c)));
      toast.success('アーカイブしました');
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => {
      const res = await deleteAioCaseStudyAction(id);
      if (!res.success) {
        toast.error(res.error || '削除に失敗しました');
        return;
      }
      setCases((prev) => prev.filter((c) => c.id !== id));
      toast.success('事例を削除しました');
    });
  };

  return (
    <div className="space-y-6">
      {/* ヘッダーサマリー */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">
            一次情報 AIO指導事例管理
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Gemini Ultra / うみで生成した記事を登録・管理し、STUDIO公式サイトへ公開（HTMLコピー・公開URL保存）できます。
          </p>
        </div>
        <Link
          href="/cases"
          target="_blank"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold text-[#0284c7] bg-sky-50 hover:bg-sky-100 border border-sky-200 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <span>ポータル確認一覧（noindex）</span>
          <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>

      {/* KPIサマリー */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 font-semibold">確認待ちドラフト</p>
            <p className="text-2xl font-black text-amber-600 mt-1">{counts.draft}件</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 font-semibold">公開中</p>
            <p className="text-2xl font-black text-emerald-600 mt-1">{counts.published}件</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 font-semibold">アーカイブ</p>
            <p className="text-2xl font-black text-slate-600 mt-1">{counts.archived}件</p>
          </CardContent>
        </Card>
      </div>

      {/* 外部生成済み記事の直接登録フォーム（Gemini Ultra / うみ連携） */}
      <Card className="border-sky-200/80">
        <CardHeader>
          <CardTitle className="text-base sm:text-lg flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#0284c7] shrink-0" />
            <span>外部生成済み AIO事例を直接登録（Gemini Ultra / うみ連携）</span>
          </CardTitle>
          <CardDescription>
            Gemini Ultra やうみで作成した記事テキストまたは JSON を貼り付けて登録できます（外部 Gemini API 課金は発生しません／PII自動マスキング付き）。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleRegisterExternal} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="aio-area-slug">エリア区分</Label>
                <Select value={areaSlug} onValueChange={handleAreaChange}>
                  <SelectTrigger id="aio-area-slug">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AREA_SLUG_OPTIONS.map((opt) => (
                      <SelectItem key={opt.slug} value={opt.slug}>
                        {opt.label} ({opt.slug})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aio-area-label">表示用エリア名</Label>
                <Input
                  id="aio-area-label"
                  value={areaLabel}
                  onChange={(e) => setAreaLabel(e.target.value)}
                  placeholder="例: 港区芝浦"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aio-target-profile">匿名属性（任意）</Label>
                <Input
                  id="aio-target-profile"
                  value={targetProfile}
                  onChange={(e) => setTargetProfile(e.target.value)}
                  placeholder="例: 小学3年生・男児"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aio-initial-status">初期ステータス</Label>
                <Select
                  value={initialStatus}
                  onValueChange={(v) => setInitialStatus(v as 'draft' | 'published')}
                >
                  <SelectTrigger id="aio-initial-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">下書き（確認待ち）</SelectItem>
                    <SelectItem value="published">公開中</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="aio-title">タイトル（任意・JSON/本文から自動抽出可）</Label>
                <Input
                  id="aio-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例: 【港区芝浦・小3】息継ぎ苦手から全4回でクロール25m完泳"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aio-studio-url">STUDIO公開URL（任意）</Label>
                <Input
                  id="aio-studio-url"
                  type="url"
                  value={studioUrl}
                  onChange={(e) => setStudioUrl(e.target.value)}
                  placeholder="https://swim-partners.com/cases/..."
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="aio-raw-text">
                  生成済み記事テキスト / JSON（Gemini Ultra・うみ出力をそのまま貼り付け）
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRawText(SAMPLE_EXTERNAL_JSON)}
                  className="text-xs text-[#0284c7] hover:bg-sky-50 whitespace-nowrap shrink-0 h-7 px-2"
                >
                  JSONサンプルを挿入
                </Button>
              </div>
              <Textarea
                id="aio-raw-text"
                rows={6}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Gemini Ultra やうみが出力した JSON（{ ... }）または Markdown（# タイトル / ## 受講前の課題 / ## 指導アプローチ ...）をそのまま貼り付けてください。"
              />
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-[#0284c7] hover:bg-sky-700 text-white whitespace-nowrap shrink-0"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin shrink-0" />
                  登録中...
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 mr-2 shrink-0" />
                  AIO事例を登録する
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 一覧タブ */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
        <TabsList className="flex w-full sm:w-auto overflow-x-auto">
          <TabsTrigger value="draft" className="whitespace-nowrap">
            下書き ({counts.draft})
          </TabsTrigger>
          <TabsTrigger value="published" className="whitespace-nowrap">
            公開中 ({counts.published})
          </TabsTrigger>
          <TabsTrigger value="archived" className="whitespace-nowrap">
            アーカイブ ({counts.archived})
          </TabsTrigger>
          <TabsTrigger value="all" className="whitespace-nowrap">
            すべて ({counts.all})
          </TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="mt-4 space-y-4">
          {visibleCases.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-slate-500">
                該当するステータスの事例はありません。
              </CardContent>
            </Card>
          ) : (
            visibleCases.map((item) => {
              const badge = STATUS_BADGE[item.status];
              return (
                <Card key={item.id} className="overflow-hidden">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className={badge.className}>
                            {badge.label}
                          </Badge>
                          {item.studio_url && (
                            <Badge
                              variant="outline"
                              className="bg-sky-50 text-[#0284c7] border-sky-200"
                            >
                              <Globe className="w-3 h-3 mr-1 shrink-0" />
                              STUDIO公開済み
                            </Badge>
                          )}
                          <Badge variant="secondary">{item.area_label}</Badge>
                          <Badge variant="outline">{item.target_profile}</Badge>
                          <span className="text-xs text-slate-500 font-mono">
                            /{item.slug}
                          </span>
                        </div>
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-600">{item.meta_description}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setPreviewTarget(item)}
                          className="whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-4 h-4 mr-1 shrink-0" />
                          内容確認
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyStudioHtml(item)}
                          className="whitespace-nowrap shrink-0 border-sky-200 text-[#0284c7] hover:bg-sky-50 hover:text-sky-700"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-4 h-4 mr-1 shrink-0" />
                              コピー済
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4 mr-1 shrink-0" />
                              STUDIO用HTMLコピー
                            </>
                          )}
                        </Button>

                        {item.status !== 'published' && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isPending}
                            onClick={() => handlePublish(item.id)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            <CheckCircle2 className="w-4 h-4 mr-1" />
                            公開する
                          </Button>
                        )}

                        {item.status === 'published' && (
                          <>
                            <Link
                              href={`/cases/${item.slug}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-bold border border-sky-200 text-[#0284c7] hover:bg-sky-50"
                            >
                              公開ページ
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isPending}
                              onClick={() => handleUnpublish(item.id)}
                            >
                              <RotateCcw className="w-4 h-4 mr-1" />
                              下書きへ
                            </Button>
                          </>
                        )}

                        {item.status !== 'archived' && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isPending}
                            onClick={() => handleArchive(item.id)}
                          >
                            <Archive className="w-4 h-4 mr-1" />
                            保管
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleDelete(item.id)}
                          className="text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 text-xs border border-slate-100">
                      <div>
                        <span className="font-bold text-slate-500">受講回数：</span>
                        <span className="font-semibold text-slate-900">
                          {item.fact_summary.sessions_count}
                        </span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-500">達成期間：</span>
                        <span className="font-semibold text-slate-900">
                          {item.fact_summary.period}
                        </span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-500">成果：</span>
                        <span className="font-semibold text-[#0284c7]">
                          {item.fact_summary.after_result}
                        </span>
                      </div>
                    </div>

                    {/* STUDIO公開URLの編集・保存欄 */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100">
                      <Label
                        htmlFor={`studio-url-${item.id}`}
                        className="text-xs font-bold text-slate-600 whitespace-nowrap shrink-0"
                      >
                        STUDIO公開URL
                      </Label>
                      <div className="flex flex-1 items-center gap-2 min-w-0">
                        <Input
                          id={`studio-url-${item.id}`}
                          type="url"
                          value={studioUrlDrafts[item.id] ?? item.studio_url ?? ''}
                          onChange={(e) =>
                            setStudioUrlDrafts((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="https://swim-partners.com/cases/..."
                          className="h-8 text-xs min-w-0 flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={savingStudioUrlId === item.id}
                          onClick={() => handleSaveStudioUrl(item.id)}
                          className="h-8 whitespace-nowrap shrink-0"
                        >
                          {savingStudioUrlId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin shrink-0" />
                          ) : (
                            <Save className="w-3.5 h-3.5 mr-1 shrink-0" />
                          )}
                          URL保存
                        </Button>
                        {item.studio_url && (
                          <a
                            href={item.studio_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-bold border border-sky-200 text-[#0284c7] hover:bg-sky-50 whitespace-nowrap shrink-0"
                          >
                            <span>STUDIO記事を開く</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>
      </Tabs>

      {/* プレビューモーダル */}
      <Dialog
        open={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null);
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {previewTarget && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#0284c7]" />
                  <span>{previewTarget.title}</span>
                </DialogTitle>
                <DialogDescription>
                  {previewTarget.area_label} / {previewTarget.target_profile} / slug:{' '}
                  {previewTarget.slug}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-xs text-slate-500">
                  ポータル側プレビューは noindex 設定済みです（正規公開先：STUDIO公式サイト）
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopyStudioHtml(previewTarget)}
                  className="whitespace-nowrap shrink-0 border-sky-200 text-[#0284c7] hover:bg-sky-50 hover:text-sky-700"
                >
                  {copiedId === previewTarget.id ? (
                    <>
                      <Check className="w-4 h-4 mr-1 shrink-0" />
                      コピー済
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 mr-1 shrink-0" />
                      STUDIO用HTMLコピー
                    </>
                  )}
                </Button>
              </div>
              <div className="space-y-4 text-sm">
                <div className="p-3 rounded-lg bg-sky-50 border border-sky-100 space-y-1">
                  <p className="font-bold text-[#0284c7]">30秒ファクトサマリー</p>
                  <p>課題: {previewTarget.fact_summary.before_issue}</p>
                  <p>
                    回数・期間: {previewTarget.fact_summary.sessions_count} /{' '}
                    {previewTarget.fact_summary.period}
                  </p>
                  <p>施設: {previewTarget.fact_summary.facility_type}</p>
                  <p>結果: {previewTarget.fact_summary.after_result}</p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 mb-1">受講前の課題</h4>
                  <p className="text-slate-700 whitespace-pre-line">
                    {previewTarget.body_sections.before_challenge}
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 mb-1">コーチ分析とアプローチ</h4>
                  <p className="text-slate-700 whitespace-pre-line">
                    {previewTarget.body_sections.coach_analysis_and_approach}
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 mb-1">受講後の変化</h4>
                  <p className="text-slate-700 whitespace-pre-line">
                    {previewTarget.body_sections.after_change}
                  </p>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 mb-1">受講者・保護者の声</h4>
                  <p className="text-slate-700 whitespace-pre-line">
                    {previewTarget.body_sections.parent_voice}
                  </p>
                </div>
                {previewTarget.faq_items?.length > 0 && (
                  <div>
                    <h4 className="font-bold text-slate-900 mb-1">FAQ</h4>
                    <div className="space-y-2">
                      {previewTarget.faq_items.map((faq, i) => (
                        <div key={i} className="p-2.5 rounded-lg bg-slate-50">
                          <p className="font-bold text-slate-800">Q. {faq.question}</p>
                          <p className="text-slate-600 mt-1">A. {faq.answer}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
