# Unit 5 Domain Entities & Migration Schema (`unit-5-multitenant-org-platform`)

## 1. New PostgreSQL Tables (`0002_multitenant_organizations.sql`)

### 1.1 `organizations`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `name` | `VARCHAR(120)` | `NOT NULL` |
| `slug` | `VARCHAR(64)` | `NOT NULL` — Unique active (`uq_organizations_slug_active ON (LOWER(slug)) WHERE deleted_at IS NULL`), regex `^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$` |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ACTIVE'` (`CHECK (status IN ('ACTIVE', 'SUSPENDED'))`) |
| `max_users` | `INTEGER` | `NOT NULL DEFAULT 50 CHECK (max_users >= 1)` |
| `max_projects` | `INTEGER` | `NOT NULL DEFAULT 25 CHECK (max_projects >= 1)` |
| `google_auto_join_enabled` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` |
| `google_allowed_domains` | `JSONB` | `NOT NULL DEFAULT '[]'::jsonb` (`string[]`, lowercase hostnames) |
| `created_by` | `UUID` | `REFERENCES users(id) ON DELETE SET NULL` |
| `created_at` / `updated_at` / `deleted_at` | `TIMESTAMPTZ` | Standard audit & soft-delete timestamps |

### 1.2 `organization_members`
| Column | Type | Constraints / Notes |
|---|---|---|
| `organization_id` | `UUID` | `NOT NULL REFERENCES organizations(id) ON DELETE CASCADE` |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` |
| `org_role` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ORG_MEMBER'` (`CHECK (org_role IN ('ORG_ADMIN', 'ORG_MEMBER'))`) |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ACTIVE'` (`CHECK (status IN ('ACTIVE', 'SUSPENDED'))`) |
| `joined_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` |
| **PK** | | `PRIMARY KEY (organization_id, user_id)` |

### 1.3 `organization_invitations`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `organization_id` | `UUID` | `NOT NULL REFERENCES organizations(id) ON DELETE CASCADE` |
| `invitee_email` | `VARCHAR(255)` | `NOT NULL` (stored lowercase trimmed; supports inviting both existing and brand-new Google users) |
| `invitee_user_id` | `UUID` | `REFERENCES users(id) ON DELETE CASCADE` (nullable until user exists) |
| `inviter_user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` |
| `org_role` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ORG_MEMBER'` (`CHECK (org_role IN ('ORG_ADMIN', 'ORG_MEMBER'))`) |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'PENDING'` (`PENDING \| ACCEPTED \| DECLINED \| REVOKED \| EXPIRED`) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` (default 7 days) |
| `responded_at` / `created_at` | `TIMESTAMPTZ` | |
| **Unique Index** | | `uq_org_invitations_pending ON (organization_id, LOWER(invitee_email)) WHERE status = 'PENDING'` |

## 2. Additive Alterations to Existing Tables
- `users`: add `is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE`
- `user_sessions`: add `active_organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL`
- `teams`: add `organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE`, backfill to Default Org, then `SET NOT NULL` + index `idx_teams_org`
- `projects`: add `organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE`, backfill to Default Org, `SET NOT NULL`, drop `uq_projects_key_active`, create `uq_projects_org_key_active ON projects (organization_id, UPPER(project_key)) WHERE deleted_at IS NULL`
- `roles`: add `organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE` (`NULL` = System Template Role shared across all orgs; `NOT NULL` = Org-specific Custom Role), drop `roles_name_key`, create `uq_roles_system_name` (`WHERE organization_id IS NULL`) and `uq_roles_org_name` (`WHERE organization_id IS NOT NULL`)
- `audit_logs`: add `organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL` + index `idx_audit_logs_org_created (organization_id, created_at DESC)`

## 3. Idempotent Backfill to `Default Organization` (`US-31`)
- Fixed deterministic UUID: `DEFAULT_ORG_ID = '00000000-0000-4000-8000-000000000100'` (`name = 'Default Organization'`, `slug = 'default'`, `max_users = 100`, `max_projects = 100`)
- `INSERT ... ON CONFLICT (id) DO NOTHING`
- Promote all existing users who hold `Global Admin` (`00000000-0000-4000-8000-000000000001`) to `users.is_platform_admin = TRUE`
- Backfill all existing non-deleted users into `organization_members` for `DEFAULT_ORG_ID` (`ORG_ADMIN` if `is_platform_admin`, else `ORG_MEMBER`) with `ON CONFLICT DO NOTHING`
- Backfill `teams.organization_id`, `projects.organization_id`, `roles.organization_id` (where `is_system = FALSE`), `user_sessions.active_organization_id`, and `audit_logs.organization_id` where `NULL`
- Grant `SELECT, INSERT, UPDATE, DELETE` on `organizations`, `organization_members`, `organization_invitations` to `boardsync_app` (if role exists)
