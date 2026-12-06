# การออกแบบคอมโพเนนต์ส่วนหน้า — Unit 2: `unit-2-identity-projects-rbac` (Frontend Components)

เอกสารนี้ออกแบบโครงสร้าง **React 19 + Vite + Tailwind CSS 4 + Zustand + `react-i18next`** ของ `apps/web` ในโทน **Modern Enterprise Clean (Light Mode ค่าเริ่มต้น + สลับ Dark Mode ได้)** พร้อมตาราง `data-testid` ตาม Automation-Friendly Rules

---

## 1. โครงสร้างหน้าจอและ Routing (`apps/web/src/`)
- **`/login`** (`LoginPage`): ฟอร์มล็อกอิน Email/Password พร้อมสลับภาษา TH/EN และแสดง Error มาตรฐาน (รวมสถานะ Account Locked 15 นาที)
- **`/mfa`** (`MfaChallengePage`): รองรับทั้งโหมด **Enroll MFA** (QR/Secret URI + Recovery Codes + ยืนยัน 6 หลักสำหรับ Admin ครั้งแรก) และ **Verify MFA** (กรอกรหัส TOTP 6 หลักหรือ Recovery Code)
- **`AppShell`** (Protected Layout หลังล็อกอิน):
  - **Sidebar**: เมนู My Work (เตรียมเชื่อมต่อ Unit 4), Projects Switcher (รายการโปรเจกต์ที่สังกัด + ปุ่ม "+ เปิด Project ใหม่" แสดงเมื่อมีสิทธิ์ `project.create`), และเมนู Admin (`Users`, `Teams`, `Custom Roles Matrix`, `Audit Logs` แสดงตามสิทธิ์)
  - **Topbar**: ตัวสลับมุมมองตามสิทธิ์ (**View Switcher**: `My Work` / `Team Overview` / `Cross-Team`), **Notification Bell** แสดงจำนวนคำเชิญเข้าโปรเจกต์ (`PENDING`) ที่กด Accept/Decline ได้ทันที, ปุ่มสลับภาษา (`TH` / `EN`), ปุ่มสลับ Light/Dark Theme, และเมนูโปรไฟล์ (ตั้งค่า MFA / เปลี่ยนรหัสผ่าน / Logout)
- **`/projects`** (`ProjectsListPage` & `CreateProjectModal`): รายการโปรเจกต์ที่ผู้ใช้มีสิทธิ์เข้าถึง + ฟอร์มเปิด Project ใหม่ (ชื่อ, Key, ทีมเจ้าของ, Default Bug Mode, ช่วงวันที่เป้าหมาย)
- **`/projects/:projectId/members`** (`ProjectMembersInvitePage`): ตารางสมาชิกและ Role ในโปรเจกต์, ช่อง **Directory Autocomplete** ค้นหาผู้ใช้ Active เพื่อส่งคำเชิญพร้อมเลือก Role (แสดงเฉพาะ Role ที่ผู้เชิญมีสิทธิ์มอบหมายได้), และรายการคำเชิญ `PENDING` พร้อมปุ่ม Revoke
- **`/admin/roles`** (`CustomRolesMatrixPage`): หน้าจัดการ Custom Roles ด้วยตาราง **Permission Matrix** แบบ Checkbox แยกชัดเจนระหว่าง **Visibility Scope** (`OWN_ONLY` / `TEAM_ONLY` / `ALL_TEAMS`) และกลุ่ม **Action Permissions** (Project, Work Items, Board/Sprint, Analytics/Admin)
- **`/admin/users`** (`AdminUsersPage`) & **`/admin/teams`** (`AdminTeamsPage`) & **`/admin/audit-logs`** (`AdminAuditLogsPage`)
- **`/settings/security`** (`SecuritySettingsPage`): ตั้งค่า/เปิด-ปิด TOTP MFA (ล็อกปุ่มปิดสำหรับ Admin), เปลี่ยนรหัสผ่าน, ตั้งค่า `defaultDailyHours` และภาษา

---

