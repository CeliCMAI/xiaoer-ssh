// XiaoEr SSH ACCESS - renderer. Power by NEKOFLY
const api = window.xiaoer;
const $ = (s) => document.querySelector(s);
const panes = $('#panes');
const tabsEl = $('#tabs');
const tabs = []; // { id, title, kind, cfg, sessionId, pane, btn, term, fit, alive, connect }
let activeId = 'home';
let sessions = [];

const uid = () => 't' + Math.random().toString(36).slice(2, 10);
// macOS-style line icons from the sprite in index.html
const icon = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const cleanErr = (e) => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const status = (t) => { $('#status-left').textContent = t; };

// Light / dark only. The toolbar button switches; the choice is saved and applies to the
// terminals and the Windows title bar too.
const THEME_KEY = 'xiaoer-theme';
const isDark = () => document.documentElement.dataset.theme === 'dark';
const termTheme = () => isDark()
  ? { background: '#151419', foreground: '#ececf1', cursor: '#f2c14e', selectionBackground: '#f2c14e55' }
  : { background: '#fbf8f1', foreground: '#1d1d1f', cursor: '#b77a0c', selectionBackground: '#c98a1c44' };
function applyTheme(theme, save = true) {
  document.documentElement.dataset.theme = theme;
  if (save) { try { localStorage.setItem(THEME_KEY, theme); } catch {} }
  api.setTheme(theme);
  const btn = $('#theme-toggle');
  // Show the mode you will switch to
  btn.innerHTML = `<span class="ic">${icon(isDark() ? 'sun' : 'moon')}</span>${isDark() ? 'Light' : 'Dark'}`;
  btn.title = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
  tabs.forEach((t) => { t.term.options.theme = termTheme(); });
}
document.body.classList.toggle('mac', /Mac/i.test(navigator.platform));

// ---------------- tabs ----------------
function activate(id) {
  activeId = id;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.id === id));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.dataset.id === id || (id === 'home' && p.id === 'home-pane')));
  const tab = tabs.find((t) => t.id === id);
  if (tab) requestAnimationFrame(() => { tab.fit.fit(); tab.term.focus(); });
  status(tab ? `${tab.title} — ${tab.alive ? 'connected' : 'disconnected'}` : 'Ready');
  sftpLoad();
}

function createTermTab(title, kind) {
  const id = uid();
  const pane = document.createElement('div');
  pane.className = 'pane term-pane';
  pane.dataset.id = id;
  panes.insertBefore(pane, panes.querySelector('.watermark'));

  const term = new Terminal({
    fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace',
    fontSize: 14, cursorBlink: true, scrollback: 10000, allowProposedApi: true,
    theme: termTheme()
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon.WebLinksAddon());
  term.open(pane);

  const btn = document.createElement('div');
  btn.className = 'tab';
  btn.dataset.id = id;
  btn.innerHTML = `<span>${icon(kind === 'ssh' ? 'lock' : 'terminal')}</span><span class="t"></span><span class="x" title="Close">✕</span>`;
  btn.querySelector('.t').textContent = title;
  btn.addEventListener('click', (e) => { if (e.target.classList.contains('x')) closeTab(id); else activate(id); });
  btn.addEventListener('auxclick', (e) => { if (e.button === 1) closeTab(id); });
  tabsEl.appendChild(btn);

  const tab = { id, title, kind, pane, btn, term, fit, alive: false };

  term.onData((d) => {
    if (!tab.alive) { if (d.toLowerCase() === 'r' && tab.connect) tab.connect(); return; }
    api.write(id, d);
  });
  term.onResize(({ cols, rows }) => { if (tab.alive) api.resize(id, cols, rows); });
  // MobaXterm-style: select = copy, right click = paste
  term.onSelectionChange(() => { const s = term.getSelection(); if (s) api.copy(s); });
  pane.addEventListener('contextmenu', async (e) => { e.preventDefault(); if (tab.alive) api.write(id, await api.paste()); });
  term.attachCustomKeyEventHandler((e) => {
    if (e.type === 'keydown' && e.ctrlKey && e.shiftKey && e.code === 'KeyC') { api.copy(term.getSelection()); return false; }
    if (e.type === 'keydown' && e.ctrlKey && e.shiftKey && e.code === 'KeyV') { api.paste().then((t) => tab.alive && api.write(id, t)); return false; }
    return true;
  });

  tabs.push(tab);
  activate(id);
  return tab;
}

function setAlive(tab, alive) {
  tab.alive = alive;
  tab.btn.classList.toggle('dead', !alive);
  if (tab.id === activeId) status(`${tab.title} — ${alive ? 'connected' : 'disconnected'}`);
}

function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const t = tabs[i];
  api.close(id);
  t.term.dispose(); t.pane.remove(); t.btn.remove();
  tabs.splice(i, 1);
  if (activeId === id) activate(tabs[i] ? tabs[i].id : tabs[i - 1] ? tabs[i - 1].id : 'home');
}

