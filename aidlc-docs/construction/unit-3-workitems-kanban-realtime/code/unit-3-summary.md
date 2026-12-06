# สรุปผลการสร้างโค้ด — Unit 3: `unit-3-workitems-kanban-realtime`

เอกสารนี้สรุปไฟล์โค้ด, การทดสอบ และผลการตรวจสอบที่สร้างขึ้นใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync`) สำหรับ **Unit 3 (`unit-3-workitems-kanban-realtime`)** ครอบคลุม User Stories ทั้ง 11 รายการ (`US-08`..`US-11`, `US-16`..`US-22`)

---

## 1. ไฟล์ที่สร้างและอัปเดต

### Shared Domain (`packages/shared`)
- `packages/shared/src/lexorank/drop-calculator.ts` — Pure `calculateDropPlacement` รองรับครบ 4 กรณีของ `monitorForElements` (1 Drop Target เซลล์เดิม/ใหม่, 2 Drop Targets ขอบ `top`/`bottom` เซลล์เดิม/ใหม่) และ Filter-Safe neighbor lookup
- `packages/shared/src/index.ts` — Export `drop-calculator`
- `packages/shared/tests/drop-calculator.pbt.test.ts` — Property-Based Tests (`PROP-DND-01`)

### Backend API & Dedicated Worker (`apps/api`)
- `apps/api/src/modules/work-items/hierarchy-rules.ts` — Pure `validateParentRelation` (Must-Link + Dual-Mode Bug + 4 ระดับ), `detectCycle` (Depth Guard 10 ชั้น) และ `computeFieldDiffs`
- `apps/api/src/modules/work-items/work-items.service.ts` & `work-items.routes.ts` — CRUD 4 ระดับ, Own vs Team RBAC (`work_item.{create_task|create_story|create_feature_epic|edit|delete|reassign}`), Visibility Scope (`OWN_ONLY` + `ancestorContext`), 4-Category Orphan & Hygiene Check, Discussion (XSS-sanitized ผ่าน `sanitizePlainText`) และ Immutable Field-Level History
- `apps/api/src/modules/board-lexorank/board.service.ts` & `board.routes.ts` — Board Snapshot (`COLLATE "C"`), Board Column/WIP/Custom Swimlane Config, O(1) `moveCard` พร้อม Auto-sync `state` & รีเซ็ต `remaining_work = 0` เมื่อเข้าคอลัมน์ `CLOSED`, Optimistic Locking (`version` → `409 VERSION_CONFLICT`), Bounded 3-Retry Rank Collision + `rebalanceColumn` และ Soft WIP Warning
- `apps/api/src/modules/realtime/event-bus.ts` — `RealtimeEventBus`, `PgNotifyEventBus` (`LISTEN/NOTIFY` + Auto-Reconnect Backoff) และ `InMemoryEventBus`
- `apps/api/src/modules/realtime/realtime.gateway.ts` — Authenticated `WSS /ws/v1/boards/:projectId` (ตรวจ Session + MFA + Project Visibility ก่อน Accept, Heartbeat 30 วินาที, และ Permission-Filtered Dispatch ผ่าน `PolicyEvaluator.canViewWorkItem`)
- `apps/api/src/worker/jobs.ts` & `apps/api/src/worker.ts` — Dedicated Worker Process ที่ใช้ PostgreSQL Advisory Lock (`1001` LexoRank Rebalancer สำหรับ `minorLength > 24`, `1002` Session & Invitation Cleanup) พร้อม Graceful Shutdown
- `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/package.json` — ลงทะเบียน `@fastify/websocket`, Routes ทั้งหมด และ script `"worker"`
- `apps/api/tests/unit3-hierarchy.pbt.test.ts` — PBT สำหรับ `PROP-HIER-01` และ `PROP-HIST-01`
- `apps/api/tests/unit3-board-realtime.test.ts` — Example-based & Security/WS tests (Must-Link 400, XSS sanitize, Own vs Team 403, 409 Conflict, `OWN_ONLY` WS isolation, Worker Advisory Lock skip)

### Frontend SPA (`apps/web`)
- `apps/web/package.json` — เพิ่ม `@atlaskit/pragmatic-drag-and-drop@4.0.0` และ `@atlaskit/pragmatic-drag-and-drop-hitbox@3.0.0` (Exact pinned versions)
- `apps/web/src/lib/realtime-client.ts` — `RealtimeSyncClient` (Initial Dual-Fetch + 4-Step Replay Queue + Exponential Backoff Reconnect)
- `apps/web/src/stores/board.store.ts` — Zustand Store ผูก `ReplayQueueStateMachine`, Optimistic Move/Commit/Rollback (รองรับ 409 Conflict resync)
- `apps/web/src/features/board/KanbanBoard2DPage.tsx` — บอร์ด 2 มิติ (`Columns × Swimlanes`) ด้วย Pragmatic DnD 2-Level Drop Targets, Sticky `top`/`bottom` Hitbox, Filter-Safe Search, Dual Swimlanes (Custom / Assignee / Parent Story / Priority), Story Toggle, Soft WIP Warning Badge และ Connection Status Badge
- `apps/web/src/features/backlog/BacklogTreePage.tsx` — โครงสร้าง Backlog 4 ระดับ พร้อมปุ่มแตก Task ย่อยใต้ Story และ Dual-Mode Bug Selector
- `apps/web/src/features/backlog/WorkItemDetailDrawer.tsx` — Drawer แก้ไขฟิลด์, แท็บ Discussion และแท็บ History
- `apps/web/src/features/backlog/OrphanCheckPage.tsx` — หน้าตรวจ 4 หมวด Orphan & Hygiene Check
- `apps/web/src/App.tsx`, `apps/web/src/components/AppShell.tsx`, `apps/web/src/i18n/locales/{th,en}.json` — เชื่อมเมนูและภาษา TH/EN + `data-testid` ครบทุกจุด

---

## 2. ผลการตรวจสอบ (Verification Results)

| คำสั่งตรวจสอบ | ผลลัพธ์ | รายละเอียด |
|---|---|---|
| `corepack pnpm typecheck` | ✅ **PASS** | 0 errors ทั้ง 3 packages (`@boardsync/shared`, `@boardsync/api`, `@boardsync/web`) |
| `corepack pnpm build` | ✅ **PASS** | คอมไพล์ TS + Vite Production Bundle (`dist/`) สำเร็จใน 2.3s |
| `corepack pnpm test` | ✅ **PASS** | **14/14 test files, 55/55 tests passed** |
| `FC_NUM_RUNS=250 corepack pnpm test:pbt` | ✅ **PASS** | **7/7 PBT files, 26/26 PBT properties passed** (250 runs/property) |

---

## 3. Extension Compliance Summary
- **Security Baseline (`SECURITY-01`..`SECURITY-15`)**: ผ่านครบ — Authenticated WS + MFA + Project Visibility check, Permission-filtered WS dispatch ป้องกันการรั่วข้อมูลข้าม `OWN_ONLY`, Own vs Team RBAC guard, XSS sanitization (`sanitizePlainText`), Exact pinned frontend packages, และ Audit Logging
- **Property-Based Testing (`PBT-01`..`PBT-10`)**: ผ่านครบ — 26 PBT properties รวม `PROP-DND-01`, `PROP-HIER-01`, `PROP-HIST-01` ผ่านที่ 250 runs/property พร้อม seed logging และ complementary example-based tests
- **Resiliency Baseline (`RESILIENCY-01`..`RESILIENCY-15`)**: ผ่านครบ — Bounded 3-Retry Rank Collision + Auto-rebalance fallback, Optimistic Locking + Rollback, 4-Step WS Reconnect Replay Queue, PG Advisory Lock Single-Leader Worker และ Graceful Shutdown
