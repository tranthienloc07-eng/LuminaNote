import { ArrowRight, CalendarPlus, Sparkles } from 'lucide-react';
import type { NoteItem, WorkflowStage } from '../types';
import { PRIORITY_LABELS, WORKFLOW_STAGE_META } from '../utils/workspaceLogic';

interface WorkflowBoardProps {
  notes: NoteItem[];
  onSelectNote: (note: NoteItem) => void;
  onMoveStage: (note: NoteItem, targetStage: WorkflowStage) => void;
  onCreateDeadlineFromNote: (note: NoteItem) => void;
}

const STAGES: WorkflowStage[] = ['idea', 'in_progress', 'upcoming', 'done'];

export function WorkflowBoard({
  notes,
  onSelectNote,
  onMoveStage,
  onCreateDeadlineFromNote,
}: WorkflowBoardProps) {
  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Quy trình xử lý ý tưởng & công việc dang dở
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Theo dõi mạch công việc từ lúc nảy ra ý tưởng đến khi hoàn tất và đưa lên lịch trình.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-300 font-mono-tabular shrink-0">
          <span>Tổng cộng: {notes.length} mục</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-300">
            Đang làm: {notes.filter((n) => n.stage === 'in_progress').length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {STAGES.map((stageKey, index) => {
          const meta = WORKFLOW_STAGE_META[stageKey];
          const stageNotes = notes.filter((n) => n.stage === stageKey);
          const nextStage = STAGES[index + 1] ?? null;

          return (
            <section
              key={stageKey}
              className="glass-panel rounded-2xl p-4 space-y-3"
              aria-label={meta.label}
            >
              <header className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                <div>
                  <h3 className={`text-sm font-semibold ${meta.accentClass}`}>
                    0{index + 1}. {meta.label}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{meta.description}</p>
                </div>
                <span className="font-mono-tabular text-sm font-semibold text-slate-200 px-2">
                  {stageNotes.length}
                </span>
              </header>

              {stageNotes.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Chưa có mục nào trong bước này
                </div>
              ) : (
                <div className="space-y-3">
                  {stageNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-xl bg-slate-950/60 border border-white/[0.07] p-3.5 space-y-2.5 hover:border-cyan-400/25 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                        <span className="truncate">{note.category || 'Chung'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{PRIORITY_LABELS[note.priority]}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectNote(note)}
                        className="text-left w-full focus:outline-none group"
                      >
                        <h4 className="text-sm font-semibold text-slate-100 group-hover:text-cyan-200 transition-colors leading-snug">
                          {note.title}
                        </h4>
                        {note.content && (
                          <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                            {note.content}
                          </p>
                        )}
                      </button>

                      {note.aiSummary && (
                        <div className="flex items-start gap-1.5 text-xs text-indigo-300">
                          <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{note.aiSummary}</span>
                        </div>
                      )}

                      <div className="pt-2 border-t border-white/[0.05] flex items-center justify-between gap-2">
                        {nextStage ? (
                          <button
                            type="button"
                            onClick={() => onMoveStage(note, nextStage)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 min-h-[34px] px-2 rounded-lg hover:bg-cyan-400/10 transition-colors whitespace-nowrap"
                          >
                            <span>Sang {WORKFLOW_STAGE_META[nextStage].shortLabel}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-xs text-emerald-300 px-1">Hoàn chỉnh</span>
                        )}

                        <button
                          type="button"
                          onClick={() => onCreateDeadlineFromNote(note)}
                          aria-label={`Tạo lịch cho ${note.title}`}
                          className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-cyan-200 hover:bg-white/5 transition-colors"
                        >
                          <CalendarPlus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
