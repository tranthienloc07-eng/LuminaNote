import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Calendar,
  Copy,
  ExternalLink,
  Flag,
  Layers,
  LogOut,
  NotebookPen,
  Plus,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { GlassButton, GlassCard, GlassLens } from './components/liquid-glass';
import {
  applyAuthPersistence,
  FIREBASE_PROJECT_ID,
  FIRESTORE_SAFE_MODE_KEY,
  initAuthObserver,
  logoutWorkspace,
  signInWithDesktopTokens,
  signInWithGoogleWorkspace,
} from './lib/firebase';
import {
  createEventInFirestore,
  createNoteInFirestore,
  deleteEventInFirestore,
  deleteNoteInFirestore,
  ensureUserProfile,
  getUserPreferences,
  subscribeUserEvents,
  subscribeUserNotes,
  updateEventInFirestore,
  updateNoteFieldsInFirestore,
  updateUserPreferences,
} from './lib/firestoreStore';
import {
  createGoogleCalendarEvent,
  createGoogleTask,
  deleteGoogleCalendarEvent,
  deleteGoogleTask,
  fetchGoogleTasks,
  fetchUpcomingCalendarEvents,
  toggleGoogleTaskStatus,
} from './lib/googleWorkspace';
import type {
  AppSettings,
  AppTab,
  EventType,
  GoogleCalendarEventItem,
  GoogleTaskItem,
  NoteItem,
  PendingWorkspaceMutation,
  PriorityLevel,
  WorkflowStage,
  WorkspaceEvent,
} from './types';
import {
  collectCategoriesAndTags,
  computeDueAlerts,
  createEmptyWorkspaceData,
  filterAndSortNotes,
  generateSafeId,
  purgeLegacyDemoWorkspace,
  validateEventInput,
  validateNoteInput,
} from './utils/workspaceLogic';
import {
  buildDesktopNotificationPayload,
  buildNotificationLedgerKey,
  DEFAULT_APP_SETTINGS,
  filterPendingDesktopAlerts,
  parseShortcutAction,
  pruneNotificationLedger,
  sanitizeAppSettings,
  sanitizeNotificationLedger,
} from './utils/desktopAppLogic';
import {
  closeDesktopNotificationsByTag,
  closeLegacyDemoNotifications,
  sendDesktopNotification,
} from './utils/desktopNotifications';
import {
  sanitizeAuthSessionHint,
  sanitizeCloudSnapshotCache,
  sanitizeWorkspaceDisplayCache,
  type AuthSessionHint,
} from './utils/authSessionLogic';
import {
  buildFirebaseAuthorizedDomainsUrl,
  formatFirebaseAuthErrorMessage,
  getElectronDesktopBridge,
  isElectronDesktopApp,
  isUnauthorizedDomainError,
  parseDesktopAuthQuery,
} from './utils/desktopBridge';
import { ConfirmationModal } from './components/ConfirmationModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { NotesView } from './components/NotesView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { QuickCaptureBar } from './components/QuickCaptureBar';

const DesktopAuthBridge = lazy(() =>
  import('./components/DesktopAuthBridge').then((m) => ({ default: m.DesktopAuthBridge }))
);
const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView }))
);
const EventsDeadlinesView = lazy(() =>
  import('./components/EventsDeadlinesView').then((m) => ({ default: m.EventsDeadlinesView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const WorkflowBoard = lazy(() =>
  import('./components/WorkflowBoard').then((m) => ({ default: m.WorkflowBoard }))
);
const NoteEditorDrawer = lazy(() =>
  import('./components/NoteEditorDrawer').then((m) => ({ default: m.NoteEditorDrawer }))
);
const NotificationDrawer = lazy(() =>
  import('./components/NotificationDrawer').then((m) => ({ default: m.NotificationDrawer }))
);

const LOCAL_STORAGE_KEY = 'luminanote_workspace_v1';
const SETTINGS_STORAGE_KEY = 'luminanote_settings_v1';
const SESSION_HINT_STORAGE_KEY = 'luminanote_session_hint_v1';
const WORKSPACE_CACHE_STORAGE_KEY = 'luminanote_workspace_cache_v1';
const CLOUD_SNAPSHOT_CACHE_KEY = 'luminanote_cloud_cache_v1';
const NOTIFIED_LEDGER_STORAGE_KEY = 'luminanote_notified_ledger_v1';
const PROFILE_SYNC_PREFIX = 'luminanote_profile_sync_';

function loadSessionHint(): AuthSessionHint | null {
  try {
    const raw = localStorage.getItem(SESSION_HINT_STORAGE_KEY);
    if (raw) return sanitizeAuthSessionHint(JSON.parse(raw));
  } catch {
    // ignore storage parse error
  }
  return null;
}

function loadWorkspaceDisplayCache(uid: string) {
  try {
    const raw = localStorage.getItem(WORKSPACE_CACHE_STORAGE_KEY);
    if (raw) return sanitizeWorkspaceDisplayCache(JSON.parse(raw), uid);
  } catch {
    // ignore storage parse error
  }
  return null;
}

function loadCloudSnapshotCache(uid: string) {
  try {
    const raw = localStorage.getItem(CLOUD_SNAPSHOT_CACHE_KEY);
    if (raw) return sanitizeCloudSnapshotCache(JSON.parse(raw), uid);
  } catch {
    // ignore storage parse error
  }
  return null;
}

function loadNotificationLedger(): Record<string, number> {
  try {
    const raw = localStorage.getItem(NOTIFIED_LEDGER_STORAGE_KEY);
    if (raw) return sanitizeNotificationLedger(JSON.parse(raw));
  } catch {
    // ignore storage parse error
  }
  return {};
}

function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return sanitizeAppSettings(JSON.parse(raw));
    }
  } catch {
    // ignore storage parse error
  }
  return { ...DEFAULT_APP_SETTINGS };
}

interface LocalWorkspaceStore {
  notes: NoteItem[];
  events: WorkspaceEvent[];
}

function loadLocalStore(): LocalWorkspaceStore {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalWorkspaceStore;
      if (Array.isArray(parsed.notes) && Array.isArray(parsed.events)) {
        const cleaned = purgeLegacyDemoWorkspace(parsed);
        if (cleaned.changed) {
          try {
            localStorage.setItem(
              LOCAL_STORAGE_KEY,
              JSON.stringify({ notes: cleaned.notes, events: cleaned.events })
            );
          } catch {
            // ignore quota errors
          }
        }
        return { notes: cleaned.notes, events: cleaned.events };
      }
    }
  } catch {
    // ignore storage parse error
  }
  return createEmptyWorkspaceData();
}

const NEXT_STAGE: Record<WorkflowStage, WorkflowStage | null> = {
  idea: 'in_progress',
  in_progress: 'upcoming',
  upcoming: 'done',
  done: null,
};

function TabFallback() {
  return (
    <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
      Đang mở giao diện...
    </div>
  );
}

export default function App() {
  const desktopAuthQuery = useMemo(
    () =>
      typeof window !== 'undefined' && !isElectronDesktopApp()
        ? parseDesktopAuthQuery(window.location.search)
        : { isDesktopAuthBridge: false, nonce: '' },
    []
  );

  if (desktopAuthQuery.isDesktopAuthBridge) {
    return (
      <Suspense fallback={<TabFallback />}>
        <DesktopAuthBridge nonce={desktopAuthQuery.nonce} />
      </Suspense>
    );
  }

  return <WorkspaceApp />;
}

