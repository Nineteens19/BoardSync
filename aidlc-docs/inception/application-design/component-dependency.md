# ความสัมพันธ์และการสื่อสารระหว่าง Component — BoardSync (Component Dependencies)

เอกสารนี้แสดง **Dependency Matrix**, **Communication Patterns** และ **Data Flow Diagrams** ระหว่างทุก Component ของระบบ BoardSync พร้อม Text Alternatives ตามมาตรฐาน Content Validation

---

## 1. ตารางความสัมพันธ์ระหว่าง Component (Dependency Matrix)

| Component ต้นทาง | พึ่งพา Component ปลายทาง | รูปแบบการสื่อสาร | วัตถุประสงค์ |
|---|---|---|---|
| **Frontend SPA (`apps/web`)** | `packages/shared` | Direct TypeScript Import (Build-time) | ใช้ Zod DTOs, `LexoRankEngine`, `CapacityOverlapEngine`, `PolicyEvaluator` และ `ReplayQueueStateMachine` |
| **Frontend SPA (`apps/web`)** | Reverse Proxy → Fastify API (`apps/api`) | HTTPS REST JSON + WSS WebSocket | เรียก API (Cookies `Secure`/`HttpOnly`), รับ Snapshot และซิงค์ Event เรียลไทม์ |
| **Observability & Security Guards** | `AuthModule`, `RbacPolicyModule`, `AuditTrailModule` | Fastify PreHandler Hooks (Sync/Async) | ตรวจ Session, Rate Limit, Input Validation, RBAC/IDOR และบันทึก Security Event |
| **UserTeamProjectModule** | `RbacPolicyModule`, `AuditTrailModule`, `RealtimeSyncModule`, PostgreSQL | In-process Service Call + SQL Tx | สร้าง Project, ส่ง/ตอบรับคำเชิญ, แจ้งเตือนคำเชิญ, บันทึก Audit |
| **WorkItemModule** | `RbacPolicyModule`, `LexoRankEngine`, `AuditTrailModule`, `RealtimeSyncModule`, PostgreSQL | In-process Service Call + SQL Tx | CRUD 4 ระดับ, กฎ Must-Link & Dual-Mode Bug, Orphan Check, Discussion/History |
| **BoardLexoRankModule** | `RbacPolicyModule`, `LexoRankEngine`, `WorkItemModule`, `AuditTrailModule`, `RealtimeSyncModule`, PostgreSQL | In-process Service Call + SQL Tx | โหลด Board Snapshot (`COLLATE "C"`), ย้ายการ์ด O(1) + Optimistic Lock + Collision Retry |
| **SprintCapacityModule** | `RbacPolicyModule`, `CapacityOverlapEngine`, `WorkItemModule`, `AuditTrailModule`, `RealtimeSyncModule`, PostgreSQL | In-process Service Call + SQL Tx | คำนวณ Capacity, Copy Capacity, โอนย้ายงาน, ย้าย Story+Tasks, My Work & Overlap, Analytics |
| **RealtimeSyncModule** | `AuthModule`, `RbacPolicyModule`, `PolicyEvaluator`, PostgreSQL (`LISTEN/NOTIFY`) | Dedicated PG Connection + WSS | กระจาย Event ข้าม API Instances และกรองตามสิทธิ์ผู้รับก่อนส่งเข้า WebSocket |
| **Background Worker (`worker`)** | `LexoRankEngine`, `CapacityOverlapEngine`, `BoardLexoRankModule`, `RealtimeSyncModule`, PostgreSQL | Scheduled Jobs + PG Advisory Lock | Rebalance LexoRank (`minorLength > 24`), Daily Burndown Snapshot, Cleanup Expired Records |

---

## 2. รูปแบบการสื่อสาร (Communication Patterns)

| ช่องทาง | โปรโตคอล / เทคโนโลยี | การป้องกันและข้อจำกัด (`SECURITY` & `RESILIENCY`) |
|---|---|---|
| **Browser ↔ Reverse Proxy** | HTTPS (TLS 1.2+) / WSS | Security Headers (`SECURITY-04`), Access Logs (`SECURITY-02`), Request Body Limit (`SECURITY-05`) |
| **Reverse Proxy ↔ API** | HTTP/1.1 + WS Upgrade (Internal Docker Network) | Propagate `X-Request-Id` / Correlation ID (`SECURITY-03`), Health Check Routing (`/readyz` — `RESILIENCY-06`) |
| **API Modules ↔ Shared Domain** | In-process Pure Function Calls | Zero I/O side effects, 100% deterministic และทดสอบด้วย `fast-check` PBT (`PBT-01..10`) |
| **API / Worker ↔ PostgreSQL** | TLS Encrypted TCP (`pg` Pool) บน Private Network | Parameterized Drizzle SQL (`SECURITY-05`), Bounded Pool + Explicit Statement Timeout (`RESILIENCY-10`), แยก Runtime DB Role กับ Migration Role (`SECURITY-06`) |
| **API Instances ↔ API Instances** | PostgreSQL `LISTEN/NOTIFY` (`PgNotifyEventBus`) | ส่งเฉพาะ Event Metadata + IDs (ไม่ส่งข้อมูลลับใน Payload ที่ไม่จำเป็น) และตรวจสิทธิ์ฝั่งผู้รับก่อนส่ง WS (`SECURITY-08`) |

---

## 3. แผนภาพสถาปัตยกรรมและการไหลของข้อมูล (Architecture & Data Flow)

