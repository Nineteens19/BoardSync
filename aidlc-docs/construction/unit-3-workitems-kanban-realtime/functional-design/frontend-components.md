# การออกแบบคอมโพเนนต์ส่วนหน้า — Unit 3: `unit-3-workitems-kanban-realtime` (Frontend Components)

## 1. หน้าจอและคอมโพเนนต์ใหม่ใน `apps/web`
- **`/projects/:projectId/board` (`KanbanBoard2DPage`)**:
  - **Board Toolbar**: ช่องค้นหา (Filter-Safe Search), ตัวกรองผู้รับผิดชอบ (เชื่อมกับ View Switcher `My Work` / `Team`), ปุ่มสลับแสดงเฉพาะ Task/Bug หรือรวม Story (`showStories` ตาม Q2 = A), ตัวสลับ **Swimlane Mode** (`Custom Swimlanes` | `Group by Assignee` | `Group by Parent Story` | `Group by Priority` ตาม `US-19`), ปุ่มตั้งค่า Columns/WIP/Swimlanes (สำหรับผู้มีสิทธิ์ `board.configure`), และ **Connection Status Badge** (`Live` / `Reconnecting...`)
  - **2D Grid (`Columns × Swimlanes`) ใช้ `@atlaskit/pragmatic-drag-and-drop` + `@atlaskit/pragmatic-drag-and-drop-hitbox`**:
    - **Level 1 Drop Target (`BoardCell`)**: `dropTargetForElements` บนทุกเซลล์ `(columnId, swimlaneKey)`
    - **Level 2 Drop Target (`BoardCard`)**: `draggable` + `dropTargetForElements` ผูก `attachClosestEdge(data, { element, input, allowedEdges: ['top', 'bottom'] })` + `getIsSticky: () => true` แสดงเส้นสี Indigo Drop Indicator เหนือหรือใต้การ์ด
    - **`monitorForElements` รองรับครบ 4 กรณี** (1 Drop Target เซลล์เดิม/ใหม่, 2 Drop Targets เซลล์เดิม/ใหม่) → เรียก `calculateDropPlacement` (Pure function ที่ทดสอบด้วย `PROP-DND-01`) → `LexoRankEngine.rankBetween` → Optimistic Update ใน `useBoardStore` → `PATCH /api/v1/work-items/:id/move` → หาก `409 Conflict` ทำ Rollback พร้อม Toast แจ้งเตือน!
- **`/projects/:projectId/backlog` (`BacklogTreePage`)**:
  - แสดง Tree View 4 ระดับ (`EPIC` → `FEATURE` → `STORY` → `TASK` / `BUG`) พร้อมปุ่ม **"+ แตก Task ย่อย"** บนทุก Story ให้ Member ประเมินเวลาของตนเองได้ทันที (`US-09`), รองรับ Dual-Mode Bug Selector (`TASK_LEVEL` / `STORY_LEVEL`) และเปิด **WorkItemDetailDrawer** (แก้ไขฟิลด์, แท็บ **Discussion**, แท็บ **History**)
- **`/projects/:projectId/hygiene` (`OrphanCheckPage`)**:
  - แสดงรายงาน 4 หมวดความผิดปกติจาก Orphan Check พร้อมลิงก์กดเปิดแก้ไขทันที (`US-11`)
- **`RealtimeSyncClient` (`apps/web/src/lib/realtime-client.ts`)**:
  - ใช้ `ReplayQueueStateMachine` จาก `@boardsync/shared`: Initial Dual-Fetch → WebSocket `BUFFERING` → Snapshot → Replay `version > snapshot.version` → `LIVE` + Exponential Backoff Reconnect พร้อม 4-Step Sync (`US-22`)

---

## 2. ตาราง `data-testid` (Unit 3)
| Component | `data-testid` |
|---|---|
| `KanbanBoard2DPage` | `board-search-input`, `board-swimlane-mode-select`, `board-toggle-stories`, `board-connection-badge`, `board-wip-warning-badge`, `board-column-header`, `board-cell`, `board-card` |
| `BacklogTreePage` | `backlog-create-item-button`, `backlog-split-task-button`, `backlog-tree-row` |
| `WorkItemDetailDrawer` | `wi-title-input`, `wi-remaining-input`, `wi-completed-input`, `wi-save-button`, `wi-comment-input`, `wi-comment-submit`, `wi-history-tab` |
| `OrphanCheckPage` | `orphan-refresh-button`, `orphan-issue-row` |
