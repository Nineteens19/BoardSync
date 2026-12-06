# เอกสารความต้องการของระบบ — BoardSync (System Requirements Document)

## 1. สรุปการวิเคราะห์เจตนา (Intent Analysis Summary)

| หัวข้อ | ผลการวิเคราะห์ |
|---|---|
| **ชื่อโปรเจกต์** | BoardSync (ระบบวางแผน Sprint และบอร์ด Kanban 2 มิติสำหรับติดตามงานทีม) |
| **ความต้องการตั้งต้น** | จัดทำระบบติดตามและวางแผนงานของทีม โดยมีพื้นฐานจากพิมพ์เขียวสถาปัตยกรรม Sprint Planning & 2D Kanban (`Detail/Requiment.md`) เสริมด้วยระบบ Login, การแบ่งสิทธิ์การมองเห็นและการสร้าง/แก้ไข/แตกการ์ดแบบ Custom Role & Permission Matrix และมุมมองภาพรวมสำหรับหัวหน้าทีมและผู้บริหาร |
| **ประเภทงาน** | โปรเจกต์สร้างใหม่ (Greenfield Project) |
| **ขอบเขตเบื้องต้น** | ทั้งระบบ (System-wide: Monorepo TypeScript Full-Stack Web App + Real-time WebSocket + Background Rebalancer + PostgreSQL + Docker Compose + GitHub Actions CI/CD) |
| **ระดับความซับซ้อน** | สูง (Complex: โครงสร้างงาน 4 ระดับ, Custom RBAC แยกสิทธิ์การมองเห็นและสิทธิ์กระทำ, สูตรคำนวณ Sprint Capacity, LexoRank ฐาน 62 O(1) + Rebalancing, Pragmatic DnD 2 มิติ, Optimistic UI/Locking, WebSocket Replay Queue และมาตรฐาน Security/PBT/Resiliency ครบชุด) |
| **ระดับความละเอียดเอกสาร** | ครอบคลุมเชิงลึก (Comprehensive) |
| **Extensions ที่เปิดใช้งาน** | Security Baseline (บังคับเต็มรูปแบบ), Property-Based Testing (บังคับเต็มรูปแบบ), Resiliency Baseline (บังคับเต็มรูปแบบ) |

---

## 2. บริบททางธุรกิจและเป้าหมาย (Business Context & Goals)

### 2.1 วัตถุประสงค์หลัก
- สร้างระบบบริหารจัดการและติดตามงานทีมสไตล์ Azure DevOps Boards (**BoardSync**) ที่เริ่มต้นรันแบบ Self-hosted ผ่าน Docker Compose ได้ทันที และพร้อมขยายสู่โครงสร้าง Cloud แบบ Single-Region Multi-Zone ในอนาคต
- แยกหน่วยวัดความคืบหน้าเชิงกลยุทธ์ (**Story Points** บน Story/PBI) ออกจากชั่วโมงทำงานจริงรายวัน (**Hours: Original Estimate, Completed Work, Remaining Work** บน Task/Bug ระดับปฏิบัติการ) เพื่อคำนวณ Capacity Bar และกราฟ Burndown / Burnup / Velocity ได้อย่างแม่นยำ
- บังคับใช้ระบบ **Custom Role & Permission Matrix** ที่แยกชัดเจนระหว่าง **สิทธิ์การมองเห็น (Visibility Scope)** และ **สิทธิ์การจัดการงาน (Action Permissions)** เพื่อให้สมาชิกที่ล็อกอินเห็นงานตามสิทธิ์ สามารถแตกการ์ด Task เพื่อประเมินงานของตนเองได้ตามสิทธิ์ที่ได้รับ ขณะที่หัวหน้าทีมและผู้บริหารสามารถสลับมุมมองดูภาพรวมทีม รายบุคคล หรือข้ามทุกทีมได้
- รองรับการทำงานร่วมกันหลายคนแบบเรียลไทม์โดยไม่กระตุกและไม่ทำให้ลำดับการ์ดพังด้วย **LexoRank O(1)**, **Pragmatic Drag and Drop**, **Optimistic Locking** และ **WebSocket Replay Queue**

### 2.2 ขนาดการใช้งานและสภาพแวดล้อม
- **การติดตั้งระยะแรก**: Self-hosted ผ่าน Docker Compose (รองรับผู้ใช้งาน 10–100 คน) พร้อมไฟล์ GitHub Actions CI/CD สำหรับนำขึ้น Git ได้ทันที
- **สถาปัตยกรรมเป้าหมาย**: ออกแบบแอปพลิเคชันแบบ Stateless เพื่อรองรับการขยายแบบ Single-Region, Multi-Zone เมื่อย้ายขึ้น Cloud
- **ภาษาของหน้าจอ (UI)**: รองรับสลับได้ 2 ภาษา (**ภาษาไทย `th` / ภาษาอังกฤษ `en`**) โดยคงคำศัพท์มาตรฐาน Agile/DevOps ตามความเหมาะสม

### 2.3 ขอบเขตที่ยังไม่รวมในรอบนี้ (Out of Scope — Core System Release)
- โมดูลจัดการ Test Cases และการเชื่อมโยงผลการทดสอบอัตโนมัติ
- ฟิลด์ "Integrated in Build" ที่เชื่อมโยงเวอร์ชัน Build จาก CI/CD บน Bug
- การเข้าสู่ระบบผ่าน SSO / OAuth ภายนอก (เช่น Google, Microsoft Entra ID) — เก็บไว้สำหรับเฟสถัดไป
- การทำ Cross-Region Disaster Recovery แบบ Active-Passive หรือ Active-Active

---

## 3. ความต้องการเชิงฟังก์ชัน (Functional Requirements)

