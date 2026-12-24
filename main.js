// XiaoEr SSH ACCESS - main process
// Power by NEKOFLY
const { app, BrowserWindow, ipcMain, Menu, dialog, safeStorage, clipboard, shell, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { StringDecoder } = require('string_decoder');
const { Client } = require('ssh2');

let pty = null;
try { pty = require('@homebridge/node-pty-prebuilt-multiarch'); }
catch (e) { console.warn('Local terminal unavailable:', e.message); }

const APP_NAME = 'XiaoEr SSH ACCESS';
const WATERMARK = 'Power by NEKOFLY';
const IS_MAC = process.platform === 'darwin';
app.setName(APP_NAME);
// Light or dark follows the system setting (no other themes)
nativeTheme.themeSource = 'system';
if (process.platform === 'win32') app.setAppUserModelId('com.nekofly.xiaoer-ssh-access');
// macOS: show the app icon in the Dock even when running from source (npm start)
if (IS_MAC && app.dock) app.dock.setIcon(path.join(__dirname, 'assets', 'logo.png'));

let win = null;
const terms = new Map(); // tabId -> { write, resize, close }

// ---------- storage ----------
const dataFile = (n) => path.join(app.getPath('userData'), n);
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2)); };

// Passwords are only saved encrypted with Windows DPAPI (safeStorage); never in plain text.
const encrypt = (s) => (s && safeStorage.isEncryptionAvailable()) ? 'enc:' + safeStorage.encryptString(s).toString('base64') : '';
const decrypt = (s) => {
  if (!s || !s.startsWith('enc:')) return '';
  try { return safeStorage.decryptString(Buffer.from(s.slice(4), 'base64')); } catch { return ''; }
};

const send = (ch, ...args) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...args); };
const menuCmd = (cmd) => () => send('menu', cmd);

// ---------- window ----------
// Animated logo splash screen shown while the main window loads
const SPLASH_MS = 3000;
function createSplash() {
  const splash = new BrowserWindow({
    width: 520, height: 560, frame: false, transparent: true, resizable: false,
    alwaysOnTop: true, skipTaskbar: true, center: true, show: true,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  splash.loadFile(path.join(__dirname, 'src', 'splash.html'));
  return splash;
}

function createWindow() {
  const splash = createSplash();
  const started = Date.now();
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 560,
    show: false,
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', IS_MAC ? 'logo.png' : 'icon.ico'),
    // macOS: traffic-light buttons float over the glass toolbar
    titleBarStyle: IS_MAC ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#151419' : '#f6f1e6',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => {
    setTimeout(() => {
      if (!splash.isDestroyed()) splash.destroy();
      win.show();
    }, Math.max(0, SPLASH_MS - (Date.now() - started)));
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });

  const menu = Menu.buildFromTemplate([
    ...(IS_MAC ? [{ role: 'appMenu' }] : []),
    { label: 'Terminal', submenu: [
      { label: 'New SSH session…', accelerator: 'CmdOrCtrl+Shift+N', click: menuCmd('new-session') },
      { label: 'Start local terminal', accelerator: 'CmdOrCtrl+Shift+T', click: menuCmd('local') },
      { label: 'Close tab', accelerator: 'CmdOrCtrl+W', click: menuCmd('close-tab') },
      { type: 'separator' },
      { role: 'quit', label: 'Exit' }
    ]},
    { label: 'Sessions', submenu: [
      { label: 'New session…', click: menuCmd('new-session') },
      { label: 'Duplicate current tab', accelerator: 'CmdOrCtrl+Shift+D', click: menuCmd('duplicate') }
    ]},
    { label: 'View', submenu: [
      { label: 'Toggle sidebar', accelerator: 'CmdOrCtrl+B', click: menuCmd('toggle-sidebar') },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }
    ]},
    { label: 'Help', submenu: [
      { label: 'About ' + APP_NAME, click: () => dialog.showMessageBox(win, {
          type: 'info', title: 'About', icon: path.join(__dirname, 'assets', 'icon.png'),
          message: `${APP_NAME} v${app.getVersion()}`, detail: WATERMARK
        }) }
    ]}
  ]);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  for (const t of terms.values()) { try { t.close(); } catch {} }
  // macOS keeps the app running in the Dock until Cmd+Q, like other Mac apps
  if (!IS_MAC) app.quit();
});
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// ---------- sessions ----------
ipcMain.handle('sessions:list', () =>
  readJson(dataFile('sessions.json'), []).map(({ password, passphrase, ...s }) => ({ ...s, hasPassword: !!password })));

