import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  ExternalLink,
  Keyboard,
  Laptop,
  LogOut,
  Power,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AppSettings, NoteItem, WorkspaceEvent } from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { buildWorkspaceBackupJson, parseWorkspaceBackupJson } from '../utils/desktopAppLogic';
import {
  buildGithubDesktopLinks,
  getElectronDesktopBridge,
  normalizeCloudApiUrl,
  type ElectronDesktopState,
} from '../utils/desktopBridge';
import { GoogleSignInButton } from './GoogleSignInButton';

const GITHUB_REPO_STORAGE_KEY = 'luminanote_github_repo_v1';

interface SettingsViewProps {
  settings: AppSettings;
  browserNotifPermission: NotificationPermission | 'unsupported';
  notes: NoteItem[];
  events: WorkspaceEvent[];
  userEmail: string | null;
  userDisplayName: string | null;
  hasWorkspaceToken: boolean;
  loggingIn: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRequestBrowserPermission: () => Promise<NotificationPermission | 'unsupported'>;
  onSendTestNotification: () => void;
  onImportBackup: (data: { notes: NoteItem[]; events: WorkspaceEvent[] }) => void;
  onGoogleSignIn: () => void;
  onLogout: () => void;
  onResetDesktopCache: () => void;
}

const LEAD_OPTIONS = [
  { value: 15, label: 'Trước 15 phút' },
  { value: 30, label: 'Trước 30 phút' },
  { value: 60, label: 'Trước 1 giờ' },
  { value: 120, label: 'Trước 2 giờ' },
  { value: 360, label: 'Trước 6 giờ' },
  { value: 1440, label: 'Trước 1 ngày' },
];

