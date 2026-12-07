# Application Components — Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

## 1. Shared Package (`packages/shared`)
- **Component: `RbacPolicyAndTenantTypes` (`packages/shared/src/rbac/index.ts`, `packages/shared/src/validation/index.ts`)**
  - **Responsibility**: กำหนด 2-Tier Permission Keys (`platform.manage_organizations`, `platform.view_audit_logs`, `org.manage_settings`, `org.manage_members`), `OrgRole` (`'ORG_ADMIN' | 'ORG_MEMBER'`), `OrganizationSummaryDTO`, `GoogleAuthStatusDTO`, Zod validation schemas สำหรับ Organization CRUD, Slug, Allowed Email Domains, และ `PolicyEvaluator` ที่รองรับ `isPlatformAdmin` + `activeOrgRole` (scoped ตาม Active Organization)
  - **Interfaces**: Pure TypeScript types, Zod schemas, `PolicyEvaluator.resolveEffectivePolicy(...)`, `PolicyEvaluator.hasPermission(...)`

## 2. Backend API (`apps/api`)
- **Component: `OrganizationsService` (`apps/api/src/modules/organizations/organizations.service.ts`)**
  - **Responsibility**: จัดการวงจรชีวิตองค์กร (Platform CRUD, Suspend/Activate, Quota `maxUsers`/`maxProjects`, Org Settings & Google Allowed Domains), สมาชิกองค์กร (`organization_members`), คำเชิญเข้าองค์กร (`organization_invitations`), การสลับ Active Organization (`switchOrganization`), และการตรวจโควตาแบบ atomic transaction
  - **Interfaces**: REST routes `/api/v1/platform/organizations/*`, `/api/v1/organizations/*`

- **Component: `GoogleOAuthService` (`apps/api/src/modules/auth/google-oauth.service.ts`)**
  - **Responsibility**: จัดการ OAuth 2.0 / OIDC Authorization Code Flow + PKCE (`S256`) โดยไม่เพิ่ม npm dependency ใหม่ (ใช้ `node:crypto` + `fetch`), เข้ารหัส/ถอดรหัส AES-256-GCM HttpOnly state cookie พร้อม bounded anti-replay cache, แลก token ด้วย 5s timeout + 1 retry (`RESILIENCY-10`), ตรวจสอบลายเซ็น Google ID Token ผ่าน Google JWKS TTL Cache (`iss`, `aud`, `exp`, `nonce`, `email_verified === true`), และจัดการ Account Resolution Pipeline (Linked Sub → Auto-Link Verified Email → Org Invitation → Org Allowed Domain Auto-Join → Fail-Closed Deny)
  - **Interfaces**: REST routes `/api/v1/auth/providers`, `/api/v1/auth/google/start`, `/api/v1/auth/google/callback`, `/api/v1/auth/google/link` (DELETE)

- **Component: `AuthService` & `TenantAuthGuard` (`apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/rbac/rbac.guard.ts`)**
  - **Responsibility**:
    - ขยาย `user_sessions` ให้เก็บ `active_organization_id` และคืน `organizations[]`, `activeOrganizationId`, `isPlatformAdmin`, `activeOrgRole`, `googleLinked`, `googleEmail`, `hasPassword` ใน `GET /api/v1/auth/me`
    - เพิ่ม `setBackupPassword()` สำหรับผู้ใช้ที่สร้างผ่าน Google (`passwordHash === null`)
    - `createAuthGuard` แนบ `activeOrganizationId`, `isPlatformAdmin`, `activeOrgRole` ลงใน `request.auth` พร้อม Fail Closed (`403 ORGANIZATION_SUSPENDED`) หาก Active Org ถูกระงับ (ยกเว้นเส้นทางระดับ Platform / Org Switch / Auth)
    - เพิ่ม `createPlatformAdminGuard()` และ shared tenant assertion helper (`assertOrganizationScope`) สำหรับทุกโมดูลเดิม

- **Component: Tenant-Scoped Existing Domain Services (`RbacService`, `ProjectsService`, `WorkItemsService`, `BoardService`, `SprintsService`, `RealtimeGateway`, `AuditService`)**
  - **Responsibility**: บังคับกรองและตรวจสอบ `organization_id === actor.activeOrganizationId` ในทุก query, mutation, WebSocket room subscription, User Directory, `My Work`, `PM Workload Radar`, และ Audit Log recording/querying เพื่อรับประกัน Zero Cross-Tenant IDOR (`SECURITY-08`)

## 3. Frontend SPA (`apps/web`)
- **Component: `AuthStore` & `ProjectStore` (`apps/web/src/stores/auth.store.ts`, `project.store.ts`)**
  - **Responsibility**: จัดเก็บ `organizations`, `activeOrganizationId`, `isPlatformAdmin`, `activeOrgRole`, `googleLinked`, `googleEmail`, `hasPassword`, เมธอด `switchOrganization(orgId)` ที่รีเซ็ต project/board state และรีโหลดข้อมูลขององค์กรใหม่อัตโนมัติ

- **Component: `AppShell` + `OrganizationSwitcher` (`apps/web/src/components/AppShell.tsx`)**
  - **Responsibility**: เพิ่ม Organization Switcher ด้านบน Sidebar (เหนือ Project Switcher), เมนู **Platform Console (จัดการองค์กร)** เฉพาะ Platform Super Admin, และเมนู **ตั้งค่าองค์กร (Org Settings)** เฉพาะ Org Admin / Platform Admin (2 ภาษา TH/EN)

- **Component: `PlatformOrganizationsPage` (`apps/web/src/features/platform/PlatformOrganizationsPage.tsx`)**
  - **Responsibility**: หน้าจัดการองค์กรระดับแพลตฟอร์ม (`/platform/organizations`) สำหรับ Platform Super Admin: แสดงสถิติ/โควตาทุกองค์กร, สร้าง/แก้ไข/ระงับ/เปิดใช้องค์กร, แต่งตั้ง Org Admin, และกดสลับเข้าดูแลองค์กรได้ในคลิกเดียว

- **Component: `OrgSettingsPage` (`apps/web/src/features/admin-rbac/OrgSettingsPage.tsx`)**
  - **Responsibility**: หน้าตั้งค่าองค์กร (`/admin/org-settings`) สำหรับ Org Admin: แสดงโควตาปัจจุบัน (`users/maxUsers`, `projects/maxProjects`), จัดการนโยบาย Google Login ขององค์กร (Invite-Only vs Allowed Email Domains Auto-Join), และจัดการคำเชิญระดับองค์กร (`organization_invitations`)

- **Component: `LoginPage` & `SecuritySettingsPage` (`apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/settings/SecuritySettingsPage.tsx`)**
  - **Responsibility**:
    - `LoginPage`: เรียก `GET /api/v1/auth/providers` ซ่อนปุ่ม Google อัตโนมัติหากไม่ตั้งค่า Env, แสดงปุ่ม Google Sign-In และแปลข้อความ `oauthError` เป็น 2 ภาษา
    - `SecuritySettingsPage`: การ์ดจัดการบัญชี Google (สถานะการเชื่อม, ปุ่มเชื่อม/ยกเลิกเชื่อม พร้อมป้องกัน Account Lockout) และฟอร์มตั้งรหัสผ่านสำรองสำหรับบัญชีที่ยังไม่มีรหัสผ่าน
