# กฎทางธุรกิจและข้อจำกัด — Unit 3: `unit-3-workitems-kanban-realtime` (Business Rules)

1. **BR-WI-01 (Must-Link Enforcement)**: การสร้างหรือย้าย Parent ของ `TASK` โดยไม่มี `STORY` / `STORY_LEVEL BUG` แม่ที่ Active ในโปรเจกต์เดียวกัน ต้องคืน `400 MUST_LINK_REQUIRED`
2. **BR-WI-02 (Auto State & Remaining Zero on Done)**: เมื่อลากการ์ดเข้าคอลัมน์ที่มี `mapped_state = 'CLOSED'` ระบบจะตั้ง `state = 'CLOSED'` และ `remaining_work = 0` อัตโนมัติ พร้อมบันทึก History
3. **BR-WI-03 (Own vs Team Action RBAC)**:
   - การสร้าง `TASK` ใช้สิทธิ์ `work_item.create_task` (ให้ Member แตกการ์ดประเมินเวลาตนเองได้ตาม `US-09`)
   - การสร้าง `STORY` ใช้ `work_item.create_story`, `FEATURE`/`EPIC` ใช้ `work_item.create_feature_epic`
   - การแก้ไข/ย้าย/ลบงานของตนเองตรวจ `work_item.{edit|move|delete}_own` หรือ `_team`; งานของผู้อื่นต้องมี `_team` เท่านั้น
   - การเปลี่ยน `assigneeId` เป็นผู้อื่นต้องมีสิทธิ์ `work_item.reassign` (ยกเว้นสร้างงานและมอบหมายให้ตนเอง)
4. **BR-WI-04 (Soft WIP Warning)**: คอลัมน์ที่มี `wip_limit > 0` เมื่อจำนวนการ์ดเกินขีดจำกัดจะไม่บล็อกการย้าย แต่ส่ง Flag `wipWarning` และแสดงป้ายเตือนสีเหลือง/แดงบนหัวคอลัมน์
5. **BR-WI-05 (WebSocket Permission Isolation)**: การเชื่อมต่อ `WSS /ws/v1/boards/:projectId` ต้องมี Session Cookie ที่ผ่าน MFA แล้วและมีสิทธิ์เข้าถึง `projectId`; ทุก Event ที่ Broadcast ต้องผ่าน `PolicyEvaluator.canViewWorkItem` เสมอ (`SECURITY-08`)
6. **BR-WI-06 (Discussion XSS Protection)**: ทุกข้อความใน `work_item_comments` ต้องผ่าน `sanitizePlainText` ก่อนจัดเก็บและจำกัดความยาวไม่เกิน 5,000 ตัวอักษร (`SECURITY-05`)
