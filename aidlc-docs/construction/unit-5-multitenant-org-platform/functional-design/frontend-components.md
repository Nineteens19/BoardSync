# Unit 5 Frontend Components Design (`unit-5-multitenant-org-platform`)

*(ทุก Component ยึดธีม **First Steps Cerulean `#0072CE` + Crisp White Light + Cosmic Violet-Obsidian Dark**, มี `dark:focus:bg-zinc-900 dark:text-white` คู่กับ `focus:bg-white` ทุก input/select, และรองรับ **2 ภาษา TH ↔ EN** ครบถ้วน)*

## 1. Auth & Org State (`apps/web/src/stores/auth.store.ts`)
- ขยาย `AuthUser` ด้วย:
  - `isPlatformAdmin: boolean`
  - `activeOrganizationId: string`
  - `activeOrgRole: 'ORG_ADMIN' | 'ORG_MEMBER' | null`
  - `organizations: Array<{ id: string; name: string; slug: string; status: 'ACTIVE' | 'SUSPENDED'; orgRole: 'ORG_ADMIN' | 'ORG_MEMBER' | null }>`
  - `googleLinked?: boolean`, `googleEmail?: string | null`, `hasPassword?: boolean` (รองรับต่อยอด Unit 6)
- เพิ่ม action `switchOrganization(organizationId: string)`:
  - เรียก `POST /api/v1/organizations/switch`
  - รีเฟรช `fetchMe()` + รีเซ็ต `useProjectStore` (`activeProjectId: null`, `fetchProjects()`) + toast แจ้งเตือน 2 ภาษา

## 2. Sidebar Organization Switcher & Navigation (`apps/web/src/components/AppShell.tsx`)
- เพิ่ม **Organization Switcher Dropdown** บน Sidebar ด้านบนสุด (เหนือ Project Switcher):
  - แสดงชื่อองค์กรปัจจุบัน + ป้าย `Platform` (ถ้าเป็น Platform Super Admin) หรือ `Org Admin`
  - คลิกเพื่อสลับระหว่างองค์กรทั้งหมดที่สังกัด (หรือทุกองค์กรสำหรับ Platform Super Admin)
- เพิ่มเมนูใหม่ใน Sidebar (แปลครบทั้ง `th.json` และ `en.json`):
  - ส่วน **Platform Console** (แสดงเฉพาะ `user.isPlatformAdmin`): ลิงก์ `/platform/organizations` (`จัดการองค์กร (Platform)` / `Organizations (Platform)`)
  - ส่วน **Administration** (แสดงสำหรับ `ORG_ADMIN` และ `Platform Super Admin`): เพิ่มลิงก์ `/admin/org-settings` (`ตั้งค่าองค์กร & โควตา` / `Org Settings & Quotas`)

## 3. Platform Organizations Console (`apps/web/src/features/platform/PlatformOrganizationsPage.tsx`)
- Route: `/platform/organizations` (Protected: เฉพาะ `isPlatformAdmin`)
- แสดง 4 การ์ด KPI: องค์กรทั้งหมด, องค์กรที่ใช้งานอยู่ (`ACTIVE`), องค์กรที่ถูกระงับ (`SUSPENDED`), จำนวนผู้ใช้รวมทั้งแพลตฟอร์ม
- ฟอร์มสร้างองค์กรใหม่: `name`, `slug` (auto-generate จาก name), `maxUsers`, `maxProjects`, และอีเมล/ชื่อของ **Org Admin คนแรก** (optional — สร้างหรือเชิญอัตโนมัติ)
- ตาราง/การ์ดรายการองค์กร: แสดงสถานะ, การใช้โควตา (`users / maxUsers`, `projects / maxProjects`), ปุ่มแก้ไขโควตา, ปุ่มระงับ/เปิดใช้งาน (`Suspend / Activate`), และปุ่ม **"เข้าสู่องค์กรนี้"** (Switch Active Org + navigate `/projects`)

## 4. Organization Settings & Members Page (`apps/web/src/features/admin-rbac/OrgSettingsPage.tsx`)
- Route: `/admin/org-settings` (Protected: `ORG_ADMIN` หรือ `Platform Super Admin`)
- **Section 1 — Quota & Org Overview**: แสดงชื่อ, `slug`, สถานะ, แถบ Progress Bar ของโควตา `maxUsers` และ `maxProjects`
- **Section 2 — Google / Gmail Login Policy**: สวิตช์เปิด/ปิด `googleAutoJoinEnabled` + ช่องเพิ่ม/ลบ `googleAllowedDomains` (เช่น `acme.com`) พร้อมคำอธิบายชัดเจนว่าถ้าปิดจะเป็นโหมด Invite-Only
- **Section 3 — Organization Members & Invitations**:
  - ฟอร์มเชิญ/เพิ่มสมาชิกเข้าองค์กรด้วยอีเมล (`orgRole: ORG_ADMIN | ORG_MEMBER`)
  - ตารางสมาชิกในองค์กรพร้อมสลับสิทธิ์ `ORG_ADMIN` / `ORG_MEMBER` (ป้องกันการลดสิทธิ์ Org Admin คนสุดท้าย) และนำออกจากองค์กร
  - รายการคำเชิญ `PENDING` พร้อมปุ่มยกเลิก (`Revoke`)
