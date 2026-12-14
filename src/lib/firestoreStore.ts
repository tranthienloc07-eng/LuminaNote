import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { NoteItem, WorkspaceEvent } from '../types';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'seconds' in val) {
    const sec = (val as { seconds: number }).seconds;
    return sec * 1000;
  }
  return Date.now();
}

export async function ensureUserProfile(uid: string, email: string, displayName: string): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        email: email.slice(0, 254),
        displayName: (displayName || 'Người dùng').slice(0, 100),
        notifyLeadMinutes: 60,
        browserNotificationsEnabled: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email: email.slice(0, 254),
        displayName: (displayName || 'Người dùng').slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserPreferences(uid: string): Promise<{
  notifyLeadMinutes: number;
  browserNotificationsEnabled: boolean;
} | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      notifyLeadMinutes: Number(data.notifyLeadMinutes ?? 60),
      browserNotificationsEnabled: Boolean(data.browserNotificationsEnabled),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  prefs: { notifyLeadMinutes?: number; browserNotificationsEnabled?: boolean }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (prefs.notifyLeadMinutes !== undefined) {
      payload.notifyLeadMinutes = Math.min(
        10080,
        Math.max(5, Math.round(prefs.notifyLeadMinutes))
      );
    }
    if (prefs.browserNotificationsEnabled !== undefined) {
      payload.browserNotificationsEnabled = Boolean(prefs.browserNotificationsEnabled);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserNotes(
  uid: string,
  onData: (notes: NoteItem[]) => void,
  onError: (err: Error) => void
) {
  const q = query(collection(db, 'notes'), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: NoteItem[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? ''),
          content: String(data.content ?? ''),
          stage: (data.stage ?? 'idea') as NoteItem['stage'],
          category: String(data.category ?? 'Chung'),
          tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
          priority: (data.priority ?? 'medium') as NoteItem['priority'],
          dueDate: typeof data.dueDate === 'string' ? data.dueDate : undefined,
          aiSummary: typeof data.aiSummary === 'string' ? data.aiSummary : undefined,
          aiSuggestions: Array.isArray(data.aiSuggestions) ? data.aiSuggestions.map(String) : undefined,
          pinned: Boolean(data.pinned),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'notes');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeUserEvents(
  uid: string,
  onData: (events: WorkspaceEvent[]) => void,
  onError: (err: Error) => void
) {
  const q = query(collection(db, 'events'), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: WorkspaceEvent[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? ''),
          description: String(data.description ?? ''),
          startAt: String(data.startAt ?? ''),
          dueAt: String(data.dueAt ?? ''),
          eventType: (data.eventType ?? 'event') as WorkspaceEvent['eventType'],
          priority: (data.priority ?? 'medium') as WorkspaceEvent['priority'],
          completed: Boolean(data.completed),
          notifyBeforeMinutes: Number(data.notifyBeforeMinutes ?? 60),
          linkedNoteId: typeof data.linkedNoteId === 'string' ? data.linkedNoteId : undefined,
          googleCalendarEventId:
            typeof data.googleCalendarEventId === 'string' ? data.googleCalendarEventId : undefined,
          googleTaskId: typeof data.googleTaskId === 'string' ? data.googleTaskId : undefined,
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'events');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createNoteInFirestore(uid: string, note: NoteItem): Promise<void> {
  const path = `notes/${note.id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: note.title.slice(0, 200),
      content: note.content.slice(0, 10000),
      stage: note.stage,
      category: note.category.slice(0, 60),
      tags: note.tags.slice(0, 10).map((t) => t.slice(0, 40)),
      priority: note.priority,
      pinned: note.pinned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (note.dueDate) payload.dueDate = note.dueDate.slice(0, 40);
    if (note.aiSummary) payload.aiSummary = note.aiSummary.slice(0, 2000);
    if (note.aiSuggestions && note.aiSuggestions.length > 0) {
      payload.aiSuggestions = note.aiSuggestions.slice(0, 8).map((s) => s.slice(0, 300));
    }
    await setDoc(doc(db, 'notes', note.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateNoteFieldsInFirestore(
  noteId: string,
  updates: Partial<
    Pick<
      NoteItem,
      'title' | 'content' | 'stage' | 'category' | 'tags' | 'priority' | 'dueDate' | 'pinned' | 'aiSummary' | 'aiSuggestions'
    >
  >
): Promise<void> {
  const path = `notes/${noteId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) payload.title = updates.title.slice(0, 200);
    if (updates.content !== undefined) payload.content = updates.content.slice(0, 10000);
    if (updates.stage !== undefined) payload.stage = updates.stage;
    if (updates.category !== undefined) payload.category = updates.category.slice(0, 60);
    if (updates.tags !== undefined) payload.tags = updates.tags.slice(0, 10).map((t) => t.slice(0, 40));
    if (updates.priority !== undefined) payload.priority = updates.priority;
    if (updates.dueDate !== undefined) payload.dueDate = updates.dueDate.slice(0, 40);
    if (updates.pinned !== undefined) payload.pinned = updates.pinned;
    if (updates.aiSummary !== undefined) payload.aiSummary = updates.aiSummary.slice(0, 2000);
    if (updates.aiSuggestions !== undefined) {
      payload.aiSuggestions = updates.aiSuggestions.slice(0, 8).map((s) => s.slice(0, 300));
    }
    await updateDoc(doc(db, 'notes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNoteInFirestore(noteId: string): Promise<void> {
  const path = `notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createEventInFirestore(uid: string, ev: WorkspaceEvent): Promise<void> {
  const path = `events/${ev.id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: ev.title.slice(0, 200),
      description: ev.description.slice(0, 2000),
      startAt: ev.startAt.slice(0, 40),
      dueAt: ev.dueAt.slice(0, 40),
      eventType: ev.eventType,
      priority: ev.priority,
      completed: ev.completed,
      notifyBeforeMinutes: Math.min(10080, Math.max(5, Math.round(ev.notifyBeforeMinutes))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (ev.linkedNoteId) payload.linkedNoteId = ev.linkedNoteId.slice(0, 128);
    if (ev.googleCalendarEventId) payload.googleCalendarEventId = ev.googleCalendarEventId.slice(0, 256);
    if (ev.googleTaskId) payload.googleTaskId = ev.googleTaskId.slice(0, 256);
    await setDoc(doc(db, 'events', ev.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEventInFirestore(
  eventId: string,
  updates: Partial<
    Pick<
      WorkspaceEvent,
      | 'title'
      | 'description'
      | 'startAt'
      | 'dueAt'
      | 'eventType'
      | 'priority'
      | 'completed'
      | 'notifyBeforeMinutes'
      | 'linkedNoteId'
      | 'googleCalendarEventId'
      | 'googleTaskId'
    >
  >
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) payload.title = updates.title.slice(0, 200);
    if (updates.description !== undefined) payload.description = updates.description.slice(0, 2000);
    if (updates.startAt !== undefined) payload.startAt = updates.startAt.slice(0, 40);
    if (updates.dueAt !== undefined) payload.dueAt = updates.dueAt.slice(0, 40);
    if (updates.eventType !== undefined) payload.eventType = updates.eventType;
    if (updates.priority !== undefined) payload.priority = updates.priority;
    if (updates.completed !== undefined) payload.completed = updates.completed;
    if (updates.notifyBeforeMinutes !== undefined) {
      payload.notifyBeforeMinutes = Math.min(10080, Math.max(5, Math.round(updates.notifyBeforeMinutes)));
    }
    if (updates.linkedNoteId !== undefined) payload.linkedNoteId = updates.linkedNoteId.slice(0, 128);
    if (updates.googleCalendarEventId !== undefined) {
      payload.googleCalendarEventId = updates.googleCalendarEventId.slice(0, 256);
    }
    if (updates.googleTaskId !== undefined) payload.googleTaskId = updates.googleTaskId.slice(0, 256);
    await updateDoc(doc(db, 'events', eventId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEventInFirestore(eventId: string): Promise<void> {
  const path = `events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
