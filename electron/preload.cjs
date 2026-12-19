const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('cafenetDesktop', {
  isDesktopApp: true,
  platform: process.platform,
});
