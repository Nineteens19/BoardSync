# Requirements Clarification Questions — Multi-Tenant Organization Platform (หลายองค์กร + ผู้ดูแลระดับแพลตฟอร์ม & องค์กร)

รับทราบคำตอบเรื่อง **Google / Gmail Login (Q1–Q9 = A ทั้งหมด)** และเปิดใช้งานทั้ง 3 Extensions (**Security Baseline**, **Property-Based Testing**, **Resiliency Baseline**) เรียบร้อยแล้วครับ

เนื่องจากคุณขยายขอบเขตเพิ่มเป็น **Multi-Tenant Platform (รองรับหลาย Organization / Tenant พร้อมผู้ดูแลหลายองค์กร)** ซึ่งมีผลต่อโครงสร้างฐานข้อมูล สิทธิ์การใช้งาน และการเชื่อมต่อกับ Google Login กรุณาตอบคำถามเพิ่มเติมอีก **7 ข้อ** ด้านล่างโดยพิมพ์ตัวอักษรคำตอบหลัง `[Answer]:` ครับ

---

## Question 1
**การนำองค์กรใหม่เข้าสู่แพลตฟอร์ม (Organization / Tenant Onboarding)** ควรทำด้วยวิธีใด?

A) **Platform Super Admin เป็นผู้สร้างองค์กรและแต่งตั้ง Org Admin คนแรก (Controlled B2B Onboarding — แนะนำ และสอดคล้องกับ Google Login แบบ Invite-Only)**: Platform Super Admin สร้าง Organization (เช่น `ACME`, `DEVES`) กำหนดโควตา/สถานะ และสร้างหรือเชิญ **Org Admin** ขององค์กรนั้น จากนั้น Org Admin จะเข้าไปสร้างทีม, เชิญสมาชิก, และจัดการ Role ภายในองค์กรตนเองได้อิสระ

B) **Self-Service Org Creation (เปิดให้ผู้ใช้สมัครสร้างองค์กรเองได้)**: ผู้ใช้ใหม่สามารถล็อกอินด้วย Email หรือ Google แล้วกด "สร้างองค์กรใหม่" เพื่อเป็น Org Admin ขององค์กรตนเองได้ทันที *(หมายเหตุ: จะปรับเงื่อนไข Google Login ข้อ 1 ให้รองรับการสร้าง Org ใหม่ด้วย)*

C) **Hybrid (Platform Admin สร้างให้ได้ + ออกลิงก์/รหัสเชิญสร้างองค์กร)**: ปกติ Platform Admin สร้าง Org ให้ หรือสร้าง Invite Link/Code เพื่อให้ตัวแทนองค์กรใหม่กดสร้าง Org ผ่าน Email/Google ได้

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 2
**โครงสร้างการเป็นสมาชิกองค์กร (User-to-Organization Membership)**: ผู้ใช้ 1 บัญชี (1 อีเมล / 1 บัญชี Google) สามารถสังกัดได้กี่องค์กร?

A) **Multi-Organization Membership + Org Switcher (แนะนำสำหรับแพลตฟอร์ม)**: 1 บัญชี/อีเมล สามารถเป็นสมาชิกหลายองค์กรพร้อมกันได้ (เช่น เป็น Member ใน Org A และเป็น PM/Org Admin ใน Org B) พร้อมตัวสลับ **Organization Switcher** บน Sidebar/Topbar โดยแต่ละองค์กรมีบทบาท (Role) แยกจากกันชัดเจน

B) **Single-Organization Only (1 บัญชีอยู่ได้เพียง 1 องค์กร)**: 1 อีเมลผูกกับ 1 องค์กรเท่านั้น (แยกขาดตั้งแต่ระดับบัญชีผู้ใช้ เหมาะกับระบบที่ไม่มีผู้ใช้ข้ามองค์กร)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 3
**การแบ่งชั้นผู้ดูแลระบบ (Admin Hierarchy: Platform Super Admin vs Organization Admin)** ควรกำหนดขอบเขตสิทธิ์อย่างไร?

A) **แยก 2 ชั้นชัดเจน พร้อมสิทธิ์ดูแลครบวงจร (2-Tier Platform + Org Admin — แนะนำ)**:
   - **Platform Super Admin**: จัดการองค์กรทั้งหมด (สร้าง/แก้ไข/ระงับ Org, ตั้งโควตาผู้ใช้/โปรเจกต์, แต่งตั้ง Org Admin, ดู Platform Audit Logs & สถิติรวมแพลตฟอร์ม) และสามารถสลับเข้าไปช่วยดูแลใน Org ใดก็ได้
   - **Organization Admin (Org Admin)**: ดูแลทุกอย่างเฉพาะภายใน Org ของตนเอง (สร้าง/จัดการผู้ใช้ใน Org, เชิญสมาชิกเข้า Org, สร้าง/แก้/ลบทีม, จัดการ Custom Roles ของ Org, ดู Audit Logs ของ Org) **ไม่สามารถเห็นข้อมูลหรือรายชื่อผู้ใช้ของ Org อื่นได้เลย**

