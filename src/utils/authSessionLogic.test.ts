import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeAuthSessionHint,
  sanitizeCloudSnapshotCache,
  sanitizeWorkspaceDisplayCache,
} from './authSessionLogic';

test('sanitizeAuthSessionHint validates fields and rejects invalid payloads', () => {
  assert.equal(sanitizeAuthSessionHint(null), null);
  assert.equal(sanitizeAuthSessionHint({ email: 'a@b.com' }), null);

  const hint = sanitizeAuthSessionHint({
    uid: 'user_123',
    email: 'test@example.com',
    displayName: 'Test User',
    photoURL: 'https://lh3.googleusercontent.com/avatar.png',
    savedAtMs: 1700000000000,
  });
  assert.deepEqual(hint, {
    uid: 'user_123',
    email: 'test@example.com',
    displayName: 'Test User',
    photoURL: 'https://lh3.googleusercontent.com/avatar.png',
    savedAtMs: 1700000000000,
  });

  const fallback = sanitizeAuthSessionHint({
    uid: 'user_456',
    photoURL: 'javascript:alert(1)',
  });
  assert.equal(fallback?.displayName, 'Người dùng Google');
  assert.equal(fallback?.photoURL, null);
});

test('sanitizeWorkspaceDisplayCache enforces matching uid and filters invalid entries', () => {
  const payload = {
    uid: 'user_123',
    defaultTaskListId: 'list_1',
    calendarEvents: [{ id: 'cal_1', summary: 'Họp tuần' }, { bad: true }],
    tasks: [{ id: 'tsk_1', title: 'Gửi báo cáo', status: 'needsAction', taskListId: 'list_1' }, { id: 'bad' }],
    syncedAtMs: 1700000000000,
  };

  assert.equal(sanitizeWorkspaceDisplayCache(payload, 'other_user'), null);

  const valid = sanitizeWorkspaceDisplayCache(payload, 'user_123');
  assert.ok(valid);
  assert.equal(valid.calendarEvents.length, 1);
  assert.equal(valid.tasks.length, 1);
  assert.equal(valid.defaultTaskListId, 'list_1');
});

test('sanitizeCloudSnapshotCache enforces matching uid and filters malformed entries', () => {
  const payload = {
    uid: 'user_abc',
    notes: [
      { id: 'n1', ownerId: 'user_abc', title: 'Valid Note', content: '' },
      { bad: true },
    ],
    events: [
      { id: 'e1', ownerId: 'user_abc', title: 'Valid Event', dueAt: '2026-12-20T09:00:00.000Z' },
      { id: 'e_missing_due', title: 'No dueAt' },
    ],
    savedAtMs: 1700000000000,
  };

  assert.equal(sanitizeCloudSnapshotCache(payload, 'different_uid'), null);

  const sanitized = sanitizeCloudSnapshotCache(payload, 'user_abc');
  assert.ok(sanitized);
  assert.equal(sanitized.notes.length, 1);
  assert.equal(sanitized.events.length, 1);
  assert.equal(sanitized.savedAtMs, 1700000000000);
});

