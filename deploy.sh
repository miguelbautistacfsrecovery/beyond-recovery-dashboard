#!/usr/bin/env bash
# One-shot deploy. Run `vercel login` once first, then: ./deploy.sh
set -euo pipefail

export PATH="$HOME/.fnm/node-versions/v24.14.0/installation/bin:$PATH"
cd "$(dirname "$0")"

KEY_FILE="../thriver-dashboard-2-bfaf80f04026.json"
SHEET_ID="18arNutjSpKhL4xiWtJ5wKeVMK3Ovde5SHUFsu0yjEls"
NOTES_SHEET_ID="1vcgxvLWHkBYEY-JvQFrIO7G9YNKx0S0-xdtZPFkEOrQ"
DASH_PASSWORD="${DASH_PASSWORD:-beyondgrowth2026}"
PROJECT="beyond-recovery-dashboard"

if ! npx --yes vercel@latest whoami >/dev/null 2>&1; then
  echo "Not logged in to Vercel. Run: vercel login" >&2
  exit 1
fi

echo "Linking project..."
npx --yes vercel@latest link --yes --project "$PROJECT" >/dev/null

echo "Setting environment variables..."
set_env () { # name value
  npx --yes vercel@latest env rm "$1" production --yes >/dev/null 2>&1 || true
  printf '%s' "$2" | npx --yes vercel@latest env add "$1" production >/dev/null
}
set_env SHEET_ID "$SHEET_ID"
set_env NOTES_SHEET_ID "$NOTES_SHEET_ID"
set_env DASH_PASSWORD "$DASH_PASSWORD"
set_env GOOGLE_SERVICE_ACCOUNT_JSON "$(cat "$KEY_FILE")"

echo "Deploying..."
npx --yes vercel@latest deploy --prod --yes

echo
echo "Done. Password: $DASH_PASSWORD"
