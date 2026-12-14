import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiDeadlinePlan,
  EventType,
  GoogleTaskItem,
  PriorityLevel,
  WorkspaceEvent,
} from '../types';
import {
  EVENT_TYPE_LABELS,
  formatCountdownLabel,
  getDeadlineUrgency,
  PRIORITY_LABELS,
  sortEventsForDeadlineView,
} from '../utils/workspaceLogic';
import { GoogleSignInButton } from './GoogleSignInButton';

interface EventsDeadlinesViewProps {
  events: WorkspaceEvent[];
  nowMs: number;
  prefillDate?: string;
  prefillTitle?: string;
  prefillDescription?: string;
  prefillLinkedNoteId?: string;
  isSignedIn: boolean;
  hasWorkspaceToken: boolean;
  defaultNotifyLeadMinutes?: number;
  googleTasks: GoogleTaskItem[];
  loadingGoogleTasks: boolean;
  onGoogleSignIn: () => void;
  onRefreshGoogleTasks: () => void;
  onCreateEvent: (payload: {
    title: string;
    description: string;
    startAt: string;
    dueAt: string;
    eventType: EventType;
    priority: PriorityLevel;
    notifyBeforeMinutes: number;
    linkedNoteId?: string;
  }) => Promise<void>;
  onToggleCompleteEvent: (ev: WorkspaceEvent) => void;
  onDeleteEvent: (ev: WorkspaceEvent) => void;
  onPushEventToGoogleCalendar: (ev: WorkspaceEvent) => void;
  onPushEventToGoogleTasks: (ev: WorkspaceEvent) => void;
  onCreateGoogleTask: (title: string, dueIso?: string) => void;
  onToggleGoogleTask: (task: GoogleTaskItem) => void;
  onDeleteGoogleTask: (task: GoogleTaskItem) => void;
}

const LEAD_TIME_OPTIONS = [
  { value: 15, label: 'Trước 15 phút' },
  { value: 30, label: 'Trước 30 phút' },
  { value: 60, label: 'Trước 1 giờ' },
  { value: 120, label: 'Trước 2 giờ' },
  { value: 360, label: 'Trước 6 giờ' },
  { value: 1440, label: 'Trước 1 ngày' },
  { value: 2880, label: 'Trước 2 ngày' },
];

