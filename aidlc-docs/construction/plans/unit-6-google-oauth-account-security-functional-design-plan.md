# Functional Design Plan — Unit 6 (`unit-6-google-oauth-account-security`)

## ขอบเขตของ Unit 6
ออกแบบรายละเอียด Domain Entities, Business Logic Model, Business Rules (รวม `PBT-01` Testable Properties) และ Frontend Components สำหรับ **Google / Gmail OAuth 2.0 / OIDC Login, Account Linking, MFA Enforcement & Resiliency** (`US-32`–`US-37`)

---

## ขั้นตอนการดำเนินการ (Execution Plan)
- [x] **Step 1**: วิเคราะห์รายละเอียดและตรวจสอบความชัดเจนของ Edge Cases (Q1–Q2 ด้านล่าง)
- [x] **Step 2**: สร้าง `aidlc-docs/construction/unit-6-google-oauth-account-security/functional-design/domain-entities.md` (โครงสร้างตาราง `user_oauth_identities`, การปรับ `users.password_hash` เป็น nullable, และ Environment Config)
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-6-google-oauth-account-security/functional-design/business-logic-model.md` (PKCE `S256`, AES-256-GCM State Cookie + Anti-Replay, Built-in `node:crypto` JWKS RS256 Verification, 5-Stage Account Resolution Pipeline, TOTP MFA Enforcement, Unlink Lockout Guard)
- [x] **Step 4**: สร้าง `aidlc-docs/construction/unit-6-google-oauth-account-security/functional-design/business-rules.md` (รวม `PBT-01` Properties `PROP-GA-01`–`PROP-GA-05` สำหรับ `fast-check`)
- [x] **Step 5**: สร้าง `aidlc-docs/construction/unit-6-google-oauth-account-security/functional-design/frontend-components.md` (`LoginPage` Google Sign-In + Bilingual OAuth Error Mapping, `SecuritySettingsPage` Google Account Card + Set Backup Password Form, `data-testid` Catalog)

---

## คำถามเพื่อความชัดเจนของ Functional Design (Unit 6)

### Question 1: ลำดับความสำคัญเมื่อผู้ใช้ใหม่ล็อกอินด้วย Google แล้วตรงกับทั้ง Pending Invitation หรือ Allowed Domain ของหลายองค์กร
หากผู้ใช้ที่ยังไม่เคยมีบัญชี BoardSync ล็อกอินด้วย Google (`email_verified = true`) ควรจัดลำดับการเลือกองค์กรอย่างไร?

- **A** *(Recommended)*: ให้สิทธิ์ **Pending `organization_invitations` ก่อนเสมอ** (ตอบรับคำเชิญที่ยังไม่หมดอายุทั้งหมดของอีเมลนั้นและเข้าองค์กรตามคำเชิญ) และหากไม่มีคำเชิญ ให้จับคู่กับองค์กรที่ `status = 'ACTIVE'`, `google_auto_join_enabled = true`, โดเมนตรงกัน และยังมีโควตา `max_users` เหลืออยู่ (เรียงแบบ deterministic ตาม `created_at ASC`)
- **B**: ไม่อนุญาตให้หลายองค์กรใช้ Allowed Domain ซ้ำกัน และให้ปฏิเสธทันทีหากพบมากกว่า 1 องค์กร
- **C**: Other (please describe your preference)

[Answer]: A

### Question 2: กฎความปลอดภัยของ `POST /api/v1/auth/set-password` ในหน้า Security & Profile
สำหรับผู้ใช้ที่เข้ามาตั้งรหัสผ่านสำรองในหน้า `/settings/security` ควรกำหนดเงื่อนไขอย่างไร?

- **A** *(Recommended)*: หาก `hasPassword === false` (บัญชีที่สร้างจาก Google) ให้ตั้งรหัสผ่านสำรองได้ทันทีภายใต้ Password Policy & Breached Check; แต่หาก `hasPassword === true` ต้องยืนยัน `currentPassword` เดิมด้วยจึงจะเปลี่ยนรหัสผ่านได้ (ป้องกันความเสี่ยงกรณี session ถูกยึด)
- **B**: เปิดให้ `POST /api/v1/auth/set-password` ใช้ได้เฉพาะบัญชีที่ `hasPassword === false` เท่านั้น (ไม่รองรับการเปลี่ยนรหัสผ่านสำหรับบัญชีที่มีรหัสอยู่แล้ว)
- **C**: Other (please describe your preference)

[Answer]: A
