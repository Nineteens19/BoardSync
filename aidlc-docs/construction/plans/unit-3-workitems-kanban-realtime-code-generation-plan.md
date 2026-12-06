# แผนการสร้างโค้ด — Unit 3: `unit-3-workitems-kanban-realtime` (Code Generation Plan)

เอกสารนี้เป็น Single Source of Truth สำหรับการสร้างโค้ด Backend (`apps/api`), Dedicated Worker (`apps/api/src/worker.ts`) และ Frontend (`apps/web`) ของ **Unit 3 (`unit-3-workitems-kanban-realtime`)** ใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync`)

---

## 1. บริบทและขอบเขตของ Unit 3
- **Workspace Root**: `/Users/nineteen/Project_dev/BoardSync`
- **Upstream Dependencies**: Unit 1 (`@boardsync/shared`, Unified PostgreSQL 16 Schema, `AuditService`), Unit 2 (`AuthService`, `RbacService`, `createAuthGuard`, `createPermissionGuard`, `AppShell`)
- **User Stories Traceability (11 Stories)**:
  - [x] `US-08`: Work Item 4 ระดับ (`EPIC` → `FEATURE` → `STORY` → `TASK`) พร้อมกฎ Must-Link และ Cycle Detection
  - [x] `US-09`: แตกการ์ด Task ใต้ Story เพื่อประเมินและอัปเดต `original_estimate` / `remaining_work` / `completed_work`
  - [x] `US-10`: Dual-Mode Bug Policy (`TASK_LEVEL` / `STORY_LEVEL`) พร้อม Leaf-Level rule
  - [x] `US-11`: Orphan & Hygiene Check (4 หมวด), Discussion (XSS-sanitized) และ Field-Level History
  - [x] `US-16`: ตั้งค่า Board Columns (Soft WIP Limit) และ Custom Swimlanes
  - [x] `US-17`: บอร์ด Kanban 2 มิติด้วย `@atlaskit/pragmatic-drag-and-drop` 2-level Drop Targets + Sticky Hitbox + 4 กรณี `monitorForElements` + Soft WIP Warning + O(1) LexoRank
  - [x] `US-18`: Filter-Safe LexoRank Reordering + Dedicated Worker Rebalancer (`minorLength > 24`)
  - [x] `US-19`: สลับโหมด Swimlane ระหว่าง Custom Swimlanes และ Dynamic Grouping (`Assignee` / `Parent Story` / `Priority`)
  - [x] `US-20`: Optimistic UI + Optimistic Locking (`version`) + `409 Conflict` Rollback + Rank Collision 3-Retry
  - [x] `US-21`: Permission-Filtered Real-Time WebSocket Broadcast (`PgNotifyEventBus`)
  - [x] `US-22`: Initial Dual-Fetch & 4-Step WebSocket Reconnect Replay Queue

---

## 2. ลำดับขั้นตอนการสร้างโค้ด (Execution Steps)

- [x] **Step 1 — Shared Drop Calculator & Backend Pure Rules (`packages/shared` & `apps/api`)**
  - เพิ่ม Pure `calculateDropPlacement` (รองรับ 4 กรณี `monitorForElements` + Filter-safe neighbor lookup) ใน `packages/shared/src/lexorank/drop-calculator.ts` และ Export ใน `packages/shared/src/index.ts`
  - สร้าง `apps/api/src/modules/work-items/hierarchy-rules.ts` (Pure `validateParentRelation`, `detectCycle`, `computeFieldDiffs`)

- [x] **Step 2 — Backend `realtime` Module (`PgNotifyEventBus`, `InMemoryEventBus`, Permission-Filtered `RealtimeGateway`)**
  - สร้าง `apps/api/src/modules/realtime/event-bus.ts` (`RealtimeEventBus` interface, `PgNotifyEventBus` ด้วย Dedicated `pg.Client` + Auto-reconnect, `InMemoryEventBus`)
  - สร้าง `apps/api/src/modules/realtime/realtime.gateway.ts` (Authenticated `WSS /ws/v1/boards/:projectId` ตรวจ Session+MFA+Project Visibility ก่อน accept, Heartbeat 30s, และ `PolicyEvaluator.canViewWorkItem` ก่อนส่ง Event ให้แต่ละ Client)

- [x] **Step 3 — Backend `work-items` & `board-lexorank` Modules (`apps/api/src/modules/`)**
  - สร้าง `apps/api/src/modules/work-items/work-items.service.ts` (CRUD 4 ระดับ, Must-Link, Cycle Check, Dual-Mode Bug, Soft Delete, 4-Category Orphan Check, Discussion XSS-sanitized, Immutable Field History + Audit + Publish Event)
  - สร้าง `apps/api/src/modules/work-items/work-items.routes.ts` (`/api/v1/projects/:projectId/work-items/*`, `/api/v1/work-items/:id/*`, `/api/v1/projects/:projectId/hygiene/orphans`)
  - สร้าง `apps/api/src/modules/board-lexorank/board.service.ts` (Configure Columns/Swimlanes, Board Snapshot เรียง `COLLATE "C"` + `ancestorContext` สำหรับ `OWN_ONLY`, O(1) `moveCard` พร้อม Auto-sync `state`/zero `remaining_work` on `CLOSED`, Optimistic Locking `WHERE id=$1 AND version=$2`, Bounded 3-Retry Rank Collision + `rebalanceColumn`, Soft WIP Warning)
  - สร้าง `apps/api/src/modules/board-lexorank/board.routes.ts` (`/api/v1/projects/:projectId/board/*`, `PATCH /api/v1/work-items/:id/move`)
  - ลงทะเบียน `@fastify/websocket` และ Routes ของ Unit 3 ทั้งหมดใน `apps/api/src/app.ts`

- [x] **Step 4 — Dedicated Worker Container Entrypoint (`apps/api/src/worker/`)**
  - สร้าง `apps/api/src/worker/jobs.ts` (`runLexoRankRebalancerJob` ตรวจ `minorLength > 24` สลับ Bucket ใน Transaction เดียว + PG Advisory Lock `1001`, `runSessionInviteCleanupJob` + PG Advisory Lock `1002`)
  - สร้าง `apps/api/src/worker.ts` (Dedicated Worker Process พร้อม Graceful Shutdown) และเพิ่ม script `"worker"` ใน `apps/api/package.json`

- [x] **Step 5 — Unit 3 Unit Tests, Security/WS Tests & Property-Based Tests (`PBT-01..10`)**
  - สร้าง `packages/shared/tests/drop-calculator.pbt.test.ts` (`PROP-DND-01` — 4 กรณี `monitorForElements` + Filter-safe invariant)
  - สร้าง `apps/api/tests/unit3-hierarchy.pbt.test.ts` (`PROP-HIER-01` Must-Link & Cycle, `PROP-HIST-01` Field Diff Idempotence)
  - สร้าง `apps/api/tests/unit3-board-realtime.test.ts` (Example-based + Fastify inject tests: Must-Link 400, Discussion XSS sanitize, 409 Version Conflict, Own vs Team Move RBAC 403, Permission-filtered WS dispatch ที่ป้องกันการรั่ว Event ให้ `OWN_ONLY` viewer)

- [x] **Step 6 — Frontend `apps/web`: Pragmatic DnD 2D Board, Backlog 4 ระดับ, Detail Drawer, Orphan Check & RealtimeSyncClient**
  - เพิ่ม `@atlaskit/pragmatic-drag-and-drop` และ `@atlaskit/pragmatic-drag-and-drop-hitbox` ใน `apps/web/package.json`
  - สร้าง `apps/web/src/lib/realtime-client.ts` (Initial Dual-Fetch + 4-Step Replay Queue + Exponential Backoff Reconnect)
  - สร้าง `apps/web/src/stores/board.store.ts` (Zustand Store ผูก `ReplayQueueStateMachine`, Optimistic Move/Commit/Rollback, Soft WIP state)
  - สร้าง `apps/web/src/features/board/KanbanBoard2DPage.tsx` (2-level Drop Targets + `attachClosestEdge` `top`/`bottom` sticky + 4 กรณี `monitorForElements` + Filter-safe Search + Dual Swimlanes Custom/Dynamic + Soft WIP Warning Badge + Connection Status Badge)
  - สร้าง `apps/web/src/features/backlog/BacklogTreePage.tsx`, `WorkItemDetailDrawer.tsx` (แตก Task ประเมินเวลา, Discussion, History), และ `OrphanCheckPage.tsx`
  - อัปเดต `AppShell.tsx`, `App.tsx`, `th.json`, `en.json` เพิ่มเมนู Board, Backlog และ Orphan Check พร้อม `data-testid` ครบทุกจุด

- [x] **Step 7 — Full Verification (`install`, `typecheck`, `build`, `test`, `test:pbt`) & Unit 3 Code Summary**
  - รัน `corepack pnpm install`, `corepack pnpm typecheck`, `corepack pnpm build`, `corepack pnpm test` และ `FC_NUM_RUNS=250 corepack pnpm test:pbt` ยืนยันผ่าน 100%
  - สร้าง `aidlc-docs/construction/unit-3-workitems-kanban-realtime/code/unit-3-summary.md`
