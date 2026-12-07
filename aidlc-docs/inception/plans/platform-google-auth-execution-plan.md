# Execution Plan — BoardSync Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

## Detailed Analysis Summary

### Transformation Scope (Brownfield)
- **Transformation Type**: **Architectural Expansion (System-wide Brownfield Enhancement)**
- **Primary Changes**:
  - ขยายฐานข้อมูล PostgreSQL จาก Single-Tenant เป็น **Multi-Tenant Organization Platform** (`organizations`, `organization_members`, `organization_invitations`, `user_oauth_identities`, `organization_id` บนตารางหลัก + `user_sessions.active_organization_id`) พร้อม Backward-Compatible Migration สู่ `Default Organization`
  - ยกระดับ RBAC เป็น **2-Tier Admin Hierarchy** (`Platform Super Admin` + `Organization Admin`) และเพิ่ม **Strict Tenant Isolation Guard** ในทุก Service, Route, WebSocket Room, `My Work` และ `PM Workload Radar`
  - เพิ่ม **Google / Gmail OAuth 2.0 / OIDC Authorization Code + PKCE** พร้อม Auto-Link, Invite Provisioning, Org Domain Allowlist Auto-Join, TOTP MFA Enforcement และ Profile Link/Unlink/Set-Password
- **Related Components**: `packages/shared`, `apps/api` (DB/Migrations/Auth/RBAC/Teams/Projects/Boards/WorkItems/Sprints/Admin/Audit/WS), `apps/web` (AppShell/Org Switcher/Platform Console/Org Settings/Login/Security Settings/i18n), `docker-compose.yml`, `.env.example`

### Change Impact Assessment
- **User-facing changes**: **Yes** — Organization Switcher บน Sidebar, หน้า Platform Organizations Console (`/platform/organizations`), หน้า Org Settings & Google Domains, ปุ่ม Google Login บนหน้า Login, การ์ดเชื่อม/ยกเลิกเชื่อม Google และตั้งรหัสผ่านสำรองใน `/settings/security` (2 ภาษา TH/EN)
- **Structural changes**: **Yes** — เพิ่ม Tenant Context (`activeOrganizationId`) ใน Auth Guard & Session Layer และแยก `OrganizationsService` / `GoogleOAuthService`
- **Data model changes**: **Yes** — Additive SQL Migration สร้าง 4 ตารางใหม่และเพิ่ม `organization_id` พร้อม Foreign Keys, Indexes และ Idempotent Backfill
- **API changes**: **Yes** — เพิ่ม `/api/v1/platform/organizations/*`, `/api/v1/organizations/*`, `/api/v1/auth/providers`, `/api/v1/auth/google/*`, `/api/v1/auth/set-password` และจำกัดขอบเขตเดิมทั้งหมดตาม `activeOrganizationId`
- **NFR impact**: **Yes** — Security (`SECURITY-01..15`), Property-Based Testing (`PBT-01..10`), Resiliency (`RESILIENCY-04`, `RESILIENCY-10` Timeout/Retry/JWKS Cache/Graceful Degradation)

### Component Relationships (Brownfield)
- **Shared Component (`packages/shared`)**: **Major** (Critical — Update First) — เพิ่ม Platform/Org permission keys, Organization & OAuth Zod schemas, 2-tier `PolicyEvaluator` helpers
- **Backend Core (`apps/api`)**: **Major** (Critical — Update Second) — SQL Migrations, `OrganizationsService`, `GoogleOAuthService`, `AuthService`, Tenant Guard across all modules & WebSocket gateway, Unit/Integration/PBT tests
- **Frontend SPA (`apps/web`)**: **Major** (Important — Update Third) — Auth/Org stores, Org Switcher, Platform Organizations Page, Org Settings, Login Google Button, Security Settings Link/Unlink, `th.json`/`en.json`
- **Infra / Config (`docker-compose.yml`, `.env.example`, Docs)**: **Configuration-only** (Important — Update Fourth) — Google OAuth env vars + Google Cloud Console Setup Guide

### Risk Assessment
- **Risk Level**: **High** (System-wide tenant isolation + authentication protocol + live PostgreSQL schema migration)
- **Rollback Complexity**: **Moderate** (Additive SQL migration + pre-migration `backup-db.sh` snapshot + version-pinned Docker image rollback)
- **Testing Complexity**: **Complex** (Cross-tenant IDOR negative tests, OAuth PKCE/state/JWKS security tests, PBT invariants, backward-compatibility regression against existing 65 tests)

---

## Workflow Visualization

