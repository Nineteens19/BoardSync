# Functional Design Plan — Unit 5 (`unit-5-multitenant-org-platform`)

แผนการออกแบบรายละเอียด Business Logic, Domain Entities, Business Rules, Testable Properties (`PBT-01`) และ Frontend Components สำหรับ **Unit 5: Multi-Tenant Organization Platform** (`US-26` – `US-31`)

---

## Execution Checklist

- [x] Step 1: สร้าง `aidlc-docs/construction/unit-5-multitenant-org-platform/functional-design/domain-entities.md` (SQL Migration `0002_multitenant_organizations.sql`, Drizzle Schema, Composite Unique Indexes, Idempotent Backfill สู่ `Default Organization`)
- [x] Step 2: สร้าง `aidlc-docs/construction/unit-5-multitenant-org-platform/functional-design/business-logic-model.md` (Active Org Resolution, Org Switching, Atomic Quota Check, 2-Tier RBAC Resolution, Cross-Tenant Guard & WebSocket Scoping)
- [x] Step 3: สร้าง `aidlc-docs/construction/unit-5-multitenant-org-platform/functional-design/business-rules.md` (Validation Rules, Error Codes, Security Rules `SECURITY-05/06/08/14` และ **Testable Properties `PBT-01`** สำหรับ `fast-check`)
- [x] Step 4: สร้าง `aidlc-docs/construction/unit-5-multitenant-org-platform/functional-design/frontend-components.md` (Organization Switcher, Platform Organizations Console, Org Settings & Members/Invites/Google Policy, Bilingual TH/EN i18n)

---

## Functional Design Questions (กรุณาเติมตัวอักษรคำตอบหลัง `[Answer]:` ทั้ง 2 ข้อ)

### Question 1: กฎป้องกันการถอด Org Admin คนสุดท้าย และการนำสมาชิกออกจากองค์กร
เมื่อ Org Admin ลดระดับสิทธิ์หรือถอดถอนสมาชิกออกจากองค์กร ควรใช้กฎใด?

A) **ห้ามลดสิทธิ์/ถอดถอน Org Admin คนสุดท้ายที่ยัง Active ในองค์กร (แนะนำ)**: ต้องมี `ORG_ADMIN` สถานะ `ACTIVE` อย่างน้อย 1 คนในองค์กรเสมอ และเมื่อนำสมาชิกออกจากองค์กร ให้ลบสิทธิ์ใน `team_members` / `project_members` ขององค์กรนั้นออกด้วยโดยยังคงบัญชี `users` ไว้ (หากผู้นั้นสังกัดองค์กรอื่นอยู่)

B) **อนุญาตให้ลดสิทธิ์/ถอดถอนได้ทุกกรณี** (หากไม่มี Org Admin เหลือ ให้ Platform Super Admin เข้ามาแต่งตั้งใหม่เอง)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

### Question 2: ขอบเขตความไม่ซ้ำของรหัสโปรเจกต์ (`project_key`) และชื่อบทบาทที่สร้างเอง (`roles.name`)
ในระบบหลายองค์กร รหัสโปรเจกต์ (เช่น `WEB`, `APP`) และชื่อ Custom Role (เช่น `QA Lead`) ควรไม่ซ้ำกันในระดับใด?

A) **Unique รายองค์กร (`(organization_id, project_key)` และ `(organization_id, role_name)` — แนะนำ)**: แต่ละองค์กรสามารถตั้งรหัสโปรเจกต์ `WEB` หรือสร้าง Custom Role ชื่อเดียวกันได้อิสระโดยไม่ชนกับองค์กรอื่น (ส่วน `organizations.slug` และ `users.email` ยังคง Unique ระดับแพลตฟอร์ม)

B) **Unique ระดับทั้งแพลตฟอร์ม**: ห้ามตั้งรหัสโปรเจกต์หรือชื่อ Custom Role ซ้ำกันแม้จะอยู่คนละองค์กร

C) Other (please describe after [Answer]: tag below)

[Answer]: A
