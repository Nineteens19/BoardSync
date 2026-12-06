# โมเดลข้อมูลและตารางฐานข้อมูล — Unit 1: `unit-1-shared-foundation` (Domain Entities)

เอกสารนี้ออกแบบ **Unified Domain Entity Model & PostgreSQL 16 Schema** ของระบบ BoardSync ทั้งหมด (ครอบคลุม 6 ตารางหลักจากพิมพ์เขียว `Detail/Requiment.md` และตารางเสริมด้าน Identity, Custom RBAC, Multi-Project/Invitations, Discussions, Daily Burndown และ Append-only Audit Trail)

---

## 1. ตารางฐานข้อมูลหลัก 17 ตาราง (PostgreSQL 16 + Drizzle ORM)

### 1.1 กลุ่ม Identity, Sessions & Custom RBAC
| ตาราง | คอลัมน์สำคัญ | ข้อกำหนด / Constraints |
|---|---|---|
| **`users`** | `id` (UUID PK), `email` (VARCHAR 255 UNIQUE), `password_hash` (TEXT — Argon2id), `display_name` (VARCHAR 120), `locale` (VARCHAR 5 DEFAULT `'th'`), `default_daily_hours` (NUMERIC(4,2) DEFAULT `8.00`), `is_active` (BOOLEAN DEFAULT `true`), `mfa_enabled` (BOOLEAN DEFAULT `false`), `mfa_secret_encrypted` (TEXT NULLABLE), `mfa_recovery_hashes` (JSONB NULLABLE), `failed_login_attempts` (INTEGER DEFAULT `0`), `locked_until` (TIMESTAMPTZ NULLABLE), `created_at`, `updated_at`, `deleted_at` (Soft Delete) | `CHECK (default_daily_hours > 0 AND default_daily_hours <= 24)`, `CHECK (locale IN ('th', 'en'))`, Partial UNIQUE on `LOWER(email) WHERE deleted_at IS NULL` |
| **`user_sessions`** | `id` (UUID PK), `user_id` (FK → `users.id`), `token_hash` (VARCHAR 128 UNIQUE), `ip_address` (VARCHAR 64), `user_agent` (VARCHAR 512), `mfa_verified` (BOOLEAN DEFAULT `false`), `expires_at` (TIMESTAMPTZ NOT NULL), `revoked_at` (TIMESTAMPTZ NULLABLE), `created_at` | Index `(user_id, revoked_at, expires_at)` สำหรับตรวจ Session และ Revoke ทั้งหมดเมื่อ Logout/ปิดบัญชี (`SECURITY-12`) |
| **`roles`** | `id` (UUID PK), `name` (VARCHAR 80 UNIQUE), `description` (TEXT), `scope_type` (`'GLOBAL'` \| `'PROJECT'`), `visibility_scope` (`'OWN_ONLY'` \| `'TEAM_ONLY'` \| `'ALL_TEAMS'`), `is_system` (BOOLEAN DEFAULT `false`), `created_at`, `updated_at` | Default System Roles: `Admin`, `Executive`, `Project Manager / Team Lead`, `Member` |
| **`role_permissions`** | `role_id` (FK → `roles.id` ON DELETE CASCADE), `permission_key` (VARCHAR 80) | Composite PK `(role_id, permission_key)` — แยกสิทธิ์อ่าน/เขียนชัดเจน ไม่มี Wildcard (`SECURITY-06`) |
| **`user_global_roles`** | `user_id` (FK → `users.id`), `role_id` (FK → `roles.id`), `assigned_by` (FK → `users.id`), `created_at` | Composite PK `(user_id, role_id)` — สำหรับสิทธิ์ระดับระบบ เช่น `Admin`, `Executive` |

