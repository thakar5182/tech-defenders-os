#!/usr/bin/env bash
set -euo pipefail

# Tech Defenders OS - macOS (Apple Silicon / Intel) Setup Script
# Safe & non-destructive: preserves existing .env, data/, and Windows scripts.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=================================================="
echo "  TECH DEFENDERS OS - macOS Setup"
echo "=================================================="

# Locate Node.js across standard macOS locations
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
  echo "        Install via Homebrew: brew install node@22"
  echo "        Or download from:     https://nodejs.org/"
  exit 1
fi

NODE_ARCH="$(uname -m)"
NODE_VER="$(node --version)"
echo "[info] Architecture: $NODE_ARCH"
echo "[info] Node.js:      $NODE_VER"
echo "[info] npm:          $(npm --version)"

if ! node -e "const [maj,min]=process.versions.node.split('.').map(Number);process.exit(maj>22||(maj===22&&min>=3)?0:1)"; then
  echo "[ERROR] Node.js 22.3.0 or newer is required. Found: $NODE_VER"
  exit 1
fi

echo ""
echo "[1/5] Installing npm dependencies..."
npm install --no-audit --no-fund

echo ""
echo "[2/5] Checking local .env configuration..."
if [ ! -f ".env" ]; then
  node scripts/create-env.js
  chmod 600 .env
  # Ensure INITIAL_SUPERADMIN_PASSWORD exists for clean first boot without printing it
  if ! grep -q '^INITIAL_SUPERADMIN_PASSWORD=.\{12,\}' .env; then
    node -e "
      const fs = require('fs');
      const crypto = require('crypto');
      const pw = crypto.randomBytes(18).toString('base64url');
      let env = fs.readFileSync('.env', 'utf8');
      if (/^INITIAL_SUPERADMIN_PASSWORD=/m.test(env)) {
        env = env.replace(/^INITIAL_SUPERADMIN_PASSWORD=.*/m, 'INITIAL_SUPERADMIN_PASSWORD=' + pw);
      } else {
        env += '\nINITIAL_SUPERADMIN_PASSWORD=' + pw + '\n';
      }
      fs.writeFileSync('.env', env, { mode: 0o600 });
      console.log('[setup] Generated a local-only INITIAL_SUPERADMIN_PASSWORD in .env (not printed).');
    "
  fi
else
  echo "[setup] Existing .env preserved."
fi

echo ""
echo "[3/5] Ensuring local data/ and backups/ directories exist..."
mkdir -p data backups
chmod 700 data backups

echo ""
echo "[4/5] Checking optional local Ollama AI (non-blocking)..."
if command -v ollama >/dev/null 2>&1; then
  node scripts/configure-ollama.js || echo "[WARNING] Ollama configuration skipped; continuing."
else
  echo "[info] Ollama not installed. AI Quote Draft will remain safely disabled."
fi

echo ""
echo "[5/5] Running safe isolated regression suites..."
echo "      (Disposable temp data dirs are used; real data/ is never modified.)"
npm run smoke || echo "[WARNING] Some smoke checks failed - review output above."
npm run test:v3 || echo "[WARNING] Some v3 checks failed - review output above."
npm run test:integrations || echo "[WARNING] Some integration checks failed - review output above."
npm run test:operations || echo "[WARNING] Some operations checks failed - review output above."

echo ""
echo "Setup complete."
echo "Start the server anytime with: ./start-mac.sh"
echo "Note: External integrations (Brevo, Meta WhatsApp, MSG91, GST, Google Sign-In)"
echo "      remain safely disabled until configured in .env."