api.onData((id, d) => tabs.find((t) => t.id === id)?.term.write(d));
api.onExit((id) => {
  const t = tabs.find((x) => x.id === id);
  if (!t) return;
  setAlive(t, false);
  t.term.writeln('\r\n\x1b[33m── Session closed. Press R to reconnect. ──\x1b[0m');
  if (id === activeId) sftpLoad();
});

// ---------------- SFTP browser (Linux <-> Windows) ----------------
const sftpList = $('#sftp-list');
const sftpPath = $('#sftp-path');
let sftpItems = [];
let sftpSel = new Set();
let lastClick = -1;
let busy = false;

function showSide(which) {
  document.querySelectorAll('#side-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.side === which));
  $('#side-sessions').hidden = which !== 'sessions';
  $('#side-sftp').hidden = which !== 'sftp';
  if (which === 'sftp') sftpLoad();
}
document.querySelectorAll('#side-tabs button').forEach((b) => b.addEventListener('click', () => showSide(b.dataset.side)));

const sshTab = () => { const t = tabs.find((x) => x.id === activeId); return t && t.kind === 'ssh' && t.alive ? t : null; };
const fmtSize = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
const sftpMsg = (m) => { sftpList.innerHTML = ''; const li = document.createElement('li'); li.className = 'msg'; li.textContent = m; sftpList.appendChild(li); };

async function sftpLoad(dir) {
  if ($('#side-sftp').hidden) return;
  const t = sshTab();
  if (!t) { sftpPath.value = ''; sftpItems = []; return sftpMsg('Open or select a connected SSH tab to browse its files.'); }
  if (dir) t.cwd = dir;
  if (!t.cwd) { try { t.cwd = await api.sftpHome(t.id); } catch { t.cwd = '/'; } }
  sftpPath.value = t.cwd;
  try {
    sftpItems = await api.sftpList(t.id, t.cwd);
  } catch (e) { sftpItems = []; return sftpMsg('Cannot open folder: ' + cleanErr(e)); }
  sftpSel = new Set(); lastClick = -1;
  sftpList.innerHTML = '';
  if (!sftpItems.length) return sftpMsg('(empty folder)');
  sftpItems.forEach((it, i) => {
    const li = document.createElement('li');
    li.title = it.path;
    li.innerHTML = `<span>${icon(it.isDir ? 'folder' : 'file')}</span><span class="n"></span><span class="s">${it.isDir ? '' : fmtSize(it.size)}</span>`;
    li.querySelector('.n').textContent = it.name + (it.link ? ' ↪' : '');
    li.addEventListener('click', (e) => selectItem(i, e));
    li.addEventListener('dblclick', () => { if (it.isDir) sftpLoad(it.path); else download([it], false); });
    li.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!sftpSel.has(i)) selectItem(i, {}); download(selected(), true); });
    sftpList.appendChild(li);
  });
}

function selectItem(i, e) {
  if (e.shiftKey && lastClick >= 0) {
    const [a, b] = [Math.min(lastClick, i), Math.max(lastClick, i)];
    for (let k = a; k <= b; k++) sftpSel.add(k);
  } else if (e.ctrlKey) { sftpSel.has(i) ? sftpSel.delete(i) : sftpSel.add(i); lastClick = i; }
  else { sftpSel = new Set([i]); lastClick = i; }
  [...sftpList.children].forEach((li, k) => li.classList.toggle('sel', sftpSel.has(k)));
}
const selected = () => [...sftpSel].map((i) => sftpItems[i]).filter(Boolean);

function transferStart() { busy = true; $('#transfer').hidden = false; $('#transfer-bar').style.width = '0%'; }
function transferEnd() { busy = false; $('#transfer').hidden = true; }
api.onProgress((_id, { name, done, total }) => {
  const pct = total ? Math.round((done / total) * 100) : 100;
  $('#transfer-text').textContent = `${name}  ${fmtSize(done)} / ${fmtSize(total)}`;
  $('#transfer-bar').style.width = pct + '%';
});

async function download(items, askFolder) {
  const t = sshTab();
  if (!t || !items.length) return status('Select files or folders to download first.');
  if (busy) return status('A transfer is already running…');
  transferStart();
  try {
    const dest = await api.sftpDownload(t.id, items, askFolder);
    if (dest) {
      const el = $('#status-left');
      el.textContent = `✔ Copied ${items.length} item(s) to ${dest}`;
      const a = document.createElement('a'); a.textContent = 'Open folder'; a.onclick = () => api.openFolder(dest);
      el.appendChild(a);
    }
  } catch (e) { status('✖ Download failed: ' + cleanErr(e)); }
  transferEnd();
}

