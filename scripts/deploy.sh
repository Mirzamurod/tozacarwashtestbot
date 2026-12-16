#!/usr/bin/env bash
# Serverda yangi versiyani o'rnatish (kod allaqachon yangilangan: git pull yoki rsync).
#   ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "▶ Zaxira nusxa"
./scripts/backup.sh

echo "▶ Paketlar"
npm ci

echo "▶ Build"
npm run build

echo "▶ Unit testlar"
npm test >/dev/null

echo "▶ Qayta ishga tushirish"
if pm2 describe carwash-bot >/dev/null 2>&1; then
  pm2 restart carwash-bot --update-env
else
  pm2 start ecosystem.config.js
fi
pm2 save >/dev/null

sleep 5
pm2 logs carwash-bot --lines 15 --nostream
echo "✅ Tayyor. Telegramda /start bosib tekshiring."
