# โมเดลตรรกะทางธุรกิจและสมบัติการทดสอบ — Unit 2: `unit-2-identity-projects-rbac` (Business Logic & PBT-01)

เอกสารนี้ออกแบบ Flow เชิงลึกของโมดูล `auth`, `rbac`, `projects` และ CLI Bootstrap Admin ใน `apps/api` พร้อมระบุ **Testable Properties (`PBT-01`)**

---

## 1. โมดูล `auth`: การยืนยันตัวตน, TOTP MFA และ Session (`US-01`, `US-02`, `US-03`)

### 1.1 Password Security & Breached Password Check (`SECURITY-12`)
- **Password Policy**: ความยาว 8–128 ตัวอักษร, ตรวจเทียบกับรายการ Breached/Common Passwords (Normalized lowercase) หากตรงให้ปฏิเสธด้วย `VALIDATION_ERROR`
- **Hashing**: ใช้ **Argon2id** (`type: argon2.argon2id`, `memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`)
- **CLI Bootstrap Admin (`pnpm db:bootstrap-admin`)**: อ่าน `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME` จาก Environment; ตรวจสอบว่ามี Admin Active อยู่แล้วหรือไม่ (Idempotent) หากยังไม่มีให้ Hash ด้วย Argon2id สร้างบัญชี + ผูก `user_global_roles` กับ System Role `Admin` และบันทึก Audit Log

### 1.2 Login & Brute-Force Lockout Flow
1. ตรวจ Rate Limit Route-level (`10 req / 1 minute / IP`)
2. ค้นหาผู้ใช้จาก `LOWER(email)` ที่ `deleted_at IS NULL`
3. หากไม่พบผู้ใช้ → รัน Dummy Argon2 Verify เพื่อป้องกัน Timing Attack แล้วคืน `401 UNAUTHORIZED` ("Invalid email or password")
4. หาก `!user.isActive` → คืน `401 UNAUTHORIZED`
5. หาก `user.lockedUntil && user.lockedUntil > NOW()` → คืน `423 ACCOUNT_LOCKED`
6. ตรวจสอบ `argon2.verify(user.passwordHash, password)`:
   - **ผิด**: เพิ่ม `failed_login_attempts + 1`; หากถึง **5 ครั้ง** ตั้ง `locked_until = NOW() + 15 minutes`, บันทึก `audit_logs` (`SECURITY`, `AUTH_ACCOUNT_LOCKED`, `ALERT`) → ยิง Alert Webhook; คืน `401` หรือ `423`
   - **ถูก**: รีเซ็ต `failed_login_attempts = 0, locked_until = NULL`, สร้าง Random 32-byte Session Token, เก็บเฉพาะ `SHA-256(token)` ลง `user_sessions`
7. **MFA Gate**:
   - ตรวจว่าผู้ใช้เป็น Global `Admin` หรือเปิด `mfa_enabled = true` หรือไม่:
     - หากเป็น `Admin` แต่ `mfa_enabled = false`: ออก Session ที่ `mfa_verified = false` พร้อมตอบ `{ status: 'MFA_ENROLLMENT_REQUIRED' }` (เข้าได้เฉพาะ Route `/auth/mfa/enroll` และ `/auth/mfa/confirm`)
     - หาก `mfa_enabled = true`: ออก Session ที่ `mfa_verified = false` พร้อมตอบ `{ status: 'MFA_VERIFICATION_REQUIRED' }` (เข้าได้เฉพาะ `/auth/mfa/verify` และ `/auth/logout`)
     - หากไม่ใช่ Admin และไม่ได้เปิด MFA: ตั้ง `mfa_verified = true`, ส่ง HttpOnly/SameSite/Secure Cookie และคืน `UserProfileDTO`

### 1.3 TOTP MFA Encryption & Verification (`SECURITY-01`, `SECURITY-12`)
- **Enroll**: สร้าง Random Base32 TOTP Secret ด้วย `otpauth`, เข้ารหัสด้วย **AES-256-GCM** (Random 12-byte IV + AuthTag) ด้วย `MFA_ENCRYPTION_KEY`, สร้าง 8 Recovery Codes แบบสุ่ม (เก็บเฉพาะ SHA-256 Hash) และส่ง `otpauthUrl` + `recoveryCodes` (แสดงครั้งเดียว)
- **Confirm / Verify**: ถอดรหัส AES-256-GCM → ตรวจรหัส TOTP 6 หลัก (`window: 1` ±30 วินาที) หรือตรวจเทียบ Recovery Code (ใช้แล้วตัดออกทันที); หากผิดนับรวมเข้า `failed_login_attempts` (ครบ 5 ครั้งล็อก 15 นาที); หากผ่านอัปเดต `user_sessions.mfa_verified = true` และบันทึก Audit Log

### 1.4 Session Revocation & Logout
- `POST /api/v1/auth/logout`: ตั้ง `user_sessions.revoked_at = NOW()` และเคลียร์ Cookie ทันที
- เมื่อ Admin ปิดใช้งานบัญชี (`isActive = false`) หรือผู้ใช้เปลี่ยนรหัสผ่าน: เพิกถอน Session ทั้งหมด (`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`)

---

