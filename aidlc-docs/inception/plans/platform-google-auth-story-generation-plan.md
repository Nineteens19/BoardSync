# Story Generation Plan — Multi-Tenant Organization Platform & Google / Gmail Login

เอกสารนี้เป็นแผนการจัดทำ **Personas** และ **User Stories** สำหรับฟีเจอร์ **Multi-Tenant Organization Platform & Google / Gmail Login** (`v2.0`)

---

## Execution Checklist (Part 2: Generation — ดำเนินการครบถ้วนแล้ว)

- [x] Step 1: สร้าง User Personas ที่ `aidlc-docs/inception/user-stories/platform-google-auth-personas.md` ครอบคลุมบทบาททั้งหมดของ Multi-Tenant Platform & Google Auth พร้อม Goals, Pain Points และ Security Boundaries
- [x] Step 2: สร้าง User Stories ที่ `aidlc-docs/inception/user-stories/platform-google-auth-stories.md` ตามโครงสร้างที่ผู้ใช้เลือก (ตามเกณฑ์ INVEST: Independent, Negotiable, Valuable, Estimable, Small, Testable)
- [x] Step 3: เขียน Acceptance Criteria ของทุก Story ให้ครอบคลุมทั้ง Happy Path, Negative/Security Cases (`SECURITY-08/11/12/14`), Resiliency Degradation (`RESILIENCY-10`), และ Bilingual TH/EN UI
- [x] Step 4: จัดทำ Persona-to-Story Mapping Matrix และ Requirements Traceability (`FR-MT-01..06`, `FR-GA-01..06`)
- [x] Step 5: ตรวจสอบความครบถ้วนของ Artifacts ทั้งหมดและนำเสนอเพื่อขออนุมัติก่อนเข้าสู่ **Workflow Planning**

---

## Planning Questions (กรุณาเติมตัวอักษรคำตอบหลัง `[Answer]:` ทุกข้อ)

### Question 1: รูปแบบการจัดกลุ่ม User Stories (Breakdown Approach)
ต้องการจัดกลุ่ม User Stories ใน `platform-google-auth-stories.md` ด้วยรูปแบบใด?

A) **Domain / Feature-Based (แนะนำ — สอดคล้องกับ BoardSync v1.0.0)**: แบ่งเป็น 2 Epic หลักที่ชัดเจนคือ (1) **Multi-Tenant Platform & Organization Governance** และ (2) **Google / Gmail OAuth & Account Security** เพื่อให้ง่ายต่อการแมปเข้าสู่ Units และโค้ดจริง

B) **User Journey-Based**: เรียงตามลำดับประสบการณ์ใช้งานตั้งแต่ต้นจนจบ (Platform Admin สร้าง Org → Org Admin เชิญคน → สมาชิกล็อกอินด้วย Google → สลับ Org ทำงาน → จัดการบัญชีในโปรไฟล์)

C) **Persona-Based**: แยกหมวดตามบทบาทผู้ใช้ (Platform Super Admin, Organization Admin, Multi-Org Member/PM)

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

### Question 2: ขอบเขต User Personas
ชุด Personas สำหรับฟีเจอร์นี้ควรใช้แนวทางใด?

A) **ขยายต่อจาก Personas เดิมของ BoardSync v1.0.0 + เพิ่ม Persona ใหม่ที่จำเป็น (แนะนำ)**: เพิ่ม **Platform Super Admin** และ **Organization Admin** ควบคู่กับการขยายบทบาท **PM / Team Lead** และ **Multi-Org Member (Google User)** เพื่อให้เชื่อมโยงกับเอกสารเดิมได้ต่อเนื่อง

B) **สร้าง Personas ชุดใหม่เฉพาะสำหรับ Multi-Tenant & Google Auth** (4 Personas ใหม่แยกอิสระจากเอกสาร v1.0.0)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

### Question 3: รูปแบบ Acceptance Criteria (AC)
ต้องการเขียน Acceptance Criteria ในแต่ละ User Story ด้วยรูปแบบใด?

A) **Given / When / Then (BDD Format — แนะนำ)**: ชัดเจน ทดสอบได้ตรงกับ Vitest / PBT / Integration Tests และระบุทั้ง Happy Path + Negative Security Cases (เช่น `403`, `409 QUOTA_EXCEEDED`, `email_verified=false`)

B) **Bullet-point Verification Checklist**: รายการเงื่อนไขสั้นกระชับแบบหัวข้อเพื่ออ่านได้เร็ว

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

### Question 4: ความละเอียดของ User Stories (Story Granularity)
ต้องการระดับความละเอียดของจำนวน Stories ประมาณใด?

A) **Standard Balanced (ประมาณ 10–14 Stories — แนะนำ)**: แบ่ง Story ชัดเจนตามฟีเจอร์ที่ส่งมอบได้จริง (เช่น Org CRUD/Suspend/Quota, Org Switcher & Isolation, Org Admin Console, Google OAuth Login + Auto-Link + MFA, Org Domain Auto-Join, Profile Link/Unlink/Set Password, Data Migration) ครบถ้วนไม่ซ้ำซ้อน

B) **Compact / High-Level (ประมาณ 6–8 Stories)**: รวมฟีเจอร์ที่ใกล้เคียงกันให้อยู่ใน Story เดียวเพื่อความกระชับ

C) Other (please describe after [Answer]: tag below)

[Answer]: A
