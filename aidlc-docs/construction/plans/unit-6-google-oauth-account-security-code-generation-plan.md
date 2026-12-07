# Code Generation Plan — Unit 6 (`unit-6-google-oauth-account-security`)

## Unit Context
- **Workspace Root**: `/Users/nineteen/Project_dev/BoardSync` (Brownfield TypeScript Monorepo — Zero New External Dependencies)
- **Stories Implemented**:
  - [x] `US-32`: แสดงปุ่ม "เข้าสู่ระบบด้วย Google" แบบมีเงื่อนไข (`GET /api/v1/auth/providers` -> `{ googleEnabled }`)
  - [x] `US-33`: Google OAuth 2.0 / OIDC Login (PKCE `S256` + Auto-Link Existing Account)
  - [x] `US-34`: Google Login สำหรับผู้ใช้ที่ได้รับเชิญ & Org Allowed Domain Auto-Join (Invite-Only Default)
  - [x] `US-35`: TOTP MFA Enforcement หลังยืนยันตัวตนด้วย Google
  - [x] `US-36`: จัดการเชื่อม/ยกเลิกเชื่อม Google และตั้ง/เปลี่ยนรหัสผ่านสำรองใน `/settings/security`
  - [x] `US-37`: Google OAuth Resiliency & Graceful Degradation (5s timeout + 1 retry + JWKS TTL cache)
- **Dependencies**: Unit 5 (`unit-5-multitenant-org-platform`) — Approved
- **Database Entities Owned**: `user_oauth_identities`, plus `users.password_hash` nullable adjustment

---

## Execution Steps (Sequential — Single Source of Truth)

- [x] **Step 1 — Shared OAuth Pure Rules & Schemas (`packages/shared`)**
  - Create `packages/shared/src/auth/oauth-rules.ts` & export in `packages/shared/src/index.ts`: pure testable functions (`validateGoogleIdTokenClaims`, `resolveGoogleLoginDecision`, `canUnlinkGoogleAccount`, `buildSafeFrontendRedirectUrl`, `OAUTH_ERROR_CODES`) for `PROP-GA-01`..`PROP-GA-05`
  - Modify `packages/shared/src/schemas/index.ts`: verify/add `setPasswordSchema` (optional `currentPassword`, required `newPassword`) and `CANNOT_UNLINK_LAST_AUTH_METHOD` / `OAUTH_PROVIDER_ERROR` error codes

- [x] **Step 2 — PostgreSQL Additive Migration, Drizzle Schema & Environment Config (`apps/api`)**
  - Create `apps/api/src/db/migrations/0003_google_oauth_identities.sql`: create `user_oauth_identities` with `uq_user_oauth_provider_subject`, `uq_user_oauth_user_provider`, `idx_user_oauth_user_id`; `ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL`; grant privileges to `boardsync_app`
  - Modify `apps/api/src/db/schema.ts`: add `userOauthIdentities` table and make `users.passwordHash` nullable
  - Modify `apps/api/src/config/env.ts`: add optional `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, and `APP_PUBLIC_BASE_URL` (default `http://localhost:8080`) + helper `isGoogleOAuthConfigured(env)`

- [x] **Step 3 — AuthService Passwordless Compatibility, Google Status & Set/Change Password (`apps/api`)**
  - Modify `apps/api/src/modules/auth/auth.service.ts`:
    - Handle `user.passwordHash === null` safely in `login` (fail closed `401 INVALID_CREDENTIALS`)
    - Include `googleLinked: boolean` and `googleEmail: string | null` from `user_oauth_identities` in `login`, `resolveSession`, and `/auth/me`
    - Add `setOrChangePassword(userId, input, meta)` enforcing Q2=A (`hasPassword === false` allows direct set; `hasPassword === true` requires verified `currentPassword`) + `validatePasswordStrength` + Argon2id hash + audit log
    - Expose session creation helper `issueSessionForUser(user, meta)` reusable by `GoogleOAuthService` (enforcing TOTP MFA for Admin & MFA-enabled users)