### FR-01: ระบบยืนยันตัวตนและการจัดการบัญชีผู้ใช้ (Authentication & User Management)
- **FR-01.1 เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน**: ผู้ใช้ล็อกอินด้วย Email & Password ที่จัดเก็บและดูแลภายในระบบ BoardSync
- **FR-01.2 การจัดการผู้ใช้โดย Admin**: ผู้ดูแลระบบสามารถสร้างบัญชี เปิด/ปิดการใช้งาน รีเซ็ตรหัสผ่าน/MFA และกำหนดบทบาท (ทั้งระดับระบบและรายทีม) ให้กับผู้ใช้ได้
- **FR-01.3 การยืนยันตัวตนสองชั้น (TOTP MFA)**: บังคับรองรับ TOTP MFA (Authenticator App) สำหรับบัญชีระดับ Admin และเปิดให้ผู้ใช้ทั่วไปทุกคนสามารถเปิดใช้งาน MFA เพิ่มเติมได้ (`SECURITY-12`)
- **FR-01.4 การจัดการ Session**: จัดการ Session/Refresh Token ฝั่งเซิร์ฟเวอร์ มีวันหมดอายุชัดเจน ยกเลิกสิทธิ์ทันทีฝั่งเซิร์ฟเวอร์เมื่อ Logout และตั้งค่า Cookie เป็น `Secure`, `HttpOnly`, `SameSite` (`SECURITY-12`)
- **FR-01.5 โปรไฟล์และการสลับภาษา**: ผู้ใช้ที่ล็อกอินสามารถแก้ไขข้อมูลโปรไฟล์ เปลี่ยนรหัสผ่าน ตั้งค่า MFA และสลับภาษา UI ไทย/อังกฤษได้ทันที

### FR-02: การสังกัดหลายทีม/หลายโปรเจกต์ การเชิญสมาชิก และระบบสิทธิ์ Custom Role / Permission Matrix (RBAC)
- **FR-02.1 รองรับการสังกัดหลายทีมและหลายโปรเจกต์ (Multi-Team & Multi-Project Membership)**: ผู้ใช้ 1 คนสามารถสังกัดได้หลายทีมและหลายโปรเจกต์พร้อมกัน (รองรับการแบ่งชั่วโมง Capacity ข้ามทีม/โปรเจกต์ตามพิมพ์เขียวหัวข้อ 3.1) และสามารถถือ Role ที่แตกต่างกันในแต่ละทีม/โปรเจกต์ได้ (เช่น เป็น PM ในโปรเจกต์ A และเป็น Member ในโปรเจกต์ B)
- **FR-02.2 บทบาทตั้งต้น (Default Roles)**:
  - **Admin** (ระดับระบบ): จัดการผู้ใช้ ทีม โปรเจกต์ Custom Roles สิทธิ์ทั้งหมด และโครงสร้างระบบ
  - **Executive / Department Manager** (ระดับระบบหรือหลายทีม): มองเห็นภาพรวมข้ามทุกทีม/โปรเจกต์ (Cross-Team & Cross-Project Overview) และรายงาน Rollup ระดับ Epic/Feature
  - **Project Manager (PM) / Team Lead** (ระดับโปรเจกต์/ทีม): มีสิทธิ์เปิด Project ใหม่ เชิญสมาชิกเข้าโปรเจกต์/ทีม มองเห็นภาพรวมทั้งหมด สลับมุมมองได้ (`งานของฉัน` / `ภาพรวมทีม` / `แยกตามรายบุคคล`) วางแผน Sprint/Capacity เกลี่ยงานข้ามคน และตั้งค่าบอร์ดของโปรเจกต์/ทีมตนเอง
  - **Member** (ระดับโปรเจกต์/ทีม): มองเห็นบอร์ดตามสิทธิ์การมองเห็นของ Role ตนเอง มีหน้าจอ **"งานของฉัน (My Work)"** แยกตาม Project พร้อมเห็นการซ้อนทับของงานข้าม Project สามารถสร้าง/แตกการ์ด Task ใต้ Story เพื่อประเมินงานของตนเอง และแก้ไข/ย้ายงานของตนเองได้ตามสิทธิ์ที่กำหนด
- **FR-02.3 ระบบ Custom Role & Permission Matrix**:
  - Admin สามารถสร้าง คัดลอก แก้ไข และลบ Role แบบกำหนดเองได้ (ห้ามลบ Role ที่กำลังถูกใช้งานอยู่ หรือลบ Admin คนสุดท้าย)
  - ทุก Role กำหนดสิทธิ์แยกเป็น 2 แกนอย่างละเอียด (แยกสิทธิ์อ่านและสิทธิ์เขียนตาม `SECURITY-06`):
    1. **ขอบเขตการมองเห็น (Visibility Scope)**:
       - `OWN_ONLY`: เห็นเฉพาะ Work Item ที่ได้รับมอบหมายให้ตนเอง (พร้อมชื่อ Story/Feature/Epic แม่แบบอ่านอย่างเดียวเพื่อให้เข้าใจบริบท)
       - `TEAM_ONLY`: เห็น Work Item ทั้งหมดในทีมที่ตนเองสังกัด
       - `ALL_TEAMS`: เห็น Work Item ข้ามทุกทีมในองค์กร (Cross-Team Overview)
    2. **สิทธิ์การกระทำ (Action Permissions)**:
       - สร้าง/แตกการ์ด `TASK` และ `BUG` ใต้ Story เพื่อประเมินเวลาทำงานของตนเอง
       - แก้ไข / ลากย้ายคอลัมน์ / อัปเดต `Remaining Work` และ `Completed Work` เฉพาะงานของตนเอง vs งานของทั้งทีม
       - ลบงานของตนเอง vs ลบงานในทีม
       - สร้าง / แก้ไข / ลบ `STORY` (PBI), `FEATURE` และ `EPIC`
       - โอนย้ายผู้รับผิดชอบงาน (Reassign) ข้ามสมาชิกในทีม
       - จัดการ Sprint Iterations (สร้าง/แก้ไข/ปิด Sprint)
       - จัดการ Capacity และวันหยุด (เฉพาะวันลาของตนเอง vs จัดการ Capacity ทั้งทีม)
       - ตั้งค่า Board Columns, WIP Limits และ Custom Swimlanes
       - ดูกราฟวิเคราะห์ระดับทีม (Burndown, Burnup, Velocity) และรายงาน Portfolio Rollup ข้ามทีม
       - เปิด Project ใหม่และแก้ไขการตั้งค่า Project (`project.create`, `project.manage`)
       - เชิญสมาชิกเข้า Project/Team และกำหนด Role ภายในโปรเจกต์ (`project.invite_member`)
       - จัดการผู้ใช้ ทีม และ Custom Roles (Admin)
