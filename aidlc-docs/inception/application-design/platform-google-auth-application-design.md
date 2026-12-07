# Consolidated Application Design — BoardSync Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

เอกสารนี้รวบรวมภาพรวมสถาปัตยกรรมจากเอกสารย่อยทั้ง 4 ฉบับ:
- [platform-google-auth-components.md](platform-google-auth-components.md)
- [platform-google-auth-component-methods.md](platform-google-auth-component-methods.md)
- [platform-google-auth-services.md](platform-google-auth-services.md)
- [platform-google-auth-component-dependency.md](platform-google-auth-component-dependency.md)

## Key Architectural Decisions Confirmed
1. **Tenant Isolation Enforcement**: Application-Level Strict Tenant Guard (`request.auth.activeOrganizationId`, Fail Closed on `SUSPENDED` org) + PostgreSQL Foreign Keys & Composite Unique Indexes (เข้ากันได้ 100% กับ Drizzle ORM และ Mock DB tests เดิม)
2. **OAuth 2.0 / OIDC State & PKCE**: AES-256-GCM Encrypted Short-Lived HttpOnly Cookie (5 นาที) + Bounded Server-side Anti-Replay Cache (Stateless, zero extra DB load)
3. **Google ID Token Verification**: Node.js Built-in `node:crypto` + Built-in `fetch` + In-Memory JWKS TTL Cache (5s timeout, 1 retry, **Zero New External Dependencies** ตาม `SECURITY-10`)
4. **2-Tier Admin Model**:
   - `Platform Super Admin` (`users.is_platform_admin = true`): จัดการองค์กร โควตา สถานะ แต่งตั้ง Org Admin ดู Platform Audit Logs และสลับเข้าดูแล Org ใดก็ได้
   - `Organization Admin` (`organization_members.org_role = 'ORG_ADMIN'`): จัดการผู้ใช้ คำเชิญ ทีม Custom Roles นโยบาย Google Allowed Domains และ Audit Logs เฉพาะภายใน Active Org เท่านั้น
5. **Graceful Degradation (`RESILIENCY-10`)**: หาก Google OIDC ช้าหรือไม่ตอบสนอง การล็อกอินด้วย Email/Password และ Session เดิมทุกองค์กรยังคงทำงานได้ 100%

## Extension Compliance Summary (Application Design Stage)
- **Security Baseline (`SECURITY-01..15`)**: **Compliant** — Zero new dependencies (`SECURITY-10`), no CSP weakening (`SECURITY-04`), strict tenant guard on REST + WS (`SECURITY-08`), PKCE + AES state + JWKS RS256 + MFA enforcement (`SECURITY-11/12/13`), full audit logging (`SECURITY-14`), explicit error handling & fail-closed (`SECURITY-15`).
- **Property-Based Testing (`PBT-01`)**: **Compliant** — Pure verification modules (`TenantPolicy`, `OAuthStateCipher`, `GoogleAccountResolutionRules`) แยกออกมาชัดเจนเพื่อให้ทดสอบด้วย `fast-check` ในขั้น Functional Design & Code Generation.
- **Resiliency Baseline (`RESILIENCY-01..15`)**: **Compliant** — Additive DB migration (`RESILIENCY-04`), explicit 5s timeout + bounded retry + JWKS cache + Email/Password fallback (`RESILIENCY-10`).
