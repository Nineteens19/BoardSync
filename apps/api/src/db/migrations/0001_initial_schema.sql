-- BoardSync Unified PostgreSQL 16 Initial Schema
-- Enforces COLLATE "C" on rank_code, specialized indexes, check constraints, and default roles.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Identity, Sessions & Custom RBAC
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  locale VARCHAR(5) NOT NULL DEFAULT 'th' CHECK (locale IN ('th', 'en')),
  default_daily_hours NUMERIC(4,2) NOT NULL DEFAULT 8.00 CHECK (default_daily_hours > 0 AND default_daily_hours <= 24),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  mfa_recovery_hashes JSONB,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_active
  ON users (LOWER(email)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  ip_address VARCHAR(64) NOT NULL,
  user_agent VARCHAR(512) NOT NULL,
  mfa_verified BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_active
  ON user_sessions (user_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  scope_type VARCHAR(20) NOT NULL CHECK (scope_type IN ('GLOBAL', 'PROJECT')),
  visibility_scope VARCHAR(20) NOT NULL CHECK (visibility_scope IN ('OWN_ONLY', 'TEAM_ONLY', 'ALL_TEAMS')),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key VARCHAR(80) NOT NULL,
  PRIMARY KEY (role_id, permission_key)
);

CREATE TABLE IF NOT EXISTS user_global_roles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);

-- 2. Teams, Projects & Invitations
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  project_key VARCHAR(20) NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  default_bug_mode VARCHAR(20) NOT NULL DEFAULT 'TASK_LEVEL' CHECK (default_bug_mode IN ('TASK_LEVEL', 'STORY_LEVEL')),
  target_start_date DATE,
  target_end_date DATE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CHECK (target_end_date IS NULL OR target_start_date IS NULL OR target_end_date >= target_start_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_projects_key_active
  ON projects (UPPER(project_key)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS project_members (
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS project_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  invitee_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inviter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_invitations_pending
  ON project_invitations (project_id, invitee_user_id) WHERE status = 'PENDING';

-- 3. Core Blueprint Tables
CREATE TABLE IF NOT EXISTS sprint_iterations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date > start_date)
);

CREATE TABLE IF NOT EXISTS board_columns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  wip_limit INTEGER NOT NULL DEFAULT 0 CHECK (wip_limit >= 0),
  sort_order INTEGER NOT NULL,
  mapped_state VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (mapped_state IN ('NEW', 'ACTIVE', 'RESOLVED', 'CLOSED'))
);

CREATE TABLE IF NOT EXISTS swimlanes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS work_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES work_items(id) ON DELETE SET NULL,
  iteration_id UUID REFERENCES sprint_iterations(id) ON DELETE SET NULL,
  column_id UUID REFERENCES board_columns(id) ON DELETE SET NULL,
  swimlane_id UUID REFERENCES swimlanes(id) ON DELETE SET NULL,
  assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('EPIC', 'FEATURE', 'STORY', 'TASK', 'BUG')),
  bug_level VARCHAR(20) CHECK (bug_level IN ('TASK_LEVEL', 'STORY_LEVEL')),
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  acceptance_criteria TEXT NOT NULL DEFAULT '',
  value_area VARCHAR(20) NOT NULL DEFAULT 'BUSINESS' CHECK (value_area IN ('BUSINESS', 'ARCHITECTURAL')),
  priority SMALLINT NOT NULL DEFAULT 2 CHECK (priority >= 1 AND priority <= 4),
  state VARCHAR(20) NOT NULL DEFAULT 'NEW' CHECK (state IN ('NEW', 'ACTIVE', 'RESOLVED', 'CLOSED')),
  activity VARCHAR(50) NOT NULL DEFAULT 'Development',
  story_points NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (story_points >= 0),
  original_estimate NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (original_estimate >= 0),
  completed_work NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (completed_work >= 0),
  remaining_work NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (remaining_work >= 0),
  planned_start_date DATE,
  due_date DATE,
  rank_code VARCHAR(255) COLLATE "C" NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CHECK (due_date IS NULL OR planned_start_date IS NULL OR due_date >= planned_start_date),
  CHECK ((type = 'BUG' AND bug_level IS NOT NULL) OR (type <> 'BUG' AND bug_level IS NULL))
);

-- Blueprint Specialized Performance & Concurrency Indexes
CREATE INDEX IF NOT EXISTS idx_work_items_board_render
  ON work_items (column_id, swimlane_id, rank_code COLLATE "C", id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_work_items_capacity_leaf
  ON work_items (iteration_id, assignee_id, type, bug_level)
  WHERE deleted_at IS NULL AND type IN ('TASK', 'BUG');

CREATE UNIQUE INDEX IF NOT EXISTS uq_work_items_column_rank_active
  ON work_items (column_id, rank_code COLLATE "C")
  WHERE deleted_at IS NULL AND column_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_work_items_my_work_overlap
  ON work_items (assignee_id, project_id, iteration_id)
  WHERE deleted_at IS NULL AND assignee_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS team_capacities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  iteration_id UUID NOT NULL REFERENCES sprint_iterations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  daily_hours NUMERIC(4,2) NOT NULL DEFAULT 8.00 CHECK (daily_hours >= 0 AND daily_hours <= 24),
  activity VARCHAR(50) NOT NULL DEFAULT 'Development',
  UNIQUE (iteration_id, user_id, activity)
);

