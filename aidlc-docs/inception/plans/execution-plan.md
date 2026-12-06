# แผนการดำเนินงาน — BoardSync (Execution Plan)

## 1. สรุปการวิเคราะห์ขอบเขตและผลกระทบ (Detailed Analysis Summary)

### ประเภทโปรเจกต์
- **Greenfield Project (สร้างใหม่ทั้งหมด)**: Monorepo TypeScript Full-Stack (`apps/web`, `apps/api`, `packages/shared`) + PostgreSQL 16 + Docker Compose + GitHub Actions CI/CD

### การประเมินผลกระทบ (Change Impact Assessment)
- **User-facing changes**: **มี (สูง)** — ระบบเว็บแอปพลิเคชันสองภาษา (ไทย/อังกฤษ) ครบทุกหน้าจอ ได้แก่ Login/TOTP MFA, หน้าจอ My Work แยกตาม Project พร้อม Overlap Timeline, บอร์ด Kanban 2 มิติแบบ Pragmatic DnD, Sprint Capacity Planning & Charts, หน้าเปิด Project & เชิญสมาชิก และหน้าจัดการ Custom Role Permission Matrix
- **Structural changes**: **มี (สูง)** — วางสถาปัตยกรรมใหม่ทั้งหมดแบบ Stateless API + Real-Time WebSocket + Background LexoRank Rebalancer Worker + Shared Domain Package
- **Data model changes**: **มี (สูง)** — สร้างสคีมา PostgreSQL ใหม่ครอบคลุม 6 ตารางหลักจากพิมพ์เขียว (`sprint_iterations`, `board_columns`, `swimlanes`, `work_items`, `team_capacities`, `member_days_off`) พร้อมตารางเสริมด้าน Auth/MFA/Sessions, Teams, Projects, Project Invitations, Custom Roles & Permissions, Discussions, Team Days Off และ Append-only Audit History + ดรรชนีประสิทธิภาพ 3 ชุด (`COLLATE "C"`)
- **API changes**: **มี (สูง)** — ออกแบบ REST API พร้อม Zod Validation, Object-level RBAC/IDOR Guard, Optimistic Locking (`version`) และ WebSocket Event Protocol + Replay Queue ใหม่ทั้งหมด
- **NFR impact**: **มี (สูง)** — บังคับใช้ครบทั้ง 3 Extensions: **Security Baseline (`SECURITY-01..15`)**, **Property-Based Testing (`PBT-01..10`)** และ **Resiliency Baseline (`RESILIENCY-01..15`)**

### การประเมินความเสี่ยง (Risk Assessment)
- **ระดับความเสี่ยง (Risk Level)**: **สูง (High)** — ระบบมีหลายมิติที่ซับซ้อนและทำงานร่วมกัน (Concurrency ใน LexoRank + Optimistic Locking + WebSocket Sync, ความถูกต้องของสิทธิ์ Custom RBAC/IDOR ข้ามโปรเจกต์, และสูตรคำนวณ Capacity + Overlap Window)
- **ความซับซ้อนในการ Rollback**: **ปานกลาง (Moderate)** — ใช้ Version-pinned Docker Image Rollback ควบคู่กับสคริปต์ Backup/Restore ของ PostgreSQL
- **ความซับซ้อนในการทดสอบ**: **สูง (Complex)** — ต้องใช้ทั้ง Example-based Tests, Property-Based Tests (`fast-check` + Stateful Model Testing) และ Integration/Security Tests

---

## 2. แผนภาพลำดับขั้นตอนการทำงาน (Workflow Visualization)

