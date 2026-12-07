# Requirements Specification — BoardSync Multi-Tenant Organization Platform & Google / Gmail Login

## 1. Intent Analysis Summary

- **User Requests**:
  1. `"/aidlc เพิ่มเรื่องการล็อคอินด้วย gmail"`
  2. `"done เพิ่มเรื่อง tennet เช่น Org ที่เข้ามาใช้ ขยายผลของผู้ดูแลหลายองค์กรใช้งานในระบบนี้ทำเป็น platform"`
- **Request Type**: Brownfield Platform Expansion & New Feature Increment (`v1.1` → `v2.0 Multi-Tenant Platform`)
- **Initial Scope Estimate**: **System-wide** (Database Schema & Migration, Shared RBAC/Types, API Auth/Tenant/RBAC/Teams/Projects/Boards/Sprints/WorkItems/Analytics/WebSockets/Audit, Web AppShell/Org Switcher/Platform Admin/Org Admin/Login/Security Settings, Docker/Env Config, Bilingual TH/EN i18n, Unit + Integration + PBT Tests)
- **Complexity Estimate**: **Complex** (Multi-tenant strict data isolation across existing domain modules, 2-tier admin hierarchy, OAuth 2.0/OIDC PKCE security protocol, backward-compatible data migration for existing BoardSync deployments)
- **Requirements Depth**: **Comprehensive**
- **Active AI-DLC Extensions**:
  - **Security Baseline**: Enabled (Full / Blocking)
  - **Property-Based Testing (PBT)**: Enabled (Full / Blocking)
  - **Resiliency Baseline**: Enabled (Full / Design-time Guidance)

---

## 2. Consolidated Decisions from Requirements Verification

### 2.1 Google / Gmail Login (`google-login-requirement-verification-questions.md`)
| ข้อ | หัวข้อ | คำตอบที่เลือก |
|---|---|---|
| Q1 | New User Provisioning | **A)** Pre-provisioned / Invite-Only เป็นค่าเริ่มต้น (ขยายผลร่วมกับ Q5 ของ Multi-Tenant ให้แต่ละ Org เปิด Domain Allowlist Auto-Join เพิ่มได้) |
| Q2 | Existing Email Account Linking | **A)** Auto-Link `google_sub` อัตโนมัติเมื่อ Google ยืนยัน `email_verified = true` |
| Q3 | OAuth Protocol & Flow | **A)** OAuth 2.0 / OIDC Authorization Code Flow + PKCE (`S256`) + `state` + `nonce` ผ่าน Backend Redirect ออก HttpOnly Session Cookie เดิม |
| Q4 | Interaction with TOTP MFA | **A)** บังคับ TOTP MFA ของ BoardSync ตามเดิมสำหรับ Admin และผู้ใช้ที่เปิด MFA ไว้ |
| Q5 | Profile Link/Unlink & Password | **A)** จัดการครบวงจรใน `/settings/security` (แสดงสถานะ, เชื่อม/ยกเลิกเชื่อม โดยห้ามยกเลิกหากยังไม่มีรหัสผ่าน, ตั้งรหัสผ่านสำรองได้) |
| Q6 | Env Configuration & UI Visibility | **A)** ซ่อนปุ่ม Google อัตโนมัติเมื่อยังไม่ได้ตั้งค่า `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` พร้อมคู่มือ Google Cloud Console |
| Q7–Q9 | AI-DLC Extensions | **A / A / A)** เปิดใช้ Security Baseline, Property-Based Testing, และ Resiliency Baseline ครบทั้ง 3 ตัว |

