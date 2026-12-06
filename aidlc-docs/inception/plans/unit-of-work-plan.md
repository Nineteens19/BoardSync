# แผนการแบ่งหน่วยการทำงาน — BoardSync (Unit of Work Plan)

เอกสารนี้กำหนดขั้นตอนการแบ่งระบบ **BoardSync** ออกเป็น **Units of Work** (หรือ Logical Modules สำหรับ Modular Monolith) เพื่อใช้เป็นแผนเดินหน้าในระยะ **CONSTRUCTION PHASE** กรุณาตอบคำถาม 4 ข้อด้านล่างหลังแท็ก `[Answer]:` ให้ครบถ้วนครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบการแบ่ง Units ทั้ง 4 ข้อและยืนยันขอบเขตหน่วยการทำงาน
- [x] **Step 2**: สร้าง `aidlc-docs/inception/application-design/unit-of-work.md` ระบุนิยาม ขอบเขต ความรับผิดชอบ และกลยุทธ์การจัดโครงสร้างโค้ด Monorepo (Greenfield Code Organization Strategy)
- [x] **Step 3**: สร้าง `aidlc-docs/inception/application-design/unit-of-work-dependency.md` ระบุ Dependency Matrix ลำดับการพัฒนา และการเชื่อมต่อระหว่าง Units/Modules
- [x] **Step 4**: สร้าง `aidlc-docs/inception/application-design/unit-of-work-story-map.md` จับคู่ User Stories ทั้งหมด (`US-01` ถึง `US-25`) เข้ากับ Units/Modules อย่างครบถ้วน 100%
- [x] **Step 5**: ตรวจสอบความครบถ้วนของขอบเขต (ไม่ตกหล่น Story ใด ไม่มี Circular Dependency) และนำเสนอขออนุมัติก่อนเข้าสู่ CONSTRUCTION PHASE

---

## 2. คำถามเพื่อยืนยันการแบ่งหน่วยการทำงาน (Unit Decomposition Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ให้ครบทั้ง 4 ข้อครับ

### Question 1: กลยุทธ์การแบ่ง Units of Work (Story Grouping & Business Domain)
ตามแนวทาง AI-DLC สำหรับ **Modular Monolith** คุณต้องการแบ่ง Units of Work สำหรับระยะ Construction ในรูปแบบใด? (หมายเหตุ: แต่ละ Unit จะผ่านวงจร Functional Design → NFR → Infra Design → Code Generation)

A) **4 Domain-Driven Units (แบ่งตามโดเมนและลำดับพึ่งพา)**:
   - `unit-1-shared-foundation`: Monorepo + `packages/shared` (LexoRank, CapacityOverlap, PolicyEvaluator, ReplayQueueSM, Zod + PBT) + PostgreSQL Schema/Migrations + Observability/Audit
   - `unit-2-identity-projects-rbac`: Auth/MFA, Custom Role Matrix, Multi-Team, เปิด Project & Invite (`US-01`..`US-07`, `US-23`)
   - `unit-3-workitems-kanban-realtime`: Hierarchy 4 ระดับ, Dual-Mode Bug, Orphan/Discussion/History, บอร์ด 2 มิติ Pragmatic DnD + Filter-safe LexoRank, Worker Rebalancer, Real-Time WebSocket Sync (`US-08`..`US-11`, `US-16`..`US-22`)
   - `unit-4-sprint-capacity-overlap-ops`: Sprint Capacity, Copy Capacity, ลากโอนงานบน Capacity Bar, **My Work แยกตาม Project + Overlap Timeline**, กราฟ Burndown/Burnup/Velocity/Rollup, Docker Compose/Backup & GitHub Actions CI/CD (`US-12`..`US-15`, `US-24`, `US-25`)

B) **3 Layer-Based Units (แบ่งตามชั้นเทคโนโลยี)**:
   - `unit-1-shared-and-database` (`packages/shared` + PostgreSQL Migrations)
   - `unit-2-backend-api-and-worker` (Fastify Modules + WebSocket + Worker)
   - `unit-3-frontend-spa-and-infra` (React SPA + Docker Compose + CI/CD)

C) **1 Unified Modular Monolith Unit (`boardsync-core`) พร้อม 6 Logical Modules ภายใน (แนะนำสำหรับลดรอบอนุมัติซ้ำซ้อน)**:
   - ออกแบบ Functional Design, NFR Requirements/Design และ Infrastructure Design ครอบคลุมทั้งระบบในชุดเดียวแบบไม่แยกซ้ำ แล้วแบ่ง Code Generation เป็นลำดับชัดเจน (Shared Pure Domain + PBT → DB Schema/Migrations → Backend API/WS/Worker → Frontend SPA → Docker Compose/Backup/CI-CD)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 2: การจัดการ Shared Domain และ Database Migrations (Dependencies & Shared Resources)
ต้องการจัดการโค้ดส่วนกลาง (`packages/shared`) และไฟล์ Migration ของ PostgreSQL อย่างไร?

A) **Centralized Shared Package + Unified Drizzle Migrations (แนะนำ)**: รวม Pure Algorithms/Zod Contracts ไว้ใน `packages/shared` แห่งเดียว และรวม Drizzle Schema + SQL Migrations ไว้ที่ `apps/api/src/db/` เพื่อรัน Migration เรียงลำดับเดียวทั้งระบบโดยไม่ชนกัน

B) **Module-Owned Migrations**: แยกไฟล์ Schema และ Migration ย่อยไว้ในโฟลเดอร์ของแต่ละโมดูล

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 3: รูปแบบการทำงานของทีมและลำดับการพัฒนา (Team Alignment & Delivery Model)
ลักษณะผู้พัฒนาที่จะนำโค้ดนี้ไปสร้างและดูแลต่อเป็นแบบใด?

A) **Full-Stack / ทีมขนาดเล็กที่พัฒนาเรียงตามลำดับ Dependency (แนะนำ)**: สร้างแกนกลาง → ฐานข้อมูล → Backend → Frontend → Docker/CI ทีละขั้นอย่างต่อเนื่องและทดสอบ Integration ร่วมกัน

B) **แยกทีม Backend และ Frontend พัฒนาคู่ขนาน**: เน้นล็อก API Contract (Zod + OpenAPI Spec) ใน `packages/shared` ก่อนเพื่อให้ฝั่ง UI สร้าง Mock พัฒนาคู่ขนานได้ทันที

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 4: โครงสร้างโฟลเดอร์และการจัดแพ็กเกจ Container (Code Organization & Technical Packaging)
ต้องการจัดรูปแบบ Docker Containers ใน `docker-compose.yml` อย่างไร?

A) **4 Containers มาตรฐาน (แนะนำ)**:
   - `proxy` (Nginx/Caddy: TLS, Security Headers, Access Logs, เสิร์ฟ Static `apps/web` และ Proxy `/api` + `/ws`)
   - `api` (Fastify Stateless HTTP + WebSocket Server)
   - `worker` (Image เดียวกับ `api` รันคำสั่ง `worker` สำหรับ LexoRank Rebalancer, Burndown Snapshot, Cleanup)
   - `postgres` (`postgres:16-alpine` แบบ Pinned Version บน Private Network + สคริปต์ Automated Encrypted Backup)

B) **3 Containers แบบกะทัดรัด**: ให้ `api` (Fastify) เสิร์ฟ Static Files ของ `apps/web` เองหลัง Reverse Proxy

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
