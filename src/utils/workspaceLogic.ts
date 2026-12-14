import type { DueAlert, EventType, NoteItem, PriorityLevel, WorkflowStage, WorkspaceEvent } from '../types';

export const WORKFLOW_STAGE_META: Record<
  WorkflowStage,
  { label: string; shortLabel: string; accentClass: string; description: string }
> = {
  idea: {
    label: 'Ý tưởng mới',
    shortLabel: 'Ý tưởng',
    accentClass: 'text-cyan-300',
    description: 'Ghi nhanh cảm hứng và khái niệm mới',
  },
  in_progress: {
    label: 'Đang thực hiện',
    shortLabel: 'Đang làm',
    accentClass: 'text-amber-300',
    description: 'Tiến trình công việc dang dở cần theo dõi',
  },
  upcoming: {
    label: 'Kế hoạch sắp tới',
    shortLabel: 'Sắp tới',
    accentClass: 'text-indigo-300',
    description: 'Ghi chú đã lên lịch và chuẩn bị triển khai',
  },
  done: {
    label: 'Hoàn tất',
    shortLabel: 'Xong',
    accentClass: 'text-emerald-300',
    description: 'Công việc và ghi chú đã đóng gói hoàn chỉnh',
  },
};

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  urgent: 'Khẩn cấp',
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  deadline: 'Deadline gấp',
  event: 'Sự kiện',
  milestone: 'Cột mốc',
  task: 'Đầu việc',
};

export interface NoteFilterOptions {
  searchQuery: string;
  stage: WorkflowStage | 'all';
  category: string | 'all';
  tag: string | 'all';
}

export function sanitizeTags(rawTags: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const tag of rawTags) {
    const trimmed = tag.trim().replace(/^#+/, '').slice(0, 40);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      cleaned.push(trimmed);
    }
    if (cleaned.length >= 10) break;
  }
  return cleaned;
}

