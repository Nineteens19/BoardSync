-- BoardSync Unit 5 Multi-Tenant Organization Platform Migration (Additive & Idempotent)
-- Creates organizations, organization_members, organization_invitations,
-- promotes existing Global Admins to Platform Super Admin, and backfills existing data into Default Organization.

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  max_users INTEGER NOT NULL DEFAULT 50 CHECK (max_users >= 1),
  max_projects INTEGER NOT NULL DEFAULT 25 CHECK (max_projects >= 1),
  google_auto_join_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  google_allowed_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_organizations_slug_active
  ON organizations (LOWER(slug)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS organization_members (
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_role VARCHAR(20) NOT NULL DEFAULT 'ORG_MEMBER' CHECK (org_role IN ('ORG_ADMIN', 'ORG_MEMBER')),
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user
  ON organization_members (user_id, status);

CREATE TABLE IF NOT EXISTS organization_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invitee_email VARCHAR(255) NOT NULL,
  invitee_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  inviter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_role VARCHAR(20) NOT NULL DEFAULT 'ORG_MEMBER' CHECK (org_role IN ('ORG_ADMIN', 'ORG_MEMBER')),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_org_invitations_pending
  ON organization_invitations (organization_id, LOWER(invitee_email))
  WHERE status = 'PENDING';

-- Seed deterministic Default Organization for backward-compatible migration (US-31)
INSERT INTO organizations (id, name, slug, status, max_users, max_projects)
VALUES (
  '00000000-0000-4000-8000-000000000100',
  'Default Organization',
  'default',
  'ACTIVE',
  100,
  100
)
ON CONFLICT (id) DO NOTHING;

-- Additive columns on existing tables
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE user_sessions
  ADD COLUMN IF NOT EXISTS active_organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;

ALTER TABLE teams
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;

ALTER TABLE roles
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;

ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;

-- Expand audit_logs event_category check constraint to support ORGANIZATION events
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_event_category_check;
ALTER TABLE audit_logs
  ADD CONSTRAINT audit_logs_event_category_check
  CHECK (event_category IN ('SECURITY', 'RBAC', 'PROJECT', 'WORK_ITEM', 'SPRINT', 'ORGANIZATION'));

-- Promote existing Global Admins to Platform Super Admin
UPDATE users
SET is_platform_admin = TRUE
WHERE id IN (
  SELECT user_id FROM user_global_roles WHERE role_id = '00000000-0000-4000-8000-000000000001'
);

-- Backfill all existing non-deleted users into Default Organization
INSERT INTO organization_members (organization_id, user_id, org_role, status)
SELECT
  '00000000-0000-4000-8000-000000000100',
  u.id,
  CASE WHEN u.is_platform_admin THEN 'ORG_ADMIN' ELSE 'ORG_MEMBER' END,
  CASE WHEN u.is_active THEN 'ACTIVE' ELSE 'SUSPENDED' END
FROM users u
WHERE u.deleted_at IS NULL
ON CONFLICT (organization_id, user_id) DO NOTHING;

-- Backfill tenant foreign keys on existing tables
UPDATE teams
SET organization_id = '00000000-0000-4000-8000-000000000100'
WHERE organization_id IS NULL;

UPDATE projects
SET organization_id = COALESCE(
  (SELECT t.organization_id FROM teams t WHERE t.id = projects.team_id),
  '00000000-0000-4000-8000-000000000100'
)
WHERE organization_id IS NULL;

UPDATE roles
SET organization_id = '00000000-0000-4000-8000-000000000100'
WHERE is_system = FALSE AND organization_id IS NULL;

UPDATE user_sessions
SET active_organization_id = '00000000-0000-4000-8000-000000000100'
WHERE active_organization_id IS NULL;

UPDATE audit_logs
SET organization_id = '00000000-0000-4000-8000-000000000100'
WHERE organization_id IS NULL;

-- Enforce NOT NULL on tenant-owned tables after backfill
ALTER TABLE teams ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE projects ALTER COLUMN organization_id SET NOT NULL;

-- Replace global unique constraints with per-organization unique indexes (BR-MT-04)
DROP INDEX IF EXISTS uq_projects_key_active;
CREATE UNIQUE INDEX IF NOT EXISTS uq_projects_org_key_active
  ON projects (organization_id, UPPER(project_key))
  WHERE deleted_at IS NULL;

ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_roles_system_name
  ON roles (LOWER(name))
  WHERE organization_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_roles_org_name
  ON roles (organization_id, LOWER(name))
  WHERE organization_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_teams_org ON teams (organization_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_projects_org ON projects (organization_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON audit_logs (organization_id, created_at DESC);

-- Add org-level admin permissions to the seeded Admin template role
INSERT INTO role_permissions (role_id, permission_key)
SELECT '00000000-0000-4000-8000-000000000001', perm
FROM unnest(ARRAY['org.manage_settings', 'org.manage_members']) AS perm
ON CONFLICT DO NOTHING;

-- Grant runtime role permissions on new tables & keep audit_logs append-only
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boardsync_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE organizations, organization_members, organization_invitations TO boardsync_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM boardsync_app;
    GRANT SELECT, INSERT ON TABLE audit_logs TO boardsync_app;
  END IF;
END
$$;
