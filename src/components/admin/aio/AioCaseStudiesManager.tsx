'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Archive,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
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
import {
  archiveAioCaseStudyAction,
  deleteAioCaseStudyAction,
  publishAioCaseStudyAction,
  unpublishAioCaseStudyAction,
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

export function AioCaseStudiesManager({
  initialCases,
  recentLessons,
}: AioCaseStudiesManagerProps) {
  const [cases, setCases] = useState<AioCaseStudyRecord[]>(initialCases);
  const [activeTab, setActiveTab] = useState<'draft' | 'published' | 'archived' | 'all'>('draft');
  const [previewTarget, setPreviewTarget] = useState<AioCaseStudyRecord | null>(null);
  const [isPending, startTransition] = useTransition();

  // 新規生成フォーム状態
  const [memo, setMemo] = useState('');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('none');
  const [areaSlug, setAreaSlug] = useState<string>('minato');
  const [areaLabel, setAreaLabel] = useState<string>('港区');
  const [targetProfile, setTargetProfile] = useState<string>('');
  const [autoPublish, setAutoPublish] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState(false);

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

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedLessonId === 'none' && memo.trim().length < 5) {
      toast.error('レッスン報告を選択するか、5文字以上の指導メモを入力してください');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await fetch('/api/aio/generate-case-study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(selectedLessonId !== 'none' ? { lesson_id: selectedLessonId } : {}),
          ...(memo.trim() ? { memo: memo.trim() } : {}),
          area_slug: areaSlug,
          area_label: areaLabel.trim() || undefined,
          target_profile: targetProfile.trim() || undefined,
          auto_publish: autoPublish,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || '事例の生成に失敗しました');
        return;
      }

      const created = json.caseStudy as AioCaseStudyRecord;
      setCases((prev) => [created, ...prev]);
      setMemo('');
      setSelectedLessonId('none');
      setTargetProfile('');
      setActiveTab(created.status === 'published' ? 'published' : 'draft');
      toast.success(
        created.status === 'published'
          ? 'AIO指導事例を生成し、そのまま公開しました'
          : 'AIO指導事例のドラフトを生成しました'
      );
      if (Array.isArray(json.qualityWarnings) && json.qualityWarnings.length > 0) {
        toast.info(`確認メモ: ${json.qualityWarnings.join(' / ')}`);
      }
    } catch {
      toast.error('通信エラーが発生しました');
    } finally {
      setIsGenerating(false);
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
      toast.success('事例を公開しました（/cases・エリアLP・サイトマップを再生成）');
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
            レッスン報告や指導メモを完全匿名化し、AI検索向けの指導事例として確認・ワンクリック公開できます。
          </p>
        </div>
        <Link
          href="/cases"
          target="_blank"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold text-[#0284c7] bg-sky-50 hover:bg-sky-100 border border-sky-200 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <span>公開事例一覧を開く</span>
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

      {/* 新規生成フォーム */}
      <Card className="border-sky-200/80">
        <CardHeader>
          <CardTitle className="text-base sm:text-lg flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#0284c7] shrink-0" />
            <span>一次情報から AIO事例ドラフトを生成</span>
          </CardTitle>
          <CardDescription>
            直近のレッスン報告を選択するか、3行の指導メモを入力してください（氏名・連絡先等の個人情報は自動マスキングされます）。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="aio-lesson-select">元レッスン報告（任意）</Label>
                <Select value={selectedLessonId} onValueChange={setSelectedLessonId}>
                  <SelectTrigger id="aio-lesson-select">
                    <SelectValue placeholder="メモのみから生成" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">メモのみから生成</SelectItem>
                    {recentLessons.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {new Date(l.lesson_date).toLocaleDateString('ja-JP')} / {l.location}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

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
                <Label htmlFor="aio-area-label">表示用エリア名（詳細地名可）</Label>
                <Input
                  id="aio-area-label"
                  value={areaLabel}
                  onChange={(e) => setAreaLabel(e.target.value)}
                  placeholder="例: 港区芝浦"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="aio-target-profile">匿名属性（任意）</Label>
                <Input
                  id="aio-target-profile"
                  value={targetProfile}
                  onChange={(e) => setTargetProfile(e.target.value)}
                  placeholder="例: 小学3年生・男児（空欄時はメモから自動推定）"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoPublish}
                    onChange={(e) => setAutoPublish(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>生成後にそのまま公開する（チェックなしは下書き保存）</span>
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="aio-memo">3行指導メモ・補足情報</Label>
              <Textarea
                id="aio-memo"
                rows={4}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="例：&#10;・港区の公営プールで全4回（約1ヶ月）実施。顔つけが怖くクロール5mで止まっていた小学3年生。&#10;・息継ぎ時に頭が上がり腰が沈む癖を修正し、水面での鼻から息吐き＋片手クロールを反復。&#10;・4回目終了時に息継ぎ付きクロール25mを完泳し、保護者からも満足の声をいただいた。"
              />
            </div>

            <Button
              type="submit"
              disabled={isGenerating}
              className="bg-[#0284c7] hover:bg-sky-700 text-white"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  生成中...
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 mr-2" />
                  AIO指導事例を生成する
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
                        >
                          <Eye className="w-4 h-4 mr-1" />
                          内容確認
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