ipcMain.handle('sessions:save', (_e, s) => {
  const list = readJson(dataFile('sessions.json'), []);
  const old = list.find((x) => x.id === s.id);
  const rec = {
    id: s.id || 's' + Date.now().toString(36),
    name: s.name || `${s.username}@${s.host}`,
    host: s.host, port: Number(s.port) || 22, username: s.username,
    keyPath: s.keyPath || '',
    password: s.savePassword ? (s.password ? encrypt(s.password) : (old && old.password) || '') : '',
    passphrase: s.savePassword && s.passphrase ? encrypt(s.passphrase) : ''
  };
  const i = list.findIndex((x) => x.id === rec.id);
  if (i >= 0) list[i] = rec; else list.push(rec);
  writeJson(dataFile('sessions.json'), list);
  return rec.id;
});

ipcMain.handle('sessions:delete', (_e, id) => {
  writeJson(dataFile('sessions.json'), readJson(dataFile('sessions.json'), []).filter((x) => x.id !== id));
});

ipcMain.handle('dialog:pickKey', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Select private key', defaultPath: path.join(os.homedir(), '.ssh'), properties: ['openFile']
  });
  return r.canceled ? '' : r.filePaths[0];
});

// ---------- SSH ----------
ipcMain.handle('ssh:connect', (_e, { id, sessionId, opts, cols, rows }) => {
  let cfg = { ...(opts || {}) };
  if (sessionId) {
    const s = readJson(dataFile('sessions.json'), []).find((x) => x.id === sessionId);
    if (!s) throw new Error('Session not found');
    cfg = { ...s, password: cfg.password || decrypt(s.password), passphrase: cfg.passphrase || decrypt(s.passphrase) };
  }
  const port = Number(cfg.port) || 22;
  const hostId = `${cfg.host}:${port}`;

  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;
    let keyMismatch = false;
    const fail = (msg) => { if (!settled) { settled = true; reject(new Error(msg)); } };

    conn.on('ready', () => {
      conn.shell({ term: 'xterm-256color', cols: cols || 80, rows: rows || 24 }, (err, stream) => {
        if (err) { conn.end(); return fail(err.message); }
        const dec = new StringDecoder('utf8');
        const decErr = new StringDecoder('utf8');
        terms.set(id, {
          conn,
          write: (d) => stream.write(d),
          resize: (c, r) => stream.setWindow(r, c, 0, 0),
          close: () => conn.end()
        });
        stream.on('data', (d) => send('term:data', id, dec.write(d)));
        stream.stderr.on('data', (d) => send('term:data', id, decErr.write(d)));
        stream.on('close', () => { terms.delete(id); send('term:exit', id); conn.end(); });
        settled = true;
        resolve(true);
      });
    });
    conn.on('error', (err) => {
      if (keyMismatch) return fail(`HOST KEY CHANGED for ${hostId}! Possible man-in-the-middle attack. ` +
        `If the server was reinstalled, remove it from known_hosts.json in ${app.getPath('userData')}.`);
      if (settled) send('term:data', id, `\r\n\x1b[31m[error] ${err.message}\x1b[0m\r\n`);
      else fail(err.message);
    });
    conn.on('close', () => fail('Connection closed'));
    conn.on('keyboard-interactive', (_n, _i, _l, prompts, finish) => finish(prompts.map(() => cfg.password || '')));

    const c = {
      host: cfg.host, port, username: cfg.username,
      readyTimeout: 20000, keepaliveInterval: 30000, tryKeyboard: true,
      hostHash: 'sha256',
      hostVerifier: (fp) => {
        const known = readJson(dataFile('known_hosts.json'), {});
        if (!known[hostId]) {
          known[hostId] = fp;
          writeJson(dataFile('known_hosts.json'), known);
          send('term:data', id, `\x1b[33mNew host key saved for ${hostId} (SHA256 ${fp})\x1b[0m\r\n`);
          return true;
        }
        if (known[hostId] !== fp) { keyMismatch = true; return false; }
        return true;
      }
    };
    try {
      if (cfg.keyPath) { c.privateKey = fs.readFileSync(cfg.keyPath); if (cfg.passphrase) c.passphrase = cfg.passphrase; }
      if (cfg.password) c.password = cfg.password;
      conn.connect(c);
    } catch (e) { fail(e.message); }
  });
});

