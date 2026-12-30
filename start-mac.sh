#!/usr/bin/env bash
set -euo pipefail

# Tech Defenders OS - macOS Start Script
# Starts the Express server locally without exposing secrets.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

for candidate in \
  "/opt/homebrew/bin" \
  "/usr/local/bin" \
  "$SCRIPT_DIR/../tools/node/bin" \
  "$HOME/.local/node/bin" \
  "$HOME/.volta/bin" \
  "$HOME/.asdf/shims"; do
  if [ -d "$candidate" ] && [[ ":$PATH:" != *":$candidate:"* ]]; then
    export PATH="$candidate:$PATH"
  fi
done

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js (>=22.3.0) is not installed or not in PATH."
  echo "        Run ./setup-mac.sh or install Node.js 22+ from https://nodejs.org/"
  exit 1
fi

if ! node -e "const [maj,min]=process.versions.node.split('.').map(Number);process.exit(maj>22||(maj===22&&min>=3)?0:1)"; then
  echo "[ERROR] Node.js 22.3.0 or newer is required. Found: $(node --version)"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[setup] Installing dependencies (first run only)..."
  npm install --no-audit --no-fund
fi

if [ ! -f ".env" ]; then
  echo "[setup] .env not found. Running ./setup-mac.sh initialization..."
  node scripts/create-env.js
  chmod 600 .env
fi

PORT_VAL="$(grep -E '^PORT=' .env | head -n 1 | cut -d'=' -f2- | tr -d '[:space:]' || true)"
PORT_VAL="${PORT_VAL:-4173}"
export PORT="$PORT_VAL"

echo "=================================================="
echo "  TECH DEFENDERS OS - Starting locally"
echo "  URL:     http://localhost:${PORT_VAL}"
echo "  Login:   http://localhost:${PORT_VAL}/login"
echo "  Health:  http://localhost:${PORT_VAL}/api/health"
echo "  Press Ctrl+C to stop."
echo "=================================================="

if [ "${OPEN_BROWSER:-false}" = "true" ] && command -v open >/dev/null 2>&1; then
  (sleep 2 && open "http://localhost:${PORT_VAL}/login") &
fi

exec npm start