async function upload(paths) {
  const t = sshTab();
  if (!t) return status('Connect an SSH tab first.');
  if (busy) return status('A transfer is already running…');
  transferStart();
  try {
    const n = await api.sftpUpload(t.id, t.cwd, paths);
    if (n) { status(`✔ Uploaded ${n} item(s) to ${t.cwd}`); await sftpLoad(); }
  } catch (e) { status('✖ Upload failed: ' + cleanErr(e)); }
  transferEnd();
}

$('#sftp-download').addEventListener('click', () => download(selected(), false));
$('#sftp-upload').addEventListener('click', () => upload(null));
$('#sftp-refresh').addEventListener('click', () => sftpLoad());
$('#sftp-home').addEventListener('click', async () => { const t = sshTab(); if (t) sftpLoad(await api.sftpHome(t.id)); });
$('#sftp-up').addEventListener('click', () => { const t = sshTab(); if (t) sftpLoad(t.cwd.replace(/\/[^/]+\/?$/, '') || '/'); });
$('#sftp-settings').addEventListener('click', async () => { const d = await api.changeDownloadFolder(); if (d) status('Downloads will go to ' + d); });
$('#sftp-mkdir').addEventListener('click', async () => {
  const t = sshTab(); if (!t) return;
  const name = await askText('New folder name');
  if (!name) return;
  try { await api.sftpMkdir(t.id, (t.cwd.replace(/\/$/, '') + '/' + name)); sftpLoad(); }
  catch (e) { status('✖ ' + cleanErr(e)); }
});
sftpPath.addEventListener('keydown', (e) => { if (e.key === 'Enter') sftpLoad(sftpPath.value.trim() || '/'); });

// Drag files/folders from Windows Explorer onto the list to upload
sftpList.addEventListener('dragover', (e) => { e.preventDefault(); sftpList.classList.add('drop'); });
sftpList.addEventListener('dragleave', () => sftpList.classList.remove('drop'));
sftpList.addEventListener('drop', (e) => {
  e.preventDefault(); sftpList.classList.remove('drop');
  const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
  if (paths.length) upload(paths);
});
// Stop the window from opening dropped files elsewhere
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

new ResizeObserver(() => tabs.find((t) => t.id === activeId)?.fit.fit()).observe(panes);

// ---------------- connections ----------------
function openLocal() {
  const tab = createTermTab('Local terminal', 'local');
  tab.connect = async () => {
    tab.fit.fit();
    try {
      await api.spawnLocal({ id: tab.id, cols: tab.term.cols, rows: tab.term.rows });
      setAlive(tab, true);
    } catch (e) { tab.term.writeln(`\x1b[31m${cleanErr(e)}\x1b[0m`); }
  };
  tab.connect();
}

function openSsh({ sessionId, cfg, title }) {
  const tab = createTermTab(title || `${cfg.username}@${cfg.host}`, 'ssh');
  tab.sessionId = sessionId; tab.cfg = cfg;
  tab.connect = async () => {
    tab.fit.fit();
    tab.term.writeln(`\x1b[38;5;178m● XiaoEr SSH ACCESS\x1b[0m  connecting to ${cfg.username}@${cfg.host}:${cfg.port || 22} …`);
    try {
      await api.sshConnect({ id: tab.id, sessionId, opts: cfg, cols: tab.term.cols, rows: tab.term.rows });
      setAlive(tab, true);
      api.resize(tab.id, tab.term.cols, tab.term.rows);
      // Open the SFTP browser at the remote home folder, like MobaXterm
      try { tab.cwd = tab.cwd || await api.sftpHome(tab.id); } catch { tab.cwd = '/'; }
      if (tab.id === activeId) { showSide('sftp'); }
    } catch (e) {
      setAlive(tab, false);
      tab.term.writeln(`\x1b[31m✖ ${cleanErr(e)}\x1b[0m`);
      tab.term.writeln('\x1b[33mPress R to retry.\x1b[0m');
    }
  };
  tab.connect();
}

async function connectSaved(s) {
  const cfg = { host: s.host, port: s.port, username: s.username };
  if (!s.hasPassword && !s.keyPath) {
    const pw = await askPassword(`Password for ${s.username}@${s.host}`);
    if (pw === null) return;
    cfg.password = pw;
  }
  openSsh({ sessionId: s.id, cfg, title: s.name });
}

function duplicate() {
  const t = tabs.find((x) => x.id === activeId);
  if (!t) return;
  if (t.kind === 'local') openLocal(); else openSsh({ sessionId: t.sessionId, cfg: t.cfg, title: t.title });
}

