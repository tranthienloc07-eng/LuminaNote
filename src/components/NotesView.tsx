import { Calendar, CheckCircle2, Pin, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type { NoteItem, WorkflowStage } from '../types';
import { PRIORITY_LABELS, WORKFLOW_STAGE_META } from '../utils/workspaceLogic';

interface NotesViewProps {
  notes: NoteItem[];
  allNotesCount: number;
  searchQuery: string;
  stageFilter: WorkflowStage | 'all';
  categoryFilter: string | 'all';
  tagFilter: string | 'all';
  categories: string[];
  tags: string[];
  onSearchChange: (q: string) => void;
  onStageFilterChange: (stage: WorkflowStage | 'all') => void;
  onCategoryFilterChange: (category: string | 'all') => void;
  onTagFilterChange: (tag: string | 'all') => void;
  onSelectNote: (note: NoteItem) => void;
  onTogglePin: (note: NoteItem) => void;
  onAdvanceStage: (note: NoteItem) => void;
  onDeleteNote: (note: NoteItem) => void;
  onCreateDeadlineFromNote: (note: NoteItem) => void;
  onOpenNewNote: () => void;
}

const NEXT_STAGE_MAP: Record<WorkflowStage, WorkflowStage | null> = {
  idea: 'in_progress',
  in_progress: 'upcoming',
  upcoming: 'done',
  done: null,
};

export function NotesView({
  notes,
  allNotesCount,
  searchQuery,
  stageFilter,
  categoryFilter,
  tagFilter,
  categories,
  tags,
  onSearchChange,
  onStageFilterChange,
  onCategoryFilterChange,
  onTagFilterChange,
  onSelectNote,
  onTogglePin,
  onAdvanceStage,
  onDeleteNote,
  onCreateDeadlineFromNote,
  onOpenNewNote,
}: NotesViewProps) {
  return (
    <div className="space-y-5">
      {/* Filter & Search Toolbar */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="notes-search-input" className="sr-only">
              Tìm kiếm ghi chú theo tiêu đề, nội dung hoặc thẻ
            </label>
            <input
              id="notes-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm kiếm nhanh ghi chú, ý tưởng, thẻ hoặc tóm tắt AI..."
              className="w-full min-h-[44px] pl-10 pr-16 py-2 rounded-xl bg-slate-950/60 border border-white/10 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400/60"
            />
            <span
              aria-hidden="true"
              className="hidden sm:inline font-mono-tabular text-[11px] text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            >
              Ctrl+K
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="category-filter-select" className="sr-only">
              Lọc theo danh mục
            </label>
            <select
              id="category-filter-select"
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
            >
              <option value="all">Tất cả danh mục</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <label htmlFor="tag-filter-select" className="sr-only">
              Lọc theo thẻ
            </label>
            <select
              id="tag-filter-select"
              value={tagFilter}
              onChange={(e) => onTagFilterChange(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
            >
              <option value="all">Tất cả thẻ</option>
              {tags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Segmented Workflow Stage Filter Buttons */}
        <div
          className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pb-0.5"
          role="tablist"
          aria-label="Lọc theo giai đoạn quy trình"
        >
          <button
            type="button"
            role="tab"
            aria-selected={stageFilter === 'all'}
            onClick={() => onStageFilterChange('all')}
            className={`px-2.5 sm:px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              stageFilter === 'all'
                ? 'bg-cyan-400/15 text-cyan-200 border border-cyan-400/35'
                : 'text-slate-300 hover:text-slate-100 hover:bg-white/5 border border-transparent'
            }`}
          >
            Tất cả ({allNotesCount})
          </button>
          {(Object.keys(WORKFLOW_STAGE_META) as WorkflowStage[]).map((stageKey) => (
            <button
              key={stageKey}
              type="button"
              role="tab"
              aria-selected={stageFilter === stageKey}
              onClick={() => onStageFilterChange(stageKey)}
              className={`px-2.5 sm:px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                stageFilter === stageKey
                  ? 'bg-cyan-400/15 text-cyan-200 border border-cyan-400/35'
                  : 'text-slate-300 hover:text-slate-100 hover:bg-white/5 border border-transparent'
              }`}
            >
              {WORKFLOW_STAGE_META[stageKey].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Notes Grid */}
      {notes.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center space-y-3">
          <p className="text-base font-semibold text-slate-100">
            {allNotesCount === 0
              ? 'Không gian ghi chú đang trống'
              : 'Không tìm thấy ghi chú phù hợp'}
          </p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {allNotesCount === 0
              ? 'Bắt đầu bằng thanh ghi nhanh phía trên hoặc nhấn Tạo ghi chú mới để lưu ý tưởng đầu tiên của bạn.'
              : 'Thử thay đổi từ khóa tìm kiếm, đặt lại bộ lọc hoặc tạo nhanh một ghi chú mới cho ý tưởng của bạn.'}
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            {(searchQuery || stageFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onStageFilterChange('all');
                  onCategoryFilterChange('all');
                  onTagFilterChange('all');
                }}
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-medium transition-colors"
              >
                Xóa bộ lọc
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewNote}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              Tạo ghi chú mới
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {notes.map((note) => {
            const stageMeta = WORKFLOW_STAGE_META[note.stage];
            const nextStage = NEXT_STAGE_MAP[note.stage];
            const priorityColor =
              note.priority === 'urgent'
                ? 'text-rose-300'
                : note.priority === 'high'
                ? 'text-amber-300'
                : 'text-slate-400';

            return (
              <article
                key={note.id}
                className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-cyan-400/25 transition-colors"
              >
                <div className="space-y-3">
                  {/* Quiet inline metadata line (no pill enclosures) */}
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="flex items-center gap-2 min-w-0 truncate">
                      <span className={`font-medium ${stageMeta.accentClass}`}>
                        {stageMeta.shortLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{note.category || 'Chung'}</span>
                      <span aria-hidden="true">·</span>
                      <span className={priorityColor}>{PRIORITY_LABELS[note.priority]}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onTogglePin(note)}
                      aria-label={note.pinned ? `Bỏ ghim ${note.title}` : `Ghim ${note.title}`}
                      className={`min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors ${
                        note.pinned
                          ? 'text-cyan-300 bg-cyan-400/10'
                          : 'text-slate-500 hover:text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Title & Content */}
                  <button
                    type="button"
                    onClick={() => onSelectNote(note)}
                    className="text-left w-full group focus:outline-none"
                  >
                    <h3 className="text-base font-semibold text-slate-100 group-hover:text-cyan-200 transition-colors leading-snug line-clamp-2">
                      {note.title}
                    </h3>
                    <p className="text-sm text-slate-300/90 mt-2 leading-relaxed line-clamp-3">
                      {note.content || 'Chưa có nội dung chi tiết — nhấn để viết thêm hoặc dùng AI gợi ý.'}
                    </p>
                  </button>

                  {note.aiSummary && (
                    <div className="pt-2 border-t border-white/[0.06] text-xs text-indigo-200/90 flex items-start gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-300 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{note.aiSummary}</span>
                    </div>
                  )}

                  {/* Unboxed tags + dueDate metadata */}
                  {(note.tags.length > 0 || note.dueDate) && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                      {note.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => onTagFilterChange(tagFilter === tag ? 'all' : tag)}
                          className={`hover:text-cyan-300 transition-colors ${
                            tagFilter === tag ? 'text-cyan-300 font-medium' : 'text-slate-400'
                          }`}
                        >
                          #{tag}
                        </button>
                      ))}
                      {note.dueDate && (
                        <span className="font-mono-tabular text-slate-400 ml-auto">
                          Hạn {note.dueDate}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {nextStage ? (
                      <button
                        type="button"
                        onClick={() => onAdvanceStage(note)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-white/5 hover:bg-cyan-400/15 hover:text-cyan-200 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Sang {WORKFLOW_STAGE_META[nextStage].shortLabel}
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-300 font-medium px-1">
                        Đã hoàn thành
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onCreateDeadlineFromNote(note)}
                      aria-label={`Lên lịch deadline cho ${note.title}`}
                      title="Chuyển thành sự kiện / deadline"
                      className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-400 hover:text-cyan-200 hover:bg-white/5 transition-colors"
                    >
                      <Calendar className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(note)}
                      aria-label={`Xóa ghi chú ${note.title}`}
                      className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