- **FR-02.4 การบังคับใช้สิทธิ์ฝั่งเซิร์ฟเวอร์และตัวสลับมุมมอง (View Switcher)**:
  - ทุก REST API และ WebSocket Event MUST ตรวจสอบสิทธิ์และกรองข้อมูลฝั่งเซิร์ฟเวอร์ตามสิทธิ์ของผู้เรียกใช้งานเสมอ (`SECURITY-08`) ไม่พึ่งพาการซ่อนบนหน้าจอเพียงอย่างเดียว
  - ผู้ที่มีสิทธิ์ `TEAM_ONLY` หรือ `ALL_TEAMS` สามารถสลับมุมมองบนหน้าบอร์ดได้ทันทีระหว่าง **งานของฉัน (My Work)**, **ภาพรวมทีม (Team Overview)**, **กรองรายบุคคล (By Member)** และ **ภาพรวมข้ามทีม/โปรเจกต์ (Cross-Team Overview)**
- **FR-02.5 การเปิด Project และระบบเชิญสมาชิก (Project Creation & Member Invitation)**:
  - ผู้ใช้ที่มีสิทธิ์ `project.create` (เช่น PM, Team Lead ที่ได้รับสิทธิ์ หรือ Admin) สามารถสร้าง Project ใหม่ (ระบุชื่อ, คีย์รหัสโปรเจกต์, คำอธิบาย, ทีมเจ้าของ, วันที่เริ่มต้น–สิ้นสุดเป้าหมาย และค่าเริ่มต้นของ Columns/Swimlanes)
  - ผู้มีสิทธิ์ `project.invite_member` สามารถเชิญผู้ใช้ที่มีบัญชีในระบบเข้าสู่ Project พร้อมกำหนด Role ประจำ Project นั้นได้ โดยรองรับสถานะคำเชิญ (`PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED`), วันหมดอายุคำเชิญ, การแจ้งเตือนในระบบ และบันทึก Audit Log ทุกครั้ง (`SECURITY-08`, `SECURITY-13`)

### FR-03: โครงสร้างลำดับชั้นงาน 4 ระดับและเวิร์กโฟลว์ Agile (Work Item Hierarchy)
- **FR-03.1 ลำดับชั้น 4 ระดับพร้อมแยกหน่วยวัดเด็ดขาด**:
  - `EPIC` → `FEATURE` → `STORY` (PBI / User Story) → `TASK` / `BUG`
  - **ระดับ Story (และ Bug ระดับ Story)**: ประเมินด้วย **Story Points / Effort** และจัดลำดับ Backlog ด้วย **Stack Rank**
  - **ระดับ Task (และ Bug ระดับ Task)**: ประเมินด้วย **ชั่วโมง (Hours)** ได้แก่ `original_estimate`, `completed_work`, `remaining_work` พร้อมระบุ `activity` (เช่น Development, Testing, Design, Deployment)
- **FR-03.2 นโยบายการจัดการ Bug แบบรองรับทั้ง 2 ระดับ (Dual-Mode Bug Policy)**:
  - สามารถตั้งค่าเริ่มต้นระดับทีมหรือเลือกได้ตอนสร้าง Bug ว่าจะให้ Bug นั้นเป็น:
    - **Task-level Bug**: ผูกใต้ `STORY` และเก็บชั่วโมง `remaining_work` เพื่อนำไปคำนวณ Capacity Bar และ Sprint Burndown
    - **Story-level Bug**: ผูกใต้ `FEATURE` ประเมินด้วย `story_points` และสามารถแตก `TASK` ย่อยภายใต้ Bug ได้
  - **กฎ Leaf-Level ป้องกันการนับซ้ำ**: ระบบคำนวณ Capacity Bar และ Burndown จากค่า `remaining_work` ของรายการใบสุดท้าย (Leaf operational items: `TASK` และ `TASK_LEVEL` `BUG` เท่านั้น — หาก `STORY_LEVEL` `BUG` มีการแตก Task ย่อย จะนับจาก Task ย่อยเท่านั้น) ไม่นำ Story Points หรือ Original Estimate มาบวกซ้ำ
- **FR-03.3 ฟิลด์ข้อมูลและวงจรชีวิตงาน**:
  - ฟิลด์หลัก: `title`, `description`, `acceptance_criteria`, `value_area` (`BUSINESS` | `ARCHITECTURAL`), `priority`, `state` (`NEW` → `ACTIVE` → `RESOLVED` → `CLOSED`), `project_id`, `team_id` (เทียบเท่า Area Path), `iteration_id` (เทียบเท่า Iteration Path), `assignee_id`, `parent_id`, `column_id`, `swimlane_id`, `planned_start_date`, `due_date`, `rank_code`, `version` (รองรับช่วงวันที่ของงานคู่กับช่วงวันที่ของ Sprint เพื่อคำนวณการซ้อนทับของงานได้อย่างแม่นยำ)
- **FR-03.4 กฎรักษาความสะอาดลำดับชั้นและการตรวจจับรายการกำพร้า (Hierarchy Hygiene & Orphan Check)**:
  - **กฎ Must-Link**: บังคับว่า `TASK` ทุกใบต้องมี `parent_id` ชี้ไปยัง `STORY` (หรือ Story-level `BUG`) เสมอ
  - **หน้าจอ Orphan Check**: แสดงรายการตรวจสอบงานที่ไม่มี Parent ที่ถูกต้อง งานที่ Area/Team หรือ Iteration ไม่ตรงกับ Parent รวมถึง Task ที่กรอก `original_estimate > 0` แต่ `remaining_work = 0` ทั้งที่ยังไม่ปิดงาน
