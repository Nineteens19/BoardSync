# Application Design Plan — Multi-Tenant Organization Platform & Google / Gmail Login (`v2.0`)

เอกสารนี้เป็นแผนการออกแบบระดับ Application Architecture (Components, Methods, Services, Dependencies) ก่อนแยกหน่วยพัฒนาในขั้น Units Generation

---

## Execution Checklist (ดำเนินการครบถ้วนแล้ว)

- [x] Step 1: สร้าง `aidlc-docs/inception/application-design/platform-google-auth-components.md` ระบุขอบเขตความรับผิดชอบของทุก Component ใหม่และเดิมที่ปรับปรุง (`OrganizationsService`, `GoogleOAuthService`, `TenantGuard`, `AuthService`, `RbacService`, `OrgSwitcher`, `PlatformOrganizationsPage`, `OrgSettingsPage`, `SecuritySettingsPage`, `LoginPage`)
- [x] Step 2: สร้าง `aidlc-docs/inception/application-design/platform-google-auth-component-methods.md` กำหนด Method Signatures, Input/Output DTOs และ API Endpoints (`packages/shared`, `apps/api`, `apps/web`)
- [x] Step 3: สร้าง `aidlc-docs/inception/application-design/platform-google-auth-services.md` อธิบาย Service Orchestration Patterns (Org Switch Flow, Quota-Guarded Provisioning, OAuth PKCE Login/Link Flow, Cross-Tenant Guard Flow)
- [x] Step 4: สร้าง `aidlc-docs/inception/application-design/platform-google-auth-component-dependency.md` แสดง Dependency Matrix และ Data Flow Diagrams (Mermaid + Text Fallback)
- [x] Step 5: สร้างเอกสารสรุปรวม `aidlc-docs/inception/application-design/platform-google-auth-application-design.md` และตรวจสอบความสอดคล้องกับ Extension Rules (`SECURITY-01..15`, `PBT-01`, `RESILIENCY-10`)

---

## Architectural Design Questions (กรุณาเติมตัวอักษรคำตอบหลัง `[Answer]:` ทุกข้อ)

### Question 1: รูปแบบการบังคับแยกข้อมูลระหว่างองค์กร (Tenant Isolation Enforcement Pattern)
ต้องการบังคับการแยกข้อมูลตาม `activeOrganizationId` ในระดับ Backend ด้วยรูปแบบใด?

A) **Application-Level Strict Tenant Guard + Composite DB Constraints (แนะนำ — เข้ากับ Drizzle ORM และ Unit/Mock Tests เดิม 100%)**: `createAuthGuard` แนบ `activeOrganizationId`, `isPlatformAdmin`, `activeOrgRole` ลงใน `request.auth` (Fail Closed หาก Org ถูก `SUSPENDED`) และทุก Service ใช้ shared helper (`assertResourceInActiveOrg` + `eq(table.organizationId, actor.activeOrganizationId)`) ควบคู่กับ Foreign Keys & Composite Unique Indexes ใน PostgreSQL

B) **PostgreSQL Row-Level Security (RLS) + `SET LOCAL app.current_org_id` ทุก Transaction**: เพิ่ม RLS Policy บนทุกตารางใน PostgreSQL ควบคู่กับ Application-Level Guard (ต้องห่อทุก query ใน transaction เพื่อ set session variable)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

### Question 2: การจัดเก็บ OAuth `state`, `nonce` และ PKCE `code_verifier` ระหว่าง Redirect
ในการทำ OAuth 2.0 Authorization Code + PKCE Flow จะเก็บข้อมูลชั่วคราว (`state`, `nonce`, `code_verifier`, `mode`) ระหว่าง Redirect ไป Google และ Callback กลับด้วยวิธีใด?

A) **AES-256-GCM Encrypted HttpOnly Cookie + Server-side Replay Guard (แนะนำ — Stateless, Zero Extra DB Load)**: เข้ารหัส payload ด้วย `MFA_ENCRYPTION_KEY`/`SESSION_SECRET` เก็บใน HttpOnly Cookie อายุ 5 นาที, ตรวจ `state` แบบ constant-time, ลบ Cookie ทันทีเมื่อใช้แล้ว, และเก็บ `usedState` hash ใน bounded TTL cache เพื่อกัน replay 100%

B) **PostgreSQL Ephemeral Table (`oauth_pending_states`)**: บันทึกแถวลงฐานข้อมูลตอน `/start` แล้วลบออกแบบ atomic (`DELETE ... RETURNING`) ตอน `/callback` (รองรับ multi-replica anti-replay ผ่าน DB โดยตรง)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

### Question 3: วิธีตรวจสอบลายเซ็น Google ID Token (JWKS Verification)
ต้องการให้ Backend ตรวจสอบลายเซ็นดิจิทัลของ Google OIDC ID Token ด้วยแนวทางใด?

A) **Node.js Built-in `node:crypto` + Built-in `fetch` + In-Memory JWKS TTL Cache (แนะนำ — Zero New Dependencies, ปลอดภัยตาม `SECURITY-10`)**: ดึง Google Public JWKS (`https://www.googleapis.com/oauth2/v3/certs`) ด้วย explicit 5s timeout + 1 retry + TTL cache (รีเฟรชอัตโนมัติเมื่อเจอ `kid` ใหม่) และตรวจ RS256 signature ด้วย `crypto.createPublicKey({ key: jwk, format: 'jwk' })` + `crypto.verify` โดยไม่ต้องติดตั้ง npm package เพิ่ม

B) **เพิ่มไลบรารี `jose` (Pinned version)**: ใช้ `jose` (`createRemoteJWKSet` + `jwtVerify`) สำหรับตรวจสอบ Google OIDC ID Token

C) Other (please describe after [Answer]: tag below)

[Answer]: A
