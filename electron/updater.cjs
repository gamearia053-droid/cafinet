const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { spawn } = require('child_process');

const META_PATH = path.join(__dirname, 'update-meta.json');
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ALLOWED_HOST_SUFFIX = '.githubusercontent.com';
const ALLOWED_HOSTS = new Set(['github.com', 'api.github.com', 'objects.githubusercontent.com']);

let isChecking = false;
let isDownloading = false;
let progressWin = null;

function readUpdateMeta() {
  try {
    if (fs.existsSync(META_PATH)) {
      const raw = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
      const githubRepo = typeof raw.githubRepo === 'string' && REPO_PATTERN.test(raw.githubRepo.trim())
        ? raw.githubRepo.trim()
        : '';
      const version = typeof raw.version === 'string' && raw.version.trim()
        ? raw.version.trim().replace(/^v/i, '')
        : app.getVersion();
      return { githubRepo, version, commitSha: raw.commitSha || '' };
    }
  } catch {
    // Fallback to app package version
  }
  return { githubRepo: '', version: app.getVersion(), commitSha: '' };
}

function isAllowedGitHubUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_HOSTS.has(host) || host.endsWith(ALLOWED_HOST_SUFFIX);
  } catch {
    return false;
  }
}

function parseSemver(ver) {
  const cleaned = String(ver || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  return cleaned.split('.').map((n) => {
    const val = Number.parseInt(n, 10);
    return Number.isFinite(val) ? val : 0;
  });
}

function isNewerVersion(candidate, current) {
  const a = parseSemver(candidate);
  const b = parseSemver(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

function httpsGetJson(url, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    if (!isAllowedGitHubUrl(url)) {
      reject(new Error('آدرس بروزرسانی نامعتبر است.'));
      return;
    }
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'CafenetYar-Desktop-Updater',
          Accept: 'application/vnd.github+json',
        },
        timeout: 15000,
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('تعداد تغییرمسیرها زیاد است.'));
            return;
          }
          resolve(httpsGetJson(res.headers.location, redirectsLeft - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          const err = new Error(`HTTP ${res.statusCode}`);
          err.statusCode = res.statusCode;
          reject(err);
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error('پاسخ دریافتی از گیت‌هاب معتبر نیست.'));
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('اتصال به گیت‌هاب بیش از حد طول کشید.'));
    });
    req.on('error', reject);
  });
}

function sendProgress(payload) {
  if (!progressWin || progressWin.isDestroyed()) return;
  const serialized = JSON.stringify(payload);
  progressWin.webContents.executeJavaScript(`window.postMessage(${serialized}, '*');`, true).catch(() => {});
}

function openProgressWindow(parentWindow, version) {
  if (progressWin && !progressWin.isDestroyed()) {
    progressWin.focus();
    return progressWin;
  }
  progressWin = new BrowserWindow({
    width: 440,
    height: 220,
    resizable: false,
    minimizable: true,
    maximizable: false,
    autoHideMenuBar: true,
    parent: parentWindow && !parentWindow.isDestroyed() ? parentWindow : undefined,
    modal: false,
    title: `بروزرسانی به نسخه ${version}`,
    backgroundColor: '#F4F6F9',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  progressWin.loadFile(path.join(__dirname, 'updater.html'));
  progressWin.on('closed', () => {
    progressWin = null;
  });
  return progressWin;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadFileWithProgress(url, destPath, onProgress, redirectsLeft = 6) {
  return new Promise((resolve, reject) => {
    if (!isAllowedGitHubUrl(url)) {
      reject(new Error('آدرس دانلود مجاز نیست.'));
      return;
    }
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'CafenetYar-Desktop-Updater',
          Accept: 'application/octet-stream',
        },
        timeout: 60000,
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('تعداد تغییرمسیرهای دانلود زیاد است.'));
            return;
          }
          resolve(downloadFileWithProgress(res.headers.location, destPath, onProgress, redirectsLeft - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`خطا در دانلود فایل (کد ${res.statusCode})`));
          return;
        }

        const total = Number.parseInt(res.headers['content-length'] || '0', 10) || 0;
        let received = 0;
        let lastTick = 0;
        const tmpDest = `${destPath}.part`;
        const fileStream = fs.createWriteStream(tmpDest);

        const cleanup = () => {
          try {
            if (fs.existsSync(tmpDest)) fs.unlinkSync(tmpDest);
          } catch {
            // Ignore cleanup failure
          }
        };

        res.on('data', (chunk) => {
          received += chunk.length;
          const now = Date.now();
          if (now - lastTick > 150 || received === total) {
            lastTick = now;
            onProgress(received, total);
          }
        });

        fileStream.on('error', (err) => {
          cleanup();
          reject(err);
        });

        res.on('error', (err) => {
          fileStream.destroy();
          cleanup();
          reject(err);
        });

        fileStream.on('finish', () => {
          fileStream.close(() => {
            if (received < 1024 * 1024) {
              cleanup();
              reject(new Error('فایل دانلودشده ناقص است.'));
              return;
            }
            try {
              if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
              fs.renameSync(tmpDest, destPath);
              resolve(destPath);
            } catch (err) {
              cleanup();
              reject(err);
            }
          });
        });

        res.pipe(fileStream);
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('زمان دانلود فایل به پایان رسید.'));
    });
    req.on('error', reject);
  });
}

