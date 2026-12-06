# องค์ประกอบเชิงตรรกะด้าน NFR — Unit 1: `unit-1-shared-foundation` (Logical Components)

เอกสารนี้สรุป **Logical Components** ที่ทำหน้าที่รองรับข้อกำหนดด้าน Security, Observability, Resiliency และ Data Protection ของทั้งระบบ เพื่อใช้เชื่อมต่อไปยัง **Infrastructure Design**

---

## 1. ตาราง Logical Components ด้าน NFR

| Logical Component | หน้าที่หลัก | ข้อกำหนดที่รองรับ |
|---|---|---|
| **Edge TLS & Security Proxy** | Terminate TLS 1.2+, แทรก HTTP Security Headers, บันทึก Structured Access Logs, ป้องกัน Directory Listing, เสิร์ฟ Static SPA และ Proxy `/api` + `/ws` พร้อม Health Check Routing | `SECURITY-01`, `02`, `04`, `07`, `09`, `RESILIENCY-06` |
| **Fastify Security Plugin Chain** | Correlation ID, CORS Allowlist, Rate Limiter (10/min auth, 120/min API), Payload Limit (1 MB), Session/MFA Guard, Zod Validator, Object-level RBAC Guard, Global Fail-Closed Error Handler | `SECURITY-05`, `08`, `11`, `12`, `15` |
| **Structured Logger & Redactor** | Pino JSON Logger ที่ Redact Secrets/PII อัตโนมัติ ส่งออก stdout ให้ Docker Log Driver / Promtail รวบรวม | `SECURITY-03`, `RESILIENCY-05` |
| **Append-Only Audit & Alert Router** | เขียน `audit_logs` (สิทธิ์ INSERT-ONLY) และส่ง Webhook Alert (`ALERT_WEBHOOK_URL`) เมื่อพบเหตุการณ์ระดับ `ALERT` | `SECURITY-06`, `13`, `14`, `RESILIENCY-15` |
| **Metrics & Health Probe Surface** | `/healthz` (Liveness), `/readyz` (Deep DB check 2s timeout), `/metrics` (Prometheus metrics บน Internal Network เท่านั้น) | `RESILIENCY-05`, `06`, `07` |
| **PostgreSQL Dual-Role Data Store** | แยก `boardsync_migrator` และ `boardsync_app`, บังคับ TLS 1.2+ ใน Production, Bounded Pool + Statement Timeout, PG Advisory Locks และ `LISTEN/NOTIFY` | `SECURITY-01`, `06`, `RESILIENCY-08`, `10` |
| **Encrypted Backup & Restore Pipeline** | Cron/Script รัน `pg_dump` บีบอัดและเข้ารหัส (AES-256 / OpenSSL) เก็บตาม Retention Policy (24 ชม. รายชั่วโมง + 30 วัน รายวัน) พร้อมสคริปต์ Verify Restore | `SECURITY-01`, `RESILIENCY-02`, `11`, `12`, `13` |
| **Optional Monitoring & Log Stack (`--profile monitoring`)** | Prometheus (scrape `/metrics` + Alert Rules) + Loki/Promtail (รวมศูนย์ JSON Logs 90 วัน) + Grafana (Operational & Security Dashboards) | `SECURITY-03`, `14`, `RESILIENCY-05`, `07` |

---

## 2. แผนภาพ Logical NFR Pipeline

### Mermaid Diagram
```mermaid
flowchart TB
    User["User Browser - HTTPS / WSS"]
    Proxy["Edge TLS & Security Proxy\nTLS 1.2+ | Headers | Access Logs"]

    subgraph AppNet["Private Application Network"]
        Chain["Fastify Security Chain\nCorrelationId -> CORS -> RateLimit -> Session/MFA -> Zod -> RBAC"]
        Core["Domain Services + Shared Pure Engines"]
        Health["Health & Metrics\n/healthz | /readyz | /metrics"]
        Audit["Append-Only Audit & Alert Router"]
        Worker["Dedicated Worker\nPG Advisory Lock"]
    end

    subgraph DataNet["Isolated Data & Backup"]
        PG[("PostgreSQL 16 - TLS 1.2+\nDual Roles | COLLATE C | LISTEN/NOTIFY")]
        Backup["Encrypted Backup Pipeline\nAES-256 | RPO/RTO <= 1h"]
    end

    subgraph OptMon["Optional Monitoring Profile"]
        Prom["Prometheus + Alert Rules"]
        Loki["Loki + Promtail - 90d Logs"]
        Graf["Grafana Dashboards"]
    end

    Webhook["External Alert Webhook\nSlack / Teams / Discord"]

    User -->|"HTTPS / WSS"| Proxy
    Proxy -->|"HTTP / WS"| Chain
    Chain --> Core
    Core --> Audit
    Core -->|"TLS + Bounded Pool"| PG
    Worker -->|"TLS + Advisory Lock"| PG
    Audit -->|"INSERT ONLY"| PG
    Audit -.->|"Severity ALERT"| Webhook
    PG --> Backup
    Prom -->|"Internal Scrape"| Health
    Loki -.->|"Docker JSON Logs"| AppNet
    Graf --> Prom
    Graf --> Loki
```

### Text Alternative
```text
[User Browser] --HTTPS/WSS--> [Edge TLS & Security Proxy (TLS 1.2+, Headers, Access Logs)]
    --HTTP/WS--> [Fastify Security Chain (CorrelationId -> CORS -> RateLimit -> Session/MFA -> Zod -> RBAC)]
        --> [Domain Services + Shared Pure Engines]
            --> [Append-Only Audit & Alert Router] --INSERT ONLY--> [PostgreSQL 16 (TLS 1.2+)]
            --> [Append-Only Audit & Alert Router] --ALERT--> [External Alert Webhook]
            --> [PostgreSQL 16 (TLS 1.2+, Dual Roles, Bounded Pool, LISTEN/NOTIFY)]
[Dedicated Worker (PG Advisory Lock)] --TLS--> [PostgreSQL 16]
[PostgreSQL 16] --> [Encrypted Backup Pipeline (AES-256, RPO/RTO <= 1h)]
[Optional --profile monitoring: Prometheus + Loki/Promtail + Grafana] scrapes /metrics & collects JSON logs.
```
