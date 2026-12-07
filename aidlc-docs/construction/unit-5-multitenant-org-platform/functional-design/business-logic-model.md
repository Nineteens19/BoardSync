# Unit 5 Business Logic Model (`unit-5-multitenant-org-platform`)

## 1. 2-Tier Effective Policy Resolution (`packages/shared`)
- `EffectivePolicy` ขยายฟิลด์:
  - `isPlatformAdmin: boolean` (สิทธิ์สูงสุดระดับแพลตฟอร์ม: ผ่าน `platform.*`, `org.*`, และ `admin.*` ภายใน Active Org)
  - `activeOrgRole: 'ORG_ADMIN' | 'ORG_MEMBER' | null`
  - `isOrgAdmin: boolean` (`isPlatformAdmin || activeOrgRole === 'ORG_ADMIN'`)
  - `isGlobalAdmin: boolean` (คง backward compatibility สำหรับโค้ดเดิม: เทียบเท่า `isOrgAdmin` ภายใน Active Org — ไม่มีสิทธิ์ระดับแพลตฟอร์มเว้นแต่ `isPlatformAdmin === true`)
- เมื่อ `activeOrgRole === 'ORG_ADMIN'` (หรือ `isPlatformAdmin === true`), `PolicyEvaluator` ให้สิทธิ์ระดับองค์กร (`admin.manage_users`, `admin.manage_teams`, `admin.manage_roles`, `admin.view_audit_logs`, `org.manage_settings`, `org.manage_members`, `project.create`, `project.delete`, `analytics.view_portfolio`, `capacity.manage_team`, `analytics.view_team`) เฉพาะภายใน `activeOrganizationId` พร้อม `globalVisibilityScope = 'ALL_TEAMS'` (scoped เฉพาะ Active Org!)
- `platform.manage_organizations` และ `platform.view_audit_logs` อนุญาตเฉพาะ `isPlatformAdmin === true` เท่านั้น!

## 2. Active Organization Resolution & Fail-Closed Guard (`createAuthGuard`)
1. โหลด session + user + รายการองค์กรที่เข้าถึงได้ (`organization_members` สถานะ `ACTIVE` หรือทุก `organizations` หาก `isPlatformAdmin`)
2. หา `activeOrganizationId`:
   - ใช้ `user_sessions.active_organization_id` หากผู้ใช้ยังมีสิทธิ์เข้าถึงองค์กรนั้น
   - มิฉะนั้น fallback ไปยังองค์กรแรกที่ `status === 'ACTIVE'` ที่ผู้ใช้สังกัด (และอัปเดต `user_sessions`)
   - หากไม่สังกัดองค์กรที่ `ACTIVE` เลย (และไม่ใช่ Platform Admin) → โยน `403 NO_ACTIVE_ORGANIZATION`
3. ตรวจสถานะ Active Org:
   - หาก `activeOrg.status === 'SUSPENDED'` และ `!options.allowSuspendedOrg && !user.isPlatformAdmin` → โยน `403 ORGANIZATION_SUSPENDED`
4. โหลด `project_members` และ `user_global_roles` เฉพาะของ `activeOrganizationId` เพื่อสร้าง `EffectivePolicy`

## 3. Atomic Quota Enforcement (`FR-MT-05`)
- ฟังก์ชัน `assertOrgUserQuota(tx, orgId)` และ `assertOrgProjectQuota(tx, orgId)`:
  1. `SELECT max_users, max_projects, status FROM organizations WHERE id = orgId AND deleted_at IS NULL FOR UPDATE`
  2. หากไม่พบ → `404`; หาก `status !== 'ACTIVE'` → `403 ORGANIZATION_SUSPENDED`
  3. นับแถว `organization_members` (`status = 'ACTIVE'`) หรือ `projects` (`deleted_at IS NULL`) ใน transaction เดียวกัน
  4. หาก `currentCount >= quota` → โยน `409 QUOTA_EXCEEDED`

