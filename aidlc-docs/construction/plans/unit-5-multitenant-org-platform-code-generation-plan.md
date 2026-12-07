# Code Generation Plan — Unit 5 (`unit-5-multitenant-org-platform`)

## Unit Context
- **Workspace Root**: `/Users/nineteen/Project_dev/BoardSync` (Brownfield TypeScript Monorepo)
- **Stories Implemented**:
  - [x] `US-26`: Platform Super Admin — สร้าง แก้ไข ระงับ และตั้งโควตาองค์กร
  - [x] `US-27`: Platform Super Admin — แต่งตั้ง Org Admin และตรวจสอบ Platform Audit Logs
  - [x] `US-28`: Multi-Org Membership & Organization Switcher
  - [x] `US-29`: Organization Admin — จัดการผู้ใช้ คำเชิญ โควตา และ Custom Roles ภายในองค์กร
  - [x] `US-30`: Strict Cross-Tenant Data Isolation (ทุกโมดูล + `My Work` + `PM Workload Radar` + WebSocket)
  - [x] `US-31`: Backward-Compatible Migration สู่ `Default Organization`
- **Dependencies**: Existing BoardSync `v1.1` (`packages/shared`, `apps/api`, `apps/web`)
- **Database Entities Owned**: `organizations`, `organization_members`, `organization_invitations`, plus additive columns on `users`, `user_sessions`, `teams`, `projects`, `roles`, `audit_logs`

---

## Execution Steps (Sequential — Single Source of Truth)

- [x] **Step 1 — Shared 2-Tier RBAC, Tenant Rules & Zod Schemas (`packages/shared`)**
  - Modify `packages/shared/src/rbac/index.ts`: add `platform.manage_organizations`, `platform.view_audit_logs`, `org.manage_settings`, `org.manage_members`, `OrgRole`, `OrganizationSummaryDTO`, update `EffectivePolicy` (`isPlatformAdmin`, `isOrgAdmin`, `activeOrgRole`) & `PolicyEvaluator.resolveEffectivePolicy` (backward-compatible with existing tests)
  - Modify `packages/shared/src/validation/index.ts`: add `orgSlugSchema`, `createOrganizationSchema`, `updateOrganizationSchema`, `updateOrgGooglePolicySchema`, `orgMemberInviteSchema`, `updateOrgMemberSchema`, `switchOrganizationSchema`
  - Create `packages/shared/src/tenant/index.ts` & export from `packages/shared/src/index.ts`: pure business rule helpers (`isResourceInActiveOrg`, `canAddResourceWithinQuota`, `canModifyOrgAdminMembership`, `normalizeAllowedDomains`) for `PBT-01..04`

- [x] **Step 2 — PostgreSQL Additive Migration & Drizzle Schema (`apps/api`)**
  - Create `apps/api/src/db/migrations/0002_multitenant_organizations.sql`: create `organizations`, `organization_members`, `organization_invitations`, add `is_platform_admin` / `active_organization_id` / `organization_id`, replace unique indexes with per-org composite unique indexes (`uq_projects_org_key_active`, `uq_roles_system_name`, `uq_roles_org_name`), idempotent backfill into `Default Organization` (`00000000-0000-4000-8000-000000000100`), grant privileges to `boardsync_app`
  - Modify `apps/api/src/db/schema.ts`: mirror all new tables & additive columns in Drizzle schema
  - Modify `apps/api/src/db/bootstrap-admin.ts`: ensure bootstrapped admin gets `isPlatformAdmin = true` and `ORG_ADMIN` membership in `Default Organization`

- [x] **Step 3 — OrganizationsService & Routes (`apps/api/src/modules/organizations/`)**
  - Create `apps/api/src/modules/organizations/organizations.service.ts`: Platform Org CRUD/Suspend/Quotas, Org Switch (`POST /api/v1/organizations/switch`), Active Org Settings & Google Allowed Domains, Org Members & Invitations with atomic quota check (`SELECT ... FOR UPDATE`), Last Org Admin protection & safe member removal
  - Create `apps/api/src/modules/organizations/organizations.routes.ts`: register `/api/v1/platform/organizations/*` and `/api/v1/organizations/*` with strict Zod validation & guards

- [x] **Step 4 — AuthSession Active Organization Context & TenantAuthGuard (`apps/api`)**
  - Modify `apps/api/src/modules/auth/auth.service.ts`: return `isPlatformAdmin`, `activeOrganizationId`, `activeOrgRole`, `organizations[]`, `hasPassword`, `googleLinked`, `googleEmail` in `resolveSession` & `login`; auto-assign default active org on login/session resolution; accept optional `activeOrganizationId` filtering for assignments
  - Modify `apps/api/src/modules/rbac/rbac.guard.ts`: attach `activeOrganizationId`, `activeOrganizationStatus`, `isPlatformAdmin`, `activeOrgRole` to `request.auth`; enforce Fail-Closed `403 ORGANIZATION_SUSPENDED`; add `createPlatformAdminGuard()`

