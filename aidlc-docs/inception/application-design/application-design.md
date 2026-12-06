# ภาพรวมการออกแบบแอปพลิเคชัน — BoardSync (Consolidated Application Design)

เอกสารฉบับนี้รวบรวมภาพรวมสถาปัตยกรรมจากเอกสารออกแบบทั้ง 4 ฉบับในขั้นตอน **Application Design** เพื่อใช้เป็นฐานอ้างอิงร่วมกันก่อนเข้าสู่ขั้นตอน **Units Generation**

- รายละเอียด Components และ Criticality: [components.md](file:///Users/nineteen/Project_dev/BoardSync/aidlc-docs/inception/application-design/components.md)
- รายละเอียด Method Signatures & Contracts: [component-methods.md](file:///Users/nineteen/Project_dev/BoardSync/aidlc-docs/inception/application-design/component-methods.md)
- รายละเอียด Service Layer & Orchestration: [services.md](file:///Users/nineteen/Project_dev/BoardSync/aidlc-docs/inception/application-design/services.md)
- รายละเอียด Dependency Matrix & Data Flows: [component-dependency.md](file:///Users/nineteen/Project_dev/BoardSync/aidlc-docs/inception/application-design/component-dependency.md)

---

## 1. สรุปการตัดสินใจเชิงสถาปัตยกรรมที่ได้รับอนุมัติ

| หัวข้อ | แนวทางที่เลือก | ผลต่อโครงสร้างระบบ |
|---|---|---|
| **โครงสร้าง Backend** | Modular Monolith (Fastify + TypeScript) + `packages/shared` | แบ่งโมดูลชัดเจนตามโดเมน (`auth`, `rbac`, `projects`, `work-items`, `sprints-capacity`, `board-lexorank`, `realtime`, `audit`, `observability`) |
| **ORM & Database** | Drizzle ORM + `pg` + PostgreSQL 16 | รองรับ `COLLATE "C"`, Partial Composite Indexes, Conditional Optimistic Locking SQL และ Append-only Audit Log โดยตรง |
| **WebSocket Pub/Sub** | PostgreSQL `LISTEN/NOTIFY` ผ่าน Interface `RealtimeEventBus` | ไม่ต้องเพิ่ม Redis Container ใน Docker Compose ระยะแรก แต่ Stateless ข้ามหลาย API Instance ได้และสลับเป็น Redis ได้ภายหลัง |
| **Team vs Project** | Multi-Project Workspace (`teams` 1:N `projects` + Cross-team Invite) | PM เปิด Project และเชิญสมาชิกเข้าหลาย Project ได้พร้อม Role แยกตาม Project รองรับหน้า My Work แยกตาม Project และตรวจจับ Overlap ข้ามโปรเจกต์ |
| **Background Worker** | Dedicated Worker Process Container + PG Advisory Lock | แยกงาน Rebalancer (`minorLength > 24`), Daily Burndown Snapshot และ Cleanup ออกจาก Latency ของ API/WebSocket |

---

## 2. แผนผังโครงสร้าง Monorepo เป้าหมาย (Application Code Structure)

```text
/Users/nineteen/Project_dev/BoardSync/
├── packages/
│   └── shared/                 # Pure Domain: LexoRank, CapacityOverlap, PolicyEvaluator, ReplayQueueSM, Zod DTOs
├── apps/
│   ├── api/                    # Fastify Modular Monolith + Drizzle Migrations + Dedicated Worker Entrypoint
│   └── web/                    # React + Vite + Tailwind + Zustand + Pragmatic DnD + Recharts + i18n (TH/EN)
├── infra/
│   ├── proxy/                  # Nginx/Caddy TLS + Security Headers + Access Logging
│   ├── backup/                 # Automated Encrypted PostgreSQL Backup & Restore Scripts
│   └── monitoring/             # Prometheus Metrics & Operational/Security Dashboard Templates
├── .github/workflows/          # GitHub Actions CI/CD (Lint, Unit, PBT+Seed, Security Scan, SBOM, Pinned Docker Build)
├── docker-compose.yml          # Self-hosted Production/Dev Stack (Pinned Images, Isolated DB Network)
└── aidlc-docs/                 # AI-DLC Documentation Only (Never application code)
```

---

## 3. การแมปกับ Extensions ที่บังคับใช้

### 3.1 Security Baseline (`SECURITY-01`..`SECURITY-15`)
- **Dedicated Security Boundary (`SECURITY-11`)**: แยก `AuthModule`, `RbacPolicyModule` และ `AuditTrailModule` เป็นชั้น Guard ส่วนกลางก่อนเข้าถึงทุก Domain Service
- **IDOR & Cross-Project Privacy (`SECURITY-08`)**: ตรวจ `PolicyEvaluator.canViewWorkItem` ทั้งบน REST API, WebSocket Dispatch และ Cross-Project Overload Indicator (PM เห็นเฉพาะ Aggregate Busy Flag ของโปรเจกต์อื่นที่ไม่ใช่ของตน)
- **Least Privilege & Integrity (`SECURITY-06`, `SECURITY-12`, `SECURITY-13`, `SECURITY-14`)**: แยกสิทธิ์อ่าน/เขียนชัดเจน, ตรวจ `canAssignRole` ป้องกัน Privilege Escalation, TOTP MFA บังคับ Admin, Append-only Audit Trail และ Pino Redaction

### 3.2 Property-Based Testing (`PBT-01`..`PBT-10`)
- แยก Pure Algorithmic Logic ทั้ง 4 ส่วน (`LexoRankEngine`, `CapacityOverlapEngine`, `PolicyEvaluator`, `ReplayQueueStateMachine`) ไว้ใน `packages/shared` เพื่อให้ทดสอบด้วย `fast-check` + Vitest ได้ครบทั้ง Invariant, Round-trip, Idempotency และ Stateful Model-Based PBT (`PBT-06`)

### 3.3 Resiliency Baseline (`RESILIENCY-01`..`RESILIENCY-15`)
- จัดระดับ Criticality (`RESILIENCY-01`) ครบทุก Component, ออกแบบ API แบบ Stateless + PG `LISTEN/NOTIFY` รองรับ Single-Region Multi-Zone (`RESILIENCY-08`), แยก Dedicated Worker พร้อม PG Advisory Lock, กำหนด `/healthz` + `/readyz` + `/metrics` (`RESILIENCY-05..06`) และ Graceful Degradation เมื่อ WebSocket ขาดหาย (`RESILIENCY-10`)