- **FR-03.5 การสื่อสารและประวัติการแก้ไข (Discussion & History)**:
  - **Discussion**: ช่องแสดงความคิดเห็นเรียงตามเวลาพร้อมชื่อผู้โพสต์และเวลา (ผ่านการ Sanitize ป้องกัน XSS ตาม `SECURITY-05`)
  - **History**: บันทึกประวัติการเปลี่ยนแปลงรายฟิลด์แบบแก้ไขย้อนหลังไม่ได้ (ใครแก้ ฟิลด์อะไร จากค่าเดิมเป็นค่าใหม่ เมื่อไหร่ ตาม `SECURITY-13`)

### FR-04: ระบบวางแผน Sprint การคำนวณกำลังการผลิต และกราฟวิเคราะห์
- **FR-04.1 การจัดการ Sprint Iterations**: สร้าง แก้ไข และบริหารรอบ Sprint (`name`, `team_id`, `start_date`, `end_date` โดยบังคับ `end_date > start_date`) พร้อมลากหรือย้ายงานจาก Product Backlog เข้าสู่ Sprint
- **FR-04.2 การตั้งค่า Capacity และวันหยุด**:
  - ตั้งค่า `daily_hours` (ค่าตั้งต้น `8.00`) และ `activity` ต่อสมาชิกแต่ละคน รองรับการแบ่งหลาย Activity หรือแบ่งชั่วโมงข้ามหลายทีมใน Sprint เดียวกัน
  - บันทึก **วันหยุดทีม (Team Days Off)** และ **วันลาส่วนตัว (`member_days_off`)** เพื่อนำไปหักออกจากจำนวนวันทำงานทั้งหมดใน Sprint
- **FR-04.3 คัดลอก Capacity จาก Sprint ก่อนหน้า**:
  - ปุ่มคัดลอกค่า `daily_hours` และ `activity` จาก Sprint ล่าสุดของทีมมาใช้งานทันที โดยเว้นช่องวันหยุดทีมและวันลาส่วนตัวไว้ให้กรอกใหม่ และรองรับการกดคัดลอกซ้ำหากมีการแก้ไขใน Sprint ก่อนหน้า
- **FR-04.4 สูตรคำนวณ Capacity Bar แบบเรียลไทม์**:
  - กำลังการผลิตสุทธิส่วนบุคคล: $C_i = \max(0, (D_{\text{total}} - D_{\text{off,team}} - D_{\text{off},i})) \times H_{\text{daily},i}$ (รองรับทั้งยอดรวมรายบุคคลและแยกตาม Activity)
  - กำลังการผลิตรวมทั้งทีม: $C_{\text{team}} = \sum_{i=1}^{N} C_i$
  - ภาระงานที่ได้รับมอบหมาย: $L_i = \sum_{j \in \text{ActiveTasks}_i} \text{RemainingWork}_j$
  - อัตราส่วนการใช้กำลังการผลิต: $U_i = (L_i / C_i) \times 100\%$ (รองรับกรณี $C_i = 0$ อย่างปลอดภัยโดยไม่เกิดหารด้วยศูนย์)
  - **แจ้งเตือน Over-capacity**: เมื่อ $U_i > 100\%$ (หรือ $L_i > 0$ ขณะ $C_i = 0$) แถบ Capacity Bar จะเปลี่ยนเป็นสีแดงทันที
- **FR-04.5 การปรับสมดุลงาน (Workload Rebalancing)**:
  - **ลากงานไปวางบน Capacity Bar**: ผู้มีสิทธิ์สามารถลาก Task ไปวางบนแถบ Capacity Bar ของสมาชิกคนอื่นเพื่อโอนย้ายงานได้ทันที โดยตัวเลขของทั้งสองคนอัปเดตแบบเรียลไทม์
  - **ย้าย Story ข้าม Sprint / กลับ Backlog**: เมื่อย้าย `STORY` ไป Sprint ถัดไปหรือส่งกลับ Backlog ระบบจะย้าย `TASK` ลูกทั้งหมดที่ผูกอยู่ตามไปด้วยอัตโนมัติใน Transaction เดียว
- **FR-04.6 กราฟติดตามผลและรายงานภาพรวม**:
  - **Sprint Burndown Chart**: ผลรวม `remaining_work` รายวันเทียบกับเส้น Ideal Trend
  - **Burnup Chart**: ปริมาณงานที่เสร็จสะสมเทียบกับขอบเขตงานทั้งหมดใน Sprint
  - **Velocity Chart**: ผลรวม Story Points ของ Story ที่ปิดงานแล้วในแต่ละ Sprint เพื่อช่วยพยากรณ์
  - **Portfolio Rollup**: รายงานความคืบหน้าสะสมระดับ Epic และ Feature ข้ามทีม/โปรเจกต์ (กรองตามสิทธิ์การมองเห็น)
- **FR-04.7 หน้าจอมุมมองคนทำงานแยกตาม Project และการตรวจจับการซ้อนทับของงาน (Personal My Work by Project & Work Overlap Detection)**:
  - **หน้าจอ My Work แยกกลุ่มตาม Project**: ผู้ใช้งานที่ล็อกอินทุกคนมีหน้าจอส่วนตัวที่รวบรวม Story, Task และ Bug ทั้งหมดที่ตนรับผิดชอบจากทุก Project ที่สังกัด แสดงแยกกลุ่มตาม Project อย่างชัดเจน พร้อมสรุปชั่วโมง `remaining_work` และสถานะปัจจุบันเพื่อให้วางแผนและประเมินงานตนเองได้ในหน้าจอเดียว
  - **การแสดงผลและตรวจจับการซ้อนทับของงาน (Overlap Timeline & Aggregate Workload)**:
    - คำนวณช่วงเวลาทำงานของแต่ละ Task/Story จาก `planned_start_date`–`due_date` (หรือใช้ช่วงวันที่ของ `sprint_iteration` หากไม่ได้กำหนดวันที่รายชิ้น) แล้วตรวจจับช่วงวันที่ที่มีงานจากหลาย Project หรือหลาย Task ซ้อนทับกัน
    - แสดงภาพ Timeline / Calendar Overlap แยกแถวตาม Project พร้อมไฮไลต์ช่วงเวลาที่มีการซ้อนทับ (Concurrent Overlap) และสรุปภาระชั่วโมงรวมข้ามทุก Project เทียบกับกำลังการผลิตสุทธิต่อวัน/ต่อสัปดาห์ของบุคคลนั้น (เตือนสีแดงเมื่อภาระงานรวมข้าม Project เกินกำลัง เช่น เกิน 8 ชม./วัน หรือ $U_{\text{total}} > 100\%$) เพื่อช่วยให้ผู้ทำงานประเมินเวลาส่งมอบและแตกการ์ดของตนเองได้ชัดเจนขึ้น