- [x] **Step 5 — Strict Tenant Isolation Across All Existing API Modules & WebSocket (`apps/api`)**
  - Modify `apps/api/src/modules/audit/audit.service.ts`: record `organizationId` and enforce org-scoped `queryLogs` (Platform Admin can filter across all orgs)
  - Modify `apps/api/src/modules/rbac/rbac.service.ts` & `rbac.routes.ts`: scope `listRoles`, `createCustomRole`, `listUsers`, `createUser` (quota-guarded + auto-add to active org), `toggleUserStatus`, `resetUserPassword` to `actor.activeOrganizationId`
  - Modify `apps/api/src/modules/projects/projects.service.ts` & `projects.routes.ts`: scope Teams, Projects (quota-guarded `maxProjects`), Members, Project Invitations, and User Directory to `actor.activeOrganizationId`
  - Modify `apps/api/src/modules/work-items/work-items.service.ts`, `apps/api/src/modules/board-lexorank/board.service.ts`, `apps/api/src/modules/sprints-capacity/sprints.service.ts`, and `apps/api/src/modules/realtime/realtime.gateway.ts`: assert `project.organizationId === actor.activeOrganizationId` (log `CROSS_TENANT_ACCESS_DENIED` on mismatch) and scope `My Work`, `Overlap Timeline`, `PM Workload Radar`, `Portfolio Rollup`, and WS rooms strictly to `actor.activeOrganizationId`
  - Modify `apps/api/src/app.ts`: wire `OrganizationsService` and `registerOrganizationRoutes`

- [x] **Step 6 — Frontend Auth/Org Store, Org Switcher & Navigation (`apps/web`)**
  - Modify `apps/web/src/stores/auth.store.ts`: store `isPlatformAdmin`, `activeOrganizationId`, `activeOrgRole`, `organizations`, add `switchOrganization(orgId)` resetting project state
  - Modify `apps/web/src/components/AppShell.tsx`: add `OrganizationSwitcher` dropdown (`data-testid="org-switcher-button"`), Platform Console link (`/platform/organizations`), Org Settings link (`/admin/org-settings`)
  - Modify `apps/web/src/i18n/locales/th.json` & `en.json`: add all new Platform/Org menu & UI translations (100% bilingual TH/EN)

- [x] **Step 7 — Frontend Platform Organizations Console & Org Settings Pages (`apps/web`)**
  - Create `apps/web/src/features/platform/PlatformOrganizationsPage.tsx`: Platform Super Admin console (KPI tiles, Create Org + initial Org Admin form, Edit Quota/Status/Suspend/Activate, 1-click Switch into Org, `data-testid`s, Light/Dark + TH/EN)
  - Create `apps/web/src/features/admin-rbac/OrgSettingsPage.tsx`: Org Admin page (Quota progress bars, Google Login Allowed Domains toggle & domain chip manager, Org Members role/status/remove + Pending Org Invitations, `data-testid`s, Light/Dark + TH/EN)
  - Modify `apps/web/src/App.tsx`: register `/platform/organizations` and `/admin/org-settings` routes

- [x] **Step 8 — Unit 5 Example-Based & Property-Based Tests (`packages/shared`, `apps/api`)**
  - Create `packages/shared/tests/tenant-rules.pbt.test.ts`: PBT verifying `PROP-MT-01` through `PROP-MT-05` (`fast-check` with seed logging & shrinking)
  - Create `apps/api/tests/unit5-multitenant.test.ts`: Example-based API & RBAC tests (Platform Org guard `403` for non-platform admin, `SUSPENDED` org fail-closed `403`, cross-tenant access denial, Org Switch authorization, quota enforcement)
  - Update any existing API test mocks (`resolveSession`) if needed so all 65 existing tests continue to pass 100%

- [x] **Step 9 — Unit 5 Verification Gate (`typecheck`, `build`, `test`)**
  - Run `corepack pnpm typecheck && corepack pnpm build && corepack pnpm test` and confirm 0 errors & 100% passing tests (plus dark-mode focus grep check on new web files)

- [x] **Step 10 — Unit 5 Code Summary Artifact**
  - Create `aidlc-docs/construction/unit-5-multitenant-org-platform/code/unit-5-summary.md` documenting all modified/created files, migration details, and verification results
