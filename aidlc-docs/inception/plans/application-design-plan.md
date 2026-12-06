# แผนการออกแบบโครงสร้างแอปพลิเคชัน — BoardSync (Application Design Plan)

เอกสารนี้กำหนดขั้นตอนการออกแบบองค์ประกอบหลักของระบบ (**Components, Interfaces, Service Layer และ Dependencies**) ก่อนแบ่ง Units of Work กรุณาตอบคำถามเชิงสถาปัตยกรรม 5 ข้อด้านล่างหลังแท็ก `[Answer]:` ให้ครบถ้วนครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบเชิงสถาปัตยกรรมทั้ง 5 ข้อและยืนยันแนวทางการออกแบบ
- [x] **Step 2**: สร้าง `aidlc-docs/inception/application-design/components.md` ระบุ Component หลักทั้งฝั่ง Shared Domain, Backend Modules, Worker และ Frontend SPA พร้อมขอบเขตความรับผิดชอบและระดับ Workload Criticality (`RESILIENCY-01`)
- [x] **Step 3**: สร้าง `aidlc-docs/inception/application-design/component-methods.md` ระบุ Method Signatures, Input/Output Contracts ของแต่ละ Component (โดยเก็บ Detailed Business Rules ไว้สำหรับขั้น Functional Design)
- [x] **Step 4**: สร้าง `aidlc-docs/inception/application-design/services.md` ระบุ Service Layer, การประสานงานข้ามโมดูล (Orchestration Patterns เช่น Optimistic Move + WS Broadcast, Project Invite Lifecycle, Cross-Project Overlap Aggregation, Atomic Story Sprint Move) และโมดูลความปลอดภัย (`SECURITY-11`)
- [x] **Step 5**: สร้าง `aidlc-docs/inception/application-design/component-dependency.md` ระบุ Dependency Matrix, Communication Patterns และ Data Flow Diagrams (พร้อม Text Alternative ตาม Content Validation)
- [x] **Step 6**: สร้าง `aidlc-docs/inception/application-design/application-design.md` เพื่อรวบรวมเอกสารออกแบบทั้งหมดเป็นภาพรวมฉบับเดียว
- [x] **Step 7**: ตรวจสอบความครบถ้วน สอดคล้องกับ `requirements.md`, `stories.md` และ Extensions (`SECURITY`, `PBT`, `RESILIENCY`) แล้วนำเสนอขออนุมัติ

---

## 2. คำถามเพื่อยืนยันการตัดสินใจเชิงสถาปัตยกรรม (Application Design Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ให้ครบทั้ง 5 ข้อครับ

### Question 1: รูปแบบโครงสร้าง Backend Modules (Backend Architectural Style)
ต้องการวางโครงสร้างโมดูลฝั่ง Backend (Fastify + TypeScript) ในรูปแบบใด?

A) **Modular Monolith แยกตาม Domain Modules (แนะนำ)**: แยกโมดูลชัดเจนภายใน Fastify (`auth`, `rbac`, `projects`, `work-items`, `sprints-capacity`, `board-lexorank`, `realtime`, `audit`) + แพ็กเกจ Pure Domain ที่แชร์กับ Frontend (`packages/shared`) เหมาะกับการรัน Self-hosted Docker Compose และขยาย Stateless Multi-Zone ได้ง่าย

B) **Strict Hexagonal / Clean Architecture**: แยกโฟลเดอร์ Domain / Application / Ports / Adapters เข้มงวดทุกโมดูลใน Fastify Service เดียว

C) **Microservices แยก Service ตั้งแต่ต้น**: แยก Auth Service, Board Service และ Realtime Service เป็นหลาย Container อิสระ

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 2: ชั้นการเข้าถึงฐานข้อมูล (ORM & PostgreSQL Access Layer)
ต้องการใช้เครื่องมือใดสำหรับเชื่อมต่อและจัดการ Migration ของ PostgreSQL 16 (ที่ต้องรองรับ `COLLATE "C"`, Partial Composite Index และ Optimistic Locking)?