### FR-05: บอร์ด Kanban 2 มิติ, LexoRank O(1) และ Pragmatic Drag-and-Drop
- **FR-05.1 โครงสร้างกริด 2 มิติ (Columns × Swimlanes)**:
  - **Columns**: กำหนดคอลัมน์สถานะต่อทีม (`board_columns`) พร้อม `wip_limit` และ `sort_order`
  - **พฤติกรรมเมื่อเกิน WIP Limit (Soft Warning)**: แสดงแถบสี/ป้ายเตือนเมื่อจำนวนการ์ดเกิน `wip_limit` (> 0) แต่ยังอนุญาตให้วางการ์ดได้
  - **Swimlanes 2 โหมด**:
    1. **Custom Swimlanes (ค่าเริ่มต้น)**: แถวแนวนอนที่กำหนดเองตามบอร์ด (`swimlanes` เช่น Expedite, Standard, Low) รองรับการลากข้าม Swimlane
    2. **Dynamic Grouping Mode**: โหมดสลับการจัดกลุ่มแถวอัตโนมัติตาม **ผู้รับผิดชอบ (Assignee)**, **Parent User Story** หรือ **ระดับความสำคัญ (Priority)** เพื่อให้หัวหน้าทีมมองเห็นภาพรวมงานรายคนได้สะดวก
- **FR-05.2 อัลกอริทึม LexoRank ฐาน 62 ความเร็ว O(1)**:
  - รูปแบบ `<bucket>|<6-char-major>:<optional-minor>` บนฐาน 62 (`0-9`, `A-Z`, `a-z`) เก็บใน PostgreSQL ด้วย `COLLATE "C"` และสั่ง `ORDER BY rank_code ASC, id ASC` เสมอ
  - แยกใช้ `firstRank` / `rankAfter` / `rankBefore` (เฉพาะการสร้างใหม่หรือหัว/ท้ายลิสต์ว่าง) ออกจาก `rankBetween(prev, next)` (สำหรับการแทรกระหว่างเพื่อนบ้านทุกกรณี)
  - **Filter-Safe Reordering**: เก็บ Global Order เพียงชุดเดียว เมื่อลากการ์ดขณะเปิด Filter ระบบจะหาเพื่อนบ้าน `prev` และ `next` จากรายการที่มองเห็น คำนวณ `rankBetween` แล้วอัปเดตเฉพาะการ์ดใบที่ย้ายเพียง 1 แถว ทำให้ลำดับของการ์ดที่ถูกซ่อนไว้ไม่พัง
  - **การจัดการ Edge Cases**:
    - **Open Bounds**: ขยับ Step ลงจาก `firstItem` แทนการแบ่งครึ่ง เพื่อไม่ให้พื้นที่ Rank หมดเมื่อแทรกบนสุดซ้ำๆ
    - **DuplicateRankError**: ตรวจจับและสั่ง Rebalance + Retry แทนการเดาค่า
    - **Entropy + Unique Constraint**: เสริม Entropy Base-62 ควบคู่กับ DB Unique Constraint `(column_id, rank_code)` พร้อมกลไก Retry เมื่อชนกัน
    - **Background Rebalancing Worker**: Job เบื้องหลังตรวจสอบ `minorLength > 24` แล้วคำนวณ Rank ใหม่ทั้งคอลัมน์ใน Transaction เดียว
- **FR-05.3 Pragmatic Drag-and-Drop (Frontend)**:
  - ใช้ `@atlaskit/pragmatic-drag-and-drop` บน HTML5 Native DnD API เพื่อตัดภาระ Re-render
  - กำหนด Drop Targets 2 ระดับ (เซลล์คอลัมน์×Swimlane และตัวการ์ดแต่ละใบผูก `attachClosestEdge` ขอบ `top`/`bottom` แบบ `getIsSticky: () => true` พร้อมเส้น Drop Indicator)
  - `monitorForElements` รองรับการวางครบทั้ง 4 กรณี (1 Drop Target เซลล์เดิม/ข้ามเซลล์ และ 2 Drop Targets เซลล์เดิม/ข้ามเซลล์)

### FR-06: การทำงานร่วมกันแบบเรียลไทม์, Optimistic UI และ WebSocket Sync
- **FR-06.1 Optimistic Move & Optimistic Locking**:
  - เมื่อปล่อยการ์ด หน้าจอคำนวณ `newRank` และอัปเดต Zustand Store (รวมถึง Capacity Bar) ทันที จากนั้นส่ง Payload `(id, column_id, swimlane_id, newRank, version)` ไปยัง Backend
  - Backend ตรวจสอบสิทธิ์/Schema และอัปเดตด้วยเงื่อนไข `WHERE id = $1 AND version = $2` พร้อมเพิ่ม `version = version + 1`
  - หากเกิด Version Conflict (`0 rows affected`) ส่ง `409 Conflict` ให้หน้าจอทำ Rollback พร้อมแจ้งเตือนเป็นภาษาที่ผู้ใช้เลือก; หากชน Rank Constraint ให้ Backend ทำ Retry คำนวณ Rank ใหม่
