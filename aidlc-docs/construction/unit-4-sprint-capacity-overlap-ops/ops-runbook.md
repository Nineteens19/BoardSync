# คู่มือปฏิบัติการ, กู้คืนระบบ และ IR/COE Runbook — BoardSync (`RESILIENCY-10`..`15`)

## 1. การเริ่มต้นระบบ Production (4 Core Containers + Optional Monitoring)
1. สร้าง PostgreSQL TLS certificates:
   ```bash
   ./infra/certs/generate-pg-certs.sh
   ```
2. คัดลอก `.env.example` เป็น `.env` และกำหนดค่า Secret จริงทั้งหมด (`chmod 600 .env`) — ห้ามใช้ค่า Default
3. รัน 4 Core Containers (`web`, `api`, `worker`, `postgres`):
   ```bash
   docker compose up -d --build
   ```
4. รัน Database Migration และ Bootstrap Admin คนแรก:
   ```bash
   docker compose exec api node apps/api/dist/db/migrate.js
   ```
5. (ทางเลือก) เปิด Monitoring Stack (Prometheus + Grafana + Loki + Promtail):
   ```bash
   docker compose --profile monitoring up -d
   ```

---

## 2. Version-Pinned Rollback Procedure (`RESILIENCY-12`)
1. ตรวจ Version Tag ก่อนหน้า (`git tag --sort=-v:refname`)
2. ระบุ `APP_VERSION=<previous_version>` ใน `.env` แล้วสลับ Image ทันที:
   ```bash
   APP_VERSION=0.3.0 docker compose up -d --no-build api worker web
   ```
3. ตรวจสุขภาพที่ `GET /healthz` และ `GET /readyz` (ต้องตอบ `200 OK` ภายใน 30 วินาที)

---

## 3. การสำรองและกู้คืนข้อมูลเข้ารหัส AES-256 (RPO/RTO ≤ 1 ชั่วโมง — `RESILIENCY-04`)
- **Backup รายชั่วโมง (Cron)**:
  ```bash
  0 * * * * BACKUP_ENCRYPTION_KEY=... PGHOST=... PGUSER=... PGDATABASE=boardsync /opt/boardsync/infra/backup/backup-postgres.sh
  ```
- **Restore พร้อมตรวจ SHA-256**:
  ```bash
  BACKUP_ENCRYPTION_KEY=... PGHOST=... PGUSER=... PGDATABASE=boardsync ./infra/backup/restore-postgres.sh ./backups/boardsync_boardsync_<timestamp>.dump.enc
  ```

---

## 4. 4 DR Scenarios & Lightweight IR/COE Template (`RESILIENCY-14`, `RESILIENCY-15`)
1. **API / Worker Crash**: Docker `restart: unless-stopped` + Healthcheck `/healthz`; Worker ใช้ PG Advisory Lock (`1001`, `1002`, `1003`) จึงไม่เกิด Duplicate Job
2. **Database Corruption / Accidental Drop**: หยุด `api` & `worker` → รัน `restore-postgres.sh` จาก Backup ล่าสุด (RPO ≤ 1 ชม.) → สตาร์ต `api` & `worker` → ตรวจ `/readyz`
3. **WebSocket / Network Partition**: Client ใช้ 4-Step Replay Queue (`BUFFERING` → REST Snapshot → Replay `version > snapshot` → `LIVE`) ซิงค์กลับมาครบอัตโนมัติ
4. **Bad Release Deployment**: รัน Version-Pinned Rollback ในหัวข้อ 2 และจดบันทึก **Lightweight COE** (Timeline, Root Cause, Blast Radius, Action Items) ภายใน 48 ชั่วโมงหลังเหตุการณ์
