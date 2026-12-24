# XiaoEr SSH ACCESS
*Power by NEKOFLY*

A tabbed SSH client for Windows and macOS, built with Electron, xterm.js and ssh2.

## What's new in 2.1.0
- **Light and dark switch**: a Light/Dark button in the toolbar. Your choice is saved and applies to the terminals and the Windows title bar.

## 2.0.0
- **Liquid Glass design**: translucent, blurred panels with light edges, floating toolbar and status bar, in the style of macOS 27.
- **Golden Gate background**: the app sits on a Golden Gate Bridge scene (`assets/bg-light.svg` and `assets/bg-dark.svg`).
- **Light and dark mode only**: the app follows your system setting. The terminal colors switch live with it.
- **macOS support**: a `.dmg` and `.zip` build, traffic-light buttons over the toolbar, Cmd shortcuts, and the app icon in the Dock.

## Features
- Tabbed SSH sessions, plus a local PowerShell terminal
- Saved sessions in the sidebar (double-click to connect, Edit/Del on hover)
- Quick connect box: `user@host:port`
- Password or private-key login (with passphrase support)
- Saved passwords are encrypted with Windows DPAPI and never stored as plain text
- Host-key check: the first connection saves the server fingerprint; if it changes later, the connection is blocked
- Select text to copy, right-click to paste (Ctrl+Shift+C / Ctrl+Shift+V also work)
- **SFTP file browser**: copy files and folders from Linux to Windows and from Windows to Linux, with a progress bar

## Copying files between Linux and Windows (SFTP)
When an SSH tab connects, the **📁 SFTP** panel opens on the left at your Linux home folder.

**Linux → Windows (download)**
- Double-click a file to copy it to your Windows download folder (the first time, you pick the folder).
- Or select several items (Ctrl+click / Shift+click) and click **⬇ Download**. Folders are copied with everything inside them.
- Right-click the selection to download to a different Windows folder this time only.
- When it finishes, click **Open folder** in the status bar.
- Click **⚙** to change the default Windows download folder.

**Windows → Linux (upload)**
- Drag files or folders from Windows Explorer onto the file list, or click **⬆ Upload**.
- Files go into the Linux folder that is open in the panel.

**Navigating**: double-click folders, **⬆** goes up a level, **🏠** goes to your home folder, or type a path and press Enter.
The panel follows whichever SSH tab is active.

Note: if a file with the same name already exists, it is overwritten.
- Your logo is used as the app icon, installer icon and home screen
- "Power by NEKOFLY" watermark on screen, in the status bar, in the About box and in the exe copyright field

## ⚡ Easiest way: double-click `build.bat`
1. Unzip the project.
2. Double-click **`build.bat`**.
3. Press **1** (or just wait 20 seconds). When it finishes, the `dist` folder opens with your .exe files.

What `build.bat` does for you:
- Checks for Node.js. If it's missing, it offers to install it with winget (then run build.bat again).
- Installs the dependencies the first time.
- Builds the installer and the portable .exe, then opens the `dist` folder.

Menu options: **[1]** build EXE · **[2]** run the app to test · **[3]** clean and rebuild · **[4]** exit.
From a terminal you can also run `build.bat build`, `build.bat run` or `build.bat clean`.

## Logo animation
- **Splash screen** (about 3 seconds at startup): the logo spins in, glows, gets a shine sweep and sparkles, then
  the name and a loading bar appear. Edit `src/splash.html`; change the length with `SPLASH_MS` in `main.js`.
- **Home screen**: the logo floats, glows and shines. Hover to make it tilt.
- Animations turn off automatically if Windows "Animation effects" is disabled.

## Manual build (step by step)

### 1. Install the tools (one time, on Windows 10/11)
1. Download **Node.js 20 LTS or newer** from https://nodejs.org and run the installer with the default options.
2. Open a **new** PowerShell window and check that it worked:
   ```powershell
   node -v
   npm -v
   ```
3. Optional: install **Git** (https://git-scm.com) if you want to use the GitHub build.

### 2. Get the project ready
1. Unzip `XiaoEr-SSH-ACCESS-source.zip`, for example to `C:\Projects\xiaoer-ssh`.
2. Open PowerShell in that folder (in Explorer, Shift+right-click inside the folder → *Open PowerShell window here*), or run:
   ```powershell
   cd C:\Projects\xiaoer-ssh
   ```
3. Install the dependencies (takes 1–3 minutes the first time):
   ```powershell
   npm install
   ```
   If PowerShell says "running scripts is disabled", run this once, then try again:
   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

### 3. Test it before building
```powershell
npm start
```
The app window opens. Connect to a server, try SFTP, then close the window.

### 4. Build the Windows .exe
```powershell
npm run dist
```
The output goes to the `dist\` folder:
- `XiaoEr-SSH-ACCESS-Setup-2.1.0.exe`: the installer (creates Start Menu and desktop shortcuts)
- `XiaoEr-SSH-ACCESS-Portable-2.1.0.exe`: a single exe that runs without installing

To build a new version later: change `"version"` in `package.json`, then run `npm run dist` again.

### 4b. Build the macOS app (needs a Mac)
Windows cannot build a Mac app. Run this on a Mac with Node.js 20 LTS installed:
```bash
npm install
npm run dist:mac
```
The output goes to `dist/`: a `.dmg` installer and a `.zip`. The build is unsigned, so the first time, right-click the app and choose **Open**.
Or let GitHub build it on a `macos-latest` runner (see the workflow in `.github/workflows/build.yml`).

## Or let GitHub build it (no Node.js needed on your PC)
1. Create a new repository on github.com (private is fine).
2. Upload all project files (do **not** upload `node_modules` or `dist`), or run:
   ```powershell
   git init
   git add .
   git commit -m "XiaoEr SSH ACCESS"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/xiaoer-ssh.git
   git push -u origin main
   ```
3. Open the repo's **Actions** tab, wait for "Build Windows app" to turn green (about 5 minutes).
4. Open that run and download **XiaoEr-SSH-ACCESS-windows** under *Artifacts*. It contains both .exe files.

## Customizing
| What | Where |
|---|---|
| App name | `productName` in `package.json`, `APP_NAME` in `main.js`, `<title>` in `src/index.html` |
| Logo / icon | Replace `assets/logo.png` (512×512) and `assets/icon.ico` (256×256 multi-size) |
| Watermark text | `.watermark` div and footer in `src/index.html`, `WATERMARK` in `main.js` |
| Watermark strength | `.watermark { opacity: .16 }` in `src/styles.css` |
| Colors / theme | CSS variables at the top of `src/styles.css` |
| Version | `version` in `package.json` |

## Where data is stored
`%APPDATA%\XiaoEr SSH ACCESS\`
- `sessions.json`: saved sessions (passwords encrypted)
- `known_hosts.json`: trusted server fingerprints
- `settings.json`: your Windows download folder for SFTP

## Troubleshooting
- **Local terminal says "module is not installed":** run `npm install` again. If it still fails, install
  "Desktop development with C++" from Visual Studio Build Tools, then run `npm install` once more.
- **Windows SmartScreen warns on first run:** this happens because the exe is unsigned. Click *More info → Run anyway*,
  or sign the exe with a code-signing certificate.
- **"HOST KEY CHANGED":** if you reinstalled the server, delete that host's line in `known_hosts.json`.
