# User Stories — BoardSync Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

จัดกลุ่มแบบ **Domain / Feature-Based** (2 Epics หลัก, **12 User Stories**: `US-26` – `US-37`, ต่อเนื่องจาก `US-01` – `US-25` ของ v1.0.0) พร้อม **Given / When / Then (BDD)** Acceptance Criteria ตามเกณฑ์ INVEST

---

## Epic 1: Multi-Tenant Platform & Organization Governance (`US-26` – `US-31`)

### US-26: Platform Super Admin — สร้าง แก้ไข ระงับ และตั้งโควตาองค์กร (Organization Lifecycle)
- **As a** Platform Super Admin (`P-01`)
- **I want to** สร้าง แก้ไข ตั้งโควตา (`maxUsers`, `maxProjects`) และระงับ/เปิดใช้งานองค์กร (`ACTIVE` / `SUSPENDED`) จากหน้า Platform Console
- **So that** สามารถเปิดให้บริการ BoardSync แก่หลายองค์กรพร้อมควบคุมขอบเขตการใช้งานและหยุดการเข้าถึงได้ทันทีเมื่อจำเป็น
- **Requirements**: `FR-MT-01`, `FR-MT-03`, `FR-MT-05`, `SECURITY-05`, `SECURITY-08`, `SECURITY-14`
- **Acceptance Criteria (BDD)**:
  - **Given** ฉันล็อกอินด้วยสิทธิ์ Platform Super Admin (ผ่าน MFA แล้ว)
    **When** ฉันสร้างองค์กรใหม่ด้วย `name: "Acme Corp"`, `slug: "acme"`, `maxUsers: 25`, `maxProjects: 10`
    **Then** ระบบสร้างแถวใน `organizations` ด้วยสถานะ `ACTIVE`, คืน `201 Created`, บันทึก Audit Log (`ORG_CREATED`) และแสดงองค์กรในหน้า `/platform/organizations` ทั้งภาษาไทยและอังกฤษ
  - **Given** `slug` ที่ระบุมีอักขระต้องห้ามหรือซ้ำกับองค์กรเดิม
    **When** ส่งคำขอสร้าง/แก้ไของค์กร
    **Then** ระบบปฏิเสธด้วย `400 VALIDATION_ERROR` หรือ `409 CONFLICT` ตาม `SECURITY-05`
  - **Given** Platform Super Admin เปลี่ยนสถานะองค์กร `Acme Corp` เป็น `SUSPENDED`
    **When** สมาชิกหรือ Org Admin ของ `Acme Corp` เรียก API ภายใต้ Active Org นี้
    **Then** ระบบปฏิเสธแบบ Fail Closed ด้วย `403 ORGANIZATION_SUSPENDED` และบันทึก Audit Log (`ORG_SUSPENDED`)
  - **Given** ผู้ใช้ที่ไม่ใช่ Platform Super Admin (เช่น Org Admin หรือ Member)
    **When** เรียก `POST /api/v1/platform/organizations` หรือ `PATCH /api/v1/platform/organizations/:id`
    **Then** ระบบปฏิเสธด้วย `403 FORBIDDEN`

---

### US-27: Platform Super Admin — แต่งตั้ง Org Admin และตรวจสอบ Platform Audit Logs
- **As a** Platform Super Admin (`P-01`)
- **I want to** แต่งตั้ง/ถอดถอน **Org Admin** ของแต่ละองค์กร (ทั้งจากผู้ใช้เดิมหรือสร้างคำเชิญใหม่) และดู Platform Audit Logs ข้ามองค์กรพร้อมตัวกรองตาม Organization
- **So that** องค์กรลูกค้ามีผู้ดูแลรับผิดชอบของตนเองตั้งแต่วันแรก และฉันสามารถตรวจสอบเหตุการณ์ความปลอดภัยระดับแพลตฟอร์มได้ครบถ้วน
- **Requirements**: `FR-MT-01`, `FR-MT-02`, `FR-MT-03`, `SECURITY-08`, `SECURITY-14`
- **Acceptance Criteria (BDD)**:
  - **Given** องค์กร `Acme Corp` ถูกสร้างแล้ว
    **When** Platform Super Admin เพิ่มผู้ใช้หรือสร้างคำเชิญระดับองค์กรพร้อมกำหนด `orgRole = 'ORG_ADMIN'`
    **Then** ผู้ใช้นั้นได้รับสิทธิ์ Organization Admin เฉพาะใน `Acme Corp`, บันทึก Audit Log (`ORG_MEMBER_ADDED` / `ORG_INVITATION_CREATED`) และเห็นเมนูผู้ดูแลระดับองค์กรเมื่อเข้าสู่ `Acme Corp`
  - **Given** Platform Super Admin เปิดหน้า Audit Logs
    **When** เลือกตัวกรอง "ทุกองค์กร" หรือเลือกองค์กรเฉพาะ
    **Then** ระบบแสดงเหตุการณ์ขององค์กรที่เลือกอย่างถูกต้องพร้อมชื่อองค์กร โดย Org Admin ไม่สามารถใช้ตัวกรองดู Org อื่นได้

