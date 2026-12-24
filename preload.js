const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('xiaoer', {
  info: () => ipcRenderer.invoke('app:info'),
  setTheme: (t) => ipcRenderer.invoke('theme:set', t),
  listSessions: () => ipcRenderer.invoke('sessions:list'),
  saveSession: (s) => ipcRenderer.invoke('sessions:save', s),
  deleteSession: (id) => ipcRenderer.invoke('sessions:delete', id),
  pickKey: () => ipcRenderer.invoke('dialog:pickKey'),
  sshConnect: (args) => ipcRenderer.invoke('ssh:connect', args),
  spawnLocal: (args) => ipcRenderer.invoke('pty:spawn', args),
  write: (id, d) => ipcRenderer.send('term:write', id, d),
  resize: (id, c, r) => ipcRenderer.send('term:resize', id, c, r),
  close: (id) => ipcRenderer.send('term:close', id),
  copy: (t) => ipcRenderer.send('clipboard:write', t),
  paste: () => ipcRenderer.invoke('clipboard:read'),
  onData: (cb) => ipcRenderer.on('term:data', (_e, id, d) => cb(id, d)),
  onExit: (cb) => ipcRenderer.on('term:exit', (_e, id) => cb(id)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
  // SFTP
  sftpHome: (id) => ipcRenderer.invoke('sftp:home', id),
  sftpList: (id, dir) => ipcRenderer.invoke('sftp:list', id, dir),
  sftpDownload: (id, items, askFolder) => ipcRenderer.invoke('sftp:download', id, items, askFolder),
  sftpUpload: (id, dir, paths) => ipcRenderer.invoke('sftp:upload', id, dir, paths),
  sftpMkdir: (id, dir) => ipcRenderer.invoke('sftp:mkdir', id, dir),
  changeDownloadFolder: () => ipcRenderer.invoke('sftp:changeFolder'),
  openFolder: (dir) => ipcRenderer.send('shell:openFolder', dir),
  onProgress: (cb) => ipcRenderer.on('sftp:progress', (_e, id, info) => cb(id, info)),
  pathForFile: (file) => webUtils.getPathForFile(file)
});
