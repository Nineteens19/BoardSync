# องค์ประกอบหลักของระบบ — BoardSync (Components)

เอกสารนี้กำหนดโครงสร้าง **Components** หลักของระบบ BoardSync ในรูปแบบ **Monorepo TypeScript (pnpm workspaces)** พร้อมขอบเขตความรับผิดชอบ อินเทอร์เฟซหลัก และระดับความสำคัญของ Workload ตาม `RESILIENCY-01`

---

## 1. ชั้น Shared Pure Domain (`packages/shared`)
แพ็กเกจ Pure TypeScript ที่แชร์ใช้ร่วมกันระหว่าง Frontend (`apps/web`) และ Backend (`apps/api`) เพื่อให้สูตรคำนวณ, LexoRank, และ Zod Schemas ตรงกัน 100% และรองรับ Property-Based Testing (`fast-check`)

| Component | ความรับผิดชอบหลัก | อินเทอร์เฟซหลัก | Criticality (`RESILIENCY-01`) |
|---|---|---|---|
| **LexoRankEngine** | คำนวณรหัสลำดับ Base-62 (`firstRank`, `rankAfter`, `rankBefore`, `rankBetween`), จัดการ Open Bounds, ตรวจจับ `DuplicateRankError`, สร้าง Entropy และคำนวณชุด Rank สำหรับ Rebalancing | Pure functions (`packages/shared/src/lexorank`) | Critical (Pure Library) |
| **CapacityOverlapEngine** | คำนวณกำลังการผลิตสุทธิ ($C_i, C_{\text{team}}$), ภาระงาน ($L_i$), อัตราส่วนใช้งาน ($U_i$), กฎ Leaf-Level ไม่นับซ้ำ และคำนวณช่วงวันซ้อนทับข้ามโปรเจกต์ (Cross-Project Overlap & Daily Aggregate Load) | Pure functions (`packages/shared/src/capacity`) | High (Pure Library) |
| **PermissionCatalog & PolicyEvaluator** | นิยามชุด Permission Constants ทั้งหมด (แยก Read/Write และ Visibility Scope `OWN_ONLY` / `TEAM_ONLY` / `ALL_TEAMS`), ประเมินสิทธิ์ Effective Permissions จาก Role Matrix และตรวจ Privilege Escalation | Pure functions (`packages/shared/src/rbac`) | Critical (Pure Library) |
| **ReplayQueueStateMachine** | Pure State Machine สำหรับหน้าจอจัดการคิว WebSocket Event Buffer, การผสาน Snapshot + Replay เฉพาะ `event.version > snapshot.version` และ Optimistic Patch / Rollback | Pure reducer/transitions (`packages/shared/src/sync`) | High (Pure Library) |
| **DomainSchemas (Zod)** | ชุด Zod Validation Schemas และ Shared DTO Types สำหรับ REST API และ WebSocket Messages (`SECURITY-05`) | Exported Zod schemas (`packages/shared/src/schemas`) | Critical (Pure Library) |

---

## 2. ชั้น Backend API Modules (`apps/api` — Fastify Modular Monolith)
รันเป็น Stateless HTTP + WebSocket Server บน Node.js (LTS) + Fastify + Drizzle ORM (`pg`) + Pino Structured Logger