### 2.2 Multi-Tenant Organization Platform (`platform-multitenancy-clarification-questions.md`)
| ข้อ | หัวข้อ | คำตอบที่เลือก |
|---|---|---|
| Q1 | Organization Onboarding | **A)** Platform Super Admin เป็นผู้สร้างองค์กรและแต่งตั้ง/เชิญ Org Admin คนแรก (Controlled B2B Onboarding) |
| Q2 | User Membership Model | **A)** Multi-Organization Membership (1 บัญชีอยู่ได้หลาย Org พร้อมบทบาทแยกกัน) + Organization Switcher บน UI |
| Q3 | Admin Role Hierarchy | **A)** แยก 2 ชั้น: Platform Super Admin (จัดการทุก Org + สลับเข้าดูแล Org ได้) และ Organization Admin (ดูแลครบวงจรเฉพาะภายใน Org ตนเอง) |
| Q4 | Tenant Isolation & `My Work` | **A)** Strict Tenant Isolation ทุกโมดูลตาม **Active Organization** (Teams, Projects, Work Items, Sprints, Custom Roles, User Directory, Invitations, Audit Logs, WebSockets, `My Work`, `PM Workload Radar`) |
| Q5 | Google Login × Multi-Org | **A)** ใช้ Google OAuth Client กลางของแพลตฟอร์ม + แต่ละ Org ตั้งค่านโยบาย Invite-Only หรือ Allowed Email Domains Auto-Join ได้อิสระ |
| Q6 | Data Migration & Org Settings | **A)** ย้ายข้อมูลเดิมทั้งหมดเข้า `Default Organization` (`slug: default`) อัตโนมัติ + หน้าจัดการ Org (ชื่อ, slug, สถานะ Active/Suspended, โควตา `maxUsers` / `maxProjects`) |
| Q7 | Resiliency Migration/Rollback | **A)** คงแนวทาง v1.0.0: Additive Backward-Compatible SQL Migration + `backup-db.sh` ก่อน migrate + Version-pinned Docker Rollback (RTO/RPO ระดับชั่วโมง, Single-region) |

---

## 3. Functional Requirements (ความต้องการเชิงฟังก์ชัน)

### 3.1 Multi-Tenant Organization Platform (`FR-MT`)

- **FR-MT-01: Organization Entity & Lifecycle Management**
  - รองรับตาราง `organizations` (`id`, `name`, `slug` unique lowercase, `status`: `'ACTIVE' | 'SUSPENDED'`, `maxUsers`, `maxProjects`, `googleAutoJoinEnabled`, `googleAllowedDomains` string[], `createdAt`, `updatedAt`, `deletedAt`)
  - **Platform Super Admin** สามารถสร้างองค์กรใหม่, แก้ไขชื่อ/slug/โควตา/นโยบาย Google Domain, ระงับ (`SUSPENDED`) หรือเปิดใช้งาน (`ACTIVE`) องค์กรได้
  - เมื่อองค์กรถูกระงับ (`SUSPENDED`) ผู้ใช้ทั่วไปและ Org Admin จะไม่สามารถเข้าใช้งาน API หรือ WebSocket ภายใต้บริบทขององค์กรนั้นได้ (Fail Closed `403 ORGANIZATION_SUSPENDED`) เว้นแต่ Platform Super Admin สามารถเปิดสถานะกลับได้

- **FR-MT-02: Multi-Organization Membership & Active Org Context**
  - รองรับตาราง `organization_members` (`organizationId`, `userId`, `orgRole`: `'ORG_ADMIN' | 'ORG_MEMBER'`, `status`: `'ACTIVE' | 'SUSPENDED'`, `joinedAt`) และตาราง `organization_invitations` สำหรับเชิญผู้ใช้ใหม่หรือผู้ใช้เดิมเข้าองค์กร
  - ผู้ใช้ 1 บัญชี (1 อีเมล) สามารถสังกัดหลายองค์กรพร้อมกันได้ โดยมีบทบาทในแต่ละองค์กรแยกอิสระ
  - เก็บ `activeOrganizationId` ในตาราง `user_sessions` เพื่อยืนยันบริบทองค์กรปัจจุบันฝั่งเซิร์ฟเวอร์ในทุกคำขอ (`GET /api/v1/auth/me` คืนรายการ `organizations` ที่ผู้ใช้เข้าถึงได้และ `activeOrganizationId`)
  - มี endpoint `POST /api/v1/organizations/switch` (`{ organizationId }`) สำหรับสลับองค์กรอย่างปลอดภัย พร้อมตรวจสอบสิทธิ์การเป็นสมาชิก (หรือ Platform Super Admin) และอัปเดต `user_sessions.active_organization_id` ฝั่งเซิร์ฟเวอร์
  - Frontend มี **Organization Switcher** บน Sidebar ให้ผู้ใช้ที่สังกัด ≥ 1 องค์กร (หรือ Platform Super Admin) สลับองค์กรได้ทันที พร้อมรีโหลด Projects, Board, Backlog, Sprints, My Work, PM Radar และเชื่อมต่อ WebSocket ใหม่ภายใต้บริบท Org ที่เลือก

