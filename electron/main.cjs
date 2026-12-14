const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  session,
  shell,
  Tray,
} = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { startLocalAppServer } = require('./localServer.cjs');

const DESKTOP_AUTH_TTL_MS = 5 * 60 * 1000;
const pendingAuthSessions = new Map();

const DEFAULT_CLOUD_API_BASE_URL =
  'https://ais-pre-zhjeyf3ryechgdmp3gri5o-958812374065.asia-southeast1.run.app';
const DESKTOP_PARTITION = 'persist:luminanote';

let mainWindow = null;
let tray = null;
let localServer = null;
let isQuitting = false;
let shownTrayHintOnce = false;

function resolveExistingPath(candidates) {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function getDistDir() {
  return resolveExistingPath([
    path.join(__dirname, 'app-dist'),
    path.join(__dirname, '..', 'dist'),
  ]);
}

function getWindowIconPath() {
  return resolveExistingPath([
    path.join(__dirname, 'build-assets', 'icon.png'),
    path.join(__dirname, 'assets', 'icon.png'),
    path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
  ]);
}

function getTrayIconPath() {
  return resolveExistingPath([
    path.join(__dirname, 'build-assets', 'tray-icon.png'),
    path.join(__dirname, 'assets', 'tray-icon.png'),
    path.join(__dirname, '..', 'public', 'pwa-192x192.png'),
  ]);
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function sanitizeCloudUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

function loadDesktopConfig() {
  const fallback = {
    launchAtLogin: false,
    minimizeToTray: true,
    cloudApiBaseUrl: DEFAULT_CLOUD_API_BASE_URL,
  };
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      launchAtLogin: Boolean(parsed.launchAtLogin),
      minimizeToTray: parsed.minimizeToTray === undefined ? true : Boolean(parsed.minimizeToTray),
      cloudApiBaseUrl:
        typeof parsed.cloudApiBaseUrl === 'string'
          ? sanitizeCloudUrl(parsed.cloudApiBaseUrl) || DEFAULT_CLOUD_API_BASE_URL
          : DEFAULT_CLOUD_API_BASE_URL,
    };
  } catch {
    return fallback;
  }
}

let desktopConfig = {
  launchAtLogin: false,
  minimizeToTray: true,
  cloudApiBaseUrl: DEFAULT_CLOUD_API_BASE_URL,
};

function saveDesktopConfig(nextConfig) {
  desktopConfig = nextConfig;
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(desktopConfig, null, 2), 'utf8');
  } catch {
    // ignore disk write errors
  }
}

function getDesktopStatePayload() {
  let actualLogin = desktopConfig.launchAtLogin;
  try {
    if (process.platform === 'win32' || process.platform === 'darwin') {
      actualLogin = app.getLoginItemSettings().openAtLogin;
    }
  } catch {
    // fallback to saved config
  }
  return {
    launchAtLogin: actualLogin,
    minimizeToTray: desktopConfig.minimizeToTray,
    cloudApiBaseUrl: desktopConfig.cloudApiBaseUrl,
    appVersion: app.getVersion(),
    platform: process.platform,
  };
}

function applyLaunchAtLogin(enabled) {
  const nextEnabled = Boolean(enabled);
  saveDesktopConfig({ ...desktopConfig, launchAtLogin: nextEnabled });
  try {
    app.setLoginItemSettings({
      openAtLogin: nextEnabled,
      args: nextEnabled ? ['--hidden'] : [],
    });
  } catch {
    // Ignore on unsupported Linux/sandbox environments
  }
  broadcastDesktopState();
  rebuildTrayMenu();
  return getDesktopStatePayload();
}

function applyMinimizeToTray(enabled) {
  saveDesktopConfig({ ...desktopConfig, minimizeToTray: Boolean(enabled) });
  broadcastDesktopState();
  rebuildTrayMenu();
  return getDesktopStatePayload();
}

function applyCloudApiBaseUrl(url) {
  const normalized = sanitizeCloudUrl(url);
  saveDesktopConfig({ ...desktopConfig, cloudApiBaseUrl: normalized });
  broadcastDesktopState();
  return getDesktopStatePayload();
}

function broadcastDesktopState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:state-changed', getDesktopStatePayload());
  }
}

function showAndFocusWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const state = getDesktopStatePayload();
  const menu = Menu.buildFromTemplate([
    {
      label: 'Mở LuminaNote',
      click: () => showAndFocusWindow(),
    },
    { type: 'separator' },
    {
      label: 'Khởi động cùng Windows',
      type: 'checkbox',
      checked: state.launchAtLogin,
      click: (item) => {
        applyLaunchAtLogin(item.checked);
      },
    },
    {
      label: 'Thu gọn xuống khay khi bấm đóng',
      type: 'checkbox',
      checked: state.minimizeToTray,
      click: (item) => {
        applyMinimizeToTray(item.checked);
      },
    },
    { type: 'separator' },
    {
      label: 'Thoát hẳn LuminaNote',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(getTrayIconPath());
  tray = new Tray(icon);
  tray.setToolTip('LuminaNote — Ghi chú, Quy trình & Lịch');
  tray.on('click', () => showAndFocusWindow());
  tray.on('double-click', () => showAndFocusWindow());
  rebuildTrayMenu();
}

function isAllowedAuthPopupUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
    return (
      parsed.hostname === 'accounts.google.com' ||
      parsed.hostname.endsWith('.firebaseapp.com') ||
      parsed.hostname.endsWith('.google.com')
    );
  } catch {
    return false;
  }
}