// ---------------- sessions UI ----------------
async function refreshSessions() {
  sessions = await api.listSessions();
  const ul = $('#session-list');
  ul.innerHTML = '';
  if (!sessions.length) ul.innerHTML = '<li class="empty">No saved sessions yet</li>';
  const recent = $('#recent');
  recent.innerHTML = '';
  for (const s of sessions) {
    const li = document.createElement('li');
    li.title = `${s.username}@${s.host}:${s.port}`;
    li.innerHTML = `<span>${icon('lock')}</span><span class="name"></span><button class="act edit">Edit</button><button class="act del">Del</button>`;
    li.querySelector('.name').textContent = s.name;
    li.addEventListener('dblclick', () => connectSaved(s));
    li.querySelector('.edit').addEventListener('click', (e) => { e.stopPropagation(); openEditor(s); });
    li.querySelector('.del').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (confirm(`Delete session "${s.name}"?`)) { await api.deleteSession(s.id); refreshSessions(); }
    });
    ul.appendChild(li);

    const b = document.createElement('button');
    b.innerHTML = `${icon('lock')}<span class="rt"></span>`;
    b.querySelector('.rt').textContent = s.name;
    b.addEventListener('click', () => connectSaved(s));
    recent.appendChild(b);
  }
}

const modal = $('#session-modal');
const form = $('#session-form');
function openEditor(s) {
  form.reset();
  $('#session-title').textContent = s ? `Edit session — ${s.name}` : 'New SSH session';
  form.id.value = s?.id || '';
  form.name.value = s?.name || '';
  form.host.value = s?.host || '';
  form.port.value = s?.port || 22;
  form.username.value = s?.username || '';
  form.keyPath.value = s?.keyPath || '';
  form.savePassword.checked = !!s?.hasPassword;
  modal.hidden = false;
  form.host.focus();
}
$('#browse-key').addEventListener('click', async () => { const p = await api.pickKey(); if (p) form.keyPath.value = p; });
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const action = e.submitter?.value || 'save';
  const s = Object.fromEntries(new FormData(form));
  s.savePassword = form.savePassword.checked;
  const id = await api.saveSession(s);
  modal.hidden = true;
  await refreshSessions();
  if (action === 'connect') {
    openSsh({ sessionId: id, cfg: { host: s.host, port: s.port, username: s.username, password: s.password, passphrase: s.passphrase }, title: s.name || `${s.username}@${s.host}` });
  }
});

const pwModal = $('#pw-modal');
let pwResolve = null;
function askText(title) { return askPassword(title, 'text'); }
function askPassword(title, type = 'password') {
  $('#pw-title').textContent = title;
  $('#pw-form').reset();
  $('#pw-form').pw.type = type;
  $('#pw-form').querySelector('button.primary').textContent = type === 'password' ? 'Connect' : 'OK';
  pwModal.hidden = false;
  setTimeout(() => $('#pw-form').pw.focus(), 0);
  return new Promise((r) => { pwResolve = r; });
}
$('#pw-form').addEventListener('submit', (e) => { e.preventDefault(); pwModal.hidden = true; pwResolve?.($('#pw-form').pw.value); });

document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => {
  b.closest('.modal').hidden = true;
  if (b.closest('#pw-modal')) pwResolve?.(null);
}));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('.modal:not([hidden]) [data-close]').forEach((b) => b.click());
});

// Quick connect: user@host:port
$('#quick').addEventListener('keydown', async (e) => {
  if (e.key !== 'Enter') return;
  const m = e.target.value.trim().match(/^(?:([^@\s]+)@)?([^:\s]+)(?::(\d+))?$/);
  if (!m) return status('Quick connect format: user@host:port');
  const cfg = { username: m[1] || 'root', host: m[2], port: Number(m[3]) || 22 };
  const pw = await askPassword(`Password for ${cfg.username}@${cfg.host}`);
  if (pw === null) return;
  cfg.password = pw;
  e.target.value = '';
  openSsh({ cfg });
});

// ---------------- commands ----------------
function run(cmd) {
  switch (cmd) {
    case 'new-session': return openEditor(null);
    case 'local': return openLocal();
    case 'duplicate': return duplicate();
    case 'close-tab': return activeId !== 'home' && closeTab(activeId);
    case 'toggle-sidebar': $('#sidebar').classList.toggle('hidden'); return tabs.find((t) => t.id === activeId)?.fit.fit();
    case 'exit': return window.close();
  }
}
document.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => run(b.dataset.cmd)));
$('#home-tab').addEventListener('click', () => activate('home'));
$('#new-tab').addEventListener('click', openLocal);
$('#add-session').addEventListener('click', () => openEditor(null));
api.onMenu(run);
$('#theme-toggle').addEventListener('click', () => applyTheme(isDark() ? 'light' : 'dark'));
applyTheme(document.documentElement.dataset.theme, false);

refreshSessions();
api.info().then((i) => { $('#ver').textContent = 'v' + i.version; });
