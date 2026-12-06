# สถาปัตยกรรมการติดตั้งและคู่มือกู้คืน — Unit 1: `unit-1-shared-foundation` (Deployment Architecture)

เอกสารนี้แสดง **Deployment Topology** ทั้งในระยะเริ่มต้น (**Self-Hosted Docker Compose**) และเส้นทางขยายสู่ **Single-Region, Multi-Zone Cloud (`RESILIENCY-08`)** พร้อม Runbooks สำหรับ Rollback และ Recovery (`RESILIENCY-04`, `11`, `13`)

---

## 1. แผนภาพ Deployment Topology (Self-Hosted Docker Compose)

### Mermaid Diagram
```mermaid
flowchart TB
    Internet["External Users - Browser HTTPS / WSS"]

    subgraph Host["Self-Hosted Docker Host"]
        subgraph EdgeNet["edge_net - Public 80/443"]
            Caddy["proxy: caddy:2.9.1-alpine\nAuto Let's Encrypt TLS | Headers | Access Logs | Static SPA"]
        end

        subgraph AppNet["app_net - Internal Only"]
            API["api: boardsync-api:vX.Y.Z\nStateless Fastify + WS | /healthz /readyz /metrics"]
            Mon["Optional --profile monitoring\nPrometheus + Loki + Promtail + Grafana"]
        end

        subgraph DataNet["data_net - Isolated Internal Only"]
            Worker["worker: boardsync-api:vX.Y.Z\nLexoRank Rebalancer + Burndown + Cleanup"]
            PG[("postgres:16.8-alpine\nTLS 1.2+ | pg_data volume")]
            Bak["Backup Cron / Script\nAES-256 -> ./backups + Optional Off-site Sync"]
        end
    end

    Internet -->|"HTTPS 443 / WSS"| Caddy
    Caddy -->|"HTTP / WS"| API
    API -->|"TLS 1.2+"| PG
    Worker -->|"TLS 1.2+ Advisory Lock"| PG
    PG --> Bak
    Mon -.->|"Scrape /metrics & Logs"| API
```

### Text Alternative
```text
Internet (HTTPS/WSS 443)
  -> [proxy: caddy:2.9.1-alpine on edge_net + app_net] (Auto TLS, Security Headers, Access Logs, Static SPA)
    -> [api: boardsync-api:vX.Y.Z on app_net + data_net] (Stateless Fastify + WS, /healthz, /readyz, /metrics)
      -> [postgres:16.8-alpine on data_net] (TLS 1.2+, pg_data volume)
[worker: boardsync-api:vX.Y.Z on data_net] -> [postgres:16.8-alpine] (PG Advisory Lock)
[Backup Script] -> AES-256 dumps to ./backups/ (+ Optional Off-site Sync Hook)
[Optional --profile monitoring: Prometheus + Loki + Promtail + Grafana] on app_net.
```

---

## 2. เส้นทางขยายสู่ Single-Region, Multi-Zone Cloud (`RESILIENCY-08`)
เนื่องจาก `api` ออกแบบแบบ **Stateless** (Session ใน DB, Lockout ใน DB, WS Pub/Sub ผ่าน `PgNotifyEventBus`) และ `worker` คุมด้วย PG Advisory Lock จึงสามารถย้ายขึ้น Cloud Single-Region Multi-Zone (AWS ECS/EKS หรือ GCP Cloud Run/GKE) ได้โดยไม่ต้องแก้โค้ดธุรกิจ:
- **Compute**: รัน `api` ≥ 2 Replicas กระจายข้าม ≥ 2 Availability Zones หลัง Load Balancer ที่ตรวจ `GET /readyz`
- **Database**: ย้าย `postgres` ไปใช้ Managed PostgreSQL แบบ Multi-AZ Standby พร้อม Automated Snapshots (Static Stability เมื่อ AZ หนึ่งล่ม)
- **Pub/Sub Upgrade Path**: หากขยาย > 1,000 concurrent WS connections สามารถสลับ `RealtimeEventBus` Implementation จาก `PgNotifyEventBus` เป็น `RedisEventBus` โดยไม่กระทบ Module อื่น

---

## 3. Deployment & Version-Pinned Rollback Runbook (`RESILIENCY-04` — Direct Style + Version Rollback)

### ขั้นตอน Deploy เวอร์ชันใหม่ (`vX.Y.Z`)
1. รัน Backup ก่อน Deploy: `./infra/backup/backup-postgres.sh`
2. อัปเดต `APP_VERSION=vX.Y.Z` ใน `.env` (ห้ามใช้ `:latest`)
3. รัน Database Migration (Backward-compatible expand-contract): `docker compose run --rm api pnpm db:migrate`
4. อัปเดต Container (Direct/In-place): `docker compose up -d --no-deps api worker proxy`
5. ตรวจสอบ Post-Deploy Validation: `curl -sf https://<domain>/healthz` และ `GET /readyz` ต้องตอบ `200 OK`

### ขั้นตอน Version-Pinned Rollback (เมื่อ Deploy ล้มเหลว)
1. สลับ `APP_VERSION` ใน `.env` กลับไปยังแท็กเวอร์ชันก่อนหน้า (`vX.Y.(Z-1)`)
2. รัน `docker compose up -d --no-deps api worker proxy`
3. หากมีการเปลี่ยน Schema ที่ย้อนกลับไม่ได้ ให้กู้คืน PostgreSQL จาก Pre-deploy Backup ด้วย `./infra/backup/restore-postgres.sh ./backups/hourly/<pre-deploy-file>.dump.enc`
4. ยืนยัน `/readyz`, Login/MFA, Board Load และแจ้งทีมในช่อง Incident Communication

---

## 4. Recovery Runbook (`RESILIENCY-13` — RTO/RPO ≤ 1 ชั่วโมง)
1. **ประกาศเหตุขัดข้อง**: แจ้งทีมตาม Lightweight IR Process (`RESILIENCY-15`)
2. **จัดเตรียม Host / Container ใหม่**: Clone Git Repo ที่ Version Tag ล่าสุด + ตั้งค่า `.env` จาก Secrets Store
3. **นำ PostgreSQL ขึ้นและกู้คืนข้อมูล**: รัน `docker compose up -d postgres` → รัน `./infra/backup/restore-postgres.sh <latest-encrypted-backup>`
4. **นำ Services ทั้งหมดขึ้น**: `docker compose up -d`
5. **Post-Recovery Validation**: ตรวจ `/healthz`, `/readyz`, ทดสอบ Login + MFA, ตรวจ Board Ordering (`COLLATE "C"`), ตรวจ `audit_logs` และเปิดใช้งานตามปกติ
