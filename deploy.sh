#!/usr/bin/env bash
# Deploy the Amayloo Play House website + API to Netlify (production).
# Usage:  ./deploy.sh
# First time only:  npx netlify-cli login   (and link the site, see README)
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18+ is required. Install it from https://nodejs.org and try again."
  exit 1
fi

echo "==> Checking code"
node --check netlify/functions/api.js
node --check netlify/lib/config.js

echo "==> Installing dependencies"
npm install --no-audit --no-fund

echo "==> Deploying to production"
npx --yes netlify-cli@latest deploy --prod --message "Deploy $(date '+%Y-%m-%d %H:%M')"

echo "==> Done. Open your site URL printed above."
