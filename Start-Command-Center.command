#!/bin/bash
# Liquid Glass Command Center: macOS launcher. Double-click me in Finder.

# 1. Run from this script's own folder, wherever it was unzipped.
cd "$(dirname "$0")" || exit 1

# --background: start with no window (Start-in-Background.command). --quiet: no browser, no prompts (login item).
BG=""; QUIET=""
for arg in "$@"; do
  case "$arg" in
    --background) BG=1 ;;
    --quiet) QUIET=1 ;;
  esac
done

# Finder-launched scripts get a minimal PATH, so add the usual Node/CLI install locations.
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.volta/bin:$HOME/.npm-global/bin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; fi

echo ""
echo "  =========================================="
echo "    Liquid Glass Command Center"
echo "  =========================================="
echo ""

pause_and_exit() {
  echo ""
  [ -z "$QUIET" ] && read -r -p "  Press Enter to close this window..." _
  exit "${1:-1}"
}

# 2. Node.js present and new enough?
if ! command -v node >/dev/null 2>&1; then
  echo "  Node.js is not installed."
  echo ""
  echo "  Install it one of these ways, then double-click this file again:"
  echo "    - Download the LTS installer from https://nodejs.org"
  echo "    - or, with Homebrew:  brew install node"
  open "https://nodejs.org/en/download" >/dev/null 2>&1
  pause_and_exit 1
fi
NODE_MAJOR="$(node -p 'parseInt(process.versions.node)')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "  Your Node.js v$NODE_MAJOR is too old. Version 20 or newer is required."
  echo "  Update from https://nodejs.org  (or: brew upgrade node)"
  open "https://nodejs.org/en/download" >/dev/null 2>&1
  pause_and_exit 1
fi
echo "  [ok] Node.js v$NODE_MAJOR found"

# Already running? Just open it.
if curl -s --max-time 2 http://127.0.0.1:3000 | grep -q "Command Center"; then
  echo "  Already running - opening your browser."
  [ -z "$QUIET" ] && open "http://localhost:3000"
  exit 0
fi
if curl -s -o /dev/null --max-time 2 http://127.0.0.1:3000; then
  echo "  Port 3000 is being used by another program. Quit it and try again."
  pause_and_exit 1
fi

# 3. Install dependencies on first run.
if [ ! -f node_modules/next/package.json ]; then
  echo "  Installing dependencies - first run only, takes 1 to 3 minutes..."
  npm install --no-audit --no-fund --loglevel=error || { echo "  npm install failed. Check your internet connection."; pause_and_exit 1; }
fi
echo "  [ok] Dependencies installed"

# Build if there's no build yet, or the source changed since the last build.
if [ ! -f .next/BUILD_ID ] || [ -n "$(find src package.json next.config.ts -type f -newer .next/BUILD_ID 2>/dev/null | head -n 1)" ]; then
  echo "  Building the app - takes about a minute the first time..."
  npm run build || { echo "  The build failed. Please send the error above to whoever shared this app."; pause_and_exit 1; }
fi
echo "  [ok] App built"

# 4a. Background mode: start detached, wait until it answers, then leave.
if [ -n "$BG" ]; then
  mkdir -p .lgcc
  echo ""
  echo "  Starting in the background..."
  LGCC_BACKGROUND=1 nohup node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000 > .lgcc/server.log 2> .lgcc/server-error.log < /dev/null &
  echo $! > .lgcc/server.pid
  disown 2>/dev/null
  for _ in $(seq 1 90); do
    if curl -s -o /dev/null --max-time 2 http://127.0.0.1:3000; then
      echo "  [ok] Running in the background at http://localhost:3000"
      echo "  You can close this window. To stop the app, click the power button at the top right of the app."
      [ -z "$QUIET" ] && open "http://localhost:3000"
      exit 0
    fi
    sleep 1
  done
  echo "  The app didn't start. Details are in .lgcc/server-error.log"
  pause_and_exit 1
fi

# 4. Start the server and open the browser as soon as it answers.
echo ""
echo "  Starting... your browser will open at http://localhost:3000"
echo "  Keep this window open while you use the app. Close it (or press Ctrl+C) to stop."
echo ""
(
  for _ in $(seq 1 180); do
    if curl -s -o /dev/null --max-time 2 http://127.0.0.1:3000; then
      open "http://localhost:3000"
      break
    fi
    sleep 1
  done
) &
npm start
pause_and_exit 0