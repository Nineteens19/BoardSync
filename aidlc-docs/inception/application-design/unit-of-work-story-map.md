# ตารางจับคู่ User Stories กับ Units of Work — BoardSync (Unit-to-Story Map)

เอกสารนี้ยืนยันว่า User Stories ทั้ง **25 Stories (`US-01` ถึง `US-25`)** และข้อกำหนด Cross-Cutting (Security, PBT, Resiliency) ถูกจัดสรรเข้าสู่ 4 Units of Work ครบถ้วน 100% โดยไม่มี Story ใดตกหล่น

---

## 1. การจัดสรร User Stories ราย Unit

### Unit 1: `unit-1-shared-foundation` (Enabler Foundation สำหรับทุก Stories)
- **บทบาทต่อ Stories**: สร้าง Pure Algorithmic Engines, Zod Contracts, PostgreSQL Schema (`COLLATE "C"` + 3 Indexes), Append-only Audit Trail, Logging/Metrics/Health และชุด `fast-check` PBT แกนกลางที่เป็นฐานรองรับ `US-01` ถึง `US-25` ทั้งหมด
- **NFRs & Extensions ที่เป็นแกนหลัก**: `NFR-01` (DB Indexes & O(1)), `SECURITY-03`, `SECURITY-05`, `SECURITY-13`, `SECURITY-15`, `PBT-01..10`, `RESILIENCY-05`, `RESILIENCY-06`

### Unit 2: `unit-2-identity-projects-rbac` (8 User Stories)
| Story ID | ชื่อ Story | FR ที่รองรับ |
|---|---|---|
| **US-01** | เข้าสู่ระบบด้วยอีเมล/รหัสผ่านพร้อมป้องกัน Brute-Force และจัดการ Session | FR-01.1, FR-01.4 |
| **US-02** | ตั้งค่าและยืนยันตัวตนสองชั้นด้วย TOTP MFA | FR-01.3 |
| **US-03** | จัดการบัญชีผู้ใช้และการสลับภาษา UI ไทย/อังกฤษ | FR-01.2, FR-01.5 |
| **US-04** | สร้างและปรับแต่ง Custom Role ด้วย Permission Matrix | FR-02.2, FR-02.3 |
| **US-05** | บริหารจัดการทีมและการสังกัดหลายทีมพร้อม Role แยกตามทีม | FR-02.1 |
| **US-06** | บังคับใช้ขอบเขตการมองเห็นและสิทธิ์การกระทำฝั่งเซิร์ฟเวอร์ (IDOR Prevention) | FR-02.3, FR-02.4 |
| **US-07** | สลับมุมมองภาพรวมทีม รายบุคคล และข้ามทุกทีมสำหรับหัวหน้าทีมและผู้บริหาร | FR-02.4 |
| **US-23** | เปิด Project ใหม่และเชิญสมาชิกเข้า Project พร้อมกำหนด Role (เช่น PM) | FR-02.5 |

### Unit 3: `unit-3-workitems-kanban-realtime` (11 User Stories)
| Story ID | ชื่อ Story | FR ที่รองรับ |
|---|---|---|
| **US-08** | สร้างและเชื่อมโยง Work Item 4 ระดับพร้อมกฎ Must-Link | FR-03.1, FR-03.3, FR-03.4 |
| **US-09** | แตกการ์ด Task ใต้ Story เพื่อประเมินและอัปเดตชั่วโมงทำงานของตนเอง | FR-03.1, FR-03.3 |
| **US-10** | จัดการ Bug แบบ 2 โหมดพร้อมกฎ Leaf-Level ป้องกันการนับชั่วโมงซ้ำ | FR-03.2 |
| **US-11** | ตรวจสอบรายการกำพร้า (Orphan Check), Discussion และ Audit History | FR-03.4, FR-03.5 |
| **US-16** | ตั้งค่าคอลัมน์บอร์ด (Soft WIP Limit) และ Custom Swimlanes | FR-05.1 |
| **US-17** | ลากวางการ์ด 2 มิติด้วย Pragmatic DnD พร้อม Soft WIP Warning และ LexoRank O(1) | FR-05.1, FR-05.2, FR-05.3 |
| **US-18** | เรียงลำดับการ์ดขณะเปิด Filter (Filter-Safe LexoRank) และ Background Rebalancer | FR-05.2 |
| **US-19** | สลับโหมด Swimlane ระหว่าง Custom Swimlanes และ Dynamic Grouping | FR-05.1 |
| **US-20** | Optimistic UI Update พร้อมจัดการ Version Conflict Rollback และ Rank Collision Retry | FR-06.1 |
| **US-21** | รับอัปเดตบอร์ดแบบเรียลไทม์ผ่าน WebSocket ที่กรองตามสิทธิ์ผู้ใช้ | FR-06.2 |
| **US-22** | กู้คืนสถานะบอร์ดเมื่อเปิดครั้งแรกหรือเน็ตหลุด (Dual-Fetch & 4-Step Replay Queue) | FR-06.2 |

### Unit 4: `unit-4-sprint-capacity-overlap-ops` (6 User Stories + Self-Hosted Infra & CI/CD)
| Story ID | ชื่อ Story | FR ที่รองรับ |
|---|---|---|
| **US-12** | ตั้งค่า Sprint Iteration, Capacity รายบุคคล/ข้ามทีม และวันหยุด | FR-04.1, FR-04.2 |
| **US-13** | คัดลอกการตั้งค่า Capacity จาก Sprint ก่อนหน้า | FR-04.3 |
| **US-14** | ตรวจสอบ Capacity Bar, ลากโอนย้ายงาน และย้าย Story พร้อม Task ลูกข้าม Sprint | FR-04.4, FR-04.5 |
| **US-15** | ดูกราฟ Burndown, Burnup, Velocity และรายงาน Portfolio Rollup | FR-04.6 |
| **US-24** | หน้าจอ "งานของฉัน (My Work)" แยกกลุ่มตาม Project สำหรับคนทำงาน | FR-04.7 |
| **US-25** | ตรวจจับและแสดงภาพการซ้อนทับของงานข้าม Project (Work Overlap View) | FR-04.7 |

---

## 2. สรุปความครบถ้วนของการตรวจสอบ (Coverage Verification)
- **จำนวน Stories ทั้งหมดใน `stories.md`**: 25 Stories (`US-01` – `US-25`)
- **จำนวน Stories ที่จัดสรรแล้ว**: **25 / 25 Stories (100%)**
  - Unit 1 (Foundation Enabler): รองรับฐานทุก Story
  - Unit 2: 8 Stories (`US-01`..`US-07`, `US-23`)
  - Unit 3: 11 Stories (`US-08`..`US-11`, `US-16`..`US-22`)
  - Unit 4: 6 Stories (`US-12`..`US-15`, `US-24`, `US-25`) + Full Docker/Proxy/Backup/CI-CD
- **Story ที่ตกหล่น**: 0
- **Circular Dependency**: 0
