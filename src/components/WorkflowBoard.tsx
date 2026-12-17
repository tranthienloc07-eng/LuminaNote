import { ArrowRight, CalendarPlus, Sparkles } from 'lucide-react';
import type { NoteItem, WorkflowStage } from '../types';
import { PRIORITY_LABELS, WORKFLOW_STAGE_META } from '../utils/workspaceLogic';
import { GlassButton, GlassCard } from './liquid-glass';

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
      <GlassCard
        material="clear"
        tint={0.74}
        blur={4}
        optics={{
          dark: {
            tintColor: '#0c152b',
            borderColor: '#ffffff',
            borderAlpha: 0.2,
            outlineAlpha: 0.2,
          },
        }}
        className="rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Quy trình xử lý ý tưởng & công việc dang dở
          </h2>
          <p className="text-xs text-slate-300/90 mt-0.5">
            Theo dõi mạch công việc từ lúc nảy ra ý tưởng đến khi hoàn tất và đưa lên lịch trình.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-200 font-mono-tabular shrink-0">
          <span>Tổng cộng: {notes.length} mục</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-300 font-semibold">
            Đang làm: {notes.filter((n) => n.stage === 'in_progress').length}
          </span>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {STAGES.map((stageKey, index) => {
          const meta = WORKFLOW_STAGE_META[stageKey];
          const stageNotes = notes.filter((n) => n.stage === stageKey);
          const nextStage = STAGES[index + 1] ?? null;

          return (
            <GlassCard
              key={stageKey}
              material="clear"
              tint={0.76}
              blur={4}
              specularSweep={false}
              optics={{
                dark: {
                  tintColor: '#0a1226',
                  borderColor: '#ffffff',
                  borderAlpha: 0.18,
                  outlineAlpha: 0.2,
                },
              }}
              role="region"
              aria-label={meta.label}
              className="rounded-2xl p-4 space-y-3"
            >
              <header className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.1]">
                <div>
                  <h3 className={`text-sm font-semibold ${meta.accentClass}`}>
                    0{index + 1}. {meta.label}
                  </h3>
                  <p className="text-xs text-slate-300/80 mt-0.5">{meta.description}</p>
                </div>
                <span className="font-mono-tabular text-sm font-semibold text-slate-100 px-2">
                  {stageNotes.length}
                </span>
              </header>

              {stageNotes.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Chưa có mục nào trong bước này
                </div>
              ) : (
                <div className="space-y-3">
                  {stageNotes.map((note) => {
                    const priorityColor =
                      note.priority === 'urgent'
                        ? 'text-rose-300 font-medium'
                        : note.priority === 'high'
                        ? 'text-amber-300 font-medium'
                        : 'text-slate-300';

                    return (
                      <GlassCard
                        key={note.id}
                        material="tinted"
                        className="rounded-xl bg-[#070d1c]/90 border border-white/[0.1] p-3.5 space-y-2.5 shadow-md shadow-slate-950/60"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                          <span className="truncate font-medium text-slate-200">{note.category || 'Chung'}</span>
                          <span aria-hidden="true" className="text-slate-500">·</span>
                          <span className={`shrink-0 ${priorityColor}`}>{PRIORITY_LABELS[note.priority]}</span>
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
                            <p className="text-xs text-slate-300/90 mt-1 line-clamp-2 leading-relaxed">
                              {note.content}
                            </p>
                          )}
                        </button>

                        {note.aiSummary && (
                          <div className="flex items-start gap-1.5 text-xs text-indigo-200">
                            <Sparkles className="w-3.5 h-3.5 text-indigo-300 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">{note.aiSummary}</span>
                          </div>
                        )}

                        <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                          {nextStage ? (
                            <GlassButton
                              material="tinted"
                              size="sm"
                              icon={<ArrowRight className="w-3.5 h-3.5" />}
                              iconPosition="end"
                              onClick={() => onMoveStage(note, nextStage)}
                              className="min-h-[34px] h-[34px] !px-2.5 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-cyan-200 text-xs font-medium"
                            >
                              Sang {WORKFLOW_STAGE_META[nextStage].shortLabel}
                            </GlassButton>
                          ) : (
                            <span className="text-xs text-emerald-300 font-medium px-1">Hoàn chỉnh</span>
                          )}

                          <GlassButton
                            material="clear"
                            size="sm"
                            tint={0.55}
                            onClick={() => onCreateDeadlineFromNote(note)}
                            aria-label={`Tạo lịch cho ${note.title}`}
                            icon={<CalendarPlus className="w-4 h-4" />}
                            iconPosition="start"
                            className="min-w-[34px] min-h-[34px] h-[34px] !px-0 !gap-0 rounded-lg text-slate-300 hover:text-cyan-200"
                          />
                        </div>
                      </GlassCard>
                    );
                  })}
                </div>
              )}
            </GlassCard>
          );
        })}
      </div>
    </div>
  );
}
