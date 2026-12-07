# สรุปผลการสร้างโค้ด — Unit 6 (`unit-6-google-oauth-account-security`)

## ขอบเขตงานที่ดำเนินการเสร็จสมบูรณ์
พัฒนา **Google / Gmail OAuth 2.0 / OIDC Login, Account Linking, TOTP MFA Continuity, Backup Password & Resiliency** (`US-32`–`US-37`) โดยใช้ Node.js Built-in `node:crypto` + `fetch` (**Zero New External Dependencies** ตาม `SECURITY-10`)

---

## รายการไฟล์ที่สร้างและแก้ไข

### 1. Shared OAuth Pure Rules & Schemas (`packages/shared`)
- **Created** `packages/shared/src/auth/oauth-rules.ts` & **Modified** `packages/shared/src/index.ts` — Pure browser-safe rules: `validateGoogleIdTokenClaims` (`PROP-GA-01`), `resolveGoogleLoginDecision` (`PROP-GA-03`), `canUnlinkGoogleAccount` (`PROP-GA-04`), `buildSafeFrontendRedirectUrl` (`PROP-GA-05`), `OAUTH_ERROR_CODES`
- **Modified** `packages/shared/src/schemas/index.ts` — อัปเดต `setPasswordSchema` ให้รองรับ `currentPassword` (optional) ตาม `Q2 = A`

### 2. PostgreSQL Additive Migration, Schema & Environment Config (`apps/api`)
- **Created** `apps/api/src/db/migrations/0003_google_oauth_identities.sql` — ปรับ `users.password_hash` เป็น nullable, สร้าง `user_oauth_identities` พร้อม `uq_user_oauth_provider_subject`, `uq_user_oauth_user_provider`, `idx_user_oauth_user_id` และ grant สิทธิ์ให้ `boardsync_app`
- **Modified** `apps/api/src/db/schema.ts` & `apps/api/src/config/env.ts` — เพิ่ม `userOauthIdentities`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `APP_PUBLIC_BASE_URL` และ `isGoogleOAuthConfigured()`

### 3. Backend Google OAuth Service, Routes & Account Security (`apps/api`)
- **Modified** `apps/api/src/modules/auth/auth.service.ts` & `auth.routes.ts`:
  - รองรับ `passwordHash === null` แบบ Fail-Closed + constant-time `dummyPasswordVerify`
  - เพิ่ม `googleLinked` & `googleEmail` ใน `login` และ `/api/v1/auth/me`
  - แยก `issueSessionForUser()` ที่บังคับ TOTP MFA ให้ทั้ง Password Login และ Google Login ใช้ร่วมกัน (`US-35`)
  - เพิ่ม `POST /api/v1/auth/set-password` (`Q2 = A`: ตั้งรหัสผ่านสำรองทันทีเมื่อ `hasPassword === false`, บังคับ `currentPassword` เมื่อ `hasPassword === true`)
- **Created** `apps/api/src/modules/auth/google-oauth.service.ts` & `google-oauth.routes.ts` + **Modified** `apps/api/src/app.ts`:
  - `GET /api/v1/auth/providers` (`{ googleEnabled }`)
  - `GET /api/v1/auth/google/start?mode=login|link` (PKCE `S256`, AES-256-GCM HttpOnly state cookie อายุ 5 นาที, `nonce`)
  - `GET /api/v1/auth/google/callback` (one-time cookie clear, constant-time state verification, bounded in-memory anti-replay, 5s timeout + bounded 1 retry, In-Memory JWKS TTL cache + RS256 verification, 5-Stage Account Resolution Pipeline)
  - `DELETE /api/v1/auth/google/link` (ป้องกัน Account Lockout ด้วย `400 CANNOT_UNLINK_LAST_AUTH_METHOD`)

### 4. Frontend Google Sign-In & Security Settings UI (`apps/web`)
- **Modified** `apps/web/src/features/auth/LoginPage.tsx` — ปุ่ม Google Sign-In แบบมีเงื่อนไข (`googleEnabled`) + Error Banner 2 ภาษาสำหรับ `?oauthError=...`
- **Modified** `apps/web/src/features/settings/SecuritySettingsPage.tsx` — การ์ดจัดการบัญชี Google (สถานะ, ปุ่มเชื่อม/ยกเลิกเชื่อม, ปิดปุ่มยกเลิกเชื่อมพร้อมคำเตือนเมื่อยังไม่มีรหัสผ่านสำรอง) + ฟอร์มตั้งรหัสผ่านสำรอง / เปลี่ยนรหัสผ่าน
- **Modified** `apps/web/src/i18n/locales/th.json` & `en.json`

### 5. Configuration & Documentation
- **Modified** `.env.example` & `docker-compose.yml` — ส่งต่อ `GOOGLE_OAUTH_*` และ `APP_PUBLIC_BASE_URL` ให้ `api` container
- **Created** `docs/GOOGLE_OAUTH_SETUP.md` — คู่มือตั้งค่า Google Cloud Console OAuth 2.0 Credentials ฉบับสมบูรณ์

### 6. Automated Tests (PBT + Example-Based)
- **Created** `packages/shared/tests/oauth-rules.pbt.test.ts` — PBT `PROP-GA-01`, `PROP-GA-03`, `PROP-GA-04`, `PROP-GA-05`
- **Created** `apps/api/tests/unit6-google-oauth.test.ts` — PBT `PROP-GA-02` (PKCE `S256`) + 7 API/Security tests (Provider toggle, AES-GCM tamper & replay, RS256 JWKS verify + MFA redirect `/mfa`, Invite-Only fail-closed `not_invited`, Transient 503 retry + graceful degradation, Unlink lockout guard `400`, `set-password` `Q2 = A`)

---

## ผลการตรวจสอบ (Verification Gate)
- `corepack pnpm typecheck`: **PASS (0 errors)**
- `corepack pnpm build`: **PASS (0 errors)** (`tsc` + `vite build`, 2,446 modules)
- `corepack pnpm test`: **PASS — 20/20 test files, 89/89 tests passed** (2.55s)
- Dark Mode Focus Audit: **PASS (`DARK_MODE_FOCUS_OK`)**
- External Dependencies Added: **0** (`SECURITY-10`)