### Mermaid Diagram
```mermaid
flowchart TD
    Start(["User Request"])

    subgraph INCEPTION["INCEPTION PHASE"]
        WD["Workspace Detection - COMPLETED"]
        RE["Reverse Engineering - SKIP"]
        RA["Requirements Analysis - COMPLETED"]
        US["User Stories - COMPLETED"]
        WP["Workflow Planning - COMPLETED"]
        AD["Application Design - EXECUTE"]
        UG["Units Generation - EXECUTE"]
    end

    subgraph CONSTRUCTION["CONSTRUCTION PHASE"]
        FD["Functional Design - EXECUTE"]
        NFRA["NFR Requirements - EXECUTE"]
        NFRD["NFR Design - EXECUTE"]
        ID["Infrastructure Design - EXECUTE"]
        CG["Code Generation - EXECUTE"]
        BT["Build and Test - EXECUTE"]
    end

    subgraph OPERATIONS["OPERATIONS PHASE"]
        OPS["Operations - PLACEHOLDER"]
    end

    Start --> WD
    WD -.-> RE
    WD --> RA
    RA --> US
    US --> WP
    WP --> AD
    AD --> UG
    UG --> FD
    FD --> NFRA
    NFRA --> NFRD
    NFRD --> ID
    ID --> CG
    CG -.-> FD
    CG --> BT
    BT -.-> OPS
    BT --> End(["Complete"])

    style WD fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RA fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style US fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style WP fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RE fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style AD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style UG fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style FD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style NFRA fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style NFRD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style ID fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style CG fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style BT fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style OPS fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style INCEPTION fill:#BBDEFB,stroke:#1565C0,stroke-width:3px,color:#000
    style CONSTRUCTION fill:#C8E6C9,stroke:#2E7D32,stroke-width:3px,color:#000
    style OPERATIONS fill:#FFF59D,stroke:#F57F17,stroke-width:3px,color:#000
    style Start fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000
    style End fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000

    linkStyle default stroke:#333,stroke-width:2px
```

### Text Alternative (ทางเลือกแบบข้อความ)
```text
Phase 1: INCEPTION
- Workspace Detection: COMPLETED
- Reverse Engineering: SKIP (Greenfield project)
- Requirements Analysis: COMPLETED
- User Stories: COMPLETED (25 Stories, 5 Personas)
- Workflow Planning: COMPLETED
- Application Design: EXECUTE
- Units Generation (Planning + Generation): EXECUTE

Phase 2: CONSTRUCTION (Per-Unit Loop -> Build and Test)
- Functional Design: EXECUTE
- NFR Requirements: EXECUTE
- NFR Design: EXECUTE
- Infrastructure Design: EXECUTE
- Code Generation (Planning + Generation): EXECUTE (ALWAYS)
- Build and Test: EXECUTE (ALWAYS)

Phase 3: OPERATIONS
- Operations: PLACEHOLDER
```

---

## 3. รายละเอียดขั้นตอนที่จะดำเนินการและข้าม (Phases to Execute)

### 🔵 INCEPTION PHASE
- [x] **Workspace Detection** — COMPLETED
- [x] **Reverse Engineering** — SKIPPED
  - **เหตุผล**: โปรเจกต์สร้างใหม่ (Greenfield) ไม่มีโค้ดเดิมให้วิเคราะห์
- [x] **Requirements Analysis** — COMPLETED
- [x] **User Stories** — COMPLETED
- [x] **Workflow Planning** — COMPLETED
- [ ] **Application Design** — **EXECUTE** (Comprehensive)
  - **เหตุผล**: ระบบมีหลายโมดูลที่ต้องทำงานประสานกันอย่างรัดกุม (Auth/TOTP MFA, Custom RBAC Engine, Project & Invite Service, Work Item Hierarchy & Hygiene, LexoRank + Rebalancer, Sprint Capacity + Cross-Project Overlap Engine, Real-Time WebSocket Sync, และ React/Zustand SPA) จำเป็นต้องกำหนดขอบเขต Component, Methods และ Dependencies ให้ชัดเจนก่อนแยกหน่วยพัฒนา
- [ ] **Units Generation** — **EXECUTE** (Comprehensive)
  - **เหตุผล**: ต้องแยกโครงสร้าง Monorepo (`packages/shared`, `apps/api`, `apps/web`, Infrastructure/CI) ออกเป็น Units of Work ที่เรียงลำดับตาม Dependency และจับคู่ครบทุก `US-01` ถึง `US-25`

