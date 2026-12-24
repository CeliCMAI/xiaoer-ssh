@echo off
setlocal EnableExtensions
title XiaoEr SSH ACCESS - Builder (Power by NEKOFLY)
cd /d "%~dp0"
color 0E

echo.
echo  ==========================================================
echo     XiaoEr SSH ACCESS  -  One-click builder
echo     Power by NEKOFLY
echo  ==========================================================
echo.

rem ---------- 1. Check Node.js ----------
where node >nul 2>nul
if errorlevel 1 goto :nonode
for /f "delims=" %%v in ('node -v') do set NODEVER=%%v
echo  [OK] Node.js %NODEVER% found.
goto :menu

:nonode
echo  [!] Node.js is not installed.
where winget >nul 2>nul
if errorlevel 1 (
  echo      Please install Node.js 20 LTS from https://nodejs.org
  echo      then double-click build.bat again.
  start "" https://nodejs.org
  goto :end
)
choice /c YN /m "     Install Node.js LTS now with winget"
if errorlevel 2 goto :end
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
echo.
echo  Node.js installed. CLOSE this window and double-click build.bat again.
goto :end

rem ---------- 2. Menu ----------
:menu
set CHOICE_ARG=%~1
if /i "%CHOICE_ARG%"=="build" goto :build
if /i "%CHOICE_ARG%"=="run"   goto :run
if /i "%CHOICE_ARG%"=="clean" goto :clean
echo.
echo    [1] Build Windows EXE  (installer + portable)   ^<-- default
echo    [2] Run the app now (test)
echo    [3] Clean everything and rebuild
echo    [4] Exit
echo.
choice /c 1234 /n /t 20 /d 1 /m "  Choose 1-4 (auto-select 1 in 20s): "
if errorlevel 4 goto :end
if errorlevel 3 goto :clean
if errorlevel 2 goto :run
goto :build

rem ---------- 3. Install dependencies ----------
:deps
if exist "node_modules\electron\dist" if exist "node_modules\ssh2" goto :eof
echo.
echo  [..] Installing dependencies (first time takes 1-3 minutes)...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo  [X] npm install failed. Check your internet connection and try again.
  echo      If the local terminal module fails, install "Desktop development with C++"
  echo      from Visual Studio Build Tools, then run build.bat again.
  set FAILED=1
)
goto :eof

:clean
echo.
echo  [..] Removing node_modules and dist...
if exist node_modules rmdir /s /q node_modules
if exist dist rmdir /s /q dist
if exist package-lock.json del /q package-lock.json
goto :build

:run
call :deps
if defined FAILED goto :end
echo.
echo  [..] Starting XiaoEr SSH ACCESS...
call npm start
goto :end

:build
call :deps
if defined FAILED goto :end
echo.
echo  [..] Building EXE files, please wait...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npm run dist
if errorlevel 1 (
  echo.
  echo  [X] Build failed. Scroll up to see the error.
  goto :end
)
echo.
echo  ==========================================================
echo   [OK] DONE!  Your app is in the "dist" folder:
for %%f in (dist\*.exe) do echo        %%~nxf
echo  ==========================================================
start "" explorer "%~dp0dist"

:end
echo.
pause
endlocal
