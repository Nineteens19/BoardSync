# แผนการออกแบบโครงสร้างพื้นฐาน — Unit 1: `unit-1-shared-foundation` (Infrastructure Design Plan)

เอกสารนี้กำหนดขั้นตอนการออกแบบ **Shared Infrastructure** ของทั้งระบบ BoardSync (4 Containers ใน `docker-compose.yml`, Private Network, TLS Reverse Proxy, Automated Encrypted PostgreSQL Backup, Optional Monitoring Stack และ GitHub Actions CI/CD พร้อมนำขึ้น Git) กรุณาตอบคำถาม 2 ข้อสุดท้ายก่อนเริ่มเขียนโค้ดหลังแท็ก `[Answer]:` ครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบด้าน Reverse Proxy/TLS และ Backup Storage ทั้ง 2 ข้อ
- [x] **Step 2**: สร้าง `aidlc-docs/construction/shared-infrastructure.md` ระบุ Shared Infrastructure ที่ใช้ร่วมกันทุก Unit (Docker Compose 4 Containers + Network Isolation + Optional Monitoring Profile + GitHub Actions CI/CD + Cloud Multi-Zone Migration Path)
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/infrastructure-design/infrastructure-design.md` ระบุรายละเอียด PostgreSQL 16 TLS, Dual DB Roles, Encrypted Backup/Restore Pipeline, Resource Limits และ Secret Management (`SECURITY-01..10`)
- [x] **Step 4**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/infrastructure-design/deployment-architecture.md` ระบุ Deployment Topology (Self-Hosted Docker Compose → Single-Region Multi-Zone Cloud), Version-Pinned Rollback Runbook และ Recovery Runbook (`RESILIENCY-04`, `08`, `11..13`)
- [x] **Step 5**: ตรวจสอบความสอดคล้องกับ Extensions (`SECURITY`, `RESILIENCY`) และนำเสนอขออนุมัติก่อนเข้าสู่ **Code Generation (`unit-1-shared-foundation`)**

---

## 2. คำถามเพื่อยืนยันโครงสร้างพื้นฐาน (Infrastructure Design Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ทั้ง 2 ข้อครับ

### Question 1: Reverse Proxy และระบบจัดการ HTTPS/TLS (`SECURITY-01`, `SECURITY-02`, `SECURITY-04`)
สำหรับ Container `proxy` ที่ใช้เสิร์ฟ Frontend Static และ Proxy ไปยัง `/api` กับ `/ws` เมื่อนำไป Host ภายนอก ต้องการใช้ตัวใด?

A) **Caddy (`caddy:2.9.1-alpine`) (แนะนำสำหรับ Self-Hosted)**: ออกและต่ออายุ Let's Encrypt HTTPS อัตโนมัติทันทีเมื่อตั้งชื่อโดเมน รองรับ Internal TLS อัตโนมัติตอนทดสอบในเครื่อง ตั้งค่า Security Headers และ JSON Access Logs ได้สะอาดและดูแลง่ายมาก

B) **Nginx (`nginx:1.27.4-alpine`)**: ใช้ไฟล์ TLS Certificate ที่คุณจัดเตรียมเอง (หรือใช้ Certbot แยกต่างหาก) พร้อมคอนฟิก Nginx Reverse Proxy มาตรฐาน

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 2: ปลายทางจัดเก็บ Encrypted PostgreSQL Backups (`RESILIENCY-12`)
ไฟล์ Backup ที่เข้ารหัส AES-256 (ตามเป้าหมาย RPO ≤ 1 ชม.) ต้องการจัดเก็บไว้ที่ใด?

A) **Local Mounted Host Volume (`./backups`) + Optional Off-Site Sync Hook (แนะนำ)**: เก็บบนดิสก์โฮสต์พร้อม Retention Policy (รายชั่วโมง 24 ชุด + รายวัน 30 ชุด) และรองรับ Env Var สำหรับซิงค์สำเนาออกนอกเครื่อง (เช่น S3-compatible / `rclone`) เมื่อคุณพร้อมเปิดใช้

B) **Local Mounted Host Volume (`./backups`) เพียงอย่างเดียวก่อน**

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
