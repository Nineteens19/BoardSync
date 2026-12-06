# ชั้นบริการและการประสานงานข้ามโมดูล — BoardSync (Services & Orchestration)

เอกสารนี้อธิบายรูปแบบการประสานงาน (Service Orchestration) ของเวิร์กโฟลว์หลักในระบบ รวมถึงขอบเขตโมดูลความปลอดภัย (`SECURITY-11`) และความทนทาน (`RESILIENCY-10`)

---

## 1. แผนผังชั้นบริการ (Service Layer Architecture)

1. **Ingress & Security Guard Layer** (Dedicated Security Module — `SECURITY-11`):
   - **Reverse Proxy (Nginx/Caddy)**: จัดการ TLS 1.2+, HTTP Security Headers (`SECURITY-04`), Access Logging (`SECURITY-02`) และ Request Body Size Limit
   - **Fastify PreHandler Pipeline**: `CorrelationIdPlugin` → `RateLimitPlugin` → `SessionAuthGuard` (Deny-by-default) → `ZodSchemaValidator` → `RbacObjectGuard` (ตรวจสิทธิ์ Resource-level ป้องกัน IDOR)
2. **Application Service Layer (Orchestrators)**:
   - ประสานงานข้าม Domain Modules ภายใต้ Database Transaction (`db.transaction(...)`) และเรียก Pure Logic จาก `packages/shared`
   - ทุก Mutation สำคัญจะเขียน `AuditService.record(...)` ใน Transaction เดียวกันหรือแบบรับประกันความสอดคล้อง แล้วค่อย Publish `RealtimeEventBus.publish(...)` หลัง Transaction Commit สำเร็จ (ป้องกัน Ghost Events หาก Transaction Rollback)
3. **Persistence & Event Layer**:
   - **Drizzle ORM + `pg` Pool** (Bounded Connection Pool พร้อม Explicit Query Timeout ตาม `RESILIENCY-10`)
   - **PgNotifyEventBus** (ใช้ Dedicated Listen Client แยกจาก Query Pool พร้อม Auto-reconnect)

---

## 2. ลำดับการประสานงานหลัก (Key Orchestration Flows)

### Flow A: ลากวางการ์ดแบบ Optimistic UI + Optimistic Locking + Real-Time Broadcast (`US-17`, `US-18`, `US-20`, `US-21`)
1. **Frontend (`KanbanBoard2DView`)**: `monitorForElements` ตรวจจับ Drop Target (4 กรณี), หาเพื่อนบ้าน `prev`/`next` จากรายการที่มองเห็น (Filter-safe), เรียก `LexoRankEngine.rankBetween(prev, next)`, อัปเดต Zustand Store ทันทีผ่าน `ReplayQueueStateMachine.applyOptimisticMove(...)` และอัปเดต Capacity Bar หากเปลี่ยน Assignee
2. **Backend (`BoardService.moveCard`)**:
   - ตรวจสิทธิ์ `RbacService` (สิทธิ์ย้ายงานตนเอง vs งานทีม + ยืนยันสมาชิกใน Project)
   - ตรวจสอบ Column/Swimlane และ Soft WIP Limit (คำนวณ Flag `wipExceeded` โดยไม่บล็อก)
   - รัน Conditional Update ใน PostgreSQL:
     `UPDATE work_items SET column_id = $1, swimlane_id = $2, rank_code = $3, version = version + 1, updated_at = NOW() WHERE id = $4 AND version = $5 RETURNING *`
   - **กรณี 0 แถว (Version Conflict)**: คืน `409 Conflict` พร้อมสถานะการ์ดล่าสุด → Frontend เรียก `rollbackOptimisticMove` และแจ้งเตือนผู้ใช้
   - **กรณีชน Unique Constraint `(column_id, rank_code)`**: Backend ล็อกคอลัมน์หรืออ่านเพื่อนบ้านล่าสุดแล้วคำนวณ `rankBetween` ใหม่ (สูงสุด 3 รอบ; หากพบ Duplicate Rank สั่ง `rebalanceColumn` แล้วลองใหม่)
   - บันทึก `work_item_history` + `audit_logs` และ Commit Transaction
3. **Realtime Dispatch (`RealtimeGateway`)**:
   - Publish `WORK_ITEM_MOVED` (พร้อม `version` ใหม่) ผ่าน `PgNotifyEventBus`
   - ทุก API Instance รับ Notify แล้ววนตรวจ `PolicyEvaluator.canViewWorkItem(...)` ของแต่ละ WebSocket Client ในห้อง Project นั้น ก่อนส่งให้เฉพาะผู้ที่มีสิทธิ์มองเห็น (`SECURITY-08`)

### Flow B: เปิด Project ใหม่และวงจรคำเชิญสมาชิก (`US-23`)
1. **สร้าง Project (`ProjectTeamService.createProject`)**:
   - ตรวจสิทธิ์ `project.create` ผ่าน `RbacService`
   - ใน Transaction เดียว: สร้างแถว `projects`, ผูกผู้สร้างเป็นสมาชิก Project พร้อม Role เจ้าของ/PM, สร้าง Default `board_columns` (To Do, In Progress, Review, Done) และ Default `swimlanes` (Expedite, Standard) พร้อมบันทึก `AuditService.record`