B) **Platform Admin จัดการเฉพาะรายชื่อองค์กร (Zero Tenant-Data Access)**: Platform Super Admin สร้าง/ระงับ Org และแต่งตั้ง Org Admin เท่านั้น ไม่สามารถเปิดดูบอร์ด/งานภายในของ Org ลูกค้าได้ เว้นแต่จะถูกเชิญเข้าไปเป็นสมาชิกใน Org นั้น

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 4
**การแยกข้อมูลระหว่างองค์กร (Tenant Data Isolation) และขอบเขตหน้า `งานของฉัน (My Work)` / `เรดาร์ภาระงานทีม (PM Radar)`** ควรทำงานอย่างไร?

A) **Strict Tenant Isolation ทุกโมดูลตาม Active Organization (แนะนำ — มาตรฐาน SaaS)**: แยกข้อมูลด้วย `organization_id` (Application + DB Constraint Enforcement) ครอบคลุม Teams, Projects, Work Items, Sprints, Custom Roles, User Directory, Invitations, Audit Logs, WebSocket Rooms รวมถึงหน้า `My Work` และ `PM Workload Radar` จะแสดงเฉพาะข้อมูลของ **องค์กรที่กำลังเลือกใช้งานอยู่ (Active Organization)** เพื่อป้องกันข้อมูลรั่วข้ามองค์กร 100%

B) **แยกข้อมูลทีม/โปรเจกต์/PM Radar ตาม Org แต่ให้ `My Work` ส่วนตัวเลือกดูรวมข้าม Org ได้**: ทุกโปรเจกต์และเรดาร์ทีมแยกขาดตาม Org แต่หน้า "งานของฉัน" ส่วนตัวสามารถสลับดูรวมงานทุก Org ที่ตัวเองสังกัดได้

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 5
**การทำงานร่วมกันระหว่าง Google / Gmail Login กับหลายองค์กร** ควรตั้งค่าอย่างไร?

A) **ใช้ Google OAuth Client กลางของแพลตฟอร์ม + ตั้งค่านโยบายราย Org ได้ (แนะนำ)**: ตั้งค่า Google OAuth App กลางครั้งเดียวใน `.env` ของแพลตฟอร์ม แต่แต่ละ Org สามารถเลือกนโยบายเองได้ระหว่าง (1) Invite-Only / Pre-provisioned เท่านั้น หรือ (2) เปิดอนุญาต Allowed Email Domains ขององค์กรนั้น (เช่น `@acme.com`) ให้ล็อกอินด้วย Google เข้า Org อัตโนมัติ

B) **ใช้ Google OAuth กลางแบบ Invite-Only ทั้งแพลตฟอร์ม**: ทุกองค์กรใช้กฎเดียวกันคือผู้ใช้ต้องมีบัญชีหรือคำเชิญก่อน จึงจะล็อกอินด้วย Google ได้ (ไม่ต้องมี Allowed Domain ราย Org)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 6
**การย้ายข้อมูลเดิม (Backward-Compatible Migration) และคุณสมบัติขององค์กร (Org Settings)** ต้องการระดับใด?

A) **ย้ายข้อมูลเดิมเข้า Default Organization อัตโนมัติ + การจัดการองค์กรมาตรฐาน (แนะนำ)**: Migration สร้างองค์กรเริ่มต้น (`Default Organization`, slug: `default`) แล้วย้ายผู้ใช้ ทีม โปรเจกต์ และงานเดิมทั้งหมดเข้า Org นั้นอัตโนมัติ (Admin เดิมได้สิทธิ์ Platform Super Admin + Org Admin) พร้อมหน้าจัดการ Org (ชื่อองค์กร, slug, สถานะ Active/Suspended, โควตา max users / max projects)

B) **เหมือนข้อ A + รองรับ Org Branding พื้นฐาน**: เพิ่มการตั้งค่าชื่อแสดงผล/สีหรือ URL โลโก้ของแต่ละองค์กรให้แสดงบน Sidebar เมื่อสลับเข้าองค์กรนั้น

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 7 (Resiliency Extension — `RESILIENCY-04` DB Migration & Rollback)
เนื่องจาก Multi-Tenant จะมีการเพิ่มตาราง `organizations` / `organization_members` และคอลัมน์ `organization_id` ลงในตารางหลักของ PostgreSQL คุณต้องการคงแนวทาง Resiliency จาก v1.0.0 หรือปรับเพิ่มเติมหรือไม่?

A) **คงแนวทางเดิมจาก v1.0.0 (แนะนำ)**: ใช้ Additive Backward-Compatible SQL Migration + สำรองฐานข้อมูลก่อน migrate (`backup-db.sh`) + Rollback ด้วย version-pinned Docker image และ DB backup restore (RTO/RPO ระดับชั่วโมง, Single-region Docker Compose)

B) **ต้องการปรับเป้าหมาย RTO/RPO หรือ Deployment Style ใหม่สำหรับ Multi-Tenant Platform** (ระบุรายละเอียดเพิ่มเติมหลัง `[Answer]:`)

C) Other (please describe after [Answer]: tag below)

[Answer]: A