---

### US-28: Multi-Org Membership & Organization Switcher (สลับองค์กรแบบปลอดภัย)
- **As a** Multi-Org PM (`P-03`), Org Admin (`P-02`), หรือ Platform Super Admin (`P-01`)
- **I want to** สลับองค์กรที่กำลังใช้งานผ่าน **Organization Switcher** บน Sidebar และให้ระบบอัปเดตบริบทฝั่งเซิร์ฟเวอร์ทันที
- **So that** ฉันสามารถใช้บัญชีเดียวทำงานได้หลายองค์กรอย่างราบรื่นโดยข้อมูลและสิทธิ์ไม่ปะปนกัน
- **Requirements**: `FR-MT-02`, `FR-MT-04`, `SECURITY-08`
- **Acceptance Criteria (BDD)**:
  - **Given** ฉันเป็นสมาชิกในทั้ง `Default Organization` และ `Acme Corp`
    **When** ฉันเลือก `Acme Corp` จาก Organization Switcher (`POST /api/v1/organizations/switch`)
    **Then** ระบบอัปเดต `user_sessions.active_organization_id`, โหลด `auth/me` (EffectivePolicy ใหม่ของ `Acme Corp`), รีเฟรช Projects/Boards/Sprints/My Work/PM Radar และตัด/เชื่อมต่อ WebSocket ใหม่ภายใต้บริบทของ `Acme Corp`
  - **Given** ฉันไม่ได้เป็นสมาชิกของ `Beta Org` (และไม่ใช่ Platform Super Admin)
    **When** ฉันส่ง `POST /api/v1/organizations/switch` โดยระบุ `organizationId` ของ `Beta Org`
    **Then** ระบบปฏิเสธด้วย `403 FORBIDDEN` และไม่เปลี่ยนแปลง `active_organization_id` ใน session

---

### US-29: Organization Admin — จัดการผู้ใช้ คำเชิญ โควตา และบทบาทเฉพาะภายในองค์กร
- **As an** Organization Admin (`P-02`)
- **I want to** สร้าง/เชิญสมาชิกเข้าองค์กร ระงับสมาชิกในองค์กร เปลี่ยนสิทธิ์ `ORG_ADMIN`/`ORG_MEMBER` และสร้าง Custom Roles เฉพาะภายในองค์กรของฉัน
- **So that** ฉันบริหารทีมและสิทธิ์ขององค์กรตนเองได้อิสระโดยไม่กระทบองค์กรอื่น
- **Requirements**: `FR-MT-03`, `FR-MT-05`, `SECURITY-06`, `SECURITY-08`
- **Acceptance Criteria (BDD)**:
  - **Given** ฉันเป็น `ORG_ADMIN` ของ `Acme Corp` (`maxUsers = 5`, ปัจจุบันมี 4 คน)
    **When** ฉันสร้างผู้ใช้ใหม่หรือเชิญผู้ใช้เข้า `Acme Corp`
    **Then** ระบบเพิ่มสมาชิกเข้า `organization_members` ของ `Acme Corp` สำเร็จและบันทึก Audit Log
  - **Given** `Acme Corp` มีสมาชิกครบโควตา `maxUsers = 5` แล้ว
    **When** ฉันพยายามเพิ่มสมาชิกคนที่ 6 หรือสร้างโปรเจกต์เกิน `maxProjects`
    **Then** ระบบปฏิเสธภายใน DB Transaction ด้วย `409 QUOTA_EXCEEDED` พร้อมข้อความ 2 ภาษา
  - **Given** ฉันเป็น `ORG_ADMIN` ของ `Acme Corp`
    **When** ฉันสร้าง Custom Role ชื่อ `"QA Lead"`
    **Then** Custom Role นี้ถูกผูกกับ `organization_id` ของ `Acme Corp` เท่านั้น และไม่ปรากฏใน `Beta Org`

