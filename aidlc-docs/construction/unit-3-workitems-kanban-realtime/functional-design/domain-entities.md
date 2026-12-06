# โมเดลข้อมูลและสัญญา WebSocket — Unit 3: `unit-3-workitems-kanban-realtime` (Domain Entities)

เอกสารนี้นิยามการใช้งาน Entities และ Event Contracts ของ **Unit 3 (`unit-3-workitems-kanban-realtime`)**

---

## 1. Entities ที่ Unit 3 เป็นเจ้าของ
1. **`work_items`**: รายการงาน 4 ระดับ (`EPIC`, `FEATURE`, `STORY`, `TASK`, `BUG`), `bug_level` (`TASK_LEVEL` | `STORY_LEVEL`), `parent_id`, `iteration_id`, `column_id`, `swimlane_id`, `assignee_id`, `story_points`, `original_estimate`, `completed_work`, `remaining_work`, `planned_start_date`, `due_date`, `rank_code COLLATE "C"`, `version`, `deleted_at`
2. **`board_columns`**: คอลัมน์บอร์ดของแต่ละโปรเจกต์ (`name`, `wip_limit`, `sort_order`, `mapped_state`)
3. **`swimlanes`**: แถว Custom Swimlanes ของแต่ละโปรเจกต์ (`name`, `sort_order`, `is_default`)
4. **`work_item_comments`**: ความคิดเห็นในช่อง Discussion (`body_sanitized` ที่ผ่าน XSS escape แล้วตาม `SECURITY-05`)
5. **`work_item_history`**: ประวัติการเปลี่ยนแปลงรายฟิลด์แบบ Append-Only (`field_name`, `old_value`, `new_value`, `actor_id`, `created_at` ตาม `SECURITY-13`, `SECURITY-14`)

---

## 2. Board Snapshot & WebSocket Event Contracts
- **`BoardSnapshotDTO`**:
  ```ts
  {
    projectId: string;
    snapshotVersion: number; // MAX(version) ในโปรเจกต์ ณ เวลา Snapshot
    columns: BoardColumnDTO[];
    swimlanes: SwimlaneDTO[];
    items: WorkItemCardDTO[]; // เรียง ORDER BY rank_code COLLATE "C" ASC, id ASC
    ancestorContext: Record<string, { id: string; type: string; title: string }>; // สำหรับ OWN_ONLY
    wipExceededColumnIds: string[];
  }
  ```
- **WebSocket Message Protocol (`WSS /ws/v1/boards/:projectId`)**:
  - `WORK_ITEM_UPSERTED`: `{ type: 'ITEM_UPSERTED', projectId, item: SyncBoardItem, actorId }`
  - `WORK_ITEM_DELETED`: `{ type: 'ITEM_DELETED', projectId, itemId, version, actorId }`
  - `BOARD_REBALANCED`: `{ type: 'BOARD_REBALANCED', projectId, columnId }` → Client ดึง Snapshot ใหม่ทันที
  - `PING` / `PONG`: Heartbeat ทุก 30 วินาที
