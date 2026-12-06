#!/usr/bin/env bash
set -euo pipefail

# Automated AES-256 Encrypted PostgreSQL Backup (SECURITY-01, SECURITY-14, RESILIENCY-04)
# Required env: PGHOST, PGPORT, PGUSER, PGDATABASE, PGPASSWORD, BACKUP_ENCRYPTION_KEY
# Optional env: BACKUP_DIR (default ./backups), RETENTION_COUNT (default 14), OFFSITE_SYNC_CMD

: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY must be set (min 32 chars)}"
: "${PGDATABASE:?PGDATABASE must be set}"
: "${PGUSER:?PGUSER must be set}"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_COUNT="${RETENTION_COUNT:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/boardsync_${PGDATABASE}_${TIMESTAMP}.dump.enc"

umask 077
mkdir -p "${BACKUP_DIR}"

echo "[$(date -u +%FT%TZ)] Starting encrypted PostgreSQL backup -> ${OUT_FILE}"

pg_dump --format=custom --no-owner --no-privileges \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_ENCRYPTION_KEY \
  > "${OUT_FILE}"

chmod 600 "${OUT_FILE}"
sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"
chmod 600 "${OUT_FILE}.sha256"

echo "[$(date -u +%FT%TZ)] Encrypted backup and SHA-256 checksum created."

# Optional off-site sync hook (e.g., rclone copy / aws s3 cp / gsutil cp)
if [[ -n "${OFFSITE_SYNC_CMD:-}" ]]; then
  echo "[$(date -u +%FT%TZ)] Running off-site sync hook..."
  eval "${OFFSITE_SYNC_CMD}"
fi

# Prune old local backups beyond retention count
ls -1t "${BACKUP_DIR}"/boardsync_*.dump.enc 2>/dev/null | tail -n +"$((RETENTION_COUNT + 1))" | while read -r old_file; do
  rm -f "${old_file}" "${old_file}.sha256"
done

echo "[$(date -u +%FT%TZ)] Backup complete."
