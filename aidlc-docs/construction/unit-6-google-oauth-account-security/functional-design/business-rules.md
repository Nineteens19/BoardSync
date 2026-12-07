# Business Rules & PBT Properties — Unit 6 (`unit-6-google-oauth-account-security`)

## 1. Business Rules Catalog

| Rule ID | ชื่อกฎ | รายละเอียด | การบังคับใช้ |
|---|---|---|---|
| `BR-GA-01` | Auto-Hide Unconfigured Provider | หากขาด `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, หรือ `GOOGLE_OAUTH_REDIRECT_URI` ระบบต้องคืน `{ googleEnabled: false }` และปฏิเสธ `/auth/google/*` แบบ Fail-Closed | `isGoogleOAuthConfigured(env)` |
| `BR-GA-02` | PKCE `S256` + Encrypted State + Anti-Replay | ทุก OAuth Start ต้องใช้ PKCE `S256`, `state`/`nonce` แบบ cryptographically random เข้ารหัสด้วย AES-256-GCM ใน HttpOnly Cookie อายุ 5 นาที และใช้ได้ครั้งเดียวเท่านั้น | `OAuthRules` + `GoogleOAuthService` |
| `BR-GA-03` | Strict ID Token Claim Verification | ยอมรับ ID Token เฉพาะเมื่อลายเซ็น RS256 ตรงกับ Google JWKS, `iss` ถูกต้อง, `aud === clientId`, ยังไม่หมดอายุ, `nonce` ตรงกัน, และ `email_verified === true` (strict boolean) | `validateGoogleIdTokenClaims()` |
| `BR-GA-04` | Invite-Only Default & Deterministic Pipeline | ลำดับการระบุตัวตน: Linked `sub` → Auto-Link Existing Email → Pending Org Invitations → Active Org Domain Auto-Join (`created_at ASC` + `maxUsers` quota) → Fail-Closed Deny | `resolveGoogleLoginAction()` |
| `BR-GA-05` | TOTP MFA Continuity | Google Login ไม่ข้าม TOTP MFA สำหรับ Platform Admin, Org Admin, Global Admin หรือผู้ใช้ที่เปิด `mfaEnabled = true` | `GoogleOAuthService.handleCallback()` |
| `BR-GA-06` | Anti-Lockout Unlink Guard | ห้ามยกเลิกเชื่อมบัญชี Google หาก `hasPassword === false` และไม่มีวิธีล็อกอินอื่นเหลืออยู่ (`400 CANNOT_UNLINK_LAST_AUTH_METHOD`) | `canUnlinkGoogleAccount()` |
| `BR-GA-07` | Set vs Change Password Guard | หาก `hasPassword === false` ตั้งรหัสผ่านสำรองได้ทันที; หาก `hasPassword === true` ต้องยืนยัน `currentPassword` เดิมเสมอ | `AuthService.setOrChangePassword()` |
| `BR-GA-08` | Safe Fixed-Origin Redirect | Redirect หลัง OAuth Callback ต้องสร้างจาก `APP_PUBLIC_BASE_URL` เท่านั้น ห้ามรับ arbitrary `redirectUrl` จาก query string เพื่อป้องกัน Open Redirect (`SECURITY-05`) | `buildSafeFrontendRedirectUrl()` |

---

## 2. Testable Properties สำหรับ Property-Based Testing (`PBT-01` / `fast-check`)

สร้าง Pure Module `packages/shared/src/auth/oauth-rules.ts` เพื่อให้ทดสอบทุก Property ต่อไปนี้ด้วย `fast-check`:

| Property ID | คำอธิบาย Invariant | กฎที่ทดสอบ |
|---|---|---|
| `PROP-GA-01` | **ID Token Claims Fail-Closed**: สำหรับ claim object ใดๆ หาก `iss` ไม่อยู่ใน Google issuers, `aud !== expectedClientId`, `email_verified !== true`, `nonce !== expectedNonce`, `exp <= nowSec - 30`, หรือ `sub`/`email` ว่าง → `validateGoogleIdTokenClaims()` ต้องคืน `{ valid: false }` เสมอ 100% | `BR-GA-03`, `SECURITY-08` |
| `PROP-GA-02` | **PKCE `S256` Determinism & RFC 7636 Format**: สำหรับ `codeVerifier` ใดๆ ที่เป็น URL-safe string ความยาว 43–128 ตัวอักษร `computePkceS256Challenge(verifier)` ต้องให้ผลลัพธ์ deterministic, ยาว 43 ตัวอักษร, ไม่มี `+`, `/`, `=` และ `verifyPkceS256(verifier, challenge)` เป็น `true` เสมอ (และเป็น `false` เมื่อแก้ verifier แม้ 1 ตัวอักษร) | `BR-GA-02`, `SECURITY-12` |
| `PROP-GA-03` | **Account Resolution Pipeline Priority & Fail-Closed**: สำหรับอินพุตสุ่มของ `(hasLinkedSub, hasExistingUser, hasPendingInvite, matchingAutoJoinOrgs)` ผลลัพธ์จาก `resolveGoogleLoginDecision()` ต้องรักษาลำดับความสำคัญ `LINKED_SUB > AUTO_LINK_EMAIL > ACCEPT_INVITATION > AUTO_JOIN_DOMAIN > DENY_NOT_INVITED` เสมอ และห้ามคืน `AUTO_JOIN_DOMAIN` เมื่อองค์กรที่ตรงไม่มีโควตาเหลือหรือถูกระงับ | `BR-GA-04`, `US-33`, `US-34` |
| `PROP-GA-04` | **Anti-Lockout Unlink Invariant**: `canUnlinkGoogleAccount({ hasPassword, linkedGoogle })` ต้องคืน `false` เสมอเมื่อ `!linkedGoogle` หรือ `!hasPassword`, และคืน `true` ก็ต่อเมื่อ `linkedGoogle && hasPassword` | `BR-GA-06`, `US-36` |
| `PROP-GA-05` | **Safe Frontend Redirect (Zero Open Redirect)**: สำหรับ `path` และ `queryParams` สุ่มใดๆ (รวมถึง `//evil.com`, `https://evil.com`, `javascript:alert(1)`) `buildSafeFrontendRedirectUrl(baseUrl, path, query)` ต้องคืน URL ที่มี `origin === new URL(baseUrl).origin` เสมอ และห้ามออกนอก origin ของแอปพลิเคชัน | `BR-GA-08`, `SECURITY-05` |