### Mermaid Diagram
```mermaid
flowchart TD
    Start(["User Request"])

    subgraph INCEPTION["INCEPTION PHASE"]
        WD["Workspace Detection<br/>COMPLETED"]
        RE["Reverse Engineering<br/>SKIP"]
        RA["Requirements Analysis<br/>COMPLETED"]
        US["User Stories<br/>COMPLETED"]
        WP["Workflow Planning<br/>COMPLETED"]
        AD["Application Design<br/>EXECUTE"]
        UG["Units Generation<br/>EXECUTE"]
    end

    subgraph CONSTRUCTION["CONSTRUCTION PHASE"]
        FD["Functional Design<br/>EXECUTE (Per Unit)"]
        NFRA["NFR Requirements<br/>SKIP"]
        NFRD["NFR Design<br/>SKIP"]
        ID["Infrastructure Design<br/>SKIP"]
        CG["Code Generation<br/>EXECUTE (Per Unit)"]
        BT["Build and Test<br/>EXECUTE"]
    end

    subgraph OPERATIONS["OPERATIONS PHASE"]
        OPS["Operations<br/>PLACEHOLDER"]
    end

    Start --> WD
    WD -.-> RE
    WD --> RA
    RA --> US
    US --> WP
    WP --> AD
    AD --> UG
    UG --> FD
    FD -.-> NFRA
    NFRA -.-> NFRD
    NFRD -.-> ID
    FD --> CG
    CG -.->|Next Unit| FD
    CG --> BT
    BT -.-> OPS
    BT --> End(["Complete"])

    style WD fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RA fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style US fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style WP fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style CG fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style BT fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style AD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style UG fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style FD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style RE fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style NFRA fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style NFRD fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style ID fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style OPS fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style INCEPTION fill:#BBDEFB,stroke:#1565C0,stroke-width:3px,color:#000
    style CONSTRUCTION fill:#C8E6C9,stroke:#2E7D32,stroke-width:3px,color:#000
    style OPERATIONS fill:#FFF59D,stroke:#F57F17,stroke-width:3px,color:#000
    style Start fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000
    style End fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000

    linkStyle default stroke:#333,stroke-width:2px
```

### Text Alternative
```text
Phase 1: INCEPTION
- Workspace Detection: COMPLETED
- Reverse Engineering: SKIP (existing BoardSync AI-DLC architecture artifacts are current)
- Requirements Analysis: COMPLETED
- User Stories: COMPLETED (12 Stories: US-26..US-37)
- Workflow Planning: COMPLETED
- Application Design: EXECUTE
- Units Generation: EXECUTE (Unit 5: Multi-Tenant Platform, Unit 6: Google OAuth & Account Security)

Phase 2: CONSTRUCTION
- Functional Design (Per Unit): EXECUTE (DB schemas, business rules, Security & PBT-01 properties)
- NFR Requirements: SKIP (covered in Requirements & v1.0.0 baseline)
- NFR Design: SKIP (Security & Resiliency patterns embedded in Functional Design)
- Infrastructure Design: SKIP (Docker Compose + PostgreSQL + Caddy topology unchanged)
- Code Generation (Per Unit): EXECUTE (Planning + Generation for Unit 5 then Unit 6)
- Build and Test: EXECUTE (typecheck, build, unit/integration/PBT @ 250 runs, pnpm audit, Docker deploy)

Phase 3: OPERATIONS
- Operations: PLACEHOLDER
```

---

## Phases to Execute

### 🔵 INCEPTION PHASE
- [x] Workspace Detection (COMPLETED)
- [x] Reverse Engineering (SKIPPED — existing AI-DLC architecture & Unit 2 identity artifacts are current)
- [x] Requirements Analysis (COMPLETED — `platform-google-auth-requirements.md`)
- [x] User Stories (COMPLETED — `platform-google-auth-personas.md`, `platform-google-auth-stories.md`)
- [x] Workflow Planning (COMPLETED — `platform-google-auth-execution-plan.md`)
- [ ] Application Design — **EXECUTE**
  - **Rationale**: มี Service ใหม่ (`OrganizationsService`, `GoogleOAuthService`), 2-tier RBAC, Tenant Guard ครอบคลุม 8 โมดูลเดิม และ Frontend Org Switcher / Platform Console
- [ ] Units Generation — **EXECUTE**
  - **Rationale**: แยกงานเป็น 2 Units ที่มีลำดับการพึ่งพาชัดเจน (**Unit 5: Multi-Tenant Platform** ก่อน → **Unit 6: Google OAuth & Account Security**) เพื่อให้ตรวจสอบ Tenant Isolation และ Migration ก่อนต่อยอด Google OAuth