function defaultLocalDatetime(offsetHours: number, dateOverride?: string): string {
  if (dateOverride) {
    return `${dateOverride.slice(0, 10)}T09:00`;
  }
  const d = new Date(Date.now() + offsetHours * 3600000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventsDeadlinesView({
  events,
  nowMs,
  prefillDate,
  prefillTitle,
  prefillDescription,
  prefillLinkedNoteId,
  isSignedIn,
  hasWorkspaceToken,
  defaultNotifyLeadMinutes = 60,
  googleTasks,
  loadingGoogleTasks,
  onGoogleSignIn,
  onRefreshGoogleTasks,
  onCreateEvent,
  onToggleCompleteEvent,
  onDeleteEvent,
  onPushEventToGoogleCalendar,
  onPushEventToGoogleTasks,
  onCreateGoogleTask,
  onToggleGoogleTask,
  onDeleteGoogleTask,
}: EventsDeadlinesViewProps) {
  const [title, setTitle] = useState(prefillTitle || '');
  const [description, setDescription] = useState(prefillDescription || '');
  const [dueLocal, setDueLocal] = useState(() => defaultLocalDatetime(4, prefillDate));
  const [eventType, setEventType] = useState<EventType>('deadline');
  const [priority, setPriority] = useState<PriorityLevel>('high');
  const [notifyBeforeMinutes, setNotifyBeforeMinutes] = useState(defaultNotifyLeadMinutes);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [aiPlan, setAiPlan] = useState<AiDeadlinePlan | null>(null);
  const [planningAi, setPlanningAi] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const sortedEvents = sortEventsForDeadlineView(events);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Hãy nhập tên sự kiện hoặc đầu việc cần hoàn thành sớm.');
      return;
    }
    const dueMs = Date.parse(dueLocal);
    if (Number.isNaN(dueMs)) {
      setErrorMsg('Hãy chọn ngày và giờ hạn chót hợp lệ.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      const startIso = new Date(dueMs - 3600000).toISOString();
      const dueIso = new Date(dueMs).toISOString();
      await onCreateEvent({
        title: title.trim(),
        description: description.trim(),
        startAt: startIso,
        dueAt: dueIso,
        eventType,
        priority,
        notifyBeforeMinutes,
        linkedNoteId: prefillLinkedNoteId,
      });
      setTitle('');
      setDescription('');
      setAiPlan(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tạo sự kiện.');
    } finally {
      setSaving(false);
    }
  };

  const handleAiPlanDeadline = async () => {
    if (!title.trim()) {
      setErrorMsg('Nhập tên sự kiện hoặc deadline trước để AI lập kế hoạch sớm.');
      return;
    }
    setErrorMsg('');
    setPlanningAi(true);
    try {
      const res = await fetch('/api/ai/plan-deadline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description, dueAt: dueLocal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi lập kế hoạch AI.');
      setAiPlan(data);
      if (data.recommendedLeadMinutes) {
        setNotifyBeforeMinutes(data.recommendedLeadMinutes);
      }
      if (Array.isArray(data.checklist) && data.checklist.length > 0 && !description.trim()) {
        setDescription(data.checklist.map((step: string, i: number) => `${i + 1}. ${step}`).join('\n'));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gọi AI lập kế hoạch.');
    } finally {
      setPlanningAi(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Create Early Deadline + Priority Timeline */}
      <div className="xl:col-span-8 space-y-5">
        <form onSubmit={handleSubmit} className="glass-panel-elevated rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Lên lịch sự kiện & công việc cần xong sớm
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Đặt mốc thông báo trước để chủ động xử lý trước khi sát deadline.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAiPlanDeadline}
              disabled={planningAi}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-indigo-400/20 hover:bg-indigo-400/30 border border-indigo-400/35 text-indigo-100 text-xs font-medium transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {planningAi ? 'Đang phân tích...' : 'AI Lập kế hoạch sớm'}
            </button>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs text-rose-300 font-medium">
              {errorMsg}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 block space-y-1">
              <span className="text-xs text-slate-300">Tên sự kiện / Deadline</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Hoàn tất bài thuyết trình trước 16h..."
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-300">Thời hạn hoàn thành</span>
              <input
                type="datetime-local"
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-300 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-cyan-300" />
                Thông báo trước hạn
              </span>
              <select
                value={notifyBeforeMinutes}
                onChange={(e) => setNotifyBeforeMinutes(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                {LEAD_TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-300">Loại mục</span>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as EventType)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                <option value="deadline">Deadline gấp</option>
                <option value="event">Sự kiện</option>
                <option value="milestone">Cột mốc</option>
                <option value="task">Đầu việc</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-slate-300">Độ ưu tiên</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                <option value="urgent">Khẩn cấp</option>
                <option value="high">Cao</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
              </select>
            </label>

            <label className="sm:col-span-2 block space-y-1">
              <span className="text-xs text-slate-300">Ghi chú chuẩn bị sớm</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Các đầu việc nhỏ cần xong sớm để không trễ hạn..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              />
            </label>
          </div>

          {aiPlan && (
            <div className="rounded-xl bg-indigo-950/30 border border-indigo-400/25 p-3.5 space-y-2 text-xs">
              <p className="font-semibold text-indigo-200">
                Đề xuất chuẩn bị sớm · Nhắc trước {aiPlan.recommendedLeadMinutes} phút
              </p>
              <ul className="space-y-1 text-slate-200 list-disc list-inside">
                {aiPlan.checklist.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
              <p className="text-amber-200/90">Lưu ý: {aiPlan.riskNote}</p>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm transition-colors disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Đang lưu...' : 'Tạo sự kiện & Đặt nhắc'}
            </button>
          </div>
        </form>

        {/* Events & Deadlines List */}
        <section className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Danh sách theo độ khẩn cấp ({sortedEvents.length})
            </h3>
          </div>

          {sortedEvents.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              Chưa có sự kiện hoặc deadline nào. Hãy tạo mục đầu tiên ở biểu mẫu phía trên.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {sortedEvents.map((ev) => {
                const urgency = getDeadlineUrgency(ev, nowMs);
                const countdown = formatCountdownLabel(ev.dueAt, nowMs, ev.completed);
                const urgencyLabel =
                  urgency === 'completed'
                    ? 'Hoàn thành'
                    : urgency === 'overdue'
                    ? 'Quá hạn'
                    : urgency === 'urgent'
                    ? 'Cần xong sớm'
                    : urgency === 'soon'
                    ? 'Sắp tới'
                    : 'Đã lên lịch';
                const urgencyColor =
                  urgency === 'completed'
                    ? 'text-emerald-300'
                    : urgency === 'overdue'
                    ? 'text-rose-300'
                    : urgency === 'urgent'
                    ? 'text-amber-300'
                    : 'text-cyan-300';

                return (
                  <div
                    key={ev.id}
                    className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onToggleCompleteEvent(ev)}
                        aria-label={
                          ev.completed
                            ? `Đánh dấu chưa xong ${ev.title}`
                            : `Đánh dấu hoàn thành ${ev.title}`
                        }
                        className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-cyan-300 hover:bg-white/5 shrink-0"
                      >
                        {ev.completed ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        ) : (
                          <Circle className="w-5 h-5 text-slate-400" />
                        )}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className={`font-medium ${urgencyColor}`}>{urgencyLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{EVENT_TYPE_LABELS[ev.eventType]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{PRIORITY_LABELS[ev.priority]}</span>
                        </div>
                        <h4
                          className={`text-sm font-semibold ${
                            ev.completed ? 'line-through text-slate-500' : 'text-slate-100'
                          }`}
                        >
                          {ev.title}
                        </h4>
                        {ev.description && (
                          <p className="text-xs text-slate-400 line-clamp-2">{ev.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono-tabular">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-cyan-300" />
                            {new Date(ev.dueAt).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Nhắc trước {ev.notifyBeforeMinutes}p</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0 pl-12 sm:pl-0">
                      <span className={`font-mono-tabular text-xs font-semibold ${urgencyColor}`}>
                        {countdown}
                      </span>

                      {hasWorkspaceToken && !ev.googleCalendarEventId && (
                        <button
                          type="button"
                          onClick={() => onPushEventToGoogleCalendar(ev)}
                          className="px-2.5 py-1.5 min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 text-xs text-cyan-200 transition-colors whitespace-nowrap"
                        >
                          + Calendar
                        </button>
                      )}
                      {hasWorkspaceToken && !ev.googleTaskId && (
                        <button
                          type="button"
                          onClick={() => onPushEventToGoogleTasks(ev)}
                          className="px-2.5 py-1.5 min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 text-xs text-indigo-200 transition-colors whitespace-nowrap"
                        >
                          + Tasks
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDeleteEvent(ev)}
                        aria-label={`Xóa sự kiện ${ev.title}`}
                        className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right: Google Tasks Live Integration */}
      <aside className="xl:col-span-4 glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Google Tasks</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Đồng bộ đầu việc cần hoàn thành với Google Tasks
            </p>
          </div>
          {hasWorkspaceToken && (
            <button
              type="button"
              onClick={onRefreshGoogleTasks}
              disabled={loadingGoogleTasks}
              aria-label="Làm mới Google Tasks"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loadingGoogleTasks ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        {!isSignedIn ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              Kết nối tài khoản Google để xem, thêm mới và đánh dấu hoàn thành các đầu việc trên Google Tasks.
            </p>
            <GoogleSignInButton onClick={onGoogleSignIn} />
          </div>
        ) : (
          <div className="space-y-3">
            {!hasWorkspaceToken && (
              <div className="rounded-xl bg-slate-950/60 border border-cyan-400/20 p-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-300">
                  Đang xem danh sách đã lưu. Làm mới kết nối để thêm hoặc cập nhật trực tiếp.
                </p>
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="px-3 py-1.5 min-h-[36px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-cyan-200 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Làm mới Tasks
                </button>
              </div>
            )}

            {hasWorkspaceToken && (
              <div className="flex gap-2">
                <label htmlFor="new-google-task-input" className="sr-only">
                  Thêm đầu việc vào Google Tasks
                </label>
                <input
                  id="new-google-task-input"
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Thêm việc vào Google Tasks..."
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTaskTitle.trim()) return;
                    onCreateGoogleTask(newTaskTitle.trim());
                    setNewTaskTitle('');
                  }}
                  className="px-3 py-2 min-h-[42px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold whitespace-nowrap"
                >
                  Thêm
                </button>
              </div>
            )}

            {googleTasks.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                {loadingGoogleTasks
                  ? 'Đang tải Google Tasks...'
                  : hasWorkspaceToken
                  ? 'Danh sách Google Tasks hiện đang trống.'
                  : 'Chưa có đầu việc Google Tasks được lưu cho phiên này.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {googleTasks.map((task) => {
                  const done = task.status === 'completed';
                  return (
                    <div
                      key={task.id}
                      className="rounded-xl bg-slate-950/60 border border-white/[0.06] p-3 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => (hasWorkspaceToken ? onToggleGoogleTask(task) : onGoogleSignIn())}
                        className="flex items-center gap-2.5 text-left min-w-0 flex-1 min-h-[36px]"
                      >
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span
                          className={`text-xs truncate ${
                            done ? 'line-through text-slate-500' : 'text-slate-100'
                          }`}
                        >
                          {task.title}
                        </span>
                      </button>

                      {hasWorkspaceToken && (
                        <button
                          type="button"
                          onClick={() => onDeleteGoogleTask(task)}
                          aria-label={`Xóa công việc ${task.title} khỏi Google Tasks`}
                          className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
