# โมเดลเอนทิตีและสัญญาข้อมูล — Unit 4: `unit-4-sprint-capacity-overlap-ops` (Domain Entities)

Unit 4 ใช้ตารางที่สร้างไว้แล้วจาก Unified Schema ใน Unit 1 (`sprint_iterations`, `team_capacities`, `member_days_off`, `team_days_off`, `sprint_daily_snapshots`, `work_items`, `projects`, `users`) โดยไม่ต้องแก้ไข Schema ฐานข้อมูล

---

## 1. Sprint & Capacity DTOs (`US-12`, `US-13`, `US-14`)
- **`SprintIterationDTO`**: `{ id, projectId, name, startDate, endDate, status: 'PLANNED' | 'ACTIVE' | 'COMPLETED', createdAt, updatedAt }`
- **`TeamCapacityEntryDTO`**: `{ id, iterationId, userId, displayName, dailyHours, activity, memberDaysOff: Array<{ id, offDate, description }> }`
- **`SprintCapacityResponse`**:
  - `iteration`: `SprintIterationDTO`
  - `teamDaysOff`: `Array<{ id, offDate, description }>`
  - `entries`: `TeamCapacityEntryDTO[]`
  - `summary`: `TeamCapacitySummary` (คำนวณจาก `CapacityOverlapEngine.calculateTeamCapacity` ใน `@boardsync/shared`: `C_i`, `C_team`, `L_i`, `U_i`, `isOverCapacity`)
  - `externalBusyByUserId`: `Record<string, ExternalBusySummaryDTO>` — แจ้งเตือน PM/Lead เมื่อสมาชิกมีงานชนจากโปรเจกต์อื่น **แบบรักษาความเป็นส่วนตัว** (ไม่เปิดเผยชื่อโปรเจกต์หรืองานที่ PM ไม่มีสิทธิ์เข้าถึง!)

## 2. Personal "My Work" & Cross-Project Overlap DTOs (`US-24`, `US-25`)
- **`MyWorkProjectGroupDTO`**: `{ projectId, projectKey, projectName, totalRemainingHours, items: WorkItemDTO[] }`
- **`MyWorkResponse`**: `{ userId, defaultDailyHours, totalRemainingHours, groups: MyWorkProjectGroupDTO[] }`
- **`OverlapTimelineResponse`**:
  - ผลลัพธ์จาก `CapacityOverlapEngine.calculateCrossProjectOverlap` โดยช่วงเวลาเริ่มต้นคือ **14 วันข้างหน้า** (`Q1 = A`, รองรับพารามิเตอร์ `days=7|14|30` หรือ `startDate`/`endDate`)
  - เมื่อผู้ใช้ดูไทม์ไลน์ของ **ตนเอง (`GET /api/v1/my-work/overlap-timeline`)**: แสดงรายละเอียดครบทุกโปรเจกต์ที่สังกัด
  - เมื่อ PM/Admin ดูไทม์ไลน์ของ **สมาชิกคนอื่น (`GET /api/v1/users/:userId/overlap-timeline`)**: รายการงานจากโปรเจกต์ที่ผู้ดู **ไม่มีสิทธิ์เข้าถึง** จะถูก Mask เป็น **`ExternalBusySummary`** (`projectId: 'EXTERNAL_MASKED'`, `projectName: 'External Project (Restricted)'`, `title: 'External Commitment'`, คงไว้เฉพาะชั่วโมงรวมที่ชนกันและ Flag `isOverloaded`) เพื่อป้องกันการรั่วข้อมูลข้ามทีม (`SECURITY-08`, `PROP-PRIV-01`)

## 3. Analytics & Portfolio Rollup DTOs (`US-15`)
- **`BurndownPointDTO`**: `{ date, idealRemaining, actualRemaining, completedWork, scopeWork, isLiveProjection }`
- **`VelocityBarDTO`**: `{ iterationId, iterationName, committedPoints, completedPoints, completedHours }`
- **`PortfolioRollupNodeDTO`**: `{ id, type: 'EPIC' | 'FEATURE' | 'STORY', title, projectId, projectName, totalLeafTasks, completedLeafTasks, totalRemainingHours, totalCompletedHours, progressPercent }`
