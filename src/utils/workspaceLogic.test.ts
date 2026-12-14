import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarGrid,
  collectCategoriesAndTags,
  computeDueAlerts,
  createEmptyWorkspaceData,
  createInitialDemoData,
  filterAndSortNotes,
  formatCountdownLabel,
  getDeadlineUrgency,
  parseTagsInput,
  purgeLegacyDemoWorkspace,
  sanitizeTags,
  toLocalDateKey,
  validateEventInput,
  validateNoteInput,
} from './workspaceLogic';

test('sanitizeTags deduplicates, strips #, and caps at 10 tags', () => {
  const tags = sanitizeTags([
    '#AI',
    'ai',
    ' Design ',
    't1',
    't2',
    't3',
    't4',
    't5',
    't6',
    't7',
    't8',
    't9',
  ]);
  assert.equal(tags.length, 10);
  assert.equal(tags[0], 'AI');
  assert.equal(tags[1], 'Design');
});

test('parseTagsInput handles comma and space separated tags', () => {
  assert.deepEqual(parseTagsInput('#UX, #deadline  mobile'), ['UX', 'deadline', 'mobile']);
});

test('filterAndSortNotes filters by stage, category, tag, and search query while keeping pinned first', () => {
  const now = Date.UTC(2026, 11, 12, 9, 0, 0);
  const { notes } = createInitialDemoData(now);

  const inProgress = filterAndSortNotes(notes, {
    searchQuery: '',
    stage: 'in_progress',
    category: 'all',
    tag: 'all',
  });
  assert.equal(inProgress.length, 1);
  assert.equal(inProgress[0].id, 'demo_note_1');

  const bySearch = filterAndSortNotes(notes, {
    searchQuery: 'glassmorphism',
    stage: 'all',
    category: 'all',
    tag: 'all',
  });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].id, 'demo_note_3');

  const allSorted = filterAndSortNotes(notes, {
    searchQuery: '',
    stage: 'all',
    category: 'all',
    tag: 'all',
  });
  assert.equal(allSorted[0].pinned, true);
});

test('collectCategoriesAndTags returns sorted unique values', () => {
  const { notes } = createInitialDemoData(Date.UTC(2026, 11, 12, 9, 0, 0));
  const { categories, tags } = collectCategoriesAndTags(notes);
  assert.ok(categories.includes('Sản phẩm'));
  assert.ok(tags.includes('AI'));
});

test('computeDueAlerts triggers pre-deadline alerts within notifyBeforeMinutes window', () => {
  const now = Date.UTC(2026, 11, 12, 9, 0, 0);
  const { events } = createInitialDemoData(now);
  const alerts = computeDueAlerts(events, now);
  // demo_evt_1 (45m, notify 120m) and demo_evt_2 (300m, notify 360m) are in window; demo_evt_3 (1680m, notify 1440m) is outside window
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].eventId, 'demo_evt_1');
  assert.equal(alerts[0].urgency, 'imminent');

  const afterDismiss = computeDueAlerts(events, now, new Set(['demo_evt_1']));
  assert.equal(afterDismiss.length, 1);
  assert.equal(afterDismiss[0].eventId, 'demo_evt_2');
});

test('getDeadlineUrgency and formatCountdownLabel classify overdue and urgent states accurately', () => {
  const now = Date.UTC(2026, 11, 12, 9, 0, 0);
  const overdueEvent = {
    id: 'e_over',
    ownerId: 'u1',
    title: 'Quá hạn',
    description: '',
    startAt: new Date(now - 7200000).toISOString(),
    dueAt: new Date(now - 1800000).toISOString(),
    eventType: 'deadline' as const,
    priority: 'urgent' as const,
    completed: false,
    notifyBeforeMinutes: 30,
    createdAtMs: now,
    updatedAtMs: now,
  };
  assert.equal(getDeadlineUrgency(overdueEvent, now), 'overdue');
  assert.equal(formatCountdownLabel(overdueEvent.dueAt, now, false), 'Quá hạn 30p');
  assert.equal(getDeadlineUrgency({ ...overdueEvent, completed: true }, now), 'completed');
});

test('buildCalendarGrid produces 42 cells and maps events onto local date keys', () => {
  const now = new Date(2026, 11, 12, 9, 0, 0).getTime();
  const { notes, events } = createInitialDemoData(now);
  const todayKey = toLocalDateKey(new Date(now));
  const cells = buildCalendarGrid(2026, 11, events, notes, todayKey);
  assert.equal(cells.length, 42);
  const todayCell = cells.find((c) => c.isToday);
  assert.ok(todayCell);
  assert.ok(todayCell.events.length >= 1);
});

test('validateNoteInput and validateEventInput enforce required constraints', () => {
  assert.equal(validateNoteInput({ title: '  ', content: '', category: '', tags: [] }).valid, false);
  assert.equal(validateNoteInput({ title: 'OK', content: 'Body', category: 'Work', tags: ['a'] }).valid, true);
  assert.equal(
    validateEventInput({
      title: 'Test',
      startAt: '2026-12-12T09:00:00Z',
      dueAt: '2026-12-12T10:00:00Z',
      notifyBeforeMinutes: 30,
    }).valid,
    true
  );
  assert.equal(
    validateEventInput({
      title: 'Test',
      startAt: 'invalid',
      dueAt: '2026-12-12T10:00:00Z',
      notifyBeforeMinutes: 30,
    }).valid,
    false
  );
});

test('createEmptyWorkspaceData returns empty clean state and purgeLegacyDemoWorkspace removes only legacy demo items', () => {
  const empty = createEmptyWorkspaceData();
  assert.deepEqual(empty, { notes: [], events: [] });

  const demo = createInitialDemoData(Date.UTC(2026, 11, 12, 9, 0, 0));
  const userNote = {
    ...demo.notes[0],
    id: 'note_custom_1',
    ownerId: 'demo',
    title: 'Ghi chú thật của người dùng',
  };
  const userEvent = {
    ...demo.events[0],
    id: 'evt_custom_1',
    ownerId: 'demo',
    title: 'Sự kiện thật của người dùng',
  };

  const purged = purgeLegacyDemoWorkspace({
    notes: [...demo.notes, userNote],
    events: [...demo.events, userEvent],
  });
  assert.equal(purged.changed, true);
  assert.equal(purged.notes.length, 1);
  assert.equal(purged.notes[0].id, 'note_custom_1');
  assert.equal(purged.events.length, 1);
  assert.equal(purged.events[0].id, 'evt_custom_1');

  const secondPass = purgeLegacyDemoWorkspace({
    notes: purged.notes,
    events: purged.events,
  });
  assert.equal(secondPass.changed, false);
});

