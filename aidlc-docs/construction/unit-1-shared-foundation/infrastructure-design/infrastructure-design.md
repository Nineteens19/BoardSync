# การออกแบบโครงสร้างพื้นฐาน — Unit 1: `unit-1-shared-foundation` (Infrastructure Design)

เอกสารนี้ลงรายละเอียดโครงสร้างพื้นฐานสำหรับ **Unit 1 (`unit-1-shared-foundation`)** ได้แก่ PostgreSQL 16 TLS, Dual DB Roles, Automated Encrypted Backup/Restore Pipeline, Resource Limits และ Secret Management

---

## 1. การตั้งค่า PostgreSQL 16 และ TLS (`SECURITY-01`, `SECURITY-06`)
- **TLS 1.2+ ใน Production Compose**:
  - สคริปต์ `infra/certs/generate-pg-certs.sh` สร้าง Internal CA + Server Certificate (`server.crt`, `server.key` สิทธิ์ `0600`) สำหรับ PostgreSQL
  - ตั้งค่า `postgresql.conf`: `ssl = on`, `ssl_min_protocol_version = 'TLSv1.2'`, `max_connections = 100`, `shared_buffers = 256MB`, `log_min_duration_statement = 500`
  - ตั้งค่า `pg_hba.conf`: บังคับ `hostssl all all 0.0.0.0/0 scram-sha-256` ในโหมด Production (ปฏิเสธการเชื่อมต่อที่ไม่ได้เข้ารหัส)
- **Dual Database Roles (`SECURITY-06`, `SECURITY-14`)**:
  - Init Script (`infra/postgres/init-roles.sql`) สร้าง 2 Role:
    - `boardsync_migrator`: เจ้าของ Schema ใช้เฉพาะขั้นตอน `pnpm db:migrate`
    - `boardsync_app`: ใช้รัน `api` และ `worker` — ได้สิทธิ์ `SELECT, INSERT, UPDATE, DELETE` เฉพาะตารางธุรกิจที่จำเป็น และ **`SELECT, INSERT` เท่านั้น** บน `audit_logs` และ `work_item_history` (`REVOKE UPDATE, DELETE`)

---

## 2. Automated Encrypted Backup & Restore Pipeline (`RESILIENCY-02`, `11`, `12`)
- **Backup Script (`infra/backup/backup-postgres.sh`)**:
  1. รัน `pg_dump --format=custom` ผ่าน TLS ไปยังไฟล์ชั่วคราว
  2. เข้ารหัสไฟล์ด้วย **OpenSSL AES-256-CBC + PBKDF2** (ใช้ Key จาก Env `BACKUP_ENCRYPTION_KEY`) ได้ไฟล์ `boardsync_YYYYMMDD_HHMMSS.dump.enc` พร้อมสร้างไฟล์ Checksum `.sha256`
  3. เก็บลง Host Volume `./backups/hourly/` (Retention: **24 ชุดล่าสุด** คุม RPO ≤ 1 ชม.) และคัดลอกเข้า `./backups/daily/` (Retention: **30 วัน**)
  4. **Optional Off-Site Sync Hook**: หากตั้งค่า `BACKUP_OFFSITE_CMD` (เช่น `rclone copy ...` หรือ `aws s3 cp ...`) จะซิงค์ไฟล์เข้ารหัสออกนอกเครื่องอัตโนมัติ
  5. หาก Backup ล้มเหลว จะยิงแจ้งเตือนไปยัง `ALERT_WEBHOOK_URL` ทันที (`RESILIENCY-07`)
- **Restore & Verification Script (`infra/backup/restore-postgres.sh`)**:
  - ตรวจ `.sha256` Checksum → ถอดรหัสด้วย `BACKUP_ENCRYPTION_KEY` → กู้คืนด้วย `pg_restore --clean --if-exists` → รัน Smoke Query ตรวจจำนวนแถวและ `COLLATE "C"` ordering

---

## 3. การจัดการความลับและ Resource Limits (`SECURITY-09`, `SECURITY-12`, `RESILIENCY-09`)
- **Zero Hardcoded Secrets**: ค่าทั้งหมดโหลดจาก `.env` (นอก Git — ใส่ใน `.gitignore` และมีเฉพาะ `.env.example` ที่เป็น Placeholder) ได้แก่ `POSTGRES_MIGRATOR_PASSWORD`, `POSTGRES_APP_PASSWORD`, `SESSION_SECRET` (≥ 32 bytes random), `MFA_ENCRYPTION_KEY` (32 bytes hex), `BACKUP_ENCRYPTION_KEY`, `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` (ใช้ครั้งเดียวตอน Bootstrap แล้วลบทิ้ง)
- **Container Resource Limits & Hardening**:
  - รันทุก App Container ด้วย Non-root user (`USER boardsync`), `read_only: true` (ยกเว้น `/tmp`), `cap_drop: [ALL]`
  - จำกัด CPU/Memory ต่อ Container (`api`: 1 CPU / 512 MB, `worker`: 0.5 CPU / 256 MB, `postgres`: 2 CPU / 1 GB, `proxy`: 0.5 CPU / 128 MB)
  - Docker Logging: `json-file` driver พร้อม `max-size: "20m"`, `max-file: "10"` ป้องกันดิสก์เต็ม