function createMainWindow(startUrl, startHidden) {
  const persistentSession = session.fromPartition(DESKTOP_PARTITION);
  const cleanUserAgent = persistentSession
    .getUserAgent()
    .replace(/\sElectron\/[^\s]+/gi, '');
  persistentSession.setUserAgent(cleanUserAgent);
  app.userAgentFallback = cleanUserAgent;

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: !startHidden,
    title: 'LuminaNote',
    backgroundColor: '#060913',
    autoHideMenuBar: true,
    icon: getWindowIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      partition: DESKTOP_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          backgroundColor: '#060913',
          icon: getWindowIconPath(),
          webPreferences: {
            partition: DESKTOP_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && desktopConfig.minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
      if (process.platform === 'win32' && tray && !shownTrayHintOnce) {
        shownTrayHintOnce = true;
        tray.displayBalloon({
          title: 'LuminaNote đang chạy nền',
          content:
            'Ứng dụng đã thu gọn xuống khay hệ thống để tiếp tục nhắc deadline cho bạn.',
        });
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(startUrl);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusWindow();
  });

  function clearAllPendingAuthSessions() {
    for (const entry of pendingAuthSessions.values()) {
      clearTimeout(entry.timer);
    }
    pendingAuthSessions.clear();
  }

  function handleDesktopAuthComplete(payload) {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 400, error: 'Dữ liệu xác thực không hợp lệ.' };
    }
    const nonce = typeof payload.nonce === 'string' ? payload.nonce.trim() : '';
    if (!nonce || nonce.length > 128 || !pendingAuthSessions.has(nonce)) {
      return {
        ok: false,
        status: 400,
        error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng bấm đăng nhập lại trong LuminaNote.',
      };
    }

    const sessionEntry = pendingAuthSessions.get(nonce);
    clearTimeout(sessionEntry.timer);
    pendingAuthSessions.delete(nonce);

    const errorCode = typeof payload.errorCode === 'string' ? payload.errorCode.trim().slice(0, 120) : '';
    const errorMessage =
      typeof payload.errorMessage === 'string' ? payload.errorMessage.trim().slice(0, 500) : '';

    if (errorCode || errorMessage) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('desktop:auth-failed', {
          nonce,
          errorCode,
          errorMessage,
        });
      }
      return { ok: true };
    }

    const idToken =
      typeof payload.idToken === 'string' && payload.idToken.length <= 16384
        ? payload.idToken
        : null;
    const accessToken =
      typeof payload.accessToken === 'string' && payload.accessToken.length <= 16384
        ? payload.accessToken
        : null;

    if (!idToken && !accessToken) {
      return { ok: false, status: 400, error: 'Thiếu mã xác thực Google.' };
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:auth-completed', {
        nonce,
        idToken,
        accessToken,
      });
      showAndFocusWindow();
    }

    return { ok: true };
  }

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.luminanote.desktop');
    desktopConfig = loadDesktopConfig();

    localServer = await startLocalAppServer({
      distDir: getDistDir(),
      getCloudApiBaseUrl: () => desktopConfig.cloudApiBaseUrl,
      onDesktopAuthComplete: handleDesktopAuthComplete,
    });

    ipcMain.handle('desktop:get-state', () => getDesktopStatePayload());
    ipcMain.handle('desktop:set-launch-at-login', (_e, enabled) =>
      applyLaunchAtLogin(enabled)
    );
    ipcMain.handle('desktop:set-minimize-to-tray', (_e, enabled) =>
      applyMinimizeToTray(enabled)
    );
    ipcMain.handle('desktop:set-cloud-api-base-url', (_e, url) =>
      applyCloudApiBaseUrl(url)
    );
    ipcMain.handle('desktop:start-external-sign-in', async () => {
      if (!localServer) {
        throw new Error('Máy chủ cục bộ chưa sẵn sàng.');
      }
      clearAllPendingAuthSessions();
      const nonce = crypto.randomBytes(24).toString('hex');
      const timer = setTimeout(() => {
        pendingAuthSessions.delete(nonce);
      }, DESKTOP_AUTH_TTL_MS);
      pendingAuthSessions.set(nonce, { createdAtMs: Date.now(), timer });

      const authUrl = `${localServer.origin}/?desktopAuth=1&nonce=${encodeURIComponent(nonce)}`;
      await shell.openExternal(authUrl);
      return { started: true, nonce };
    });
    ipcMain.handle('desktop:cancel-external-sign-in', (_e, nonce) => {
      if (typeof nonce === 'string' && pendingAuthSessions.has(nonce)) {
        clearTimeout(pendingAuthSessions.get(nonce).timer);
        pendingAuthSessions.delete(nonce);
      } else {
        clearAllPendingAuthSessions();
      }
      return { cancelled: true };
    });
    ipcMain.handle('desktop:open-external-url', async (_e, rawUrl) => {
      if (typeof rawUrl !== 'string') return false;
      try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          return false;
        }
        await shell.openExternal(parsed.toString());
        return true;
      } catch {
        return false;
      }
    });

    const startHidden = process.argv.includes('--hidden');
    createTray();
    createMainWindow(localServer.origin, startHidden);

    app.on('activate', () => {
      if (!mainWindow) {
        createMainWindow(localServer.origin, false);
      } else {
        showAndFocusWindow();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    clearAllPendingAuthSessions();
    if (localServer) {
      void localServer.close();
      localServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && (!desktopConfig.minimizeToTray || isQuitting)) {
      app.quit();
    }
  });
}
