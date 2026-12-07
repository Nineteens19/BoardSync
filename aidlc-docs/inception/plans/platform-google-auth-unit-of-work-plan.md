# Unit of Work Plan — Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

เอกสารนี้เป็นแผนการแบ่งหน่วยพัฒนา (Units Decomposition) เพื่อใช้ดำเนินการในขั้น **CONSTRUCTION PHASE**

---

## Execution Checklist (Part 2: Generation — ดำเนินการครบถ้วนแล้ว)

- [x] Step 1: สร้าง `aidlc-docs/inception/application-design/platform-google-auth-unit-of-work.md` ระบุขอบเขต ความรับผิดชอบ แพ็กเกจที่แก้ไข และเกณฑ์สำเร็จของแต่ละ Unit
- [x] Step 2: สร้าง `aidlc-docs/inception/application-design/platform-google-auth-unit-of-work-dependency.md` แสดง Dependency Matrix และลำดับการพัฒนา/อินทิเกรต
- [x] Step 3: สร้าง `aidlc-docs/inception/application-design/platform-google-auth-unit-of-work-story-map.md` แมปทุก User Story (`US-26` – `US-37`) และ Requirements (`FR-MT-01..06`, `FR-GA-01..06`) เข้ากับ Unit อย่างครบถ้วน 100%
- [x] Step 4: ตรวจสอบความสมบูรณ์ของขอบเขตและลำดับพึ่งพาก่อนขออนุมัติเข้าสู่ **CONSTRUCTION PHASE**

---

## Decomposition Questions (กรุณาเติมตัวอักษรคำตอบหลัง `[Answer]:` ทุกข้อ)

### Question 1: การแบ่งหน่วยพัฒนา (Unit Grouping & Sequence)
ต้องการแบ่งหน่วยพัฒนาและลำดับการสร้างระหว่าง **Multi-Tenant Platform** กับ **Google / Gmail Login** อย่างไร?

A) **2 Units ตามลำดับการพึ่งพา (แนะนำ)**:
   - **Unit 5 (`unit-5-multitenant-org-platform`)**: PostgreSQL Multi-Tenant Schema & Migration สู่ `Default Organization`, 2-Tier RBAC (`Platform Super Admin` + `Org Admin`), `OrganizationsService` & Quota Enforcement, Strict Tenant Isolation ทุกโมดูล + WebSocket + `My Work`/`PM Radar`, Frontend Org Switcher + Platform Console + Org Settings (TH/EN)
   - **Unit 6 (`unit-6-google-oauth-account-security`)**: `user_oauth_identities` + nullable `password_hash`, `GoogleOAuthService` (PKCE `S256` + AES-256-GCM State Cookie + Built-in `node:crypto` JWKS Verify + Timeout/Retry), Account Resolution (Linked → Auto-Link → Org Invite → Org Domain Auto-Join → Fail-Closed), TOTP MFA Enforcement, Login Button & `/settings/security` Link/Unlink/Set-Password, `.env.example`/`docker-compose.yml` & Google Cloud Setup Guide

B) **สลับลำดับ (ทำ Google OAuth ก่อน → ทำ Multi-Tenant ทีหลัง)**: ทำ Google OAuth ให้ใช้งานได้ก่อนแล้วค่อยปรับโครงสร้าง Multi-Tenant ภายหลัง *(หมายเหตุ: จะต้องแก้โค้ด Google OAuth ซ้ำอีกรอบเมื่อเพิ่ม `organization_id` และนโยบายโดเมนรายองค์กร)*

C) **รวมเป็น 1 Unit เดียว (`unit-5-platform-and-google-auth`)**: ออกแบบและสร้างทั้ง Multi-Tenant Platform และ Google OAuth พร้อมกันในรอบเดียว

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

### Question 2: จุดตรวจสอบระหว่าง Unit (Verification Checkpoint)
ต้องการให้รันการตรวจสอบ (`typecheck`, `build`, `test`) และ Rebuild Docker ในจังหวะใดระหว่าง Unit 5 และ Unit 6?

A) **รัน `typecheck + build + vitest` หลังจบแต่ละ Unit และ Migrate/Rebuild Docker ครบชุดหลังจบ Unit 6 ใน Build and Test (แนะนำ)**: ตรวจสอบความถูกต้องของ Unit 5 ด้วย automated tests ก่อนเริ่ม Unit 6 แล้วค่อย rebuild Docker + รัน live health check ทีเดียวเมื่อครบทั้ง 2 Units

B) **Rebuild Docker และทดสอบ Live ทีละ Unit (หลังจบ Unit 5 หนึ่งรอบ และหลังจบ Unit 6 อีกรอบ)**

C) Other (please describe after [Answer]: tag below)

[Answer]: A