## 2. โมดูล `rbac`: Custom Role Matrix & Authorization Middleware (`US-04`, `US-06`, `US-07`)
- **CRUD Custom Roles** (เฉพาะสิทธิ์ `admin.manage_roles`):
  - สร้าง/แก้ไข Role พร้อมกำหนด `scopeType`, `visibilityScope` และอาร์เรย์ `permissions` ใน Transaction เดียว พร้อมบันทึก `beforeState`/`afterState` ลง `audit_logs` (`RBAC`, `ROLE_PERMISSION_CHANGED`, `ALERT`)
  - ลบ Role: ปฏิเสธหาก `isSystem = true` หรือมีสมาชิกใช้งานอยู่ใน `user_global_roles` / `team_members` / `project_members`
- **Request Auth & RBAC Middleware**:
  - `requireAuth`: ตรวจ Cookie Token → SHA-256 → ตรวจ `user_sessions` (`revoked_at IS NULL AND expires_at > NOW() AND mfa_verified = true`) → โหลด `EffectivePolicy` จาก `user_global_roles` + `project_members` ผ่าน `PolicyEvaluator.resolveEffectivePolicy(...)`
  - `requirePermission(permissionKey, projectIdResolver)`: Fail-closed (`403 FORBIDDEN`) พร้อมบันทึก `audit_logs` (`SECURITY`, `AUTHZ_DENIED`, `WARN`)

---

## 3. โมดูล `projects`: Multi-Team, เปิด Project และ Invite Lifecycle (`US-05`, `US-23`)
- **Create Project (`POST /api/v1/projects`)**:
  - ตรวจสิทธิ์ `project.create` (Global หรือในทีมใดทีมหนึ่ง)
  - ใน Transaction เดียว:
    1. สร้างแถวใน `projects`
    2. เพิ่มผู้สร้างเข้า `project_members` ด้วย Role `Project Manager / Team Lead`
    3. สร้าง Default `board_columns` 4 คอลัมน์ (`To Do` NEW, `In Progress` ACTIVE WIP=5, `Review` ACTIVE WIP=3, `Done` CLOSED) และ Default `swimlanes` 2 แถว (`Expedite`, `Standard` isDefault=true)
    4. บันทึก Audit Log (`PROJECT`, `PROJECT_CREATED`)
- **Invite Member (`POST /api/v1/projects/:projectId/invitations`)**:
  - ตรวจสิทธิ์ `project.invite_member` ใน `projectId`
  - โหลด Target Role แล้วเรียก `PolicyEvaluator.canAssignRole(actorPolicy, targetRole.permissions, targetRole.visibilityScope, projectId)` — หากไม่ผ่านคืน `403 PRIVILEGE_ESCALATION_DENIED` และบันทึก `audit_logs` (`SECURITY`, `PRIVILEGE_ESCALATION_ATTEMPT`, `ALERT`)
  - ตรวจว่าผู้รับยังไม่เป็นสมาชิกอยู่แล้วและไม่มีคำเชิญ `PENDING` ซ้ำ
  - สร้าง `project_invitations` (`status = 'PENDING'`, `expires_at = NOW() + expiresInDays`) และบันทึก Audit Log
- **Respond / Revoke Invitation**:
  - `POST /api/v1/invitations/:id/respond` (`ACCEPTED` | `DECLINED`): ตรวจ `invitee_user_id === currentUser.id`, `status === 'PENDING'`, `expires_at > NOW()`; หาก `ACCEPTED` ให้ Insert `project_members` และอัปเดตสถานะใน Transaction เดียว
  - `DELETE /api/v1/projects/:projectId/invitations/:id` (`REVOKED`): เฉพาะผู้มีสิทธิ์ `project.invite_member` ในโปรเจกต์นั้น

---

## 4. สมบัติการทดสอบเชิงคุณสมบัติ (Testable Properties — MANDATORY per `PBT-01`)

| Component | Property ID | หมวดหมู่ (`PBT-01`) | นิยามสมบัติที่ต้องเป็นจริงเสมอ |
|---|---|---|---|
| **CryptoHelper (MFA AES-256-GCM)** | `PROP-AUTH-01` | **Round-Trip (`PBT-02`)** | สำหรับ Plaintext TOTP Secret และ Key 32-byte ใดๆ: `decryptSecret(encryptSecret(s, k), k) === s` และ Ciphertext 2 ครั้งสำหรับ Input เดิมต้องต่างกัน (Random IV) |
| **CryptoHelper (Session Token Hash)** | `PROP-AUTH-02` | **Idempotence / Determinism** | `hashSessionToken(t)` เป็น Deterministic 64-char hex และไม่เคยเท่ากับ Plaintext `t` |
| **PasswordValidator** | `PROP-AUTH-03` | **Invariant** | รหัสผ่านที่สั้นกว่า 8 ตัวอักษร หรือตรงกับ Breached List (ไม่ว่าตัวพิมพ์เล็ก/ใหญ่) ต้องถูกปฏิเสธ (`valid === false`) เสมอ |
| **InvitationStateMachine** | `PROP-INV-01` | **Invariant (State Transition)** | คำเชิญที่ไม่อยู่ในสถานะ `PENDING` (`ACCEPTED`, `DECLINED`, `REVOKED`, `EXPIRED`) หรือเลย `expiresAt` แล้ว ห้ามเปลี่ยนสถานะเป็น `ACCEPTED` ได้อีก |
| **Fastify Route Handlers & DB Glue** | `N/A` | *No PBT properties identified* | HTTP wiring และ Drizzle query execution ทดสอบด้วย Example-based Unit/Integration & Security Tests (`PBT-10`) |
