const { app, BrowserWindow, Menu, Tray, shell, nativeImage, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { readUpdateMeta, checkForUpdates } = require('./updater.cjs');

const DEFAULT_CONFIG = {
  appName: 'کافی‌نت‌یار',
  serverUrl: process.env.CAFENET_APP_URL || '',
  minimizeToTray: true,
  autoLaunch: false,
  width: 1360,
  height: 860,
};

let mainWindow = null;
let tray = null;
let isQuitting = false;
let lastError = '';

const CONNECT_PAGE = path.join(__dirname, 'connect.html');
const CONNECT_PAGE_URL = pathToFileURL(CONNECT_PAGE).href;

function getConfigPath() {
  return path.join(app.getPath('userData'), 'windows-config.json');
}

function isValidHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isTrustedConnectSender(event) {
  const frameUrl = event?.senderFrame?.url || '';
  return frameUrl === CONNECT_PAGE_URL || frameUrl.startsWith(`${CONNECT_PAGE_URL}?`);
}

function loadConfig() {
  const cfgPath = getConfigPath();
  const bundledPath = path.join(process.resourcesPath || __dirname, 'windows-config.json');
  const localEmbeddedPath = path.join(__dirname, 'windows-config.json');
  let merged = { ...DEFAULT_CONFIG };

  for (const candidate of [localEmbeddedPath, bundledPath, cfgPath]) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (raw && typeof raw === 'object') {
          if (typeof raw.appName === 'string' && raw.appName.trim()) {
            merged.appName = raw.appName.trim().slice(0, 80);
          }
          if (typeof raw.serverUrl === 'string' && isValidHttpUrl(raw.serverUrl)) {
            merged.serverUrl = raw.serverUrl.trim();
          }
          if (typeof raw.minimizeToTray === 'boolean') {
            merged.minimizeToTray = raw.minimizeToTray;
          }
          if (typeof raw.autoLaunch === 'boolean') {
            merged.autoLaunch = raw.autoLaunch;
          }
        }
      }
    } catch {
      // Ignore invalid JSON config files and keep defaults
    }
  }
  return merged;
}

function saveConfig(next) {
  const cfgPath = getConfigPath();
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(next, null, 2), 'utf8');
}

function createAppIcon() {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'icon.svg'),
    path.join(__dirname, '..', 'public', 'icon.svg'),
    path.join(__dirname, 'icon.png'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const img = nativeImage.createFromPath(file);
      if (!img.isEmpty()) return img;
    }
  }
  return nativeImage.createEmpty();
}

function applyAutoLaunch(enabled) {
  try {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
  } catch {
    // Platform may restrict login item configuration
  }
}

function showConnectPage(errorMessage = '') {
  lastError = errorMessage;
  if (!mainWindow) return;
  if (fs.existsSync(CONNECT_PAGE)) {
    mainWindow.loadFile(CONNECT_PAGE).catch(() => {
      openLocalBundle();
    });
  } else {
    openLocalBundle();
  }
}

function openLocalBundle() {
  if (!mainWindow) return;
  const localIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (fs.existsSync(localIndex)) {
    mainWindow.loadFile(localIndex);
  }
}