// ---------- SFTP (copy files Linux <-> Windows) ----------
const rpath = path.posix;
const settingsFile = () => dataFile('settings.json');
// Make a remote name safe for Windows (no \ / : * ? " < > |, no trailing dot/space, no reserved names)
const winSafe = (n) => {
  let s = n.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/, '_');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) s = '_' + s;
  return s || '_';
};
const p = (fn) => new Promise((res, rej) => fn((err, v) => (err ? rej(err) : res(v))));

function getSftp(id) {
  const t = terms.get(id);
  if (!t || !t.conn) return Promise.reject(new Error('Not an active SSH tab'));
  if (!t.sftp) {
    t.sftp = p((cb) => t.conn.sftp(cb));
    t.sftp.catch(() => { t.sftp = null; });
  }
  return t.sftp;
}

async function isRemoteDir(sftp, full, attrs) {
  if (attrs.isDirectory()) return true;
  if (attrs.isSymbolicLink()) { try { return (await p((cb) => sftp.stat(full, cb))).isDirectory(); } catch { return false; } }
  return false;
}

ipcMain.handle('sftp:home', async (_e, id) => { const s = await getSftp(id); return p((cb) => s.realpath('.', cb)); });

ipcMain.handle('sftp:list', async (_e, id, dir) => {
  const sftp = await getSftp(id);
  const list = await p((cb) => sftp.readdir(dir, cb));
  const out = [];
  for (const e of list) {
    if (e.filename === '.' || e.filename === '..') continue;
    const full = rpath.join(dir, e.filename);
    out.push({ name: e.filename, path: full, isDir: await isRemoteDir(sftp, full, e.attrs),
      size: e.attrs.size, mtime: e.attrs.mtime * 1000, link: e.attrs.isSymbolicLink() });
  }
  out.sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name));
  return out;
});

function progressSender(id) {
  let last = 0;
  return (name, done, total, force) => {
    const now = Date.now();
    if (force || now - last > 150) { last = now; send('sftp:progress', id, { name, done, total }); }
  };
}

async function downloadItem(sftp, remote, local, isDir, prog) {
  if (isDir) {
    fs.mkdirSync(local, { recursive: true });
    const list = await p((cb) => sftp.readdir(remote, cb));
    for (const e of list) {
      if (e.filename === '.' || e.filename === '..') continue;
      const r = rpath.join(remote, e.filename);
      await downloadItem(sftp, r, path.join(local, winSafe(e.filename)), await isRemoteDir(sftp, r, e.attrs), prog);
    }
    return;
  }
  const name = rpath.basename(remote);
  await p((cb) => sftp.fastGet(remote, local, { step: (done, _c, total) => prog(name, done, total) }, cb));
  prog(name, 1, 1, true);
}

