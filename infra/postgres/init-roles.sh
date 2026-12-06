#!/usr/bin/env bash
set -euo pipefail

# Dual Database Roles Initialization (SECURITY-06 & SECURITY-14)
# Runs automatically inside postgres:16.8-alpine /docker-entrypoint-initdb.d/

: "${BOARDSYNC_APP_PASSWORD:?BOARDSYNC_APP_PASSWORD is required}"
: "${BOARDSYNC_MIGRATOR_PASSWORD:?BOARDSYNC_MIGRATOR_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -v app_pwd="${BOARDSYNC_APP_PASSWORD}" \
  -v migrator_pwd="${BOARDSYNC_MIGRATOR_PASSWORD}" <<'EOSQL'
CREATE EXTENSION IF NOT EXISTS pgcrypto;

SELECT format('CREATE ROLE boardsync_migrator LOGIN PASSWORD %L', :'migrator_pwd')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boardsync_migrator')\gexec

SELECT format('CREATE ROLE boardsync_app LOGIN PASSWORD %L', :'app_pwd')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boardsync_app')\gexec

GRANT CONNECT ON DATABASE boardsync TO boardsync_migrator, boardsync_app;
GRANT USAGE, CREATE ON SCHEMA public TO boardsync_migrator;
GRANT USAGE ON SCHEMA public TO boardsync_app;

ALTER DEFAULT PRIVILEGES FOR ROLE boardsync_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO boardsync_app;
EOSQL
