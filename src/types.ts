export type WorkflowStage = 'idea' | 'in_progress' | 'upcoming' | 'done';

export type PriorityLevel = 'low' | 'medium' | 'high' | 'urgent';

export type EventType = 'deadline' | 'event' | 'milestone' | 'task';

export type AppTab = 'notes' | 'workflow' | 'calendar' | 'events' | 'settings';

export interface AppSettings {
  desktopNotificationsEnabled: boolean;
  defaultNotifyLeadMinutes: number;
  startWithWindowsEnabled: boolean;
  keepSignedIn: boolean;
}

export interface NoteItem {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  stage: WorkflowStage;
  category: string;
  tags: string[];
  priority: PriorityLevel;
  dueDate?: string;
  aiSummary?: string;
  aiSuggestions?: string[];
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface WorkspaceEvent {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  startAt: string;
  dueAt: string;
  eventType: EventType;
  priority: PriorityLevel;
  completed: boolean;
  notifyBeforeMinutes: number;
  linkedNoteId?: string;
  googleCalendarEventId?: string;
  googleTaskId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DueAlert {
  id: string;
  eventId: string;
  title: string;
  eventType: EventType;
  dueAt: string;
  minutesUntilDue: number;
  urgency: 'overdue' | 'imminent' | 'upcoming';
  message: string;
}

export interface AiSummaryResult {
  summary: string;
  keyPoints: string[];
  nextActions: string[];
  suggestedTags: string[];
}

export interface AiIdeaSuggestion {
  title: string;
  rationale: string;
  recommendedStage: WorkflowStage;
  suggestedDeadlineDays: number;
}

export interface AiSuggestResult {
  recommendedCategory: string;
  ideas: AiIdeaSuggestion[];
}

export interface AiDeadlinePlan {
  checklist: string[];
  recommendedLeadMinutes: number;
  riskNote: string;
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  htmlLink?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
  taskListId: string;
}

export interface PendingWorkspaceMutation {
  actionLabel: string;
  description: string;
  affectedItem: string;
  onConfirm: () => Promise<void>;
}