---

### US-30: Strict Cross-Tenant Data Isolation (ทุกโมดูล + `My Work` + `PM Workload Radar` + WebSocket)
- **As an** Organization Admin (`P-02`) และ Multi-Org PM (`P-03`)
- **I want to** มั่นใจว่าข้อมูลทุกชนิด (Teams, Projects, Boards, Work Items, Sprints, User Directory, Invitations, Audit Logs, `My Work`, `PM Workload Radar`, WebSocket Events) ถูกแยกขาดตาม `activeOrganizationId` 100%
- **So that** ไม่มีข้อมูลหรือรายชื่อพนักงานรั่วไหลข้ามองค์กรแม้จะมีการเดา UUID ของทรัพยากร
- **Requirements**: `FR-MT-04`, `SECURITY-08`, `PBT-03`
- **Acceptance Criteria (BDD)**:
  - **Given** ผู้ใช้ A อยู่ใน `Acme Corp` และรู้ `projectId` / `workItemId` / `sprintId` / `teamId` ของ `Beta Org`
    **When** ผู้ใช้ A เรียก REST API หรือสมัคร WebSocket room `/ws/projects/:betaProjectId` ด้วย session ของ `Acme Corp`
    **Then** ระบบปฏิเสธด้วย `403 FORBIDDEN` หรือ `404 NOT_FOUND` ทุก endpoint และบันทึก Audit Log (`CROSS_TENANT_ACCESS_DENIED`)
  - **Given** ผู้ใช้ B มีงานค้างอยู่ทั้งใน `Acme Corp` และ `Beta Org`
    **When** ผู้ใช้ B เปิดหน้า `My Work` หรือ PM เปิด `PM Workload Radar` ขณะที่ Active Org คือ `Acme Corp`
    **Then** ระบบแสดงและคำนวณชั่วโมงเฉพาะโปรเจกต์และสมาชิกภายใน `Acme Corp` เท่านั้น
  - **Given** ผู้ใช้ A ค้นหารายชื่อผ่าน `GET /api/v1/users/directory` ขณะอยู่ใน `Acme Corp`
    **Then** ผลลัพธ์ต้องมีเฉพาะสมาชิกที่ `ACTIVE` ใน `Acme Corp` เท่านั้น

---

### US-31: Backward-Compatible Migration สู่ Default Organization
- **As a** Platform Super Admin (`P-01`)
- **I want to** อัปเกรดฐานข้อมูล BoardSync เดิมให้รองรับ Multi-Tenant โดยย้ายผู้ใช้ ทีม โปรเจกต์ งาน และประวัติทั้งหมดเข้าสู่ `Default Organization` อัตโนมัติ
- **So that** ระบบเดิมที่ใช้งานอยู่ไม่สูญเสียข้อมูลและผู้ใช้เดิมทุกคนล็อกอินทำงานต่อได้ทันที
- **Requirements**: `FR-MT-06`, `RESILIENCY-04`
- **Acceptance Criteria (BDD)**:
  - **Given** ฐานข้อมูล PostgreSQL ที่มีข้อมูล BoardSync v1.1 เดิม (Admin, Users, Teams, Projects, Work Items, Sprints, Roles, Audit Logs)
    **When** รัน SQL Migration ใหม่
    **Then** ระบบสร้าง `Default Organization` (`slug = 'default'`), ยกระดับ `Global Admin` เดิมเป็น `is_platform_admin = true` + `ORG_ADMIN`, ผูกทุกแถวข้อมูลเดิมเข้า `Default Organization` แบบ Idempotent (รันซ้ำไม่พัง) และทุกการทดสอบเดิม (`65/65`) ยังผ่านครบ

---

## Epic 2: Google / Gmail OAuth 2.0 & Account Security (`US-32` – `US-37`)