### 1.2 กลุ่ม Teams, Projects & Invitations
| ตาราง | คอลัมน์สำคัญ | ข้อกำหนด / Constraints |
|---|---|---|
| **`teams`** | `id` (UUID PK), `name` (VARCHAR 120 NOT NULL), `description` (TEXT), `created_by` (FK → `users.id`), `created_at`, `updated_at`, `deleted_at` (Soft Delete) | Soft Delete ป้องกัน Referential Integrity เสียหาย |
| **`team_members`** | `team_id` (FK → `teams.id`), `user_id` (FK → `users.id`), `role_id` (FK → `roles.id`), `created_at` | Composite PK `(team_id, user_id)` — รองรับ 1 คนสังกัดได้หลายทีม |
| **`projects`** | `id` (UUID PK), `team_id` (FK → `teams.id` NOT NULL), `project_key` (VARCHAR 20 NOT NULL), `name` (VARCHAR 150 NOT NULL), `description` (TEXT), `default_bug_mode` (`'TASK_LEVEL'` \| `'STORY_LEVEL'` DEFAULT `'TASK_LEVEL'`), `target_start_date` (DATE NULLABLE), `target_end_date` (DATE NULLABLE), `created_by` (FK → `users.id`), `created_at`, `updated_at`, `deleted_at` (Soft Delete) | Partial UNIQUE on `UPPER(project_key) WHERE deleted_at IS NULL`; `CHECK (target_end_date IS NULL OR target_start_date IS NULL OR target_end_date >= target_start_date)` |
| **`project_members`** | `project_id` (FK → `projects.id`), `user_id` (FK → `users.id`), `role_id` (FK → `roles.id`), `joined_at` (TIMESTAMPTZ) | Composite PK `(project_id, user_id)` — สมาชิกถือ Role แยกตามแต่ละโปรเจกต์ได้ |
| **`project_invitations`** | `id` (UUID PK), `project_id` (FK → `projects.id`), `invitee_user_id` (FK → `users.id`), `inviter_user_id` (FK → `users.id`), `role_id` (FK → `roles.id`), `status` (`'PENDING'` \| `'ACCEPTED'` \| `'DECLINED'` \| `'REVOKED'` \| `'EXPIRED'`), `expires_at` (TIMESTAMPTZ NOT NULL), `responded_at` (TIMESTAMPTZ NULLABLE), `created_at` | Partial UNIQUE `(project_id, invitee_user_id) WHERE status = 'PENDING'` ป้องกันส่งคำเชิญซ้ำซ้อน |