// Download: Linux -> Windows
ipcMain.handle('sftp:download', async (_e, id, items, askFolder) => {
  const sftp = await getSftp(id);
  const settings = readJson(settingsFile(), {});
  let dest = settings.downloadDir || app.getPath('downloads');
  if (askFolder || !settings.downloadDir) {
    const r = await dialog.showOpenDialog(win, { title: 'Copy to Windows folder', defaultPath: dest, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    dest = r.filePaths[0];
    writeJson(settingsFile(), { ...settings, downloadDir: dest });
  }
  const prog = progressSender(id);
  for (const it of items) await downloadItem(sftp, it.path, path.join(dest, winSafe(it.name)), it.isDir, prog);
  return dest;
});

async function uploadItem(sftp, local, remote, prog) {
  const st = fs.statSync(local);
  if (st.isDirectory()) {
    try { await p((cb) => sftp.mkdir(remote, cb)); } catch { /* already exists */ }
    for (const n of fs.readdirSync(local)) await uploadItem(sftp, path.join(local, n), rpath.join(remote, n), prog);
    return;
  }
  const name = path.basename(local);
  await p((cb) => sftp.fastPut(local, remote, { step: (done, _c, total) => prog(name, done, total) }, cb));
  prog(name, 1, 1, true);
}

// Upload: Windows -> Linux (from a file picker or drag & drop)
ipcMain.handle('sftp:upload', async (_e, id, remoteDir, localPaths) => {
  const sftp = await getSftp(id);
  if (!localPaths || !localPaths.length) {
    const r = await dialog.showOpenDialog(win, { title: `Upload to ${remoteDir}`, properties: ['openFile', 'multiSelections'] });
    if (r.canceled) return 0;
    localPaths = r.filePaths;
  }
  const prog = progressSender(id);
  for (const lp of localPaths) await uploadItem(sftp, lp, rpath.join(remoteDir, path.basename(lp)), prog);
  return localPaths.length;
});

ipcMain.handle('sftp:mkdir', async (_e, id, dir) => { const s = await getSftp(id); await p((cb) => s.mkdir(dir, cb)); });
ipcMain.handle('sftp:changeFolder', async () => {
  const settings = readJson(settingsFile(), {});
  const r = await dialog.showOpenDialog(win, { title: 'Default download folder', defaultPath: settings.downloadDir || app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null;
  writeJson(settingsFile(), { ...settings, downloadDir: r.filePaths[0] });
  return r.filePaths[0];
});
ipcMain.on('shell:openFolder', (_e, dir) => { if (dir && fs.existsSync(dir)) shell.openPath(dir); });

// ---------- local terminal ----------
ipcMain.handle('pty:spawn', (_e, { id, cols, rows }) => {
  if (!pty) throw new Error('Local terminal module is not installed.');
  const shellPath = process.platform === 'win32' ? 'powershell.exe' : (process.env.SHELL || 'bash');
  const p = pty.spawn(shellPath, [], {
    name: 'xterm-256color', cols: cols || 80, rows: rows || 24, cwd: os.homedir(), env: process.env
  });
  terms.set(id, { write: (d) => p.write(d), resize: (c, r) => p.resize(c, r), close: () => p.kill() });
  p.onData((d) => send('term:data', id, d));
  p.onExit(() => { terms.delete(id); send('term:exit', id); });
  return true;
});

// ---------- shared terminal plumbing ----------
ipcMain.on('term:write', (_e, id, d) => terms.get(id)?.write(d));
ipcMain.on('term:resize', (_e, id, c, r) => { try { terms.get(id)?.resize(c, r); } catch {} });
ipcMain.on('term:close', (_e, id) => { try { terms.get(id)?.close(); } catch {} terms.delete(id); });
ipcMain.on('clipboard:write', (_e, t) => clipboard.writeText(t));
ipcMain.handle('clipboard:read', () => clipboard.readText());
ipcMain.handle('app:info', () => ({ name: APP_NAME, version: app.getVersion(), watermark: WATERMARK }));
// Light / dark choice from the toolbar: also sets the native window colors (title bar, menus)
ipcMain.handle('theme:set', (_e, t) => { nativeTheme.themeSource = t === 'dark' ? 'dark' : 'light'; });
