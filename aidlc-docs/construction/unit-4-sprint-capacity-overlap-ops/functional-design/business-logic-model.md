# โมเดลตรรกะทางธุรกิจและสมบัติการทดสอบ — Unit 4: `unit-4-sprint-capacity-overlap-ops` (Business Logic & PBT-01)

## 1. โมดูล `sprints-capacity`: Sprint Planning, Copy Capacity & Atomic Move (`US-12`, `US-13`, `US-14`)
- **Sprint Lifecycle (`createSprint`, `updateSprint`)**:
  - ตรวจสิทธิ์ `sprint.manage` ในโปรเจกต์, ตรวจสอบ `endDate >= startDate`, บันทึก Audit Log (`eventCategory: 'SPRINT'`)
- **Capacity Management (`getSprintCapacity`, `upsertCapacity`, `copyCapacityFromSprint`)**:
  - คำนวณ `C_i`, `C_team`, `L_i`, `U_i` และ `isOverCapacity` ผ่าน Pure `CapacityOverlapEngine.calculateTeamCapacity` จาก `@boardsync/shared` โดยใช้ `filterLeafWorkloadTasks` เพื่อป้องกันการนับซ้ำระหว่าง Story และ Task (`US-10`, `US-13`)
  - **Copy Capacity (`POST /api/v1/sprints/:id/capacity/copy`)**: คัดลอก `team_capacities` (dailyHours + activity) ของสมาชิกทุกคนจาก Sprint ต้นทางในโปรเจกต์เดียวกันมายัง Sprint เป้าหมายใน Transaction เดียว (ไม่คัดลอกวันลาเฉพาะกิจของ Sprint เก่า)
  - **Manage Days Off**: Member จัดการวันลาของตนเองได้ด้วยสิทธิ์ `capacity.manage_own_days_off`; PM/Lead จัดการวันหยุดทีมและวันลาทุกคนได้ด้วย `capacity.manage_team`
- **Atomic Story + Child Tasks Sprint Move (`POST /api/v1/work-items/:id/move-sprint`) (`US-14`)**:
  - ใน Transaction เดียว อัปเดต `iteration_id` ของ Story แม่ พร้อม `work_items` ลูกทั้งหมดที่ `parent_id = storyId AND deleted_at IS NULL`, เพิ่ม `version = version + 1`, บันทึก `work_item_history` ทุกใบ และ Publish `ITEM_UPSERTED` เพื่ออัปเดตบอร์ดเรียลไทม์
- **Drag-to-Reassign on Capacity Bar (`PATCH /api/v1/work-items/:id/reassign`) (`US-14`)**:
  - ตรวจสิทธิ์ `work_item.reassign`, อัปเดต `assignee_id` + `version + 1` + `work_item_history`, Publish `ITEM_UPSERTED`, แล้วให้ Frontend คำนวณ Capacity Bar ใหม่ทันที

---

## 2. Personal "My Work" & Privacy-Preserving Cross-Project Overlap (`US-24`, `US-25`)
- **My Work Grouped by Project (`GET /api/v1/my-work`)**:
  - ดึง active `work_items` ที่ `assignee_id = actor.userId AND deleted_at IS NULL AND state <> 'CLOSED'` ข้ามทุกโปรเจกต์ที่สมาชิกสังกัด จัดกลุ่มตาม `projectId` พร้อมยอด `remainingWork` รวมต่อโปรเจกต์
- **Privacy-Preserving Overlap Masking (`maskUnauthorizedOverlapTasks`)**:
  - ก่อนส่งรายการงานเข้า `CapacityOverlapEngine.calculateCrossProjectOverlap` เมื่อผู้ดูไม่ใช่เจ้าของงาน (เช่น PM ดูทีมตนเอง):
    - ทุกงานในโปรเจกต์ที่ `PolicyEvaluator.getEffectiveVisibilityForProject(viewerPolicy, task.projectId) === 'NONE'` จะถูกแทนที่ด้วย Masked Projection: `{ id: 'masked-<idx>', projectId: 'EXTERNAL_MASKED', projectName: 'External Project (Restricted)', title: 'External Commitment' }` โดยยังคงค่า `remainingWork` และช่วงวันที่ไว้เพื่อคำนวณยอดชั่วโมงรวมและ `isOverloaded` ได้ถูกต้อง 100% โดยไม่เปิดเผยชื่อโปรเจกต์ ชื่องาน หรือรายละเอียดใดๆ ของโปรเจกต์อื่น (`PROP-PRIV-01`, `SECURITY-08`)