## 4. Last Org Admin Protection & Safe Member Removal (`Q1 = A`)
- เมื่อเรียก `PATCH /api/v1/organizations/current/members/:userId` เพื่อลด `orgRole` จาก `ORG_ADMIN` → `ORG_MEMBER` หรือเปลี่ยน `status` → `SUSPENDED` หรือลบสมาชิกออกจาก Org (`DELETE`):
  - หากเป้าหมายกำลังเป็น `ACTIVE` `ORG_ADMIN`: นับจำนวน `ACTIVE` `ORG_ADMIN` ใน Org นั้น (`FOR UPDATE`) หากเหลือ ≤ 1 คน → ปฏิเสธด้วย `400 LAST_ORG_ADMIN_PROTECTED`
- เมื่อนำสมาชิกออกจากองค์กร:
  - ลบแถวใน `organization_members` ของ Org นั้น
  - ลบแถวใน `team_members` และ `project_members` เฉพาะทีม/โปรเจกต์ที่อยู่ใน Org นั้น
  - รีเซ็ต `user_sessions.active_organization_id = NULL` สำหรับ session ของผู้ใช้นั้นที่กำลังชี้มาที่ Org นี้
  - คงแถว `users` ไว้เพื่อให้สมาชิกยังใช้งานในองค์กรอื่นได้ตามปกติ

## 5. Strict Cross-Tenant Isolation Across All Existing Services (`US-30`, `SECURITY-08`)
- `TeamsService / ProjectsService`:
  - `listTeams` / `createTeam` / `updateTeam` / `deleteTeam`: บังคับ `teams.organizationId === actor.activeOrganizationId`
  - `listProjects` / `createProject` / `deleteProject` / `listProjectMembers` / `inviteMember` / `addTeamMembers`: บังคับ `projects.organizationId === actor.activeOrganizationId` และตรวจสอบว่าผู้ถูกเชิญเป็นสมาชิก `ACTIVE` ของ `actor.activeOrganizationId`
  - `searchDirectory`: คืนเฉพาะผู้ใช้ที่เป็นสมาชิก `ACTIVE` ใน `actor.activeOrganizationId`
- `RbacService`:
  - `listRoles`: คืนเฉพาะ System Roles (`organization_id IS NULL`) + Custom Roles ของ `actor.activeOrganizationId`
  - `createCustomRole`: บันทึก `organizationId = actor.activeOrganizationId`
  - `listUsers` / `createUser` / `toggleUserStatus` / `resetUserPassword`: สำหรับ `ORG_ADMIN` จะจัดการเฉพาะผู้ใช้ที่สังกัด `actor.activeOrganizationId` เท่านั้น (และเมื่อสร้างผู้ใช้ใหม่จะเช็กโควตา `maxUsers` + เพิ่มเข้า `organization_members` ของ Active Org อัตโนมัติ)
- `WorkItemsService`, `BoardService`, `SprintsService` (รวม `getMyWork`, `getOverlapTimeline`, `getTeamWorkloadRadar`, `getPortfolioRollup`):
  - ทุก project-scoped operation ตรวจ `project.organizationId === actor.activeOrganizationId` (หากไม่ตรง → บันทึก `CROSS_TENANT_ACCESS_DENIED` และโยน `403 FORBIDDEN`)
  - `getMyWork`, `getOverlapTimeline`, `getTeamWorkloadRadar`, `getPortfolioRollup` กรอง `eq(projects.organizationId, actor.activeOrganizationId)` เสมอ
- `RealtimeGateway`:
  - เมื่อ client เชื่อม `/ws/projects/:projectId` ตรวจว่า `project.organizationId === auth.activeOrganizationId` ก่อนอนุญาต subscribe room
- `AuditService`:
  - บันทึก `organizationId` บนทุก audit record; `queryLogs` บังคับกรอง `organizationId === actor.activeOrganizationId` สำหรับ Org Admin และอนุญาตตัวกรอง `?organizationId=ALL|<uuid>` เฉพาะ Platform Super Admin
