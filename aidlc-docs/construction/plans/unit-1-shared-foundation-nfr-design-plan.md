# แผนการออกแบบเชิงคุณภาพและรูปแบบสถาปัตยกรรม — Unit 1: `unit-1-shared-foundation` (NFR Design Plan)

เอกสารนี้กำหนดขั้นตอนการนำข้อกำหนด NFR (Security Baseline, Resiliency Baseline, Performance และ PBT) มาออกแบบเป็น **Design Patterns และ Logical Components** รวมถึงเก็บการตัดสินใจบังคับตามกฎ **`RESILIENCY-14`** กรุณาตอบคำถาม 3 ข้อด้านล่างหลังแท็ก `[Answer]:` ครับ

---

## 1. รายการตรวจสอบขั้นตอนการดำเนินการ (Execution Checklist)

- [x] **Step 1**: วิเคราะห์คำตอบทั้ง 3 ข้อ (รวม `RESILIENCY-14` Resiliency Testing Approach) และยืนยันรูปแบบการออกแบบ
- [x] **Step 2**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/nfr-design/nfr-design-patterns.md` ระบุรูปแบบการออกแบบเชิงลึก ได้แก่ Security Guard & Fail-Closed Pipeline, Append-Only Audit & Redaction Pattern, Optimistic Locking + Retry Pattern, Bounded Pool & Timeout Isolation, Rate Limit & Brute-Force Pattern, Alerting & Lightweight IR/COE Process (`RESILIENCY-15`) และ DR/Resiliency Test Scenarios (`RESILIENCY-14`)
- [x] **Step 3**: สร้าง `aidlc-docs/construction/unit-1-shared-foundation/nfr-design/logical-components.md` ระบุ Logical Components ด้าน NFR (Reverse Proxy TLS/Headers, Fastify Security Plugin Chain, PostgreSQL Dual-Role & Advisory Lock, PgNotify Event Bus, Observability Collector/Alert Router และ Encrypted Backup Pipeline)
- [x] **Step 4**: ตรวจสอบความสอดคล้องกับ Extensions (`SECURITY-01..15`, `RESILIENCY-01..15`, `PBT`) และนำเสนอขออนุมัติก่อนเข้าสู่ขั้น Infrastructure Design

---

## 2. คำถามเพื่อยืนยันรูปแบบ NFR Design (NFR Design Questions)

กรุณาใส่ตัวอักษรคำตอบหลังแท็ก `[Answer]:` ให้ครบทั้ง 3 ข้อครับ

### Question 1: แนวทางการทดสอบความทนทานและการกู้คืนระบบ (`RESILIENCY-14` — บังคับถามตาม Resiliency Baseline)
ต้องการตรวจสอบและทดสอบกลไกความทนทาน (เช่น การ Restore Backup, WebSocket Reconnect Replay, Database Failover/Restart) ด้วยแนวทางใด?

A) ใช้กระบวนการ DR Testing / Game Day / Chaos Engineering ที่มีอยู่แล้วขององค์กร (โปรดระบุอ้างอิงหลังแท็ก `[Answer]:`)

B) **ยังไม่มีกระบวนการเดิม — ให้ AI-DLC เสนอแผน DR Test Scenarios และตารางทดสอบการ Restore/Fault-Injection แบบกระชับสำหรับทีม (แนะนำ)**: เช่น ทดสอบกู้คืน PostgreSQL Backup รายเดือน และทดสอบจำลอง DB/WS Restart ใน Staging

C) **Defer ไปปฏิบัติจริงในระยะ Operations**: บันทึก Test Scenarios ไว้ในเอกสารออกแบบตอนนี้ เพื่อรอทดสอบเมื่อเข้าสู่ระยะ Operations

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 2: นโยบาย Brute-Force Lockout และ API Rate Limiting (`SECURITY-11`, `SECURITY-12`)
ต้องการใช้กลไกป้องกันการสุ่มรหัสผ่านและยิง API ถี่เกินกำหนดแบบใดเป็นค่าเริ่มต้น?

A) **Account Lockout 15 นาทีหลังผิด 5 ครั้ง + Rate Limit ราย IP (แนะนำ)**: ล็อกบัญชีชั่วคราว 15 นาที (เก็บตัวนับใน PostgreSQL เพื่อทำงานตรงกันทุก Instance) เมื่อกรอกรหัสผ่าน/MFA ผิด 5 ครั้งติดกัน ร่วมกับ Rate Limit `/auth/login` สูงสุด 10 ครั้ง/นาที และ API ทั่วไป 120 ครั้ง/นาที

B) **Progressive Exponential Delay**: เพิ่มเวลารอทวีคูณ (1s → 2s → 4s → 8s → 16s) แทนการล็อกบัญชี 15 นาที

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

### Question 3: ช่องทางแจ้งเตือนเหตุการณ์ความปลอดภัยและระบบขัดข้อง (`SECURITY-14`, `RESILIENCY-05`)
เมื่อตรวจพบเหตุการณ์สำคัญ (เช่น ล็อกอินผิดซ้ำๆ, สิทธิ์ถูกปฏิเสธผิดปกติ, การแก้ไข Role/สิทธิ์, หรือ Backup ล้มเหลว) ต้องการให้แจ้งเตือนผ่านช่องทางใด?

A) **Audit Log Alert + Webhook Notification (`ALERT_WEBHOOK_URL`) + Prometheus Alert Rules (แนะนำ)**: บันทึกใน `audit_logs` (Severity=`ALERT`), ส่ง Webhook แจ้งเตือนได้ทันที (รองรับ Slack / Discord / LINE Notify-compatible / MS Teams ผ่าน Env Var) และมี Prometheus Alert Rules พร้อมใช้เมื่อเปิด `--profile monitoring`

B) **บันทึกเฉพาะใน `audit_logs` และแสดงป้ายเตือนบนหน้า Admin Dashboard ภายในระบบเท่านั้น** (ไม่ส่งออกภายนอก)

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
