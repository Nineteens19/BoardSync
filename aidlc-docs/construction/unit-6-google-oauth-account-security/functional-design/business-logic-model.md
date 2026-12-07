# Business Logic Model — Unit 6 (`unit-6-google-oauth-account-security`)

## 1. Zero-Dependency OAuth 2.0 / OIDC Flow (`node:crypto` + `fetch`)

### 1.1 Discovery / Providers Endpoint
- `GET /api/v1/auth/providers` (Public, Rate-limited):
  - คืน `{ googleEnabled: boolean }` จาก `isGoogleOAuthConfigured(env)` โดยไม่เปิดเผย `clientId` หรือ secret ใดๆ

### 1.2 Start Flow (`GET /api/v1/auth/google/start?mode=login|link`)
1. ตรวจ `isGoogleOAuthConfigured(env)` — หากเป็น `false` ให้ Redirect กลับ `${APP_PUBLIC_BASE_URL}/login?oauthError=provider_not_configured` (หรือคืน `404` หากเรียกจาก API client)
2. หาก `mode === 'link'`:
   - ต้องมี Session ที่ผ่านการล็อกอินและ MFA Verified แล้วเท่านั้น (ดึง `linkUserId = auth.userId`) หากไม่มี Session ให้ Redirect ไป `/login?oauthError=auth_required`
3. สร้างค่าความปลอดภัยด้วย `crypto.randomBytes`:
   - `state`: 32 bytes (`base64url`) — CSRF protection
   - `nonce`: 32 bytes (`base64url`) — OIDC ID Token replay protection
   - `codeVerifier`: 32 bytes (`base64url`, 43 chars)
   - `codeChallenge`: `SHA-256(codeVerifier)` ในรูป `base64url` (`code_challenge_method=S256`)
4. เข้ารหัส State Payload ด้วย **AES-256-GCM** (ใช้ key จาก `MFA_ENCRYPTION_KEY` ผสม domain separator สำหรับ OAuth state):
   ```json
   {
     "state": "...",
     "nonce": "...",
     "codeVerifier": "...",
     "mode": "login | link",
     "linkUserId": "uuid | null",
     "issuedAt": 1700000000000,
     "expiresAt": 1700000300000
   }
   ```
5. ตั้ง HttpOnly Cookie ชื่อ `boardsync_oauth_state`:
   - `httpOnly: true`, `sameSite: 'lax'`, `secure: env.COOKIE_SECURE`, `path: '/api/v1/auth/google'`, `maxAge: 300` (5 นาที)
6. Redirect (`302`) ไปยัง `https://accounts.google.com/o/oauth2/v2/auth` พร้อมพารามิเตอร์:
   - `client_id`, `redirect_uri`, `response_type=code`, `scope=openid email profile`, `state`, `nonce`, `code_challenge`, `code_challenge_method=S256`, `prompt=select_account`

### 1.3 Callback Flow (`GET /api/v1/auth/google/callback`)
1. ลบ Cookie `boardsync_oauth_state` ทันที (one-time use) ไม่ว่าผลลัพธ์จะสำเร็จหรือล้มเหลว
2. ตรวจ Error Query จาก Google (`?error=access_denied` ฯลฯ) → Redirect `/login?oauthError=oauth_cancelled` (หรือ `/settings/security?oauthError=oauth_cancelled` ในโหมด `link`)
3. ถอดรหัส AES-256-GCM state cookie, ตรวจ `expiresAt > Date.now()`, เปรียบเทียบ `state` ด้วย `crypto.timingSafeEqual`, และตรวจ **Bounded In-Memory Anti-Replay Set** (กันการใช้ `state` ซ้ำภายในหน้าต่าง 5 นาที, capped ที่ 10,000 entries พร้อม TTL cleanup)
4. แลก Authorization Code กับ `https://oauth2.googleapis.com/token` (`grant_type=authorization_code`, `code`, `code_verifier`, `redirect_uri`, `client_id`, `client_secret`):
   - **Resiliency (`RESILIENCY-10`)**: `AbortSignal.timeout(5000)` (5 วินาที) + Retry สูงสุด **1 ครั้ง** เฉพาะ network timeout หรือ HTTP `5xx` (ไม่ retry `4xx`)
   - หากล้มเหลว → log error แบบ sanitized (ไม่ log `code`, `id_token`, `client_secret`) + Redirect `?oauthError=provider_unavailable`