### US-32: Conditional Google Sign-In Discovery & UI
- **As a** Team Member (`P-04`)
- **I want to** เห็นปุ่ม "เข้าสู่ระบบด้วย Google / Sign in with Google" บนหน้า Login เฉพาะเมื่อผู้ดูแลระบบตั้งค่า Google OAuth ครบถ้วนแล้ว
- **So that** หน้า Login สะอาดและไม่มีปุ่มที่กดแล้ว Error เมื่อรันแบบ Self-hosted โดยยังไม่ได้ตั้งค่า Google Credentials
- **Requirements**: `FR-GA-01`, `FR-GA-06`, `SECURITY-09`
- **Acceptance Criteria (BDD)**:
  - **Given** ยังไม่ได้ตั้งค่า `GOOGLE_CLIENT_ID` หรือ `GOOGLE_CLIENT_SECRET` หรือ `GOOGLE_REDIRECT_URI` ใน environment
    **When** หน้า Login เรียก `GET /api/v1/auth/providers`
    **Then** API คืน `{ googleEnabled: false }` และหน้า Login ซ่อนปุ่ม Google โดยการล็อกอินด้วย Email/Password ทำงานตามปกติ และหากมีการเรียก `/api/v1/auth/google/start` โดยตรงจะคืน `503 SERVICE_UNAVAILABLE`
  - **Given** ตั้งค่า Google OAuth env ครบทั้ง 3 ค่าแล้ว
    **When** เปิดหน้า Login ทั้งโหมดภาษาไทยและอังกฤษ
    **Then** API คืน `{ googleEnabled: true }` และแสดงปุ่ม Google Sign-In สวยงามรองรับทั้ง Light/Dark mode และ TH/EN

---

### US-33: Google OAuth 2.0 / OIDC Login (PKCE + Auto-Link Existing Account)
- **As a** Team Member (`P-04`) หรือ Multi-Org PM (`P-03`) ที่มีบัญชี BoardSync อยู่แล้ว
- **I want to** กดล็อกอินด้วยบัญชี Gmail / Google Workspace ที่มีอีเมลตรงกับบัญชีเดิมของฉัน แล้วให้ระบบเชื่อมบัญชีและพาล็อกอินเข้าใช้งานอัตโนมัติ
- **So that** ฉันเข้าใช้งานได้ในคลิกเดียวโดยปลอดภัยและยังคงล็อกอินด้วยรหัสผ่านเดิมได้
- **Requirements**: `FR-GA-02`, `FR-GA-03`, `SECURITY-08`, `SECURITY-11`, `SECURITY-12`, `PBT-02`
- **Acceptance Criteria (BDD)**:
  - **Given** ฉันมีบัญชีใน BoardSync ด้วยอีเมล `mint@gmail.com` และกด "เข้าสู่ระบบด้วย Google"
    **When** ระบบสร้าง `state`, `nonce`, PKCE `code_verifier`/`code_challenge (S256)` ฝั่งเซิร์ฟเวอร์, Redirect ไป Google, และรับ callback ที่ `GET /api/v1/auth/google/callback` พร้อม ID Token ที่ลายเซ็นถูกต้องและ `email_verified = true`
    **Then** ระบบตรวจสอบ `state`/`nonce`/`aud`/`iss`/`exp` ผ่าน, ลบ state cookie (one-time use), ผูก `google_sub` ใน `user_oauth_identities`, บันทึก Audit Log (`OAUTH_GOOGLE_AUTO_LINKED` & `AUTH_GOOGLE_LOGIN_SUCCESS`), ออก HttpOnly Session Cookie พร้อม `activeOrganizationId`, และ Redirect เข้า `/my-work`
  - **Given** `state` ไม่ตรง, หมดอายุ, ถูก replay ซ้ำ, หรือ ID Token มี `email_verified = false`
    **When** เรียก `GET /api/v1/auth/google/callback`
    **Then** ระบบปฏิเสธแบบ Fail Closed, ไม่ออก session, ไม่ผูกบัญชี, บันทึก Audit Log และ Redirect กลับ `/login?oauthError=...` พร้อมข้อความเตือน 2 ภาษา

---

