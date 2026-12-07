# Unit Dependency Matrix — Multi-Tenant Platform & Google OAuth (`v2.0`)

## Dependency Table

| Unit | Depends On | Provides To | Execution Order |
|---|---|---|---|
| **Unit 5** (`unit-5-multitenant-org-platform`) | Existing BoardSync `v1.1` (`Units 1–4`) | `organizations`, `organization_members`, `organization_invitations`, `activeOrganizationId` session context, `OrganizationsService`, `googleAllowedDomains` storage, quota enforcement | **1st (Must Complete First)** |
| **Unit 6** (`unit-6-google-oauth-account-security`) | **Unit 5** (`organizations`, `organization_invitations`, `googleAllowedDomains`, `maxUsers` quota, `user_sessions.active_organization_id`) | `user_oauth_identities`, `GoogleOAuthService`, `/auth/providers`, `/auth/google/*`, `/auth/set-password`, Login & Security Settings Google UI, Google Cloud Setup Guide | **2nd (Depends on Unit 5)** |

## Inter-Unit Contracts
- Unit 6 เรียกใช้ `OrganizationsService` และตาราง `organizations` / `organization_members` / `organization_invitations` ที่สร้างใน Unit 5 เพื่อ:
  1. ตรวจสอบคำเชิญระดับองค์กร (`organization_invitations`) ที่รอตอบรับสำหรับอีเมล Google
  2. ค้นหาองค์กร `ACTIVE` ที่เปิด `googleAutoJoinEnabled = true` และมี `googleAllowedDomains` ตรงกับโดเมนอีเมล Google พร้อมตรวจโควตา `maxUsers` ภายใน transaction
  3. กำหนด `active_organization_id` เริ่มต้นให้กับ `user_sessions` ที่สร้างขึ้นหลังล็อกอินด้วย Google สำเร็จ
