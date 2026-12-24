// Downloads the prebuilt Windows binary of the local-terminal module (node-pty)
// for the installed Electron version. Avoids compiling anything (no Visual Studio needed).
const { spawnSync } = require('child_process');
const path = require('path');
// This script only fetches the Windows binary. macOS and Linux installs skip it.
if (process.platform !== 'win32') {
  console.log('Skipping Windows node-pty prebuild on ' + process.platform + '.');
  process.exit(0);
}
const electronVersion = require('electron/package.json').version;
const ptyDir = path.dirname(require.resolve('@homebridge/node-pty-prebuilt-multiarch/package.json'));
const bin = require.resolve('prebuild-install/bin.js', { paths: [ptyDir] });
console.log('Fetching node-pty prebuild for Electron ' + electronVersion + ' (win32-x64)...');
const r = spawnSync(process.execPath,
  [bin, '--platform', 'win32', '--arch', 'x64', '-r', 'electron', '-t', electronVersion],
  { cwd: ptyDir, stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
