# ข้อกำหนดเชิงคุณภาพ — Unit 1: `unit-1-shared-foundation` (NFR Requirements)

เอกสารนี้กำหนดตัวเลขเป้าหมายและข้อกำหนด NFR ของ **Unit 1 (`unit-1-shared-foundation`)** ซึ่งเป็นรากฐานมาตรฐานร่วมของทั้ง Monorepo (ครอบคลุม `SECURITY-01..15`, `PBT-08..09` และ `RESILIENCY-01..15`)

---

## 1. ประสิทธิภาพและความสามารถในการรองรับโหลด (Performance & Scalability)

| ด้าน | เป้าหมายที่กำหนด | แนวทางรองรับใน Unit 1 |
|---|---|---|
| **ความซับซ้อนการย้ายการ์ด** | $O(1)$ Database Write (1 แถว/ครั้ง) | `LexoRankEngine` (Base-62, Open Bounds Step-down) + `COLLATE "C"` |
| **ความเร็ว Pure Engines** | `rankBetween` < 0.1 ms, `calculateCrossProjectOverlap` (500 tasks) < 10 ms | อัลกอริทึม Pure TypeScript ใน `packages/shared` ไม่มี I/O |
| **ความเร็ว Database Query** | Board Snapshot p95 < 50 ms (DB), Capacity Sum p95 < 20 ms | 4 Specialized Indexes (`idx_work_items_board_render`, `idx_work_items_capacity_leaf`, `uq_work_items_column_rank_active`, `idx_work_items_my_work_overlap`) |
| **ผู้ใช้งานพร้อมกัน** | 10–100 concurrent users (Self-hosted Docker Compose), ขยาย Stateless ได้ถึง 500+ users เมื่อขึ้น Single-Region Multi-Zone | Bounded `pg` Connection Pool (`max: 20`), Stateless Fastify Core |
| **Request Payload Limit** | สูงสุด 1 MB ต่อ JSON Request | Fastify `bodyLimit: 1_048_576` (`SECURITY-05`) |

---

## 2. ความพร้อมใช้งานและความทนทาน (Availability & Resiliency — `RESILIENCY-01..15`)
- **SLA / RPO / RTO (`RESILIENCY-02`)**: SLA เป้าหมาย 99.5% (Self-hosted) → 99.9% (Cloud Single-Region Multi-Zone); RPO ≤ 1 ชม. (Automated Encrypted PostgreSQL Backup), RTO ≤ 1 ชม. (Version-pinned Docker Redeploy + Restore)
- **Health Checks (`RESILIENCY-06`)**:
  - `GET /healthz` (Shallow Liveness): ตอบ `200 OK` ทันทีเมื่อ Process ทำงานปกติ (ไม่ต้องล็อกอิน)
  - `GET /readyz` (Deep Readiness): ตรวจสอบ `SELECT 1` กับ PostgreSQL ภายใน Timeout 2,000 ms (คืน `503` หาก DB ไม่พร้อม)
- **Observability & Metrics (`RESILIENCY-05`, `RESILIENCY-07`)**:
  - `GET /metrics` (Prometheus text format บน Internal Network เท่านั้น): HTTP request duration histogram, error rate, DB pool active/waiting connections, WS active connections, LexoRank rebalance duration/errors
  - **Optional Monitoring Profile**: รองรับ `--profile monitoring` เปิด Stack **Prometheus + Grafana + Loki + Promtail** พร้อม Dashboard และ Alarm Rules
- **Dependency Isolation (`RESILIENCY-10`)**:
  - ตั้งค่า `statement_timeout = 5000ms` และ `connectionTimeoutMillis = 3000ms` บน `pg` Pool เสมอ (ห้ามรอไม่จำกัดเวลา)
  - Graceful Shutdown (`SIGTERM`/`SIGINT`): ปิดรับ Request ใหม่ รอ In-flight จบ ปิด WS และคืน `pg` Pool อย่างสะอาด

---

## 3. ความปลอดภัยพื้นฐาน (Security Baseline — `SECURITY-01..15`)
- **`SECURITY-01` (Encryption)**: บังคับ PostgreSQL TLS 1.2+ (`sslmode=require` / `verify-full`) ใน `docker-compose.yml` Production พร้อมสคริปต์สร้าง Internal CA/Cert อัตโนมัติ (และแยก `docker-compose.dev.yml` สำหรับ Local Dev); เข้ารหัสไฟล์ Backup ด้วย AES-256 / `age`
- **`SECURITY-03` (Structured Logging & Redaction)**: Pino JSON Logger บันทึก `timestamp`, `correlationId`, `level`, `msg` พร้อม Redact `req.headers.authorization`, `req.headers.cookie`, `*.password`, `*.passwordHash`, `*.totpCode`, `*.mfaSecret`, `*.token`
- **`SECURITY-04` (HTTP Security Headers)**: Fastify `@fastify/helmet` + Reverse Proxy บังคับ `CSP`, `HSTS (max-age=31536000; includeSubDomains)`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`
- **`SECURITY-05` (Input Validation & Parameterized SQL)**: Zod Schema Validation ทุก Endpoint + Drizzle Parameterized Queries เท่านั้น + XSS Sanitization
- **`SECURITY-06` (Least Privilege)**: แยก DB Runtime Role (`boardsync_app`: SELECT/INSERT/UPDATE เฉพาะตารางธุรกิจ และ INSERT-ONLY บน `audit_logs`, `work_item_history`) ออกจาก Migration Role (`boardsync_migrator`)
- **`SECURITY-09` & `SECURITY-10` (Hardening & Supply Chain)**: ไม่มี Default Credentials, ล็อกเวอร์ชัน Dependency ใน `pnpm-lock.yaml`, ห้ามใช้ `:latest` ใน Dockerfile, สแกนช่องโหว่ + สร้าง SBOM ใน CI
- **`SECURITY-13`, `SECURITY-14`, `SECURITY-15` (Integrity, Alerting & Fail-Safe)**: Append-only `audit_logs` และ `work_item_history` (เก็บ ≥ 90 วัน), Global Fastify Error Handler คืนข้อความทั่วไปโดย Fail Closed เสมอ

---

## 4. คุณภาพโค้ดและการทดสอบเชิงคุณสมบัติ (`PBT-01`..`PBT-10`)
- **Framework (`PBT-09`)**: `fast-check` + `Vitest` (รายละเอียดใน `tech-stack-decisions.md`)
- **Iterations & Seed Reproducibility (`PBT-08`)**:
  - Local Dev: `numRuns: 100` ต่อ Property
  - GitHub Actions CI: `numRuns: 250` ต่อ Property พร้อมตั้งค่า `verbose: true` และบันทึกค่า `seed` ทุกครั้งที่รัน/ล้มเหลวเพื่อทำซ้ำได้ทันที (ห้ามปิด Shrinking)
- **Complementary Testing (`PBT-10`)**: ทุกโมดูลใน `packages/shared` ต้องมีทั้ง `*.test.ts` (Example-based tests) และ `*.pbt.test.ts` (Property-based tests) แยกไฟล์ชัดเจน
- **Type Safety & Lint**: TypeScript `strict: true`, `noUncheckedIndexedAccess: true`, ESLint + Prettier ตรวจสอบอัตโนมัติใน CI