### 3.1 System Component Architecture (Mermaid)
```mermaid
flowchart LR
    Client["Browser SPA - React + Pragmatic DnD + Zustand"]
    Proxy["Reverse Proxy - Nginx or Caddy TLS + Headers + Access Logs"]

    subgraph API["Fastify API Container - Stateless"]
        Guard["Security Guard - Auth + MFA + RateLimit + Zod + RBAC"]
        ModProj["Project & Invite Module"]
        ModWI["Work Item & Hygiene Module"]
        ModBoard["Board & LexoRank Module"]
        ModCap["Sprint Capacity & Overlap Module"]
        ModRT["Realtime WS Gateway"]
        ModAudit["Append-Only Audit & Metrics"]
    end

    subgraph Shared["Shared Pure Domain Package"]
        Pure["LexoRank + CapacityOverlap + PolicyEvaluator + ReplaySM + Zod"]
    end

    subgraph Worker["Dedicated Worker Container"]
        Jobs["LexoRank Rebalancer + Burndown Snapshot + Cleanup"]
    end

    DB[("PostgreSQL 16 - COLLATE C + Indexes + LISTEN/NOTIFY")]

    Client -->|"HTTPS / WSS"| Proxy
    Proxy -->|"HTTP / WS"| Guard
    Guard --> ModProj
    Guard --> ModWI
    Guard --> ModBoard
    Guard --> ModCap
    Proxy -->|"WSS Auth"| ModRT

    ModProj --> ModAudit
    ModWI --> ModAudit
    ModBoard --> ModAudit
    ModCap --> ModAudit

    ModProj --> DB
    ModWI --> DB
    ModBoard --> DB
    ModCap --> DB
    ModAudit --> DB
    ModRT <-->|"LISTEN / NOTIFY"| DB
    Jobs -->|"PG Advisory Lock + Tx"| DB

    API -.->|"Import"| Pure
    Client -.->|"Import"| Pure
    Worker -.->|"Import"| Pure
```

### 3.2 Text Alternative (System Architecture)
```text
[Browser SPA: React + Pragmatic DnD + Zustand + Shared Pure Domain]
    |-- HTTPS / WSS --> [Reverse Proxy: TLS 1.2+, Security Headers, Access Logs]
        |-- HTTP --> [Fastify API: Security Guard (Auth/MFA/RateLimit/Zod/RBAC)]
            |--> Project & Invite Module --------\
            |--> Work Item & Hygiene Module ------|--> [Append-Only Audit & Metrics]
            |--> Board & LexoRank Module ---------|--> [PostgreSQL 16 (COLLATE "C", 3 Indexes)]
            |--> Sprint Capacity & Overlap Module /
        |-- WSS --> [Realtime WS Gateway] <== LISTEN/NOTIFY ==> [PostgreSQL 16]

[Dedicated Worker Container: LexoRank Rebalancer + Burndown Snapshot + Cleanup]
    |-- PG Advisory Lock + Transaction --> [PostgreSQL 16]

[Shared Pure Domain Package (packages/shared)]
    Imported at build time by Browser SPA, Fastify API, and Worker.
```

### 3.3 Card Move & Real-Time Sync Data Flow (Mermaid)
```mermaid
sequenceDiagram
    participant U1 as User A Browser
    participant API as Fastify BoardService
    participant DB as PostgreSQL 16
    participant RT as RealtimeGateway
    participant U2 as User B Browser

    U1->>U1: Pragmatic DnD onDrop + LexoRank rankBetween + Optimistic UI
    U1->>API: PATCH /work-items/:id/move (col, lane, newRank, version)
    API->>API: Auth + Zod + RBAC Check
    API->>DB: UPDATE work_items ... WHERE id=$1 AND version=$2
    alt Version Conflict (0 rows)
        DB-->>API: 0 rows updated
        API-->>U1: 409 Conflict + latest item
        U1->>U1: Rollback local state + Localized Alert
    else Success
        DB-->>API: Updated row (version + 1)
        API->>DB: Insert work_item_history + audit_logs & COMMIT
        API->>DB: NOTIFY board_events (WORK_ITEM_MOVED)
        API-->>U1: 200 OK (confirmed item + wipWarning)
        U1->>U1: Commit optimistic state
        DB-->>RT: PG NOTIFY payload
        RT->>RT: Check PolicyEvaluator.canViewWorkItem for User B
        RT-->>U2: WSS WORK_ITEM_MOVED (if authorized)
        U2->>U2: ReplayQueueSM apply event or buffer if reconnecting
    end
```

### 3.4 Text Alternative (Card Move & Real-Time Sync Flow)
```text
1. User A drops card -> Pragmatic DnD calculates prev/next visible neighbors -> LexoRankEngine.rankBetween -> Optimistic UI update.
2. User A sends PATCH /work-items/:id/move with (column_id, swimlane_id, newRank, version).
3. Fastify verifies Auth + Zod + RBAC object-level permissions.
4. PostgreSQL executes conditional UPDATE ... WHERE id = $1 AND version = $2.
   - If 0 rows: Return 409 Conflict -> User A rolls back local state with localized error notice.
   - If unique rank collision: Retry neighbor read & rankBetween (or rebalance on DuplicateRankError).
   - If success: Insert history + append-only audit log -> COMMIT -> NOTIFY board_events -> Return 200 OK.
5. RealtimeGateway receives PG NOTIFY -> checks PolicyEvaluator.canViewWorkItem per connected socket -> emits WSS event only to authorized viewers (User B).
```
