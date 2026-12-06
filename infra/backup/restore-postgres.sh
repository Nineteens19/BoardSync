#!/usr/bin/env bash
set -euo pipefail

# Verified AES-256 Encrypted PostgreSQL Restore (RESILIENCY-04, RESILIENCY-15)
# Usage: BACKUP_ENCRYPTION_KEY=... PGHOST=... PGUSER=... PGDATABASE=... ./restore-postgres.sh <file.dump.enc>

: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY must be set}"
: "${PGDATABASE:?PGDATABASE must be set}"
: "${PGUSER:?PGUSER must be set}"

BACKUP_FILE="${1:?Usage: $0 <path-to-backup.dump.enc>}"

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "Backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  echo "[$(date -u +%FT%TZ)] Verifying SHA-256 checksum..."
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

echo "[$(date -u +%FT%TZ)] Decrypting and restoring ${BACKUP_FILE} into ${PGDATABASE}..."

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_ENCRYPTION_KEY -in "${BACKUP_FILE}" \
  | pg_restore --clean --if-exists --no-owner --no-privileges --dbname="${PGDATABASE}"

echo "[$(date -u +%FT%TZ)] Restore completed successfully."