- [x] **Step 4 — Zero-Dependency `GoogleOAuthService` & OAuth Routes (`apps/api`)**
  - Create `apps/api/src/modules/auth/google-oauth.service.ts` (Node.js built-in `node:crypto` + `fetch`, zero new npm deps):
    - PKCE `S256` (`generatePkcePair`, `computePkceS256Challenge`), AES-256-GCM encrypted HttpOnly state cookie (`boardsync_oauth_state`, 5-min TTL), constant-time state verification, bounded in-memory anti-replay cache
    - Resilient token exchange & Google JWKS RS256 signature verification (5s `AbortSignal.timeout`, bounded 1 retry on network/`5xx`, 1-hour in-memory JWKS TTL cache + 1x key-rotation refresh)
    - 5-Stage Account Resolution Pipeline (Linked `sub` → Auto-Link Verified Email → Pending Org Invitations → Active Org Domain Auto-Join under `FOR UPDATE` `maxUsers` quota → Fail-Closed Deny)
    - `link` mode (`OAUTH_GOOGLE_LINKED` / `OAUTH_GOOGLE_LINK_CONFLICT`) and `unlinkGoogleAccount` (`400 CANNOT_UNLINK_LAST_AUTH_METHOD` when `!hasPassword`)
  - Create `apps/api/src/modules/auth/google-oauth.routes.ts` & wire in `apps/api/src/app.ts` and `auth.routes.ts`:
    - `GET /api/v1/auth/providers`
    - `GET /api/v1/auth/google/start?mode=login|link`
    - `GET /api/v1/auth/google/callback`
    - `DELETE /api/v1/auth/google/link`
    - `POST /api/v1/auth/set-password`

- [x] **Step 5 — Frontend Google Login & Security Settings UI (`apps/web`)**
  - Modify `apps/web/src/features/auth/LoginPage.tsx`: conditionally render Google Sign-In button when `googleEnabled === true`, handle `?oauthError=...` with bilingual TH/EN alerts, Light/Dark styling
  - Modify `apps/web/src/features/settings/SecuritySettingsPage.tsx`: add Google Account Connection card (status, Link/Unlink buttons, disabled Unlink notice when `!hasPassword`, `?oauthLinked=1` / `?oauthError=...` toast feedback) and Set/Change Backup Password card (`dark:focus:bg-zinc-900 dark:text-white`)
  - Modify `apps/web/src/i18n/locales/th.json` & `en.json`: add 100% matching bilingual keys for Google OAuth, OAuth errors, and password management

- [x] **Step 6 — Configuration & Setup Documentation (`.env.example`, `docker-compose.yml`, `docs/`)**
  - Modify `.env.example` and `docker-compose.yml` (pass optional `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `APP_PUBLIC_BASE_URL` to `api` container)
  - Create `docs/GOOGLE_OAUTH_SETUP.md`: step-by-step guide in Thai/English for configuring Google Cloud Console OAuth 2.0 Credentials and running locally or in production

- [x] **Step 7 — Unit 6 Property-Based & Example-Based Tests (`packages/shared`, `apps/api`)**
  - Create `packages/shared/tests/oauth-rules.pbt.test.ts`: PBT verifying `PROP-GA-01`..`PROP-GA-05` (`fast-check`)
  - Create `apps/api/tests/unit6-google-oauth.test.ts`: example-based tests for `/auth/providers` toggle, PKCE `S256` & AES-GCM state tamper/replay rejection, RS256 JWKS verification (using ephemeral RSA keypair via `node:crypto`), 5-stage Account Resolution (Auto-Link, Pending Invite, Domain Auto-Join, Invite-Only Deny), TOTP MFA redirect (`/mfa`), Unlink lockout guard (`400 CANNOT_UNLINK_LAST_AUTH_METHOD`), and `POST /api/v1/auth/set-password`

- [x] **Step 8 — Unit 6 Verification Gate & Code Summary**
  - Run dark-mode focus audit + `corepack pnpm typecheck && corepack pnpm build && corepack pnpm test` (0 errors, 100% passing)
  - Create `aidlc-docs/construction/unit-6-google-oauth-account-security/code/unit-6-summary.md`
