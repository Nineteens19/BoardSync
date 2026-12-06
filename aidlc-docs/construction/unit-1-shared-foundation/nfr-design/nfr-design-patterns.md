# รูปแบบการออกแบบเชิงคุณภาพ — Unit 1: `unit-1-shared-foundation` (NFR Design Patterns)

เอกสารนี้นำข้อกำหนดด้านความปลอดภัย ความทนทาน ประสิทธิภาพ และความน่าเชื่อถือมาออกแบบเป็น **Design Patterns** มาตรฐานที่ใช้ร่วมกันทั้งระบบ BoardSync

---

## 1. Security Patterns (`SECURITY-01`..`SECURITY-15`)

### 1.1 Deny-by-Default Guard & Fail-Closed Pipeline (`SECURITY-08`, `SECURITY-11`, `SECURITY-15`)
ทุก Request ที่เข้าสู่ Fastify ต้องผ่านลำดับ Middleware ต่อไปนี้โดยไม่มีข้อยกเว้น (ยกเว้น Public Allowlist: `GET /healthz`, `GET /readyz`, `POST /api/v1/auth/login`, `POST /api/v1/auth/mfa/verify`):
1. **Correlation ID Hook**: สร้างหรือรับ `X-Request-Id` (UUID) ผูกกับ Async Request Context และส่งกลับใน Response Header
2. **HTTP Security Headers (`@fastify/helmet`)**: บังคับ `CSP` (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss: https:`), `HSTS (max-age=31536000; includeSubDomains)`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` (`SECURITY-04`)
3. **Strict CORS Allowlist**: อนุญาตเฉพาะ `CORS_ALLOWED_ORIGINS` พร้อม `credentials: true` (ห้ามใช้ `*` โดยเด็ดขาด)
4. **Rate Limiter**: จำกัด `/auth/login` และ `/auth/mfa/verify` ไม่เกิน **10 req/นาที/IP** และ API ทั่วไปไม่เกิน **120 req/นาที/IP** (`SECURITY-11`)
5. **Server-Side Session Guard**: ตรวจสอบ Cookie (`Secure`, `HttpOnly`, `SameSite=Lax`) เทียบกับ Hash ใน `user_sessions` ฝั่งฐานข้อมูลว่ายังไม่หมดอายุ ไม่ถูก Revoke และผ่าน MFA แล้ว (สำหรับบัญชีที่เปิด/บังคับ MFA)
6. **Zod Input Validation + Sanitization**: ตรวจ Params, Query และ Body (จำกัด 1 MB) และ Sanitize ช่องข้อความอิสระป้องกัน XSS (`SECURITY-05`)
7. **Object-Level RBAC Guard**: โหลด `EffectivePolicy` ของผู้ใช้ใน Project/Team เป้าหมาย ตรวจ Action Permission และ Visibility Scope หากเกิด Error ใดๆ ในขั้นตอนตรวจสิทธิ์ให้ **Fail Closed (`403` / `500`)** เสมอ (`SECURITY-15`)

### 1.2 Brute-Force Lockout Pattern (`SECURITY-12`)
- เก็บตัวนับ `failed_login_attempts` และ `locked_until` บนตาราง `users` ใน PostgreSQL เพื่อทำงานสอดคล้องกันข้ามทุก API Instance
- เมื่อกรอกรหัสผ่านหรือ TOTP MFA ผิดติดกัน **5 ครั้ง**: ตั้ง `locked_until = NOW() + INTERVAL '15 minutes'`, บันทึก `audit_logs` ระดับ `ALERT` (`AUTH_ACCOUNT_LOCKED`) และส่งแจ้งเตือนผ่าน Alert Router
- รีเซ็ต `failed_login_attempts = 0` เมื่อยืนยันตัวตนสำเร็จ
- ป้องกัน User Enumeration: ส่งข้อความทั่วไปเหมือนกันทั้งกรณีไม่พบอีเมลและรหัสผ่านผิด และคงเวลาตอบสนองใกล้เคียงกัน

### 1.3 Dual Database Role & Append-Only Audit Trail Pattern (`SECURITY-06`, `SECURITY-13`, `SECURITY-14`)
- แยก Database User ออกเป็น 2 บทบาทตั้งแต่ระดับ SQL Migration:
  - `boardsync_migrator`: ใช้เฉพาะตอนรัน Drizzle SQL Migrations (DDL)
  - `boardsync_app`: ใช้รัน `api` และ `worker` — มีสิทธิ์ `SELECT, INSERT, UPDATE` เฉพาะตารางธุรกิจ และมีสิทธิ์ **`SELECT, INSERT` เท่านั้น (`REVOKE UPDATE, DELETE`)** บน `audit_logs` และ `work_item_history` เพื่อรับประกันความไม่สามารถแก้ไข/ลบประวัติของตัวเองได้
- กำหนดนโยบายเก็บรักษา `audit_logs` และ JSON Log Archive ขั้นต่ำ **90 วัน**

### 1.4 Structured Logging & Secret Redaction Pattern (`SECURITY-03`)
- ใช้ Pino JSON Logger กำหนด `redact.paths`:
  `['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', '*.password', '*.currentPassword', '*.newPassword', '*.passwordHash', '*.totpCode', '*.mfaSecret', '*.token', '*.recoveryCodes']`
- Global Fastify Error Handler (`SECURITY-15`): จับ Unhandled Error ทุกชนิด บันทึก Stack Trace ภายในด้วย `req.log.error` พร้อม `correlationId` แต่ตอบกลับ Client ด้วยรหัสข้อผิดพลาดมาตรฐานเท่านั้น (ห้ามส่ง Stack Trace หรือ SQL Error)

### 1.5 Security & Operational Alerting Pattern (`SECURITY-14`, `RESILIENCY-05`)
- **Alert Router**: เมื่อเกิด Event ระดับ `ALERT` (`AUTH_ACCOUNT_LOCKED`, `AUTHZ_DENIED_BURST`, `ROLE_PERMISSION_CHANGED`, `PRIVILEGE_ESCALATION_ATTEMPT`, `BACKUP_FAILED`, `REBALANCER_FAILED`) ระบบจะบันทึกใน `audit_logs` พร้อมส่ง Async HTTP Webhook ไปยัง `ALERT_WEBHOOK_URL` (รองรับ Slack / Discord / MS Teams / Custom Webhook พร้อม Timeout 3 วินาที และไม่ทำให้ Request หลักล้มเหลวหาก Webhook ล่ม)
- **Prometheus Alert Rules** (ใช้งานใน `--profile monitoring`): แจ้งเตือนเมื่อ API 5xx rate > 2%, DB Pool saturation > 80%, `/readyz` down > 30s, หรือ Auth Failure burst ผิดปกติ

---

## 2. Resiliency & Performance Patterns (`RESILIENCY-01`..`RESILIENCY-15`)

### 2.1 Bounded Connection Pool, Explicit Timeouts & Graceful Shutdown (`RESILIENCY-10`)
- `pg.Pool`: `max = 20`, `idleTimeoutMillis = 30000`, `connectionTimeoutMillis = 3000`, `statement_timeout = 5000` (ทุก Query มีขอบเขตเวลาชัดเจน)
- WebSocket Heartbeat: Ping/Pong ทุก 30 วินาที ปิดการเชื่อมต่อที่ค้าง (Zombie Sockets) ภายใน 60 วินาที
- Graceful Shutdown (`SIGTERM`/`SIGINT`): ปิดรับ HTTP/WS ใหม่ → รอ In-flight Requests ≤ 10s → ปิด `PgNotifyEventBus` → `pool.end()`

### 2.2 Optimistic Locking + Collision Retry Pattern (`US-17`, `US-20`)
- ใช้ Conditional Update `WHERE id = $1 AND version = $2` (ไม่ล็อกแถวนาน)
- หากชน Unique Constraint `uq_work_items_column_rank_active` (PostgreSQL error `23505`): ทำ Bounded Retry สูงสุด 3 รอบ (อ่านเพื่อนบ้านล่าสุด + คำนวณ `rankBetween` ใหม่พร้อม Entropy) หากพบ `DuplicateRankError` สั่ง Rebalance คอลัมน์แล้วลองใหม่

### 2.3 Single-Leader Worker Pattern (PostgreSQL Advisory Lock)
- ทุก Job ใน Dedicated Worker Container (`LexoRankRebalancerJob`, `BurndownSnapshotJob`, `SessionInviteCleanupJob`) ขอ `pg_try_advisory_lock(jobKey)` ก่อนทำงานเสมอ เพื่อป้องกันการทำงานซ้ำซ้อนเมื่อขยาย Worker หรือ Restart Container

### 2.4 Graceful Degradation Pattern (`RESILIENCY-10`)
- หาก WebSocket ขาดหาย: Frontend แสดงแถบแจ้งเตือน `Reconnecting...` โดยยังอนุญาตให้อ่านข้อมูลใน Local State และส่ง Mutation ผ่าน HTTP REST API ได้ตามปกติ เมื่อ WebSocket กลับมาจะรัน 4-Step Replay Queue + Full Board Snapshot เพื่อซิงค์สถานะกลับให้สมบูรณ์ 100%

---

## 3. กระบวนการรับมือเหตุขัดข้องและ COE (`RESILIENCY-15` — Option B)

แนวทาง **Lightweight Incident Response & Correction of Errors (COE)** สำหรับทีม:
1. **Detection & Triage**: รับแจ้งเตือนจาก `ALERT_WEBHOOK_URL` / Grafana Alert / `/readyz` Failure → ระบุ Severity (`SEV-1`: ระบบล่มหรือข้อมูลรั่ว, `SEV-2`: ฟีเจอร์หลัก/WS ขัดข้อง, `SEV-3`: Worker/Backup ล้มเหลว)
2. **Containment & Mitigation**:
   - หากเกิดหลัง Deploy → ทำ **Version-pinned Docker Image Rollback** (`RESILIENCY-04`) ทันที
   - หากเกิดเหตุ Security (บัญชีรั่วไหล) → Revoke All Sessions ของบัญชีที่ได้รับผลกระทบและตรวจ `audit_logs`
   - หากฐานข้อมูลเสียหาย → กู้คืนจาก Encrypted PostgreSQL Backup ล่าสุด (เป้าหมาย RTO/RPO ≤ 1 ชม.)
3. **Recovery Verification**: ตรวจ `/healthz`, `/readyz`, Login/MFA, Board Snapshot, และ WebSocket Sync ให้ผ่านครบ
4. **COE / Post-Mortem (ภายใน 3 วันทำการสำหรับ SEV-1/2)**: บันทึกเอกสารสั้น 5 หัวข้อ (Timeline, Root Cause แบบ 5-Whys, What Worked/Didn't Work, Corrective Action Items พร้อมเจ้าของและกำหนดเสร็จ, และ Regression/PBT Test ที่เพิ่ม)

---

## 4. สถานการณ์ทดสอบความทนทาน (`RESILIENCY-14` — สอดคล้องกับกระบวนการ DR Testing ที่มีอยู่ขององค์กร)

ชุด Test Scenarios มาตรฐานสำหรับนำไปประกอบในกระบวนการ DR Testing / Game Day ที่มีอยู่ขององค์กร (สามารถระบุชื่อกระบวนการ/เครื่องมืออ้างอิงขององค์กรเพิ่มเติมได้):
1. **Scenario DR-01 (PostgreSQL Backup & Restore Drill)**: กู้คืนไฟล์ Encrypted Backup ล่าสุดลง Database Instance สำรอง ตรวจสอบ Integrity ของ `work_items`, `rank_code` ordering (`COLLATE "C"`), `audit_logs` และวัดเวลาจริงให้ผ่านเกณฑ์ **RTO ≤ 1 ชม. / RPO ≤ 1 ชม.**
2. **Scenario DR-02 (API Container Crash & Version Rollback)**: จำลอง Container Crash / Bad Release และทดสอบย้อนกลับด้วย Version-pinned Docker Tag เพื่อยืนยันว่า `/readyz` กลับมา Healthy และไม่มี Session/Data Corruption
3. **Scenario DR-03 (WebSocket Network Partition & Replay)**: ตัดการเชื่อมต่อ WebSocket ระหว่างที่มีการย้ายการ์ด 20 ครั้ง จากนั้นเชื่อมต่อใหม่เพื่อยืนยันว่า 4-Step Replay Queue กู้คืนลำดับการ์ดตรงกับฐานข้อมูล 100%
4. **Scenario DR-04 (Worker Lock & Rebalance Recovery)**: จำลองการรัน Worker พร้อมกัน 2 Instance เพื่อยืนยันว่า PG Advisory Lock ป้องกันการทำงานซ้ำ และทดสอบ Rebalance คอลัมน์ที่มี `minorLength > 24`
