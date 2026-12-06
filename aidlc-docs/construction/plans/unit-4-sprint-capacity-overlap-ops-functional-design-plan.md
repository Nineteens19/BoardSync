# แผนการออกแบบเชิงฟังก์ชัน — Unit 4: `unit-4-sprint-capacity-overlap-ops` (Functional Design Plan)

เอกสารนี้กำหนดแผนการออกแบบเชิงฟังก์ชันสำหรับ **Unit 4 (`unit-4-sprint-capacity-overlap-ops`)** ซึ่งครอบคลุม Sprint Planning & Capacity Balancing (`US-12`..`US-14`), Sprint Analytics & Portfolio Rollup (`US-15`), Personal "My Work" Grouped by Project & Cross-Project Overlap Timeline (`US-24`, `US-25`), Daily Burndown Snapshot Worker (`Lock 1003`), และ Production Operations Packaging (Docker Compose 4 Containers, Caddy 2.9.1 Auto-TLS, AES-256 Encrypted Backup/Restore, Optional `--profile monitoring`, GitHub Actions CI/CD)

---

## ขั้นตอนการดำเนินการ (Execution Plan)

- [x] **Step 1**: วิเคราะห์ข้อกำหนดและสัญญาข้อมูลของ Unit 4 (`US-12`..`US-15`, `US-24`, `US-25`) และความเข้ากันได้กับ `CapacityOverlapEngine` จาก Unit 1
- [x] **Step 2**: รอรับคำตอบคำถามออกแบบ 2 ข้อด้านล่างจากผู้ใช้
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/functional-design/domain-entities.md` (Sprint/Capacity/Snapshot DTOs, My Work & Privacy-Preserving External Busy Projection, Analytics DTOs)
- [x] **Step 4**: สร้าง `aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/functional-design/business-logic-model.md` (Atomic Story+Tasks Sprint Move, Copy Capacity, Drag-to-Reassign, Privacy-Preserving Cross-Project Overlap Projection, Burndown/Burnup/Velocity/Portfolio Rollup, Daily Snapshot Job Lock `1003` และ `PBT-01` properties ใหม่)
- [x] **Step 5**: สร้าง `aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/functional-design/business-rules.md` (RBAC, Privacy Masking Rule สำหรับ External Busy Flag, Leaf-Level Rollup Rule และ Operations/Backup/CI Security Rules)
- [x] **Step 6**: สร้าง `aidlc-docs/construction/unit-4-sprint-capacity-overlap-ops/functional-design/frontend-components.md` (`MyWorkOverlapPage`, `SprintCapacityPage` พร้อม Drag-to-Reassign, `AnalyticsDashboardPage` ด้วย Recharts และตาราง `data-testid`)

---

## คำถามประกอบการออกแบบ (Design Questions)

กรุณากรอกคำตอบหลัง `[Answer]: ` ในเอกสารนี้แล้วแจ้ง **`done`** ครับ

### Question 1
สำหรับหน้า **"My Work" & Cross-Project Overlap Timeline (`US-24`, `US-25`)** ต้องการให้ช่วงเวลาเริ่มต้น (Default Date Range) ของกราฟไทม์ไลน์ซ้อนทับงานแสดงกี่วัน?

A) 14 วันข้างหน้า (2 สัปดาห์ — แนะนำ: มองเห็นทั้ง Sprint ปัจจุบันและวันชนกันข้ามโปรเจกต์ชัดเจน พร้อมปุ่มสลับ 7 / 14 / 30 วัน)

B) 30 วันข้างหน้า (1 เดือนเต็ม)

C) อื่นๆ (โปรดระบุ)

[Answer]: A

### Question 2
สำหรับ **กราฟ Sprint Burndown / Burnup (`US-15`)** เมื่อยังไม่มีข้อมูลย้อนหลังในตาราง `sprint_daily_snapshots` (เช่น เพิ่งเปิด Sprint วันแรกก่อน Worker เก็บ Snapshot ประจำวัน) ต้องการให้แสดงอย่างไร?

A) คำนวณยอด Remaining/Completed ปัจจุบันแบบ Real-time เป็นจุดล่าสุดต่อจาก Snapshot คู่กับเส้น Ideal Trendline (แนะนำ: เห็นกราฟใช้งานได้ทันทีตั้งแต่วันแรก)

B) แสดงเฉพาะจุดที่ถูกบันทึกไว้ในตาราง `sprint_daily_snapshots` เท่านั้น

C) อื่นๆ (โปรดระบุ)

[Answer]: A