- **FR-06.2 Initial Dual-Fetch & WebSocket Replay Queue**:
  - **ตอนเปิดบอร์ดครั้งแรก**: ดึง Snapshot รอบแรกมาแสดงทันที → เปิด WebSocket โดยพัก Event ลง Queue Buffer → ดึง Snapshot รอบสองผ่าน HTTP → Replay เฉพาะ Event ที่ `version > snapshot.version` → เข้าสู่โหมดรับ Event สด
  - **ตอนเน็ตหลุดและเชื่อมต่อใหม่**: ทำตามลำดับ 4 ขั้น (1) พัก WS Event ลง Queue Buffer → (2) ดึง Full Board Snapshot ผ่าน HTTP → (3) ทับ Local State ด้วย Snapshot → (4) Replay เฉพาะ Event ในคิวที่ `version > snapshot.version`
  - **การกระจาย Event ตามสิทธิ์**: ช่อง WebSocket ต้องยืนยันตัวตนและกรอง Event ตาม Visibility Scope ของผู้รับแต่ละคน (`SECURITY-08`)

---

## 4. ความต้องการเชิงคุณภาพและมาตรฐานบังคับ (Non-Functional Requirements)

### NFR-01: ประสิทธิภาพและดรรชนีฐานข้อมูล (Performance & DB Indexing)
- การย้ายการ์ด 1 ใบต้องมีต้นทุนการเขียนฐานข้อมูลเป็น $O(1)$ (อัปเดต 1 แถวต่อการย้าย)
- ตาราง `work_items` ใน PostgreSQL ต้องมี `COLLATE "C"` บน `rank_code` และดรรชนีเฉพาะทาง 3 ส่วน:
  1. **Board Rendering Composite Index**: `(column_id, swimlane_id, rank_code COLLATE "C")`
  2. **Capacity Calculation Partial Composite Index**: `(iteration_id, assignee_id, type)` โดยกรอง `WHERE type IN ('TASK', 'BUG')`
  3. **Collision Prevention Unique Constraint**: `(column_id, rank_code)`
- เป้าหมายความเร็ว API p95 < 200 ms ที่ผู้ใช้งานพร้อมกัน 100 คน และการลากวางบนหน้าจอลื่นไหล 60 FPS