function selectAssetForCurrentMode(assets) {
  if (!Array.isArray(assets)) return null;
  const exeAssets = assets.filter((a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.exe'));
  if (!exeAssets.length) return null;

  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
  if (isPortable) {
    return exeAssets.find((a) => /portable/i.test(a.name)) || exeAssets[0];
  }
  return exeAssets.find((a) => /setup/i.test(a.name)) || exeAssets[0];
}

function applyDownloadedUpdate(installerPath, isPortable, onQuit) {
  if (process.platform === 'win32' && isPortable && process.env.PORTABLE_EXECUTABLE_FILE) {
    const oldExe = process.env.PORTABLE_EXECUTABLE_FILE;
    const ps1Path = path.join(os.tmpdir(), `cafenetyar-replace-${Date.now()}.ps1`);
    const script = [
      '$oldPid = [int]$env:CAFENET_OLD_PID',
      '$newExe = $env:CAFENET_NEW_EXE',
      '$oldExe = $env:CAFENET_OLD_EXE',
      'for ($i = 0; $i -lt 40; $i++) {',
      '  if (-not (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) { break }',
      '  Start-Sleep -Milliseconds 300',
      '}',
      'try {',
      '  Copy-Item -LiteralPath $newExe -Destination $oldExe -Force',
      '  Start-Process -FilePath $oldExe',
      '} catch {',
      '  Start-Process -FilePath $newExe',
      '}',
      'Remove-Item -LiteralPath $newExe -Force -ErrorAction SilentlyContinue',
      'Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
    ].join('\r\n');
    fs.writeFileSync(ps1Path, script, 'utf8');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1Path],
      {
        detached: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          CAFENET_OLD_PID: String(process.pid),
          CAFENET_NEW_EXE: installerPath,
          CAFENET_OLD_EXE: oldExe,
        },
      }
    );
    child.unref();
    onQuit();
    return;
  }

  // NSIS Setup installer: silent in-place update + automatic relaunch
  const args = isPortable ? [] : ['/S', '--force-run'];
  const child = spawn(installerPath, args, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  onQuit();
}