### 1.3 กลุ่ม Core Blueprint Tables (6 ตารางพิมพ์เขียว + เสริม)
| ตาราง | คอลัมน์สำคัญ | ข้อกำหนด / Constraints |
|---|---|---|
| **`sprint_iterations`** | `id` (UUID PK), `project_id` (FK → `projects.id` ON DELETE CASCADE), `name` (VARCHAR 100 NOT NULL), `start_date` (TIMESTAMPTZ NOT NULL), `end_date` (TIMESTAMPTZ NOT NULL), `status` (`'PLANNED'` \| `'ACTIVE'` \| `'CLOSED'` DEFAULT `'PLANNED'`), `created_at`, `updated_at` | `CHECK (end_date > start_date)` |
| **`board_columns`** | `id` (UUID PK), `project_id` (FK → `projects.id` ON DELETE CASCADE), `name` (VARCHAR 50 NOT NULL), `wip_limit` (INTEGER NOT NULL DEFAULT `0`), `sort_order` (INTEGER NOT NULL), `mapped_state` (`'NEW'` \| `'ACTIVE'` \| `'RESOLVED'` \| `'CLOSED'` DEFAULT `'ACTIVE'`) | `CHECK (wip_limit >= 0)` |
| **`swimlanes`** | `id` (UUID PK), `project_id` (FK → `projects.id` ON DELETE CASCADE), `name` (VARCHAR 50 NOT NULL), `sort_order` (INTEGER NOT NULL DEFAULT `0`), `is_default` (BOOLEAN DEFAULT `false`) | แถว Custom Swimlanes ของแต่ละโปรเจกต์ |
| **`work_items`** | `id` (UUID PK), `project_id` (FK → `projects.id`), `parent_id` (UUID self-ref FK ON DELETE SET NULL), `iteration_id` (FK → `sprint_iterations.id` ON DELETE SET NULL), `column_id` (FK → `board_columns.id` ON DELETE SET NULL), `swimlane_id` (FK → `swimlanes.id` ON DELETE SET NULL), `assignee_id` (FK → `users.id` ON DELETE SET NULL), `type` (`'EPIC'` \| `'FEATURE'` \| `'STORY'` \| `'TASK'` \| `'BUG'`), `bug_level` (`'TASK_LEVEL'` \| `'STORY_LEVEL'` NULLABLE), `title` (VARCHAR 255 NOT NULL), `description` (TEXT DEFAULT `''`), `acceptance_criteria` (TEXT DEFAULT `''`), `value_area` (`'BUSINESS'` \| `'ARCHITECTURAL'` DEFAULT `'BUSINESS'`), `priority` (SMALLINT DEFAULT `2`), `state` (`'NEW'` \| `'ACTIVE'` \| `'RESOLVED'` \| `'CLOSED'` DEFAULT `'NEW'`), `activity` (VARCHAR 50 DEFAULT `'Development'`), `story_points` (NUMERIC(5,2) DEFAULT `0.00`), `original_estimate` (NUMERIC(5,2) DEFAULT `0.00`), `completed_work` (NUMERIC(5,2) DEFAULT `0.00`), `remaining_work` (NUMERIC(5,2) DEFAULT `0.00`), `planned_start_date` (DATE NULLABLE), `due_date` (DATE NULLABLE), `rank_code` (`VARCHAR(255) COLLATE "C" NOT NULL`), `version` (INTEGER NOT NULL DEFAULT `1`), `created_by` (FK → `users.id`), `created_at`, `updated_at`, `deleted_at` (Soft Delete) | `CHECK (story_points >= 0 AND original_estimate >= 0 AND completed_work >= 0 AND remaining_work >= 0)`, `CHECK (due_date IS NULL OR planned_start_date IS NULL OR due_date >= planned_start_date)`, `CHECK ((type = 'BUG' AND bug_level IS NOT NULL) OR (type <> 'BUG' AND bug_level IS NULL))` |
| **`team_capacities`** | `id` (UUID PK), `iteration_id` (FK → `sprint_iterations.id` ON DELETE CASCADE), `user_id` (FK → `users.id` ON DELETE CASCADE), `daily_hours` (NUMERIC(4,2) NOT NULL DEFAULT `8.00`), `activity` (VARCHAR 50 NOT NULL DEFAULT `'Development'`) | UNIQUE `(iteration_id, user_id, activity)`, `CHECK (daily_hours >= 0 AND daily_hours <= 24)` |
| **`member_days_off`** | `id` (UUID PK), `capacity_id` (FK → `team_capacities.id` ON DELETE CASCADE), `off_date` (DATE NOT NULL), `description` (VARCHAR 255 NULLABLE) | UNIQUE `(capacity_id, off_date)` |
| **`team_days_off`** | `id` (UUID PK), `iteration_id` (FK → `sprint_iterations.id` ON DELETE CASCADE), `off_date` (DATE NOT NULL), `description` (VARCHAR 255 NULLABLE) | UNIQUE `(iteration_id, off_date)` — วันหยุดราชการ/วันหยุดทีม |

### 1.4 กลุ่ม Discussion, Daily Burndown & Append-Only Audit Trail
| ตาราง | คอลัมน์สำคัญ | ข้อกำหนด / Constraints |
|---|---|---|
| **`work_item_comments`** | `id` (UUID PK), `work_item_id` (FK → `work_items.id`), `author_id` (FK → `users.id`), `body_sanitized` (TEXT NOT NULL), `created_at`, `updated_at`, `deleted_at` | XSS-sanitized text (`SECURITY-05`) |
| **`sprint_daily_snapshots`** | `id` (UUID PK), `iteration_id` (FK → `sprint_iterations.id` ON DELETE CASCADE), `snapshot_date` (DATE NOT NULL), `total_remaining_work` (NUMERIC(8,2) NOT NULL), `total_completed_work` (NUMERIC(8,2) NOT NULL), `total_scope_work` (NUMERIC(8,2) NOT NULL), `created_at` | UNIQUE `(iteration_id, snapshot_date)` — แหล่งข้อมูล Burndown / Burnup Chart |
| **`work_item_history`** | `id` (UUID PK), `work_item_id` (UUID NOT NULL), `actor_id` (UUID NOT NULL), `field_name` (VARCHAR 64 NOT NULL), `old_value` (JSONB), `new_value` (JSONB), `created_at` (TIMESTAMPTZ NOT NULL) | **Append-Only** (`REVOKE UPDATE, DELETE` จาก Runtime DB Role ตาม `SECURITY-14`) |
| **`audit_logs`** | `id` (UUID PK), `actor_id` (UUID NULLABLE), `event_category` (`'SECURITY'` \| `'RBAC'` \| `'PROJECT'` \| `'WORK_ITEM'` \| `'SPRINT'`), `action` (VARCHAR 80 NOT NULL), `resource_type` (VARCHAR 60), `resource_id` (UUID NULLABLE), `correlation_id` (VARCHAR 64), `ip_address` (VARCHAR 64), `before_state` (JSONB), `after_state` (JSONB), `severity` (`'INFO'` \| `'WARN'` \| `'ALERT'`), `created_at` (TIMESTAMPTZ NOT NULL) | **Append-Only** (`REVOKE UPDATE, DELETE` จาก Runtime DB Role; เก็บขั้นต่ำ 90 วันตาม `SECURITY-13`, `SECURITY-14`) |