export function parseTagsInput(input: string): string[] {
  return sanitizeTags(
    input
      .split(/[,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  );
}

export function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`.slice(0, 64);
}

export function validateNoteInput(input: {
  title: string;
  content: string;
  category: string;
  tags: string[];
}): { valid: boolean; error?: string } {
  const title = input.title.trim();
  if (!title) {
    return { valid: false, error: 'Tiêu đề ghi chú không được để trống.' };
  }
  if (title.length > 200) {
    return { valid: false, error: 'Tiêu đề ghi chú tối đa 200 ký tự.' };
  }
  if (input.content.length > 10000) {
    return { valid: false, error: 'Nội dung ghi chú vượt quá giới hạn 10.000 ký tự.' };
  }
  if (input.category.trim().length > 60) {
    return { valid: false, error: 'Tên danh mục tối đa 60 ký tự.' };
  }
  if (input.tags.length > 10) {
    return { valid: false, error: 'Tối đa 10 thẻ gắn cho mỗi ghi chú.' };
  }
  return { valid: true };
}

export function validateEventInput(input: {
  title: string;
  startAt: string;
  dueAt: string;
  notifyBeforeMinutes: number;
}): { valid: boolean; error?: string } {
  const title = input.title.trim();
  if (!title) {
    return { valid: false, error: 'Tên sự kiện hoặc deadline không được để trống.' };
  }
  if (title.length > 200) {
    return { valid: false, error: 'Tên sự kiện tối đa 200 ký tự.' };
  }
  const dueMs = Date.parse(input.dueAt);
  if (Number.isNaN(dueMs)) {
    return { valid: false, error: 'Thời gian hạn chót không hợp lệ.' };
  }
  const startMs = Date.parse(input.startAt);
  if (Number.isNaN(startMs)) {
    return { valid: false, error: 'Thời gian bắt đầu không hợp lệ.' };
  }
  if (input.notifyBeforeMinutes < 5 || input.notifyBeforeMinutes > 10080) {
    return { valid: false, error: 'Thời gian thông báo trước phải từ 5 phút đến 7 ngày.' };
  }
  return { valid: true };
}

export function filterAndSortNotes(notes: NoteItem[], filters: NoteFilterOptions): NoteItem[] {
  const q = filters.searchQuery.trim().toLowerCase();
  const filtered = notes.filter((note) => {
    if (filters.stage !== 'all' && note.stage !== filters.stage) return false;
    if (filters.category !== 'all' && note.category.toLowerCase() !== filters.category.toLowerCase()) {
      return false;
    }
    if (
      filters.tag !== 'all' &&
      !note.tags.some((t) => t.toLowerCase() === filters.tag.toLowerCase())
    ) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      note.title,
      note.content,
      note.category,
      note.aiSummary ?? '',
      ...note.tags,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAtMs - a.updatedAtMs;
  });
}

export function collectCategoriesAndTags(notes: NoteItem[]): {
  categories: string[];
  tags: string[];
} {
  const categories = new Set<string>();
  const tags = new Set<string>();
  for (const note of notes) {
    if (note.category.trim()) categories.add(note.category.trim());
    for (const t of note.tags) {
      if (t.trim()) tags.add(t.trim());
    }
  }
  return {
    categories: Array.from(categories).sort((a, b) => a.localeCompare(b, 'vi')),
    tags: Array.from(tags).sort((a, b) => a.localeCompare(b, 'vi')),
  };
}

export type DeadlineUrgency = 'completed' | 'overdue' | 'urgent' | 'soon' | 'scheduled';

export function getDeadlineUrgency(event: WorkspaceEvent, nowMs: number): DeadlineUrgency {
  if (event.completed) return 'completed';
  const dueMs = Date.parse(event.dueAt);
  if (Number.isNaN(dueMs)) return 'scheduled';
  const diffMinutes = (dueMs - nowMs) / 60000;
  if (diffMinutes < 0) return 'overdue';
  if (diffMinutes <= 24 * 60) return 'urgent';
  if (diffMinutes <= 72 * 60) return 'soon';
  return 'scheduled';
}

export function formatCountdownLabel(dueAt: string, nowMs: number, completed: boolean): string {
  if (completed) return 'Đã xong';
  const dueMs = Date.parse(dueAt);
  if (Number.isNaN(dueMs)) return 'Chưa rõ hạn';
  const diffMin = Math.round((dueMs - nowMs) / 60000);
  if (diffMin < 0) {
    const absMin = Math.abs(diffMin);
    if (absMin < 60) return `Quá hạn ${absMin}p`;
    const hours = Math.floor(absMin / 60);
    if (hours < 24) return `Quá hạn ${hours}g`;
    return `Quá hạn ${Math.floor(hours / 24)} ngày`;
  }
  if (diffMin < 60) return `Còn ${diffMin} phút`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `Còn ${hours} giờ`;
  const days = Math.floor(hours / 24);
  return `Còn ${days} ngày`;
}

export function computeDueAlerts(
  events: WorkspaceEvent[],
  nowMs: number,
  dismissedEventIds: Set<string> = new Set()
): DueAlert[] {
  const alerts: DueAlert[] = [];
  for (const ev of events) {
    if (ev.completed || dismissedEventIds.has(ev.id)) continue;
    const dueMs = Date.parse(ev.dueAt);
    if (Number.isNaN(dueMs)) continue;
    const minutesUntilDue = Math.round((dueMs - nowMs) / 60000);
    const leadWindow = Math.max(5, ev.notifyBeforeMinutes);
    if (minutesUntilDue <= leadWindow) {
      let urgency: DueAlert['urgency'] = 'upcoming';
      let message = `Sắp đến hạn sau ${minutesUntilDue} phút`;
      if (minutesUntilDue < 0) {
        urgency = 'overdue';
        message = `Đã quá hạn ${Math.abs(minutesUntilDue)} phút`;
      } else if (minutesUntilDue <= 60) {
        urgency = 'imminent';
        message = minutesUntilDue === 0 ? 'Đến hạn ngay bây giờ' : `Chỉ còn ${minutesUntilDue} phút trước hạn`;
      } else {
        const hours = Math.round(minutesUntilDue / 60);
        message = hours >= 24 ? `Còn ${Math.round(hours / 24)} ngày trước hạn` : `Còn khoảng ${hours} giờ trước hạn`;
      }
      alerts.push({
        id: `alert_${ev.id}`,
        eventId: ev.id,
        title: ev.title,
        eventType: ev.eventType,
        dueAt: ev.dueAt,
        minutesUntilDue,
        urgency,
        message,
      });
    }
  }
  return alerts.sort((a, b) => a.minutesUntilDue - b.minutesUntilDue);
}

export function sortEventsForDeadlineView(events: WorkspaceEvent[]): WorkspaceEvent[] {
  return [...events].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const aDue = Date.parse(a.dueAt) || 0;
    const bDue = Date.parse(b.dueAt) || 0;
    return aDue - bDue;
  });
}

export interface CalendarDayCell {
  dateKey: string; // YYYY-MM-DD
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  events: WorkspaceEvent[];
  notes: NoteItem[];
}

export function toLocalDateKey(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildCalendarGrid(
  year: number,
  monthZeroIndexed: number,
  events: WorkspaceEvent[],
  notes: NoteItem[],
  todayDateKey: string
): CalendarDayCell[] {
  const firstDay = new Date(year, monthZeroIndexed, 1);
  // Monday-first grid (0 = Mon ... 6 = Sun)
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, monthZeroIndexed, 1 - mondayOffset);

  const eventMap = new Map<string, WorkspaceEvent[]>();
  for (const ev of events) {
    const key = toLocalDateKey(ev.dueAt || ev.startAt);
    if (!key) continue;
    const arr = eventMap.get(key) ?? [];
    arr.push(ev);
    eventMap.set(key, arr);
  }

  const noteMap = new Map<string, NoteItem[]>();
  for (const note of notes) {
    if (!note.dueDate) continue;
    const key = note.dueDate.slice(0, 10);
    const arr = noteMap.get(key) ?? [];
    arr.push(note);
    noteMap.set(key, arr);
  }

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const dateKey = toLocalDateKey(cellDate);
    cells.push({
      dateKey,
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthZeroIndexed,
      isToday: dateKey === todayDateKey,
      events: eventMap.get(dateKey) ?? [],
      notes: noteMap.get(dateKey) ?? [],
    });
  }
  return cells;
}

export function createInitialDemoData(nowMs: number = Date.now()): {
  notes: NoteItem[];
  events: WorkspaceEvent[];
} {
  const isoInMinutes = (mins: number) => new Date(nowMs + mins * 60000).toISOString();
  const dateInDays = (days: number) => toLocalDateKey(new Date(nowMs + days * 86400000));

  const notes: NoteItem[] = [
    {
      id: 'demo_note_1',
      ownerId: 'demo',
      title: 'Kiến trúc luồng ghi chú nhanh & phân loại AI',
      content:
        'Xây dựng quy trình 4 bước từ Ý tưởng -> Đang thực hiện -> Sắp tới -> Hoàn tất. Mỗi ghi chú có thể gắn tối đa 10 thẻ, phân tích bằng AI để rút trích việc cần làm và chuyển thẳng thành sự kiện trên lịch.',
      stage: 'in_progress',
      category: 'Sản phẩm',
      tags: ['AI', 'Workflow', 'UX'],
      priority: 'high',
      dueDate: dateInDays(1),
      aiSummary: 'Chuẩn hóa pipeline ghi chú 4 trạng thái tích hợp phân tích AI và đồng bộ lịch.',
      aiSuggestions: [
        'Thêm phím tắt Ctrl/Cmd + K để tìm kiếm và nhảy tới ghi chú tức thì',
        'Liên kết các bước tiếp theo từ AI sang danh sách Google Tasks',
      ],
      pinned: true,
      createdAtMs: nowMs - 86400000 * 2,
      updatedAtMs: nowMs - 3600000 * 3,
    },
    {
      id: 'demo_note_2',
      ownerId: 'demo',
      title: 'Ý tưởng tính năng nhắc trước deadline theo mức ưu tiên',
      content:
        'Cho phép người dùng cấu hình thời gian cảnh báo sớm: 30 phút cho họp nhanh, 2 giờ cho đầu việc trong ngày, và 24 giờ cho cột mốc quan trọng cần hoàn thành sớm.',
      stage: 'idea',
      category: 'Sáng tạo',
      tags: ['Deadline', 'Thông báo'],
      priority: 'medium',
      dueDate: dateInDays(3),
      pinned: false,
      createdAtMs: nowMs - 86400000,
      updatedAtMs: nowMs - 3600000 * 8,
    },
    {
      id: 'demo_note_3',
      ownerId: 'demo',
      title: 'Chuẩn bị tài liệu họp tổng kết tuần với nhóm thiết kế',
      content:
        'Tổng hợp các mẫu giao diện glassmorphism tối neon trên desktop và điện thoại. Kiểm tra độ tương phản chữ và thao tác một tay trên di động.',
      stage: 'upcoming',
      category: 'Công việc',
      tags: ['Design', 'Họp tuần'],
      priority: 'urgent',
      dueDate: dateInDays(0),
      pinned: true,
      createdAtMs: nowMs - 3600000 * 20,
      updatedAtMs: nowMs - 1800000,
    },
    {
      id: 'demo_note_4',
      ownerId: 'demo',
      title: 'Checklist tối ưu hiệu năng đồng bộ Google Calendar',
      content:
        'Đã hoàn tất cấu trúc lưu token tạm trong bộ nhớ và thêm hộp thoại xác nhận rõ ràng trước mọi thao tác tạo, sửa hoặc xóa dữ liệu trên Google Workspace.',
      stage: 'done',
      category: 'Kỹ thuật',
      tags: ['Calendar', 'Bảo mật'],
      priority: 'medium',
      pinned: false,
      createdAtMs: nowMs - 86400000 * 4,
      updatedAtMs: nowMs - 86400000,
    },
  ];

  const events: WorkspaceEvent[] = [
    {
      id: 'demo_evt_1',
      ownerId: 'demo',
      title: 'Hoàn thiện bản nháp báo cáo sprint Q4',
      description: 'Cần chốt số liệu tiến độ công việc dang dở trước buổi review chiều nay.',
      startAt: isoInMinutes(15),
      dueAt: isoInMinutes(45),
      eventType: 'deadline',
      priority: 'urgent',
      completed: false,
      notifyBeforeMinutes: 120,
      linkedNoteId: 'demo_note_3',
      createdAtMs: nowMs - 86400000,
      updatedAtMs: nowMs - 3600000,
    },
    {
      id: 'demo_evt_2',
      ownerId: 'demo',
      title: 'Họp đồng bộ ý tưởng sản phẩm mới',
      description: 'Thống nhất các hạng mục ưu tiên cho tuần tới và gắn thẻ theo nhóm.',
      startAt: isoInMinutes(240),
      dueAt: isoInMinutes(300),
      eventType: 'event',
      priority: 'high',
      completed: false,
      notifyBeforeMinutes: 360,
      linkedNoteId: 'demo_note_1',
      createdAtMs: nowMs - 86400000,
      updatedAtMs: nowMs - 7200000,
    },
    {
      id: 'demo_evt_3',
      ownerId: 'demo',
      title: 'Nộp đề xuất thiết kế giao diện Mobile',
      description: 'Đảm bảo các nút chạm >= 44px và thanh điều hướng đáy gọn gàng.',
      startAt: isoInMinutes(1440),
      dueAt: isoInMinutes(1680),
      eventType: 'milestone',
      priority: 'medium',
      completed: false,
      notifyBeforeMinutes: 1440,
      linkedNoteId: 'demo_note_2',
      createdAtMs: nowMs - 86400000 * 2,
      updatedAtMs: nowMs - 86400000,
    },
  ];

  return { notes, events };
}

export function createEmptyWorkspaceData(): {
  notes: NoteItem[];
  events: WorkspaceEvent[];
} {
  return { notes: [], events: [] };
}

export function purgeLegacyDemoWorkspace(store: {
  notes: NoteItem[];
  events: WorkspaceEvent[];
}): { notes: NoteItem[]; events: WorkspaceEvent[]; changed: boolean } {
  const isLegacyDemoNote = (n: NoteItem) => n.ownerId === 'demo' && n.id.startsWith('demo_note_');
  const isLegacyDemoEvent = (ev: WorkspaceEvent) =>
    ev.ownerId === 'demo' && ev.id.startsWith('demo_evt_');

  const notes = store.notes.filter((n) => !isLegacyDemoNote(n));
  const events = store.events.filter((ev) => !isLegacyDemoEvent(ev));
  const changed = notes.length !== store.notes.length || events.length !== store.events.length;
  return { notes, events, changed };
}