function createTray(cfg) {
  if (tray) return;
  tray = new Tray(createAppIcon());
  tray.setToolTip(cfg.appName);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: `باز کردن ${cfg.appName}`,
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'بررسی بروزرسانی نرم‌افزار',
      click: () => triggerUpdateCheck(false),
    },
    {
      label: 'تنظیم آدرس سرور آنلاین',
      click: () => showConnectPage(''),
    },
    {
      label: 'بارگذاری فایل windows-config.json',
      click: () => promptServerConfig(),
    },
    { type: 'separator' },
    {
      label: 'خروج کامل',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

async function promptServerConfig() {
  const cfg = loadConfig();
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'انتخاب فایل تنظیمات windows-config.json',
    filters: [{ name: 'JSON Config', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return;
  try {
    const incoming = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'));
    const next = {
      ...cfg,
      appName: typeof incoming.appName === 'string' && incoming.appName.trim() ? incoming.appName.trim().slice(0, 80) : cfg.appName,
      serverUrl: typeof incoming.serverUrl === 'string' && isValidHttpUrl(incoming.serverUrl) ? incoming.serverUrl.trim() : cfg.serverUrl,
      minimizeToTray: typeof incoming.minimizeToTray === 'boolean' ? incoming.minimizeToTray : cfg.minimizeToTray,
      autoLaunch: typeof incoming.autoLaunch === 'boolean' ? incoming.autoLaunch : cfg.autoLaunch,
    };
    saveConfig(next);
    applyAutoLaunch(next.autoLaunch);
    loadTargetContent(next);
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: next.appName,
      message: 'تنظیمات ویندوز با موفقیت اعمال شد.',
    });
  } catch {
    dialog.showErrorBox('خطای فایل تنظیمات', 'فایل انتخاب‌شده قالب JSON معتبر ندارد.');
  }
}

function loadTargetContent(cfg) {
  if (!mainWindow) return;
  lastError = '';
  if (cfg.serverUrl && isValidHttpUrl(cfg.serverUrl)) {
    mainWindow.loadURL(cfg.serverUrl).catch(() => {
      showConnectPage('امکان اتصال به آدرس سرور وجود ندارد. اتصال اینترنت یا صحت آدرس را بررسی کنید.');
    });
  } else {
    showConnectPage('');
  }
}

function registerIpcHandlers() {
  ipcMain.handle('cafenet:get-state', (event) => {
    if (!isTrustedConnectSender(event)) return { appName: DEFAULT_CONFIG.appName, serverUrl: '', lastError: '' };
    const cfg = loadConfig();
    return {
      appName: cfg.appName,
      serverUrl: cfg.serverUrl,
      lastError,
    };
  });

  ipcMain.handle('cafenet:save-server-url', (event, rawUrl) => {
    if (!isTrustedConnectSender(event)) return { ok: false, error: 'درخواست غیرمجاز است.' };
    if (!isValidHttpUrl(rawUrl)) {
      return { ok: false, error: 'آدرس باید با http:// یا https:// شروع شود و معتبر باشد.' };
    }
    const cfg = loadConfig();
    const next = { ...cfg, serverUrl: String(rawUrl).trim() };
    saveConfig(next);
    loadTargetContent(next);
    return { ok: true };
  });

  ipcMain.handle('cafenet:pick-config-file', async (event) => {
    if (!isTrustedConnectSender(event)) return;
    await promptServerConfig();
  });

  ipcMain.handle('cafenet:open-local-mode', (event) => {
    if (!isTrustedConnectSender(event)) return;
    openLocalBundle();
  });

  ipcMain.handle('cafenet:retry-connection', (event) => {
    if (!isTrustedConnectSender(event)) return;
    loadTargetContent(loadConfig());
  });

  ipcMain.handle('cafenet:get-version', () => readUpdateMeta().version);

  ipcMain.handle('cafenet:check-updates', () => {
    triggerUpdateCheck(false);
  });
}

function triggerUpdateCheck(silent = false) {
  checkForUpdates({
    mainWindow,
    silent,
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });
}

function buildAppMenu() {
  const menu = Menu.buildFromTemplate([
    {
      label: 'فایل',
      submenu: [
        { label: 'تنظیم آدرس سرور آنلاین', click: () => showConnectPage('') },
        { label: 'بارگذاری فایل تنظیمات (windows-config.json)', click: () => promptServerConfig() },
        { label: 'نمایش نسخه محلی (آفلاین)', click: () => openLocalBundle() },
        { type: 'separator' },
        {
          label: 'خروج',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'بروزرسانی',
      submenu: [
        { label: 'بررسی و نصب بروزرسانی جدید...', click: () => triggerUpdateCheck(false) },
        { role: 'forceReload', label: 'دریافت آخرین نسخه آنلاین (Refresh)' },
      ],
    },
    {
      label: 'نمایش',
      submenu: [
        { role: 'reload', label: 'تازه‌سازی' },
        { role: 'forceReload', label: 'تازه‌سازی کامل' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'بزرگ‌نمایی پیش‌فرض' },
        { role: 'zoomIn', label: 'بزرگ‌تر' },
        { role: 'zoomOut', label: 'کوچک‌تر' },
        { role: 'togglefullscreen', label: 'تمام‌صفحه' },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  const cfg = loadConfig();
  applyAutoLaunch(cfg.autoLaunch);

  mainWindow = new BrowserWindow({
    width: cfg.width,
    height: cfg.height,
    minWidth: 1024,
    minHeight: 680,
    title: cfg.appName,
    backgroundColor: '#F4F6F9',
    icon: createAppIcon(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL && (validatedURL.startsWith('http://') || validatedURL.startsWith('https://'))) {
      showConnectPage(`اتصال به سرور برقرار نشد (${errorDescription || errorCode}). اتصال اینترنت یا آدرس سرور را بررسی کنید.`);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isValidHttpUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    const latest = loadConfig();
    if (!isQuitting && latest.minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  buildAppMenu();
  createTray(cfg);
  loadTargetContent(cfg);

  setTimeout(() => {
    triggerUpdateCheck(true);
  }, 5000);
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerIpcHandlers();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}
