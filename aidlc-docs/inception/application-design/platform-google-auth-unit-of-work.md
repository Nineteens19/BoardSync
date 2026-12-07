# Units of Work — Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

การแบ่งหน่วยพัฒนา (Domain-Driven Sequential Decomposition) ต่อเนื่องจาก Unit 1–4 ของ BoardSync v1.0.0:

---

## Unit 5: `unit-5-multitenant-org-platform`
**Multi-Tenant Organization Platform, 2-Tier Admin Governance & Strict Tenant Isolation**

- **Domain Responsibility**:
  - สร้างโมเดลข้อมูล Multi-Tenant (`organizations`, `organization_members`, `organization_invitations`, `users.is_platform_admin`, `user_sessions.active_organization_id`, `organization_id` บน `teams`, `projects`, `roles`, `audit_logs`) พร้อม Additive Idempotent SQL Migration ย้ายข้อมูลเดิมทั้งหมดเข้า `Default Organization` (`slug: 'default'`)
  - พัฒนา `OrganizationsService` และ REST routes:
    - Platform Admin Console API (`/api/v1/platform/organizations`, `POST`, `PATCH`)
    - Active Org & Switching API (`/api/v1/organizations/me`, `/api/v1/organizations/switch`, `/api/v1/organizations/current`, `/api/v1/organizations/current/google-policy`, `/api/v1/organizations/current/members`, `/api/v1/organizations/current/invitations/:id`)
  - บังคับ 2-Tier RBAC (`Platform Super Admin` vs `Organization Admin` vs `Org Member`) และโควตา `maxUsers`/`maxProjects` ภายใน DB Transaction (`SELECT ... FOR UPDATE`)
  - บังคับ **Strict Tenant Isolation (`SECURITY-08`)** ครอบคลุมทุกโมดูลเดิม (`AuthService`, `RbacService`, `ProjectsService`, `WorkItemsService`, `BoardService`, `SprintsService`, `AuditService`, `RealtimeGateway`, User Directory, `My Work`, `PM Workload Radar`)
  - พัฒนา Frontend UI 2 ภาษา (TH/EN): Organization Switcher บน `AppShell`, หน้า Platform Organizations Console (`/platform/organizations`), หน้า Org Settings & Members/Invites/Google Policy (`/admin/org-settings`), อัปเดตหน้า Admin Users/Teams/Roles/Audit Logs ให้สอดคล้องกับ Active Org
- **Packages Modified**: `packages/shared`, `apps/api`, `apps/web`
- **Verification Gate**: `corepack pnpm typecheck && corepack pnpm build && corepack pnpm test` (รวม Unit + Integration + PBT `unit5-multitenant.pbt.test.ts` + regression 65 tests เดิมผ่าน 100%)

---

## Unit 6: `unit-6-google-oauth-account-security`
**Google / Gmail OAuth 2.0 / OIDC Login, Account Linking, MFA & Resiliency**

- **Domain Responsibility**:
  - Additive SQL Migration เพิ่มตาราง `user_oauth_identities` (`provider`, `provider_subject`, `provider_email`) และปรับ `users.password_hash` เป็น nullable สำหรับบัญชีที่สร้างผ่าน Google Invite / Org Domain Auto-Join
  - พัฒนา `GoogleOAuthService` ด้วย Node.js Built-in `node:crypto` + `fetch` (**Zero New Dependencies** ตาม `SECURITY-10`):
    - `GET /api/v1/auth/providers` (`{ googleEnabled }`)
    - `GET /api/v1/auth/google/start?mode=login|link` (PKCE `S256`, AES-256-GCM HttpOnly state cookie อายุ 5 นาที, `nonce`)
    - `GET /api/v1/auth/google/callback` (constant-time state check, bounded anti-replay guard, 5s timeout + 1 retry token exchange, In-Memory JWKS TTL Cache RS256 verification, `email_verified === true`)
    - Account Resolution Pipeline: Linked `google_sub` → Auto-Link Verified Email → Pending `organization_invitations` Provisioning → Org `googleAllowedDomains` Auto-Join (under `maxUsers` quota) → Fail-Closed Invite-Only Deny
    - บังคับ TOTP MFA ต่อหลัง Google Login สำหรับ Admin และผู้ใช้ที่เปิด MFA (`US-35`)
    - `DELETE /api/v1/auth/google/link` (ป้องกัน Account Lockout เมื่อ `hasPassword === false`) และ `POST /api/v1/auth/set-password`
  - พัฒนา Frontend UI 2 ภาษา (TH/EN):
    - ปุ่ม Google Sign-In แบบมีเงื่อนไข (`googleEnabled`) + ข้อความ Error 2 ภาษาบน `LoginPage.tsx`
    - การ์ดจัดการบัญชี Google (สถานะ, ปุ่มเชื่อม/ยกเลิกเชื่อม) + ฟอร์มตั้งรหัสผ่านสำรองบน `SecuritySettingsPage.tsx`
  - อัปเดต `.env.example`, `docker-compose.yml` และสร้างคู่มือตั้งค่า Google Cloud Console (`docs/GOOGLE_OAUTH_SETUP.md`)
- **Packages Modified**: `packages/shared`, `apps/api`, `apps/web`, `docker-compose.yml`, `.env.example`, `docs/`
- **Verification Gate**: `corepack pnpm typecheck && corepack pnpm build && corepack pnpm test` (รวม Unit + Integration + PBT `unit6-google-oauth.pbt.test.ts`), ตามด้วย **Build and Test** (`FC_NUM_RUNS=250`, `pnpm audit`, Live PostgreSQL Migration, Docker Compose Rebuild & Health Check)