- **FR-MT-03: 2-Tier Admin Hierarchy (Platform Super Admin vs Organization Admin)**
  - **Platform Super Admin** (`users.is_platform_admin = true` หรือ System Global Role `Platform Super Admin`):
    - จัดการทุกองค์กรผ่านหน้า **จัดการองค์กร (Platform Organizations — `/platform/organizations`)**: ดูภาพรวมสถิติทุก Org (จำนวนผู้ใช้/โควตา, จำนวนโปรเจกต์/โควตา, สถานะ), สร้าง Org ใหม่, แก้ไขโควตา/สถานะ, แต่งตั้งหรือถอดถอน Org Admin ของแต่ละ Org
    - ดู **Platform Audit Logs** ข้ามองค์กร (พร้อมตัวกรองตาม Organization)
    - สามารถสลับ Active Organization เข้าไปช่วยดูแลทีม/โปรเจกต์/ผู้ใช้ภายใน Org ใดก็ได้
  - **Organization Admin (`ORG_ADMIN` ภายใน Active Org)**:
    - จัดการผู้ใช้ภายใน Org ของตนเอง (สร้างบัญชีผู้ใช้ใหม่พร้อมเพิ่มเข้า Org, เชิญผู้ใช้เดิมเข้า Org, ระงับ/ปลดระงับสมาชิกใน Org, เปลี่ยนสิทธิ์ `ORG_ADMIN` / `ORG_MEMBER`) โดยต้องไม่เกินโควตา `maxUsers`
    - จัดการ Teams, Projects (ไม่เกิน `maxProjects`), Custom Roles (scoped เฉพาะ Org ของตนเอง), Google Domain Allowlist Settings ของ Org, และ Org Audit Logs
    - **Zero Cross-Tenant Access**: ไม่สามารถดูรายชื่อผู้ใช้, ทีม, โปรเจกต์, บทบาท หรือ Audit Logs ของ Org อื่นได้ไม่ว่ากรณีใด (`403 FORBIDDEN` / `404 NOT_FOUND`)

- **FR-MT-04: Strict Tenant Data Isolation (Defense in Depth)**
  - เพิ่ม `organization_id NOT NULL` (พร้อม Foreign Key และ Composite Indexes) ในตารางหลักระดับ Tenant: `teams`, `projects`, `roles` (NULL สำหรับ System Template Roles และ `organization_id` สำหรับ Custom Org Roles), `audit_logs` (nullable สำหรับเหตุการณ์ระดับ Platform), `organization_members`, `organization_invitations`
  - ทุก query และ mutation ใน `TeamsService`, `ProjectsService`, `BoardService`, `WorkItemsService`, `SprintsService`, `AdminService`, `AuditService` และ WebSocket room subscription (`/ws/projects/:projectId`) ต้องตรวจสอบว่า resource อยู่ภายใต้ `request.auth.activeOrganizationId` เสมอ (ป้องกัน Cross-Tenant IDOR ตาม `SECURITY-08`)
  - หน้า **งานของฉัน (`GET /api/v1/my-work`, `/overlap-timeline`)** และ **เรดาร์ภาระงานทีม (`GET /api/v1/team-workload/radar`)** กรองเฉพาะโปรเจกต์และสมาชิกใน `activeOrganizationId` เท่านั้น (ไม่ปนชั่วโมงหรือรายชื่อข้ามองค์กร)
  - User Directory (`GET /api/v1/users/directory`) คืนเฉพาะสมาชิกที่ `ACTIVE` ใน `activeOrganizationId` เท่านั้น

