export interface ElectronDesktopState {
  launchAtLogin: boolean;
  minimizeToTray: boolean;
  cloudApiBaseUrl: string;
  appVersion: string;
  platform: string;
}

export interface DesktopAuthCompletePayload {
  nonce: string;
  idToken: string | null;
  accessToken: string | null;
}

export interface DesktopAuthFailedPayload {
  nonce: string;
  errorCode: string;
  errorMessage: string;
}

export interface ElectronDesktopBridge {
  isDesktopApp: boolean;
  platform: string;
  getDesktopState: () => Promise<ElectronDesktopState>;
  setLaunchAtLogin: (enabled: boolean) => Promise<ElectronDesktopState>;
  setMinimizeToTray: (enabled: boolean) => Promise<ElectronDesktopState>;
  setCloudApiBaseUrl: (url: string) => Promise<ElectronDesktopState>;
  startExternalSignIn?: () => Promise<{ started: boolean; nonce: string }>;
  cancelExternalSignIn?: (nonce?: string) => Promise<{ cancelled: boolean }>;
  openExternalUrl?: (url: string) => Promise<boolean>;
  onDesktopStateChange: (listener: (state: ElectronDesktopState) => void) => () => void;
  onDesktopAuthCompleted?: (
    listener: (payload: DesktopAuthCompletePayload) => void
  ) => () => void;
  onDesktopAuthFailed?: (listener: (payload: DesktopAuthFailedPayload) => void) => () => void;
}

declare global {
  interface Window {
    luminanoteDesktop?: ElectronDesktopBridge;
  }
}

export function getElectronDesktopBridge(): ElectronDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.luminanoteDesktop;
  if (!bridge || bridge.isDesktopApp !== true) return null;
  return bridge;
}

export function isElectronDesktopApp(): boolean {
  return getElectronDesktopBridge() !== null;
}

export function normalizeCloudApiUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
  } catch {
    return '';
  }
}

export function buildGithubDesktopLinks(rawRepoInput: string): {
  valid: boolean;
  releasesUrl: string;
  actionsUrl: string;
} {
  const trimmed = rawRepoInput.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, releasesUrl: '', actionsUrl: '' };
  }

  let repoPath = '';
  const shortMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (shortMatch) {
    repoPath = `${shortMatch[1]}/${shortMatch[2].replace(/\.git$/i, '')}`;
  } else {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase() === 'github.com') {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
          repoPath = `${parts[0]}/${parts[1].replace(/\.git$/i, '')}`;
        }
      }
    } catch {
      return { valid: false, releasesUrl: '', actionsUrl: '' };
    }
  }

  if (!repoPath) {
    return { valid: false, releasesUrl: '', actionsUrl: '' };
  }

  return {
    valid: true,
    releasesUrl: `https://github.com/${repoPath}/releases`,
    actionsUrl: `https://github.com/${repoPath}/actions`,
  };
}

export function parseDesktopAuthQuery(search: string): {
  isDesktopAuthBridge: boolean;
  nonce: string;
} {
  if (!search) return { isDesktopAuthBridge: false, nonce: '' };
  try {
    const params = new URLSearchParams(search);
    const enabled = params.get('desktopAuth') === '1';
    const nonce = (params.get('nonce') || '').trim();
    if (!enabled || !/^[a-zA-Z0-9_-]{8,128}$/.test(nonce)) {
      return { isDesktopAuthBridge: false, nonce: '' };
    }
    return { isDesktopAuthBridge: true, nonce };
  } catch {
    return { isDesktopAuthBridge: false, nonce: '' };
  }
}

export function buildFirebaseAuthorizedDomainsUrl(projectId: string): string {
  const trimmed = projectId.trim();
  if (!/^[a-z0-9-]+$/.test(trimmed)) return '';
  return `https://console.firebase.google.com/project/${encodeURIComponent(trimmed)}/authentication/settings`;
}

export function extractFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = msg.match(/auth\/[a-z0-9-]+/i);
  return match ? match[0].toLowerCase() : '';
}

export function isUnauthorizedDomainError(err: unknown): boolean {
  return extractFirebaseErrorCode(err) === 'auth/unauthorized-domain';
}

export function formatFirebaseAuthErrorMessage(err: unknown): string {
  const code = extractFirebaseErrorCode(err);
  switch (code) {
    case 'auth/unauthorized-domain':
      return 'Tên miền localhost chưa được thêm vào Firebase Authorized Domains. Hãy thêm localhost một lần trong Firebase Console rồi thử lại.';
    case 'auth/popup-closed-by-user':
      return 'Cửa sổ đăng nhập Google đã bị đóng trước khi hoàn tất.';
    case 'auth/popup-blocked':
      return 'Trình duyệt đang chặn cửa sổ bật lên. Hãy cho phép popup rồi bấm thử lại.';
    case 'auth/network-request-failed':
      return 'Không có kết nối mạng để xác thực Google. Vui lòng kiểm tra Internet.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Đăng nhập Google chưa hoàn tất. Vui lòng thử lại.';
  }
}
