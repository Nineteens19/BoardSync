# แผนการสร้างโค้ด — Unit 2: `unit-2-identity-projects-rbac` (Code Generation Plan)

เอกสารนี้เป็น Single Source of Truth สำหรับการสร้างโค้ด Backend (`apps/api`) และ Frontend (`apps/web`) ของ **Unit 2 (`unit-2-identity-projects-rbac`)** ใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync`)

---

## 1. บริบทและขอบเขตของ Unit 2
- **Workspace Root**: `/Users/nineteen/Project_dev/BoardSync`
- **Upstream Dependencies**: Unit 1 (`@boardsync/shared`, Unified PostgreSQL 16 Drizzle Schema, Fastify Foundation & `AuditService`)
- **User Stories Traceability (8 Stories)**:
  - [x] `US-01`: Login Email/Password + Argon2id + Breached Password Check + Brute-Force Lockout (5 fails → 15m) + Session Cookie/Revocation
  - [x] `US-02`: TOTP MFA Enroll/Confirm/Verify + AES-256-GCM Secret Encryption + Recovery Codes (บังคับ Admin / เลือกได้สำหรับผู้ใช้ทั่วไป)
  - [x] `US-03`: Admin User Management + Bilingual UI Switcher (`th`/`en`) + Profile Preferences
  - [x] `US-04`: Custom Role & Permission Matrix CRUD + Audit Trail + System/In-Use Protection
  - [x] `US-05`: Multi-Team Management & Multi-Team Membership
  - [x] `US-06`: Server-Side Auth & RBAC Middleware (Deny-by-default, Visibility Scope & IDOR Prevention)
  - [x] `US-07`: View Switcher (`My Work` / `Team Overview` / `Cross-Team Overview`) ตามสิทธิ์
  - [x] `US-23`: เปิด Project ใหม่ (`project.create` + Auto Default 4 Columns & 2 Swimlanes) + เชิญสมาชิกเข้า Project (`project.invite_member` + Privilege Escalation Guard + `PENDING`/`ACCEPTED`/`DECLINED`/`REVOKED`) + Directory Autocomplete + In-App Notification Bell

---

## 2. ลำดับขั้นตอนการสร้างโค้ด (Execution Steps)

- [x] **Step 1 — Backend Security Crypto, Password Validator & Invitation Pure Logic (`apps/api/src/modules/auth/`)**
  - สร้าง `apps/api/src/modules/auth/crypto.ts` (AES-256-GCM encrypt/decrypt สำหรับ TOTP MFA secret, Random Session Token & SHA-256 hash, Recovery codes generator/verifier, Argon2id hash/verify + Dummy verify timing-attack guard)
  - สร้าง `apps/api/src/modules/auth/password-policy.ts` (8–128 chars + Breached/Common password blocklist check)
  - สร้าง `apps/api/src/modules/projects/invitation-rules.ts` (Pure state transition validator สำหรับ `PENDING` → `ACCEPTED` / `DECLINED` / `REVOKED` / `EXPIRED`)

- [x] **Step 2 — Backend Auth, MFA, Session Guard & CLI Bootstrap Admin (`apps/api/src/modules/auth/`)**
  - สร้าง `apps/api/src/modules/auth/auth.service.ts` (Login + 5-fail 15-min lockout + Audit Alert, TOTP MFA Enroll/Confirm/Verify via `otpauth`, Session issue/validate/revoke/revokeAll, Change Password, Preferences)
  - สร้าง `apps/api/src/modules/auth/auth.routes.ts` (`/api/v1/auth/*` พร้อม Strict Rate Limit 10/min บน login/mfa และ HttpOnly/SameSite/Secure Cookie)
  - สร้าง `apps/api/src/db/bootstrap-admin.ts` (CLI Idempotent `pnpm db:bootstrap-admin` อ่านจาก Env Var ชั่วคราว ตาม `SECURITY-09`, `SECURITY-12`) และเพิ่ม script ใน `apps/api/package.json` และ root `package.json`

- [x] **Step 3 — Backend RBAC Middleware, Custom Roles, Users, Teams & Projects/Invite Modules (`apps/api/src/modules/rbac/` & `projects/`)**
  - สร้าง `apps/api/src/modules/rbac/rbac.service.ts` (Load EffectivePolicy จาก `user_global_roles` + `project_members`, CRUD Custom Roles + Last-Admin/System/In-use guard + Audit Alert)
  - สร้าง `apps/api/src/modules/rbac/rbac.guard.ts` (`requireAuth`, `requireMfaVerified`, `requirePermission`, `requireAnyProjectPermission` — Fail-closed `401`/`403` + Audit `AUTHZ_DENIED`)
  - สร้าง `apps/api/src/modules/rbac/rbac.routes.ts` (`/api/v1/roles/*`, `/api/v1/admin/audit-logs`)
  - สร้าง `apps/api/src/modules/projects/projects.service.ts` (Admin User CRUD + Last Active Admin guard + Session revoke on deactivate, User Directory Autocomplete, Multi-Team CRUD/Members, Create Project + Default 4 Columns/2 Swimlanes, Invite Member + Privilege Escalation Guard + Respond/Revoke)
  - สร้าง `apps/api/src/modules/projects/projects.routes.ts` (`/api/v1/admin/users/*`, `/api/v1/users/directory`, `/api/v1/teams/*`, `/api/v1/projects/*`, `/api/v1/invitations/*`)
  - เชื่อมต่อ `@fastify/cookie` และลงทะเบียน Routes ทั้งหมดใน `apps/api/src/app.ts`

- [x] **Step 4 — Backend Unit Tests, Security Tests & Unit 2 Property-Based Tests (`PBT-01..10`)**
  - สร้าง `apps/api/tests/unit2-security.pbt.test.ts` (ทดสอบด้วย `fast-check`: `PROP-AUTH-01` AES-256-GCM round-trip + random IV, `PROP-AUTH-02` Session token hash determinism, `PROP-AUTH-03` Password policy/breached list invariant, `PROP-INV-01` Invitation state transition invariant)
  - สร้าง `apps/api/tests/unit2-auth-rbac-projects.test.ts` (Example-based & Fastify inject tests: Login/Lockout/MFA enforcement, IDOR & Privilege Escalation denial `403`, Last Admin protection, Project creation defaults & Invite Accept/Decline/Revoke)

- [x] **Step 5 — Frontend Workspace Setup (`apps/web` — React 19 + Vite + Tailwind CSS 4 + Zustand + `react-i18next`)**
  - สร้าง `apps/web/package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/index.css` (Modern Enterprise Clean Light + Dark mode tokens + Thai font stack)
  - สร้าง `apps/web/src/i18n/index.ts`, `locales/th.json`, `locales/en.json` (Bilingual TH/EN ครบทุกหน้าจอ)
  - สร้าง `apps/web/src/lib/api-client.ts` (Fetch wrapper พร้อม `credentials: 'include'`, Error parsing)
  - สร้าง Zustand Stores: `apps/web/src/stores/auth.store.ts`, `theme.store.ts`, `project.store.ts`

- [x] **Step 6 — Frontend Features & Pages (`apps/web/src/features/`) พร้อม `data-testid` ครบทุกจุด**
  - สร้าง `apps/web/src/features/auth/LoginPage.tsx` และ `MfaChallengePage.tsx` (Enroll QR/URI + Recovery Codes & Verify 6-digit)
  - สร้าง `apps/web/src/components/AppShell.tsx` (Sidebar + Project Switcher + View Switcher + Notification Bell Invitations Drawer + Language Toggle + Theme Toggle + Logout)
  - สร้าง `apps/web/src/features/projects/ProjectsListPage.tsx` (Create Project Modal), `ProjectMembersInvitePage.tsx` (Directory Autocomplete + Invite + Pending Revoke)
  - สร้าง `apps/web/src/features/admin-rbac/CustomRolesMatrixPage.tsx` (Interactive Visibility + Permission Matrix), `AdminUsersPage.tsx`, `AdminTeamsPage.tsx`, `AdminAuditLogsPage.tsx`
  - สร้าง `apps/web/src/features/settings/SecuritySettingsPage.tsx` (MFA toggle, Change password, Locale, `defaultDailyHours`)
  - สร้าง `apps/web/src/App.tsx` และ `apps/web/src/main.tsx` พร้อม Protected Routing

- [x] **Step 7 — Verification (`install`, `typecheck`, `build`, `test`, `test:pbt`) & Unit 2 Code Summary**
  - รัน `corepack pnpm install`, `corepack pnpm typecheck`, `corepack pnpm build`, `corepack pnpm test` และ `FC_NUM_RUNS=250 corepack pnpm test:pbt` ยืนยันผ่าน 100% ทั้ง 3 แพ็กเกจ (`@boardsync/shared`, `@boardsync/api`, `@boardsync/web`)
  - สร้าง `aidlc-docs/construction/unit-2-identity-projects-rbac/code/unit-2-summary.md`
