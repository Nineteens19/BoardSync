# Unit 5 Business Rules, Validation & Testable Properties (`PBT-01`)

## 1. Validation & Business Rules (`SECURITY-05`, `SECURITY-08`)
- **`BR-MT-01` (Organization Slug)**: ตัวพิมพ์เล็ก `a-z`, ตัวเลข `0-9`, และขีด `-`, ความยาว 2–64 ตัวอักษร, ไม่ขึ้นต้น/ลงท้ายด้วย `-`, ห้ามซ้ำในระบบ (`409 CONFLICT`)
- **`BR-MT-02` (Organization Quotas)**: `maxUsers` ∈ `[1, 10000]`, `maxProjects` ∈ `[1, 5000]`; ห้ามเพิ่มผู้ใช้หรือสร้างโปรเจกต์เกินโควตา (`409 QUOTA_EXCEEDED`)
- **`BR-MT-03` (Google Allowed Domains Normalization)**: ทุกโดเมนใน `googleAllowedDomains` ต้อง trim + lowercase + ตรงรูปแบบ hostname (`^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$`), dedup อัตโนมัติ, สูงสุด 20 โดเมนต่อองค์กร
- **`BR-MT-04` (Per-Org Uniqueness)**: `(organization_id, UPPER(project_key))` unique เฉพาะแถวที่ `deleted_at IS NULL`; `(organization_id, LOWER(roles.name))` unique ภายในองค์กร
- **`BR-MT-05` (Last Org Admin Guard)**: ห้ามลดสิทธิ์หรือระงับ/ลบ `ORG_ADMIN` สถานะ `ACTIVE` คนสุดท้ายขององค์กร (`400 LAST_ORG_ADMIN_PROTECTED`)
- **`BR-MT-06` (Suspended Org Fail-Closed)**: เมื่อ `organizations.status === 'SUSPENDED'` ทุก API/WS ขององค์กรนั้น (ยกเว้น Platform Admin / Org Switch / Logout) ต้องคืน `403 ORGANIZATION_SUSPENDED`
- **`BR-MT-07` (Cross-Tenant Zero Leakage)**: ทรัพยากรที่มี `organizationId !== actor.activeOrganizationId` ต้องถูกปฏิเสธด้วย `403 FORBIDDEN` (หรือ `404 NOT_FOUND`) และบันทึก `CROSS_TENANT_ACCESS_DENIED`

## 2. Testable Properties (`PBT-01` — Mandatory for `fast-check`)

| Property ID | Category | Component | Formal Invariant |
|---|---|---|---|
| `PROP-MT-01` | **Invariant** (`PBT-03`) | `TenantAccessRules` (`isResourceInActiveOrg`) | สำหรับคู่ `(actorOrgId, resourceOrgId)` ใดๆ ที่ `actorOrgId !== resourceOrgId` ฟังก์ชัน `isResourceInActiveOrg` ต้องคืน `false` เสมอ (Zero Cross-Tenant Access) |
| `PROP-MT-02` | **Invariant** (`PBT-03`) | `TenantQuotaRules` (`canAddResourceWithinQuota`) | สำหรับค่า `currentCount >= 0`, `quota >= 1` ใดๆ: `canAddResourceWithinQuota(currentCount, quota)` คืน `true` ก็ต่อเมื่อ `currentCount < quota` เท่านั้น และไม่ยอมให้เกินโควตาในทุก boundary (`currentCount === quota`) |
| `PROP-MT-03` | **Invariant** (`PBT-03`) | `LastOrgAdminRules` (`canModifyOrgAdminMembership`) | สำหรับชุดสมาชิกองค์กรใดๆ ที่สุ่มขึ้นมา การลดสิทธิ์หรือระงับ `ORG_ADMIN` จะถูกอนุญาตก็ต่อเมื่อยังมี `ACTIVE` `ORG_ADMIN` เหลือ ≥ 1 คนหลังการเปลี่ยนแปลงเสมอ |
| `PROP-MT-04` | **Idempotence** (`PBT-04`) | `DomainPolicyRules` (`normalizeAllowedDomains`) | สำหรับรายการโดเมนสุ่มใดๆ (mixed case, whitespace, duplicates): `normalizeAllowedDomains(normalizeAllowedDomains(list))` เท่ากับ `normalizeAllowedDomains(list)` ทุกครั้ง, ไม่มีซ้ำ, และเป็น lowercase ทั้งหมด |
| `PROP-MT-05` | **Invariant** (`PBT-03`) | `PolicyEvaluator` (2-Tier RBAC) | ผู้ใช้ที่เป็น `ORG_ADMIN` (`isPlatformAdmin = false`) ต้องไม่มีวันได้รับสิทธิ์ `platform.manage_organizations` หรือ `platform.view_audit_logs` ไม่ว่าจะสุ่ม `projectPolicies` หรือ `assignments` แบบใดก็ตาม |

- **Non-PBT Components Rationale**: React UI presentation components (`PlatformOrganizationsPage`, `OrgSettingsPage`, `AppShell` Org Switcher) — *No PBT properties identified*: pure view rendering verified via TypeScript strict typing, build, and API integration tests.
