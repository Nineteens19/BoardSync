# การออกแบบคอมโพเนนต์ส่วนหน้า — Unit 4: `unit-4-sprint-capacity-overlap-ops` (Frontend Components)

## 1. หน้าจอและคอมโพเนนต์ใหม่ใน `apps/web`
- **`/my-work` (`MyWorkOverlapPage`) (`US-24`, `US-25`)**:
  - **My Work Grouped by Project**: การ์ดสรุปงานค้างของฉันจัดกลุ่มตามแต่ละ Project พร้อมลิงก์กดไปที่บอร์ดของโปรเจกต์นั้นๆ และยอด `remainingWork` รวมต่อโปรเจกต์
  - **Cross-Project Overlap Timeline & Overload Detection**:
    - ช่วงเวลาเริ่มต้น **14 วันข้างหน้า** (`Q1 = A`) พร้อมปุ่มสลับ `7 วัน` / `14 วัน` / `30 วัน`
    - แสดง Bar Chart รายวัน (Recharts `ResponsiveContainer` + `BarChart` + `ReferenceLine` เส้น Cap ส่วนตัว `default_daily_hours`) ไฮไลต์วันที่มี **Multi-Project Overlap** (สี Amber) และ **Overload > Cap** (สี Rose) พร้อมสรุปรายการ Overlap Intervals และรายละเอียดงานที่ชนกันในแต่ละวัน
- **`/projects/:projectId/sprints` (`SprintCapacityPage`) (`US-12`, `US-13`, `US-14`)**:
  - แถบเลือก Sprint + ปุ่ม **"+ สร้าง Sprint ใหม่"** และปุ่ม **"คัดลอก Capacity จาก Sprint ก่อน"** (`Copy Capacity`)
  - **Capacity Bar รายบุคคลและรวมทีม (`C_i`, `L_i`, `U_i`, `C_team`)**: แสดง Progress Bar เปลี่ยนเป็นสีแดงเมื่อ `> 100%` และแสดง **External Busy Badge** เมื่อสมาชิกมีภาระงานชนจากโปรเจกต์อื่น (แบบรักษาความเป็นส่วนตัว)
  - **Drag-to-Reassign (`@atlaskit/pragmatic-drag-and-drop`)**: ลาก Task จากรายการงานใน Sprint ไปวางบนแถบ Capacity Bar ของสมาชิกคนอื่นเพื่อโอนงานและรีคำนวณ `U_i` ทันที!
  - **Atomic Story + Tasks Sprint Move**: ปุ่มย้าย Story พร้อม Task ลูกทั้งหมดไปยัง Sprint เป้าหมายในคลิกเดียว
- **`/projects/:projectId/analytics` (`AnalyticsDashboardPage`) (`US-15`)**:
  - **Sprint Burndown & Burnup Charts** (Recharts `LineChart` / `AreaChart` พร้อม Ideal Trendline + Live Projection ตาม `Q2 = A`)
  - **Team Velocity Bar Chart** (Committed vs Completed Story Points ต่อ Sprint)
  - **Portfolio Rollup Table** (`EPIC` → `FEATURE` → `STORY` progress bar) สำหรับ Executive / Admin (`analytics.view_portfolio`)

---

## 2. ตาราง `data-testid` (Unit 4)
| Component | `data-testid` |
|---|---|
| `MyWorkOverlapPage` | `my-work-project-group`, `overlap-range-7`, `overlap-range-14`, `overlap-range-30`, `overlap-summary-overloaded`, `overlap-day-row` |
| `SprintCapacityPage` | `sprint-select`, `sprint-create-button`, `sprint-copy-capacity-button`, `capacity-member-bar`, `capacity-overloaded-badge`, `capacity-external-busy-badge`, `sprint-task-draggable`, `story-move-sprint-select` |
| `AnalyticsDashboardPage` | `analytics-burndown-chart`, `analytics-velocity-chart`, `analytics-portfolio-table` |
