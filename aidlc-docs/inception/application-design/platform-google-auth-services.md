# Service Layer & Orchestration Patterns — Multi-Tenant Platform & Google OAuth (`v2.0`)

## 1. Tenant Context & Guard Orchestration (`createAuthGuard`)
1. อ่าน HttpOnly Session Cookie (`boardsync_sid`) → เรียก `AuthService.resolveSession(token)`
2. ตรวจสอบสถานะบัญชีผู้ใช้ (`isActive && deletedAt === null`) และ MFA (`mfaVerified`)
3. ตรวจสอบ `activeOrganizationId` จาก `user_sessions` (หากเป็น NULL ให้ fallback ไปยังองค์กรแรกที่ผู้ใช้เป็นสมาชิก ACTIVE)
4. ตรวจสอบสถานะองค์กร (`organizations.status`):
   - หาก `SUSPENDED` และเส้นทางไม่ได้รับการยกเว้น (`allowSuspendedOrg: true` เช่น `/auth/*`, `/organizations/switch`, `/platform/*`) → **Fail Closed (`403 ORGANIZATION_SUSPENDED`)**
5. ประกอบ `EffectivePolicy` เฉพาะสิทธิ์ใน `activeOrganizationId` + บทบาทระดับแพลตฟอร์ม (`isPlatformAdmin`) → แนบลง `request.auth`

## 2. Organization Switching Orchestration (`POST /api/v1/organizations/switch`)
1. ตรวจสิทธิ์ว่า `actor.isPlatformAdmin === true` หรือผู้ใช้มีแถว `organization_members` สถานะ `ACTIVE` ใน `targetOrgId` และองค์กรนั้น `status === 'ACTIVE'` (Platform Admin สลับเข้าดูองค์กรที่ `SUSPENDED` ได้เฉพาะเพื่อแก้ปัญหา แต่ข้อมูลยังถูกแยกตาม Org)
2. อัปเดต `user_sessions.active_organization_id = targetOrgId`
3. บันทึก Audit Log (`ORG_SWITCHED`)
4. Frontend เรียก `authStore.fetchMe()` + `projectStore.fetchProjects()` และ reset board/sprint/radar caches + ปิด WebSocket เดิมเพื่อเปิดใหม่ใน Org ใหม่

## 3. Quota-Guarded Write Orchestration (`FR-MT-05`)
- เมื่อเพิ่มสมาชิกเข้าองค์กร (`inviteOrAddOrgMember` หรือ Google Auto-Join) หรือสร้างโปรเจกต์ใหม่ (`ProjectsService.createProject`):
  - รันภายใน PostgreSQL Transaction + lock แถว `organizations` (`SELECT ... FOR UPDATE`)
  - นับจำนวนสมาชิก `ACTIVE` (หรือโปรเจกต์ที่ `deletedAt IS NULL`) เทียบกับ `maxUsers` / `maxProjects`
  - หากเต็มโควตา → rollback transaction และโยน `409 QUOTA_EXCEEDED`

## 4. Google OAuth 2.0 / OIDC PKCE Orchestration (`GoogleOAuthService`)
1. **Start (`/api/v1/auth/google/start?mode=login|link`)**:
   - ตรวจ `isGoogleEnabled()` (ถ้าปิด → `503 SERVICE_UNAVAILABLE`)
   - หาก `mode=link` → ต้องมี Full Authenticated Session (`requireFullAuth`)
   - สร้าง `state` (32 bytes), `nonce` (32 bytes), `codeVerifier` (32 bytes) → คำนวณ `codeChallenge = base64url(sha256(codeVerifier))`
   - เข้ารหัส `{ state, nonce, codeVerifier, mode, userId, exp: now + 5m }` ด้วย AES-256-GCM เก็บใน HttpOnly `boardsync_oauth_state` cookie แล้ว 302 Redirect ไป Google
2. **Callback (`/api/v1/auth/google/callback`)**:
   - ถอดรหัส cookie + ลบ cookie ทันที + ตรวจ `exp`, `timingSafeEqual(state)`, และ bounded anti-replay set
   - แลก `code` + `codeVerifier` ที่ `https://oauth2.googleapis.com/token` (Timeout 5s, Retry 1 ครั้งสำหรับ network/5xx)
   - ดึง Google Public JWKS (`https://www.googleapis.com/oauth2/v3/certs`, In-Memory TTL Cache 1 ชั่วโมง + Refresh อัตโนมัติเมื่อไม่พบ `kid`, Timeout 5s)
   - ตรวจลายเซ็น RS256 ด้วย `node:crypto` และตรวจสอบ claims: `iss`, `aud === GOOGLE_CLIENT_ID`, `exp > now`, `nonce === statePayload.nonce`, `email_verified === true`
   - **กรณี `mode=link`**: ตรวจว่า `google_sub` ยังไม่ผูกกับผู้อื่น → บันทึกใน `user_oauth_identities` → Redirect `/settings/security?google=linked`
   - **กรณี `mode=login`**: รัน Account Resolution Pipeline (`google_sub` → verified email Auto-Link → pending `organization_invitations` → Org `googleAllowedDomains` Auto-Join under `maxUsers` quota → Fail-Closed Deny) → สร้าง `user_sessions` (บังคับ TOTP MFA หากเป็น Admin หรือเปิด MFA ไว้) → ออก HttpOnly Session Cookie → Redirect `/mfa` หรือ `/my-work`
