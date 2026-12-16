#!/usr/bin/env bash
# Zaxira nusxadan tiklash. DIQQAT: bazadagi hozirgi ma'lumotlar almashtiriladi.
#   ./scripts/restore.sh ~/backups/carwash/carwash-2026-12-15_0315.archive.gz
set -euo pipefail

FILE="${1:-}"
if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  echo "Foydalanish: $0 <zaxira-fayl.archive.gz>" >&2
  exit 1
fi
DIR="$(cd "$(dirname "$0")/.." && pwd)"
MONGO_URI="$(grep -E '^MONGO_URI=' "$DIR/.env" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"

echo "Fayl: $FILE"
echo "Baza: ${MONGO_URI%%\?*}" | sed -E 's#//[^@]*@#//***@#'
read -r -p "Hozirgi ma'lumotlar o'chib, shu nusxa bilan almashtiriladi. Davom etasizmi? (ha/yo'q) " ans
[ "$ans" = "ha" ] || { echo "Bekor qilindi."; exit 0; }

pm2 stop carwash-bot >/dev/null 2>&1 || true
# tiklashdan oldin hozirgi holatni ham saqlab qo'yamiz
"$DIR/scripts/backup.sh"
mongorestore --uri="$MONGO_URI" --gzip --archive="$FILE" --drop
pm2 start carwash-bot >/dev/null 2>&1 || pm2 start "$DIR/ecosystem.config.js"
echo "Tiklandi va bot qayta ishga tushdi."