### US-34: Google Login สำหรับผู้ใช้ที่ได้รับเชิญ & Org Allowed Domain Auto-Join (Invite-Only Default)
- **As an** Organization Admin (`P-02`) และสมาชิกใหม่ (`P-04`)
- **I want to** ให้ Org Admin ตั้งค่านโยบาย Google Login ขององค์กรได้ (ค่าเริ่มต้น Invite-Only หรือเปิด Allowed Email Domains เช่น `acme.com`) เพื่อให้พนักงานใหม่ล็อกอินด้วย Google เข้าองค์กรได้อัตโนมัติภายใต้โควตา `maxUsers`
- **So that** องค์กรควบคุมการเข้าถึงได้ยืดหยุ่นโดยไม่เปิดช่องให้คนนอกสมัครเข้าแพลตฟอร์มเอง
- **Requirements**: `FR-GA-03`, `FR-MT-01`, `FR-MT-05`, `SECURITY-08`, `PBT-03`, `PBT-04`
- **Acceptance Criteria (BDD)**:
  - **Given** `Acme Corp` เปิด `googleAutoJoinEnabled = true` และกำหนด `googleAllowedDomains = ["acme.com"]` (ยังไม่เต็มโควตา `maxUsers`)
    **When** พนักงานใหม่ `dev@acme.com` (ที่ยังไม่เคยมีบัญชี) ล็อกอินผ่าน Google (`email_verified = true`)
    **Then** ระบบสร้างบัญชีผู้ใช้ใหม่ (`passwordHash = null`), ผูก `user_oauth_identities`, เพิ่มเป็น `ORG_MEMBER` ใน `Acme Corp` และล็อกอินเข้าใช้งานได้ทันที (หากล็อกอินซ้ำต้องไม่สร้างบัญชีซ้ำ — Idempotent)
  - **Given** มีคำเชิญ `organization_invitations` สถานะ `PENDING` ที่ไม่หมดอายุสำหรับ `contractor@gmail.com`
    **When** `contractor@gmail.com` ล็อกอินผ่าน Google (`email_verified = true`)
    **Then** ระบบสร้างบัญชีใหม่, ผูก Google, ตอบรับคำเชิญเข้าองค์กรอัตโนมัติ และล็อกอินสำเร็จ
  - **Given** `stranger@gmail.com` ไม่มีบัญชี ไม่มีคำเชิญ และไม่มี Org ใดอนุญาตโดเมน `gmail.com`
    **When** ล็อกอินผ่าน Google
    **Then** ระบบปฏิเสธแบบ Fail Closed (ไม่สร้างบัญชี), บันทึก Audit Log (`AUTH_GOOGLE_LOGIN_DENIED`), และ Redirect กลับ `/login?oauthError=not_invited`

---

### US-35: TOTP MFA Enforcement หลังยืนยันตัวตนด้วย Google
- **As a** Platform Super Admin (`P-01`) หรือผู้ใช้ที่เปิดใช้งาน TOTP MFA
- **I want to** ให้ระบบยังคงบังคับยืนยันรหัส TOTP MFA ของ BoardSync ต่อหลังจากล็อกอินด้วย Google สำเร็จ
- **So that** บัญชีที่มีสิทธิ์สูงยังคงมีการป้องกันแบบ Two-Factor ขององค์กรตามมาตรฐาน `SECURITY-12`
- **Requirements**: `FR-GA-04`, `SECURITY-12`
- **Acceptance Criteria (BDD)**:
  - **Given** ฉันเป็น Platform Super Admin ที่ยังไม่ได้ตั้งค่า MFA หรือเป็นผู้ใช้ที่ `mfaEnabled = true`
    **When** ฉันล็อกอินผ่าน Google สำเร็จ
    **Then** ระบบสร้าง session โดยตั้ง `mfa_verified = false`, ออก HttpOnly cookie, และ Redirect ไปหน้า `/mfa` เพื่อให้ Enroll หรือ Verify รหัส TOTP 6 หลักก่อนเข้าถึง API ใดๆ ที่ต้องใช้ full auth

---

### US-36: จัดการเชื่อม/ยกเลิกเชื่อม Google และตั้งรหัสผ่านสำรองในหน้า Security & Profile
- **As a** Team Member (`P-04`) หรือ Multi-Org User
- **I want to** ดูสถานะการเชื่อมบัญชี Google, กดเชื่อมหรือยกเลิกเชื่อมบัญชี Google, และตั้งรหัสผ่านสำรอง (สำหรับบัญชีที่สร้างจาก Google) ในหน้า `/settings/security`
- **So that** ฉันควบคุมวิธีการล็อกอินของตนเองได้อย่างปลอดภัยโดยไม่เสี่ยงถูกล็อกออกจากบัญชี
- **Requirements**: `FR-GA-05`, `SECURITY-11`, `SECURITY-12`, `PBT-03`
- **Acceptance Criteria (BDD)**:
  - **Given** ฉันล็อกอินอยู่และเข้าหน้า `/settings/security`
    **When** ฉันกด "เชื่อมบัญชี Google" (`GET /api/v1/auth/google/start?mode=link`)
    **Then** หลังผ่าน Google OAuth callback ระบบผูก `google_sub` เข้ากับบัญชีฉัน (หาก `google_sub` นั้นถูกผูกกับผู้ใช้อื่นแล้วต้องปฏิเสธด้วย error ที่ปลอดภัย) และแสดงอีเมล Google ที่เชื่อมต่ออยู่
  - **Given** บัญชีของฉันเชื่อม Google อยู่แต่ `hasPassword === false`
    **When** ฉันพยายามกด "ยกเลิกเชื่อมบัญชี Google" (`DELETE /api/v1/auth/google/link`)
    **Then** ระบบปิดปุ่มบน UI และปฏิเสธฝั่ง API ด้วย `400 CANNOT_UNLINK_LAST_AUTH_METHOD` พร้อมแนะนำให้ตั้งรหัสผ่านสำรองก่อน
  - **Given** บัญชีของฉันมี `hasPassword === false`
    **When** ฉันตั้งรหัสผ่านสำรองผ่าน `POST /api/v1/auth/set-password` (ผ่าน Password Policy + Breached Check)
    **Then** ระบบแฮชรหัสผ่านด้วย Argon2id/scrypt, อัปเดต `hasPassword = true`, บันทึก Audit Log และอนุญาตให้ยกเลิกเชื่อม Google หรือใช้ Email/Password ล็อกอินได้

