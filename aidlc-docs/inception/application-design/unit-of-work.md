# หน่วยการทำงานและกลยุทธ์โครงสร้างโค้ด — BoardSync (Units of Work)

เอกสารนี้นิยาม **4 Domain-Driven Units of Work** สำหรับระยะ **CONSTRUCTION PHASE** พร้อมกลยุทธ์การจัดวางโครงสร้างโค้ดแบบ **Greenfield Monorepo TypeScript (pnpm workspaces)** และ **4 Docker Containers**

---

## 1. รายละเอียดทั้ง 4 Units of Work

### Unit 1: `unit-1-shared-foundation` (แกน Pure Domain, Database Schema & Observability Foundation)
- **ขอบเขตและบทบาท**: วางรากฐานของ Monorepo ทั้งหมด พัฒนาไลบรารีอัลกอริทึม Pure Domain ใน `packages/shared` พร้อมชุดทดสอบ **Property-Based Testing (`fast-check`)** และวาง Unified PostgreSQL Schema/Migrations + Observability/Audit Foundation ใน `apps/api`
- **องค์ประกอบที่รับผิดชอบ**:
  - Monorepo scaffold (`pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint/Prettier, Vitest + `fast-check`)
  - `packages/shared`:
    - `LexoRankEngine` (Base-62, Open Bounds Step-down, `DuplicateRankError`, Entropy, Rebalance generator)
    - `CapacityOverlapEngine` ($C_i, C_{\text{team}}, L_i, U_i$, Leaf-level no-double-count, Cross-Project Overlap Timeline)
    - `PolicyEvaluator` & `PermissionCatalog` (Deny-by-default, Visibility Scope, Privilege Escalation Guard)
    - `ReplayQueueStateMachine` (Optimistic UI/Rollback + 4-step WebSocket Replay Queue)
    - `DomainSchemas` (Zod DTOs และ Validation Constants)
  - `apps/api/src/db/`: Unified Drizzle ORM Schema + SQL Migrations ครบทุกตาราง (6 ตารางหลักจากพิมพ์เขียว + ตาราง Users/Sessions/MFA, Teams, Projects, Project Invitations, Custom Roles/Permissions, Discussions, Team Days Off, Daily Burndown Snapshots, Append-only `audit_logs` & `work_item_history`) พร้อม `COLLATE "C"` บน `rank_code` และ 3 ดรรชนีประสิทธิภาพ
  - `apps/api` Foundation: Fastify Bootstrap, Pino Structured Logger + PII Redaction (`SECURITY-03`), Global Fail-Safe Error Handler (`SECURITY-15`), `/healthz`, `/readyz`, `/metrics` (`RESILIENCY-05..06`), `AuditService` (Append-only)
- **Workload Criticality**: Critical

---

### Unit 2: `unit-2-identity-projects-rbac` (ระบบยืนยันตัวตน, Custom RBAC, ทีม, เปิด Project & Invite)
- **ขอบเขตและบทบาท**: พัฒนาระบบ Identity, Security Guard Pipeline, การบริหารจัดการผู้ใช้/ทีม/Custom Role Matrix และเวิร์กโฟลว์เปิด Project + เชิญสมาชิก ทั้งฝั่ง Backend (`apps/api`) และ Frontend (`apps/web`)
- **องค์ประกอบที่รับผิดชอบ**:
  - **Backend (`apps/api/src/modules/`)**:
    - `auth`: Email/Password Login (Argon2id + Breached Password Check), TOTP MFA Setup/Verify (บังคับ Admin / เลือกได้สำหรับผู้ใช้ทั่วไป), Server-side Sessions (`Secure`/`HttpOnly`/`SameSite` Cookie), Brute-force Lockout & Rate Limiting
    - `rbac`: CRUD Custom Roles & Permission Matrix, `requirePermission()` / `assertVisibility()` Middleware, Privilege Escalation Guard
    - `projects`: Admin User Management, Multi-Team Management, เปิด Project ใหม่ (`project.create`), ส่ง/ตอบรับ/ปฏิเสธ/ยกเลิกคำเชิญสมาชิกเข้า Project (`project.invite_member`) พร้อม Role แยกตามโปรเจกต์
  - **Frontend (`apps/web`)**:
    - AppShell, React Router, `react-i18next` Bilingual Switcher (`th`/`en`), Login & TOTP MFA Flow
    - หน้า Admin จัดการผู้ใช้ ทีม และ Custom Role Permission Matrix + Audit Log Viewer
    - หน้าเปิด Project ใหม่ (PM), หน้าจัดการสมาชิกและส่งคำเชิญ, Notification Bell สำหรับตอบรับ/ปฏิเสธคำเชิญเข้า Project
- **User Stories ที่รับผิดชอบ**: `US-01`, `US-02`, `US-03`, `US-04`, `US-05`, `US-06`, `US-07`, `US-23`
- **Workload Criticality**: Critical

---

### Unit 3: `unit-3-workitems-kanban-realtime` (Work Item 4 ระดับ, บอร์ด Kanban 2 มิติ, Worker Rebalancer & Real-Time Sync)
- **ขอบเขตและบทบาท**: พัฒนาระบบจัดการงาน 4 ระดับ, บอร์ด Kanban 2 มิติแบบ Pragmatic DnD + Filter-safe LexoRank, Background Rebalancer Worker และ Real-Time WebSocket Sync + Replay Queue
- **องค์ประกอบที่รับผิดชอบ**:
  - **Backend (`apps/api/src/modules/`)**:
    - `work-items`: CRUD 4 ระดับ (`EPIC`→`FEATURE`→`STORY`→`TASK`/`BUG`), กฎ Must-Link, Dual-Mode Bug Policy (`TASK_LEVEL`/`STORY_LEVEL`) + Leaf-Level validation, Orphan Check API, Discussion (XSS-sanitized) และ History
    - `board-lexorank`: ตั้งค่า Columns (Soft WIP Limit) & Custom Swimlanes, Board Snapshot (`COLLATE "C"`), `PATCH /work-items/:id/move` แบบ O(1) พร้อม Optimistic Locking (`version`) และ Rank Collision Retry
    - `realtime`: Authenticated `WSS /ws/v1/boards`, `PgNotifyEventBus` (`LISTEN/NOTIFY`), Permission-filtered Event Dispatch (`SECURITY-08`)
  - **Dedicated Worker (`apps/api/src/worker/`)**:
    - `LexoRankRebalancerJob` (PG Advisory Lock ตรวจ `minorLength > 24` และ Rebalance คอลัมน์ใน Transaction เดียว)
    - `SessionInviteCleanupJob` (ล้าง Session & คำเชิญหมดอายุ)
  - **Frontend (`apps/web`)**:
    - Backlog 4 ระดับ (Tree View), Work Item Detail Drawer (แตก Task ประเมินเวลาตนเอง, Discussion, History), หน้า Orphan Check
    - `KanbanBoard2DView`: `@atlaskit/pragmatic-drag-and-drop` 2-level Drop Targets + Sticky Hitbox (`top`/`bottom`), 4 กรณี `monitorForElements`, Soft WIP Warning, View Switcher (My Work / Team / By Member), Dual Swimlane Mode (Custom & Dynamic Grouping), Optimistic UI + 409 Rollback
    - `RealtimeSyncClient`: Initial Dual-Fetch + 4-Step Reconnect Replay Queue + Reconnecting Indicator
- **User Stories ที่รับผิดชอบ**: `US-08`, `US-09`, `US-10`, `US-11`, `US-16`, `US-17`, `US-18`, `US-19`, `US-20`, `US-21`, `US-22`
- **Workload Criticality**: Critical / High

---

### Unit 4: `unit-4-sprint-capacity-overlap-ops` (Sprint Capacity, My Work & Cross-Project Overlap, Analytics & Self-Hosted Infra/CI)
- **ขอบเขตและบทบาท**: พัฒนาระบบวางแผน Sprint Capacity, หน้าจอ **My Work แยกตาม Project + Cross-Project Overlap Timeline**, กราฟ Burndown/Burnup/Velocity/Rollup, Daily Burndown Worker, Docker Compose 4 Containers, Encrypted Backup และ GitHub Actions CI/CD
- **องค์ประกอบที่รับผิดชอบ**:
  - **Backend & Worker (`apps/api`)**:
    - `sprints-capacity`: CRUD Sprints, Member Capacities (Multi-activity & Cross-team), Team/Member Days Off, Copy Capacity from Previous Sprint, Reassign Task via Capacity Bar, Atomic Story+Tasks Sprint Move, `GET /me/work` (จัดกลุ่มตาม Project), `GET /me/overlap-timeline` (Cross-Project Overlap + Privacy-preserving External Busy Flag สำหรับ PM), Sprint Analytics (Burndown/Burnup/Velocity) และ Cross-Team Portfolio Rollup
    - `BurndownSnapshotJob` ใน Worker Container (PG Advisory Lock)
  - **Frontend (`apps/web`)**:
    - `MyWorkOverlapView`: หน้าจอส่วนตัวแยกกลุ่มตาม Project + แท็บ Overlap Timeline / Workload Calendar ไฮไลต์วันงานซ้อนทับและภาระชั่วโมงรวมเกินกำลัง
    - `SprintPlanningCapacityView`: หน้าตั้งค่า Capacity/Days Off, ปุ่ม Copy Capacity, Capacity Bars (Over-capacity แดง + Drop Target โอนย้ายงาน), Planning Pane ย้าย Story ข้าม Sprint
    - `AnalyticsRollupView`: กราฟ Recharts (Burndown, Burnup, Velocity) และหน้า Cross-Team Portfolio Rollup
  - **Infrastructure, Resiliency & CI/CD (`infra/`, `docker-compose.yml`, `.github/workflows/`)**:
    - Pinned Dockerfiles (`apps/api/Dockerfile`, `apps/web/Dockerfile`)
    - `docker-compose.yml` 4 Containers (`proxy`, `api`, `worker`, `postgres` บน Isolated Private Network)
    - Reverse Proxy Config (`infra/proxy/`: TLS 1.2+, HTTP Security Headers, Structured Access Logs)
    - Automated Encrypted PostgreSQL Backup & Restore Scripts (`infra/backup/`) + Recovery/Rollback & IR/COE Runbooks
    - Monitoring Dashboard Template (`infra/monitoring/`)
    - GitHub Actions CI/CD (`.github/workflows/ci.yml`: Lint, Typecheck, Unit, PBT + Seed Logging, `npm audit`/Trivy, SBOM, Pinned Docker Build)
- **User Stories ที่รับผิดชอบ**: `US-12`, `US-13`, `US-14`, `US-15`, `US-24`, `US-25`
- **Workload Criticality**: High / Operational Foundation

---

## 2. กลยุทธ์การจัดโครงสร้างโค้ด (Greenfield Monorepo Code Organization Strategy)

```text
/Users/nineteen/Project_dev/BoardSync/      # Application Code Root (NEVER inside aidlc-docs/)
├── package.json                            # Root workspace scripts (build, test, test:pbt, lint, typecheck)
├── pnpm-workspace.yaml                     # Workspaces: packages/*, apps/*
├── tsconfig.base.json
├── docker-compose.yml                      # 4 containers: proxy, api, worker, postgres
├── .env.example                            # Template (NO real secrets / NO default credentials)
├── .github/
│   └── workflows/
│       └── ci.yml                          # Git-ready CI/CD (Lint, Test, PBT, Audit, SBOM, Docker)
├── packages/
│   └── shared/                             # [Unit 1] Pure Domain + Zod Schemas + fast-check PBT
│       ├── src/
│       │   ├── lexorank/
│       │   ├── capacity/
│       │   ├── rbac/
│       │   ├── sync/
│       │   └── schemas/
│       └── tests/                          # Unit + PBT (*.pbt.test.ts)
├── apps/
│   ├── api/                                # [Units 1-4] Fastify Modular Monolith + Worker + Drizzle DB
│   │   ├── Dockerfile                      # Multi-stage Pinned Node LTS (runs api or worker)
│   │   ├── src/
│   │   │   ├── db/                         # Unified Drizzle schema & SQL migrations (COLLATE "C", 3 indexes)
│   │   │   ├── plugins/                    # Pino logger, Security headers, Error handler, Health/Metrics
│   │   │   ├── modules/
│   │   │   │   ├── auth/                   # [Unit 2]
│   │   │   │   ├── rbac/                   # [Unit 2]
│   │   │   │   ├── projects/               # [Unit 2]
│   │   │   │   ├── work-items/             # [Unit 3]
│   │   │   │   ├── board-lexorank/         # [Unit 3]
│   │   │   │   ├── realtime/               # [Unit 3]
│   │   │   │   ├── sprints-capacity/       # [Unit 4]
│   │   │   │   └── audit/                  # [Unit 1]
│   │   │   ├── worker/                     # [Units 3-4] Rebalancer, Burndown Snapshot, Cleanup
│   │   │   ├── server.ts
│   │   │   └── worker.ts
│   │   └── tests/                          # Unit + Integration + Security + PBT
│   └── web/                                # [Units 2-4] React 19 + Vite + Tailwind + Zustand + Pragmatic DnD
│       ├── Dockerfile                      # Multi-stage Pinned Node build -> Pinned Nginx proxy/static
│       └── src/
│           ├── i18n/                       # Bilingual TH / EN dictionaries
│           ├── stores/                     # Zustand stores (auth, board, myWork, sprint)
│           ├── lib/                        # API client, RealtimeSyncClient
│           └── features/
│               ├── auth/                   # [Unit 2]
│               ├── admin-rbac/             # [Unit 2]
│               ├── projects/               # [Unit 2]
│               ├── backlog/                # [Unit 3]
│               ├── board/                  # [Unit 3]
│               ├── my-work/                # [Unit 4]
│               ├── sprint-capacity/        # [Unit 4]
│               └── analytics/              # [Unit 4]
├── infra/                                  # [Unit 4]
│   ├── proxy/                              # Nginx/Caddy TLS + Security Headers + Access Logging
│   ├── backup/                             # Automated Encrypted PostgreSQL Backup/Restore scripts
│   └── monitoring/                         # Prometheus scrape & Grafana dashboard JSON
└── aidlc-docs/                             # Documentation Only
```