A) **Drizzle ORM + `pg` (แนะนำ)**: Type-safe SQL ที่เขียนใกล้เคียง PostgreSQL จริง รองรับ `COLLATE "C"`, Partial Indexes, Conditional `UPDATE ... WHERE version = ...` และ Append-only Audit SQL ได้ตรงจุดและประสิทธิภาพสูง

B) **Prisma ORM + Raw SQL Migrations**: ใช้ Prisma Client เป็นหลัก และเขียน Custom SQL Migration เสริมสำหรับ `COLLATE "C"` และ Partial Index

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 3: กลไก Pub/Sub สำหรับ Real-Time WebSocket (รองรับ Single-Region Multi-Zone)
เพื่อให้ WebSocket Broadcast ทำงานได้แบบ Stateless แม้ในอนาคตจะขยาย API มากกว่า 1 Instance ต้องการใช้กลไก Pub/Sub ใด?

A) **PostgreSQL `LISTEN/NOTIFY` Pub/Sub Adapter (แนะนำสำหรับเริ่มใช้เอง)**: ใช้ PostgreSQL ที่มีอยู่แล้วเป็นตัวกลางกระจาย Event ข้าม Instance โดยไม่ต้องดูแล Redis เพิ่มใน Docker Compose ระยะแรก และสามารถสลับเป็น Redis Adapter ได้ในอนาคตผ่าน Interface เดียวกัน

B) **Redis Pub/Sub + Cache ตั้งแต่เริ่มต้น**: เพิ่ม Redis Container ใน Docker Compose เพื่อใช้พร้อมกันทั้ง WebSocket Pub/Sub, Rate Limiting Store และ Session/Brute-force Cache

C) **In-Memory Event Bus** ภายใน Node.js Process เดียว (เรียบง่ายที่สุด แต่จำกัดไว้ 1 API Instance จนกว่าจะต่อ Pub/Sub ภายนอก)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 4: ความสัมพันธ์ระหว่าง Team และ Project (Team vs Project Hierarchy)
จากความต้องการให้ PM เปิด Project ใหม่ เชิญสมาชิกเข้า Project และให้คนทำงานดูหน้า "งานของฉัน (My Work)" แยกตาม Project พร้อมเห็นการซ้อนทับข้าม Project ต้องการวางโครงสร้างความสัมพันธ์ระหว่าง Team กับ Project แบบใด?

A) **Multi-Project Workspace (Team ดูแลหลาย Projects + Invite ข้ามทีมได้ — แนะนำ)**: มีทั้งตาราง `teams` และ `projects` โดย Board Columns, Swimlanes, Sprints และ Work Items ผูกอยู่กับ `project_id` (และอ้างอิง `team_id` เจ้าของ) สมาชิกสามารถถูก Invite เข้าหลาย Project และถือ Role แยกตามแต่ละ Project ได้

B) **Project = Team (รวมเป็น Entity เดียวแบบ 1-to-1)**: ใช้คำว่า Project/Workspace แทน Team ทั้งระบบ เพื่อลดความซับซ้อนของตารางสิทธิ์และการตั้งค่า

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 5: รูปแบบการรัน Background Worker (LexoRank Rebalancer & Daily Burndown Snapshot)
งานเบื้องหลัง (ตรวจจับ `minorLength > 24` เพื่อ Rebalance คอลัมน์, เก็บ Daily Burndown Snapshot และเคลียร์คำเชิญ/Session หมดอายุ) ควรรันแบบใด?

A) **Dedicated Worker Process Container (แนะนำ)**: สร้างจาก Docker Image เดียวกับ API แต่รันคำสั่ง `worker` แยก Container ใน Docker Compose พร้อมใช้ PostgreSQL Advisory Lock ป้องกันการทำงานซ้ำซ้อน เพื่อไม่ให้กระทบ Latency ของ API/WebSocket

B) **In-Process Scheduled Jobs**: รัน Cron/Interval ภายใน API Process โดยใช้ PostgreSQL Advisory Lock คุมให้รันเพียง 1 Instance

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
