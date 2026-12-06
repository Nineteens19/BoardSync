# โมเดลตรรกะทางธุรกิจและสมบัติการทดสอบ — Unit 3: `unit-3-workitems-kanban-realtime` (Business Logic & PBT-01)

## 1. โมดูล `work-items`: Hierarchy 4 ระดับ, Hygiene & History (`US-08`..`US-11`)
- **Pure Hierarchy Validator (`hierarchy-rules.ts`)**:
  - ตรวจ **Must-Link**: `TASK` ต้องมี `parent_id` ที่ชี้ไปยัง `STORY` หรือ `STORY_LEVEL` `BUG` ใน `project_id` เดียวกัน
  - ตรวจ **Parent Type Compatibility**: `EPIC` (no parent), `FEATURE` (no parent or `EPIC`), `STORY` / `STORY_LEVEL BUG` (no parent or `FEATURE`), `TASK_LEVEL BUG` (no parent or `STORY`)
  - ตรวจ **No Cycles**: เดินขึ้นสาย `parent_id` (จำกัดความลึกสูงสุด 10 ชั้น) เพื่อป้องกันวงวน `A → B → A`
- **Orphan & Hygiene Check (`runOrphanCheck`)**:
  - ตรวจพบ 4 หมวดความผิดปกติ:
    1. `MISSING_PARENT`: Task ที่ไม่มี Parent หรือ Parent ถูก Soft Delete
    2. `UNLINKED_STORY_OR_BUG`: Story หรือ Bug ที่ยังไม่ได้ผูก Feature/Story
    3. `ITERATION_MISMATCH`: Task ที่ `iteration_id` ไม่ตรงกับ Story แม่
    4. `ZERO_REMAINING_OPEN_TASK`: Task ที่ยังไม่ `CLOSED` มี `original_estimate > 0` แต่ `remaining_work = 0`
- **Field-Level History Diff (`computeFieldDiffs`)**:
  - เปรียบเทียบฟิลด์สำคัญ (`title`, `state`, `assigneeId`, `columnId`, `swimlaneId`, `iterationId`, `priority`, `storyPoints`, `originalEstimate`, `completedWork`, `remainingWork`, `plannedStartDate`, `dueDate`) แล้ว Insert เฉพาะฟิลด์ที่เปลี่ยนแปลงลง `work_item_history` ใน Transaction เดียวกัน

---

## 2. โมดูล `board-lexorank`: O(1) Card Move, Optimistic Locking & Collision Retry (`US-16`..`US-19`, `US-20`)
1. ตรวจสิทธิ์ `work_item.move_team` หรือ (`work_item.move_own && item.assigneeId === actorId`) (`SECURITY-08`)
2. ตรวจสอบว่า `targetColumn` และ `targetSwimlane` อยู่ใน `project_id` เดียวกับงาน
3. ซิงค์ `state = targetColumn.mappedState` และหาก `targetColumn.mappedState === 'CLOSED'` ตั้ง `remaining_work = '0.00'` (ตาม Q1 = A)
4. รัน Conditional Update ใน Transaction:
   `UPDATE work_items SET column_id=$1, swimlane_id=$2, rank_code=$3, state=$4, remaining_work=$5, version=version+1, updated_at=NOW() WHERE id=$6 AND version=$7 AND deleted_at IS NULL RETURNING *`
   - **0 แถว** → คืน `409 VERSION_CONFLICT`
   - **PostgreSQL Error `23505` (ชน Unique Index `uq_work_items_column_rank_active`)**: ทำ Bounded Retry สูงสุด **3 รอบ** โดยอ่านเพื่อนบ้านปัจจุบันในคอลัมน์แล้วคำนวณ `LexoRankEngine.rankBetween(prev, next, true)` ใหม่ (หากจับ `DuplicateRankError` สั่ง `rebalanceColumn` ก่อน Retry)
5. นับจำนวนการ์ดใน `targetColumn`: หาก `wip_limit > 0 && count > wip_limit` แนบ `wipWarning: { exceeded: true, currentCount, wipLimit }` กลับไป (Soft Warning ไม่บล็อกการย้าย)
6. บันทึก `work_item_history` + `audit_logs`, Commit, แล้ว Publish `ITEM_UPSERTED` ผ่าน `RealtimeEventBus`

---