- **FR-MT-05: Organization Quotas & Limits Enforcement**
  - บังคับใช้โควตา `maxUsers` และ `maxProjects` ฝั่งเซิร์ฟเวอร์ใน Database Transaction เมื่อสร้าง/เพิ่มผู้ใช้เข้าองค์กร หรือสร้างโปรเจกต์ใหม่ หากเกินโควตาให้ปฏิเสธด้วยรหัสชัดเจน (`409 QUOTA_EXCEEDED`)

- **FR-MT-06: Backward-Compatible Data Migration**
  - SQL Migration แบบ Additive สร้าง `Default Organization` (`slug = 'default'`, `status = 'ACTIVE'`, `maxUsers = 100`, `maxProjects = 100`)
  - Backfill ผู้ใช้เดิมทั้งหมดเข้า `organization_members` ของ `Default Organization` โดยผู้ใช้ที่เป็น `Global Admin` เดิมจะได้รับ `is_platform_admin = true` และ `orgRole = 'ORG_ADMIN'` ส่วนผู้ใช้อื่นได้รับ `orgRole = 'ORG_MEMBER'`
  - Backfill `teams`, `projects`, `custom roles`, `audit_logs` และ `user_sessions` เดิมทั้งหมดให้ชี้ไปที่ `Default Organization` อย่างสมบูรณ์โดยไม่สูญเสียข้อมูล

---

### 3.2 Google / Gmail Login (`FR-GA`)

- **FR-GA-01: Provider Discovery & Conditional UI**
  - เพิ่ม public endpoint `GET /api/v1/auth/providers` คืน `{ googleEnabled: boolean }` โดยเป็น `true` เฉพาะเมื่อตั้งค่า `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, และ `GOOGLE_REDIRECT_URI` ครบถ้วนใน environment
  - หน้า Login ([LoginPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/auth/LoginPage.tsx)) ซ่อนปุ่ม "เข้าสู่ระบบด้วย Google / Sign in with Google" อัตโนมัติเมื่อ `googleEnabled === false`

- **FR-GA-02: OAuth 2.0 / OIDC Authorization Code Flow + PKCE**
  - `GET /api/v1/auth/google/start` (รองรับทั้ง `mode=login` และ `mode=link` สำหรับผู้ใช้ที่ล็อกอินอยู่แล้ว):
    - สร้าง cryptographic `state`, `nonce`, และ PKCE `code_verifier` / `code_challenge (S256)`
    - เก็บ state payload แบบหมดอายุสั้น (5 นาที) ใน HttpOnly + SameSite=Lax cookie ที่เข้ารหัส/ลงนามด้วย `SESSION_SECRET` (หรือ DB ephemeral state) เพื่อรองรับ stateless multi-instance
    - Redirect ไปยัง Google Authorization Endpoint (`scope=openid email profile`, `code_challenge_method=S256`, `prompt=select_account`)
  - `GET /api/v1/auth/google/callback`:
    - ตรวจสอบ `state` (constant-time comparison), ลบ state cookie ทันที (one-time use / anti-replay)
    - แลก `code` + `code_verifier` กับ Google Token Endpoint พร้อม explicit timeout
    - ตรวจสอบ Google ID Token ฝั่งเซิร์ฟเวอร์: ลายเซ็นดิจิทัลผ่าน Google JWKS, `iss` (`https://accounts.google.com` หรือ `accounts.google.com`), `aud === GOOGLE_CLIENT_ID`, `exp`, `nonce`, และ `email_verified === true`

