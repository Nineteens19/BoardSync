# สรุปผลการสร้างโค้ด — Unit 2: `unit-2-identity-projects-rbac` (Code Summary)

## 1. ไฟล์ที่สร้างและปรับปรุงใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync`)

### Backend (`apps/api`)
- **Auth & MFA (`US-01`, `US-02`, `US-03`)**:
  - [src/modules/auth/crypto.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/auth/crypto.ts) — Argon2id hash/verify + Dummy verify timing guard, AES-256-GCM TOTP secret encryption, Session SHA-256 hash, Recovery codes
  - [src/modules/auth/password-policy.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/auth/password-policy.ts) — นโยบายความยาว 8–128 ตัวอักษร + Breached password blocklist
  - [src/modules/auth/auth.service.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/auth/auth.service.ts) — Login + 5-fail 15-min lockout, TOTP MFA Enroll/Confirm/Verify (บังคับ Admin), Server-side session revocation, Preferences & Change Password
  - [src/modules/auth/auth.routes.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/auth/auth.routes.ts) — `/api/v1/auth/*` (Rate limit 10/min บน login/MFA + HttpOnly/SameSite/Secure Cookie)
  - [src/db/bootstrap-admin.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/db/bootstrap-admin.ts) — Idempotent CLI `pnpm db:bootstrap-admin` (อ่าน Env Var ชั่วคราว ไม่มี Default Credentials)
- **Custom RBAC & Guards (`US-04`, `US-06`, `US-07`)**:
  - [src/modules/rbac/rbac.service.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/rbac/rbac.service.ts) — Effective Policy loader, Custom Role Matrix CRUD (ป้องกันลบ System/In-use Role + Audit Alert), Last Active Admin check, Audit Log query
  - [src/modules/rbac/rbac.guard.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/rbac/rbac.guard.ts) — `createAuthGuard` (Deny-by-default + MFA gate) และ `createPermissionGuard` (Fail-closed `403` + Audit `AUTHZ_DENIED`)
  - [src/modules/rbac/rbac.routes.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/rbac/rbac.routes.ts) — `/api/v1/roles/*` และ `/api/v1/admin/audit-logs`
- **Users, Multi-Team, Projects & Invitations (`US-03`, `US-05`, `US-23`)**:
  - [src/modules/projects/invitation-rules.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/projects/invitation-rules.ts) — Pure state machine สำหรับ `PENDING` → `ACCEPTED`/`DECLINED`/`REVOKED`/`EXPIRED`
  - [src/modules/projects/projects.service.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/projects/projects.service.ts) — Admin User CRUD + Last Active Admin guard, Active Directory Autocomplete, Multi-Team CRUD, เปิด Project (Auto 4 Columns + 2 Swimlanes), Invite + Privilege Escalation Guard + Accept/Decline/Revoke
  - [src/modules/projects/projects.routes.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/modules/projects/projects.routes.ts) — `/api/v1/admin/users/*`, `/api/v1/users/directory`, `/api/v1/teams/*`, `/api/v1/projects/*`, `/api/v1/invitations/*`
  - แก้ไข [src/app.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/src/app.ts) เพื่อลงทะเบียน `@fastify/cookie` และ Routes ทั้งหมดของ Unit 2
- **Tests (Security + Example-Based + PBT)**:
  - [tests/unit2-security.pbt.test.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/tests/unit2-security.pbt.test.ts) — `fast-check` PBT (`PROP-AUTH-01..03`, `PROP-INV-01`)
  - [tests/unit2-auth-rbac-projects.test.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/api/tests/unit2-auth-rbac-projects.test.ts) — Argon2id/Breached check, AES-256-GCM tamper detection, 401/MFA gate, 403 RBAC/IDOR/Privilege Escalation, Invitation transitions

### Frontend (`apps/web`)
- **Workspace & Core**: [apps/web/package.json](file:///Users/nineteen/Project_dev/BoardSync/apps/web/package.json), [tsconfig.json](file:///Users/nineteen/Project_dev/BoardSync/apps/web/tsconfig.json), [vite.config.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/web/vite.config.ts), [index.html](file:///Users/nineteen/Project_dev/BoardSync/apps/web/index.html), [src/index.css](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/index.css), [src/lib/api-client.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/lib/api-client.ts)
- **Bilingual i18n (TH/EN)**: [src/i18n/index.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/i18n/index.ts), [locales/th.json](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/i18n/locales/th.json), [locales/en.json](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/i18n/locales/en.json)
- **Zustand Stores**: [auth.store.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/stores/auth.store.ts), [theme.store.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/stores/theme.store.ts), [project.store.ts](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/stores/project.store.ts)
- **Pages & Components (พร้อม `data-testid`)**:
  - [AppShell.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/components/AppShell.tsx) (Sidebar, Role-aware View Switcher, Notification Bell Invitations Drawer, Language Toggle, Light/Dark Theme Toggle)
  - [LoginPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/auth/LoginPage.tsx), [MfaChallengePage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/auth/MfaChallengePage.tsx)
  - [ProjectsListPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/projects/ProjectsListPage.tsx), [ProjectMembersInvitePage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/projects/ProjectMembersInvitePage.tsx)
  - [CustomRolesMatrixPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/admin-rbac/CustomRolesMatrixPage.tsx), [AdminUsersPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/admin-rbac/AdminUsersPage.tsx), [AdminTeamsPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/admin-rbac/AdminTeamsPage.tsx), [AdminAuditLogsPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/admin-rbac/AdminAuditLogsPage.tsx)
  - [SecuritySettingsPage.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/features/settings/SecuritySettingsPage.tsx), [App.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/App.tsx), [main.tsx](file:///Users/nineteen/Project_dev/BoardSync/apps/web/src/main.tsx)

---

## 2. ผลการตรวจสอบและทดสอบจริง (Verified Test Results)
- `corepack pnpm typecheck`: **ผ่าน** (0 errors ทั้ง `@boardsync/shared`, `@boardsync/api`, `@boardsync/web`)
- `corepack pnpm build`: **ผ่าน** (Vite SPA production bundle 395 kB / 116 kB gzip + API & Shared `dist/`)
- `corepack pnpm test`: **ผ่าน 11 / 11 ไฟล์, 43 / 43 tests**
- `FC_NUM_RUNS=250 corepack pnpm test:pbt`: **ผ่าน 5 / 5 ไฟล์, 20 / 20 PBT tests**