### NFR-02: มาตรฐานความปลอดภัย (Security Baseline — บังคับครบทั้ง 15 ข้อ)
- **SECURITY-01 (Encryption)**: บังคับใช้ TLS 1.2+ สำหรับ HTTPS, WSS และการเชื่อมต่อ PostgreSQL ในสภาพแวดล้อม Production/Host ภายนอก รวมถึงการเข้ารหัส Storage Volume และไฟล์ Backup
- **SECURITY-02 (Network Access Logging)**: กำหนดค่า Reverse Proxy (เช่น Nginx/Caddy) ให้บันทึก Access Logs ลงที่จัดเก็บแบบถาวร/รวมศูนย์
- **SECURITY-03 (Application Logging)**: ใช้ Structured JSON Logging (Pino) ที่มี timestamp, correlation/request ID, log level และ message พร้อมปิดบัง (Redact) รหัสผ่าน Token Cookie MFA Secret และ PII ทั้งหมด
- **SECURITY-04 (HTTP Security Headers)**: ตั้งค่า Header บังคับครบทุกข้อ (`Content-Security-Policy`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`)
- **SECURITY-05 (Input Validation)**: ตรวจสอบ Input ทุก REST และ WebSocket Endpoint ด้วย Zod (ชนิดข้อมูล, ความยาวสูงสุด, ขนาด Payload, Format Allowlist), ป้องกัน XSS และใช้ Parameterized Queries เท่านั้น
- **SECURITY-06 (Least Privilege)**: กำหนดสิทธิ์แบบละเอียดไม่มี Wildcard โดยไม่มีเหตุผลรองรับ แยกสิทธิ์อ่าน/เขียนชัดเจน และแยก DB User สำหรับ Runtime ออกจาก Migration User
- **SECURITY-07 (Restrictive Network)**: แยกเครือข่ายภายใน Docker โดยไม่เปิดพอร์ต PostgreSQL ออกสู่สาธารณะ เปิดเฉพาะพอร์ต 80/443 ผ่าน Reverse Proxy
- **SECURITY-08 (Application Access Control)**: Deny-by-default ทุก Route ยกเว้น Login/Health, ตรวจ Object-level Authorization (ป้องกัน IDOR) บนทุก Resource ID, ตรวจสิทธิ์ Function-level ฝั่งเซิร์ฟเวอร์, จำกัด CORS เฉพาะ Origin ที่อนุญาต และตรวจ Token/Session ฝั่งเซิร์ฟเวอร์ทุกคำขอทั้ง HTTP และ WebSocket
- **SECURITY-09 (Hardening)**: ห้ามมีรหัสผ่านเริ่มต้นแบบ Hardcode (สร้าง Admin แรกผ่าน Bootstrap Script/Env), ซ่อน Stack Trace และรายละเอียดฐานข้อมูลใน Production Error, ปิด Directory Listing และใช้เวอร์ชัน LTS ปัจจุบัน
- **SECURITY-10 (Supply Chain)**: Commit Lockfile, สแกนช่องโหว่ Dependency (`npm audit` / Trivy) และสร้าง SBOM ใน GitHub Actions CI และ Pin เวอร์ชัน Docker Base Image แน่นอน (ห้ามใช้ `:latest`)
- **SECURITY-11 (Secure Design)**: แยกโมดูล Auth & RBAC Policy Engine ชัดเจน, Defense-in-depth, Rate Limiting บน Endpoint สำคัญ และออกแบบป้องกัน Misuse Cases (Cross-team IDOR, Privilege Escalation, WS Room Hijacking, LexoRank Spam)
- **SECURITY-12 (Authentication & Credentials)**: รหัสผ่านขั้นต่ำ 8 ตัวอักษร + ตรวจเทียบรายการรหัสผ่านรั่วไหล, Hash ด้วย Argon2id, รองรับ TOTP MFA (บังคับ Admin และเปิดให้ทุกคนใช้ได้), Revoke Session ฝั่งเซิร์ฟเวอร์เมื่อ Logout, Cookie `Secure`/`HttpOnly`/`SameSite`, ป้องกัน Brute-force ด้วย Lockout/Delay และไม่ Hardcode Secret ในโค้ด
- **SECURITY-13 (Data & Software Integrity)**: ตรวจ Schema ก่อน Deserialize JSON, Host Asset เอง (หรือใช้ SRI หากโหลดจาก CDN), บันทึก Audit Log การเปลี่ยนแปลงข้อมูลสำคัญครบ (ผู้แก้ เวลา ค่าเดิม ค่าใหม่)
- **SECURITY-14 (Alerting & Monitoring)**: ตั้งค่าแจ้งเตือนเหตุการณ์ความปลอดภัย (ล็อกอินผิดซ้ำๆ, สิทธิ์ถูกปฏิเสธ, การเปลี่ยน Role/สิทธิ์), เก็บ Audit Log แบบ Append-only ที่ Runtime DB User ลบ/แก้ไขไม่ได้, นโยบายเก็บ Log ขั้นต่ำ 90 วัน พร้อมนิยาม Monitoring Dashboard
- **SECURITY-15 (Exception Handling & Fail-Safe)**: Fail-closed เมื่อเกิดข้อผิดพลาดด้านสิทธิ์, มี `try/catch` และ Transaction Rollback ครบทุก I/O, คืน Resource ใน `finally` และมี Global Error Handler ส่งข้อความปลอดภัยกลับสู่ผู้ใช้

### NFR-03: มาตรฐานความทนทานและการปฏิบัติการ (Resiliency Baseline — บังคับครบทั้ง 15 ข้อ)
อ้างอิงตามการตัดสินใจของผู้ใช้งานจาก `requirements-clarification-questions.md`:
- **RESILIENCY-01 (จัดระดับความสำคัญ Workload)**:
  - **Critical**: Auth & RBAC API, Core Work Item & LexoRank API, PostgreSQL Primary DB
  - **High**: Real-Time WebSocket Sync Service, Sprint Capacity & Analytics API
  - **Medium**: Frontend Static SPA, Background LexoRank Rebalancer Worker
- **RESILIENCY-02 (เป้าหมาย SLA / RTO / RPO)**:
  - ขอบเขต DR: Single-region, Multi-zone (ไม่ทำ Cross-region DR ตามตัวเลือก E)
  - เป้าหมาย SLA: 99.5% (ระยะ Self-hosted Docker Compose) → 99.9% (เมื่อขยายสู่ Cloud Single-Region Multi-Zone)
  - เป้าหมาย RPO ≤ 1 ชั่วโมง (สำรองฐานข้อมูล PostgreSQL อัตโนมัติพร้อมเข้ารหัส) และ RTO ≤ 1 ชั่วโมง (Redeploy เวอร์ชันที่ Pin ไว้ + Restore ฐานข้อมูล)
- **RESILIENCY-03 (Change Management)**: ได้รับการยกเว้นจากกระบวนการ Change Management แบบทางการขององค์กร (ตัวเลือก C — เริ่มต้นทำใช้งานเองในทีม/Self-hosted) โดยใช้ Git PR และ Semantic Versioning เพื่อความตรวจสอบย้อนหลัง
- **RESILIENCY-04 (CI/CD, Rollback และ Deployment Style)**:
  - **CI/CD**: จัดทำ GitHub Actions Pipeline (Lint, Typecheck, Unit Test, PBT พร้อม Seed Logging, Security Scan, SBOM, Pinned Docker Build) พร้อมนำขึ้น Git (ตัวเลือก B)
  - **Rollback**: Version-pinned Rollback โดย Redeploy Docker Image เวอร์ชันก่อนหน้า (ตัวเลือก A)
  - **Deployment Style**: Direct / In-place Deployment (ตัวเลือก A) เหมาะกับ Docker Compose ระยะแรก
- **RESILIENCY-05..07 (Observability, Health Checks & Resiliency Monitoring)**: มี `/metrics` (Prometheus format), Structured Logs, Correlation ID, Shallow Health Check (`/healthz`), Deep Readiness Check (`/readyz` ตรวจการเชื่อมต่อ PostgreSQL), Dashboard Template และ Alarm สำหรับ Backup ล้มเหลว / DB Pool Saturation (>80%) / Rebalancer Error
- **RESILIENCY-08..10 (High Availability & Dependency Isolation)**: โครงสร้าง Single-region, Multi-zone (ตัวเลือก A) ออกแบบ Stateless ให้รันบน Docker Compose วันนี้และขยาย 2+ Zones ได้, จำกัดขนาด Connection Pool, ตั้ง Timeout ทุกการเรียก DB/HTTP/WS และรองรับ Graceful Degradation (หาก WS หลุดยังทำงานผ่าน HTTP และซิงค์กลับด้วย Snapshot + Replay Queue ได้)
- **RESILIENCY-11..13 (DR Strategy, Backups & Runbooks)**: สคริปต์สำรอง PostgreSQL อัตโนมัติพร้อมเข้ารหัสและ Retention Policy, ขั้นตอนทดสอบ Restore และคู่มือ Runbook สำหรับ Recovery/Rollback
- **RESILIENCY-14 (Resiliency Testing)**: จะสอบถามแนวทางการทดสอบ Resiliency เพิ่มเติมในขั้นตอน NFR Design ตามกฎของ Extension
- **RESILIENCY-15 (Incident Response & COE)**: จัดทำคู่มือ Incident Response และแม่แบบ Correction of Errors (COE / Post-mortem) แบบกระชับสำหรับทีม (ตัวเลือก B)

### NFR-04: มาตรฐานการทดสอบเชิงคุณสมบัติ (Property-Based Testing — บังคับเต็มรูปแบบ)
- เลือกใช้เฟรมเวิร์ก **`fast-check`** ร่วมกับ **Vitest** (`PBT-09`) ควบคู่กับ Example-based Tests (`PBT-10`)
- โมดูลหลักที่ต้องมี Property-Based Tests (`PBT-01`..`PBT-08`):
  - **LexoRank Engine**: กฎลำดับเคร่งครัด (`a < rankBetween(a, b) < b`), Open-bounds step-down, Base-62 round-trip, Filter-safe ordering และ Rebalancing order preservation
  - **Sprint Capacity Math**: ค่า Capacity ไม่ติดลบ, ผลรวมทีมเท่ากับผลรวมรายคน ($C_{\text{team}} = \sum C_i$), กฎ Leaf-level ไม่นับซ้ำ, เงื่อนไข Over-capacity และความปลอดภัยเมื่อ $C_i = 0$
  - **RBAC Policy Evaluator**: Deny-by-default, ขอบเขตการมองเห็น (`OWN_ONLY` ⊆ `TEAM_ONLY` ⊆ `ALL_TEAMS`), Least-privilege invariants
  - **WebSocket Replay Queue & Optimistic State Machine**: Stateful Model-Based PBT (`PBT-06`) พิสูจน์ว่า Snapshot + Replay Queue ลู่เข้าสู่สถานะเซิร์ฟเวอร์ที่ถูกต้องเสมอ
- เปิดใช้งาน Shrinking และการบันทึก Seed เพื่อทำซ้ำได้ใน Vitest และ GitHub Actions CI (`PBT-08`)

### NFR-05: ความใช้งานง่ายและสองภาษา (Usability & i18n)
- หน้าจอรองรับสลับ 2 ภาษา (**ไทย / อังกฤษ**) ด้วย `react-i18next` พร้อมบันทึกค่าตามผู้ใช้
- Layout รองรับจอ Desktop และ Tablet สำหรับบอร์ด 2 มิติ, Planning Pane, Capacity Bars และตารางจัดการ Custom Role Matrix

---

## 5. ชุดเทคโนโลยีและโครงสร้างระบบ (Tech Stack)

| ชั้นงาน | เทคโนโลยีที่เลือก | เหตุผล |
|---|---|---|
| **โครงสร้างโค้ด** | Monorepo TypeScript (pnpm workspaces: `apps/web`, `apps/api`, `packages/shared`) | แชร์ Type, Zod Schemas, LexoRank และ Capacity Math ระหว่าง Frontend และ Backend ได้ตรงกัน 100% |
| **Frontend** | React 19 + Vite + TypeScript + Tailwind CSS + Zustand + `react-i18next` | เร็ว ควบคุม Re-render ด้วย Zustand Selector และรองรับสลับภาษาไทย/อังกฤษ |
| **Drag & Drop** | `@atlaskit/pragmatic-drag-and-drop` + Hitbox (`attachClosestEdge`) | ตามพิมพ์เขียว: แกนเล็ก ~4.7 kB, HTML5 Native DnD, ไม่หน่วง Virtual DOM |
| **Charts** | Recharts | แสดงผลกราฟ Burndown, Burnup, Velocity และ Epic/Feature Rollup |
| **Backend API & WS** | Node.js (LTS) + TypeScript + Fastify + `@fastify/websocket` + Zod + Pino | ประสิทธิภาพสูง มี Schema Validation และ Structured Logging พร้อมใช้งาน |
| **Database & ORM** | PostgreSQL 16 (`COLLATE "C"` บน `rank_code`) + Drizzle ORM (หรือ Prisma) + SQL Migrations | ตามพิมพ์เขียว: รองรับ Binary Collation, Partial/Composite Indexes และ Transaction |
| **Testing** | Vitest + `fast-check` (PBT) + Fastify Inject | รองรับกฎ `PBT-01`..`PBT-10` ครบถ้วน |
| **Packaging & CI/CD** | Pinned Dockerfiles + Docker Compose + Nginx/Caddy Reverse Proxy + GitHub Actions | พร้อมรัน Self-hosted และนำขึ้น Git ได้ทันทีตาม `SECURITY-01..10` และ `RESILIENCY-04` |

---

## 6. ตารางตรวจสอบความเชื่อมโยง (Requirements Traceability Matrix)

| แหล่งที่มา | หมวดหมู่ความต้องการ | รหัส FR / NFR ที่รองรับ |
|---|---|---|
| ข้อความผู้ใช้ + Q1, Q2, Clarif Q1–Q2 + เพิ่มเติม Project/Invite & Overlap | Login, สังกัดหลายทีม/โปรเจกต์, การเปิด Project และเชิญสมาชิก (PM), Custom Role & Visibility/Action Matrix, My Work แยกตาม Project พร้อมตรวจจับการซ้อนทับของงาน | FR-01, FR-02, FR-04.7, NFR-02 (`SECURITY-06`, `SECURITY-08`, `SECURITY-12`) |
| `Detail/Requiment.md` §2 + Q4 | ลำดับชั้น 4 ระดับ, Bug 2 โหมด, Hierarchy Hygiene & Orphan Check, Discussion/History | FR-03, NFR-02 (`SECURITY-13`) |
| `Detail/Requiment.md` §3 | Sprint Capacity Math, วันหยุด, Copy Capacity, ลากโอนงานบน Capacity Bar, กราฟวิเคราะห์ | FR-04, NFR-04 |
| `Detail/Requiment.md` §4–§5 + Q5, Q6 | บอร์ด Kanban 2 มิติ (Soft WIP × Custom/Dynamic Swimlanes), LexoRank O(1), Rebalancer, Pragmatic DnD | FR-05, NFR-01, NFR-04 |
| `Detail/Requiment.md` §6 | Optimistic UI/Locking (`version`), Initial Dual-Fetch, WebSocket Replay Queue | FR-06, NFR-03 (`RESILIENCY-10`), NFR-04 (`PBT-06`) |
| `Detail/Requiment.md` §7 + Q7–Q10 | 6 ตารางหลัก PostgreSQL + ตาราง Auth/RBAC/Team/Audit, Indexes, Monorepo TS, Docker Compose, UI ไทย/อังกฤษ | NFR-01, NFR-05, §5 |
| Extensions Q11–Q13 + Clarif Q3–Q9 | Security Baseline, Property-Based Testing, Resiliency Baseline | NFR-02, NFR-03, NFR-04 |
