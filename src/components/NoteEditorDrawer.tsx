import React, { useEffect, useState } from 'react';
import { CalendarPlus, Lightbulb, Plus, Sparkles, Wand2, X } from 'lucide-react';
import type {
  AiSuggestResult,
  AiSummaryResult,
  NoteItem,
  PriorityLevel,
  WorkflowStage,
} from '../types';
import { parseTagsInput, sanitizeTags, WORKFLOW_STAGE_META } from '../utils/workspaceLogic';

interface NoteEditorDrawerProps {
  open: boolean;
  note: NoteItem | null;
  recentTitles: string[];
  onClose: () => void;
  onSave: (
    payload: {
      id?: string;
      title: string;
      content: string;
      stage: WorkflowStage;
      category: string;
      tags: string[];
      priority: PriorityLevel;
      dueDate?: string;
      pinned: boolean;
      aiSummary?: string;
      aiSuggestions?: string[];
    }
  ) => Promise<void>;
  onCreateSuggestedNote: (payload: {
    title: string;
    content: string;
    stage: WorkflowStage;
    category: string;
    dueDate?: string;
  }) => Promise<void>;
  onCreateDeadlineFromNote: (noteTitle: string, noteContent: string, dueDate?: string) => void;
}

export function NoteEditorDrawer({
  open,
  note,
  recentTitles,
  onClose,
  onSave,
  onCreateSuggestedNote,
  onCreateDeadlineFromNote,
}: NoteEditorDrawerProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [stage, setStage] = useState<WorkflowStage>('idea');
  const [category, setCategory] = useState('Ý tưởng');
  const [tagsText, setTagsText] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [dueDate, setDueDate] = useState('');
  const [pinned, setPinned] = useState(false);
  const [aiSummary, setAiSummary] = useState('');
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);

  const [aiLoading, setAiLoading] = useState<'summarize' | 'suggest' | null>(null);
  const [summaryResult, setSummaryResult] = useState<AiSummaryResult | null>(null);
  const [suggestResult, setSuggestResult] = useState<AiSuggestResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(note?.title ?? '');
    setContent(note?.content ?? '');
    setStage(note?.stage ?? 'idea');
    setCategory(note?.category ?? 'Ý tưởng');
    setTagsText(note?.tags.join(', ') ?? '');
    setPriority(note?.priority ?? 'medium');
    setDueDate(note?.dueDate ?? '');
    setPinned(note?.pinned ?? false);
    setAiSummary(note?.aiSummary ?? '');
    setAiSuggestions(note?.aiSuggestions ?? []);
    setSummaryResult(null);
    setSuggestResult(null);
    setErrorMsg('');
  }, [open, note]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Tiêu đề ghi chú không được để trống.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      await onSave({
        id: note?.id,
        title: title.trim(),
        content: content.trim(),
        stage,
        category: category.trim() || 'Chung',
        tags: parseTagsInput(tagsText),
        priority,
        dueDate: dueDate || undefined,
        pinned,
        aiSummary: aiSummary.trim() || undefined,
        aiSuggestions: aiSuggestions.length > 0 ? aiSuggestions : undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi lưu ghi chú.');
    } finally {
      setSaving(false);
    }
  };

  const handleSummarize = async () => {
    if (!title.trim() || !content.trim()) {
      setErrorMsg('Cần có cả tiêu đề và nội dung ghi chú để AI tóm tắt.');
      return;
    }
    setErrorMsg('');
    setAiLoading('summarize');
    try {
      const res = await fetch('/api/ai/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content, stage, category }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Lỗi tóm tắt AI.');
      }
      setSummaryResult(data);
      if (data.summary) setAiSummary(data.summary);
      if (Array.isArray(data.nextActions)) {
        setAiSuggestions(data.nextActions.slice(0, 6));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gọi AI tóm tắt.');
    } finally {
      setAiLoading(null);
    }
  };

  const handleSuggestIdeas = async () => {
    if (!title.trim() && !content.trim()) {
      setErrorMsg('Hãy nhập ít nhất tiêu đề hoặc vài dòng mô tả để AI gợi ý ý tưởng.');
      return;
    }
    setErrorMsg('');
    setAiLoading('suggest');
    try {
      const res = await fetch('/api/ai/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content, stage, category, recentTitles }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Lỗi gợi ý ý tưởng AI.');
      }
      setSuggestResult(data);
      if (data.recommendedCategory && (!category || category === 'Chung' || category === 'Ý tưởng')) {
        setCategory(data.recommendedCategory);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gọi AI gợi ý ý tưởng.');
    } finally {
      setAiLoading(null);
    }
  };

  const applySuggestedTags = (newTags: string[]) => {
    const merged = sanitizeTags([...parseTagsInput(tagsText), ...newTags]);
    setTagsText(merged.join(', '));
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={note ? 'Chỉnh sửa ghi chú' : 'Tạo ghi chú mới'}
    >
      <div className="glass-panel-elevated w-full max-w-2xl h-full flex flex-col border-l border-white/10 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-base font-semibold text-slate-100">
            {note ? 'Chi tiết & Trợ lý AI ghi chú' : 'Tạo ghi chú mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng trình soạn thảo ghi chú"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/15 border border-rose-400/30 px-4 py-3 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Tiêu đề</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nhập tiêu đề ghi chú hoặc ý tưởng..."
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Nội dung & ghi chép</span>
              <textarea
                rows={6}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Viết chi tiết ý tưởng, tiến độ dang dở, tài liệu tham khảo..."
                className="w-full px-4 py-3 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-cyan-400/60"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Giai đoạn quy trình</span>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as WorkflowStage)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                {(Object.keys(WORKFLOW_STAGE_META) as WorkflowStage[]).map((k) => (
                  <option key={k} value={k}>
                    {WORKFLOW_STAGE_META[k].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Mức ưu tiên</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                <option value="low">Thấp</option>
                <option value="medium">Trung bình</option>
                <option value="high">Cao</option>
                <option value="urgent">Khẩn cấp</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Danh mục phân loại</span>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="VD: Sản phẩm, Học tập"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Ngày mục tiêu</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="sm:col-span-2 block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Thẻ gắn (tối đa 10)</span>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="AI, UX, sprint, deadline"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl bg-slate-950/50 border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="w-4 h-4 accent-cyan-400"
              />
              <span className="text-xs font-medium text-slate-200">Ghim lên đầu</span>
            </label>
          </div>

          {/* AI Workspace Section */}
          <div className="rounded-2xl border border-indigo-400/25 bg-indigo-950/20 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-300" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Trợ lý AI tóm tắt & gợi ý ý tưởng
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSummarize}
                  disabled={aiLoading !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-indigo-400/20 hover:bg-indigo-400/30 border border-indigo-400/35 text-indigo-100 text-xs font-medium transition-colors disabled:opacity-50"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  {aiLoading === 'summarize' ? 'Đang tóm tắt...' : 'Tóm tắt AI'}
                </button>
                <button
                  type="button"
                  onClick={handleSuggestIdeas}
                  disabled={aiLoading !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/35 text-cyan-100 text-xs font-medium transition-colors disabled:opacity-50"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  {aiLoading === 'suggest' ? 'Đang gợi ý...' : 'Gợi ý ý tưởng'}
                </button>
              </div>
            </div>

            {aiSummary && (
              <div className="rounded-xl bg-slate-950/60 border border-white/[0.06] p-3.5 space-y-1.5">
                <p className="text-xs font-medium text-indigo-300">Tóm tắt đã lưu</p>
                <p className="text-xs text-slate-200 leading-relaxed">{aiSummary}</p>
              </div>
            )}

            {summaryResult && (
              <div className="rounded-xl bg-slate-950/70 border border-indigo-400/20 p-4 space-y-3">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-indigo-200">Điểm chính & Hành động</p>
                  <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside">
                    {summaryResult.keyPoints?.map((pt, idx) => (
                      <li key={idx}>{pt}</li>
                    ))}
                  </ul>
                </div>

                {summaryResult.nextActions?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-cyan-200">Bước tiếp theo đề xuất</p>
                    <ul className="space-y-1.5">
                      {summaryResult.nextActions.map((act, idx) => (
                        <li
                          key={idx}
                          className="text-xs text-slate-200 flex items-center justify-between gap-2"
                        >
                          <span>• {act}</span>
                          <button
                            type="button"
                            onClick={() => onCreateDeadlineFromNote(act, `Tách từ ghi chú: ${title}`, dueDate)}
                            className="text-cyan-300 hover:text-cyan-200 whitespace-nowrap shrink-0 underline underline-offset-2"
                          >
                            + Lên lịch
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {summaryResult.suggestedTags?.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                    <span className="text-xs text-slate-400">
                      Thẻ gợi ý: {summaryResult.suggestedTags.map((t) => `#${t}`).join(' · ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => applySuggestedTags(summaryResult.suggestedTags)}
                      className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
                    >
                      + Áp dụng thẻ
                    </button>
                  </div>
                )}
              </div>
            )}

            {suggestResult && suggestResult.ideas?.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-cyan-200">
                  Ý tưởng mở rộng đề xuất (Danh mục: {suggestResult.recommendedCategory})
                </p>
                {suggestResult.ideas.map((idea, idx) => {
                  const stageVal: WorkflowStage =
                    idea.recommendedStage === 'in_progress' ||
                    idea.recommendedStage === 'upcoming' ||
                    idea.recommendedStage === 'done'
                      ? idea.recommendedStage
                      : 'idea';
                  const targetDate = new Date(
                    Date.now() + Math.max(1, idea.suggestedDeadlineDays || 3) * 86400000
                  )
                    .toISOString()
                    .slice(0, 10);

                  return (
                    <div
                      key={idx}
                      className="rounded-xl bg-slate-950/70 border border-white/[0.08] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-slate-100">{idea.title}</p>
                        <p className="text-xs text-slate-400 leading-relaxed">{idea.rationale}</p>
                        <p className="text-xs text-cyan-300/90 font-mono-tabular">
                          {WORKFLOW_STAGE_META[stageVal].shortLabel} · Hoàn thành trong {idea.suggestedDeadlineDays} ngày
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onCreateSuggestedNote({
                            title: idea.title,
                            content: idea.rationale,
                            stage: stageVal,
                            category: suggestResult.recommendedCategory || category || 'Ý tưởng',
                            dueDate: targetDate,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 text-cyan-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tạo ghi chú
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Save / Convert */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => onCreateDeadlineFromNote(title || 'Sự kiện mới', content, dueDate)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium transition-colors"
            >
              <CalendarPlus className="w-4 h-4 text-cyan-300" />
              Đưa lên lịch / Deadline
            </button>

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm font-medium transition-colors"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {saving ? 'Đang lưu...' : 'Lưu ghi chú'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
