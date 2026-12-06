# ความสัมพันธ์และลำดับการพึ่งพาของ Units — BoardSync (Unit of Work Dependencies)

เอกสารนี้กำหนดลำดับการพัฒนาแบบ **Acyclic Dependency Graph** (ไม่มี Circular Dependency) และจุดเชื่อมต่อระหว่างทั้ง 4 Units of Work

---

## 1. ตาราง Dependency Matrix

| Unit of Work | พึ่งพา Unit ใด (Upstream) | ถูกพึ่งพาโดย (Downstream) | จุดเชื่อมต่อหลัก (Integration Contracts) |
|---|---|---|---|
| **Unit 1: `unit-1-shared-foundation`** | ไม่มี (Root Foundation) | Unit 2, Unit 3, Unit 4 | Exported Pure Engines + Zod DTOs จาก `packages/shared`, Unified PostgreSQL Schema/Migrations, Fastify Core Plugins & `AuditService` |
| **Unit 2: `unit-2-identity-projects-rbac`** | Unit 1 | Unit 3, Unit 4 | Auth Session/MFA Guard, `RbacService` (`requirePermission`, `assertVisibility`), `projects`/`project_members` context, Frontend `AppShell` + `useAuthStore` + i18n |
| **Unit 3: `unit-3-workitems-kanban-realtime`** | Unit 1, Unit 2 | Unit 4 | `work_items`/`board_columns`/`swimlanes` APIs & Services, `RealtimeEventBus` (`PgNotifyEventBus`) สำหรับกระจาย Event และ `RealtimeSyncClient` บน Frontend |
| **Unit 4: `unit-4-sprint-capacity-overlap-ops`** | Unit 1, Unit 2, Unit 3 | ไม่มี (Final Integration & Packaging) | อ่าน/อัปเดต `work_items` เพื่อคำนวณ Capacity/Overlap/Analytics, Publish WS Events ผ่าน Unit 3, ครอบแพ็กเกจ Docker Compose + Reverse Proxy + Backup + GitHub Actions CI/CD |

---

## 2. แผนภาพลำดับการพัฒนา (Build & Execution Order)

### Mermaid Diagram
```mermaid
flowchart LR
    U1["Unit 1: shared-foundation\nPure Domain + PBT + DB Schema + Core API"]
    U2["Unit 2: identity-projects-rbac\nAuth/MFA + Custom RBAC + Projects/Invite"]
    U3["Unit 3: workitems-kanban-realtime\n4-Level Hierarchy + 2D Kanban DnD + WS + Worker"]
    U4["Unit 4: sprint-capacity-overlap-ops\nCapacity + MyWork Overlap + Charts + Docker/CI"]

    U1 --> U2
    U1 --> U3
    U2 --> U3
    U1 --> U4
    U2 --> U4
    U3 --> U4

    style U1 fill:#4CAF50,stroke:#1B5E20,stroke-width:2px,color:#fff
    style U2 fill:#2196F3,stroke:#0D47A1,stroke-width:2px,color:#fff
    style U3 fill:#FF9800,stroke:#E65100,stroke-width:2px,color:#000
    style U4 fill:#9C27B0,stroke:#4A148C,stroke-width:2px,color:#fff
```

### Text Alternative
```text
Sequential Construction Order (Zero Circular Dependencies):
1. Unit 1 (unit-1-shared-foundation)       -> Required by Units 2, 3, 4
2. Unit 2 (unit-2-identity-projects-rbac)  -> Depends on Unit 1; Required by Units 3, 4
3. Unit 3 (unit-3-workitems-kanban-realtime) -> Depends on Units 1, 2; Required by Unit 4
4. Unit 4 (unit-4-sprint-capacity-overlap-ops) -> Depends on Units 1, 2, 3; Completes full stack + Docker/CI
5. Final Build & Test Stage                -> End-to-end verification across all 4 Units
```

---

## 3. กฎป้องกัน Circular Dependency
- `packages/shared` ห้าม Import โค้ดจาก `apps/api` หรือ `apps/web`
- `apps/api/src/modules/auth`, `rbac`, `projects` (Unit 2) ห้ามเรียก Service ของ `work-items`, `board-lexorank` หรือ `sprints-capacity` โดยตรง
- `apps/api/src/modules/sprints-capacity` (Unit 4) เรียก `WorkItemService` (Unit 3) และ `RealtimeEventBus` (Unit 3) ได้ทางเดียว (One-way dependency) โดย Unit 3 ไม่เรียก Unit 4 กลับ
- ทุก Unit แชร์ฐานข้อมูลผ่าน Unified Drizzle Schema ใน `apps/api/src/db/` ที่สร้างครบตั้งแต่ Unit 1 เพื่อไม่ต้องแก้ Schema ข้ามไปมาจน Migration แตก
