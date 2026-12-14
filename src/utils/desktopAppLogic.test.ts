import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDesktopNotificationPayload,
  buildNotificationLedgerKey,
  buildWorkspaceBackupJson,
  DEFAULT_APP_SETTINGS,
  filterPendingDesktopAlerts,
  parseShortcutAction,
  parseWorkspaceBackupJson,
  pruneNotificationLedger,
  resolveInstallPromptMode,
  sanitizeAppSettings,
  sanitizeNotificationLedger,
} from './desktopAppLogic';

test('parseShortcutAction handles Ctrl+K and Cmd+K for quick search', () => {
  assert.equal(
    parseShortcutAction({ key: 'k', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, false),
    'focus_search'
  );
  assert.equal(
    parseShortcutAction({ key: 'K', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false }, false),
    'focus_search'
  );
});

test('parseShortcutAction handles Alt+N for new note and respects blocking dialogs', () => {
  assert.equal(
    parseShortcutAction({ key: 'n', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false }, false),
    'new_note'
  );
  assert.equal(
    parseShortcutAction({ key: 'k', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, true),
    null
  );
  assert.equal(
    parseShortcutAction({ key: 'n', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, false),
    null
  );
});

test('resolveInstallPromptMode prioritizes installed, native prompt, iOS, iframe, then browser guide', () => {
  assert.equal(
    resolveInstallPromptMode({ isInstalled: true, isInstallable: true, isIOS: false, isInIframe: false }),
    'hidden'
  );
  assert.equal(
    resolveInstallPromptMode({ isInstalled: false, isInstallable: true, isIOS: false, isInIframe: true }),
    'native_prompt'
  );
  assert.equal(
    resolveInstallPromptMode({ isInstalled: false, isInstallable: false, isIOS: true, isInIframe: true }),
    'ios_guide'
  );
  assert.equal(
    resolveInstallPromptMode({ isInstalled: false, isInstallable: false, isIOS: false, isInIframe: true }),
    'iframe_guide'
  );
  assert.equal(
    resolveInstallPromptMode({ isInstalled: false, isInstallable: false, isIOS: false, isInIframe: false }),
    'browser_guide'
  );
});

test('buildDesktopNotificationPayload formats deadline notification cleanly', () => {
  const payload = buildDesktopNotificationPayload({
    id: 'alert_evt_1',
    eventId: 'evt_1',
    title: 'Nộp báo cáo',
    eventType: 'deadline',
    dueAt: '2026-12-12T12:00:00.000Z',
    minutesUntilDue: 30,
    urgency: 'imminent',
    message: 'Chỉ còn 30 phút trước hạn',
  });
  assert.equal(payload.title, 'LuminaNote · Nộp báo cáo');
  assert.equal(payload.body, 'Chỉ còn 30 phút trước hạn');
  assert.equal(payload.tag, 'luminanote_evt_1');
  assert.equal(payload.icon, '/pwa-192x192.png');
});

test('sanitizeAppSettings handles defaults, clamping, and malformed input', () => {
  assert.deepEqual(sanitizeAppSettings(null), DEFAULT_APP_SETTINGS);
  assert.deepEqual(sanitizeAppSettings('invalid'), DEFAULT_APP_SETTINGS);

  assert.deepEqual(
    sanitizeAppSettings({
      desktopNotificationsEnabled: true,
      defaultNotifyLeadMinutes: 20000,
      startWithWindowsEnabled: 1,
      keepSignedIn: false,
    }),
    {
      desktopNotificationsEnabled: true,
      defaultNotifyLeadMinutes: 10080,
      startWithWindowsEnabled: true,
      keepSignedIn: false,
    }
  );

  assert.deepEqual(
    sanitizeAppSettings({
      desktopNotificationsEnabled: false,
      defaultNotifyLeadMinutes: 1,
      startWithWindowsEnabled: false,
    }),
    {
      desktopNotificationsEnabled: false,
      defaultNotifyLeadMinutes: 5,
      startWithWindowsEnabled: false,
      keepSignedIn: true,
    }
  );

  assert.deepEqual(
    sanitizeAppSettings({
      desktopNotificationsEnabled: true,
      defaultNotifyLeadMinutes: 'NaN',
    }),
    {
      desktopNotificationsEnabled: true,
      defaultNotifyLeadMinutes: DEFAULT_APP_SETTINGS.defaultNotifyLeadMinutes,
      startWithWindowsEnabled: false,
      keepSignedIn: true,
    }
  );
});

test('buildWorkspaceBackupJson and parseWorkspaceBackupJson round-trip notes and events cleanly', () => {
  const sampleNotes = [
    {
      id: 'note_1',
      ownerId: 'local-guest',
      title: 'Kế hoạch Q4',
      content: 'Chi tiết mục tiêu',
      category: 'Công việc',
      tags: ['q4'],
      stage: 'upcoming' as const,
      priority: 'high' as const,
      pinned: true,
      createdAtMs: 1764579600000,
      updatedAtMs: 1764579600000,
    },
  ];
  const sampleEvents = [
    {
      id: 'evt_1',
      ownerId: 'local-guest',
      title: 'Họp tổng kết',
      description: 'Chuẩn bị slide',
      eventType: 'event' as const,
      priority: 'medium' as const,
      startAt: '2026-12-15T09:00:00.000Z',
      dueAt: '2026-12-15T10:00:00.000Z',
      notifyBeforeMinutes: 60,
      completed: false,
      createdAtMs: 1764579600000,
      updatedAtMs: 1764579600000,
    },
  ];

  const json = buildWorkspaceBackupJson(sampleNotes, sampleEvents);
  const parsed = parseWorkspaceBackupJson(json);
  assert.equal(parsed.notes.length, 1);
  assert.equal(parsed.notes[0].title, 'Kế hoạch Q4');
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].title, 'Họp tổng kết');
});

test('parseWorkspaceBackupJson rejects malformed JSON or missing arrays and filters invalid items', () => {
  assert.throws(() => parseWorkspaceBackupJson('{not-json'), /JSON/);
  assert.throws(() => parseWorkspaceBackupJson('[]'), /thiếu danh sách|không hợp lệ/);
  assert.throws(() => parseWorkspaceBackupJson('{"notes": []}'), /thiếu danh sách/);

  const partial = parseWorkspaceBackupJson(
    JSON.stringify({
      notes: [{ title: 'Valid Note' }, { invalid: true }],
      events: [{ title: 'Valid Event', dueAt: '2026-12-15T10:00:00.000Z' }, { title: 'Missing dueAt' }],
    })
  );
  assert.equal(partial.notes.length, 1);
  assert.equal(partial.events.length, 1);
});

test('notification ledger deduplicates across reloads, blocks legacy demo alerts, and prunes deleted/completed events', () => {
  const sanitized = sanitizeNotificationLedger({
    'evt_1::2026-12-15T10:00:00.000Z': 1700000000000,
    bad_key_without_sep: 123,
    'evt_2::2026-12-15T11:00:00.000Z': 'not-a-number',
  });
  assert.deepEqual(sanitized, {
    'evt_1::2026-12-15T10:00:00.000Z': 1700000000000,
  });

  const alerts = [
    {
      id: 'alert_demo_evt_1',
      eventId: 'demo_evt_1',
      title: 'Demo task',
      eventType: 'deadline' as const,
      dueAt: '2026-12-15T09:00:00.000Z',
      minutesUntilDue: 15,
      urgency: 'imminent' as const,
      message: 'Chỉ còn 15 phút trước hạn',
    },
    {
      id: 'alert_evt_1',
      eventId: 'evt_1',
      title: 'Real notified task',
      eventType: 'deadline' as const,
      dueAt: '2026-12-15T10:00:00.000Z',
      minutesUntilDue: 20,
      urgency: 'imminent' as const,
      message: 'Chỉ còn 20 phút trước hạn',
    },
    {
      id: 'alert_evt_2',
      eventId: 'evt_2',
      title: 'Real new task',
      eventType: 'event' as const,
      dueAt: '2026-12-15T12:00:00.000Z',
      minutesUntilDue: 40,
      urgency: 'imminent' as const,
      message: 'Chỉ còn 40 phút trước hạn',
    },
  ];

  const pending = filterPendingDesktopAlerts(alerts, sanitized);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].eventId, 'evt_2');

  const key2 = buildNotificationLedgerKey(pending[0]);
  const fullLedger = { ...sanitized, [key2]: 1700000050000 };

  // evt_1 was deleted, evt_2 was completed
  const pruned = pruneNotificationLedger(fullLedger, [
    {
      id: 'evt_2',
      ownerId: 'u1',
      title: 'Real new task',
      description: '',
      eventType: 'event',
      priority: 'medium',
      startAt: '2026-12-15T11:00:00.000Z',
      dueAt: '2026-12-15T12:00:00.000Z',
      notifyBeforeMinutes: 60,
      completed: true,
      createdAtMs: 1700000000000,
      updatedAtMs: 1700000060000,
    },
  ]);

  assert.equal(pruned.changed, true);
  assert.deepEqual(pruned.nextLedger, {});
  assert.deepEqual(pruned.removedEventIds.sort(), ['evt_1', 'evt_2']);
});