CREATE TABLE IF NOT EXISTS member_days_off (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capacity_id UUID NOT NULL REFERENCES team_capacities(id) ON DELETE CASCADE,
  off_date DATE NOT NULL,
  description VARCHAR(255),
  UNIQUE (capacity_id, off_date)
);

CREATE TABLE IF NOT EXISTS team_days_off (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  iteration_id UUID NOT NULL REFERENCES sprint_iterations(id) ON DELETE CASCADE,
  off_date DATE NOT NULL,
  description VARCHAR(255),
  UNIQUE (iteration_id, off_date)
);

-- 4. Discussions, Daily Snapshots & Append-Only Audit Trail
CREATE TABLE IF NOT EXISTS work_item_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_item_id UUID NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body_sanitized TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS sprint_daily_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  iteration_id UUID NOT NULL REFERENCES sprint_iterations(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL,
  total_remaining_work NUMERIC(8,2) NOT NULL CHECK (total_remaining_work >= 0),
  total_completed_work NUMERIC(8,2) NOT NULL CHECK (total_completed_work >= 0),
  total_scope_work NUMERIC(8,2) NOT NULL CHECK (total_scope_work >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (iteration_id, snapshot_date)
);

CREATE TABLE IF NOT EXISTS work_item_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_item_id UUID NOT NULL,
  actor_id UUID NOT NULL,
  field_name VARCHAR(64) NOT NULL,
  old_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_item_history_item
  ON work_item_history (work_item_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  event_category VARCHAR(30) NOT NULL CHECK (event_category IN ('SECURITY', 'RBAC', 'PROJECT', 'WORK_ITEM', 'SPRINT')),
  action VARCHAR(80) NOT NULL,
  resource_type VARCHAR(60) NOT NULL,
  resource_id UUID,
  correlation_id VARCHAR(64) NOT NULL,
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  before_state JSONB,
  after_state JSONB,
  severity VARCHAR(16) NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'WARN', 'ALERT')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON audit_logs (created_at DESC, event_category, severity);

-- Seed 4 Default System Roles & Least-Privilege Permissions
INSERT INTO roles (id, name, description, scope_type, visibility_scope, is_system)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'Admin', 'System administrator with full governance and RBAC management.', 'GLOBAL', 'ALL_TEAMS', TRUE),
  ('00000000-0000-4000-8000-000000000002', 'Executive', 'Executive / Department Manager with cross-team overview and portfolio rollup.', 'GLOBAL', 'ALL_TEAMS', TRUE),
  ('00000000-0000-4000-8000-000000000003', 'Project Manager / Team Lead', 'Can create projects, invite members, plan sprints/capacity, and manage team boards.', 'PROJECT', 'TEAM_ONLY', TRUE),
  ('00000000-0000-4000-8000-000000000004', 'Member', 'Team contributor who can break down own tasks under stories and update own work.', 'PROJECT', 'TEAM_ONLY', TRUE)
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_key)
SELECT '00000000-0000-4000-8000-000000000001', perm
FROM unnest(ARRAY[
  'project.read','project.create','project.manage','project.delete','project.invite_member','project.manage_members',
  'work_item.read','work_item.create_task','work_item.create_story','work_item.create_feature_epic',
  'work_item.edit_own','work_item.edit_team','work_item.move_own','work_item.move_team',
  'work_item.delete_own','work_item.delete_team','work_item.reassign','work_item.comment',
  'board.configure','sprint.manage','capacity.manage_own_days_off','capacity.manage_team',
  'analytics.view_team','analytics.view_portfolio',
  'admin.manage_users','admin.manage_teams','admin.manage_roles','admin.view_audit_logs'
]) AS perm
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_key)
SELECT '00000000-0000-4000-8000-000000000002', perm
FROM unnest(ARRAY[
  'project.read','work_item.read','work_item.create_feature_epic','work_item.comment',
  'analytics.view_team','analytics.view_portfolio'
]) AS perm
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_key)
SELECT '00000000-0000-4000-8000-000000000003', perm
FROM unnest(ARRAY[
  'project.read','project.create','project.manage','project.invite_member','project.manage_members',
  'work_item.read','work_item.create_task','work_item.create_story','work_item.create_feature_epic',
  'work_item.edit_own','work_item.edit_team','work_item.move_own','work_item.move_team',
  'work_item.delete_own','work_item.delete_team','work_item.reassign','work_item.comment',
  'board.configure','sprint.manage','capacity.manage_own_days_off','capacity.manage_team','analytics.view_team'
]) AS perm
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_key)
SELECT '00000000-0000-4000-8000-000000000004', perm
FROM unnest(ARRAY[
  'project.read','work_item.read','work_item.create_task',
  'work_item.edit_own','work_item.move_own','work_item.delete_own',
  'work_item.comment','capacity.manage_own_days_off'
]) AS perm
ON CONFLICT DO NOTHING;

-- Enforce Append-Only Audit Trail privileges for runtime role if provisioned (SECURITY-14)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boardsync_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM boardsync_app;
    GRANT SELECT, INSERT ON TABLE audit_logs TO boardsync_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE work_item_history FROM boardsync_app;
    GRANT SELECT, INSERT ON TABLE work_item_history TO boardsync_app;
  END IF;
END
$$;