- **FR-GA-03: Account Resolution, Auto-Linking & Org Google Domain Policy**
  - เก็บตาราง `user_oauth_identities` (`id`, `userId`, `provider: 'google'`, `providerSubject` unique ต่อ provider, `providerEmail`, `createdAt`, `updatedAt`) และปรับ `users.password_hash` ให้รองรับ `NULL` (สำหรับบัญชีที่สร้างผ่าน Google Invite/Domain Auto-Join และยังไม่ได้ตั้งรหัสผ่าน)
  - ลำดับการจับคู่บัญชีเมื่อล็อกอินด้วย Google (`email_verified === true` เท่านั้น):
    1. **Existing Linked Identity**: พบ `(provider='google', providerSubject=sub)` → ใช้บัญชีผู้ใช้เดิมทันที
    2. **Auto-Link by Verified Email**: พบผู้ใช้เดิมใน `users` ที่อีเมลตรงกัน (case-insensitive, `deletedAt IS NULL`) → ผูก `user_oauth_identities` ให้อัตโนมัติและบันทึก Audit Log (`OAUTH_GOOGLE_AUTO_LINKED`)
    3. **Pending Invitation Provisioning**: ไม่พบบัญชีเดิม แต่พบ `organization_invitations` (แบบระบุอีเมล) ที่ยัง `PENDING` และไม่หมดอายุ → สร้างบัญชีผู้ใช้ใหม่ (passwordHash = null), ผูก Google, เพิ่มเข้า Org ตามคำเชิญ และเปลี่ยนสถานะคำเชิญเป็น `ACCEPTED`
    4. **Org Domain Allowlist Auto-Join**: ไม่พบบัญชีเดิมและไม่มีคำเชิญ แต่พบองค์กรที่ `status = 'ACTIVE'` และ `googleAutoJoinEnabled = true` ซึ่งโดเมนอีเมลอยู่ใน `googleAllowedDomains` และยังไม่เต็มโควตา `maxUsers` → สร้างบัญชีผู้ใช้ใหม่, ผูก Google, และเพิ่มเป็น `ORG_MEMBER` ในองค์กรที่ตรงเงื่อนไข
    5. **Deny by Default (Invite-Only)**: หากไม่เข้าเงื่อนไขใดข้างต้น ปฏิเสธการเข้าสู่ระบบแบบ Fail Closed พร้อม Redirect กลับ `/login?oauthError=not_invited` โดยไม่สร้างบัญชีและบันทึก Audit Log (`AUTH_GOOGLE_LOGIN_DENIED`)

- **FR-GA-04: TOTP MFA Enforcement After Google OAuth**
  - เมื่อยืนยันตัวตนกับ Google สำเร็จ ให้ใช้ Session & MFA Policy เดียวกับ Email/Password Login:
    - หากผู้ใช้เป็น **Platform Super Admin** (หรือมีสิทธิ์ Admin ที่บังคับ MFA) และยังไม่เปิด MFA → ออก Pre-MFA Session และ Redirect ไป `/mfa` (บังคับ Enroll TOTP)
    - หากผู้ใช้เปิดใช้งาน TOTP MFA (`mfaEnabled = true`) → ออก Pre-MFA Session และ Redirect ไป `/mfa` (บังคับ Verify TOTP)
    - มิฉะนั้น → ออก Full Authenticated HttpOnly Session Cookie พร้อม `activeOrganizationId` และ Redirect ไป `/my-work` (หรือ `/projects`)

- **FR-GA-05: Profile Google Link / Unlink & Password Setup (`/settings/security`)**
  - แสดงสถานะการเชื่อมต่อบัญชี Google (`connected`, `providerEmail`, `hasPassword`) ใน `GET /api/v1/auth/me`
  - ผู้ใช้ที่ล็อกอินอยู่สามารถกด **"เชื่อมบัญชี Google"** (`GET /api/v1/auth/google/start?mode=link`) เพื่อผูกบัญชี Google (ตรวจสอบว่า `google_sub` ไม่ถูกผูกกับผู้ใช้อื่นอยู่แล้ว)
  - ผู้ใช้สามารถกด **"ยกเลิกการเชื่อมบัญชี Google"** (`DELETE /api/v1/auth/google/link`) ได้เฉพาะเมื่อมีรหัสผ่านตั้งไว้แล้ว (`hasPassword === true`) เพื่อป้องกัน Account Lockout
  - ผู้ใช้ที่สร้างบัญชีผ่าน Google (`hasPassword === false`) สามารถ **"ตั้งรหัสผ่านสำรอง"** (`POST /api/v1/auth/set-password`) ได้โดยไม่ต้องกรอกรหัสผ่านเดิม (ผ่าน Password Policy + Breached Check ตาม `SECURITY-12`)