### 🟢 CONSTRUCTION PHASE
- [ ] Functional Design — **EXECUTE (Per Unit)**
  - **Rationale**: จำเป็นสำหรับออกแบบ Schema/Migration, กฎ Tenant Isolation, OAuth PKCE/JWKS State Machine และระบุ Testable Properties (`PBT-01`)
- [ ] NFR Requirements — **SKIP**
  - **Rationale**: Tech stack (`Vitest` + `fast-check`, Fastify, Drizzle, PostgreSQL) และ NFR ทั้ง 3 Extensions ถูกกำหนดชัดเจนแล้วใน v1.0.0 และ `platform-google-auth-requirements.md`
- [ ] NFR Design — **SKIP**
  - **Rationale**: รูปแบบ Security (`SECURITY-01..15`) และ Resiliency (`RESILIENCY-10` Timeout/Retry/JWKS Cache/Graceful Degradation) จะออกแบบรวมไว้โดยตรงใน Functional Design ของแต่ละ Unit
- [ ] Infrastructure Design — **SKIP**
  - **Rationale**: ใช้ Docker Compose + PostgreSQL 16 + Caddy เดิม เพียงเพิ่มตัวแปร env ของ Google OAuth ใน `.env.example` และ `docker-compose.yml`
- [ ] Code Generation — **EXECUTE (ALWAYS, Per Unit)**
  - **Rationale**: วางแผนและสร้างโค้ด, SQL migrations, UI 2 ภาษา, และชุดทดสอบ Unit/Integration/PBT สำหรับ Unit 5 และ Unit 6
- [ ] Build and Test — **EXECUTE (ALWAYS)**
  - **Rationale**: ยืนยัน `typecheck`, `build`, Test Suite ทั้งหมด + PBT (`FC_NUM_RUNS=250`), `pnpm audit`, Migration บน PostgreSQL และ Docker Compose Live Health Check

### 🟡 OPERATIONS PHASE
- [ ] Operations — **PLACEHOLDER**
  - **Rationale**: คงเป็น placeholder ตามโครงสร้าง AI-DLC (จัดทำคู่มือ Google Cloud Console Setup และ Migration Runbook ใน Construction Phase)

---

## Module Update Strategy & Package Change Sequence (Brownfield)
- **Update Approach**: **Sequential by Dependency Layer (`shared` → `api` → `web` → `infra`)** ภายในแต่ละ Unit (Unit 5 → Unit 6)
- **Package Change Sequence**:
  1. `packages/shared` — ขยาย Permission Keys, Organization/OAuth DTO & Zod schemas, 2-tier `PolicyEvaluator` (`Must-Update-First`)
  2. `apps/api` — Additive SQL Migration + Backfill, `OrganizationsService` & Tenant Guards (Unit 5), `GoogleOAuthService` & Auth/Profile endpoints (Unit 6), Unit + Integration + PBT tests
  3. `apps/web` — Auth/Org Store + Org Switcher + Platform Console + Org Settings (Unit 5), Login Google Button + Security Settings Link/Unlink/Set-Password (Unit 6), `th.json`/`en.json`
  4. `docker-compose.yml` & `.env.example` & Setup Guide — เพิ่มตัวแปร `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` และคู่มือ Google Cloud Console

---

## Success Criteria
- **Primary Goal**: เปลี่ยน BoardSync เป็น **Multi-Tenant Organization Platform** ที่มี 2-Tier Admin (`Platform Super Admin` + `Org Admin`) และ **Google / Gmail OAuth 2.0 + PKCE Login** โดยข้อมูลเดิมในระบบไม่สูญหาย
- **Key Deliverables**:
  - Unit 5 (Multi-Tenant Organization Platform + Strict Isolation + Org Switcher + Platform Console + Backward-Compatible Migration)
  - Unit 6 (Google OAuth 2.0/OIDC PKCE + Auto-Link + Invite/Domain Auto-Join + TOTP MFA + Security Settings + Setup Guide)
- **Quality Gates**:
  - `corepack pnpm typecheck` & `corepack pnpm build` = 0 errors
  - ผ่าน Unit + Integration + PBT (`FC_NUM_RUNS=250`) ทั้งของเดิม (65 tests) และของใหม่ 100%
  - Zero Cross-Tenant IDOR findings (`SECURITY-08`) และ `pnpm audit --audit-level=high` = 0 vulnerabilities
  - Docker Compose (`postgres`, `api`, `web`, `worker`) migrate สำเร็จและ `/healthz` = `ok`
