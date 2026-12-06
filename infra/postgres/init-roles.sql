-- Dual Database Roles Setup (SECURITY-06 & SECURITY-14)
-- Executed by PostgreSQL superuser during initial container provisioning or via setup script.
-- Separates schema migrator privileges from least-privilege runtime app role.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boardsync_migrator') THEN
    CREATE ROLE boardsync_migrator LOGIN PASSWORD :'migrator_password';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boardsync_app') THEN
    CREATE ROLE boardsync_app LOGIN PASSWORD :'app_password';
  END IF;
END
$$;

GRANT CONNECT ON DATABASE boardsync TO boardsync_migrator, boardsync_app;
GRANT USAGE, CREATE ON SCHEMA public TO boardsync_migrator;
GRANT USAGE ON SCHEMA public TO boardsync_app;

-- Grant business table CRUD to boardsync_app while enforcing APPEND-ONLY on audit_logs & work_item_history
ALTER DEFAULT PRIVILEGES FOR ROLE boardsync_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO boardsync_app;

-- Apply explicit append-only lock if tables already exist
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'audit_logs') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM boardsync_app;
    GRANT SELECT, INSERT ON TABLE audit_logs TO boardsync_app;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'work_item_history') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE work_item_history FROM boardsync_app;
    GRANT SELECT, INSERT ON TABLE work_item_history TO boardsync_app;
  END IF;
END
$$;
