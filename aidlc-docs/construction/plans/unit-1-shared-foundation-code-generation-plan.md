# แผนการสร้างโค้ด — Unit 1: `unit-1-shared-foundation` (Code Generation Plan)

เอกสารนี้เป็น Single Source of Truth สำหรับการสร้างโค้ดและชุดทดสอบของ **Unit 1 (`unit-1-shared-foundation`)** ใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync` — ไม่เขียนโค้ดลงใน `aidlc-docs/` โดยเด็ดขาด)

---

## 1. บริบทและขอบเขตของ Unit 1
- **Workspace Root**: `/Users/nineteen/Project_dev/BoardSync`
- **Project Type**: Greenfield Monorepo TypeScript (`pnpm workspaces`)
- **Upstream Dependencies**: ไม่มี (Root Foundation)
- **Downstream Consumers**: Unit 2 (`identity-projects-rbac`), Unit 3 (`workitems-kanban-realtime`), Unit 4 (`sprint-capacity-overlap-ops`)
- **Database Entities Owned**: Unified PostgreSQL 16 Schema ทั้ง 17 ตาราง (`users`, `user_sessions`, `roles`, `role_permissions`, `user_global_roles`, `teams`, `team_members`, `projects`, `project_members`, `project_invitations`, `sprint_iterations`, `board_columns`, `swimlanes`, `work_items`, `team_capacities`, `member_days_off`, `team_days_off`, `work_item_comments`, `sprint_daily_snapshots`, `work_item_history`, `audit_logs`) พร้อม `COLLATE "C"` และ 4 Specialized Indexes
- **NFRs & Extensions Traceability**:
  - `NFR-01` (O(1) LexoRank, `COLLATE "C"`, 4 Indexes)
  - `SECURITY-01`, `03`, `04`, `05`, `06`, `09`, `10`, `13`, `14`, `15`
  - `PBT-01`..`PBT-10` (`fast-check` + Vitest, 18 Properties ครบทุก Pure Engine พร้อม Domain Generators, Shrinking และ Seed Logging)
  - `RESILIENCY-05`, `06`, `10` (`/healthz`, `/readyz`, `/metrics`, Bounded Pool, Explicit Timeouts, Graceful Shutdown)

---

## 2. ลำดับขั้นตอนการสร้างโค้ด (Execution Steps)

- [x] **Step 1 — Monorepo Root Configuration Setup**
  - สร้างไฟล์รากใน `/Users/nineteen/Project_dev/BoardSync/`: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.env.example`, `vitest.workspace.ts`
  - ตั้งค่า Root scripts: `build`, `typecheck`, `test`, `test:pbt`, `db:migrate`

- [x] **Step 2 — `packages/shared` Package Setup & Pure Domain Engines**
  - สร้าง `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`
  - สร้าง Pure Domain Modules:
    - `packages/shared/src/lexorank/index.ts` (`LexoRankEngine`: Base-62, `firstRank`, `rankAfter`, `rankBefore` Open Bounds Step-down, `rankBetween`, `DuplicateRankError`, `InvalidRankOrderError`, Entropy, `generateRebalancedRanks`)
    - `packages/shared/src/capacity/index.ts` (`CapacityOverlapEngine`: Mon–Fri working days, Leaf no-double-count filter, $C_i, C_{\text{team}}, L_i, U_i$, Cross-Project Overlap Timeline & `default_daily_hours` Overload detection)
    - `packages/shared/src/rbac/index.ts` (`PermissionCatalog`, `DEFAULT_ROLES`, `PolicyEvaluator`: Deny-by-default, Visibility containment, `canViewWorkItem`, `canPerform`, `canAssignRole` Privilege Escalation Guard)
    - `packages/shared/src/sync/index.ts` (`ReplayQueueStateMachine`: `BUFFERING`/`LIVE`/`DISCONNECTED`, Snapshot + Replay `version > snapshot.version`, Optimistic Move/Commit/Rollback)
    - `packages/shared/src/schemas/index.ts` (`DomainSchemas` Zod DTOs + HTML/XSS Sanitizer + Standardized Error Codes)
    - `packages/shared/src/index.ts` (Barrel exports)

