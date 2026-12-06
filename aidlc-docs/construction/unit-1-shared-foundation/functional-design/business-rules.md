# กฎทางธุรกิจ ข้อจำกัด และการจัดการข้อผิดพลาด — Unit 1: `unit-1-shared-foundation` (Business Rules)

เอกสารนี้สรุปกฎทางธุรกิจ, กฎตรวจสอบความถูกต้องของข้อมูล (Validation Rules), กฎลำดับชั้นงาน และมาตรฐานข้อผิดพลาดที่ใช้ร่วมกันทั่วทั้งระบบ

---

## 1. กฎความถูกต้องของลำดับชั้นงาน (Hierarchy & Hygiene Rules)
1. **BR-HIER-01 (Must-Link Task)**: `TASK` ทุกใบ MUST มี `parent_id` ที่ชี้ไปยัง Work Item ใน `project_id` เดียวกันซึ่งมี `type = 'STORY'` หรือ `(type = 'BUG' AND bug_level = 'STORY_LEVEL')` และยังไม่ถูก Soft Delete (`deleted_at IS NULL`)
2. **BR-HIER-02 (Valid Parent Types)**:
   - `EPIC`: `parent_id` ต้องเป็น `NULL`
   - `FEATURE`: `parent_id` เป็น `NULL` หรือชี้ไปยัง `EPIC` ในโปรเจกต์เดียวกัน
   - `STORY`: `parent_id` เป็น `NULL` หรือชี้ไปยัง `FEATURE` ในโปรเจกต์เดียวกัน
   - `BUG (STORY_LEVEL)`: `parent_id` เป็น `NULL` หรือชี้ไปยัง `FEATURE` ในโปรเจกต์เดียวกัน
   - `BUG (TASK_LEVEL)`: `parent_id` เป็น `NULL` หรือชี้ไปยัง `STORY` (แนะนำให้ผูก Story; หากไม่ผูกจะถูกแจ้งใน Orphan Check)
3. **BR-HIER-03 (No Hierarchy Cycles)**: ห้ามกำหนด `parent_id` ที่ทำให้เกิดวงวน (เช่น `A → B → A` หรือ `A → A`)
4. **BR-HIER-04 (Unit Separation)**:
   - `STORY` และ `STORY_LEVEL` `BUG`: ใช้ `story_points` (>= 0); ไม่นำ `story_points` ไปคำนวณ Capacity Bar หรือ Sprint Burndown
   - `TASK` และ `TASK_LEVEL` `BUG`: ใช้ `original_estimate`, `completed_work`, `remaining_work` (>= 0)
5. **BR-HIER-05 (Soft Delete Cascade Guard)**: เมื่อ Soft Delete `work_item` (`deleted_at = NOW()`), รายการจะหลุดออกจาก Partial Unique Index `(column_id, rank_code)`, Capacity Bar และ Burndown ทันที แต่แถวใน `work_item_history` และ `audit_logs` ยังคงอยู่ครบถ้วน

---

## 2. กฎสิทธิ์และชุด Permission Keys มาตรฐาน (Permission Catalog — `SECURITY-06`)
แยกสิทธิ์อ่านและเขียนชัดเจน ไม่มี Wildcard (`*`):

| หมวดหมู่ | Permission Keys |
|---|---|
| **Project & Members** | `project.read`, `project.create`, `project.manage`, `project.delete`, `project.invite_member`, `project.manage_members` |
| **Work Items** | `work_item.read`, `work_item.create_task`, `work_item.create_story`, `work_item.create_feature_epic`, `work_item.edit_own`, `work_item.edit_team`, `work_item.move_own`, `work_item.move_team`, `work_item.delete_own`, `work_item.delete_team`, `work_item.reassign`, `work_item.comment` |
| **Board & Sprint** | `board.configure`, `sprint.manage`, `capacity.manage_own_days_off`, `capacity.manage_team` |
| **Analytics & Admin** | `analytics.view_team`, `analytics.view_portfolio`, `admin.manage_users`, `admin.manage_teams`, `admin.manage_roles`, `admin.view_audit_logs` |

