import type { GoogleCalendarEventItem, GoogleTaskItem, NoteItem, WorkspaceEvent } from '../types';

export interface AuthSessionHint {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  savedAtMs: number;
}

export interface WorkspaceDisplayCache {
  uid: string;
  defaultTaskListId: string;
  calendarEvents: GoogleCalendarEventItem[];
  tasks: GoogleTaskItem[];
  syncedAtMs: number;
}

export interface CloudSnapshotCache {
  uid: string;
  notes: NoteItem[];
  events: WorkspaceEvent[];
  savedAtMs: number;
}

export function sanitizeAuthSessionHint(raw: unknown): AuthSessionHint | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.uid !== 'string' || !obj.uid.trim()) return null;
  return {
    uid: obj.uid.trim(),
    email: typeof obj.email === 'string' ? obj.email : '',
    displayName: typeof obj.displayName === 'string' && obj.displayName.trim()
      ? obj.displayName
      : 'Người dùng Google',
    photoURL: typeof obj.photoURL === 'string' && obj.photoURL.startsWith('http')
      ? obj.photoURL
      : null,
    savedAtMs: typeof obj.savedAtMs === 'number' && Number.isFinite(obj.savedAtMs)
      ? obj.savedAtMs
      : 0,
  };
}

export function sanitizeWorkspaceDisplayCache(
  raw: unknown,
  expectedUid: string
): WorkspaceDisplayCache | null {
  if (!raw || typeof raw !== 'object' || !expectedUid.trim()) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.uid !== expectedUid) return null;

  const calendarEvents = Array.isArray(obj.calendarEvents)
    ? obj.calendarEvents.filter(
        (item): item is GoogleCalendarEventItem =>
          Boolean(item && typeof item === 'object' && typeof (item as GoogleCalendarEventItem).id === 'string')
      )
    : [];

  const tasks = Array.isArray(obj.tasks)
    ? obj.tasks.filter(
        (item): item is GoogleTaskItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as GoogleTaskItem).id === 'string' &&
              typeof (item as GoogleTaskItem).title === 'string'
          )
      )
    : [];

  return {
    uid: expectedUid,
    defaultTaskListId:
      typeof obj.defaultTaskListId === 'string' && obj.defaultTaskListId.trim()
        ? obj.defaultTaskListId
        : '@default',
    calendarEvents,
    tasks,
    syncedAtMs:
      typeof obj.syncedAtMs === 'number' && Number.isFinite(obj.syncedAtMs)
        ? obj.syncedAtMs
        : 0,
  };
}

export function sanitizeCloudSnapshotCache(
  raw: unknown,
  expectedUid: string
): CloudSnapshotCache | null {
  if (!raw || typeof raw !== 'object' || !expectedUid.trim()) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.uid !== expectedUid) return null;

  const notes = Array.isArray(obj.notes)
    ? obj.notes.filter(
        (item): item is NoteItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as NoteItem).id === 'string' &&
              typeof (item as NoteItem).title === 'string'
          )
      )
    : [];

  const events = Array.isArray(obj.events)
    ? obj.events.filter(
        (item): item is WorkspaceEvent =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as WorkspaceEvent).id === 'string' &&
              typeof (item as WorkspaceEvent).title === 'string' &&
              typeof (item as WorkspaceEvent).dueAt === 'string'
          )
      )
    : [];

  return {
    uid: expectedUid,
    notes,
    events,
    savedAtMs:
      typeof obj.savedAtMs === 'number' && Number.isFinite(obj.savedAtMs)
        ? obj.savedAtMs
        : 0,
  };
}

