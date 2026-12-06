# แผนประเมินความต้องการเชิงคุณภาพและเทคโนโลยี — Unit 1: `unit-1-shared-foundation` (NFR Requirements Plan)

เอกสารนี้กำหนดขั้นตอนประเมิน NFR และยืนยันการเลือกใช้เทคโนโลยี (**Tech Stack Decisions**) สำหรับ **Unit 1 (`unit-1-shared-foundation`)** ซึ่งจะเป็นมาตรฐานกลางของทั้ง Monorepo (ครอบคลุม `SECURITY-01..15`, `PBT-09` และ `RESILIENCY-01..15`) กรุณาตอบคำถาม 3 ข้อด้านล่างหลังแท็ก `[Answer]:` ครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบด้าน NFR ทั้ง 3 ข้อและยืนยันข้อกำหนดร่วมกับ `requirements.md`
- [x] **Step 2**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/nfr-requirements/nfr-requirements.md` กำหนดตัวเลขเป้าหมาย Performance, Scalability, Availability/SLA/RTO/RPO, Security Baseline (`SECURITY-01..15`) และ Reliability/Maintainability
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/nfr-requirements/tech-stack-decisions.md` ยืนยันเวอร์ชันไลบรารีที่ Pinned แน่นอน (Node.js LTS, TypeScript, Fastify, Drizzle ORM, PostgreSQL 16, Pino, Zod, Argon2, Vitest และ **`fast-check` ตามกฎบังคับ `PBT-09`**) พร้อมเหตุผลและทางเลือกที่พิจารณา
- [x] **Step 4**: ตรวจสอบความสอดคล้องกับ Extensions (`PBT-09`, `SECURITY`, `RESILIENCY`) และนำเสนอขออนุมัติก่อนเข้าสู่ขั้น NFR Design

---

## 2. คำถามเพื่อยืนยันข้อกำหนด NFR (NFR Requirements Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ให้ครบทั้ง 3 ข้อครับ

### Question 1: การบังคับใช้ TLS ระหว่าง API/Worker กับ PostgreSQL (`SECURITY-01`)
เพื่อให้สอดคล้องกับกฎ `SECURITY-01` (Encryption in Transit TLS 1.2+) สำหรับการเชื่อมต่อฐานข้อมูล PostgreSQL ใน Docker Compose ต้องการแนวทางใด?

A) **บังคับ TLS 1.2+ ใน Production Compose พร้อมสคริปต์สร้าง Internal CA/Cert อัตโนมัติ (แนะนำ)**: ใช้ `sslmode=require` (หรือ `verify-full`) ใน `docker-compose.yml` สำหรับขึ้นโฮสต์จริง เพื่อให้ตรงตาม `SECURITY-01` 100% และมีไฟล์ `docker-compose.dev.yml` แยกเฉพาะสำหรับรันพัฒนาในเครื่องได้สะดวก

B) **ใช้ TLS 1.2+ เฉพาะเมื่อต่อ Managed PostgreSQL ภายนอก**: โดยใน Docker Compose ภายในใช้การแยก Private Network อย่างเดียว

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 2: การรวมศูนย์ Logs และ Monitoring Dashboard ในระยะ Self-Hosted (`SECURITY-03`, `RESILIENCY-05`)
ต้องการจัดโครงสร้าง Centralized Logging และ Metrics Monitoring ใน `docker-compose.yml` แบบใด?

A) **Optional Monitoring Profile (`--profile monitoring` — แนะนำ)**: รันโหมดปกติใช้ 4 Containers ที่เบาและประหยัดทรัพยากร (Pino JSON stdout + log rotation + `/metrics` endpoint) และสามารถเปิด Stack รวมศูนย์ครบชุด (**Prometheus + Grafana + Loki + Promtail** พร้อม Dashboard สำเร็จรูปและ Security/Resiliency Alert Rules) ได้ทันทีด้วย `docker compose --profile monitoring up`

B) **เปิด Prometheus + Grafana + Loki ตลอดเวลาเป็นค่าเริ่มต้น** ทุกครั้งที่รัน `docker compose up`

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 3: นโยบายจำนวนรอบสุ่มและ Seed ของ Property-Based Testing (`PBT-08`)
สำหรับการรัน `fast-check` ใน Vitest ทั้งในเครื่องพัฒนาและใน GitHub Actions CI ต้องการตั้งค่าอย่างไร?

A) **Adaptive Runs + Automatic Seed Logging (แนะนำ)**: รัน `100` รอบต่อ Property ในเครื่อง Local เพื่อความรวดเร็ว และ `250` รอบต่อ Property ใน GitHub Actions CI พร้อมตั้งค่าให้พิมพ์และบันทึกค่า `seed` อัตโนมัติทุกครั้งที่รันหรือเมื่อล้มเหลวเพื่อทำซ้ำได้ทันที

B) **Fixed Seed คงที่ `100` รอบ** ทั้งใน Local และ CI เพื่อให้ผลลัพธ์เหมือนเดิมทุกครั้ง

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