## 3. โมดูล `realtime`: `PgNotifyEventBus` & Permission-Filtered WebSocket (`US-21`, `US-22`)
- **`RealtimeEventBus`**: Interface กลางพร้อม 2 Implementations:
  - `PgNotifyEventBus`: ใช้ Dedicated `pg.Client` รัน `LISTEN boardsync_board_events` และ `SELECT pg_notify('boardsync_board_events', payload)` พร้อม Auto-Reconnect เมื่อหลุด
  - `InMemoryEventBus`: ใช้สำหรับ Unit/Integration Testing ที่ไม่ต้องเปิด PostgreSQL
- **`RealtimeGateway` (`WSS /ws/v1/boards/:projectId`)**:
  - ตรวจ Session Cookie + MFA Verified + Project Visibility Scope **ก่อน** Upgrade/Accept WebSocket (`SECURITY-08`)
  - เก็บ Client Registry แยกตาม `projectId` พร้อม `userId` และ `EffectivePolicy`
  - เมื่อได้รับ Event จาก `RealtimeEventBus`: วนตรวจ `PolicyEvaluator.canViewWorkItem(client.policy, itemMeta, client.userId)` ก่อน `socket.send(...)` — ผู้ใช้ที่มี `OWN_ONLY` จะไม่ได้รับ Event การ์ดของเพื่อนร่วมทีมเด็ดขาด!

---

## 4. Dedicated Worker (`apps/api/src/worker.ts`)
- ใช้ **`pg_try_advisory_lock(lockKey)`** คุม Single-Leader Execution (`RESILIENCY-08`):
  1. **`LexoRankRebalancerJob`** (Lock Key `1001`): ค้นหา `column_id` ที่มี `work_items` ซึ่ง `length(split_part(rank_code, ':', 2)) > 24` → ใน Transaction เดียวดึงการ์ดทั้งหมด `ORDER BY rank_code COLLATE "C" ASC, id ASC FOR UPDATE` → สลับ `nextBucket = (currentBucket + 1) % 3` → คำนวณ `LexoRankEngine.generateRebalancedRanks(count, nextBucket)` → อัปเดตทุกแถวในคอลัมน์นั้น → Publish `BOARD_REBALANCED`
  2. **`SessionInviteCleanupJob`** (Lock Key `1002`): ปรับ `project_invitations` ที่ `status = 'PENDING' AND expires_at <= NOW()` เป็น `'EXPIRED'` และลบ `user_sessions` ที่หมดอายุเกิน 7 วัน

---

## 5. สมบัติการทดสอบเชิงคุณสมบัติ (Testable Properties — MANDATORY per `PBT-01`)

| Component | Property ID | หมวดหมู่ (`PBT-01`) | นิยามสมบัติที่ต้องเป็นจริงเสมอ |
|---|---|---|---|
| **HierarchyRules (`validateParentRelation`)** | `PROP-HIER-01` | **Invariant** | `TASK` ที่ไม่มี `parentId` หรือมี Parent เป็น `EPIC`/`FEATURE`/`TASK` ต้องถูกปฏิเสธด้วย `MUST_LINK_REQUIRED` เสมอ และห้ามเกิด Cycle ในสาย `parent_id` |
| **FieldHistoryDiff (`computeFieldDiffs`)** | `PROP-HIST-01` | **Invariant / Idempotence** | `computeFieldDiffs(x, x)` ต้องคืนอาร์เรย์ว่าง `[]` เสมอ และทุก Diff ที่คืนออกมาต้องมี `oldValue !== newValue` |
| **BoardDropCalculator (4 กรณี `monitorForElements`)** | `PROP-DND-01` | **Invariant (Order Preservation)** | สำหรับรายการการ์ดที่มองเห็นและตำแหน่ง Drop ใดๆ (1 Drop Target เซลล์เดิม/ใหม่ หรือ 2 Drop Targets ขอบ `top`/`bottom`) ค่า `newRank` ที่คำนวณได้ต้องวางการ์ดไว้ในตำแหน่งที่ต้องการและไม่ทำลายลำดับของการ์ดที่ถูกซ่อน |
| **Fastify WS & PG Driver Glue** | `N/A` | *No PBT properties identified* | WebSocket socket lifecycle และ PostgreSQL SQL driver wiring ทดสอบด้วย Example-based Integration & Security tests (`PBT-10`) |
