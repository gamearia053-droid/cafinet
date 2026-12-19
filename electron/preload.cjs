const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cafenetDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  getState: () => ipcRenderer.invoke('cafenet:get-state'),
  saveServerUrl: (url) => ipcRenderer.invoke('cafenet:save-server-url', url),
  pickConfigFile: () => ipcRenderer.invoke('cafenet:pick-config-file'),
  openLocalMode: () => ipcRenderer.invoke('cafenet:open-local-mode'),
  retryConnection: () => ipcRenderer.invoke('cafenet:retry-connection'),
  // Read-only, parameterless update trigger (uses bundled update-meta.json in main process)
  getDesktopVersion: () => ipcRenderer.invoke('cafenet:get-version'),
  checkForUpdates: () => ipcRenderer.invoke('cafenet:check-updates'),
});