- **FR-GA-06: Bilingual UI & Setup Documentation**
  - ทุก UI ใหม่ (ปุ่ม Google Login, ข้อความ error ของ OAuth, Organization Switcher, หน้า Platform Organizations, หน้า Org Settings/Google Domains, การ์ดเชื่อมบัญชี Google ใน Security Settings) ต้องรองรับ **2 ภาษา TH ↔ EN** ครบถ้วนใน [th.json](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/i18n/locales/th.json) และ [en.json](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/i18n/locales/en.json)
  - จัดทำเอกสารคู่มือตั้งค่า Google Cloud Console OAuth 2.0 Credentials พร้อมอัปเดต `.env.example` และ `docker-compose.yml`

---

## 4. Non-Functional Requirements & Extension Compliance

### 4.1 Security Baseline Compliance (`SECURITY-01` – `SECURITY-15`)
| Rule | Applicability & Requirement | Status |
|---|---|---|
| `SECURITY-01` | PostgreSQL TLS + encryption at rest (คงเดิม); OAuth state cookies encrypted/HMAC-signed with `SESSION_SECRET` | Compliant (Design Target) |
| `SECURITY-02` | Caddy access logs cover `/api/v1/auth/google/*` and `/api/v1/organizations/*` (never logging `code`/`state` query secrets in app logs) | Compliant (Design Target) |
| `SECURITY-03` | Structured Fastify/Pino logs with `correlationId`; redact `GOOGLE_CLIENT_SECRET`, OAuth `code`, `id_token`, `access_token`, `code_verifier` | Compliant (Design Target) |
| `SECURITY-04` | Security headers unchanged; OAuth redirect flow avoids loading untrusted third-party Google JS SDK (no CSP weakening needed!) | Compliant (Design Target) |
| `SECURITY-05` | Strict Zod validation on org creation/update, slug regex `^[a-z0-9-]+$`, domain allowlist validation, OAuth callback query params | Compliant (Design Target) |
| `SECURITY-06` | Least-privilege 2-tier RBAC (`platform.*` vs `org.*` vs `project.*`); explicit separation of Platform Super Admin & Org Admin | Compliant (Design Target) |
| `SECURITY-07` | Outbound HTTPS restricted to Google OIDC endpoints (`oauth2.googleapis.com`, `www.googleapis.com/oauth2/v3/certs`); no new inbound ports | Compliant (Design Target) |
| `SECURITY-08` | Deny-by-default auth + server-side `activeOrganizationId` tenant guard on every resource query/mutation & WebSocket room; full server-side Google ID Token signature/aud/iss/exp/nonce verification | Compliant (Design Target) |
| `SECURITY-09` | Zero default Google credentials; generic safe error codes on OAuth callback failure (no stack trace/internal leak) | Compliant (Design Target) |
| `SECURITY-10` | Minimal pinned dependencies (prefer Node built-in `crypto` + `fetch` + `jose` if needed, pinned in `pnpm-lock.yaml`, `pnpm audit` = 0 high/critical) | Compliant (Design Target) |
| `SECURITY-11` | Dedicated `GoogleOAuthService` & `OrganizationsService` modules; rate limiting on `/api/v1/auth/google/*` and `/api/v1/organizations/switch`; misuse cases addressed (CSRF, replay, unverified email takeover, cross-tenant IDOR, last-auth-method lockout) | Compliant (Design Target) |
| `SECURITY-12` | HttpOnly/SameSite/Secure session cookies, Argon2id/scrypt passwords, TOTP MFA enforced after Google login, no secrets in code | Compliant (Design Target) |
| `SECURITY-13` | JWKS signature verification on Google ID tokens; append-only audit logs with `organizationId`, `actorId`, `beforeState`, `afterState` for all org/oauth actions | Compliant (Design Target) |
| `SECURITY-14` | Security audit events (`AUTH_GOOGLE_LOGIN_SUCCESS`, `AUTH_GOOGLE_LOGIN_DENIED`, `OAUTH_GOOGLE_AUTO_LINKED`, `OAUTH_GOOGLE_UNLINKED`, `ORG_CREATED`, `ORG_SUSPENDED`, `CROSS_TENANT_ACCESS_DENIED`) | Compliant (Design Target) |
| `SECURITY-15` | Explicit `try/catch` around all Google HTTP/JWKS calls with fail-closed behavior; DB transactions rolled back on quota/migration errors | Compliant (Design Target) |