### 🟢 CONSTRUCTION PHASE
- [ ] **Functional Design (Per-Unit)** — **EXECUTE** (Comprehensive)
  - **เหตุผล**: ออกแบบ Data Models, PostgreSQL Schema/Indexes, Business Logic และกำหนด **Testable Properties (`PBT-01`)** สำหรับ LexoRank, Capacity Math, Overlap Detection, RBAC Policy และ WebSocket Replay State Machine
- [ ] **NFR Requirements (Per-Unit / System)** — **EXECUTE** (Comprehensive)
  - **เหตุผล**: ยืนยันรายละเอียดทางเทคนิคและข้อกำหนดของ **Security Baseline (`SECURITY-01..15`)**, **PBT Framework (`PBT-09`: `fast-check` + Vitest)** และ **Resiliency Baseline (`RESILIENCY-01..15`)**
- [ ] **NFR Design (Per-Unit / System)** — **EXECUTE** (Comprehensive)
  - **เหตุผล**: ออกแบบ Logical Patterns สำหรับ Auth/MFA/RBAC Middleware, Append-only Audit Trail, Structured Logging + Redaction, Rate Limiting, Optimistic Locking + Retry, Health/Metrics/Alerting, Lightweight IR+COE และสอบถามแนวทางการทดสอบ Resiliency (`RESILIENCY-14`)
- [ ] **Infrastructure Design (Per-Unit / System)** — **EXECUTE** (Comprehensive)
  - **เหตุผล**: ออกแบบ Docker Compose แบบ Self-hosted (Pinned images, Isolated DB Network, Reverse Proxy TLS + Security Headers + Access Logging), สคริปต์ Automated Encrypted PostgreSQL Backup/Restore, Recovery Runbooks และ GitHub Actions CI/CD พร้อมนำขึ้น Git
- [ ] **Code Generation (Per-Unit)** — **EXECUTE (ALWAYS)**
  - **เหตุผล**: วางแผนและสร้างโค้ดแอปพลิเคชันจริงใน Workspace Root (`/Users/nineteen/Project_dev/BoardSync`) พร้อม Migrations, Example-based Tests, Property-Based Tests (`fast-check`), Dockerfiles และ GitHub Actions
- [ ] **Build and Test** — **EXECUTE (ALWAYS)**
  - **เหตุผล**: สร้างคู่มือ Build/Test ครบทุกหมวด (Unit, PBT พร้อม Seed Logging, Integration, Security, Performance) และรันตรวจสอบการทำงานจริง

### 🟡 OPERATIONS PHASE
- [ ] **Operations** — **PLACEHOLDER**
  - **เหตุผล**: ขั้นตอนสำรองสำหรับการปฏิบัติการระยะยาวในอนาคต

---

## 4. เกณฑ์ความสำเร็จของโปรเจกต์ (Success Criteria)
- **เป้าหมายหลัก**: ส่งมอบระบบ **BoardSync** ที่พร้อมรันผ่าน Docker Compose และพร้อมนำขึ้น Git พร้อม GitHub Actions CI/CD โดยรองรับครบทั้ง 25 User Stories (`US-01`..`US-25`)
- **ผลลัพธ์สำคัญ (Key Deliverables)**:
  1. Monorepo TypeScript (`packages/shared`, `apps/api`, `apps/web`) พร้อม UI สองภาษา (ไทย/อังกฤษ)
  2. PostgreSQL Schema + Migrations พร้อม `COLLATE "C"` และ 3 ดรรชนีประสิทธิภาพ
  3. ชุดทดสอบ Example-based Tests + Property-Based Tests (`fast-check`) ผ่านทั้งหมด
  4. Docker Compose Stack (Reverse Proxy + API/WS + Worker + PostgreSQL + Automated Backup) และ GitHub Actions CI/CD (Lint, Test, PBT, Vulnerability Scan, SBOM, Pinned Docker Build)
  5. เอกสารออกแบบ, Runbooks และคู่มือ Incident Response / COE ครบตามมาตรฐาน AI-DLC
- **Quality Gates**: ผ่านการอนุมัติครบทุก Gate และไม่มี Blocking Findings จาก Security Baseline, PBT หรือ Resiliency Baseline
