# คู่มือการทดสอบ Integration Tests (`integration-test-instructions.md`)

## 1. วัตถุประสงค์
ตรวจสอบการทำงานร่วมกันระหว่าง 4 Units ของระบบ BoardSync ได้แก่ Auth/MFA + Custom RBAC (Unit 2) → Work Items + LexoRank 2D Board + WebSocket Real-Time + Dedicated Worker (Unit 3) → Sprint Capacity + Cross-Project Overlap Privacy + Analytics (Unit 4) บนฐานข้อมูล PostgreSQL 16 (`COLLATE "C"`)

---

## 2. สถานการณ์ทดสอบหลัก (Key Integration Scenarios)

### Scenario 1: Auth + Mandatory Admin MFA + Bootstrap CLI → Custom RBAC (`Unit 2`)
- **Setup**: รัน PostgreSQL 16 (`docker compose -f docker-compose.dev.yml up -d`), รัน `corepack pnpm db:migrate`, และสร้าง Admin คนแรกด้วย `corepack pnpm db:bootstrap-admin`
- **Steps**: Login → Enroll TOTP MFA → Verify MFA → สร้าง Custom Role (`OWN_ONLY` + `work_item.create_task`) → สร้าง Team/Project → ส่งคำเชิญเข้า Project → สมาชิกกด `ACCEPTED`
- **Expected**: สิทธิ์การมองเห็นแยกอิสระจาก Action Permissions และคำเชิญที่ไม่ใช่สิทธิ์ของตน/Escalation ถูกบล็อกด้วย `403 PRIVILEGE_ESCALATION_DENIED`

### Scenario 2: Must-Link Hierarchy → O(1) LexoRank Board Move → Permission-Filtered WS (`Unit 2 → Unit 3`)
- **Steps**: สร้าง `STORY` → แตก `TASK` ลูก (และทดสอบสร้าง `TASK` ไร้ Parent ต้องได้ `400 MUST_LINK_REQUIRED`) → เปิด WebSocket `WSS /ws/v1/boards/:projectId` 2 เครื่อง (`OWN_ONLY` vs `TEAM_ONLY`) → ลากการ์ดไปคอลัมน์ `CLOSED`
- **Expected**: `state` เปลี่ยนเป็น `CLOSED` และ `remaining_work = 0` อัตโนมัติ, `version` เพิ่ม +1, เครื่อง `TEAM_ONLY` ได้รับ `ITEM_UPSERTED` ทันที ส่วนเครื่อง `OWN_ONLY` ที่ไม่ใช่เจ้าของงาน **ไม่ได้รับ Event ใดๆ**

### Scenario 3: Atomic Story+Tasks Move + Cross-Project Overlap Privacy Masking (`Unit 3 → Unit 4`)
- **Steps**: สร้าง 2 โปรเจกต์ (PM สังกัดเฉพาะโปรเจกต์ A, Member สังกัดทั้ง A และ B) → มอบหมาย Task ที่มีช่วงวันทับซ้อนกันเกิน `8h/day` → PM เรียก `GET /api/v1/users/:memberId/overlap-timeline` และ `GET /api/v1/sprints/:id/capacity`
- **Expected**: PM เห็น `External Busy` badge และจำนวนชั่วโมง/วัน Overload ถูกต้อง แต่ไม่มีชื่อโปรเจกต์ B หรือชื่องานในโปรเจกต์ B หลุดออกมาใน JSON Response

---

## 3. การรัน Integration Test Environment
```bash
# 1. สตาร์ต PostgreSQL 16.8 Local Dev
docker compose -f docker-compose.dev.yml up -d

# 2. รัน SQL Migration (COLLATE "C" + 4 Specialized Indexes)
corepack pnpm db:migrate

# 3. รันชุดทดสอบ Fastify Inject + Integration Suite
corepack pnpm test:unit

# 4. ปิดและล้าง Environment หลังทดสอบ
docker compose -f docker-compose.dev.yml down -v
```


---

## v2.0 Multi-Tenant & Google OAuth Integration Scenarios
- **Scenario 5 (Migration & Default Organization Backfill)**: รัน `docker compose run --rm api node apps/api/dist/db/migrate.js` → ตรวจสอบว่า `0002` และ `0003` ถูกบันทึกใน `schema_migrations`, มี `Default Organization` (`slug='default'`), ผู้ใช้เดิมถูก backfill ใน `organization_members` และ Admin เดิมได้ `is_platform_admin = true`
- **Scenario 6 (Provider Discovery & Conditional UI)**: `curl -fsS http://localhost:8080/api/v1/auth/providers` คืน `{"googleEnabled":false}` เมื่อยังไม่ตั้งค่า Google Credentials และ `{"googleEnabled":true}` เมื่อตั้งค่าครบทั้ง 3 ตัวแปร
- **Scenario 7 (2-Tier Tenant Isolation)**: สร้างองค์กรใหม่จาก `/platform/organizations`, สลับองค์กรผ่าน Sidebar Organization Switcher (`data-testid="org-switcher-button"`), ยืนยันว่าโปรเจกต์/ทีม/งานของอีกองค์กรไม่ปะปนกันและเรียกข้ามองค์กรได้ `403 FORBIDDEN` พร้อม Audit Event `CROSS_TENANT_ACCESS_DENIED`
