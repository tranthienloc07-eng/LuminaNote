import type { GoogleCalendarEventItem, GoogleTaskItem } from '../types';

export async function fetchUpcomingCalendarEvents(
  accessToken: string
): Promise<GoogleCalendarEventItem[]> {
  const timeMin = new Date(Date.now() - 86400000).toISOString();
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('timeMin', timeMin);
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('maxResults', '25');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Không thể tải Google Calendar (${res.status}). Hãy đăng nhập lại để cấp quyền mới.`);
  }
  const data = await res.json();
  return Array.isArray(data.items) ? data.items : [];
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  payload: {
    summary: string;
    description: string;
    startAt: string;
    endAt: string;
    reminderMinutes: number;
  }
): Promise<GoogleCalendarEventItem> {
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: payload.summary,
      description: payload.description,
      start: { dateTime: new Date(payload.startAt).toISOString() },
      end: { dateTime: new Date(payload.endAt).toISOString() },
      reminders: {
        useDefault: false,
        overrides: [{ method: 'popup', minutes: Math.min(40320, Math.max(5, payload.reminderMinutes)) }],
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Lỗi tạo sự kiện trên Google Calendar (${res.status}).`);
  }
  return res.json();
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  calendarEventId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(calendarEventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Lỗi xóa sự kiện trên Google Calendar (${res.status}).`);
  }
}

export async function fetchGoogleTasks(accessToken: string): Promise<{
  defaultListId: string;
  tasks: GoogleTaskItem[];
}> {
  const listsRes = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listsRes.ok) {
    throw new Error(`Không thể tải danh sách Google Tasks (${listsRes.status}).`);
  }
  const listsData = await listsRes.json();
  const lists: { id: string; title: string }[] = Array.isArray(listsData.items) ? listsData.items : [];
  const defaultListId = lists[0]?.id ?? '@default';

  const tasksUrl = new URL(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(defaultListId)}/tasks`
  );
  tasksUrl.searchParams.set('showCompleted', 'true');
  tasksUrl.searchParams.set('maxResults', '30');

  const tasksRes = await fetch(tasksUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!tasksRes.ok) {
    throw new Error(`Không thể tải công việc Google Tasks (${tasksRes.status}).`);
  }
  const tasksData = await tasksRes.json();
  const items = Array.isArray(tasksData.items) ? tasksData.items : [];
  return {
    defaultListId,
    tasks: items.map((t: Record<string, unknown>) => ({
      id: String(t.id ?? ''),
      title: String(t.title ?? ''),
      notes: typeof t.notes === 'string' ? t.notes : undefined,
      due: typeof t.due === 'string' ? t.due : undefined,
      status: t.status === 'completed' ? 'completed' : 'needsAction',
      taskListId: defaultListId,
    })),
  };
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  payload: { title: string; notes?: string; dueIso?: string }
): Promise<GoogleTaskItem> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: payload.title,
        notes: payload.notes ?? '',
        due: payload.dueIso ? new Date(payload.dueIso).toISOString() : undefined,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`Lỗi tạo công việc trên Google Tasks (${res.status}).`);
  }
  const t = await res.json();
  return {
    id: String(t.id ?? ''),
    title: String(t.title ?? payload.title),
    notes: typeof t.notes === 'string' ? t.notes : undefined,
    due: typeof t.due === 'string' ? t.due : undefined,
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    taskListId,
  };
}

export async function toggleGoogleTaskStatus(
  accessToken: string,
  taskListId: string,
  taskId: string,
  completed: boolean
): Promise<void> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: completed ? 'completed' : 'needsAction',
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`Lỗi cập nhật trạng thái Google Tasks (${res.status}).`);
  }
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Lỗi xóa công việc trên Google Tasks (${res.status}).`);
  }
}
