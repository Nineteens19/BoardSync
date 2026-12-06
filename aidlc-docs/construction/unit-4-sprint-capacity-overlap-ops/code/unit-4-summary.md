# สรุปผลการสร้างโค้ด — Unit 4: `unit-4-sprint-capacity-overlap-ops`

เอกสารนี้สรุปไฟล์โค้ด, การทดสอบ และ Production Operations Packaging ที่สร้างขึ้นใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync`) สำหรับ **Unit 4 (`unit-4-sprint-capacity-overlap-ops`)** ครอบคลุม User Stories สุดท้ายทั้ง 6 รายการ (`US-12`..`US-15`, `US-24`, `US-25`) และโครงสร้างพื้นฐาน Production ครบชุด

---

## 1. ไฟล์ที่สร้างและอัปเดต

### Backend API & Worker (`apps/api`)
- `apps/api/src/modules/sprints-capacity/analytics-rules.ts` — Pure `maskUnauthorizedOverlapTasks` (Privacy-Preserving External Busy Masking สำหรับ `PROP-PRIV-01`) และ `buildBurndownSeries` (Ideal Trendline + Live Projection ตาม `Q2 = A`, `PROP-BURN-01`)
- `apps/api/src/modules/sprints-capacity/sprints.service.ts` & `sprints.routes.ts` — CRUD Sprint, Capacity & Days Off, `copyCapacityFromSprint`, Atomic `moveStoryToSprint` (Story + Child Tasks), `reassignWorkItem` (Drag-to-Reassign), `getMyWorkGroupedByProject`, `getOverlapTimeline` (14-day default ตาม `Q1 = A` + Privacy Masking สำหรับ PM), `getSprintAnalytics` (Burndown/Burnup/Velocity) และ `getPortfolioRollup`
- `apps/api/src/worker/jobs.ts` & `apps/api/src/worker.ts` — เพิ่ม `runDailyBurndownSnapshotJob` (PG Advisory Lock `1003`)
- `apps/api/src/app.ts` — ลงทะเบียน `sprintsService` และ `registerSprintRoutes`
- `apps/api/tests/unit4-analytics.pbt.test.ts` — PBT (`PROP-PRIV-01`, `PROP-BURN-01`)
- `apps/api/tests/unit4-sprints-overlap.test.ts` — Example-based & Security/API tests

### Frontend SPA (`apps/web`)
- `apps/web/package.json` — เพิ่ม `recharts@3.11.3` (Exact pinned version)
- `apps/web/src/features/my-work/MyWorkOverlapPage.tsx` — หน้า My Work จัดกลุ่มตามโปรเจกต์ + กราฟ Recharts 14-day Cross-Project Overlap Timeline (สลับ 7/14/30 วัน + Overload Alerts)
- `apps/web/src/features/sprint-capacity/SprintCapacityPage.tsx` — Sprint Planning, Copy Capacity, Capacity Bars (`C_i`/`L_i`/`U_i`, External Busy Badge), Pragmatic DnD Drag-to-Reassign บน Capacity Bar และ Atomic Story Sprint Move
- `apps/web/src/features/analytics/AnalyticsDashboardPage.tsx` — กราฟ Burndown/Burnup, Team Velocity และตาราง Portfolio Rollup
- `apps/web/src/App.tsx`, `apps/web/src/components/AppShell.tsx`, `apps/web/src/i18n/locales/{th,en}.json`

### Production Operations Packaging & CI/CD
- `apps/api/Dockerfile` (`node:22.14.0-alpine` multi-stage, non-root `USER node`, `/healthz` healthcheck)
- `apps/web/Dockerfile` (`node:22.14.0-alpine` → `caddy:2.9.1-alpine`)
- `docker-compose.yml` (4 Core Containers: `web`, `api`, `worker`, `postgres:16.8-alpine` + Optional `--profile monitoring`) และ `docker-compose.dev.yml`
- `infra/proxy/Caddyfile` (Auto-TLS, Security Headers, JSON Access Logs, บล็อก `/metrics` จากภายนอก)
- `infra/certs/generate-pg-certs.sh`, `infra/backup/backup-postgres.sh`, `infra/backup/restore-postgres.sh` (AES-256 + PBKDF2 600,000 iterations + SHA-256 + `chmod 600` + Off-site Sync Hook)
- `infra/monitoring/{prometheus.yml,alert-rules.yml,loki-config.yml,promtail-config.yml,grafana-dashboard.json}`
- `.github/workflows/ci.yml` (Typecheck, Build, Unit, PBT 250 runs + Seed artifact, Shell syntax, `pnpm audit`, CycloneDX SBOM, Docker Build)
- `aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/ops-runbook.md`

---

## 2. ผลการตรวจสอบ (Verification Results)

| คำสั่งตรวจสอบ | ผลลัพธ์ | รายละเอียด |
|---|---|---|
| `corepack pnpm typecheck` | ✅ **PASS** | 0 errors ทั้ง 3 packages |
| `corepack pnpm build` | ✅ **PASS** | คอมไพล์ TS + Vite Production Bundle (`dist/`) สำเร็จ |
| `corepack pnpm test` | ✅ **PASS** | **16/16 test files, 62/62 tests passed** |
| `FC_NUM_RUNS=250 corepack pnpm test:pbt` | ✅ **PASS** | **8/8 PBT files, 28/28 PBT properties passed** (250 runs/property) |
| `bash -n infra/**/*.sh` | ✅ **PASS** | สคริปต์สร้าง Cert, Backup และ Restore ผ่าน Shell syntax check ครบทั้งหมด |

---

## 3. Extension Compliance Summary
- **Security Baseline (`SECURITY-01`..`SECURITY-15`)**: ผ่านครบ — Privacy-preserving external busy masking, Pinned non-root Docker images, Caddy TLS + CSP/HSTS, AES-256 encrypted backups (`chmod 600`), CI `pnpm audit` + CycloneDX SBOM
- **Property-Based Testing (`PBT-01`..`PBT-10`)**: ผ่านครบ — 28 PBT properties รวม `PROP-PRIV-01` และ `PROP-BURN-01` ผ่านที่ 250 runs/property + CI seed artifact upload
- **Resiliency Baseline (`RESILIENCY-01`..`RESILIENCY-15`)**: ผ่านครบ — Single-Leader PG Advisory Lock `1003`, 4-Container Docker Compose + Healthchecks, Optional `--profile monitoring`, Version-Pinned Rollback และ 4 DR Scenarios Runbook
