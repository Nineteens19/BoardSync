# User Personas — BoardSync Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

ชุด Personas นี้ขยายต่อจาก Personas เดิมของ BoardSync v1.0.0 (`aidlc-docs/inception/user-stories/personas.md`) เพื่อรองรับสถาปัตยกรรม **Multi-Tenant Platform (2-Tier Admin)** และ **Google / Gmail OAuth 2.0 Login**

---

## P-01: Platform Super Admin (ผู้ดูแลระดับแพลตฟอร์ม)
- **ตัวแทน (Archetype)**: เจ้าของแพลตฟอร์ม / Head of IT Infrastructure (เช่น คุณต้น — System Owner ที่ดูแล BoardSync ให้หลายบริษัทหรือหลายหน่วยธุรกิจในเครือ)
- **ขอบเขตสิทธิ์ (Authority Scope)**: `users.is_platform_admin = true` (สิทธิ์สูงสุดระดับแพลตฟอร์ม, บังคับ TOTP MFA เสมอ)
- **เป้าหมายหลัก (Goals)**:
  - สร้างองค์กรใหม่ (`Organization / Tenant`), กำหนด `slug`, โควตาผู้ใช้ (`maxUsers`) และโควตาโปรเจกต์ (`maxProjects`) ได้จากหน้าเดียว
  - แต่งตั้ง **Organization Admin** คนแรกให้แต่ละองค์กร เพื่อให้แต่ละองค์กรไปบริหารทีมและผู้ใช้เองได้โดยไม่ต้องรอ Platform Admin
  - ระงับ (`SUSPENDED`) หรือเปิดใช้งาน (`ACTIVE`) องค์กรได้ทันทีเมื่อหมดสัญญาหรือมีเหตุการณ์ความปลอดภัย
  - สลับ Active Organization เข้าไปช่วยตรวจสอบ/แก้ปัญหาให้องค์กรลูกค้าได้ และตรวจสอบ **Platform Audit Logs** ข้ามองค์กร
- **Pain Points ที่ต้องการแก้**:
  - ระบบเดิมรองรับแค่องค์กรเดียว ทำให้ไม่สามารถแยกพื้นที่ทำงานและผู้ดูแลสำหรับหลายบริษัท/หลายหน่วยงานได้
- **Security Boundaries**:
  - บังคับ TOTP MFA ทั้งการล็อกอินด้วย Email/Password และ Google OAuth (`SECURITY-12`)
  - ทุกการสร้าง/แก้ไข/ระงับองค์กร และการสลับเข้า Org ต้องบันทึกใน append-only `audit_logs` (`SECURITY-14`)

---

## P-02: Organization Admin (ผู้ดูแลระดับองค์กร — Org Admin)
- **ตัวแทน (Archetype)**: IT Manager / PMO Lead ประจำองค์กรลูกค้า (เช่น คุณแอน — Org Admin ของ `ACME Corp`)
- **ขอบเขตสิทธิ์ (Authority Scope)**: `organization_members.org_role = 'ORG_ADMIN'` ภายใน Active Organization ของตนเองเท่านั้น
- **เป้าหมายหลัก (Goals)**:
  - สร้างบัญชีผู้ใช้ใหม่หรือเชิญสมาชิกเข้าองค์กรตนเอง (ภายใต้โควตา `maxUsers`) และกำหนดสิทธิ์ `ORG_ADMIN` หรือ `ORG_MEMBER`
  - จัดการ Teams, Projects (ภายใต้โควตา `maxProjects`), และ Custom Roles เฉพาะขององค์กรตนเอง
  - ตั้งค่านโยบายการล็อกอินด้วย Google ขององค์กร (เลือก Invite-Only หรือเปิด Auto-Join เฉพาะโดเมนบริษัท เช่น `@acme.com`)
  - ตรวจสอบ Audit Logs เฉพาะกิจกรรมที่เกิดขึ้นในองค์กรของตนเอง
