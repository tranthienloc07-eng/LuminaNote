import React, { useState } from 'react';
import { Plus, Sparkles, Tag, FolderOpen } from 'lucide-react';
import type { PriorityLevel, WorkflowStage } from '../types';
import { parseTagsInput, WORKFLOW_STAGE_META } from '../utils/workspaceLogic';
import { GlassButton, GlassCard, GlassInput } from './liquid-glass';

interface QuickCaptureBarProps {
  existingCategories: string[];
  onQuickSave: (payload: {
    title: string;
    content: string;
    stage: WorkflowStage;
    category: string;
    tags: string[];
    priority: PriorityLevel;
    dueDate?: string;
  }) => Promise<void>;
}

export function QuickCaptureBar({ existingCategories, onQuickSave }: QuickCaptureBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [stage, setStage] = useState<WorkflowStage>('idea');
  const [category, setCategory] = useState('Ý tưởng');
  const [tagsRaw, setTagsRaw] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [dueDate, setDueDate] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Hãy nhập tiêu đề hoặc ý tưởng nhanh trước khi lưu.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      await onQuickSave({
        title: title.trim(),
        content: content.trim(),
        stage,
        category: category.trim() || 'Chung',
        tags: parseTagsInput(tagsRaw),
        priority,
        dueDate: dueDate || undefined,
      });
      setTitle('');
      setContent('');
      setTagsRaw('');
      setDueDate('');
      setExpanded(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu ghi chú.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassCard
      material="clear"
      tint={0.72}
      blur={4}
      optics={{
        dark: {
          tintColor: '#0c152b',
          borderColor: '#67e8f9',
          borderAlpha: 0.24,
          outlineAlpha: 0.2,
        },
      }}
      className="rounded-2xl p-4 sm:p-5 shadow-lg shadow-slate-950/50"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="quick-note-title" className="sr-only">
              Ghi chú nhanh hoặc ý tưởng mới
            </label>
            <GlassInput
              id="quick-note-title"
              type="text"
              size="lg"
              value={title}
              onFocus={() => setExpanded(true)}
              onValueChange={(next) => {
                setTitle(next);
                if (errorMsg) setErrorMsg('');
              }}
              clearLabel="Xóa nội dung nhập nhanh"
              placeholder="Ghi chú nhanh ý tưởng, việc dang dở hoặc kế hoạch sắp tới..."
              optics={{
                dark: {
                  tintColor: '#070d1c',
                  tint: 0.78,
                  borderColor: '#67e8f9',
                  borderAlpha: 0.25,
                  outlineAlpha: 0.22,
                },
              }}
              className="w-full min-h-[44px]"
              inputClassName="sm:text-sm text-slate-100 placeholder:text-slate-400"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <GlassButton
              material="clear"
              size="md"
              tint={0.55}
              onClick={() => setExpanded((prev) => !prev)}
              className="min-h-[44px] !px-3.5 rounded-xl text-slate-200 text-xs font-medium"
            >
              {expanded ? 'Thu gọn' : 'Chi tiết & Thẻ'}
            </GlassButton>
            <GlassButton
              type="submit"
              material="tinted"
              size="md"
              disabled={saving}
              icon={<Plus className="w-4 h-4" />}
              iconPosition="start"
              className="min-h-[44px] !px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm shadow-lg shadow-cyan-500/20"
            >
              {saving ? 'Đang lưu...' : 'Lưu nhanh'}
            </GlassButton>
          </div>
        </div>

      {errorMsg && (
        <p role="alert" className="text-xs text-rose-300 font-medium px-1">
          {errorMsg}
        </p>
      )}

      {expanded && (
        <div className="pt-2 border-t border-white/[0.06] space-y-3">
          <div>
            <label htmlFor="quick-note-content" className="sr-only">
              Nội dung chi tiết
            </label>
            <textarea
              id="quick-note-content"
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Mô tả chi tiết, bối cảnh hoặc các bước cần làm..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/55 border border-white/10 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-slate-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                Giai đoạn quy trình
              </span>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as WorkflowStage)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                {(Object.keys(WORKFLOW_STAGE_META) as WorkflowStage[]).map((key) => (
                  <option key={key} value={key}>
                    {WORKFLOW_STAGE_META[key].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-400 flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-indigo-300" />
                Danh mục
              </span>
              <input
                type="text"
                list="quick-categories-list"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="VD: Sản phẩm, Công việc"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
              <datalist id="quick-categories-list">
                {Array.from(new Set(['Ý tưởng', 'Công việc', 'Sản phẩm', 'Học tập', ...existingCategories])).map(
                  (c) => (
                    <option key={c} value={c} />
                  )
                )}
              </datalist>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-400 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-emerald-300" />
                Thẻ (cách nhau dấu phẩy)
              </span>
              <input
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="AI, UX, ưu tiên"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Ưu tiên</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60"
                >
                  <option value="low">Thấp</option>
                  <option value="medium">Trung bình</option>
                  <option value="high">Cao</option>
                  <option value="urgent">Khẩn cấp</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Ngày mục tiêu</span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full min-h-[42px] px-2 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60"
                />
              </label>
            </div>
          </div>
        </div>
      )}
      </form>
    </GlassCard>
  );
}
