const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('luminanoteDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  getDesktopState: () => ipcRenderer.invoke('desktop:get-state'),
  setLaunchAtLogin: (enabled) =>
    ipcRenderer.invoke('desktop:set-launch-at-login', Boolean(enabled)),
  setMinimizeToTray: (enabled) =>
    ipcRenderer.invoke('desktop:set-minimize-to-tray', Boolean(enabled)),
  setCloudApiBaseUrl: (url) =>
    ipcRenderer.invoke('desktop:set-cloud-api-base-url', String(url || '')),
  startExternalSignIn: () => ipcRenderer.invoke('desktop:start-external-sign-in'),
  cancelExternalSignIn: (nonce) =>
    ipcRenderer.invoke('desktop:cancel-external-sign-in', String(nonce || '')),
  openExternalUrl: (url) =>
    ipcRenderer.invoke('desktop:open-external-url', String(url || '')),
  onDesktopStateChange: (listener) => {
    if (typeof listener !== 'function') return () => {};
    const handler = (_event, nextState) => listener(nextState);
    ipcRenderer.on('desktop:state-changed', handler);
    return () => ipcRenderer.removeListener('desktop:state-changed', handler);
  },
  onDesktopAuthCompleted: (listener) => {
    if (typeof listener !== 'function') return () => {};
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('desktop:auth-completed', handler);
    return () => ipcRenderer.removeListener('desktop:auth-completed', handler);
  },
  onDesktopAuthFailed: (listener) => {
    if (typeof listener !== 'function') return () => {};
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on('desktop:auth-failed', handler);
    return () => ipcRenderer.removeListener('desktop:auth-failed', handler);
  },
});
