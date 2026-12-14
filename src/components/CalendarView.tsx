import { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { GoogleCalendarEventItem, NoteItem, WorkspaceEvent } from '../types';
import {
  buildCalendarGrid,
  EVENT_TYPE_LABELS,
  formatCountdownLabel,
  toLocalDateKey,
} from '../utils/workspaceLogic';
import { GoogleSignInButton } from './GoogleSignInButton';

interface CalendarViewProps {
  events: WorkspaceEvent[];
  notes: NoteItem[];
  nowMs: number;
  isSignedIn: boolean;
  hasWorkspaceToken: boolean;
  googleCalendarEvents: GoogleCalendarEventItem[];
  loadingGoogleCalendar: boolean;
  onGoogleSignIn: () => void;
  onRefreshGoogleCalendar: () => void;
  onCreateEventForDate: (dateKey: string) => void;
  onPushToGoogleCalendar: (ev: WorkspaceEvent) => void;
  onDeleteGoogleCalendarEvent: (item: GoogleCalendarEventItem) => void;
  onToggleCompleteEvent: (ev: WorkspaceEvent) => void;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function CalendarView({
  events,
  notes,
  nowMs,
  isSignedIn,
  hasWorkspaceToken,
  googleCalendarEvents,
  loadingGoogleCalendar,
  onGoogleSignIn,
  onRefreshGoogleCalendar,
  onCreateEventForDate,
  onPushToGoogleCalendar,
  onDeleteGoogleCalendarEvent,
  onToggleCompleteEvent,
}: CalendarViewProps) {
  const todayKey = toLocalDateKey(new Date(nowMs));
  const initialDate = new Date(nowMs);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);

  const cells = useMemo(
    () => buildCalendarGrid(viewYear, viewMonth, events, notes, todayKey),
    [viewYear, viewMonth, events, notes, todayKey]
  );

  const selectedCell = cells.find((c) => c.dateKey === selectedDateKey) ?? cells.find((c) => c.isToday);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('vi-VN', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Monthly Grid */}
      <section className="xl:col-span-8 glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CalendarIcon className="w-5 h-5 text-cyan-300" />
            <h2 className="text-base sm:text-lg font-semibold text-slate-100 capitalize">
              {monthLabel}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const d = new Date(nowMs);
                setViewYear(d.getFullYear());
                setViewMonth(d.getMonth());
                setSelectedDateKey(todayKey);
              }}
              className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors"
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Tháng trước"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Tháng sau"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-slate-400 pb-1">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1.5">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((cell) => {
            const isSelected = cell.dateKey === selectedDateKey;
            const totalItems = cell.events.length + cell.notes.length;

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => setSelectedDateKey(cell.dateKey)}
                className={`min-h-[74px] sm:min-h-[88px] p-2 rounded-xl border text-left flex flex-col justify-between transition-colors ${
                  isSelected
                    ? 'bg-cyan-400/15 border-cyan-400/45 text-slate-100'
                    : cell.isToday
                    ? 'bg-indigo-500/15 border-indigo-400/35 text-slate-100'
                    : cell.inCurrentMonth
                    ? 'bg-slate-950/50 border-white/[0.06] text-slate-200 hover:border-white/20'
                    : 'bg-slate-950/20 border-transparent text-slate-600 hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-mono-tabular text-xs font-semibold">
                    {cell.dayNumber}
                  </span>
                  {totalItems > 0 && (
                    <span className="font-mono-tabular text-[11px] text-cyan-300">
                      {totalItems}
                    </span>
                  )}
                </div>

                <div className="space-y-0.5 w-full overflow-hidden">
                  {cell.events.slice(0, 2).map((ev) => (
                    <p
                      key={ev.id}
                      className={`text-[11px] truncate ${
                        ev.completed
                          ? 'text-slate-500 line-through'
                          : ev.priority === 'urgent'
                          ? 'text-rose-300'
                          : 'text-cyan-200'
                      }`}
                    >
                      {ev.title}
                    </p>
                  ))}
                  {cell.events.length === 0 &&
                    cell.notes.slice(0, 1).map((n) => (
                      <p key={n.id} className="text-[11px] truncate text-indigo-200">
                        {n.title}
                      </p>
                    ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Right Day Agenda & Google Calendar */}
      <aside className="xl:col-span-4 space-y-5">
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Lịch ngày {selectedDateKey}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Công việc & ghi chú cần theo dõi trong ngày
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCreateEventForDate(selectedDateKey)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm lịch
            </button>
          </div>

          {!selectedCell || (selectedCell.events.length === 0 && selectedCell.notes.length === 0) ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Không có sự kiện hay ghi chú mục tiêu nào vào ngày này.
            </p>
          ) : (
            <div className="space-y-2.5">
              {selectedCell.events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl bg-slate-950/60 border border-white/[0.07] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleCompleteEvent(ev)}
                      className="text-left text-xs font-semibold text-slate-100 hover:text-cyan-200 flex-1"
                    >
                      <span className={ev.completed ? 'line-through text-slate-500' : ''}>
                        {ev.title}
                      </span>
                    </button>
                    <span className="font-mono-tabular text-[11px] text-amber-300 shrink-0">
                      {formatCountdownLabel(ev.dueAt, nowMs, ev.completed)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      {EVENT_TYPE_LABELS[ev.eventType]} · Nhắc trước {ev.notifyBeforeMinutes}p
                    </span>
                    {hasWorkspaceToken && !ev.googleCalendarEventId && (
                      <button
                        type="button"
                        onClick={() => onPushToGoogleCalendar(ev)}
                        className="text-cyan-300 hover:text-cyan-200 font-medium whitespace-nowrap"
                      >
                        + Gửi lên Google Calendar
                      </button>
                    )}
                    {ev.googleCalendarEventId && (
                      <span className="text-emerald-300">Đã đồng bộ</span>
                    )}
                  </div>
                </div>
              ))}

              {selectedCell.notes.map((note) => (
                <div
                  key={note.id}
                  className="rounded-xl bg-indigo-950/25 border border-indigo-400/20 p-3 space-y-1"
                >
                  <p className="text-xs text-indigo-300 font-medium">Ghi chú mục tiêu</p>
                  <p className="text-xs font-semibold text-slate-100">{note.title}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Google Calendar Sync Panel */}
        <div className="glass-panel rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Google Calendar</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Sự kiện sắp tới từ lịch Google của bạn
              </p>
            </div>
            {hasWorkspaceToken && (
              <button
                type="button"
                onClick={onRefreshGoogleCalendar}
                disabled={loadingGoogleCalendar}
                aria-label="Làm mới Google Calendar"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loadingGoogleCalendar ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>

          {!isSignedIn ? (
            <div className="space-y-3 pt-1">
              <p className="text-xs text-slate-300 leading-relaxed">
                Đăng nhập Google để xem trực tiếp sự kiện Google Calendar và đẩy deadline quan trọng sang lịch của bạn.
              </p>
              <GoogleSignInButton onClick={onGoogleSignIn} />
            </div>
          ) : (
            <div className="space-y-3">
              {!hasWorkspaceToken && (
                <div className="rounded-xl bg-slate-950/60 border border-cyan-400/20 p-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-300">
                    Đang hiển thị lịch đã lưu. Làm mới kết nối nếu muốn cập nhật trực tiếp.
                  </p>
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    className="px-3 py-1.5 min-h-[36px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-cyan-200 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    Làm mới Calendar
                  </button>
                </div>
              )}

              {googleCalendarEvents.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  {loadingGoogleCalendar
                    ? 'Đang tải sự kiện từ Google Calendar...'
                    : hasWorkspaceToken
                    ? 'Chưa có sự kiện nào sắp tới trên Google Calendar.'
                    : 'Chưa có lịch Google Calendar được lưu cho phiên này.'}
                </p>
              ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {googleCalendarEvents.map((item) => {
                const startText = item.start?.dateTime
                  ? new Date(item.start.dateTime).toLocaleString('vi-VN', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : item.start?.date || 'Cả ngày';

                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-slate-950/60 border border-white/[0.06] p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-slate-100 truncate">
                        {item.summary || '(Không có tiêu đề)'}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-slate-400">
                        {startText}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.htmlLink && (
                        <a
                          href={item.htmlLink}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Mở ${item.summary} trên Google Calendar`}
                          className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-cyan-200 hover:bg-white/5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteGoogleCalendarEvent(item)}
                        aria-label={`Xóa sự kiện ${item.summary} trên Google Calendar`}
                        className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