- [x] **Step 3 — `packages/shared` Domain Generators (`PBT-07`), Example-Based Tests (`PBT-10`) & Property-Based Tests (`PBT-01..08`)**
  - สร้าง Centralized Domain Arbitraries + Seed Logger Helper (`packages/shared/tests/generators/domain-arbitraries.ts`, `packages/shared/tests/helpers/pbt-config.ts` รองรับ `100` runs Local / `250` runs CI + Seed Logging)
  - สร้าง Example-Based Unit Tests (`*.test.ts`):
    - `packages/shared/tests/lexorank.test.ts`
    - `packages/shared/tests/capacity-overlap.test.ts`
    - `packages/shared/tests/rbac-policy.test.ts`
    - `packages/shared/tests/replay-queue.test.ts`
  - สร้าง Property-Based Tests (`*.pbt.test.ts`) ครอบคลุมครบทั้ง 18 Properties:
    - `packages/shared/tests/lexorank.pbt.test.ts` (`PROP-LR-01`..`06`)
    - `packages/shared/tests/capacity-overlap.pbt.test.ts` (`PROP-CAP-01`..`05`)
    - `packages/shared/tests/rbac-policy.pbt.test.ts` (`PROP-RBAC-01`..`04`)
    - `packages/shared/tests/replay-queue.pbt.test.ts` (`PROP-SYNC-01`..`03` รวมถึง Stateful Model `fc.commands` ตาม `PBT-06`)

- [x] **Step 4 — `apps/api` Unified PostgreSQL 16 Drizzle Schema, Migrations & DB Pool**
  - สร้าง `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/vitest.config.ts`, `apps/api/drizzle.config.ts`
  - สร้าง `apps/api/src/config/env.ts` (Zod-validated Environment Loader — ไม่มี Hardcoded Secrets ตาม `SECURITY-09`, `SECURITY-12`)
  - สร้าง `apps/api/src/db/schema.ts` (Drizzle ORM ครบทั้ง 17 ตาราง + Types)
  - สร้าง `apps/api/src/db/migrations/0001_initial_schema.sql` (DDL ครบ 17 ตาราง, `COLLATE "C"` บน `rank_code`, 4 Specialized Indexes, CHECK constraints และ Seed Default System Roles + Permissions)
  - สร้าง `apps/api/src/db/migrate.ts` (Migration runner script) และ `apps/api/src/db/pool.ts` (Bounded `pg.Pool` max=20, explicit timeouts, TLS support, graceful close)
  - สร้าง `infra/postgres/init-roles.sql` (Dual DB Roles: `boardsync_migrator` & `boardsync_app` พร้อม `REVOKE UPDATE, DELETE` บน `audit_logs` และ `work_item_history`)

- [x] **Step 5 — `apps/api` Observability, Security Foundation & Append-Only Audit Service**
  - สร้าง `apps/api/src/lib/errors.ts` (`AppError` Hierarchy & Standardized Error Codes)
  - สร้าง `apps/api/src/plugins/logger.ts` (Pino Structured JSON Logger + Secret/PII Redaction ตาม `SECURITY-03`)
  - สร้าง `apps/api/src/plugins/security-headers.ts` (`@fastify/helmet` CSP/HSTS/XCTO/XFO/Referrer + CORS Allowlist ตาม `SECURITY-04`, `SECURITY-08`)
  - สร้าง `apps/api/src/plugins/error-handler.ts` (Global Fail-Closed Error Handler ตาม `SECURITY-15`)
  - สร้าง `apps/api/src/plugins/observability.ts` (Correlation ID, `/healthz`, `/readyz` Deep DB Check 2s timeout, Prometheus `/metrics` ด้วย `prom-client` ตาม `RESILIENCY-05..06`)
  - สร้าง `apps/api/src/modules/audit/audit.service.ts` (Append-only `audit_logs` writer + Async Alert Webhook Router พร้อม Timeout 3s ตาม `SECURITY-13..14`)
  - สร้าง `apps/api/src/app.ts` (Fastify App Factory ที่พร้อมให้ Unit 2–4 ลงทะเบียนโมดูลต่อได้ทันที) และ `apps/api/src/server.ts` (Graceful Shutdown)

- [x] **Step 6 — `apps/api` Foundation Unit Tests & Verification**
  - สร้าง `apps/api/tests/foundation.test.ts` (ทดสอบ `/healthz`, `/readyz` healthy/unhealthy, `/metrics`, Security Headers, Correlation ID, Global Error Handler ไม่รั่ว Stack Trace, Zod Validation Error และ Audit Alert Webhook timeout isolation)
  - ติดตั้ง Dependencies (`pnpm install`), รัน `pnpm typecheck`, `pnpm test` และ `pnpm test:pbt` เพื่อยืนยันว่าทุก Unit Test และทั้ง 18 Property-Based Tests ผ่าน 100%

- [x] **Step 7 — Unit 1 Code Summary Documentation**
  - สร้าง `aidlc-docs/construction/unit-1-shared-foundation/code/unit-1-summary.md` สรุปรายการไฟล์ที่สร้าง ผลการรัน Typecheck/Unit/PBT และการตรวจสอบ Security/PBT/Resiliency Compliance
