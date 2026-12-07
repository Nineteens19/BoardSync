# Component Methods & API Contracts — Multi-Tenant Platform & Google OAuth (`v2.0`)

*(หมายเหตุ: กฎทางธุรกิจโดยละเอียด, SQL Schema/Migration และ Testable Properties จะระบุในขั้น Functional Design ราย Unit)*

## 1. Shared (`packages/shared`)
- `PolicyEvaluator.resolveEffectivePolicy(assignments, context?: { isPlatformAdmin?: boolean; activeOrgRole?: OrgRole | null }): EffectivePolicy`
- `PolicyEvaluator.hasPermission(policy, permission, projectId?): boolean`
- `createOrganizationSchema`, `updateOrganizationSchema`, `updateOrgGooglePolicySchema`, `orgInviteSchema`, `switchOrganizationSchema`, `setPasswordSchema`

## 2. Backend `OrganizationsService` (`apps/api/src/modules/organizations/`)
| Method | Purpose | HTTP Endpoint |
|---|---|---|
| `listPlatformOrganizations(actor)` | แสดงองค์กรทั้งหมดพร้อมจำนวนสมาชิกและโปรเจกต์ปัจจุบัน | `GET /api/v1/platform/organizations` |
| `createOrganization(input, actor, meta)` | สร้างองค์กรใหม่ + ตั้งค่าโควตา + แต่งตั้ง/เชิญ Org Admin คนแรก | `POST /api/v1/platform/organizations` |
| `updateOrganization(orgId, input, actor, meta)` | แก้ไขชื่อ/slug/โควตา/สถานะ `ACTIVE \| SUSPENDED` | `PATCH /api/v1/platform/organizations/:orgId` |
| `listMyOrganizations(userId, isPlatformAdmin)` | รายการองค์กรที่ผู้ใช้เข้าถึงได้สำหรับ Org Switcher | `GET /api/v1/organizations/me` |
| `switchOrganization(sessionId, userId, orgId, isPlatformAdmin, meta)` | ตรวจสิทธิ์สมาชิกและอัปเดต `user_sessions.active_organization_id` | `POST /api/v1/organizations/switch` |
| `getActiveOrgSettings(actor)` | อ่านข้อมูลโควตาและ Google Domain Policy ของ Active Org | `GET /api/v1/organizations/current` |
| `updateActiveOrgSettings(input, actor, meta)` | อัปเดต `googleAutoJoinEnabled` และ `googleAllowedDomains` ของ Active Org | `PATCH /api/v1/organizations/current/google-policy` |
| `listOrgMembersAndInvites(actor)` | แสดงสมาชิกและคำเชิญระดับองค์กรใน Active Org | `GET /api/v1/organizations/current/members` |
| `inviteOrAddOrgMember(input, actor, meta)` | เพิ่มผู้ใช้เดิมหรือสร้างคำเชิญทางอีเมลเข้า Active Org (ตรวจโควตา `maxUsers`) | `POST /api/v1/organizations/current/members` |
| `updateOrgMemberRoleOrStatus(targetUserId, input, actor, meta)` | เปลี่ยน `ORG_ADMIN` / `ORG_MEMBER` หรือระงับสมาชิกใน Active Org | `PATCH /api/v1/organizations/current/members/:userId` |
| `revokeOrgInvitation(invitationId, actor, meta)` | ยกเลิกคำเชิญเข้าองค์กรที่ยัง `PENDING` | `DELETE /api/v1/organizations/current/invitations/:id` |

## 3. Backend `GoogleOAuthService` & `AuthService` (`apps/api/src/modules/auth/`)
| Method | Purpose | HTTP Endpoint |
|---|---|---|
| `isGoogleEnabled()` | ตรวจสอบความครบถ้วนของ `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | `GET /api/v1/auth/providers` |
| `createAuthorizationRedirect(mode, currentUserId?)` | สร้าง PKCE (`S256`), `state`, `nonce`, AES-256-GCM encrypted cookie และ Google OAuth URL | `GET /api/v1/auth/google/start?mode=login\|link` |
| `handleCallback(query, stateCookie, meta)` | ตรวจ state/anti-replay, แลก code ด้วย timeout/retry, ตรวจ JWKS ID Token, ทำ Account Resolution/Link และออก Session/MFA | `GET /api/v1/auth/google/callback` |
| `unlinkGoogleAccount(userId, meta)` | ยกเลิกผูกบัญชี Google (ตรวจ `hasPassword === true` ก่อนเสมอ) | `DELETE /api/v1/auth/google/link` |
| `setBackupPassword(userId, newPassword, meta)` | ตั้งรหัสผ่านให้บัญชีที่ยังไม่มีรหัสผ่าน (`passwordHash === null`) | `POST /api/v1/auth/set-password` |

## 4. Tenant-Scoped Existing Services (Contract Additions)
- `AuthRequestContext` เพิ่มฟิลด์:
  - `activeOrganizationId: string`
  - `activeOrganizationStatus: 'ACTIVE' | 'SUSPENDED'`
  - `isPlatformAdmin: boolean`
  - `activeOrgRole: 'ORG_ADMIN' | 'ORG_MEMBER' | null`
- ทุกเมธอดใน `RbacService`, `ProjectsService`, `WorkItemsService`, `BoardService`, `SprintsService`, `AuditService`, `RealtimeGateway` รับ `actor: AuthRequestContext` และกรอง/ตรวจสอบทรัพยากรภายใต้ `actor.activeOrganizationId` เสมอ