- **Pain Points ที่ต้องการแก้**:
  - ต้องการบริหารคนและสิทธิ์ในองค์กรตนเองได้อย่างคล่องตัว โดยมั่นใจว่าข้อมูลไม่ปนกับองค์กรอื่นบนแพลตฟอร์มเดียวกัน
- **Security Boundaries**:
  - **Zero Cross-Tenant Access (`SECURITY-08`)**: ห้ามมองเห็นรายชื่อผู้ใช้, ทีม, โปรเจกต์, บทบาท หรือ Audit Logs ขององค์กรอื่นอย่างเด็ดขาด
  - ไม่สามารถสร้าง/ระงับองค์กร หรือปรับเพิ่มโควตาของตนเองได้

---

## P-03: Multi-Org PM / Team Lead (ผู้จัดการโปรเจกต์ที่ทำงานข้ามองค์กร)
- **ตัวแทน (Archetype)**: Project Manager / Scrum Master หรือที่ปรึกษาที่ดูแลโปรเจกต์ให้ 2 องค์กร (เช่น คุณบีม — เป็น PM ใน `ACME Corp` และเป็น Member ใน `Partner Lab`)
- **ขอบเขตสิทธิ์ (Authority Scope)**: สิทธิ์แยกตามบทบาทในแต่ละองค์กร (`TEAM_ONLY` / `capacity.manage_team` / `analytics.view_team` ใน Org ที่ได้รับมอบหมาย)
- **เป้าหมายหลัก (Goals)**:
  - ล็อกอินครั้งเดียวด้วยบัญชี Gmail/Google Workspace แล้วสลับองค์กรผ่าน **Organization Switcher** บน Sidebar ได้ทันทีโดยไม่ต้องสมัครหลายบัญชี
  - ใช้หน้า **เรดาร์ภาระงานทีม (PM Workload Radar)** และ **Sprint & Capacity** ได้อย่างมั่นใจว่าแสดงเฉพาะข้อมูลและสมาชิกขององค์กรที่กำลังเปิดอยู่ (ไม่ปนชั่วโมงข้ามองค์กร)
- **Security Boundaries**:
  - เมื่อสลับองค์กร สิทธิ์ (EffectivePolicy), รายการโปรเจกต์, WebSocket subscriptions และ PM Radar ต้องรีเซ็ตและดึงใหม่ตาม Active Organization 100%

---

## P-04: Multi-Org Team Member / Google User (สมาชิกทีมที่ใช้งานผ่าน Gmail / Google)
- **ตัวแทน (Archetype)**: Developer / QA / Designer (เช่น คุณมินต์ — ใช้ `@gmail.com` หรือ `@acme.com` ในการทำงานประจำวัน)
- **ขอบเขตสิทธิ์ (Authority Scope)**: `ORG_MEMBER` + Project Role (เช่น `Member` ระดับ `OWN_ONLY` หรือ `TEAM_ONLY`)
- **เป้าหมายหลัก (Goals)**:
  - กดปุ่ม **"เข้าสู่ระบบด้วย Google"** เพื่อเข้าใช้งาน BoardSync ได้อย่างรวดเร็ว ไม่ต้องจำรหัสผ่านเพิ่ม
  - หากมีบัญชี Email/Password เดิมอยู่แล้ว สามารถล็อกอินด้วย Google ที่มีอีเมลเดียวกันแล้วระบบเชื่อมบัญชีให้อัตโนมัติ
  - จัดการสถานะการเชื่อมบัญชี Google, เชื่อม/ยกเลิกเชื่อม, และตั้งรหัสผ่านสำรองในหน้า **ความปลอดภัย & โปรไฟล์ (`/settings/security`)** ได้ด้วยตนเอง
- **Security Boundaries**:
  - หากยังไม่มีบัญชี ไม่มีคำเชิญ และไม่อยู่ใน Allowed Domain ของ Org ใด ระบบต้องปฏิเสธการเข้าสู่ระบบอย่างปลอดภัย
  - ห้ามยกเลิกการเชื่อมบัญชี Google หากยังไม่ได้ตั้งรหัสผ่าน เพื่อป้องกันการล็อกตัวเองออกจากระบบ (Account Lockout)
