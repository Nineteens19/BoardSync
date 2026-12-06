# คู่มือการทดสอบความปลอดภัย (`security-test-instructions.md`)

เอกสารนี้ครอบคลุมการตรวจสอบตาม **Security Baseline (`SECURITY-01`..`SECURITY-15`)** สำหรับ BoardSync

---

## 1. Automated Dependency & Supply Chain Verification (`SECURITY-13`)
```bash
# ตรวจสอบช่องโหว่ระดับ High / Critical (ต้องผ่าน 0 vulnerabilities)
corepack pnpm audit --audit-level=high

# สร้าง CycloneDX SBOM
npx --yes @cyclonedx/cyclonedx-npm@2.0.0 --output-file sbom.cyclonedx.json

# ตรวจสอบ Shell Script Syntax ของระบบ Backup / Certs
bash -n infra/certs/generate-pg-certs.sh
bash -n infra/backup/backup-postgres.sh
bash -n infra/backup/restore-postgres.sh
```
- **ผลการรันล่าสุด**: `corepack pnpm audit --audit-level=high` → **`No known vulnerabilities found`** (0 low, 0 moderate, 0 high, 0 critical)

---

## 2. Application Security Automated Test Coverage
รัน `corepack pnpm test` เพื่อยืนยันการควบคุมด้านความปลอดภัยครบทุกข้อ:
- **Password & Crypto (`SECURITY-12`, `PROP-AUTH-01..03`)**: Argon2id hashing, breached password denylist, AES-256-GCM MFA secret encryption (tamper detection), SHA-256 session token hashing
- **Deny-by-Default AuthZ & Privilege Escalation (`SECURITY-06`, `SECURITY-08`, `PROP-RBAC-01..04`)**: บล็อก Unauthenticated/Unverified-MFA request ด้วย `401`, บล็อก Escalation ตอนเชิญสมาชิกด้วย `403 PRIVILEGE_ESCALATION_DENIED`, บล็อก `move_own` / `reassign` / `portfolio` ที่ไม่มีสิทธิ์ด้วย `403`
- **WebSocket & Cross-Project Privacy Isolation (`SECURITY-08`, `PROP-PRIV-01`)**: `OWN_ONLY` WebSocket client ไม่ได้รับ Event ของเพื่อนร่วมทีม และ PM ไม่เห็นชื่อโปรเจกต์ลับใน `overlap-timeline`
- **XSS & Injection Prevention (`SECURITY-05`)**: Discussion comment ที่ส่ง `<script>alert("xss")</script>` ถูก escape ด้วย `sanitizePlainText` ก่อนจัดเก็บ, SQL ทุกคำสั่งใช้ Parameterized Drizzle ORM, JSON body limit 1 MB
- **Security Headers & Transport (`SECURITY-01`, `SECURITY-04`)**: Caddyfile บังคับ HSTS, CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, ปิด `/metrics` จากภายนอก และบังคับ PostgreSQL TLS ใน Production