| Component | ความรับผิดชอบหลัก | อินเทอร์เฟซหลัก | Criticality (`RESILIENCY-01`) |
|---|---|---|---|
| **AuthModule** | เข้าสู่ระบบ Email/Password (Argon2id + Breached Password Check), TOTP MFA (บังคับ Admin / เลือกได้สำหรับผู้ใช้ทั่วไป), Server-side Session Store & Cookie Management, Brute-force Lockout & Rate Limiting (`SECURITY-11`, `SECURITY-12`) | `/api/v1/auth/*`, Auth PreHandler Guard | **Critical** |
| **RbacPolicyModule** | จัดการ Custom Roles & Permission Matrix, โหลด Effective Permissions ต่อ `(userId, projectId/teamId)`, บังคับใช้ Object-level & Function-level Authorization Guard (`SECURITY-06`, `SECURITY-08`) | `/api/v1/roles/*`, `requirePermission()`, `assertVisibility()` | **Critical** |
| **UserTeamProjectModule** | จัดการบัญชีผู้ใช้ (Admin), ทีม (`teams`), การเปิด Project ใหม่ (`projects`), ระบบคำเชิญสมาชิกเข้า Project (`project_invitations`: `PENDING`/`ACCEPTED`/`DECLINED`/`REVOKED`) และการสังกัดหลายทีม/หลายโปรเจกต์ | `/api/v1/users/*`, `/api/v1/teams/*`, `/api/v1/projects/*`, `/api/v1/invitations/*` | **Critical** |
| **WorkItemModule** | จัดการโครงสร้างงาน 4 ระดับ (`EPIC`, `FEATURE`, `STORY`, `TASK`, `BUG`), บังคับกฎ Must-Link และ Dual-Mode Bug, ค้นหา Orphan Check, จัดการ Discussion (XSS-sanitized) และ History | `/api/v1/projects/:projectId/work-items/*`, `/api/v1/work-items/*` | **Critical** |
| **BoardLexoRankModule** | จัดการคอลัมน์ (`board_columns` + Soft WIP Limit), Custom Swimlanes (`swimlanes`), ดึง Board Snapshot แบบเรียง `COLLATE "C"` (`ORDER BY rank_code ASC, id ASC`), ประมวลผล Card Move แบบ O(1) พร้อม Optimistic Locking (`version`) และ Collision Retry | `/api/v1/projects/:projectId/board/*`, `PATCH /api/v1/work-items/:id/move` | **Critical** |
| **SprintCapacityModule** | จัดการ `sprint_iterations`, `team_capacities`, `team_days_off`, `member_days_off`, คัดลอก Capacity ข้าม Sprint, ลากโอนย้ายงานบน Capacity Bar, ย้าย Story + Task ลูกแบบ Atomic, สร้างข้อมูลกราฟ Burndown/Burnup/Velocity/Rollup และคำนวณ **My Work by Project + Cross-Project Overlap** | `/api/v1/projects/:projectId/sprints/*`, `/api/v1/projects/:projectId/analytics/*`, `/api/v1/me/work/*` | **High** |
| **RealtimeSyncModule** | จัดการAuthenticated WebSocket Connections, Subscription Rooms แยกตาม Project/Team, `RealtimeEventBus` Interface (ใช้ **PostgreSQL `LISTEN/NOTIFY` Adapter** เป็นค่าเริ่มต้น) และกรอง Event ตาม Visibility Scope ของผู้รับก่อนส่ง (`SECURITY-08`) | `WSS /ws/v1/boards`, `RealtimeEventBus` | **High** |
| **AuditTrailModule** | บันทึก Append-only Audit Logs สำหรับเหตุการณ์ความปลอดภัยและการเปลี่ยนแปลงข้อมูลสำคัญ (Actor, Timestamp, Resource, Before/After JSON) และ Security Event Alerts (`SECURITY-13`, `SECURITY-14`) | Internal `AuditLogger`, `/api/v1/admin/audit-logs` | **Critical** |
| **ObservabilityModule** | ตั้งค่า Pino JSON Logger + PII Redaction (`SECURITY-03`), HTTP Security Headers (`SECURITY-04`), Global Fail-Safe Error Handler (`SECURITY-15`), `/healthz` (Shallow), `/readyz` (Deep DB check), `/metrics` (Prometheus) (`RESILIENCY-05`, `RESILIENCY-06`) | `/healthz`, `/readyz`, `/metrics`, Fastify Plugins | **High** |

---

## 3. ชั้น Background Worker (`apps/api` — `worker` entrypoint)
รันจาก Docker Image เดียวกับ API เป็น Container แยก (`pnpm worker`) โดยใช้ **PostgreSQL Advisory Lock** ป้องกันการทำงานซ้ำซ้อน

