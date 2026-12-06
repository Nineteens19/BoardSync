# BoardSync — Sprint Planning & 2D Kanban Team Tracking Platform

**BoardSync** คือระบบวางแผน Sprint, จัดการภาระงานข้ามโปรเจกต์ และบอร์ด Kanban 2 มิติ (Azure DevOps Boards–inspired) ที่ออกแบบด้วยสถาปัตยกรรม TypeScript Monorepo, PostgreSQL 16 (`COLLATE "C"`), O(1) Base-62 LexoRank, Permission-Filtered Real-Time WebSocket และ Production Docker Compose 4 Containers

---

## ✨ ฟีเจอร์หลัก (Core Features — 25/25 User Stories)

- **Identity, MFA & Custom RBAC Matrix**:
  - ระบบล็อกอิน Email/Password ด้วย **Argon2id**, **TOTP MFA** (บังคับสำหรับ Admin, เปิดเสริมได้ทุกคน), Recovery Codes และ CLI Bootstrap Admin
  - แยก **Visibility Scope** (`OWN_ONLY`, `TEAM_ONLY`, `ALL_TEAMS`) ออกจาก Action Permissions 28 สิทธิ์ พร้อม Privilege Escalation Guard
  - Multi-Team & Multi-Project Membership + ระบบเชิญสมาชิกพร้อม Directory Autocomplete และ Notification Bell
- **4-Level Work Item Hierarchy & Hygiene**:
  - โครงสร้าง `EPIC` → `FEATURE` → `STORY` → `TASK` / `BUG` พร้อมกฎ **Must-Link**, Cycle Detection, Dual-Mode Bug Policy (`TASK_LEVEL` / `STORY_LEVEL`) และให้ Member แตก Task ใต้ Story เพื่อประเมินเวลาของตนเองได้
  - **4-Category Orphan & Hygiene Check**, Discussion (XSS-sanitized) และ Field-Level History แบบ Append-Only
- **2D Kanban Board & Real-Time Synchronization**:
  - บอร์ด 2 มิติ (`Columns × Custom Swimlanes` หรือ `Dynamic Grouping` ตาม Assignee / Parent Story / Priority) ด้วย `@atlaskit/pragmatic-drag-and-drop` 2-level Drop Targets + Sticky Hitbox
  - **O(1) Base-62 LexoRank** (`COLLATE "C"`, Open Bounds Step-Down, Filter-Safe Reordering) + Optimistic Locking (`version` → `409 Conflict` Rollback) + Bounded 3-Retry Rank Collision + Soft WIP Limit Warning
  - Permission-Filtered Real-Time WebSocket (`PgNotifyEventBus` via PostgreSQL `LISTEN/NOTIFY`) + **4-Step Reconnect Replay Queue**
  - Dedicated Worker Process ที่คุม Single-Leader ด้วย PostgreSQL Advisory Locks (`1001` LexoRank Rebalancer, `1002` Session/Invite Cleanup, `1003` Daily Burndown Snapshot)
- **Sprint Capacity, Personal "My Work" & Cross-Project Overlap**:
  - คำนวณ Sprint Capacity (`C_i`, `C_team`, `L_i`, `U_i`), Copy Capacity จาก Sprint ก่อน, **Drag-to-Reassign** บน Capacity Bar และ **Atomic Story + Child Tasks Sprint Move**
  - หน้า **My Work Grouped by Project** + **Cross-Project Work Overlap Timeline** (14 วัน สลับ 7/14/30 วัน) แจ้งเตือนวันที่ภาระงานเกินขีดจำกัดส่วนตัว (`default_daily_hours`) พร้อม **Privacy-Preserving External Busy Masking** สำหรับ PM
  - กราฟ Recharts **Burndown / Burnup** (Ideal + Live Projection), **Team Velocity** และ **Portfolio Rollup**
- **Bilingual UI & Modern Enterprise Theme**:
  - รองรับภาษา **ไทย (TH) / อังกฤษ (EN)** และโหมด **Light / Dark**

---

## 🏗️ สถาปัตยกรรมและโครงสร้าง Monorepo