5. ตรวจสอบลายเซ็นและ Claims ของ **Google ID Token** ด้วย `node:crypto` + **In-Memory JWKS TTL Cache**:
   - Parse JWT Header/Payload/Signature (`alg === 'RS256'`, `kid` non-empty)
   - ดึง Public Key จาก `https://www.googleapis.com/oauth2/v3/certs` (Cache TTL 1 ชั่วโมง, หาก `kid` ไม่เจอให้ force refresh 1 ครั้งแบบ rate-limited เพื่อรองรับ Key Rotation; timeout 5s + 1 retry)
   - แปลง JWK เป็น KeyObject ด้วย `crypto.createPublicKey({ key: jwk, format: 'jwk' })` และตรวจลายเซ็นด้วย `crypto.verify('RSA-SHA256', signingInput, publicKey, signatureBytes)`
   - ตรวจ Claims อย่างเคร่งครัด (`PROP-GA-01`):
     - `iss` ∈ `['https://accounts.google.com', 'accounts.google.com']`
     - `aud === env.GOOGLE_OAUTH_CLIENT_ID`
     - `exp > nowSec - 30` (clock skew tolerance สูงสุด 30 วินาที)
     - `nonce === statePayload.nonce` (constant-time)
     - `email_verified === true` (boolean strict)
     - `sub` และ `email` non-empty

---

## 2. Mode Branching & 5-Stage Account Resolution Pipeline

### Branch A — `mode === 'link'` (`/settings/security`)
1. ตรวจว่าผู้ใช้ `linkUserId` ยัง active อยู่
2. ตรวจว่า `(GOOGLE, sub)` ยังไม่ถูกผูกกับผู้ใช้อื่น (หากผูกกับ user อื่นแล้ว → บันทึก Audit `OAUTH_GOOGLE_LINK_CONFLICT` และ Redirect `/settings/security?oauthError=google_already_linked`)
3. ตรวจว่า `linkUserId` ยังไม่ผูกบัญชี Google อื่น (หรืออัปเดตหากเป็น `sub` เดิม)
4. บันทึกใน `user_oauth_identities` + บันทึก Audit `OAUTH_GOOGLE_LINKED`
5. Redirect กลับ `${APP_PUBLIC_BASE_URL}/settings/security?oauthLinked=1`

### Branch B — `mode === 'login'` (5-Stage Pipeline — Q1 = A)
1. **Stage 1 — Linked Identity (`google_sub`)**:
   - ค้นหา `user_oauth_identities` ด้วย `(provider='GOOGLE', provider_subject=sub)`
   - หากพบ: ตรวจ `users.isActive && !users.deletedAt` (หากถูกระงับ → `account_disabled`), อัปเดต `last_login_at` และ `provider_email`, ดำเนินการออก Session
2. **Stage 2 — Auto-Link Verified Email**:
   - ค้นหา `users` ด้วย `LOWER(email) = normalizedEmail AND deleted_at IS NULL`
   - หากพบ: ตรวจ `users.isActive` (หากถูกระงับ → `account_disabled`), insert ลง `user_oauth_identities`, บันทึก Audit `OAUTH_GOOGLE_AUTO_LINKED`, และตรวจว่ามี Pending Org Invitations สำหรับอีเมลนี้หรือไม่ (ตอบรับเข้าองค์กรเพิ่มเติมหากยังไม่เต็มโควตา) → ออก Session
3. **Stage 3 — Pending Organization Invitations (Priority สูงกว่า Domain Auto-Join ตาม Q1 = A)**:
   - ค้นหา `organization_invitations` ที่ `LOWER(invitee_email) = normalizedEmail AND status = 'PENDING' AND expires_at > NOW()` ร่วมกับ `organizations.status = 'ACTIVE' AND organizations.deleted_at IS NULL`
   - หากพบอย่างน้อย 1 คำเชิญที่องค์กรยังมีโควตา `maxUsers` เหลือ (lock `organizations` ด้วย `FOR UPDATE` ใน Transaction):
     - สร้าง `users` ใหม่ (`passwordHash = null`, `displayName = name || emailPrefix`, `locale = 'th'`)
     - สร้าง `user_oauth_identities`
     - เพิ่ม `organization_members` ตามคำเชิญที่ผ่านโควตา และอัปเดตคำเชิญเป็น `ACCEPTED`
     - บันทึก Audit `USER_PROVISIONED_VIA_GOOGLE_INVITE`
     - ออก Session โดยมี `activeOrganizationId` เป็นองค์กรแรกที่ตอบรับ