| Component | ความรับผิดชอบหลัก | อินเทอร์เฟซหลัก | Criticality (`RESILIENCY-01`) |
|---|---|---|---|
| **LexoRankRebalancerJob** | สแกนคอลัมน์ที่มี `minorLength > 24`, คำนวณชุด Rank ใหม่เว้นระยะเท่ากันแล้วอัปเดตทั้งคอลัมน์ใน Transaction เดียวพร้อมกระจาย Event ผ่าน `RealtimeEventBus` | Scheduled Worker Loop (PG Advisory Lock) | **Medium** |
| **BurndownSnapshotJob** | คำนวณและบันทึก Daily Snapshot ของ `remaining_work` และ `completed_work` ต่อ Active Sprint เพื่อแสดงกราฟ Burndown/Burnup ย้อนหลังอย่างแม่นยำ | Daily Cron Worker (PG Advisory Lock) | **Medium** |
| **SessionInviteCleanupJob** | ล้าง Session หมดอายุและปรับสถานะคำเชิญเข้าโปรเจกต์ที่เลยวันหมดอายุ (`EXPIRED`) เพื่อรักษาความสะอาดของฐานข้อมูล | Periodic Worker (PG Advisory Lock) | **Low** |

---

## 4. ชั้น Frontend SPA (`apps/web` — React + Vite + TypeScript)

| Component | ความรับผิดชอบหลัก | อินเทอร์เฟซหลัก | Criticality (`RESILIENCY-01`) |
|---|---|---|---|
| **AppShell & AuthGuard** | หน้า Login, TOTP MFA Setup/Verify, Protected Routes, Notification Bell (คำเชิญเข้า Project), Language Switcher (`th`/`en` ผ่าน `react-i18next`) และ Project/Team Switcher | React Router + `useAuthStore` | **Medium** |
| **MyWorkOverlapView** | หน้าจอมุมมองคนทำงานแยกกลุ่มตาม Project (`US-24`) + แท็บ **Overlap Timeline / Workload Calendar** (`US-25`) ไฮไลต์ช่วงวันซ้อนทับและภาระชั่วโมงรวมข้าม Project พร้อมปุ่มปรับชั่วโมง/แตก Task ทันที | `/my-work`, `useMyWorkStore` | **High** |
| **KanbanBoard2DView** | บอร์ด 2 มิติ (`Columns × Swimlanes`) ใช้ `@atlaskit/pragmatic-drag-and-drop` + Sticky Hitbox (`top`/`bottom`) รองรับ 4 กรณี `monitorForElements`, Soft WIP Warning, View Switcher (My Work / Team / By Member), Dual Swimlanes (Custom / Dynamic Grouping) และ Optimistic UI Rollback | `/projects/:projectId/board`, `useBoardStore` | **High** |
| **SprintPlanningCapacityView** | หน้า Backlog 4 ระดับ (Tree View), Sprint Capacity Setup, Copy Capacity, Capacity Bars (Over-capacity แดง + Drop Target รับลาก Task โอนย้ายงาน), Planning Pane ย้าย Story ข้าม Sprint, และหน้า Orphan Check | `/projects/:projectId/sprints`, `useSprintStore` | **High** |
| **AnalyticsRollupView** | แสดงกราฟ Recharts ได้แก่ Sprint Burndown, Burnup, Velocity และ Cross-Team Portfolio Rollup ระดับ Epic/Feature | `/projects/:projectId/analytics`, `/portfolio` | **Medium** |
| **ProjectAdminRbacView** | หน้าเปิด Project ใหม่และส่ง/จัดการคำเชิญสมาชิก (PM), หน้าจัดการ Custom Role Permission Matrix, จัดการผู้ใช้และทีม (Admin), และดู Audit Logs | `/projects/new`, `/projects/:projectId/members`, `/admin/*` | **Medium** |
| **RealtimeSyncClient** | เชื่อมต่อ WebSocket, ดำเนินการ Initial Dual-Fetch และ 4-Step Reconnect Replay Queue โดยเรียกใช้ `ReplayQueueStateMachine` จาก `packages/shared` พร้อมแสดงสถานะ Reconnecting Banner | `BoardSyncSocketClient` | **High** |
