@echo off
setlocal EnableExtensions
title Liquid Glass Command Center
cd /d "%~dp0"

echo.
echo   ==========================================
echo     Liquid Glass Command Center
echo   ==========================================
echo.

REM --- 1. Node.js present? -------------------------------------------------
where node >nul 2>nul
if errorlevel 1 goto :no_node

for /f "delims=" %%v in ('node -p "parseInt(process.versions.node)"') do set "NODE_MAJOR=%%v"
if not defined NODE_MAJOR goto :no_node
if %NODE_MAJOR% LSS 20 goto :old_node
echo   [ok] Node.js v%NODE_MAJOR% found

REM --- 2. Already running? Just open it. ----------------------------------
powershell -NoProfile -Command "try { $r = Invoke-WebRequest 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 2; if ($r.Content -match 'Command Center') { exit 0 } else { exit 2 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 goto :already_running
if %errorlevel%==2 goto :port_busy

REM --- 3. Install dependencies on first run -------------------------------
if exist "node_modules\next\package.json" goto :deps_ok
echo   Installing dependencies - first run only, takes 1 to 3 minutes...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 goto :install_failed
:deps_ok
echo   [ok] Dependencies installed

REM --- 4. Build if there is no build yet, or the source changed -----------
powershell -NoProfile -Command "$b = Get-Item '.next\BUILD_ID' -ErrorAction SilentlyContinue; if (-not $b) { exit 1 }; $n = Get-ChildItem 'src','package.json','next.config.ts' -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $b.LastWriteTime } | Select-Object -First 1; if ($n) { exit 1 } else { exit 0 }" >nul 2>nul
if not errorlevel 1 goto :build_ok
echo   Building the app - takes about a minute the first time...
call npm run build
if errorlevel 1 goto :build_failed
:build_ok
echo   [ok] App built

REM --- 5. Start the server and open the browser when it answers -----------
echo.
echo   Starting... your browser will open at http://localhost:3000
echo   Keep this window open while you use the app. Close it to stop.
echo.
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 180; $i++) { try { Invoke-WebRequest 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process 'http://localhost:3000'; break } catch { Start-Sleep -Seconds 1 } }"
call npm start
echo.
echo   The server stopped.
pause
exit /b 0

:already_running
echo   Already running - opening your browser.
start "" "http://localhost:3000"
exit /b 0

:port_busy
echo   Port 3000 is being used by another program.
echo   Close that program, or restart your computer, then try again.
pause
exit /b 1

:no_node
echo   Node.js is not installed.
echo.
echo   1. Download the LTS version from https://nodejs.org
echo   2. Install it - the default options are fine
echo   3. Double-click Start-Command-Center.bat again
echo.
start "" "https://nodejs.org/en/download"
pause
exit /b 1

:old_node
echo   Your Node.js v%NODE_MAJOR% is too old. Version 20 or newer is required.
echo   Install the current LTS from https://nodejs.org and try again.
start "" "https://nodejs.org/en/download"
pause
exit /b 1

:install_failed
echo.
echo   npm install failed. Check your internet connection and try again.
pause
exit /b 1

:build_failed
echo.
echo   The build failed. Please send the error above to whoever shared this app.
pause
exit /b 1