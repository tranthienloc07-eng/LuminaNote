import type { AppSettings, DueAlert, NoteItem, WorkspaceEvent } from '../types';

export type DesktopShortcutAction = 'focus_search' | 'new_note' | null;

export interface ShortcutKeyInput {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  desktopNotificationsEnabled: false,
  defaultNotifyLeadMinutes: 60,
  startWithWindowsEnabled: false,
  keepSignedIn: true,
};

export function sanitizeAppSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_SETTINGS };
  const data = raw as Record<string, unknown>;
  const lead = Number(data.defaultNotifyLeadMinutes);
  const validLead = Number.isFinite(lead)
    ? Math.min(10080, Math.max(5, Math.round(lead)))
    : DEFAULT_APP_SETTINGS.defaultNotifyLeadMinutes;
  return {
    desktopNotificationsEnabled: Boolean(data.desktopNotificationsEnabled),
    defaultNotifyLeadMinutes: validLead,
    startWithWindowsEnabled: Boolean(data.startWithWindowsEnabled),
    keepSignedIn: data.keepSignedIn === undefined ? true : Boolean(data.keepSignedIn),
  };
}

export function buildWorkspaceBackupJson(notes: NoteItem[], events: WorkspaceEvent[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      notes,
      events,
    },
    null,
    2
  );
}

export function parseWorkspaceBackupJson(rawText: string): {
  notes: NoteItem[];
  events: WorkspaceEvent[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Tệp sao lưu không đúng định dạng JSON hợp lệ.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Cấu trúc tệp sao lưu không hợp lệ.');
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.notes) || !Array.isArray(obj.events)) {
    throw new Error('Tệp sao lưu thiếu danh sách ghi chú hoặc sự kiện.');
  }
  const validNotes = obj.notes.filter(
    (item): item is NoteItem =>
      Boolean(item && typeof item === 'object' && typeof (item as NoteItem).title === 'string')
  );
  const validEvents = obj.events.filter(
    (item): item is WorkspaceEvent =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof (item as WorkspaceEvent).title === 'string' &&
          typeof (item as WorkspaceEvent).dueAt === 'string'
      )
  );
  return { notes: validNotes, events: validEvents };
}

export function parseShortcutAction(
  input: ShortcutKeyInput,
  hasBlockingDialog: boolean
): DesktopShortcutAction {
  if (hasBlockingDialog) return null;
  const key = input.key.toLowerCase();

  // Ctrl+K or Cmd+K focuses quick search
  if ((input.ctrlKey || input.metaKey) && !input.altKey && !input.shiftKey && key === 'k') {
    return 'focus_search';
  }

  // Alt+N opens a new note drawer (safe in browsers and installed desktop PWAs)
  if (input.altKey && !input.ctrlKey && !input.metaKey && !input.shiftKey && key === 'n') {
    return 'new_note';
  }

  return null;
}

export type InstallPromptMode =
  | 'hidden'
  | 'native_prompt'
  | 'ios_guide'
  | 'iframe_guide'
  | 'browser_guide';

export function resolveInstallPromptMode(state: {
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  isInIframe: boolean;
}): InstallPromptMode {
  if (state.isInstalled) return 'hidden';
  if (state.isInstallable) return 'native_prompt';
  if (state.isIOS) return 'ios_guide';
  if (state.isInIframe) return 'iframe_guide';
  return 'browser_guide';
}

export function buildDesktopNotificationPayload(alert: DueAlert): {
  title: string;
  body: string;
  tag: string;
  icon: string;
} {
  return {
    title: `LuminaNote · ${alert.title}`,
    body: alert.message,
    tag: `luminanote_${alert.eventId}`,
    icon: '/pwa-192x192.png',
  };
}

export function buildNotificationLedgerKey(alert: Pick<DueAlert, 'eventId' | 'dueAt'>): string {
  return `${alert.eventId}::${alert.dueAt}`;
}

export function sanitizeNotificationLedger(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key === 'string' && key.includes('::') && typeof val === 'number' && Number.isFinite(val)) {
      result[key] = val;
    }
  }
  return result;
}

export function filterPendingDesktopAlerts(
  alerts: DueAlert[],
  ledger: Record<string, number>
): DueAlert[] {
  return alerts.filter((alert) => {
    if (alert.eventId.startsWith('demo_evt_')) return false;
    const key = buildNotificationLedgerKey(alert);
    return ledger[key] === undefined;
  });
}

export function pruneNotificationLedger(
  ledger: Record<string, number>,
  activeEvents: WorkspaceEvent[]
): { nextLedger: Record<string, number>; removedEventIds: string[]; changed: boolean } {
  const activeById = new Map<string, WorkspaceEvent>();
  for (const ev of activeEvents) {
    activeById.set(ev.id, ev);
  }

  const nextLedger: Record<string, number> = {};
  const removedIds = new Set<string>();
  let changed = false;

  for (const [key, timestamp] of Object.entries(ledger)) {
    const sepIdx = key.indexOf('::');
    if (sepIdx <= 0) {
      changed = true;
      continue;
    }
    const eventId = key.slice(0, sepIdx);
    const dueAt = key.slice(sepIdx + 2);
    const matched = activeById.get(eventId);
    if (!matched || matched.completed || matched.dueAt !== dueAt) {
      removedIds.add(eventId);
      changed = true;
      continue;
    }
    nextLedger[key] = timestamp;
  }

  return { nextLedger, removedEventIds: Array.from(removedIds), changed };
}

