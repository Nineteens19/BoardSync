# แผนการออกแบบเชิงฟังก์ชัน — Unit 2: `unit-2-identity-projects-rbac` (Functional Design Plan)

เอกสารนี้กำหนดขั้นตอนการออกแบบ **Domain Models, Business Logic, Business Rules, Testable Properties (`PBT-01`) และ Frontend Components** สำหรับ **Unit 2 (`unit-2-identity-projects-rbac`)** ซึ่งครอบคลุม **8 User Stories** (`US-01`..`US-07`, `US-23`) ทั้งฝั่ง Backend (`apps/api`) และ Frontend (`apps/web`) กรุณาตอบคำถาม 3 ข้อด้านล่างหลังแท็ก `[Answer]:` ครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบทั้ง 3 ข้อและยืนยันกติกา Auth/MFA, Project Invite และ UI Design
- [x] **Step 2**: สร้าง `aidlc-docs/construction/unit-2-identity-projects-rbac/functional-design/domain-entities.md` อธิบายการใช้งาน Entities ที่ Unit 2 เป็นเจ้าของ (`users`, `user_sessions`, `roles`, `role_permissions`, `user_global_roles`, `teams`, `team_members`, `projects`, `project_members`, `project_invitations`) และ DTOs
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-2-identity-projects-rbac/functional-design/business-logic-model.md` ออกแบบ Flow เชิงลึก (Login + Argon2id + Breached Password Check + Brute-force Lockout, TOTP MFA Enroll/Verify/Recovery, Session Rotation/Revocation, Custom Role CRUD, Multi-Team & Project Creation + Invite Lifecycle) พร้อมระบุ **Testable Properties (`PBT-01`)**
- [x] **Step 4**: สร้าง `aidlc-docs/construction/unit-2-identity-projects-rbac/functional-design/business-rules.md` ระบุ Validation Rules, Privilege Escalation Guard, Last-Admin Protection, IDOR Prevention (`SECURITY-06`, `08`, `12`) และ Error Scenarios
- [x] **Step 5**: สร้าง `aidlc-docs/construction/unit-2-identity-projects-rbac/functional-design/frontend-components.md` ออกแบบโครงสร้าง React Components, Zustand Stores, Bilingual `react-i18next` (`th`/`en`), `data-testid` Naming Convention และ API Integration Points สำหรับ AppShell, Login/MFA, Admin RBAC Matrix และ Project/Invite UI
- [x] **Step 6**: ตรวจสอบความสอดคล้องกับ Extensions (`SECURITY`, `PBT-01`, `RESILIENCY`) และนำเสนอขออนุมัติก่อนเข้าสู่ขั้น NFR Requirements / Code Generation

---

## 2. คำถามเพื่อยืนยันการออกแบบ Unit 2 (Functional Design Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ให้ครบทั้ง 3 ข้อครับ

### Question 1: วิธีสร้างบัญชี Admin คนแรกตอนติดตั้งระบบ (`SECURITY-09`, `SECURITY-12`)
เนื่องจากระบบห้ามมีรหัสผ่าน Default Hardcoded ต้องการวิธี Bootstrap บัญชี Admin คนแรกแบบใด?

A) **CLI Bootstrap Script (`pnpm db:bootstrap-admin`) อ่านจาก Env Var ชั่วคราว (แนะนำ)**: อ่าน `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` สร้าง Admin ครั้งแรก (Idempotent — ไม่สร้างซ้ำถ้ามี Admin อยู่แล้ว) และบังคับลงทะเบียน TOTP MFA ทันทีตอนล็อกอินครั้งแรก ปลอดภัยสูงสุดสำหรับ Self-hosted Docker

B) **First-Run Web Setup Wizard**: แสดงหน้าสร้าง Admin ผ่านเว็บเฉพาะเมื่อตาราง `users` มี 0 แถว และปิด Route นั้นถาวรทันทีเมื่อสร้างสำเร็จ

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]:  A

---

### Question 2: การค้นหาสมาชิกและการแจ้งเตือนคำเชิญเข้า Project (`US-23`)
เมื่อ PM กดเชิญสมาชิกเข้า Project ต้องการให้ค้นหาผู้ใช้และแจ้งเตือนคำเชิญแบบใด?

A) **Directory Autocomplete (ค้นหาจากผู้ใช้ Active ในระบบด้วยชื่อ/อีเมล) + In-App Notification Bell (แนะนำ)**: ใช้งานได้ทันทีบน Self-hosted โดยไม่ต้องตั้งค่า SMTP Server ภายนอก ผู้รับเห็นป้ายแจ้งเตือนบน Notification Bell และกด Accept/Decline ได้ทันที (พร้อมบันทึก Audit Log)

B) **กรอกอีเมลตรงๆ + ส่งอีเมลแจ้งเตือนผ่าน SMTP** (ต้องตั้งค่า SMTP credentials เพิ่มใน `.env`)

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 3: โทนดีไซน์หน้าจอ Frontend (`apps/web`)
ต้องการแนวทางการออกแบบ UI สำหรับ AppShell, Admin RBAC Matrix, Project/Invite และหน้าบอร์ดใน Unit ถัดไปแบบใด?

A) **Modern Enterprise Clean (Light Mode ค่าเริ่มต้น + สลับ Dark Mode ได้ — แนะนำ)**: โทน Slate/Indigo สะอาดอ่านง่ายสไตล์ Linear / Azure DevOps สมัยใหม่ รองรับฟอนต์ภาษาไทยที่คมชัด (IBM Plex Sans Thai / Inter) และป้ายสถานะสีชัดเจนสำหรับ Role/Capacity/WIP

B) **Dark-First Workspace**: โทนมืดเป็นค่าเริ่มต้นสำหรับทีมพัฒนา

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