export function SettingsView({
  settings,
  browserNotifPermission,
  notes,
  events,
  userEmail,
  userDisplayName,
  hasWorkspaceToken,
  loggingIn,
  onUpdateSettings,
  onRequestBrowserPermission,
  onSendTestNotification,
  onImportBackup,
  onGoogleSignIn,
  onLogout,
  onResetDesktopCache,
}: SettingsViewProps) {
  const { isInstalled, isInstallable, isInIframe, isIOS, install } = usePWAInstall();
  const { isOnline } = useOnlineStatus();
  const desktopBridge = getElectronDesktopBridge();
  const isDesktopApp = Boolean(desktopBridge);

  const [desktopState, setDesktopState] = useState<ElectronDesktopState | null>(null);
  const [cloudUrlDraft, setCloudUrlDraft] = useState('');
  const [cloudUrlNotice, setCloudUrlNotice] = useState<string | null>(null);
  const [githubRepoInput, setGithubRepoInput] = useState(() => {
    try {
      return localStorage.getItem(GITHUB_REPO_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';
  const githubLinks = buildGithubDesktopLinks(githubRepoInput);

  useEffect(() => {
    if (!desktopBridge) return;
    let active = true;
    void desktopBridge.getDesktopState().then((state) => {
      if (!active) return;
      setDesktopState(state);
      setCloudUrlDraft(state.cloudApiBaseUrl);
    });
    const unsub = desktopBridge.onDesktopStateChange((next) => {
      if (!active) return;
      setDesktopState(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [desktopBridge]);

  const handleSaveGithubRepo = (value: string) => {
    setGithubRepoInput(value);
    try {
      localStorage.setItem(GITHUB_REPO_STORAGE_KEY, value);
    } catch {
      // ignore storage errors
    }
  };

  const handleToggleNativeStartup = async () => {
    if (!desktopBridge || !desktopState) return;
    const nextState = await desktopBridge.setLaunchAtLogin(!desktopState.launchAtLogin);
    setDesktopState(nextState);
    onUpdateSettings({ startWithWindowsEnabled: nextState.launchAtLogin });
  };

  const handleToggleMinimizeToTray = async () => {
    if (!desktopBridge || !desktopState) return;
    const nextState = await desktopBridge.setMinimizeToTray(!desktopState.minimizeToTray);
    setDesktopState(nextState);
  };

  const handleSaveCloudApiUrl = async () => {
    if (!desktopBridge) return;
    const normalized = normalizeCloudApiUrl(cloudUrlDraft);
    if (cloudUrlDraft.trim() && !normalized) {
      setCloudUrlNotice('Vui lòng nhập URL hợp lệ bắt đầu bằng https:// hoặc http://');
      return;
    }
    const nextState = await desktopBridge.setCloudApiBaseUrl(normalized);
    setDesktopState(nextState);
    setCloudUrlDraft(nextState.cloudApiBaseUrl);
    setCloudUrlNotice('Đã lưu địa chỉ máy chủ AI đám mây.');
    window.setTimeout(() => setCloudUrlNotice(null), 2500);
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleToggleDesktopNotif = async () => {
    if (!settings.desktopNotificationsEnabled) {
      if (browserNotifPermission === 'default') {
        const result = await onRequestBrowserPermission();
        if (result === 'granted') {
          onUpdateSettings({ desktopNotificationsEnabled: true });
        }
        return;
      }
      if (browserNotifPermission === 'granted') {
        onUpdateSettings({ desktopNotificationsEnabled: true });
        return;
      }
      onUpdateSettings({ desktopNotificationsEnabled: true });
    } else {
      onUpdateSettings({ desktopNotificationsEnabled: false });
    }
  };

  const handleExportJson = () => {
    try {
      const json = buildWorkspaceBackupJson(notes, events);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const today = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `luminanote-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupFeedback({
        type: 'ok',
        text: `Đã xuất ${notes.length} ghi chú và ${events.length} sự kiện ra tệp JSON.`,
      });
    } catch {
      setBackupFeedback({ type: 'err', text: 'Không thể tạo tệp sao lưu lúc này.' });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseWorkspaceBackupJson(text);
      onImportBackup(parsed);
      setBackupFeedback({
        type: 'ok',
        text: `Đã đọc tệp sao lưu (${parsed.notes.length} ghi chú, ${parsed.events.length} sự kiện).`,
      });
    } catch (err) {
      setBackupFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Tệp sao lưu không hợp lệ.',
      });
    }
  };

  const notifStatusText =
    browserNotifPermission === 'granted'
      ? settings.desktopNotificationsEnabled
        ? 'Đang bật — nhận thông báo nổi ngoài màn hình Windows/macOS'
        : 'Trình duyệt đã cấp quyền, đang tạm tắt nhận thông báo trong app'
      : browserNotifPermission === 'denied'
      ? 'Đang bị chặn — mở biểu tượng ổ khóa trên thanh địa chỉ trình duyệt để Cho phép thông báo'
      : browserNotifPermission === 'unsupported'
      ? 'Trình duyệt hiện tại không hỗ trợ Web Notification'
      : 'Chưa cấp quyền — bật công tắc để trình duyệt hỏi quyền hiển thị thông báo';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
        {/* Card 1: Standalone Windows Desktop App & System Controls */}
        <section className="glass-panel rounded-2xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/luminanote_app_icon_1797100878374.jpg"
                  alt="Biểu tượng ứng dụng LuminaNote"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-cyan-400/35 shrink-0"
                />
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    {isDesktopApp
                      ? 'LuminaNote Desktop App (Windows)'
                      : 'Tải Desktop App độc lập (.exe)'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isDesktopApp
                      ? `Đang chạy độc lập · Phiên bản ${desktopState?.appVersion || '1.0.0'} · Khay hệ thống sẵn sàng`
                      : 'Cài đặt file .exe riêng cho Windows 10/11, không phụ thuộc lối tắt Chrome'}
                  </p>
                </div>
              </div>
              <a
                href="/pwa-512x512.png"
                download="luminanote-app-icon-512.png"
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-cyan-300" />
                Tải icon
              </a>
            </div>

            {isDesktopApp ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-950/55 border border-white/[0.06] p-4 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Power className="w-4 h-4 text-cyan-300 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-slate-100">
                          Khởi động cùng Windows
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Tự chạy nền ở khay hệ thống khi mở máy tính, không cần trình duyệt.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(desktopState?.launchAtLogin)}
                      aria-label="Khởi động cùng Windows"
                      onClick={() => void handleToggleNativeStartup()}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                        desktopState?.launchAtLogin
                          ? 'bg-cyan-400 border-cyan-300'
                          : 'bg-slate-800 border-white/15'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                          desktopState?.launchAtLogin
                            ? 'translate-x-6 bg-slate-950'
                            : 'translate-x-1 bg-slate-300'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-4">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Laptop className="w-4 h-4 text-indigo-300 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-slate-100">
                          Thu gọn xuống khay hệ thống khi bấm đóng
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Giữ app chạy ngầm để gửi thông báo deadline; nhấp chuột phải vào khay để thoát hẳn.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(desktopState?.minimizeToTray)}
                      aria-label="Thu gọn xuống khay hệ thống khi bấm đóng"
                      onClick={() => void handleToggleMinimizeToTray()}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                        desktopState?.minimizeToTray
                          ? 'bg-cyan-400 border-cyan-300'
                          : 'bg-slate-800 border-white/15'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                          desktopState?.minimizeToTray
                            ? 'translate-x-6 bg-slate-950'
                            : 'translate-x-1 bg-slate-300'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950/55 border border-white/[0.06] p-4 space-y-2.5">
                  <label
                    htmlFor="desktop-cloud-api-url"
                    className="block text-sm font-medium text-slate-100"
                  >
                    Máy chủ AI đám mây (khi dùng tính năng AI trên Desktop)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="desktop-cloud-api-url"
                      type="url"
                      value={cloudUrlDraft}
                      onChange={(e) => setCloudUrlDraft(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/10 text-xs text-slate-100 font-mono-tabular focus:outline-none focus:border-cyan-400/60"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveCloudApiUrl()}
                      className="px-4 py-2 min-h-[44px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-cyan-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                    >
                      Lưu máy chủ
                    </button>
                  </div>
                  {cloudUrlNotice && <p className="text-xs text-emerald-300">{cloudUrlNotice}</p>}
                </div>
              </div>
            ) : (
              <>
                {/* Standalone Windows .exe Installer Guide via GitHub Releases / Local Electron */}
                <div className="rounded-xl bg-slate-950/55 border border-cyan-400/20 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Laptop className="w-4 h-4 text-cyan-300 mt-0.5 shrink-0" />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-slate-100">
                        Cài đặt phần mềm Windows (.exe) qua Electron & GitHub
                      </p>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Dự án đã tích hợp sẵn bộ đóng gói Electron và quy trình GitHub Actions để tự xuất ra file{' '}
                        <span className="font-mono-tabular text-cyan-200">LuminaNote-Setup.exe</span> và bản chạy ngay{' '}
                        <span className="font-mono-tabular text-cyan-200">Portable.exe</span>.
                      </p>
                    </div>
                  </div>

                  <ol className="space-y-1.5 text-xs text-slate-300 leading-relaxed pt-1 border-t border-white/[0.06]">
                    <li>
                      <span className="font-mono-tabular text-cyan-300 font-semibold">01.</span>{' '}
                      Đẩy mã nguồn lên kho GitHub của bạn (nhánh <code className="font-mono-tabular text-slate-100">main</code> hoặc gắn tag <code className="font-mono-tabular text-slate-100">v1.0.0</code>).
                    </li>
                    <li>
                      <span className="font-mono-tabular text-cyan-300 font-semibold">02.</span>{' '}
                      Vào tab <strong className="text-slate-100">Actions</strong> trên GitHub → workflow{' '}
                      <strong className="text-slate-100">Build Windows Desktop (.exe)</strong> sẽ tự động tạo bộ cài Windows.
                    </li>
                    <li>
                      <span className="font-mono-tabular text-cyan-300 font-semibold">03.</span>{' '}
                      Tải file <strong className="text-slate-100">.exe</strong> trong mục{' '}
                      <strong className="text-slate-100">Artifacts</strong> hoặc <strong className="text-slate-100">Releases</strong> để cài đặt độc lập (hỗ trợ System Tray & khởi động cùng Windows thật).
                    </li>
                  </ol>

                  <div className="space-y-2 pt-1">
                    <label htmlFor="github-repo-input" className="block text-xs text-slate-400">
                      Kho GitHub của bạn (tùy chọn để mở nhanh trang tải .exe)
                    </label>
                    <input
                      id="github-repo-input"
                      type="text"
                      value={githubRepoInput}
                      onChange={(e) => handleSaveGithubRepo(e.target.value)}
                      placeholder="VD: tranthienloc/luminanote hoặc https://github.com/..."
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/10 text-xs text-slate-100 font-mono-tabular focus:outline-none focus:border-cyan-400/60"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {githubLinks.valid && (
                        <>
                          <a
                            href={githubLinks.releasesUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Tải file .exe (Releases)
                          </a>
                          <a
                            href={githubLinks.actionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Mở GitHub Actions
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void copyText('build-win-cmd', 'npm run build:win')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-mono-tabular transition-colors whitespace-nowrap"
                      >
                        {copiedKey === 'build-win-cmd' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === 'build-win-cmd'
                          ? 'Đã chép lệnh build .exe'
                          : 'Sao chép lệnh tự build: npm run build:win'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Secondary Web/PWA Install Option */}
                <div className="rounded-xl bg-slate-950/55 border border-white/[0.06] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-slate-100">
                        {isInstalled ? 'Đang mở dạng ứng dụng trình duyệt' : 'Hoặc mở nhanh từ trình duyệt'}
                      </p>
                      <p className="text-xs text-slate-400">
                        {isIOS
                          ? 'Trên iPhone/iPad, nhấn Chia sẻ trong Safari rồi chọn Thêm vào Màn hình chính.'
                          : isInstalled
                          ? 'Bạn đang chạy cửa sổ web tách riêng.'
                          : 'Dùng tạm trong khi chưa tải file .exe Windows.'}
                      </p>
                    </div>

                    {!isInstalled && isInstallable && (
                      <button
                        type="button"
                        onClick={() => void install()}
                        className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Cài lối tắt nhanh
                      </button>
                    )}

                    {!isInstalled && !isInstallable && !isIOS && isInIframe && (
                      <a
                        href={currentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Mở ở tab riêng
                      </a>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Card 2: Desktop Notifications & Reminder Defaults */}
        <section className="glass-panel rounded-2xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Thông báo trên Desktop & Nhắc hạn
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Hiển thị cảnh báo trước khi công việc hoặc sự kiện đến deadline
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/55 border border-white/[0.06] p-4 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-100">
                    Cho phép thông báo trên Desktop
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">{notifStatusText}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={
                    settings.desktopNotificationsEnabled && browserNotifPermission === 'granted'
                  }
                  aria-label="Cho phép thông báo trên Desktop"
                  onClick={() => void handleToggleDesktopNotif()}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                    settings.desktopNotificationsEnabled && browserNotifPermission === 'granted'
                      ? 'bg-cyan-400 border-cyan-300'
                      : 'bg-slate-800 border-white/15'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                      settings.desktopNotificationsEnabled && browserNotifPermission === 'granted'
                        ? 'translate-x-6 bg-slate-950'
                        : 'translate-x-1 bg-slate-300'
                    }`}
                  />
                </button>
              </div>

              {(browserNotifPermission === 'default' || browserNotifPermission === 'granted') && (
                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/[0.06]">
                  {browserNotifPermission === 'default' && (
                    <button
                      type="button"
                      onClick={() => void handleToggleDesktopNotif()}
                      className="px-3.5 py-2 min-h-[40px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-cyan-200 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      Cấp quyền thông báo Desktop
                    </button>
                  )}
                  {browserNotifPermission === 'granted' && (
                    <button
                      type="button"
                      onClick={onSendTestNotification}
                      className="px-3.5 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      Gửi thông báo thử ra màn hình
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-slate-950/55 border border-white/[0.06] p-4 space-y-2">
              <label
                htmlFor="settings-default-lead-time"
                className="block text-sm font-medium text-slate-100"
              >
                Thời gian nhắc trước mặc định khi tạo sự kiện mới
              </label>
              <select
                id="settings-default-lead-time"
                value={settings.defaultNotifyLeadMinutes}
                onChange={(e) =>
                  onUpdateSettings({ defaultNotifyLeadMinutes: Number(e.target.value) })
                }
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/60"
              >
                {LEAD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Keyboard Shortcuts Reference */}
            <div className="rounded-xl bg-slate-950/55 border border-white/[0.06] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                <Keyboard className="w-4 h-4 text-cyan-300" />
                <span>Phím tắt bàn phím</span>
              </div>
              <div className="divide-y divide-white/[0.06] text-xs">
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <span className="text-slate-300">Tìm kiếm nhanh ghi chú</span>
                  <span className="font-mono-tabular text-cyan-200">Ctrl / Cmd + K</span>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <span className="text-slate-300">Tạo ghi chú / ý tưởng mới</span>
                  <span className="font-mono-tabular text-cyan-200">Alt + N</span>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <span className="text-slate-300">Đóng khung soạn thảo hoặc bảng</span>
                  <span className="font-mono-tabular text-cyan-200">Esc</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Row: Offline Data Backup & Google Workspace Account */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
        {/* Card 3: Offline Sync & Backup */}
        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-400/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5 text-amber-300" />}
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Dữ liệu ngoại tuyến & Sao lưu
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
                  {isOnline ? 'Đang trực tuyến' : 'Đang ngoại tuyến'} · {notes.length} ghi chú · {events.length} sự kiện
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Dữ liệu được lưu bền vững ngay trên trình duyệt để bạn làm việc khi mất mạng và tự động đồng bộ lại khi kết nối trở lại. Bạn có thể xuất tệp JSON để sao lưu thủ công bất kỳ lúc nào.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-cyan-300" />
              Xuất sao lưu JSON
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
              aria-label="Chọn tệp sao lưu JSON để nhập"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4 text-indigo-300" />
              Nhập từ tệp JSON
            </button>

            <button
              type="button"
              onClick={onResetDesktopCache}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/25 text-amber-200 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Làm mới bộ nhớ đệm Desktop
            </button>
          </div>

          {backupFeedback && (
            <p
              className={`text-xs ${
                backupFeedback.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {backupFeedback.text}
            </p>
          )}
        </section>

        {/* Card 4: Account & Google Workspace Sync */}
        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-400/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Tài khoản & Đồng bộ Google Workspace
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {userEmail
                  ? `${userDisplayName || 'Người dùng'} · ${userEmail}`
                  : 'Đang dùng chế độ cục bộ trên máy này'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/55 border border-white/[0.06] p-3.5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-100">
                Lưu đăng nhập trên thiết bị này
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {settings.keepSignedIn
                  ? 'Tự động giữ tài khoản sau khi đóng và mở lại ứng dụng'
                  : 'Chỉ giữ đăng nhập trong phiên mở ứng dụng hiện tại'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.keepSignedIn}
              aria-label="Lưu đăng nhập trên thiết bị này"
              onClick={() => onUpdateSettings({ keepSignedIn: !settings.keepSignedIn })}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                settings.keepSignedIn
                  ? 'bg-cyan-400 border-cyan-300'
                  : 'bg-slate-800 border-white/15'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                  settings.keepSignedIn
                    ? 'translate-x-6 bg-slate-950'
                    : 'translate-x-1 bg-slate-300'
                }`}
              />
            </button>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {userEmail
              ? hasWorkspaceToken
                ? 'Đã lưu phiên đăng nhập đám mây và kết nối trực tiếp với Google Calendar & Google Tasks.'
                : 'Tài khoản LuminaNote của bạn vẫn đang đăng nhập và đồng bộ đám mây tự động. Nhấn làm mới bên dưới nếu bạn cần đẩy/tải dữ liệu mới từ Google Calendar hoặc Tasks.'
              : 'Đăng nhập bằng Google để đồng bộ ghi chú qua nhiều thiết bị và đẩy lịch hẹn sang Google Calendar / Google Tasks.'}
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            {!userEmail ? (
              <GoogleSignInButton onClick={onGoogleSignIn} loading={loggingIn} />
            ) : (
              <>
                {!hasWorkspaceToken && (
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    disabled={loggingIn}
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-cyan-200 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-4 h-4 ${loggingIn ? 'animate-spin' : ''}`} />
                    {loggingIn ? 'Đang kết nối...' : 'Làm mới đồng bộ Calendar & Tasks'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  Đăng xuất
                </button>
              </>
            )}
            {hasWorkspaceToken && (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                <RefreshCw className="w-3.5 h-3.5" />
                Calendar & Tasks đã sẵn sàng
              </span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
