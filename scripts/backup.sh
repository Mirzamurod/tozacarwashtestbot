#!/usr/bin/env bash
# MongoDB zaxira nusxasi. Cron uchun:
#   15 3 * * * /home/USER/tozacarwashbot/scripts/backup.sh >> /home/USER/backups/backup.log 2>&1
# Sozlash (ixtiyoriy): BACKUP_DIR (standart: ~/backups/carwash), KEEP_DAYS (standart: 30)
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/carwash}"
KEEP_DAYS="${KEEP_DAYS:-30}"

# MONGO_URI ni .env dan olamiz (boshqa o'zgaruvchilarni yuklamaymiz)
MONGO_URI="$(grep -E '^MONGO_URI=' "$DIR/.env" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
if [ -z "$MONGO_URI" ]; then
  echo "$(date '+%F %T') XATO: .env da MONGO_URI topilmadi" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
FILE="$BACKUP_DIR/carwash-$(TZ=Asia/Tashkent date '+%Y-%m-%d_%H%M').archive.gz"

mongodump --uri="$MONGO_URI" --gzip --archive="$FILE" --quiet
chmod 600 "$FILE"
echo "$(date '+%F %T') OK: $FILE ($(du -h "$FILE" | cut -f1))"

# eski nusxalarni o'chirish
find "$BACKUP_DIR" -name 'carwash-*.archive.gz' -mtime +"$KEEP_DAYS" -delete