2. **ส่งคำเชิญ (`ProjectTeamService.inviteMemberToProject`)**:
   - ตรวจสิทธิ์ `project.invite_member` ใน Project นั้น
   - เรียก `PolicyEvaluator.canAssignRole(...)` ป้องกัน Privilege Escalation (ห้ามเชิญด้วยสิทธิ์สูงกว่าที่ผู้เชิญได้รับอนุญาต)
   - สร้างแถว `project_invitations` สถานะ `PENDING` พร้อม `expires_at`, แจ้งเตือนผู้รับแบบเรียลไทม์ผ่านช่อง User Notification และบันทึก Audit Log
3. **ตอบรับคำเชิญ (`respondToInvitation`)**:
   - ตรวจว่าผู้เรียกคือผู้รับคำเชิญตัวจริง, สถานะเป็น `PENDING` และยังไม่หมดอายุ
   - ใน Transaction เดียว: เปลี่ยนสถานะเป็น `ACCEPTED` และเพิ่มแถวใน `project_members` พร้อม Role ที่ระบุ → Project ปรากฏในหน้า **My Work** ของผู้รับทันที

### Flow C: หน้าจอ "งานของฉัน (My Work)" แยกตาม Project และการตรวจจับงานซ้อนทับ (`US-24`, `US-25`)
1. **ดึงข้อมูลส่วนตัว (`SprintCapacityService.getMyWorkByProject` & `getMyOverlapTimeline`)**:
   - Query เฉพาะ Work Items ที่ `assignee_id = currentUserId` ภายในโปรเจกต์ที่ผู้ใช้ยังมีสิทธิ์สมาชิก Active (`SECURITY-08`)
   - ดึง `sprint_iterations`, `team_capacities`, `team_days_off` และ `member_days_off` ของผู้ใช้ข้ามทุก Project/Team ในช่วงวันที่ที่ร้องขอ
   - เรียก `CapacityOverlapEngine.calculateCrossProjectOverlap(...)`:
     - กำหนดช่วงเวลาของแต่ละ Leaf Task จาก `planned_start_date`–`due_date` (Fallback ไปใช้ `sprint.start_date`–`sprint.end_date`)
     - รวมภาระชั่วโมงเฉลี่ยต่อวันข้ามทุก Project เทียบกับกำลังการผลิตสุทธิต่อวัน (หักวันหยุด/วันลา)
     - ส่งกลับรายการงานจัดกลุ่มตาม Project + แผนภาพช่วงวันซ้อนทับ (Overlapping Intervals) + วันที่มีสถานะ `OVERLOADED`
2. **การป้องกันความลับข้ามโปรเจกต์เมื่อ PM ดูภาพรวมทีม (`SECURITY-08`)**:
   - เมื่อ PM ของ Project A เรียกดู Capacity ของสมาชิก X ซึ่งมีงานชนกับ Project B ที่ PM ไม่มีสิทธิ์มองเห็น Service จะส่งกลับเฉพาะ **Aggregate External Load (`externalAllocatedHours`, `hasCrossProjectConflict: true`)** โดยไม่ส่งชื่อโปรเจกต์ ชื่อการ์ด หรือรายละเอียดใดๆ ของ Project B ออกไปเด็ดขาด

### Flow D: การย้าย Story พร้อม Task ลูกข้าม Sprint แบบ Atomic (`US-14`)
1. ตรวจสิทธิ์แก้ไขใน Project และยืนยันว่า `targetSprintId` (หากไม่ใช่ `null`/Backlog) อยู่ใน Project เดียวกัน
2. ใน Transaction เดียว: อัปเดต `iteration_id` และเพิ่ม `version` ของ `STORY` พร้อม `TASK` ลูกทั้งหมดที่ผูกกับ `parent_id = storyId`
3. บันทึก History/Audit และ Publish Event อัปเดตบอร์ดและ Capacity ของทั้ง Sprint ต้นทางและปลายทาง

### Flow E: การซิงค์เมื่อเปิดบอร์ดครั้งแรกและเมื่อ WebSocket หลุด (`US-22`)
1. **Client (`RealtimeSyncClient`)**:
   - Initial Load: เรียก `GET /board/snapshot` เพื่อเรนเดอร์ทันที → เปิด `WSS /ws/v1/boards` เข้าสู่สถานะ `BUFFERING` → เรียก `GET /board/snapshot` รอบสอง → ส่งเข้า `ReplayQueueStateMachine.onSnapshotLoaded` เพื่อทับ State และ Replay เฉพาะ Event ที่ `event.version > snapshot.version` → เข้าสู่โหมด `LIVE`
   - On Reconnect: เข้าสู่ `BUFFERING` → Fetch Full Snapshot → Replace State → Replay `version > snapshot.version` → `LIVE`

### Flow F: Background LexoRank Rebalancing (`US-18`)
1. **Worker (`LexoRankRebalancerJob`)** ขอ PostgreSQL Advisory Lock (ไม่ทับซ้อนกันระหว่าง Worker)
2. ค้นหา `column_id` ที่มี `work_items` ซึ่งส่วน Minor ของ `rank_code` ยาวเกิน 24 ตัวอักษร
3. สำหรับแต่ละคอลัมน์ใน Transaction เดียว: อ่านการ์ดทั้งหมดแบบ `ORDER BY rank_code ASC, id ASC FOR UPDATE`, เรียก `LexoRankEngine.generateRebalancedRanks(count, nextBucket)`, อัปเดตชุด Rank ใหม่แบบ Batch (สลับ Bucket เพื่อหลีกเลี่ยง Unique Constraint Collision ระหว่างอัปเดต) และ Publish `BOARD_REBALANCED` ผ่าน `RealtimeEventBus`
