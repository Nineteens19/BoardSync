# โครงสร้างพื้นฐานร่วมของทั้งระบบ — BoardSync (Shared Infrastructure)

เอกสารนี้นิยามโครงสร้างพื้นฐานร่วม (**Shared Infrastructure**) ที่ใช้สำหรับทั้ง 4 Units of Work ของ **BoardSync** บน Docker Compose แบบ Self-hosted พร้อมเส้นทางขยายสู่ Cloud แบบ Single-Region Multi-Zone (`RESILIENCY-08`) และ CI/CD พร้อมนำขึ้น Git (`RESILIENCY-04`)

---

## 1. โครงสร้าง Containers มาตรฐาน 4 ตัว (`docker-compose.yml`)

ทุก Image ล็อกเวอร์ชันแน่นอน (**Pinned Version — ห้ามใช้ `:latest`** ตาม `SECURITY-10`):

| Service | Base Image (Pinned) | Network | Ports | หน้าที่และ Health Check |
|---|---|---|---|---|
| **`proxy`** | `caddy:2.9.1-alpine` (Multi-stage build รวม Static `apps/web`) | `edge_net`, `app_net` | `80:80`, `443:443` | Automatic HTTPS/TLS 1.2+, HTTP Security Headers (`SECURITY-04`), JSON Access Logs (`SECURITY-02`), เสิร์ฟ SPA และ Reverse Proxy `/api/*` + `/ws/*` ไปยัง `api:3000` |
| **`api`** | `node:22.14.0-alpine` (Non-root user `boardsync`) | `app_net`, `data_net` | Internal `3000` (ไม่เปิดออก Host) | Stateless Fastify HTTP + WebSocket Server; Docker Healthcheck `GET /readyz` (`RESILIENCY-06`) |
| **`worker`** | Image เดียวกับ `api` (`CMD ["node", "dist/worker.js"]`) | `data_net` | ไม่มีพอร์ตขาเข้า | รัน `LexoRankRebalancerJob`, `BurndownSnapshotJob`, `SessionInviteCleanupJob` คุมด้วย PG Advisory Lock |
| **`postgres`** | `postgres:16.8-alpine` | `data_net` (Isolated) | Internal `5432` (ไม่เปิดออก Host ใน Prod) | PostgreSQL 16 + TLS 1.2+ (`ssl=on`), Dual DB Roles (`boardsync_migrator`, `boardsync_app`), Persistent Volume `pg_data` + `pg_isready` Healthcheck |

### Optional Monitoring Profile (`docker compose --profile monitoring up`)
- **`prometheus`** (`prom/prometheus:v3.2.1`): Scrape `api:3000/metrics` บน `app_net` พร้อม Alert Rules
- **`loki`** (`grafana/loki:3.4.2`) + **`promtail`** (`grafana/promtail:3.4.2`): รวมศูนย์ Pino JSON Logs และ Caddy Access Logs (เก็บ ≥ 90 วันตาม `SECURITY-14`)
- **`grafana`** (`grafana/grafana:11.5.2`): Operational & Security Dashboards สำเร็จรูป

---

## 2. การแบ่งแยกเครือข่าย (`SECURITY-07` — Deny-by-Default)
- **`edge_net`**: เปิดพอร์ต `80`/`443` เฉพาะบน `proxy` (Caddy) เท่านั้น
- **`app_net` (internal: true)**: เชื่อม `proxy` ↔ `api` ↔ `prometheus`
- **`data_net` (internal: true)**: เชื่อม `api` + `worker` ↔ `postgres` (ไม่สามารถเข้าถึง PostgreSQL จากอินเทอร์เน็ตหรือ Host Network ภายนอกในโหมด Production ได้โดยตรง)
- สำหรับ Local Development แยกไฟล์ override `docker-compose.dev.yml` ที่เปิดพอร์ตพัฒนาเฉพาะ `127.0.0.1` เพื่อความสะดวกในการทดสอบในเครื่อง

---

## 3. GitHub Actions CI/CD Pipeline (`.github/workflows/ci.yml` — `RESILIENCY-04`, `SECURITY-10`, `PBT-08`)
ทุก Push / Pull Request บน GitHub จะรัน Pipeline อัตโนมัติ 5 ขั้น:
1. **Lint & Typecheck**: `pnpm lint` + `pnpm typecheck` (`strict: true`)
2. **Unit & Integration Tests**: `pnpm test` (Vitest)
3. **Property-Based Tests (`PBT-08`)**: `pnpm test:pbt` (`FC_NUM_RUNS=250` พร้อมพิมพ์และเก็บ Seed Log เป็น Artifact)
4. **Supply Chain & Security Scan (`SECURITY-10`)**: `pnpm audit --audit-level=high`, Trivy Container/FS Vulnerability Scan และสร้าง CycloneDX SBOM Artifact
5. **Pinned Docker Build & Release Tag**: Build Multi-stage Images ด้วย Version Tag แน่นอน (เช่น `v1.0.0`, `sha-<commit>`) เพื่อให้ Rollback ด้วย Version Pinning ได้ทันที (`RESILIENCY-04`)