function WorkspaceApp() {
  const [activeTab, setActiveTab] = useState<AppTab>('notes');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Instant local-first boot hint & snapshot
  const initialSessionHint = useMemo(() => loadSessionHint(), []);
  const initialSnapshot = useMemo(
    () => (initialSessionHint ? loadCloudSnapshotCache(initialSessionHint.uid) : null),
    [initialSessionHint]
  );

  // Auth & Workspace OAuth token (memory only)
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionHint, setSessionHint] = useState<AuthSessionHint | null>(initialSessionHint);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [awaitingBrowserSignIn, setAwaitingBrowserSignIn] = useState(false);
  const [needsLocalhostDomainSetup, setNeedsLocalhostDomainSetup] = useState(false);
  const [copiedLocalhost, setCopiedLocalhost] = useState(false);
  const activeDesktopNonceRef = useRef<string | null>(null);

  // Local fallback store when unauthenticated
  const [localStore, setLocalStore] = useState<LocalWorkspaceStore>(() => loadLocalStore());
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadAppSettings());
  const [cloudNotes, setCloudNotes] = useState<NoteItem[]>(() => initialSnapshot?.notes ?? []);
  const [cloudEvents, setCloudEvents] = useState<WorkspaceEvent[]>(() => initialSnapshot?.events ?? []);
  const [cloudEventsLoaded, setCloudEventsLoaded] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Filters & Editor State
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<WorkflowStage | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string | 'all'>('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);

  // Event prefill from calendar or note conversion
  const [eventPrefill, setEventPrefill] = useState<{
    date?: string;
    title?: string;
    description?: string;
    linkedNoteId?: string;
  }>({});

  // Notifications
  const [notifOpen, setNotifOpen] = useState(false);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Set<string>>(() => new Set());
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const notifiedLedgerRef = useRef<Record<string, number>>(loadNotificationLedger());
  const focusSearchPendingRef = useRef(false);

  // Google Calendar & Google Tasks state
  const [googleCalendarEvents, setGoogleCalendarEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const [defaultTaskListId, setDefaultTaskListId] = useState('@default');
  const [loadingGCal, setLoadingGCal] = useState(false);
  const [loadingGTasks, setLoadingGTasks] = useState(false);

  // Explicit Confirmation Modal for Workspace / Destructive Actions
  const [pendingMutation, setPendingMutation] = useState<PendingWorkspaceMutation | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const isAuthenticated = Boolean(user);
  const usingCloudView = isAuthenticated || (!authReady && Boolean(sessionHint));
  const notes = usingCloudView ? cloudNotes : localStore.notes;
  const events = usingCloudView ? cloudEvents : localStore.events;

  // Persist local mode changes
  useEffect(() => {
    if (authReady && !isAuthenticated) {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localStore));
      } catch {
        // ignore quota errors
      }
    }
  }, [authReady, isAuthenticated, localStore]);

  // Preload inactive route chunks during idle time for instant tab switches
  useEffect(() => {
    const preloadTabs = () => {
      void import('./components/WorkflowBoard');
      void import('./components/CalendarView');
      void import('./components/EventsDeadlinesView');
      void import('./components/SettingsView');
      void import('./components/NoteEditorDrawer');
      void import('./components/NotificationDrawer');
    };
    const timer = window.setTimeout(preloadTabs, 1400);
    return () => window.clearTimeout(timer);
  }, []);

  // Tick every 60s when visible for deadline countdown & alerts (avoids background churn)
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    const timer = window.setInterval(tick, 60000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const keepSignedInRef = useRef(appSettings.keepSignedIn);
  useEffect(() => {
    keepSignedInRef.current = appSettings.keepSignedIn;
  }, [appSettings.keepSignedIn]);

  // Sync native Electron desktop state + external Chrome/Edge sign-in completion
  useEffect(() => {
    const bridge = getElectronDesktopBridge();
    if (!bridge) return;
    let active = true;
    void bridge.getDesktopState().then((state) => {
      if (!active) return;
      setAppSettings((prev) =>
        prev.startWithWindowsEnabled === state.launchAtLogin
          ? prev
          : { ...prev, startWithWindowsEnabled: state.launchAtLogin }
      );
    });
    const unsubState = bridge.onDesktopStateChange((state) => {
      if (!active) return;
      setAppSettings((prev) =>
        prev.startWithWindowsEnabled === state.launchAtLogin
          ? prev
          : { ...prev, startWithWindowsEnabled: state.launchAtLogin }
      );
    });

    const unsubAuthOk = bridge.onDesktopAuthCompleted
      ? bridge.onDesktopAuthCompleted((payload) => {
          if (!active) return;
          activeDesktopNonceRef.current = null;
          setAwaitingBrowserSignIn(false);
          setNeedsLocalhostDomainSetup(false);
          setLoggingIn(true);
          void signInWithDesktopTokens({
            idToken: payload.idToken,
            accessToken: payload.accessToken,
            keepSignedIn: keepSignedInRef.current,
          })
            .then((res) => {
              if (!active) return;
              setUser(res.user);
              setWorkspaceToken(res.accessToken);
              setStatusNotice('Đã đăng nhập Google thành công trên LuminaNote Desktop.');
            })
            .catch((err) => {
              if (!active) return;
              if (isUnauthorizedDomainError(err)) {
                setNeedsLocalhostDomainSetup(true);
              }
              setStatusNotice(formatFirebaseAuthErrorMessage(err));
            })
            .finally(() => {
              if (active) setLoggingIn(false);
            });
        })
      : () => {};

    const unsubAuthErr = bridge.onDesktopAuthFailed
      ? bridge.onDesktopAuthFailed((payload) => {
          if (!active) return;
          activeDesktopNonceRef.current = null;
          setAwaitingBrowserSignIn(false);
          setLoggingIn(false);
          if (payload.errorCode === 'auth/unauthorized-domain') {
            setNeedsLocalhostDomainSetup(true);
          }
          setStatusNotice(
            payload.errorMessage || 'Đăng nhập Google trên trình duyệt chưa hoàn tất.'
          );
        })
      : () => {};

    return () => {
      active = false;
      unsubState();
      unsubAuthOk();
      unsubAuthErr();
    };
  }, []);

  // Subscribe Firebase Auth (non-blocking boot) + deferred profile sync
  useEffect(() => {
    let profileTimer: number | null = null;
    const unsub = initAuthObserver((nextUser, token) => {
      setUser(nextUser);
      setWorkspaceToken(token);
      setAuthReady(true);
      if (nextUser) {
        const nextHint: AuthSessionHint = {
          uid: nextUser.uid,
          email: nextUser.email || '',
          displayName: nextUser.displayName || 'Người dùng Google',
          photoURL: nextUser.photoURL || null,
          savedAtMs: Date.now(),
        };
        setSessionHint(nextHint);
        try {
          if (keepSignedInRef.current) {
            localStorage.setItem(SESSION_HINT_STORAGE_KEY, JSON.stringify(nextHint));
          }
        } catch {
          // ignore storage quota errors
        }

        const snapshot = loadCloudSnapshotCache(nextUser.uid);
        if (snapshot) {
          setCloudNotes((prev) => (prev.length > 0 ? prev : snapshot.notes));
          setCloudEvents((prev) => (prev.length > 0 ? prev : snapshot.events));
        }

        if (!token) {
          const cached = loadWorkspaceDisplayCache(nextUser.uid);
          if (cached) {
            setGoogleCalendarEvents(cached.calendarEvents);
            setGoogleTasks(cached.tasks);
            setDefaultTaskListId(cached.defaultTaskListId);
          }
        }

        // Defer non-critical profile/preferences sync off the critical startup path
        if (profileTimer) window.clearTimeout(profileTimer);
        profileTimer = window.setTimeout(() => {
          const syncKey = `${PROFILE_SYNC_PREFIX}${nextUser.uid}`;
          let shouldSyncProfile = true;
          try {
            const lastSync = Number(localStorage.getItem(syncKey) || '0');
            if (Date.now() - lastSync < 12 * 3600 * 1000) {
              shouldSyncProfile = false;
            }
          } catch {
            // ignore storage errors
          }

          const prefPromise = shouldSyncProfile
            ? ensureUserProfile(
                nextUser.uid,
                nextUser.email || '',
                nextUser.displayName || 'Người dùng'
              ).then(() => {
                try {
                  localStorage.setItem(syncKey, String(Date.now()));
                } catch {
                  // ignore
                }
                return getUserPreferences(nextUser.uid);
              })
            : getUserPreferences(nextUser.uid);

          void prefPromise
            .then((prefs) => {
              if (prefs) {
                setAppSettings((prev) => ({
                  ...prev,
                  defaultNotifyLeadMinutes: prefs.notifyLeadMinutes,
                  desktopNotificationsEnabled: prefs.browserNotificationsEnabled,
                }));
              }
            })
            .catch(() => {
              // Defer silently if offline or rate-limited
            });
        }, 1200);
      } else {
        setSessionHint(null);
        setCloudEventsLoaded(false);
        try {
          localStorage.removeItem(SESSION_HINT_STORAGE_KEY);
        } catch {
          // ignore
        }
        setCloudNotes([]);
        setCloudEvents([]);
        setGoogleCalendarEvents([]);
        setGoogleTasks([]);
      }
    });
    return () => {
      if (profileTimer) window.clearTimeout(profileTimer);
      unsub();
    };
  }, []);

  // Sweep legacy demo OS tray notifications once after mount
  useEffect(() => {
    void closeLegacyDemoNotifications();
  }, []);

  // Subscribe Firestore notes & events when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    setCloudError(null);
    setCloudEventsLoaded(false);

    const unsubNotes = subscribeUserNotes(
      user.uid,
      (items) => setCloudNotes(items),
      (err) => setCloudError(err.message)
    );
    const unsubEvents = subscribeUserEvents(
      user.uid,
      (items) => {
        setCloudEvents(items);
        setCloudEventsLoaded(true);
      },
      (err) => {
        setCloudError(err.message);
        setCloudEventsLoaded(true);
      }
    );

    return () => {
      unsubNotes();
      unsubEvents();
    };
  }, [authReady, user]);

  // Keep instant-boot cloud snapshot cache updated with latest Firestore data
  useEffect(() => {
    if (!user || !cloudEventsLoaded) return;
    try {
      localStorage.setItem(
        CLOUD_SNAPSHOT_CACHE_KEY,
        JSON.stringify({
          uid: user.uid,
          notes: cloudNotes,
          events: cloudEvents,
          savedAtMs: Date.now(),
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [user, cloudEventsLoaded, cloudNotes, cloudEvents]);

  const loadGoogleCalendar = useCallback(async (token: string) => {
    setLoadingGCal(true);
    try {
      const items = await fetchUpcomingCalendarEvents(token);
      setGoogleCalendarEvents(items);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Không thể tải Google Calendar.');
    } finally {
      setLoadingGCal(false);
    }
  }, []);

  const loadGoogleTasks = useCallback(async (token: string) => {
    setLoadingGTasks(true);
    try {
      const result = await fetchGoogleTasks(token);
      setDefaultTaskListId(result.defaultListId);
      setGoogleTasks(result.tasks);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Không thể tải Google Tasks.');
    } finally {
      setLoadingGTasks(false);
    }
  }, []);

  useEffect(() => {
    if (workspaceToken) {
      void loadGoogleCalendar(workspaceToken);
      void loadGoogleTasks(workspaceToken);
    }
  }, [workspaceToken, loadGoogleCalendar, loadGoogleTasks]);

  useEffect(() => {
    if (!user || !workspaceToken) return;
    try {
      localStorage.setItem(
        WORKSPACE_CACHE_STORAGE_KEY,
        JSON.stringify({
          uid: user.uid,
          defaultTaskListId,
          calendarEvents: googleCalendarEvents,
          tasks: googleTasks,
          syncedAtMs: Date.now(),
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [user, workspaceToken, defaultTaskListId, googleCalendarEvents, googleTasks]);

  const handleGoogleSignIn = async () => {
    const bridge = getElectronDesktopBridge();
    setStatusNotice(null);
    setNeedsLocalhostDomainSetup(false);

    if (bridge?.startExternalSignIn) {
      setLoggingIn(true);
      setAwaitingBrowserSignIn(true);
      try {
        const started = await bridge.startExternalSignIn();
        activeDesktopNonceRef.current = started.nonce;
      } catch (err) {
        setAwaitingBrowserSignIn(false);
        setLoggingIn(false);
        setStatusNotice(formatFirebaseAuthErrorMessage(err));
      }
      return;
    }

    setLoggingIn(true);
    try {
      const result = await signInWithGoogleWorkspace(appSettings.keepSignedIn);
      setUser(result.user);
      setWorkspaceToken(result.accessToken);
    } catch (err) {
      if (isUnauthorizedDomainError(err)) {
        setNeedsLocalhostDomainSetup(true);
      }
      setStatusNotice(formatFirebaseAuthErrorMessage(err));
    } finally {
      setLoggingIn(false);
    }
  };

  const handleCancelExternalSignIn = () => {
    const bridge = getElectronDesktopBridge();
    if (bridge?.cancelExternalSignIn) {
      void bridge.cancelExternalSignIn(activeDesktopNonceRef.current || undefined);
    }
    activeDesktopNonceRef.current = null;
    setAwaitingBrowserSignIn(false);
    setLoggingIn(false);
  };

  const handleCopyLocalhost = async () => {
    try {
      await navigator.clipboard.writeText('localhost');
      setCopiedLocalhost(true);
      window.setTimeout(() => setCopiedLocalhost(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleOpenFirebaseConsole = () => {
    const url = buildFirebaseAuthorizedDomainsUrl(FIREBASE_PROJECT_ID);
    if (!url) return;
    const bridge = getElectronDesktopBridge();
    if (bridge?.openExternalUrl) {
      void bridge.openExternalUrl(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleLogout = async () => {
    await logoutWorkspace();
    setWorkspaceToken(null);
    setSessionHint(null);
    setCloudEventsLoaded(false);
    notifiedLedgerRef.current = {};
    try {
      localStorage.removeItem(SESSION_HINT_STORAGE_KEY);
      localStorage.removeItem(WORKSPACE_CACHE_STORAGE_KEY);
      localStorage.removeItem(CLOUD_SNAPSHOT_CACHE_KEY);
      localStorage.removeItem(NOTIFIED_LEDGER_STORAGE_KEY);
    } catch {
      // ignore
    }
    setStatusNotice('Đã đăng xuất khỏi tài khoản Google.');
  };

  const handleResetDesktopCache = () => {
    setPendingMutation({
      actionLabel: 'Làm mới bộ nhớ đệm & khắc phục khởi động Desktop',
      description:
        'Thao tác này xóa bộ nhớ đệm cục bộ, lịch sử thông báo và tải lại ứng dụng ở chế độ an toàn. Dữ liệu đã đồng bộ trên tài khoản Google của bạn vẫn giữ nguyên.',
      affectedItem: 'Bộ nhớ đệm trình duyệt & Service Worker cục bộ',
      onConfirm: async () => {
        try {
          localStorage.removeItem(WORKSPACE_CACHE_STORAGE_KEY);
          localStorage.removeItem(CLOUD_SNAPSHOT_CACHE_KEY);
          localStorage.removeItem(NOTIFIED_LEDGER_STORAGE_KEY);
          sessionStorage.setItem(FIRESTORE_SAFE_MODE_KEY, '1');
        } catch {
          // ignore storage errors
        }
        if ('serviceWorker' in navigator) {
          try {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.unregister()));
          } catch {
            // ignore SW errors
          }
        }
        if ('caches' in window) {
          try {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          } catch {
            // ignore cache storage errors
          }
        }
        window.location.reload();
      },
    });
  };

  // Filtered & sorted notes + facet lists
  const filteredNotes = useMemo(
    () =>
      filterAndSortNotes(notes, {
        searchQuery,
        stage: stageFilter,
        category: categoryFilter,
        tag: tagFilter,
      }),
    [notes, searchQuery, stageFilter, categoryFilter, tagFilter]
  );

  const { categories, tags } = useMemo(() => collectCategoriesAndTags(notes), [notes]);

  // Pre-deadline notifications
  const dueAlerts = useMemo(
    () => computeDueAlerts(events, nowMs, dismissedAlertIds),
    [events, nowMs, dismissedAlertIds]
  );

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings));
    } catch {
      // ignore storage errors
    }
  }, [appSettings]);

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setAppSettings((prev) => {
      const next = sanitizeAppSettings({ ...prev, ...patch });
      if (patch.keepSignedIn !== undefined) {
        void applyAuthPersistence(next.keepSignedIn);
        if (!next.keepSignedIn) {
          try {
            localStorage.removeItem(SESSION_HINT_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
      }
      if (user) {
        void updateUserPreferences(user.uid, {
          notifyLeadMinutes: next.defaultNotifyLeadMinutes,
          browserNotificationsEnabled: next.desktopNotificationsEnabled,
        }).catch(() => {
          // Offline queue or profile sync handled silently
        });
      }
      return next;
    });
  };

  // Gate OS notifications strictly behind authReady & real loaded events, deduplicate across reloads, and close stale tray notifications
  useEffect(() => {
    if (!authReady) return;
    if (user && !cloudEventsLoaded) return;

    const pruned = pruneNotificationLedger(notifiedLedgerRef.current, events);
    if (pruned.changed) {
      notifiedLedgerRef.current = pruned.nextLedger;
      try {
        localStorage.setItem(NOTIFIED_LEDGER_STORAGE_KEY, JSON.stringify(pruned.nextLedger));
      } catch {
        // ignore storage errors
      }
      for (const removedId of pruned.removedEventIds) {
        void closeDesktopNotificationsByTag(`luminanote_${removedId}`);
      }
    }

    if (!appSettings.desktopNotificationsEnabled || browserNotifPermission !== 'granted') return;

    const pendingAlerts = filterPendingDesktopAlerts(dueAlerts, notifiedLedgerRef.current);
    if (pendingAlerts.length === 0) return;

    const nextLedger = { ...notifiedLedgerRef.current };
    const now = Date.now();
    for (const alert of pendingAlerts) {
      nextLedger[buildNotificationLedgerKey(alert)] = now;
      void sendDesktopNotification(buildDesktopNotificationPayload(alert));
    }
    notifiedLedgerRef.current = nextLedger;
    try {
      localStorage.setItem(NOTIFIED_LEDGER_STORAGE_KEY, JSON.stringify(nextLedger));
    } catch {
      // ignore storage errors
    }
  }, [
    authReady,
    user,
    cloudEventsLoaded,
    events,
    dueAlerts,
    browserNotifPermission,
    appSettings.desktopNotificationsEnabled,
  ]);

  const handleRequestBrowserPermission = async (): Promise<
    NotificationPermission | 'unsupported'
  > => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    const permission = await Notification.requestPermission();
    setBrowserNotifPermission(permission);
    if (permission === 'granted') {
      handleUpdateSettings({ desktopNotificationsEnabled: true });
    }
    return permission;
  };

  const handleSendTestNotification = async () => {
    const ok = await sendDesktopNotification({
      title: 'LuminaNote · Thông báo thử nghiệm',
      body: 'Thông báo nhắc deadline trên màn hình máy tính đang hoạt động ổn định.',
      tag: 'luminanote_test',
    });
    if (ok) {
      setStatusNotice('Đã gửi thông báo thử ra màn hình máy tính.');
    } else {
      setStatusNotice('Không thể hiển thị thông báo hệ thống — hãy kiểm tra quyền trình duyệt.');
    }
  };

  const handleImportBackup = (imported: { notes: NoteItem[]; events: WorkspaceEvent[] }) => {
    setPendingMutation({
      actionLabel: 'Khôi phục dữ liệu từ tệp sao lưu JSON',
      description: `Sẽ thêm ${imported.notes.length} ghi chú và ${imported.events.length} sự kiện vào không gian làm việc hiện tại.`,
      affectedItem: `${imported.notes.length} ghi chú · ${imported.events.length} sự kiện`,
      onConfirm: async () => {
        if (user) {
          for (const note of imported.notes) {
            await createNoteInFirestore(user.uid, {
              ...note,
              id: generateSafeId('note'),
              ownerId: user.uid,
            });
          }
          for (const ev of imported.events) {
            await createEventInFirestore(user.uid, {
              ...ev,
              id: generateSafeId('evt'),
              ownerId: user.uid,
            });
          }
        } else {
          setLocalStore((prev) => ({
            notes: [
              ...imported.notes.map((n) => ({ ...n, id: generateSafeId('note'), ownerId: 'demo' })),
              ...prev.notes,
            ],
            events: [
              ...imported.events.map((ev) => ({
                ...ev,
                id: generateSafeId('evt'),
                ownerId: 'demo',
              })),
              ...prev.events,
            ],
          }));
        }
        setStatusNotice(
          `Đã nhập ${imported.notes.length} ghi chú và ${imported.events.length} sự kiện từ bản sao lưu.`
        );
      },
    });
  };

  // Global desktop keyboard shortcuts (Ctrl/Cmd+K search, Alt+N new note)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const hasBlockingDialog = Boolean(pendingMutation);
      const action = parseShortcutAction(e, hasBlockingDialog);
      if (!action) return;

      e.preventDefault();
      if (action === 'focus_search') {
        setEditorOpen(false);
        setNotifOpen(false);
        setActiveTab('notes');
        focusSearchPendingRef.current = true;
        const input = document.getElementById('notes-search-input') as HTMLInputElement | null;
        if (input) {
          input.focus();
          input.select();
          focusSearchPendingRef.current = false;
        }
      } else if (action === 'new_note') {
        setNotifOpen(false);
        setEditingNote(null);
        setEditorOpen(true);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [pendingMutation]);

  useEffect(() => {
    if (activeTab === 'notes' && focusSearchPendingRef.current) {
      const timer = window.setTimeout(() => {
        const input = document.getElementById('notes-search-input') as HTMLInputElement | null;
        if (input) {
          input.focus();
          input.select();
        }
        focusSearchPendingRef.current = false;
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [activeTab]);

  // Note CRUD Handlers
  const handleSaveNote = async (payload: {
    id?: string;
    title: string;
    content: string;
    stage: WorkflowStage;
    category: string;
    tags: string[];
    priority: PriorityLevel;
    dueDate?: string;
    pinned?: boolean;
    aiSummary?: string;
    aiSuggestions?: string[];
  }) => {
    const check = validateNoteInput(payload);
    if (!check.valid) throw new Error(check.error);

    const now = Date.now();
    if (payload.id) {
      if (user) {
        await updateNoteFieldsInFirestore(payload.id, {
          title: payload.title,
          content: payload.content,
          stage: payload.stage,
          category: payload.category,
          tags: payload.tags,
          priority: payload.priority,
          dueDate: payload.dueDate,
          pinned: payload.pinned,
          aiSummary: payload.aiSummary,
          aiSuggestions: payload.aiSuggestions,
        });
      } else {
        setLocalStore((prev) => ({
          ...prev,
          notes: prev.notes.map((n) =>
            n.id === payload.id
              ? {
                  ...n,
                  ...payload,
                  pinned: payload.pinned ?? n.pinned,
                  updatedAtMs: now,
                }
              : n
          ),
        }));
      }
    } else {
      const newNote: NoteItem = {
        id: generateSafeId('note'),
        ownerId: user?.uid ?? 'demo',
        title: payload.title,
        content: payload.content,
        stage: payload.stage,
        category: payload.category,
        tags: payload.tags,
        priority: payload.priority,
        dueDate: payload.dueDate,
        aiSummary: payload.aiSummary,
        aiSuggestions: payload.aiSuggestions,
        pinned: payload.pinned ?? false,
        createdAtMs: now,
        updatedAtMs: now,
      };
      if (user) {
        await createNoteInFirestore(user.uid, newNote);
      } else {
        setLocalStore((prev) => ({
          ...prev,
          notes: [newNote, ...prev.notes],
        }));
      }
    }
  };

  const handleTogglePin = async (note: NoteItem) => {
    if (user) {
      await updateNoteFieldsInFirestore(note.id, { pinned: !note.pinned });
    } else {
      setLocalStore((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === note.id ? { ...n, pinned: !n.pinned, updatedAtMs: Date.now() } : n
        ),
      }));
    }
  };

  const handleMoveStage = async (note: NoteItem, targetStage: WorkflowStage) => {
    if (user) {
      await updateNoteFieldsInFirestore(note.id, { stage: targetStage });
    } else {
      setLocalStore((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === note.id ? { ...n, stage: targetStage, updatedAtMs: Date.now() } : n
        ),
      }));
    }
  };

  const handleAdvanceStage = (note: NoteItem) => {
    const next = NEXT_STAGE[note.stage];
    if (next) void handleMoveStage(note, next);
  };

  const handleDeleteNote = (note: NoteItem) => {
    setPendingMutation({
      actionLabel: 'Xóa ghi chú khỏi không gian làm việc',
      description: 'Thao tác này sẽ xóa vĩnh viễn ghi chú và không thể hoàn tác.',
      affectedItem: note.title,
      onConfirm: async () => {
        if (user) {
          await deleteNoteInFirestore(note.id);
        } else {
          setLocalStore((prev) => ({
            ...prev,
            notes: prev.notes.filter((n) => n.id !== note.id),
          }));
        }
      },
    });
  };

  // Event & Deadline CRUD Handlers
  const handleCreateEvent = async (payload: {
    title: string;
    description: string;
    startAt: string;
    dueAt: string;
    eventType: EventType;
    priority: PriorityLevel;
    notifyBeforeMinutes: number;
    linkedNoteId?: string;
  }) => {
    const check = validateEventInput(payload);
    if (!check.valid) throw new Error(check.error);

    const now = Date.now();
    const newEvent: WorkspaceEvent = {
      id: generateSafeId('evt'),
      ownerId: user?.uid ?? 'demo',
      title: payload.title,
      description: payload.description,
      startAt: payload.startAt,
      dueAt: payload.dueAt,
      eventType: payload.eventType,
      priority: payload.priority,
      completed: false,
      notifyBeforeMinutes: payload.notifyBeforeMinutes,
      linkedNoteId: payload.linkedNoteId,
      createdAtMs: now,
      updatedAtMs: now,
    };

    if (user) {
      await createEventInFirestore(user.uid, newEvent);
    } else {
      setLocalStore((prev) => ({
        ...prev,
        events: [newEvent, ...prev.events],
      }));
    }
    setEventPrefill({});
    setStatusNotice(`Đã tạo lịch nhắc trước ${payload.notifyBeforeMinutes} phút cho "${payload.title}".`);
  };

  const handleToggleCompleteEvent = async (ev: WorkspaceEvent) => {
    const nextCompleted = !ev.completed;
    if (nextCompleted) {
      void closeDesktopNotificationsByTag(`luminanote_${ev.id}`);
    }
    if (user) {
      await updateEventInFirestore(ev.id, { completed: nextCompleted });
    } else {
      setLocalStore((prev) => ({
        ...prev,
        events: prev.events.map((item) =>
          item.id === ev.id
            ? { ...item, completed: nextCompleted, updatedAtMs: Date.now() }
            : item
        ),
      }));
    }
  };

  const handleDeleteEvent = (ev: WorkspaceEvent) => {
    setPendingMutation({
      actionLabel: 'Xóa sự kiện / deadline',
      description: 'Bạn có chắc chắn muốn xóa sự kiện và lịch nhắc này không?',
      affectedItem: ev.title,
      onConfirm: async () => {
        void closeDesktopNotificationsByTag(`luminanote_${ev.id}`);
        if (user) {
          await deleteEventInFirestore(ev.id);
        } else {
          setLocalStore((prev) => ({
            ...prev,
            events: prev.events.filter((e) => e.id !== ev.id),
          }));
        }
      },
    });
  };

  // Google Workspace Mutating Actions (ALL require ConfirmationModal!)
  const handlePushToGoogleCalendar = (ev: WorkspaceEvent) => {
    if (!workspaceToken) {
      setStatusNotice('Hãy nhấn "Sign in with Google" để đồng bộ lên Google Calendar.');
      return;
    }
    setPendingMutation({
      actionLabel: 'Tạo sự kiện trên Google Calendar',
      description: `Ứng dụng sẽ tạo sự kiện mới trên Google Calendar chính của bạn kèm lời nhắc trước ${ev.notifyBeforeMinutes} phút.`,
      affectedItem: ev.title,
      onConfirm: async () => {
        const created = await createGoogleCalendarEvent(workspaceToken, {
          summary: ev.title,
          description: ev.description,
          startAt: ev.startAt,
          endAt: ev.dueAt,
          reminderMinutes: ev.notifyBeforeMinutes,
        });
        if (user) {
          await updateEventInFirestore(ev.id, { googleCalendarEventId: created.id });
        } else {
          setLocalStore((prev) => ({
            ...prev,
            events: prev.events.map((item) =>
              item.id === ev.id ? { ...item, googleCalendarEventId: created.id } : item
            ),
          }));
        }
        await loadGoogleCalendar(workspaceToken);
        setStatusNotice(`Đã đồng bộ "${ev.title}" lên Google Calendar.`);
      },
    });
  };

  const handleDeleteGoogleCalendarEvent = (item: GoogleCalendarEventItem) => {
    if (!workspaceToken) return;
    setPendingMutation({
      actionLabel: 'Xóa sự kiện khỏi Google Calendar',
      description: 'Thao tác này sẽ xóa sự kiện trực tiếp trên Google Calendar của bạn.',
      affectedItem: item.summary || item.id,
      onConfirm: async () => {
        await deleteGoogleCalendarEvent(workspaceToken, item.id);
        await loadGoogleCalendar(workspaceToken);
        setStatusNotice('Đã xóa sự kiện khỏi Google Calendar.');
      },
    });
  };

  const handlePushEventToGoogleTasks = (ev: WorkspaceEvent) => {
    if (!workspaceToken) return;
    setPendingMutation({
      actionLabel: 'Thêm đầu việc lên Google Tasks',
      description: 'Ứng dụng sẽ tạo một công việc mới trong Google Tasks gắn hạn hoàn thành từ sự kiện này.',
      affectedItem: ev.title,
      onConfirm: async () => {
        const created = await createGoogleTask(workspaceToken, defaultTaskListId, {
          title: ev.title,
          notes: ev.description,
          dueIso: ev.dueAt,
        });
        if (user) {
          await updateEventInFirestore(ev.id, { googleTaskId: created.id });
        } else {
          setLocalStore((prev) => ({
            ...prev,
            events: prev.events.map((item) =>
              item.id === ev.id ? { ...item, googleTaskId: created.id } : item
            ),
          }));
        }
        await loadGoogleTasks(workspaceToken);
        setStatusNotice(`Đã gửi "${ev.title}" sang Google Tasks.`);
      },
    });
  };

  const handleCreateGoogleTask = (title: string, dueIso?: string) => {
    if (!workspaceToken) return;
    setPendingMutation({
      actionLabel: 'Tạo công việc mới trên Google Tasks',
      description: 'Thêm đầu việc mới vào danh sách Google Tasks mặc định của bạn.',
      affectedItem: title,
      onConfirm: async () => {
        await createGoogleTask(workspaceToken, defaultTaskListId, { title, dueIso });
        await loadGoogleTasks(workspaceToken);
        setStatusNotice(`Đã thêm "${title}" vào Google Tasks.`);
      },
    });
  };

  const handleToggleGoogleTask = (task: GoogleTaskItem) => {
    if (!workspaceToken) return;
    const nextDone = task.status !== 'completed';
    setPendingMutation({
      actionLabel: 'Cập nhật trạng thái Google Tasks',
      description: nextDone
        ? 'Đánh dấu hoàn thành công việc này trên Google Tasks?'
        : 'Mở lại trạng thái chưa hoàn thành trên Google Tasks?',
      affectedItem: task.title,
      onConfirm: async () => {
        await toggleGoogleTaskStatus(workspaceToken, task.taskListId, task.id, nextDone);
        await loadGoogleTasks(workspaceToken);
      },
    });
  };

  const handleDeleteGoogleTask = (task: GoogleTaskItem) => {
    if (!workspaceToken) return;
    setPendingMutation({
      actionLabel: 'Xóa công việc khỏi Google Tasks',
      description: 'Thao tác này sẽ xóa vĩnh viễn công việc khỏi tài khoản Google Tasks của bạn.',
      affectedItem: task.title,
      onConfirm: async () => {
        await deleteGoogleTask(workspaceToken, task.taskListId, task.id);
        await loadGoogleTasks(workspaceToken);
      },
    });
  };

  const handleConfirmPending = async () => {
    if (!pendingMutation) return;
    setConfirmBusy(true);
    try {
      await pendingMutation.onConfirm();
      setPendingMutation(null);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Thao tác thất bại.');
      setPendingMutation(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const navItems: { id: AppTab; label: string; icon: typeof NotebookPen; count?: number }[] = [
    { id: 'notes', label: 'Ghi chú', icon: NotebookPen, count: notes.length },
    {
      id: 'workflow',
      label: 'Quy trình',
      icon: Layers,
      count: notes.filter((n) => n.stage === 'in_progress').length,
    },
    { id: 'calendar', label: 'Lịch', icon: Calendar, count: events.filter((e) => !e.completed).length },
    { id: 'events', label: 'Sự kiện', icon: Flag, count: dueAlerts.length || undefined },
    { id: 'settings', label: 'Cài đặt', icon: Settings },
  ];

  const pageHeadingMap: Record<AppTab, string> = {
    notes: 'Ghi chú nhanh & Ý tưởng',
    workflow: 'Quy trình công việc',
    calendar: 'Lịch trình sắp tới',
    events: 'Sự kiện & Deadline cần xong sớm',
    settings: 'Cài đặt ứng dụng & Desktop',
  };

  return (
    <div className="min-h-screen neon-ambient-bg text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 glass-shell border-r border-white/[0.08] p-5 justify-between sticky top-0 h-screen">
        <div className="space-y-7">
          <div className="flex items-center gap-2.5 px-2">
            <img
              src="/src/assets/images/luminanote_app_icon_1797100878374.jpg"
              alt="LuminaNote app icon"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-cyan-400/30 shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
              LuminaNote
            </span>
          </div>

          <nav className="space-y-1.5" aria-label="Điều hướng chính">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-cyan-400/15 text-cyan-200 border border-cyan-400/30'
                      : 'text-slate-300 hover:text-slate-100 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="font-mono-tabular text-xs text-slate-400">{item.count}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account & Google Workspace Auth */}
        <div className="pt-4 border-t border-white/[0.08] space-y-3">
          {user ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Avatar'}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full border border-white/15 shrink-0 object-cover"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-cyan-400/20 flex items-center justify-center text-xs font-bold text-cyan-200 shrink-0">
                    {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-100 truncate">
                    {user.displayName || 'Tài khoản Google'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {workspaceToken
                      ? 'Calendar & Tasks sẵn sàng'
                      : appSettings.keepSignedIn
                      ? 'Đã lưu đăng nhập · Đang đồng bộ'
                      : 'Đã đăng nhập phiên này'}
                  </p>
                </div>
              </div>

              <GlassButton
                material="clear"
                size="md"
                icon={<LogOut className="w-3.5 h-3.5" />}
                iconPosition="start"
                onClick={handleLogout}
                className="w-full min-h-[40px] rounded-xl text-slate-200 text-xs font-medium"
              >
                Đăng xuất
              </GlassButton>
            </div>
          ) : !authReady && sessionHint ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-cyan-400/20 flex items-center justify-center text-xs font-bold text-cyan-200 shrink-0">
                {sessionHint.displayName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-100 truncate">
                  {sessionHint.displayName}
                </p>
                <p className="text-[11px] text-cyan-300 truncate">
                  Đang khôi phục phiên đăng nhập...
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-400 leading-relaxed">
                Đăng nhập Google để lưu trữ đám mây và đồng bộ Lịch & Tasks.
              </p>
              <GoogleSignInButton onClick={handleGoogleSignIn} loading={loggingIn} compact />
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-8">
        {/* Top Bar (Compact 52px on mobile, 64px on desktop) */}
        <header className="sticky top-0 z-30 h-[52px] lg:h-16 glass-shell border-b border-white/[0.08] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/src/assets/images/luminanote_app_icon_1797100878374.jpg"
              alt="LuminaNote"
              referrerPolicy="no-referrer"
              className="lg:hidden w-7 h-7 rounded-lg object-cover border border-cyan-400/30 shrink-0"
            />
            <span className="lg:hidden font-display text-base font-bold text-slate-100 whitespace-nowrap shrink-0">
              LuminaNote
            </span>
            <h1 className="hidden lg:block text-lg font-semibold text-slate-100 truncate">
              {pageHeadingMap[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <GlassButton
              material="clear"
              size="md"
              tint={0.55}
              icon={<Bell className="w-4 h-4 text-cyan-300" />}
              iconPosition="start"
              onClick={() => setNotifOpen(true)}
              aria-label={`Thông báo nhắc hạn (${dueAlerts.length})`}
              className="min-w-[44px] min-h-[44px] !px-3.5 rounded-xl text-slate-100 hover:text-white"
            >
              <span className="hidden sm:inline text-xs font-medium">Thông báo</span>
              {dueAlerts.length > 0 && (
                <span className="font-mono-tabular text-xs font-semibold text-amber-300 ml-1">
                  {dueAlerts.length}
                </span>
              )}
            </GlassButton>

            <div className="lg:hidden">
              {!user && !(!authReady && sessionHint) ? (
                <GlassButton
                  material="tinted"
                  size="md"
                  onClick={handleGoogleSignIn}
                  disabled={loggingIn}
                  className="min-h-[40px] !px-3 rounded-xl bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold"
                >
                  Google
                </GlassButton>
              ) : user ? (
                <GlassButton
                  material="clear"
                  size="md"
                  tint={0.55}
                  icon={<LogOut className="w-4 h-4" />}
                  iconPosition="start"
                  onClick={handleLogout}
                  aria-label="Đăng xuất"
                  className="min-w-[40px] min-h-[40px] !px-0 !gap-0 rounded-xl text-slate-200"
                />
              ) : null}
            </div>

            <GlassButton
              material="tinted"
              size="md"
              icon={<Plus className="w-4 h-4" />}
              iconPosition="start"
              onClick={() => {
                setEditingNote(null);
                setEditorOpen(true);
              }}
              aria-label="Tạo ghi chú mới"
              className="sm:hidden min-w-[44px] min-h-[44px] !px-0 !gap-0 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-lg shadow-cyan-500/20"
            />

            <GlassButton
              material="tinted"
              size="md"
              icon={<Plus className="w-4 h-4" />}
              iconPosition="start"
              onClick={() => {
                setEditingNote(null);
                setEditorOpen(true);
              }}
              className="hidden sm:inline-flex min-h-[44px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm shadow-lg shadow-cyan-500/20"
            >
              Ghi chú mới
            </GlassButton>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 py-5 space-y-5">
          <OfflineIndicator />
          {awaitingBrowserSignIn && (
            <div className="glass-panel rounded-2xl px-4 py-3.5 border border-cyan-400/30 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs sm:text-sm font-medium text-cyan-100">
                  Đang mở trình duyệt Chrome/Edge để đăng nhập Google...
                </p>
                <p className="text-xs text-slate-400">
                  Hãy chọn tài khoản Google trên tab trình duyệt vừa mở để tự động quay lại LuminaNote.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  className="px-3.5 py-2 min-h-[38px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-cyan-200 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Mở lại trình duyệt
                </button>
                <button
                  type="button"
                  onClick={handleCancelExternalSignIn}
                  className="px-3.5 py-2 min-h-[38px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {needsLocalhostDomainSetup && (
            <div className="glass-panel rounded-2xl px-4 py-4 border border-amber-400/35 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-semibold text-amber-200">
                      Cần thêm localhost vào Firebase Authorized Domains (chỉ làm 1 lần)
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Mở Firebase Console → mục <strong className="text-slate-100">Authorized domains</strong> → bấm{' '}
                      <strong className="text-slate-100">Add domain</strong> → nhập{' '}
                      <code className="font-mono-tabular text-cyan-200">localhost</code> và bấm Save, sau đó thử đăng nhập lại.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNeedsLocalhostDomainSetup(false)}
                  className="text-xs text-slate-400 hover:text-white shrink-0 font-medium"
                >
                  Đóng
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyLocalhost()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 text-cyan-300" />
                  {copiedLocalhost ? 'Đã chép localhost' : 'Sao chép localhost'}
                </button>
                <button
                  type="button"
                  onClick={handleOpenFirebaseConsole}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Mở Firebase Console
                </button>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-200 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Thử đăng nhập lại
                </button>
              </div>
            </div>
          )}

          {(cloudError || statusNotice) && (
            <div
              role="status"
              className={`rounded-2xl px-4 py-3 text-xs flex items-center justify-between gap-3 border ${
                cloudError
                  ? 'bg-rose-500/15 border-rose-400/30 text-rose-200'
                  : 'bg-cyan-400/10 border-cyan-400/25 text-cyan-100'
              }`}
            >
              <span className="break-words">{cloudError || statusNotice}</span>
              <button
                type="button"
                onClick={() => {
                  setCloudError(null);
                  setStatusNotice(null);
                }}
                className="text-slate-300 hover:text-white whitespace-nowrap shrink-0 font-medium"
              >
                Đóng
              </button>
            </div>
          )}

          {/* Pre-deadline inline alert banner when imminent/overdue alerts exist */}
          {dueAlerts.length > 0 && (
            <div className="glass-panel rounded-2xl px-4 py-3 border border-amber-400/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-amber-300 shrink-0" />
                <p className="text-xs sm:text-sm text-slate-100 truncate">
                  <span className="font-semibold text-amber-300">Nhắc trước hạn:</span>{' '}
                  {dueAlerts[0].title} ({dueAlerts[0].message})
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setNotifOpen(true)}
                  className="px-3 py-1.5 min-h-[36px] rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <span className="sm:hidden">Xem ({dueAlerts.length})</span>
                  <span className="hidden sm:inline">Xem tất cả ({dueAlerts.length})</span>
                </button>
              </div>
            </div>
          )}

          {(activeTab === 'notes' || activeTab === 'workflow') && (
            <QuickCaptureBar
              existingCategories={categories}
              onQuickSave={async (payload) => {
                await handleSaveNote({ ...payload, pinned: false });
              }}
            />
          )}

          {activeTab === 'notes' && (
            <NotesView
              notes={filteredNotes}
              allNotesCount={notes.length}
              searchQuery={searchQuery}
              stageFilter={stageFilter}
              categoryFilter={categoryFilter}
              tagFilter={tagFilter}
              categories={categories}
              tags={tags}
              onSearchChange={setSearchQuery}
              onStageFilterChange={setStageFilter}
              onCategoryFilterChange={setCategoryFilter}
              onTagFilterChange={setTagFilter}
              onSelectNote={(n) => {
                setEditingNote(n);
                setEditorOpen(true);
              }}
              onTogglePin={handleTogglePin}
              onAdvanceStage={handleAdvanceStage}
              onDeleteNote={handleDeleteNote}
              onCreateDeadlineFromNote={(n) => {
                setEventPrefill({
                  title: n.title,
                  description: n.content,
                  date: n.dueDate,
                  linkedNoteId: n.id,
                });
                setActiveTab('events');
              }}
              onOpenNewNote={() => {
                setEditingNote(null);
                setEditorOpen(true);
              }}
            />
          )}

          {activeTab === 'workflow' && (
            <Suspense fallback={<TabFallback />}>
              <WorkflowBoard
                notes={filteredNotes}
                onSelectNote={(n) => {
                  setEditingNote(n);
                  setEditorOpen(true);
                }}
                onMoveStage={handleMoveStage}
                onCreateDeadlineFromNote={(n) => {
                  setEventPrefill({
                    title: n.title,
                    description: n.content,
                    date: n.dueDate,
                    linkedNoteId: n.id,
                  });
                  setActiveTab('events');
                }}
              />
            </Suspense>
          )}

          {activeTab === 'calendar' && (
            <Suspense fallback={<TabFallback />}>
              <CalendarView
                events={events}
                notes={notes}
                nowMs={nowMs}
                isSignedIn={Boolean(user)}
                hasWorkspaceToken={Boolean(workspaceToken)}
                googleCalendarEvents={googleCalendarEvents}
                loadingGoogleCalendar={loadingGCal}
                onGoogleSignIn={handleGoogleSignIn}
                onRefreshGoogleCalendar={() => {
                  if (workspaceToken) void loadGoogleCalendar(workspaceToken);
                }}
                onCreateEventForDate={(dateKey) => {
                  setEventPrefill({ date: dateKey });
                  setActiveTab('events');
                }}
                onPushToGoogleCalendar={handlePushToGoogleCalendar}
                onDeleteGoogleCalendarEvent={handleDeleteGoogleCalendarEvent}
                onToggleCompleteEvent={handleToggleCompleteEvent}
              />
            </Suspense>
          )}

          {activeTab === 'events' && (
            <Suspense fallback={<TabFallback />}>
              <EventsDeadlinesView
                key={`${eventPrefill.date || ''}_${eventPrefill.title || ''}`}
                events={events}
                nowMs={nowMs}
                prefillDate={eventPrefill.date}
                prefillTitle={eventPrefill.title}
                prefillDescription={eventPrefill.description}
                prefillLinkedNoteId={eventPrefill.linkedNoteId}
                isSignedIn={Boolean(user)}
                hasWorkspaceToken={Boolean(workspaceToken)}
                defaultNotifyLeadMinutes={appSettings.defaultNotifyLeadMinutes}
                googleTasks={googleTasks}
                loadingGoogleTasks={loadingGTasks}
                onGoogleSignIn={handleGoogleSignIn}
                onRefreshGoogleTasks={() => {
                  if (workspaceToken) void loadGoogleTasks(workspaceToken);
                }}
                onCreateEvent={handleCreateEvent}
                onToggleCompleteEvent={handleToggleCompleteEvent}
                onDeleteEvent={handleDeleteEvent}
                onPushEventToGoogleCalendar={handlePushToGoogleCalendar}
                onPushEventToGoogleTasks={handlePushEventToGoogleTasks}
                onCreateGoogleTask={handleCreateGoogleTask}
                onToggleGoogleTask={handleToggleGoogleTask}
                onDeleteGoogleTask={handleDeleteGoogleTask}
              />
            </Suspense>
          )}

          {activeTab === 'settings' && (
            <Suspense fallback={<TabFallback />}>
              <SettingsView
                settings={appSettings}
                browserNotifPermission={browserNotifPermission}
                notes={notes}
                events={events}
                userEmail={user?.email ?? sessionHint?.email ?? null}
                userDisplayName={user?.displayName ?? sessionHint?.displayName ?? null}
                hasWorkspaceToken={Boolean(workspaceToken)}
                loggingIn={loggingIn}
                onUpdateSettings={handleUpdateSettings}
                onRequestBrowserPermission={handleRequestBrowserPermission}
                onSendTestNotification={handleSendTestNotification}
                onImportBackup={handleImportBackup}
                onGoogleSignIn={handleGoogleSignIn}
                onLogout={handleLogout}
                onResetDesktopCache={handleResetDesktopCache}
              />
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (Liquid Glass dock with travelling GlassLens highlight) */}
      <nav
        className="lg:hidden fixed bottom-2 inset-x-2 z-40 h-[62px]"
        aria-label="Điều hướng di động"
      >
        <GlassCard
          material="clear"
          tint={0.76}
          blur={5}
          specularSweep={false}
          optics={{
            dark: {
              tintColor: '#091022',
              borderColor: '#67e8f9',
              borderAlpha: 0.24,
              outlineAlpha: 0.25,
            },
          }}
          className="h-full w-full rounded-2xl p-1"
        >
          <div
            role="tablist"
            aria-label="Điều hướng di động"
            className="relative isolate h-full w-full grid grid-cols-5 items-center"
          >
            <GlassLens value={activeTab} />
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex flex-col items-center justify-center h-full min-h-[44px] gap-0.5 rounded-xl text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active ? 'text-cyan-200 font-semibold' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {active && (
                    <span
                      data-glass-highlight=""
                      className="absolute inset-0.5 rounded-xl bg-cyan-400/20 border border-cyan-400/35 [[data-glass-moving]_&]:opacity-0"
                    />
                  )}
                  <Icon className="relative z-20 w-5 h-5" />
                  <span className="relative z-20">{item.label}</span>
                </button>
              );
            })}
          </div>
        </GlassCard>
      </nav>

      {/* Note Editor & AI Drawer */}
      {editorOpen && (
        <Suspense fallback={null}>
          <NoteEditorDrawer
            open={editorOpen}
            note={editingNote}
            recentTitles={notes.slice(0, 8).map((n) => n.title)}
            onClose={() => setEditorOpen(false)}
            onSave={handleSaveNote}
            onCreateSuggestedNote={async (suggested) => {
              await handleSaveNote({
                ...suggested,
                tags: ['AI-Gợi-Ý'],
                priority: 'medium',
                pinned: false,
              });
              setStatusNotice(`Đã tạo ghi chú mới "${suggested.title}" từ gợi ý AI.`);
            }}
            onCreateDeadlineFromNote={(title, content, dueDate) => {
              setEditorOpen(false);
              setEventPrefill({
                title,
                description: content,
                date: dueDate,
                linkedNoteId: editingNote?.id,
              });
              setActiveTab('events');
            }}
          />
        </Suspense>
      )}

      {/* Pre-Deadline Notification Drawer */}
      {notifOpen && (
        <Suspense fallback={null}>
          <NotificationDrawer
            open={notifOpen}
            alerts={dueAlerts}
            browserNotifPermission={browserNotifPermission}
            onRequestBrowserPermission={handleRequestBrowserPermission}
            onSendTestNotification={handleSendTestNotification}
            onDismissAlert={(eventId) => {
              void closeDesktopNotificationsByTag(`luminanote_${eventId}`);
              setDismissedAlertIds((prev) => new Set([...prev, eventId]));
            }}
            onCompleteEvent={(eventId) => {
              const found = events.find((e) => e.id === eventId);
              if (found) void handleToggleCompleteEvent(found);
            }}
            onClose={() => setNotifOpen(false)}
          />
        </Suspense>
      )}

      {/* Mandatory Confirmation Modal for Google Workspace & Destructive Actions */}
      <ConfirmationModal
        pending={pendingMutation}
        busy={confirmBusy}
        onCancel={() => setPendingMutation(null)}
        onConfirm={handleConfirmPending}
      />
    </div>
  );
}
