# แผนการออกแบบเชิงฟังก์ชัน — Unit 1: `unit-1-shared-foundation` (Functional Design Plan)

เอกสารนี้กำหนดขั้นตอนการออกแบบ **Domain Entities, Business Logic, Business Rules และ Testable Properties (`PBT-01`)** สำหรับ **Unit 1 (`unit-1-shared-foundation`)** ซึ่งครอบคลุม Pure Domain Engines ใน `packages/shared` และ Unified PostgreSQL Schema ของทั้งระบบ กรุณาตอบคำถาม 4 ข้อด้านล่างหลังแท็ก `[Answer]:` ให้ครบถ้วนครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบเชิงตรรกะและสคีมาทั้ง 4 ข้อและยืนยันกติกาทางธุรกิจ
- [x] **Step 2**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/functional-design/domain-entities.md` ออกแบบ Entity Model และความสัมพันธ์ครบทุกตารางของระบบ (6 ตารางพิมพ์เขียว + Auth/MFA/Sessions, Teams, Projects, Invitations, Custom Roles/Permissions, Discussions, Team Days Off, Daily Burndown Snapshots, Append-only Audit/History + 3 Indexes)
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/functional-design/business-logic-model.md` ออกแบบอัลกอริทึมเชิงลึกของทั้ง 4 Pure Engines (`LexoRankEngine`, `CapacityOverlapEngine`, `PolicyEvaluator`, `ReplayQueueStateMachine`) พร้อมระบุ **Testable Properties (`PBT-01`)** ครบทุกหมวด (Round-trip, Invariant, Idempotence, Oracle, Stateful Model)
- [x] **Step 4**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/functional-design/business-rules.md` ระบุ Validation Rules, Constraints, Error Scenarios และ Hierarchy/Hygiene/Security Invariants
- [x] **Step 5**: ตรวจสอบความสอดคล้องกับ Extensions (`SECURITY`, `PBT-01`, `RESILIENCY`) และนำเสนอขออนุมัติก่อนเข้าสู่ขั้น NFR Requirements

---

## 2. คำถามเพื่อยืนยันตรรกะและโครงสร้างข้อมูล (Functional Design Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ให้ครบทั้ง 4 ข้อครับ

### Question 1: ขอบเขต Unique Constraint ของ LexoRank (`work_items.rank_code`)
เพื่อป้องกันการชนกันของ Rank เมื่อมีผู้ใช้หลายคนวางการ์ดพร้อมกัน ต้องการกำหนดขอบเขตของ Unique Constraint บน `work_items` แบบใด?

A) **ระดับคอลัมน์ `(column_id, rank_code)` (แนะนำ — ตรงตามพิมพ์เขียวหัวข้อ 7.2)**: รับประกันว่าการเรียงลำดับภายในคอลัมน์เดียวกันไม่ซ้ำกันเลย ไม่ว่าผู้ใช้จะเปิดโหมด Custom Swimlanes หรือสลับไปโหมด Dynamic Grouping (ตาม Assignee/Story/Priority)

B) **ระดับเซลล์ `(column_id, swimlane_id, rank_code)`**: แยกขอบเขต Rank อิสระตามแต่ละคู่คอลัมน์×Swimlane (อาจเกิดค่าซ้ำเมื่อยุบรวมในโหมด Dynamic Grouping และต้องพึ่ง Tie-breaker `id`)

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 2: กติกาการนับวันทำงานและการกระจายชั่วโมงสำหรับหน้า Overlap Timeline
ในการคำนวณวันทำงานของ Sprint ($D_{\text{total}}$) และการตรวจจับ **การซ้อนทับของงานข้าม Project (`US-25`)** ควรใช้กติกาการนับวันทำงานแบบใด?

A) **นับเฉพาะวันจันทร์–ศุกร์ (5 วัน/สัปดาห์ หักวันหยุดทีมและวันลาส่วนตัว) (แนะนำ)**: กระจาย `remaining_work` เฉลี่ยลงในวันทำงานที่เหลืออยู่ในช่วงวันที่ของงาน (`planned_start_date`..`due_date` หรือช่วงวันของ Sprint หากไม่ระบุรายชิ้น) เพื่อคำนวณภาระงานต่อวันได้อย่างแม่นยำ

B) **นับทุกวันตามปฏิทิน (จันทร์–อาทิตย์ 7 วัน/สัปดาห์)**: หักเฉพาะวันที่บันทึกใน `team_days_off` และ `member_days_off`

C) **ตั้งค่าวันทำงานประจำสัปดาห์ได้ระดับทีม/โปรเจกต์** (ค่าเริ่มต้น จันทร์–ศุกร์ ปรับเปิดเสาร์/อาทิตย์ได้)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 3: เพดานชั่วโมงทำงานส่วนตัวต่อวันสำหรับการเตือน Cross-Project Overload
เมื่อคนทำงานมีงานซ้อนทับกันจากหลาย Project ในวันเดียวกัน ระบบควรเปรียบเทียบภาระชั่วโมงรวมข้าม Project กับเพดานใดเพื่อขึ้นเตือนสีแดง (**Overload**)?

A) **ใช้เพดานส่วนตัว `user.default_daily_hours` (ค่าตั้งต้น `8.00` ชม./วัน แก้ไขได้รายบุคคล) ควบคู่กับยอดจัดสรรใน `team_capacities` (แนะนำ)**: แจ้งเตือนทันทีทั้งกรณีภาระงานในโปรเจกต์เดียวเกิน Capacity ของโปรเจกต์นั้น (`L_i > C_i`) และกรณีภาระงานรวมข้ามทุกโปรเจกต์ในวันเดียวกันเกินเพดานส่วนตัว (`totalDailyLoad > default_daily_hours`)

B) **ใช้ค่าคงที่ `8.00` ชม./วัน เท่ากันทุกคน** สำหรับการคำนวณข้ามโปรเจกต์

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 4: นโยบายการลบข้อมูลและเก็บรักษาประวัติ (Soft Delete & Audit Integrity)
เพื่อให้ประวัติ `work_item_history` และ `audit_logs` (`SECURITY-13`, `SECURITY-14`) ตรวจสอบย้อนหลังได้สมบูรณ์เมื่อมีการลบ Work Item หรือ Project ต้องการใช้แนวทางใด?

A) **Soft Delete (`deleted_at`) บนตารางหลัก (`work_items`, `projects`, `teams`, `users`) (แนะนำ)**: รายการที่ถูกลบจะถูกซ่อนจากมุมมองปกติและไม่นับรวมใน Capacity/Burndown แต่ยังคงรักษา Referential Integrity ของประวัติและ Audit Log

B) **Hard Delete บน `work_items`**: ลบแถวออกจากฐานข้อมูลจริงโดยเก็บ Snapshot JSON ก่อนลบไว้ใน `audit_logs` แบบ Append-only เท่านั้น

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