```text
BoardSync/
├── packages/shared/        # Pure Domain Engines (LexoRank, Drop Calculator, Capacity/Overlap, RBAC, ReplayQueue, Zod)
├── apps/api/               # Fastify 5 Modular Monolith + WebSocket Gateway + Dedicated Worker + Drizzle ORM
├── apps/web/               # React 19 + Vite 6 + Tailwind CSS 4 + Zustand 5 + Pragmatic DnD + Recharts
├── infra/                  # Caddyfile (Auto-TLS), PG TLS Certs, AES-256 Backup/Restore, Optional Monitoring
├── docker-compose.yml      # 4 Core Containers (web, api, worker, postgres) + optional --profile monitoring
├── docker-compose.dev.yml  # Lightweight Local PostgreSQL 16.8 for development
└── .github/workflows/ci.yml# CI/CD (Typecheck, Build, Unit, PBT 250 runs, pnpm audit, CycloneDX SBOM, Docker)
```

---

## 🚀 การติดตั้งและรันด้วย Docker Compose (Quick Start)

### 1. เตรียม TLS Certificates สำหรับ PostgreSQL และไฟล์ `.env`
```bash
# สร้าง TLS certs สำหรับ PostgreSQL 16
./infra/certs/generate-pg-certs.sh

# คัดลอก Template แล้วใส่รหัสผ่าน / Secrets ที่สุ่มขึ้นใหม่ (ห้ามใช้ค่า default)
cp .env.example .env
chmod 600 .env
```

### 2. Build และเปิดระบบ 4 Core Containers (`web`, `api`, `worker`, `postgres`)
```bash
docker compose up -d --build
```
> **หมายเหตุ**: หากพอร์ต `80` บนเครื่องถูกใช้งานอยู่ สามารถตั้งค่า `HTTP_PORT=8080` และ `COOKIE_SECURE=false` ใน `.env` เพื่อเข้าผ่าน `http://localhost:8080` ได้ทันที (บน Production HTTPS ให้ใช้ `COOKIE_SECURE=true` และ `SITE_ADDRESS=boardsync.yourdomain.com`)

### 3. รัน Database Migration และสร้าง Admin คนแรก
```bash
# รัน SQL Schema Migration (17 ตาราง + COLLATE "C" + 4 Indexes + Default System Roles)
docker compose exec api node apps/api/dist/db/migrate.js

# สร้างบัญชี Admin คนแรก (บังคับตั้งค่า TOTP MFA เมื่อเข้าสู่ระบบครั้งแรก)
docker compose exec \
  -e BOOTSTRAP_ADMIN_EMAIL=admin@boardsync.local \
  -e BOOTSTRAP_ADMIN_PASSWORD='ChangeMe!Strong#2026' \
  -e BOOTSTRAP_ADMIN_NAME='System Admin' \
  api node apps/api/dist/db/bootstrap-admin.js
```

### 4. (ทางเลือก) เปิด Monitoring Stack (Prometheus + Grafana + Loki + Promtail)
```bash
docker compose --profile monitoring up -d
```

---

## 🧪 การพัฒนาและทดสอบ (Local Development & Verification)

> ระบบใช้ `corepack pnpm` (`pnpm@10.6.5`) และ Node.js `>= 22.0.0`

```bash
# ติดตั้ง Dependencies
corepack pnpm install --frozen-lockfile

# Typecheck & Production Build ทุก Package
corepack pnpm typecheck
corepack pnpm build

# รัน Example-Based Unit, Integration & Security Tests (34 tests)
corepack pnpm test:unit

# รัน Property-Based Tests ด้วย fast-check ที่ 250 runs/property (28 properties)
FC_NUM_RUNS=250 corepack pnpm test:pbt

# ตรวจสอบช่องโหว่ Dependency Security Audit (0 vulnerabilities)
corepack pnpm audit --audit-level=high
```

---

## 📚 เอกสารประกอบระบบ (AI-DLC Documentation)
- สรุปการ Build & Test: [`aidlc-docs/construction/build-and-test/build-and-test-summary.md`](aidlc-docs/construction/build-and-test/build-and-test-summary.md)
- คู่มือปฏิบัติการ, Backup/Restore เข้ารหัส AES-256 และ IR/COE Runbook: [`aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/ops-runbook.md`](aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/ops-runbook.md)
- คู่มือการทดสอบความปลอดภัย: [`aidlc-docs/construction/build-and-test/security-test-instructions.md`](aidlc-docs/construction/build-and-test/security-test-instructions.md)