---

## 2. ดรรชนีประสิทธิภาพและ Constraint เฉพาะทาง (Specialized Indexes)

ตามพิมพ์เขียวหัวข้อ 7.2 และคำตอบใน `unit-1-shared-foundation-functional-design-plan.md`:

1. **Board Rendering Composite Index**:
   ```sql
   CREATE INDEX idx_work_items_board_render
     ON work_items (column_id, swimlane_id, rank_code COLLATE "C", id)
     WHERE deleted_at IS NULL;
   ```
2. **Capacity Calculation Partial Composite Index**:
   ```sql
   CREATE INDEX idx_work_items_capacity_leaf
     ON work_items (iteration_id, assignee_id, type, bug_level)
     WHERE deleted_at IS NULL AND type IN ('TASK', 'BUG');
   ```
3. **Collision Prevention Partial Unique Constraint** (ระดับคอลัมน์ตาม Q1 = A และรองรับ Soft Delete ตาม Q4 = A):
   ```sql
   CREATE UNIQUE INDEX uq_work_items_column_rank_active
     ON work_items (column_id, rank_code COLLATE "C")
     WHERE deleted_at IS NULL AND column_id IS NOT NULL;
   ```
4. **My Work & Cross-Project Overlap Index**:
   ```sql
   CREATE INDEX idx_work_items_my_work_overlap
     ON work_items (assignee_id, project_id, iteration_id)
     WHERE deleted_at IS NULL AND assignee_id IS NOT NULL;
   ```

---

## 3. แผนภาพความสัมพันธ์หลัก (ER Diagram)

### Mermaid Diagram
```mermaid
erDiagram
    users ||--o{ user_sessions : "has"
    users ||--o{ project_members : "joins"
    users ||--o{ project_invitations : "receives"
    roles ||--o{ role_permissions : "grants"
    roles ||--o{ project_members : "scopes"
    teams ||--o{ projects : "owns"
    projects ||--o{ project_members : "has"
    projects ||--o{ project_invitations : "sends"
    projects ||--o{ sprint_iterations : "plans"
    projects ||--o{ board_columns : "defines"
    projects ||--o{ swimlanes : "defines"
    projects ||--o{ work_items : "tracks"
    work_items ||--o{ work_items : "parent_of"
    sprint_iterations ||--o{ work_items : "schedules"
    sprint_iterations ||--o{ team_capacities : "allocates"
    sprint_iterations ||--o{ team_days_off : "deducts"
    sprint_iterations ||--o{ sprint_daily_snapshots : "records"
    team_capacities ||--o{ member_days_off : "deducts"
    work_items ||--o{ work_item_comments : "discusses"
    work_items ||--o{ work_item_history : "audits"
```

### Text Alternative (ER Summary)
```text
users -> user_sessions, team_members, project_members, project_invitations, team_capacities, work_items (assignee)
roles -> role_permissions, user_global_roles, team_members, project_members, project_invitations
teams -> projects (1:N), team_members (1:N)
projects -> sprint_iterations, board_columns, swimlanes, work_items, project_members, project_invitations
work_items -> self-ref parent_id (EPIC -> FEATURE -> STORY -> TASK/BUG), work_item_comments, work_item_history
sprint_iterations -> team_capacities -> member_days_off; team_days_off; sprint_daily_snapshots
audit_logs -> standalone append-only security & mutation trail
```