async function checkForUpdates({ mainWindow, silent = false, onQuit }) {
  if (isChecking || isDownloading) return;
  const meta = readUpdateMeta();

  if (!meta.githubRepo) {
    if (!silent) {
      dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: 'بروزرسانی کافی‌نت‌یار',
        message: 'اطلاعات مخزن گیت‌هاب در این نسخه ثبت نشده است.',
        detail: `نسخه فعلی: ${meta.version}\nبرای فعال‌سازی بروزرسانی خودکار، آخرین خروجی ویندوز را از GitHub Actions بسازید.`,
        buttons: ['باشه'],
      });
    }
    return;
  }

  isChecking = true;
  try {
    const apiUrl = `https://api.github.com/repos/${meta.githubRepo}/releases/latest`;
    const release = await httpsGetJson(apiUrl);
    const latestTag = String(release.tag_name || '').trim();
    const latestVersion = latestTag.replace(/^v/i, '');
    const asset = selectAssetForCurrentMode(release.assets);

    if (!latestVersion || !isNewerVersion(latestVersion, meta.version) || !asset?.browser_download_url) {
      if (!silent) {
        dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'بروزرسانی کافی‌نت‌یار',
          message: 'شما از آخرین نسخه نرم‌افزار استفاده می‌کنید.',
          detail: `نسخه فعلی: v${meta.version}`,
          buttons: ['عالی'],
        });
      }
      return;
    }

    const choice = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: 'نسخه جدید آماده است',
      message: `نسخه جدید کافی‌نت‌یار (v${latestVersion}) منتشر شده است.`,
      detail: `نسخه فعلی شما: v${meta.version}\nآیا می‌خواهید همین الان خودکار دانلود، نصب و برنامه دوباره باز شود؟`,
      buttons: ['بروزرسانی خودکار', 'مشاهده در گیت‌هاب', 'بعداً'],
      defaultId: 0,
      cancelId: 2,
    });

    if (choice.response === 1) {
      if (typeof release.html_url === 'string' && isAllowedGitHubUrl(release.html_url)) {
        shell.openExternal(release.html_url);
      }
      return;
    }
    if (choice.response !== 0) return;

    isDownloading = true;
    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
    const destPath = path.join(os.tmpdir(), `cafenetyar-update-${latestVersion}.exe`);
    const win = openProgressWindow(mainWindow, latestVersion);
    win.webContents.once('did-finish-load', () => {
      sendProgress({
        title: `در حال دریافت نسخه v${latestVersion}...`,
        status: 'در حال اتصال به سرور گیت‌هاب...',
        percent: 0,
        bytes: '0 MB',
      });
    });

    await downloadFileWithProgress(asset.browser_download_url, destPath, (received, total) => {
      const percent = total > 0 ? (received / total) * 100 : 0;
      const bytesLabel = total > 0 ? `${formatMB(received)} / ${formatMB(total)}` : formatMB(received);
      sendProgress({
        title: `در حال دانلود نسخه v${latestVersion}`,
        status: 'پس از پایان دانلود، برنامه خودکار نصب و راه‌اندازی مجدد می‌شود.',
        percent,
        bytes: bytesLabel,
      });
    });

    sendProgress({
      title: 'در حال نصب بروزرسانی...',
      status: 'نرم‌افزار تا چند لحظه دیگر بسته و با نسخه جدید باز می‌شود.',
      percent: 100,
      bytes: 'آماده نصب',
    });

    setTimeout(() => {
      applyDownloadedUpdate(destPath, isPortable, onQuit);
    }, 600);
  } catch (err) {
    if (progressWin && !progressWin.isDestroyed()) {
      progressWin.close();
    }
    if (!silent) {
      const status = err?.statusCode;
      let detail = err?.message || 'خطای نامشخص در ارتباط با گیت‌هاب.';
      if (status === 404) {
        detail = 'هنوز نسخه‌ای در بخش Releases گیت‌هاب منتشر نشده است، یا مخزن (Repository) خصوصی است. برای بروزرسانی مستقیم داخل برنامه، مخزن باید Public باشد.';
      } else if (status === 403) {
        detail = 'دسترسی موقت به API گیت‌هاب محدود شده است. چند دقیقه دیگر دوباره تلاش کنید.';
      }
      dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'بروزرسانی کافی‌نت‌یار',
        message: 'امکان بررسی یا دانلود بروزرسانی وجود نداشت.',
        detail,
        buttons: ['باشه'],
      });
    }
  } finally {
    isChecking = false;
    isDownloading = false;
  }
}

module.exports = {
  readUpdateMeta,
  checkForUpdates,
};
