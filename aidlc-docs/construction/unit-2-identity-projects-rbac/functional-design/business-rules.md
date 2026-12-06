# กฎทางธุรกิจและความปลอดภัย — Unit 2: `unit-2-identity-projects-rbac` (Business Rules)

## 1. กฎความปลอดภัยการยืนยันตัวตน (`SECURITY-12`)
- **BR-AUTH-01**: รหัสผ่านต้องยาว 8–128 ตัวอักษรและห้ามอยู่ใน Breached Password Blocklist
- **BR-AUTH-02**: ล็อกอินหรือยืนยัน MFA ผิดติดกัน 5 ครั้ง → ล็อกบัญชี 15 นาที (`423 ACCOUNT_LOCKED`) + ยิง `ALERT` Audit Log
- **BR-AUTH-03**: บัญชีที่มี Global Role `Admin` **ต้อง** เปิดใช้งาน TOTP MFA เสมอ (ห้ามปิด MFA ของบัญชี Admin)
- **BR-AUTH-04**: Cookie Session ต้องตั้งค่า `HttpOnly: true`, `SameSite: 'lax'`, `Path: '/'` และ `Secure: true` ในสภาพแวดล้อม HTTPS/Production
- **BR-AUTH-05**: ห้ามมีบัญชีหรือรหัสผ่าน Hardcode ในโค้ด ใช้ `pnpm db:bootstrap-admin` ผ่าน Env Var ชั่วคราวเท่านั้น (`SECURITY-09`)

## 2. กฎ RBAC และป้องกัน IDOR / Privilege Escalation (`SECURITY-06`, `SECURITY-08`)
- **BR-RBAC-03 (Last Active Admin Protection)**: ห้ามปิดใช้งาน (`isActive = false`), ห้าม Soft Delete, และห้ามถอด Role `Admin` จากผู้ดูแลระบบคนสุดท้ายที่ยัง Active อยู่
- **BR-RBAC-04 (System Role Immutability of Deletion)**: ห้ามลบ System Roles ทั้ง 4 ระดับ (`is_system = true`) และห้ามลบ Custom Role ที่ยังมีผู้ใช้ถืออยู่
- **BR-RBAC-05 (Privilege Escalation Denial)**: ผู้เชิญ (`project.invite_member`) ที่ไม่ใช่ Global Admin ห้ามมอบหมาย Role ที่มี Permission หรือ Visibility Scope สูงกว่าสิทธิ์ที่ตนเองถืออยู่
- **BR-RBAC-06 (Project-Scoped Isolation)**: ผู้ใช้ที่ไม่ได้เป็นสมาชิกของ Project และไม่มีสิทธิ์ `ALL_TEAMS` จะไม่ได้รับข้อมูลโปรเจกต์ สมาชิก หรือคำเชิญของโปรเจกต์นั้น (คืน `403 FORBIDDEN`)

## 3. กฎคำเชิญเข้าโปรเจกต์ (`US-23`)
- **BR-INV-01**: 1 ผู้ใช้มีคำเชิญสถานะ `PENDING` ต่อ 1 โปรเจกต์ได้ไม่เกิน 1 รายการ (บังคับด้วย Partial Unique Index `uq_project_invitations_pending`)
- **BR-INV-02**: คำเชิญมีอายุระหว่าง 1–30 วัน (ค่าเริ่มต้น 7 วัน) หากหมดอายุจะไม่สามารถกด Accept ได้
- **BR-INV-03**: เฉพาะ `invitee_user_id` เท่านั้นที่กด `ACCEPTED` / `DECLINED` ได้ และเฉพาะผู้มีสิทธิ์ `project.invite_member` ในโปรเจกต์นั้นที่กด `REVOKED` ได้
