export interface ElectronDesktopState {
  launchAtLogin: boolean;
  minimizeToTray: boolean;
  cloudApiBaseUrl: string;
  appVersion: string;
  platform: string;
}

export interface ElectronDesktopBridge {
  isDesktopApp: boolean;
  platform: string;
  getDesktopState: () => Promise<ElectronDesktopState>;
  setLaunchAtLogin: (enabled: boolean) => Promise<ElectronDesktopState>;
  setMinimizeToTray: (enabled: boolean) => Promise<ElectronDesktopState>;
  setCloudApiBaseUrl: (url: string) => Promise<ElectronDesktopState>;
  onDesktopStateChange: (listener: (state: ElectronDesktopState) => void) => () => void;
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
