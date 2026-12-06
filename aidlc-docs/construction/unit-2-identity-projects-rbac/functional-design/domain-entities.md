# โมเดลข้อมูลและ DTOs — Unit 2: `unit-2-identity-projects-rbac` (Domain Entities)

เอกสารนี้ระบุ Entities จาก Unified Schema (`Unit 1`) ที่ **Unit 2 (`unit-2-identity-projects-rbac`)** เป็นผู้รับผิดชอบหลัก พร้อม Request/Response DTOs ที่ปลอดภัย (ไม่ส่ง `passwordHash`, `mfaSecretEncrypted` หรือ `tokenHash` ออกนอกระบบ)

---

## 1. Entities ที่ Unit 2 เป็นเจ้าของ
1. **`users`**: ข้อมูลบัญชี, `locale` (`th`/`en`), `default_daily_hours`, สถานะ `is_active`, สถานะ `mfa_enabled`, `mfa_secret_encrypted` (AES-256-GCM), `mfa_recovery_hashes` (Argon2id/SHA-256 hashed), ตัวนับ `failed_login_attempts` และ `locked_until`
2. **`user_sessions`**: Session ฝั่งเซิร์ฟเวอร์เก็บเฉพาะ `token_hash` (SHA-256 ของ Random 32-byte Cookie Token), `mfa_verified`, `expires_at`, `revoked_at`, `ip_address`, `user_agent`
3. **`roles` & `role_permissions` & `user_global_roles`**: บทบาทตั้งต้น 4 ระบบ (`is_system = true`) และ Custom Roles ที่ Admin สร้าง/แก้ไขได้ พร้อมสิทธิ์ย่อยแบบ Atomic ใน `role_permissions`
4. **`teams` & `team_members`**: โครงสร้างทีมและการสังกัดหลายทีม (1 คนสังกัดหลายทีมพร้อม Role แยกได้)
5. **`projects` & `project_members`**: ข้อมูลโปรเจกต์ (`team_id`, `project_key`, `name`, `default_bug_mode`, `target_start_date`, `target_end_date`) และสมาชิกในแต่ละโปรเจกต์พร้อม `role_id` ประจำโปรเจกต์
6. **`project_invitations`**: วงจรชีวิตคำเชิญเข้าโปรเจกต์ (`PENDING` → `ACCEPTED` | `DECLINED` | `REVOKED` | `EXPIRED`) พร้อม `expires_at` และ `responded_at`

---

## 2. Public-Safe DTO Contracts
- **`UserProfileDTO`**: `{ id, email, displayName, locale, defaultDailyHours, isActive, mfaEnabled, isGlobalAdmin, globalRoles[], projectRoles[] }` *(ห้ามมีฟิลด์รหัสผ่านหรือ MFA secret)*
- **`UserDirectoryEntryDTO`**: `{ id, displayName, email }` *(ส่งเฉพาะผู้ใช้ที่ `is_active = true && deleted_at IS NULL` สำหรับ Autocomplete ตอน PM เชิญสมาชิก)*
- **`RoleDTO`**: `{ id, name, description, scopeType, visibilityScope, isSystem, permissions: PermissionKey[], assignedMemberCount }`
- **`ProjectSummaryDTO`**: `{ id, teamId, teamName, projectKey, name, description, defaultBugMode, targetStartDate, targetEndDate, myRole, memberCount }`
- **`InvitationDTO`**: `{ id, projectId, projectKey, projectName, inviteeUser, inviterUser, roleId, roleName, status, expiresAt, createdAt }`