### 4.2 Property-Based Testing (`PBT-01` – `PBT-10`)
- ใช้ `fast-check` + `Vitest` (ตาม `PBT-09` ที่เลือกไว้ใน v1.0.0) พร้อม seed logging และ shrinking (`PBT-08`)
- คุณสมบัติเป้าหมายที่ต้องพิสูจน์ด้วย PBT ควบคู่กับ Example-Based Tests (`PBT-10`):
  - **Tenant Isolation Invariant (`PBT-03`)**: ผู้ใช้ใน Org A ไม่มีวันได้รับสิทธิ์หรือเห็นทรัพยากรของ Org B ไม่ว่าจะสุ่ม Role/Permission ใดก็ตาม (ยกเว้น Platform Super Admin เมื่อสลับเข้า Org)
  - **OAuth PKCE & Signed State Round-Trip (`PBT-02`)**: `verifySignedOAuthState(signOAuthState(payload)) === payload` และ tampered state/expired state ถูกปฏิเสธ 100%
  - **Google Account Resolution & Domain Allowlist Invariant (`PBT-03`, `PBT-04`)**: `email_verified === false` ถูกปฏิเสธเสมอ; domain matching เป็น case-insensitive และ idempotent; ล็อกอินซ้ำไม่สร้างบัญชีซ้ำ (`f(f(x)) = f(x)`)
  - **Account Lockout Prevention Invariant (`PBT-03`)**: `canUnlinkGoogle(hasPassword)` คืน `false` เสมอเมื่อ `hasPassword === false`

### 4.3 Resiliency Baseline Compliance (`RESILIENCY-01` – `RESILIENCY-15`)
- **RESILIENCY-01 (Criticality)**: Identity/OAuth & Tenant Context Guard = **Critical**; Org Management = **High**.
- **RESILIENCY-02 / 08 / 11 / 12**: คงเป้าหมาย v1.0.0 (Single-region Docker Compose, Backup & Restore RTO/RPO ระดับชั่วโมง, `backup-db.sh` ก่อนรัน Multi-Tenant migration).
- **RESILIENCY-03 / 04**: คง Change Management (Git PR + SemVer) และ Additive SQL Migration + Version-pinned Rollback.
- **RESILIENCY-10 (Dependency Isolation & Graceful Degradation)**:
  - ตั้ง **Explicit Timeout (5s)** + **Bounded Retry (1 retry on transient 5xx/network error)** และ **In-Memory JWKS Cache (TTL + refresh on unknown `kid`)** สำหรับการเรียก Google OAuth/JWKS endpoints
  - **Graceful Degradation**: หาก Google OAuth ล่มหรือไม่ตอบสนอง การล็อกอินด้วย Email/Password และการเข้าใช้งาน Session เดิมของทุกองค์กรยังคงทำงานได้ 100% โดยไม่ได้รับผลกระทบ
- **RESILIENCY-05 / 06 / 14 / 15**: เพิ่ม structured metrics/audit logging สำหรับ OAuth latency/errors และครอบคลุมกรณีทดสอบ Failover/Google Outage ในเอกสาร Test Instructions.