---

### US-37: Google OAuth Resiliency & Graceful Degradation
- **As a** Platform Super Admin (`P-01`) และผู้ใช้ทุกองค์กร
- **I want to** ให้การเชื่อมต่อ Google OIDC/Token/JWKS มี Timeout, Bounded Retry, และ JWKS Cache พร้อม Graceful Degradation
- **So that** หาก Google OAuth ช้าหรือขัดข้องชั่วคราว ระบบ BoardSync และการล็อกอินด้วย Email/Password ยังคงเสถียร 100%
- **Requirements**: `FR-GA-02`, `RESILIENCY-10`, `SECURITY-15`
- **Acceptance Criteria (BDD)**:
  - **Given** Google Token หรือ JWKS Endpoint ตอบสนองช้ากว่า 5 วินาที หรือคืน `5xx`
    **When** ผู้ใช้ล็อกอินด้วย Google
    **Then** Backend ตัด timeout ภายใน 5 วินาที (retry สูงสุด 1 ครั้งสำหรับ transient error), บันทึก structured error log โดยไม่รั่ว secret/token, และ Redirect กลับ `/login?oauthError=provider_unavailable` พร้อมข้อความ 2 ภาษา ขณะที่ผู้ใช้ Email/Password และผู้ที่ล็อกอินอยู่แล้วไม่ได้รับผลกระทบใดๆ

---

## Persona-to-Story & Requirements Traceability Matrix

| Story ID | Epic | Personas | Requirements | Extensions |
|---|---|---|---|---|
| `US-26` | Multi-Tenant | `P-01` | `FR-MT-01`, `FR-MT-03`, `FR-MT-05` | `SECURITY-05/08/14` |
| `US-27` | Multi-Tenant | `P-01`, `P-02` | `FR-MT-01`, `FR-MT-02`, `FR-MT-03` | `SECURITY-08/14` |
| `US-28` | Multi-Tenant | `P-01`, `P-02`, `P-03`, `P-04` | `FR-MT-02`, `FR-MT-04` | `SECURITY-08` |
| `US-29` | Multi-Tenant | `P-02` | `FR-MT-03`, `FR-MT-05` | `SECURITY-06/08` |
| `US-30` | Multi-Tenant | `P-02`, `P-03`, `P-04` | `FR-MT-04` | `SECURITY-08/14`, `PBT-03` |
| `US-31` | Multi-Tenant | `P-01` | `FR-MT-06` | `RESILIENCY-04` |
| `US-32` | Google OAuth | `P-04` | `FR-GA-01`, `FR-GA-06` | `SECURITY-09` |
| `US-33` | Google OAuth | `P-03`, `P-04` | `FR-GA-02`, `FR-GA-03` | `SECURITY-08/11/12`, `PBT-02` |
| `US-34` | Google OAuth | `P-02`, `P-04` | `FR-GA-03`, `FR-MT-01`, `FR-MT-05` | `SECURITY-08`, `PBT-03/04` |
| `US-35` | Google OAuth | `P-01`, `P-02`, `P-04` | `FR-GA-04` | `SECURITY-12` |
| `US-36` | Google OAuth | `P-03`, `P-04` | `FR-GA-05` | `SECURITY-11/12`, `PBT-03` |
| `US-37` | Google OAuth | `P-01`–`P-04` | `FR-GA-02` | `RESILIENCY-10`, `SECURITY-15` |
