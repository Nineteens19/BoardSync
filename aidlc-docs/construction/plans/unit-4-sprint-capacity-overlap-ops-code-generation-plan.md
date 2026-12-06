# แผนการสร้างโค้ด — Unit 4: `unit-4-sprint-capacity-overlap-ops` (Code Generation Plan)

เอกสารนี้เป็น Single Source of Truth สำหรับการสร้างโค้ด Backend, Worker, Frontend และ Production Ops / CI/CD Packaging ของ **Unit 4 (`unit-4-sprint-capacity-overlap-ops`)** ใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync`)

---

## 1. บริบทและขอบเขตของ Unit 4
- **Workspace Root**: `/Users/nineteen/Project_dev/BoardSync`
- **Upstream Dependencies**: Unit 1 (`CapacityOverlapEngine`, Unified PostgreSQL 16 Schema, `AuditService`), Unit 2 (`AuthService`, `RbacService`, `AppShell`), Unit 3 (`WorkItemsService`, `RealtimeEventBus`, Dedicated `worker.ts`)
- **User Stories Traceability (6 Stories + Ops Packaging)**:
  - [x] `US-12`: สร้าง/จัดการ Sprint Iteration, วันหยุดทีม (`team_days_off`) และวันลาส่วนตัว (`member_days_off`)
  - [x] `US-13`: คำนวณ Sprint Capacity (`C_i`, `C_team`, `L_i`, `U_i`, Over-capacity >100%) และ Copy Capacity จาก Sprint ก่อน
  - [x] `US-14`: Drag-to-Reassign งานบน Capacity Bar และ Atomic Story + Child Tasks Sprint Move
  - [x] `US-15`: กราฟ Sprint Burndown/Burnup (Ideal + Live Projection), Team Velocity, Portfolio Rollup และ Daily Burndown Snapshot Worker (Lock `1003`)
  - [x] `US-24`: หน้า Personal "My Work" จัดกลุ่มตามโปรเจกต์พร้อมลิงก์ตรงไปแต่ละบอร์ด
  - [x] `US-25`: Cross-Project Work Overlap Timeline (ค่าเริ่มต้น 14 วัน สลับ 7/14/30 วัน), Overload Detection และ Privacy-Preserving External Busy Indicator สำหรับ PM

---

## 2. ลำดับขั้นตอนการสร้างโค้ด (Execution Steps)

- [x] **Step 1 — Backend Pure Rules (`analytics-rules.ts`: Privacy Masker & Ideal Burndown Engine)**
  - สร้าง `apps/api/src/modules/sprints-capacity/analytics-rules.ts` (`maskUnauthorizedOverlapTasks` รองรับ `PROP-PRIV-01`, `buildBurndownSeries` รองรับ `Q2 = A` และ `PROP-BURN-01`)

- [x] **Step 2 — Backend `sprints-capacity` Module (Sprints, Capacity, Copy Capacity, Atomic Move, My Work, Overlap Timeline & Analytics)**
  - สร้าง `apps/api/src/modules/sprints-capacity/sprints.service.ts` (CRUD Sprint, Upsert Capacity & Days Off, `copyCapacityFromSprint`, Atomic `moveStoryToSprint`, `reassignWorkItem`, `getMyWorkGroupedByProject`, `getOverlapTimeline` ทั้งส่วนตัวและแบบ Privacy-Masked สำหรับ PM, `getSprintAnalytics`, `getPortfolioRollup`)
  - สร้าง `apps/api/src/modules/sprints-capacity/sprints.routes.ts` (`/api/v1/projects/:projectId/sprints*`, `/api/v1/sprints/:id/capacity*`, `/api/v1/work-items/:id/{move-sprint,reassign}`, `/api/v1/my-work*`, `/api/v1/users/:userId/overlap-timeline`, `/api/v1/projects/:projectId/analytics/*`, `/api/v1/analytics/portfolio`)
  - ลงทะเบียน `sprintsService` และ `registerSprintRoutes` ใน `apps/api/src/app.ts`

- [x] **Step 3 — Daily Burndown Snapshot Worker Job (PG Advisory Lock `1003`)**
  - เพิ่ม `runDailyBurndownSnapshotJob` (Lock `1003`) ใน `apps/api/src/worker/jobs.ts` และตั้งเวลาทำงานใน `apps/api/src/worker.ts`

- [x] **Step 4 — Unit 4 PBT (`PROP-PRIV-01`, `PROP-BURN-01`) & API/Security Tests**
  - สร้าง `apps/api/tests/unit4-analytics.pbt.test.ts` (`PROP-PRIV-01` Privacy Masking Invariant + Conservation, `PROP-BURN-01` Ideal Burndown Monotonicity & Boundary)
  - สร้าง `apps/api/tests/unit4-sprints-overlap.test.ts` (Example-based & Fastify inject tests: Privacy Masking ตรวจว่าไม่หลุดชื่อโปรเจกต์ลับให้ PM, Atomic Story+Tasks Move, Reassign RBAC 403, Burndown Live Projection, Worker Lock `1003` Skip)

- [x] **Step 5 — Frontend `apps/web`: `MyWorkOverlapPage`, `SprintCapacityPage` (Drag-to-Reassign) & `AnalyticsDashboardPage` (Recharts)**
  - เพิ่ม `recharts` (Exact pinned version) ใน `apps/web/package.json`
  - สร้าง `apps/web/src/features/my-work/MyWorkOverlapPage.tsx` (My Work Grouped by Project + Recharts 14-day Cross-Project Overlap BarChart + 7/14/30 toggle + Overload Alerts)
  - สร้าง `apps/web/src/features/sprint-capacity/SprintCapacityPage.tsx` (Sprint CRUD, Copy Capacity, Capacity Bars `C_i`/`L_i`/`U_i` + External Busy Badge, Pragmatic DnD Drag-to-Reassign บน Capacity Bar, Atomic Story+Tasks Sprint Move)
  - สร้าง `apps/web/src/features/analytics/AnalyticsDashboardPage.tsx` (Recharts Burndown/Burnup, Velocity BarChart, Portfolio Rollup Table)
  - อัปเดต `App.tsx`, `AppShell.tsx`, `th.json`, `en.json` พร้อม `data-testid` ครบทุกจุด

- [x] **Step 6 — Production Operations Packaging (Docker Compose 4 Containers, Caddy TLS, AES-256 Backup/Restore, Optional Monitoring & GitHub Actions CI/CD)**
  - สร้าง Pinned Non-root `apps/api/Dockerfile` (`node:22.14.0-alpine`), `apps/web/Dockerfile` (`node:22.14.0-alpine` → `caddy:2.9.1-alpine`)
  - สร้าง `docker-compose.yml` (4 core containers: `web`, `api`, `worker`, `postgres:16.8-alpine` + Optional `--profile monitoring` Prometheus/Grafana/Loki/Promtail) และ `docker-compose.dev.yml`
  - สร้าง `infra/proxy/Caddyfile`, `infra/certs/generate-pg-certs.sh`, `infra/backup/backup-postgres.sh`, `infra/backup/restore-postgres.sh` (AES-256 encrypted + `chmod 600`), `infra/monitoring/{prometheus.yml,alert-rules.yml,loki-config.yml,promtail-config.yml,grafana-dashboard.json}`
  - สร้าง `.github/workflows/ci.yml` (Typecheck, Unit, PBT 250 runs + seed artifact, `pnpm audit`, CycloneDX SBOM, Docker Build) และอัปเดตเอกสาร Runbook (`aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/ops-runbook.md`)

- [x] **Step 7 — Full Verification (`install`, `typecheck`, `build`, `test`, `test:pbt`, `bash -n`) & Unit 4 Code Summary**
  - รัน `corepack pnpm install`, `corepack pnpm typecheck`, `corepack pnpm build`, `corepack pnpm test`, `FC_NUM_RUNS=250 corepack pnpm test:pbt` และตรวจ Shell syntax (`bash -n`) ของสคริปต์ทั้งหมดใน `infra/`
  - สร้าง `aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/code/unit-4-summary.md`