- **BR-RBAC-01 (System Role Safety)**: ห้ามลบ Role ที่มี `is_system = true`, ห้ามลบ Role ที่ยังมีผู้ใช้ถืออยู่ และห้ามถอดสิทธิ์ `Admin` จากผู้ดูแลระบบคนสุดท้ายที่ Active
- **BR-RBAC-02 (Cross-Project Privacy)**: ข้อมูลรายละเอียดงานจากโปรเจกต์อื่นที่ผู้เรียกดูไม่มีสิทธิ์สมาชิก ห้ามถูกส่งออกผ่าน REST หรือ WebSocket โดยเด็ดขาด (ส่งได้เฉพาะ Aggregate Busy Hours/Flag สำหรับ PM ดูภาระงานซ้อนทับของสมาชิกทีมตาม `US-25`)

---

## 3. กฎตรวจสอบ Input (`SECURITY-05`)
- **Strings**: บังคับ `max` length ทุกฟิลด์ (เช่น `title <= 255`, `name <= 150`, `description <= 20000`, `comment <= 5000`, `rank_code <= 255`)
- **IDs**: บังคับรูปแบบ UUID v4 (`z.string().uuid()`)
- **Dates**: รูปแบบ ISO Date (`YYYY-MM-DD`) หรือ ISO Timestamp พร้อมตรวจ `end >= start`
- **Numbers**: บังคับ finite non-negative numbers (`story_points <= 999`, `hours <= 999.99`, `daily_hours <= 24`, `wip_limit >= 0 && wip_limit <= 500`)
- **XSS Sanitization**: ข้อความใน `description`, `acceptance_criteria`, `comment` ต้องผ่านการ Escape/Sanitize ป้องกัน `<script>`, `javascript:` และ Event Handlers ก่อนจัดเก็บและแสดงผล
- **Payload Size Limit**: จำกัดขนาด JSON Request Body สูงสุด 1 MB ใน Fastify

---

## 4. กฎการจัดการข้อผิดพลาดมาตรฐาน (Standardized Error Catalog — `SECURITY-15`)
ทุก Error Response ส่งกลับด้วยโครงสร้าง JSON เดียวกันโดยไม่รั่ว Stack Trace หรือ SQL Detail ออกสู่ภายนอก:
```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "The work item was updated by another user.",
    "correlationId": "req-uuid-..."
  }
}
```

| HTTP Status | Error Code | สถานการณ์ที่เกิดขึ้น |
|---|---|---|
| `400` | `VALIDATION_ERROR` / `MUST_LINK_REQUIRED` / `INVALID_HIERARCHY` | Input ไม่ผ่าน Zod, Task ไม่มี Story แม่, วันที่สิ้นสุดน้อยกว่าวันเริ่มต้น |
| `401` | `UNAUTHORIZED` / `MFA_REQUIRED` / `SESSION_EXPIRED` | ไม่ได้ล็อกอิน, Session หมดอายุ/ถูก Revoke, ต้องยืนยัน TOTP MFA |
| `403` | `FORBIDDEN` / `PRIVILEGE_ESCALATION_DENIED` | ไม่มี Permission, พยายามเข้าถึง Work Item/Project นอกสิทธิ์ (IDOR), พยายามเชิญ Role สูงกว่าสิทธิ์ตน |
| `404` | `NOT_FOUND` | ไม่พบ Resource หรือถูก Soft Delete (ใช้ตอบแทนกรณี IDOR เมื่อไม่ต้องการเปิดเผยการมีอยู่ของ Resource) |
| `409` | `VERSION_CONFLICT` / `RANK_COLLISION` / `DUPLICATE_KEY` | Optimistic Locking (`version` ไม่ตรง), ชน Unique Key, มีคำเชิญ `PENDING` ซ้ำ |
| `423` / `429` | `ACCOUNT_LOCKED` / `RATE_LIMIT_EXCEEDED` | ล็อกอินผิดเกินเกณฑ์ Brute-force หรือยิง API ถี่เกินกำหนด |
| `500` | `INTERNAL_SERVER_ERROR` | ข้อผิดพลาดระบบภายใน (บันทึก Log ละเอียดฝั่ง Server พร้อม `correlationId` แต่ส่งข้อความทั่วไปให้ผู้ใช้) |
