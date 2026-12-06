# แผนการออกแบบเชิงฟังก์ชัน — Unit 3: `unit-3-workitems-kanban-realtime` (Functional Design Plan)

เอกสารนี้กำหนดขั้นตอนการออกแบบ **Domain Models, Business Logic, Business Rules, Testable Properties (`PBT-01`) และ Frontend Components** สำหรับ **Unit 3 (`unit-3-workitems-kanban-realtime`)** ซึ่งครอบคลุม **11 User Stories** (`US-08`..`US-11`, `US-16`..`US-22`: โครงสร้างงาน 4 ระดับ, Dual-Mode Bug, Orphan Check/Discussion/History, บอร์ด 2 มิติ Pragmatic DnD + Filter-Safe LexoRank, Dedicated Worker Rebalancer และ Real-Time WebSocket + Replay Queue) กรุณาตอบคำถาม 2 ข้อด้านล่างหลังแท็ก `[Answer]:` ครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบทั้ง 2 ข้อและยืนยันพฤติกรรมบอร์ด Kanban 2 มิติ
- [x] **Step 2**: สร้าง `aidlc-docs/construction/unit-3-workitems-kanban-realtime/functional-design/domain-entities.md` ระบุรายละเอียดการใช้งาน `work_items`, `board_columns`, `swimlanes`, `work_item_comments`, `work_item_history` และ WebSocket Event Contracts
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-3-workitems-kanban-realtime/functional-design/business-logic-model.md` ออกแบบ Flow เชิงลึก (Hierarchy Must-Link & Cycle Detection, Orphan Check Queries, O(1) Card Move + Optimistic Locking + Collision Retry, `PgNotifyEventBus` + Permission-Filtered WS Dispatch, Dedicated Worker PG Advisory Lock Rebalancer & Cleanup) พร้อมระบุ **Testable Properties (`PBT-01`)**
- [x] **Step 4**: สร้าง `aidlc-docs/construction/unit-3-workitems-kanban-realtime/functional-design/business-rules.md` ระบุกฎการย้ายการ์ด, Soft WIP Warning, Edit/Move Own vs Team RBAC และ Error Scenarios (`409 VERSION_CONFLICT`, `400 MUST_LINK_REQUIRED`, `403 FORBIDDEN`)
- [x] **Step 5**: สร้าง `aidlc-docs/construction/unit-3-workitems-kanban-realtime/functional-design/frontend-components.md` ออกแบบ Backlog 4 ระดับ, Work Item Detail Drawer, Orphan Check Page, `KanbanBoard2DView` (`@atlaskit/pragmatic-drag-and-drop` 2-level Drop Targets + Sticky Hitbox + 4 กรณี `monitorForElements` + Dual Swimlanes) และ `RealtimeSyncClient` (Initial Dual-Fetch + 4-Step Replay Queue) พร้อมตาราง `data-testid`
- [x] **Step 6**: ตรวจสอบความสอดคล้องกับ Extensions (`SECURITY`, `PBT-01`, `RESILIENCY`) และนำเสนอขออนุมัติก่อนเข้าสู่ Code Generation

---

## 2. คำถามเพื่อยืนยันพฤติกรรมบอร์ดและงาน (Functional Design Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ทั้ง 2 ข้อครับ

### Question 1: การอัปเดต `state` และ `remaining_work` เมื่อลากการ์ดเข้าคอลัมน์บนบอร์ด
เมื่อผู้ใช้ลากการ์ดข้ามคอลัมน์ (เช่น จาก `In Progress` ไป `Done`) ต้องการให้ระบบจัดการ `state` และ `remaining_work` อย่างไร?

A) **ซิงค์ `state` ตาม `board_columns.mapped_state` อัตโนมัติ (แนะนำ)**: ลากเข้า `To Do` → `NEW`, `In Progress`/`Review` → `ACTIVE`, `Done` → `CLOSED` (และเมื่อย้ายเข้าคอลัมน์ `CLOSED` จะตั้ง `remaining_work = 0` อัตโนมัติ เพื่อให้ Capacity Bar และ Burndown อัปเดตแม่นยำทันที)

B) **เปลี่ยนเฉพาะ `column_id`**: คงค่า `state` และ `remaining_work` เดิมไว้ให้ผู้ใช้เข้าไปกรอกแก้ไขเอง

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 2: ประเภทการ์ดที่แสดงบนบอร์ด Kanban 2 มิติ (`US-17`, `US-19`)
บนหน้าจอบอร์ด Kanban 2 มิติของโปรเจกต์ ต้องการให้แสดง Work Item ประเภทใดเป็นค่าเริ่มต้น?

A) **แสดง Task & Bug ระดับปฏิบัติการเป็นค่าเริ่มต้น + มีปุ่มสลับรวม Story/Story-Bug (แนะนำ — สไตล์ Azure Boards Taskboard)**: รองรับการสลับโหมด Dynamic Grouping ตาม `Parent Story`, `Assignee` หรือ `Priority` ได้ลงตัวที่สุด และเห็นความคืบหน้ารายวันคู่กับ Capacity Bar

B) **แสดงเฉพาะ Story & Story-level Bug** บนบอร์ด Kanban ส่วน Task ย่อยจัดการเฉพาะในหน้า Backlog Tree เท่านั้น

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
