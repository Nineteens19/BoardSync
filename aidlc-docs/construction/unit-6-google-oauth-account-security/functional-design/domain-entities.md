# Domain Entities — Unit 6 (`unit-6-google-oauth-account-security`)

## 1. ตารางใหม่ใน PostgreSQL (`0003_google_oauth_identities.sql`)

### 1.1 `user_oauth_identities`
เก็บความสัมพันธ์ระหว่างบัญชีผู้ใช้ BoardSync กับตัวตน OIDC จากผู้ให้บริการภายนอก (เริ่มที่ `GOOGLE`) โดยอ้างอิงด้วย `provider_subject` (`sub` claim ที่ไม่มีวันเปลี่ยนของ Google) ไม่ใช่อ้างอิงด้วยอีเมลเพียงอย่างเดียว

| Column | Type | Constraints | รายละเอียด |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | รหัสประจำรายการ |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | บัญชีผู้ใช้ BoardSync ที่ผูกอยู่ |
| `provider` | `VARCHAR(32)` | `NOT NULL CHECK (provider IN ('GOOGLE'))` | ผู้ให้บริการ OAuth/OIDC |
| `provider_subject` | `VARCHAR(255)` | `NOT NULL` | ค่า `sub` claim จาก Google ID Token (immutable) |
| `provider_email` | `VARCHAR(255)` | `NOT NULL` | อีเมลที่ยืนยันแล้วจาก Google (lowercase) |
| `email_verified` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | ผลยืนยันจาก Google OIDC |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | เวลาที่ผูกบัญชีครั้งแรก |
| `last_login_at` | `TIMESTAMPTZ` | `NULL` | เวลาล็อกอินผ่าน provider ล่าสุด |

**Unique Constraints & Indexes**:
- `uq_user_oauth_provider_subject`: `UNIQUE (provider, provider_subject)` — บัญชี Google 1 บัญชีผูกได้กับผู้ใช้ BoardSync สูงสุด 1 คนเท่านั้น (ป้องกัน account hijacking)
- `uq_user_oauth_user_provider`: `UNIQUE (user_id, provider)` — ผู้ใช้ BoardSync 1 คนผูกบัญชี Google ได้ 1 บัญชีต่อ provider
- `idx_user_oauth_user_id`: Index บน `user_id` สำหรับการ query สถานะการเชื่อมบัญชีใน `/api/v1/auth/me`

---

## 2. การปรับปรุงตารางเดิมแบบ Additive & Backward-Compatible

### 2.1 `users.password_hash`
- ปรับ `ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;`
- ผู้ใช้เดิมทั้งหมดยังคงมี `password_hash` (`Argon2id`) ตามปกติ 100%
- ผู้ใช้ใหม่ที่ถูกสร้างผ่าน **Google Pending Org Invitation** หรือ **Org Allowed Domain Auto-Join** จะมี `password_hash = NULL` (`hasPassword = false`) จนกว่าจะตั้งรหัสผ่านสำรองผ่าน `POST /api/v1/auth/set-password`
- ใน `AuthService.login` (email/password): หาก `user.passwordHash === null` ให้ปฏิเสธด้วยข้อความ generic `401 INVALID_CREDENTIALS` (และยังทำ dummy timing delay / ไม่รั่วข้อมูลว่าบัญชีเป็น Google-only)

### 2.2 สิทธิ์ `boardsync_app`
- `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE user_oauth_identities TO boardsync_app;`

---

## 3. Environment Variables (`apps/api/src/config/env.ts`)

| Variable | Type | Default | รายละเอียด |
|---|---|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | `string?` | `""` | Google OAuth 2.0 Client ID (หากว่าง = ปิดฟีเจอร์ Google Login อัตโนมัติ) |
| `GOOGLE_OAUTH_CLIENT_SECRET` | `string?` | `""` | Google OAuth 2.0 Client Secret (เก็บเฉพาะฝั่ง server, ห้าม log) |
| `GOOGLE_OAUTH_REDIRECT_URI` | `string?` (URL) | `""` | Callback URL เช่น `http://localhost:8080/api/v1/auth/google/callback` |
| `APP_PUBLIC_BASE_URL` | `string` (URL) | `http://localhost:8080` | Base URL ของ Frontend สำหรับ Redirect หลัง Callback (ป้องกัน Open Redirect) |

> **กฎการเปิดใช้งาน (`isGoogleOAuthConfigured`)**: จะเป็น `true` เฉพาะเมื่อครบทั้ง 3 ค่า (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`) และเป็น non-empty string เท่านั้น (Fail-Closed & Auto-Hide ตาม `US-32`)