## 2. Zustand Stores & i18n
- **`useAuthStore`**: `{ user, isLoading, mfaStep, pendingInvitations, login, verifyMfa, logout, fetchMe, respondInvitation, setLocale }`
- **`useThemeStore`**: `{ theme: 'light' | 'dark', toggleTheme }` (Persisted in `localStorage`)
- **`useProjectStore`**: `{ projects, activeProjectId, viewMode: 'MY_WORK' | 'TEAM' | 'ALL_TEAMS', fetchProjects, createProject, setActiveProject, setViewMode }`
- **`i18n`** (`apps/web/src/i18n/locales/th.json` และ `en.json`): ครบทุก Label, ปุ่ม, Permission Names, และข้อความ Error ตามมาตรฐาน `US-03`

---

## 3. มาตรฐาน `data-testid` สำหรับ Automated Testing (`code-generation.md`)
| หน้าจอ / Component | `data-testid` ที่กำหนด |
|---|---|
| `LoginPage` | `login-email-input`, `login-password-input`, `login-submit-button`, `login-error-alert` |
| `MfaChallengePage` | `mfa-code-input`, `mfa-submit-button`, `mfa-recovery-codes-list` |
| `AppShell` | `topbar-language-toggle`, `topbar-theme-toggle`, `topbar-invitations-bell`, `topbar-view-switcher`, `topbar-logout-button` |
| `InvitationsDrawer` | `invitation-accept-button`, `invitation-decline-button` |
| `ProjectsListPage` | `project-create-open-button`, `project-create-key-input`, `project-create-name-input`, `project-create-submit-button` |
| `ProjectMembersInvitePage` | `invite-user-search-input`, `invite-role-select`, `invite-send-button`, `invite-revoke-button` |
| `CustomRolesMatrixPage` | `role-create-button`, `role-name-input`, `role-visibility-select`, `role-permission-checkbox`, `role-save-button` |

---

## 4. API Integration Map (Unit 2 Endpoints)
| Method & Path | หน้าที่ | สิทธิ์ที่ต้องการ |
|---|---|---|
| `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` | Login, Logout, ข้อมูลโปรไฟล์ + Effective Permissions | Public (Login) / Authenticated |
| `POST /api/v1/auth/mfa/enroll`, `POST /api/v1/auth/mfa/confirm`, `POST /api/v1/auth/mfa/verify` | ลงทะเบียนและยืนยัน TOTP MFA | Authenticated (Pre-MFA allowed) |
| `PATCH /api/v1/auth/me/preferences`, `POST /api/v1/auth/change-password` | อัปเดตภาษา `th`/`en`, `defaultDailyHours`, เปลี่ยนรหัสผ่าน | Authenticated |
| `GET/POST/PATCH /api/v1/admin/users`, `GET /api/v1/users/directory` | จัดการบัญชี (Admin) และ Directory Autocomplete (Active users) | `admin.manage_users` / Authenticated |
| `GET/POST/PATCH/DELETE /api/v1/roles` | CRUD Custom Roles & Permission Matrix | Authenticated (Read) / `admin.manage_roles` (Write) |
| `GET/POST /api/v1/teams`, `POST /api/v1/teams/:teamId/members` | จัดการทีมและสมาชิกหลายทีม | Authenticated / `admin.manage_teams` |
| `GET/POST /api/v1/projects`, `GET /api/v1/projects/:projectId/members` | รายการ/เปิด Project ใหม่ และดูสมาชิกโปรเจกต์ | Authenticated / `project.create` |
| `GET/POST /api/v1/projects/:projectId/invitations`, `DELETE /api/v1/projects/:projectId/invitations/:id` | ส่ง/ดู/ยกเลิกคำเชิญเข้าโปรเจกต์ | `project.invite_member` |
| `GET /api/v1/invitations/me`, `POST /api/v1/invitations/:id/respond` | ดูคำเชิญของฉันและกด Accept/Decline | Authenticated |
| `GET /api/v1/admin/audit-logs` | ตรวจสอบ Append-Only Audit Trail | `admin.view_audit_logs` |