4. **Stage 4 — Organization Allowed Domain Auto-Join (Deterministic `created_at ASC` ตาม Q1 = A)**:
   - แยก `domain = extractEmailDomain(normalizedEmail)`
   - ค้นหาองค์กรที่ `status = 'ACTIVE'`, `deleted_at IS NULL`, `google_auto_join_enabled = true`, และ `google_allowed_domains` มี `domain` เรียงตาม `created_at ASC`
   - ภายใน Transaction: lock องค์กรที่ตรงเงื่อนไขแรกด้วย `FOR UPDATE`, ตรวจโควตา `canAddResourceWithinQuota(activeMembers, org.maxUsers)`:
     - หากผ่าน: สร้าง `users` ใหม่ (`passwordHash = null`), ผูก `user_oauth_identities`, เพิ่ม `organization_members` (`ORG_MEMBER`, `ACTIVE`), บันทึก Audit `USER_PROVISIONED_VIA_GOOGLE_DOMAIN` → ออก Session
     - หากองค์กรที่ตรงทุกแห่งเต็มโควตาแล้ว → บันทึก Audit `AUTH_GOOGLE_LOGIN_DENIED` (`reason: 'ORG_QUOTA_EXCEEDED'`) → Redirect `/login?oauthError=org_quota_exceeded`
5. **Stage 5 — Fail-Closed Deny (Invite-Only Default)**:
   - ไม่สร้างบัญชี, บันทึก Audit `AUTH_GOOGLE_LOGIN_DENIED` (`reason: 'NOT_INVITED'`), Redirect `/login?oauthError=not_invited`

---

## 3. Session Issuance & TOTP MFA Enforcement (`US-35`)
- หลังระบุตัวตนผู้ใช้สำเร็จใน `mode === 'login'`:
  - ตรวจ `resolveUserOrganizationContext` (หากไม่มี Active Org เลย → Redirect `/login?oauthError=org_suspended`)
  - ตรวจเงื่อนไข MFA เช่นเดียวกับ Password Login:
    - `requiresMfa = user.mfaEnabled || policy.isGlobalAdmin || user.isPlatformAdmin || orgContext.activeOrgRole === 'ORG_ADMIN'`
    - สร้าง `user_sessions` ด้วย `mfaVerified = !requiresMfa` และ `activeOrganizationId = orgContext.activeOrganizationId`
    - ตั้ง HttpOnly Session Cookie (`boardsync_session`)
    - บันทึก Audit `AUTH_GOOGLE_LOGIN_SUCCESS`
    - Redirect ไป `${APP_PUBLIC_BASE_URL}/mfa` (หาก `requiresMfa`) หรือ `${APP_PUBLIC_BASE_URL}/my-work` (หากพร้อมใช้งานทันที)

---

## 4. Account Security Endpoints (`US-36`, Q2 = A)
- **`DELETE /api/v1/auth/google/link`** (Requires Full Auth + MFA Verified):
  - ตรวจ `canUnlinkOAuthProvider(hasPassword, linkedProvidersCount)`:
    - หาก `!hasPassword` → คืน `400 CANNOT_UNLINK_LAST_AUTH_METHOD` (ป้องกัน Lockout — `PROP-GA-04`)
  - ลบแถวใน `user_oauth_identities` (`user_id = actor.userId AND provider = 'GOOGLE'`)
  - บันทึก Audit `OAUTH_GOOGLE_UNLINKED`
- **`POST /api/v1/auth/set-password`** (Requires Full Auth + MFA Verified, Rate-Limited):
  - ตรวจ `validatePasswordStrength(newPassword)` (ความยาว, ความซับซ้อน, Breached Password Check)
  - หาก `user.passwordHash !== null` (มีรหัสผ่านเดิมอยู่แล้ว — Q2 = A):
    - บังคับส่ง `currentPassword` และตรวจ `verifyPassword(currentPassword, user.passwordHash)` หากไม่ตรงคืน `401 INVALID_CREDENTIALS`
  - หาก `user.passwordHash === null` (บัญชี Google-only):
    - อนุญาตให้ตั้งรหัสผ่านสำรองได้ทันทีโดยไม่ต้องใช้ `currentPassword`
  - แฮชด้วย Argon2id, อัปเดต `users.password_hash`, บันทึก Audit `USER_PASSWORD_SET` (หรือ `USER_PASSWORD_CHANGED`)