---

## 3. Analytics & Daily Burndown Snapshot Worker (`US-15`)
- **Ideal & Live Burndown/Burnup (`buildBurndownSeries`)**:
  - คำนวณจำนวนวันทำงาน (จันทร์–ศุกร์ หัก `team_days_off`) ตลอด Sprint เพื่อสร้าง **Ideal Trendline** ที่ลดลงเป็นเส้นตรงจาก `initialScope` ณ วันแรก จนถึง `0` ณ วันสุดท้าย (`PROP-BURN-01`)
  - ดึงจุดจริงจาก `sprint_daily_snapshots` เรียงตาม `snapshot_date ASC` และตาม **Q2 = A** หากวันนี้ยังไม่มี Snapshot หรือยังอยู่ในช่วง Sprint ให้คำนวณยอด Leaf-Level `remainingWork` / `completedWork` / `scopeWork` แบบ Real-time ต่อท้ายเป็นจุดล่าสุด (`isLiveProjection: true`)
- **Velocity & Portfolio Rollup**:
  - Velocity: รวม `storyPoints` ที่ Committed vs Completed (`state === 'CLOSED'`) และ `completedWork` ของแต่ละ Sprint
  - Portfolio Rollup (`analytics.view_portfolio`): รวมยอด Leaf-Level Tasks ใต้ `EPIC` → `FEATURE` → `STORY` ข้ามทุกโปรเจกต์ที่ผู้ดูมีสิทธิ์เห็น (`ALL_TEAMS` สำหรับ Executive/Admin)
- **Daily Burndown Snapshot Job (`runDailyBurndownSnapshotJob`, PG Advisory Lock `1003`)**:
  - รันใน `apps/api/src/worker.ts` หา Sprint ที่มี `status = 'ACTIVE'`, คำนวณยอด Leaf-Level (`totalRemainingWork`, `totalCompletedWork`, `totalScopeWork`) แล้ว Upsert ลง `sprint_daily_snapshots` สำหรับวันที่ปัจจุบัน (`YYYY-MM-DD`)

---

## 4. สมบัติการทดสอบเชิงคุณสมบัติ (Testable Properties — MANDATORY per `PBT-01`)

| Component | Property ID | หมวดหมู่ (`PBT-01`) | นิยามสมบัติที่ต้องเป็นจริงเสมอ |
|---|---|---|---|
| **OverlapPrivacyMasker (`maskUnauthorizedOverlapTasks`)** | `PROP-PRIV-01` | **Invariant (Security / Conservation)** | เมื่อ PM ดูไทม์ไลน์สมาชิกที่มีงานในโปรเจกต์ที่ PM ไม่มีสิทธิ์ ผลลัพธ์ต้องไม่มี `projectId`/`projectName`/`title` จริงของโปรเจกต์นั้นหลุดออกมาเลย แต่ยอดรวม `totalRemainingHours` และวัน `isOverloaded` ต้องเท่ากับข้อมูลจริงทุกประการ |
| **BurndownEngine (`buildIdealBurndownSeries`)** | `PROP-BURN-01` | **Invariant (Monotonicity & Boundary)** | สำหรับ Sprint ที่มีวันทำงาน $N \ge 1$ และ `initialScope >= 0` เส้น Ideal Trendline ต้องเริ่มที่ `initialScope` (หรือลดสม่ำเสมอไม่เพิ่มขึ้นเลย `ideal[i+1] <= ideal[i]`), ไม่ติดลบ (`>= 0`) และจบที่ `0` ณ วันสุดท้ายเสมอ |
| **Docker/Caddy/Backup/CI Infrastructure** | `N/A` | *No PBT properties identified* | ไฟล์ Infrastructure, Backup scripts และ GitHub Actions Workflow ตรวจสอบด้วย static validation / shell syntax check (`bash -n`) และการทดสอบระบบจริง (`PBT-10`) |
