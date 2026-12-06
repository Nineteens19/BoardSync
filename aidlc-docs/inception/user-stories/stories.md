# User Stories — BoardSync (Feature-Based, Standard INVEST)

เอกสารนี้รวบรวม **25 User Stories** ที่จัดกลุ่มตาม 6 ฟีเจอร์หลักตรงกับ `FR-01` ถึง `FR-06` ใน [requirements.md](file:///Users/nineteen/Project_dev/BoardSync/aidlc-docs/inception/requirements/requirements.md) ทุก Story ผ่านการตรวจสอบตามเกณฑ์ **INVEST** และมี **Acceptance Criteria** รูปแบบ **Given-When-Then (Gherkin)**

---

## Feature Group 1: การยืนยันตัวตนและจัดการบัญชี (FR-01)

### US-01: เข้าสู่ระบบด้วยอีเมล/รหัสผ่านพร้อมป้องกัน Brute-Force และจัดการ Session
- **Personas**: ทุก Persona (Admin, Executive, Team Lead, Member, Custom Role)
- **Story**: ในฐานะผู้ใช้งานระบบ ฉันต้องการล็อกอินด้วยอีเมลและรหัสผ่านอย่างปลอดภัย เพื่อเข้าถึงข้อมูลงานตามสิทธิ์ของฉันและมั่นใจว่าบัญชีได้รับการป้องกันจากการสุ่มรหัสผ่าน
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้มีบัญชีที่เปิดใช้งานอยู่และกรอกอีเมลพร้อมรหัสผ่านที่ถูกต้อง
  - **When** ผู้ใช้ส่งคำขอล็อกอิน
  - **Then** ระบบตรวจสอบรหัสผ่านที่ Hash ด้วย Argon2id สร้าง Session ฝั่งเซิร์ฟเวอร์ที่มีวันหมดอายุ ส่ง Cookie แบบ `Secure`, `HttpOnly`, `SameSite` และพาผู้ใช้ไปยังหน้าหลักตามสิทธิ์
  - **Given** มีการพยายามล็อกอินผิดพลาดซ้ำเกินเกณฑ์ที่กำหนด
  - **When** มีคำขอล็อกอินครั้งถัดไป
  - **Then** ระบบบังคับใช้ Brute-force Lockout/Delay ส่ง HTTP `429`/`423` ด้วยข้อความทั่วไปที่ไม่เปิดเผยว่ามีอีเมลนั้นหรือไม่ และบันทึก Security Event Log (`SECURITY-12`, `SECURITY-14`)
  - **Given** ผู้ใช้ที่ล็อกอินอยู่กดออกจากระบบ (Logout)
  - **When** ระบบประมวลผล Logout
  - **Then** Session/Refresh Token ถูกเพิกถอนฝั่งเซิร์ฟเวอร์ทันที และไม่สามารถนำ Token เดิมกลับมาเรียก API หรือเปิด WebSocket ได้อีก

### US-02: ตั้งค่าและยืนยันตัวตนสองชั้นด้วย TOTP MFA
- **Personas**: System Admin (บังคับ), ทุก Persona (เลือกเปิดใช้ได้)
- **Story**: ในฐานะผู้ดูแลระบบและผู้ใช้งาน ฉันต้องการเปิดใช้งานและยืนยันตัวตนด้วย TOTP MFA (Authenticator App) เพื่อป้องกันการเข้าถึงบัญชีโดยไม่ได้รับอนุญาต
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้มีบทบาท `Admin` และยังไม่ได้ตั้งค่า MFA
  - **When** ล็อกอินด้วยอีเมลและรหัสผ่านสำเร็จ
  - **Then** ระบบบังคับเข้าสู่ขั้นตอนลงทะเบียน TOTP MFA (แสดง QR Code และ Recovery Codes) ก่อนอนุญาตให้เข้าถึงหน้าจัดการระบบ (`SECURITY-12`)
  - **Given** ผู้ใช้ทั่วไปที่เปิดใช้งาน MFA แล้ว
  - **When** ล็อกอินด้วยอีเมล/รหัสผ่านและกรอกรหัส TOTP 6 หลักที่ถูกต้อง
  - **Then** ระบบออก Session ที่สมบูรณ์ให้เข้าใช้งานได้ แต่หากรหัสไม่ถูกต้องจะปฏิเสธการเข้าสู่ระบบและนับรวมในขีดจำกัด Brute-force

### US-03: จัดการบัญชีผู้ใช้และการสลับภาษา UI ไทย/อังกฤษ
- **Personas**: System Admin (จัดการบัญชี), ทุก Persona (โปรไฟล์และภาษา)
- **Story**: ในฐานะ Admin ฉันต้องการสร้าง เปิด/ปิดบัญชี และรีเซ็ตรหัสผ่าน/MFA ให้สมาชิก และในฐานะผู้ใช้ฉันต้องการสลับภาษาหน้าจอระหว่างไทยและอังกฤษได้ทันที
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** Admin อยู่ที่หน้าจัดการผู้ใช้
  - **When** Admin สร้างบัญชีใหม่ด้วยรหัสผ่านที่ผ่านนโยบาย (≥ 8 ตัวอักษรและไม่ตรงรายการรหัสผ่านรั่วไหล) หรือกดปิดใช้งานบัญชีเดิม
  - **Then** บัญชีใหม่ถูกสร้างพร้อมบันทึก Audit Log และหากปิดใช้งานบัญชีเดิม Session ที่เปิดค้างอยู่ทั้งหมดของบัญชีนั้นจะถูกเพิกถอนทันที
  - **Given** ผู้ใช้ที่ล็อกอินอยู่กดสลับภาษาจาก `ไทย (TH)` เป็น `English (EN)` (หรือกลับกัน)
  - **When** ระบบบันทึกการตั้งค่าภาษา
  - **Then** ข้อความ UI เมนู ป้ายเตือน และข้อความ Error แสดงผลเป็นภาษาที่เลือกทันทีและคงค่าไว้ในการล็อกอินครั้งถัดไป

---

## Feature Group 2: การสังกัดหลายทีมและ Custom Role / Permission Matrix (FR-02)

### US-04: สร้างและปรับแต่ง Custom Role ด้วย Permission Matrix
- **Personas**: System Admin
- **Story**: ในฐานะ Admin ฉันต้องการสร้างและปรับแต่ง Custom Role ผ่าน Permission Matrix ที่แยกชัดเจนระหว่างขอบเขตการมองเห็น (Visibility Scope) และสิทธิ์การกระทำ เพื่อปรับระบบสิทธิ์ให้เข้ากับโครงสร้างการทำงานของแต่ละทีม
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** Admin เปิดหน้า Role & Permission Management
  - **When** Admin สร้าง Custom Role ใหม่ กำหนด Visibility Scope (`OWN_ONLY`, `TEAM_ONLY`, หรือ `ALL_TEAMS`) และเลือกสิทธิ์ย่อย (เช่น แตก Task ใต้ Story, แก้ไขเฉพาะงานตนเอง vs ทั้งทีม, จัดการ Capacity, ตั้งค่าบอร์ด)
  - **Then** ระบบบันทึก Role และ Permission Matrix โดยแยกสิทธิ์อ่าน/เขียนชัดเจน (`SECURITY-06`) และบันทึก Audit Log (ผู้แก้ ค่าเดิม ค่าใหม่)
  - **Given** มีผู้ใช้กำลังถือ Role นั้นอยู่ หรือเป็น Role `Admin` สุดท้ายของระบบ
  - **When** Admin พยายามลบ Role ดังกล่าว
  - **Then** ระบบปฏิเสธการลบพร้อมแจ้งเหตุผลเพื่อป้องกันระบบสูญเสียผู้ดูแลหรือสิทธิ์ค้าง

### US-05: บริหารจัดการทีมและการสังกัดหลายทีมพร้อม Role แยกตามทีม
- **Personas**: System Admin
- **Story**: ในฐานะ Admin ฉันต้องการสร้างทีมและกำหนดให้ผู้ใช้ 1 คนสังกัดได้หลายทีมโดยถือ Role แตกต่างกันในแต่ละทีมได้ เพื่อรองรับการทำงานข้ามทีมตามจริง
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** Admin อยู่ที่หน้าจัดการทีม
  - **When** Admin เพิ่มคุณแพรวเข้าสู่ทีม Web ด้วย Role `QA Lead (Custom)` และเพิ่มเข้าสู่ทีม Mobile ด้วย Role `Member`
  - **Then** ระบบบันทึกความสัมพันธ์ `(user_id, team_id, role_id)` แยกกัน และสิทธิ์ที่มีผลของคุณแพรวจะถูกคำนวณตามบริบทของทีมที่กำลังเปิดใช้งานอยู่

### US-06: บังคับใช้ขอบเขตการมองเห็นและสิทธิ์การกระทำฝั่งเซิร์ฟเวอร์ (Member & Custom Role)
- **Personas**: Team Member, Cross-Team Specialist / Custom Role User
- **Story**: ในฐานะสมาชิกทีมหรือผู้ถือ Custom Role ฉันต้องการมองเห็นและจัดการเฉพาะงานที่สอดคล้องกับสิทธิ์ของฉัน และมั่นใจว่าข้อมูลนอกสิทธิ์ถูกป้องกันที่ฝั่งเซิร์ฟเวอร์
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้ถือ Role ที่มี Visibility Scope = `OWN_ONLY`
  - **When** เรียกดูบอร์ด, Backlog หรือยิง API ตรงด้วย `work_item_id` ของเพื่อนร่วมทีม
  - **Then** API ส่งกลับเฉพาะงานที่มอบหมายให้ผู้ใช้ (พร้อมชื่อ Story/Feature/Epic แม่แบบอ่านอย่างเดียว) และส่ง `403 Forbidden` เมื่อพยายามเข้าถึง ID ของงานนอกสิทธิ์ (`SECURITY-08` ป้องกัน IDOR)
  - **Given** ผู้ใช้ถือ Role ที่มี Visibility Scope = `TEAM_ONLY` และมีสิทธิ์แก้ไขเฉพาะงานของตนเอง (`edit_own_task = true`, `edit_team_task = false`)
  - **When** ผู้ใช้เปิดดูบอร์ดทีมและลองลาก/แก้ไขการ์ดของเพื่อนร่วมทีม
  - **Then** ผู้ใช้มองเห็นการ์ดทั้งทีมได้ แต่ระบบไม่อนุญาตให้แก้ไขการ์ดของผู้อื่นทั้งใน UI และปฏิเสธด้วย `403 Forbidden` ที่ฝั่ง Backend

### US-07: สลับมุมมองภาพรวมทีม รายบุคคล และข้ามทุกทีมสำหรับหัวหน้าทีมและผู้บริหาร
- **Personas**: Project Manager / Team Lead, Executive / Department Manager
- **Story**: ในฐานะหัวหน้าทีมหรือผู้บริหาร ฉันต้องการสลับมุมมองระหว่าง "งานของฉัน", "ภาพรวมทีม/โปรเจกต์", "กรองรายบุคคล" และ "ภาพรวมข้ามทุกทีม" เพื่อติดตามภาระงานและภาพรวมความคืบหน้าได้ตามสิทธิ์ของฉัน
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** Team Lead / PM มีสิทธิ์ `TEAM_ONLY` ในโปรเจกต์/ทีมที่สังกัด
  - **When** กดตัวสลับมุมมอง (View Switcher) เป็น `My Work`, `Team Overview` หรือเลือกสมาชิกเฉพาะคน
  - **Then** บอร์ดและแถบสรุปข้อมูลอัปเดตแสดงงานตามมุมมองที่เลือกโดยยังคงขอบเขตเฉพาะโปรเจกต์/ทีมที่ตนมีสิทธิ์
  - **Given** Executive มีสิทธิ์ `ALL_TEAMS`
  - **When** Executive เปิดหน้า Cross-Team Overview และเลือกกรองหลายทีม/โปรเจกต์พร้อมกัน
  - **Then** ระบบแสดงภาพรวม Work Items, Capacity รวม และความคืบหน้าระดับ Epic/Feature ข้ามทุกทีมที่เลือก

### US-23: เปิด Project ใหม่และเชิญสมาชิกเข้า Project พร้อมกำหนด Role (เช่น PM)
- **Personas**: Project Manager / Team Lead, System Admin, Team Member / Cross-Team Specialist (ผู้รับคำเชิญ)
- **Story**: ในฐานะ PM หรือผู้ที่มีสิทธิ์เปิด Project ฉันต้องการสร้าง Project ใหม่และส่งคำเชิญ (Invite) สมาชิกในทีมเข้ามาใน Project พร้อมกำหนด Role ของแต่ละคน เพื่อเริ่มวางแผนและติดตามงานได้ทันทีตามสิทธิ์ที่ได้รับ
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้มีสิทธิ์ `project.create` (เช่น PM, Team Lead ที่ได้รับสิทธิ์ หรือ Admin)
  - **When** ผู้ใช้สร้าง Project ใหม่โดยระบุชื่อโปรเจกต์, Project Key, คำอธิบาย, ช่วงวันที่เป้าหมาย และค่าเริ่มต้นของ Columns/Swimlanes
  - **Then** ระบบสร้าง Project พร้อมกำหนดผู้สร้างเป็น Project Manager/Owner ของโปรเจกต์นั้น และบันทึก Audit Log; แต่หากผู้ใช้ไม่มีสิทธิ์ `project.create` ระบบปฏิเสธด้วย `403 Forbidden` (`SECURITY-08`)
  - **Given** PM มีสิทธิ์ `project.invite_member` ใน Project A
  - **When** PM ส่งคำเชิญผู้ใช้ที่มีบัญชีในระบบเข้าสู่ Project A พร้อมระบุ Role ประจำโปรเจกต์ (เช่น Member หรือ Custom Role ที่ไม่สูงกว่าสิทธิ์ที่อนุญาตให้มอบหมาย เพื่อป้องกัน Privilege Escalation ตาม `SECURITY-06`)
  - **Then** ระบบสร้างคำเชิญสถานะ `PENDING` พร้อมวันหมดอายุ แจ้งเตือนผู้รับคำเชิญในระบบ และบันทึก Audit Log
  - **Given** สมาชิกได้รับคำเชิญเข้าสู่ Project A
  - **When** สมาชิกกด "ตอบรับคำเชิญ (Accept)" (หรือ PM กดยกเลิกคำเชิญ `Revoke` ก่อนตอบรับ)
  - **Then** เมื่อตอบรับ สมาชิกจะได้รับสิทธิ์เข้าถึง Project A ตาม Role ที่กำหนดทันที และ Project A จะปรากฏในหน้า **My Work** ของสมาชิก; หากถูกยกเลิกหรือปฏิเสธ คำเชิญนั้นจะไม่สามารถใช้งานได้อีก

---

## Feature Group 3: โครงสร้างลำดับชั้นงาน 4 ระดับและ Hierarchy Hygiene (FR-03)

### US-08: สร้างและเชื่อมโยง Work Item 4 ระดับพร้อมกฎ Must-Link
- **Personas**: Executive, Team Lead, Team Member (ตามสิทธิ์)
- **Story**: ในฐานะผู้วางแผนงาน ฉันต้องการสร้างและเชื่อมโยงงาน 4 ระดับ (`EPIC` → `FEATURE` → `STORY` → `TASK`) โดยแยกหน่วยวัด Story Points และ Hours ออกจากกันอย่างชัดเจน เพื่อให้โครงสร้างงานและรายงาน Rollup แม่นยำ
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้มีสิทธิ์สร้าง Work Item ในทีมนั้น
  - **When** สร้าง `STORY` ภายใต้ `FEATURE` พร้อมกรอก Description, Acceptance Criteria, Value Area (`BUSINESS`/`ARCHITECTURAL`), Priority และ Story Points
  - **Then** ระบบบันทึก `STORY` พร้อมจัดลำดับ Stack Rank โดยไม่บังคับกรอกชั่วโมงการทำงานระดับ Task
  - **Given** ผู้ใช้พยายามสร้าง `TASK` โดยไม่ระบุ `parent_id` หรือชี้ไปยังรายการที่ไม่ใช่ `STORY` (หรือ Story-level `BUG`)
  - **When** ส่งคำขอสร้าง `TASK`
  - **Then** ระบบปฏิเสธด้วย `400 Bad Request` ตามกฎ Must-Link และแจ้งข้อความชัดเจนเป็นภาษาที่ผู้ใช้เลือก

### US-09: แตกการ์ด Task ใต้ Story เพื่อประเมินและอัปเดตชั่วโมงทำงานของตนเอง
- **Personas**: Team Member, Cross-Team Specialist
- **Story**: ในฐานะสมาชิกทีมที่มีสิทธิ์แตกการ์ด ฉันต้องการสร้าง Task ย่อยใต้ User Story ที่ได้รับมอบหมาย พร้อมระบุ `original_estimate`, `remaining_work`, `completed_work` และ `activity` เพื่อประเมินและรายงานความคืบหน้างานของตนเองได้อย่างเป็นอิสระ
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** สมาชิกทีมมีสิทธิ์ `task.create_under_story` ในทีมนั้น
  - **When** สมาชิกกด "+ แตก Task ย่อย" บน `STORY` ของทีม กรอกชื่อ Task, Activity, Original Estimate (เช่น 6 ชม.) และ Remaining Work (6 ชม.) โดยมอบหมายให้ตนเอง
  - **Then** ระบบสร้าง `TASK` ที่ผูก `parent_id`, `team_id` และ `iteration_id` เดียวกับ Story แม่ พร้อมอัปเดต Capacity Bar ของสมาชิกทันที
  - **Given** สมาชิกทำงานคืบหน้าและอัปเดต `completed_work` เพิ่ม 2 ชม. และลด `remaining_work` เหลือ 4 ชม.
  - **When** บันทึกการเปลี่ยนแปลง
  - **Then** ระบบอัปเดตค่าในฐานข้อมูล ปรับ Capacity Bar และเตรียมข้อมูลสำหรับ Sprint Burndown Chart ทันที

### US-10: จัดการ Bug แบบ 2 โหมดพร้อมกฎ Leaf-Level ป้องกันการนับชั่วโมงซ้ำ
- **Personas**: Team Lead, Team Member, Cross-Team Specialist
- **Story**: ในฐานะสมาชิกทีมหรือหัวหน้าทีม ฉันต้องการสร้าง Bug ได้ทั้งระดับ Task (ใต้ Story) และระดับ Story (ใต้ Feature) ตามการตั้งค่าทีม โดยมั่นใจว่าชั่วโมงทำงานจะไม่ถูกนับซ้ำใน Capacity และ Burndown
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ทีมเปิดใช้งาน Dual-Mode Bug Policy
  - **When** ผู้ใช้สร้าง Bug แบบ `TASK_LEVEL` ใต้ `STORY` พร้อมกรอก `remaining_work = 4`
  - **Then** ระบบนำ 4 ชั่วโมงนั้นไปรวมใน `L_i` (Capacity Bar) และ Sprint Burndown Chart
  - **Given** ผู้ใช้สร้าง Bug แบบ `STORY_LEVEL` ใต้ `FEATURE` พร้อม Story Points และต่อมาแตก `TASK` ย่อย 2 ใบใต้ Bug นั้น (ใบละ 3 ชม.)
  - **When** ระบบคำนวณ Capacity Bar และ Burndown
  - **Then** ระบบนับชั่วโมงเฉพาะจาก Leaf `TASK` ย่อย (รวม 6 ชม.) และไม่นับชั่วโมงที่ตัว Story-level Bug ซ้ำซ้อน (กฎ Leaf-Level)

### US-11: ตรวจสอบรายการกำพร้า (Orphan Check), สื่อสารผ่าน Discussion และดู History
- **Personas**: Team Lead, Team Member, System Admin
- **Story**: ในฐานะหัวหน้าทีมและสมาชิก ฉันต้องการหน้าจอ Orphan Check เพื่อตรวจหาความผิดปกติของลำดับชั้นงาน รวมถึงช่อง Discussion และประวัติการแก้ไขแบบย้อนหลังไม่ได้ เพื่อควบคุมคุณภาพข้อมูลและการสื่อสารในทีม
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** มี Story ที่ยังไม่มี Feature, งานที่ `iteration_id` ไม่ตรงกับ Parent, หรือ Task ที่ยังไม่ปิดแต่ `original_estimate > 0` และ `remaining_work = 0`
  - **When** Team Lead เปิดหน้าจอ Orphan & Hygiene Check
  - **Then** ระบบแสดงรายการผิดปกติทั้งหมดแยกตามหมวดหมู่พร้อมลิงก์เปิดแก้ไขได้ทันที
  - **Given** ผู้ใช้โพสต์ข้อความใน Discussion ของ Work Item (รวมถึงกรณีมีแท็ก HTML/Script ปนมา)
  - **When** บันทึกความคิดเห็น
  - **Then** ระบบ Sanitize ข้อความป้องกัน XSS (`SECURITY-05`) และบันทึกพร้อมชื่อผู้โพสต์และเวลา
  - **Given** มีการเปลี่ยนสถานะ เปลี่ยนผู้รับผิดชอบ หรือเปลี่ยน Remaining Work บน Work Item
  - **When** ผู้มีสิทธิ์เปิดแท็บ History
  - **Then** ระบบแสดงรายการเปลี่ยนแปลงแบบ Append-only ระบุผู้แก้ เวลา ค่าเดิม และค่าใหม่ครบถ้วน (`SECURITY-13`)

---

## Feature Group 4: การวางแผน Sprint, Capacity Math และกราฟวิเคราะห์ (FR-04)

### US-12: ตั้งค่า Sprint Iteration, Capacity รายบุคคล/ข้ามทีม และวันหยุด
- **Personas**: Team Lead, Cross-Team Specialist, Team Member
- **Story**: ในฐานะหัวหน้าทีมและสมาชิก ฉันต้องการกำหนดรอบ Sprint ตั้งค่าชั่วโมงต่อวันแยกตาม Activity (รวมถึงแบ่งข้ามหลายทีม) และบันทึกวันหยุดทีมกับวันลาส่วนตัว เพื่อให้ระบบคำนวณกำลังการผลิตสุทธิได้ตรงกับความเป็นจริง
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** Team Lead สร้าง Sprint ใหม่โดยระบุ `start_date` และ `end_date`
  - **When** `end_date <= start_date`
  - **Then** ระบบปฏิเสธด้วย Validation Error; และเมื่อวันที่ถูกต้อง ระบบคำนวณจำนวนวันทำงานพื้นฐาน ($D_{\text{total}}$) ของ Sprint
  - **Given** คุณแพรวสังกัดทั้งทีม Web และทีม Mobile ใน Sprint ช่วงเวลาเดียวกัน
  - **When** กำหนด Capacity 4.00 ชม./วัน (Testing) ให้ทีม Web และ 4.00 ชม./วัน (Testing) ให้ทีม Mobile พร้อมบันทึกวันหยุดทีม 1 วัน และวันลาส่วนตัว 1 วัน
  - **Then** ระบบคำนวณกำลังการผลิตสุทธิแต่ละทีมด้วยสูตร $C_i = \max(0, (D_{\text{total}} - D_{\text{off,team}} - D_{\text{off},i})) \times H_{\text{daily},i}$ อย่างถูกต้องและแสดงคำเตือนหากชั่วโมงรวมข้ามทีมเกินเพดานต่อวัน

### US-13: คัดลอกการตั้งค่า Capacity จาก Sprint ก่อนหน้า
- **Personas**: Team Lead
- **Story**: ในฐานะหัวหน้าทีม ฉันต้องการคัดลอกค่าชั่วโมงต่อวันและประเภทกิจกรรมจาก Sprint ก่อนหน้ามาใช้ใน Sprint ใหม่ได้ในคลิกเดียว เพื่อลดงานกรอกข้อมูลซ้ำและไม่ให้วันลาเก่าติดมาด้วย
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ทีมมี Sprint ก่อนหน้าที่มีการตั้งค่า `daily_hours`, `activity` และมี `member_days_off` / `team_days_off` บันทึกไว้
  - **When** Team Lead กดปุ่ม "คัดลอก Capacity จาก Sprint ก่อนหน้า" ใน Sprint ใหม่
  - **Then** ระบบคัดลอกเฉพาะ `daily_hours` และ `activity` ของสมาชิกทุกคนมาใส่ใน Sprint ใหม่ โดยเว้นวันหยุดทีมและวันลาส่วนตัวให้ว่างไว้ และสามารถกดคัดลอกซ้ำเพื่ออัปเดตทับได้หากมีการแก้ไข Sprint ก่อนหน้า

### US-14: ตรวจสอบ Capacity Bar, ลากโอนย้ายงาน และย้าย Story พร้อม Task ลูกข้าม Sprint
- **Personas**: Team Lead
- **Story**: ในฐานะหัวหน้าทีม ฉันต้องการเห็นแถบ Capacity Bar แบบเรียลไทม์พร้อมเตือน Over-capacity (>100%) และสามารถลาก Task โอนย้ายบน Capacity Bar หรือย้าย Story กลับ Backlog/Sprint ถัดไปได้ทันที เพื่อปรับสมดุลภาระงานของทีม
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** สมาชิก A มี $C_A = 40$ ชม. และผลรวม `remaining_work` จาก Task ที่ยังไม่เสร็จคือ $L_A = 46$ ชม. ($U_A = 115\%$)
  - **When** Team Lead เปิดหน้า Sprint Capacity / Work Details
  - **Then** แถบ Capacity Bar ของสมาชิก A แสดงสถานะ **Over-capacity (สีแดง)** และแสดงตัวเลข `46 / 40 ชม. (115%)` (และหาก $C_i = 0$ ขณะ $L_i > 0$ จะแสดง Over-capacity อย่างปลอดภัยโดยไม่เกิดข้อผิดพลาดหารด้วยศูนย์)
  - **Given** Team Lead ลาก Task ขนาด 8 ชม. จากสมาชิก A ไปวางบนแถบ Capacity Bar ของสมาชิก B (ที่มี $C_B = 40, L_B = 20$)
  - **When** ปล่อยเมาส์
  - **Then** Task ถูกเปลี่ยน `assignee_id` เป็นสมาชิก B และ Capacity Bar ของทั้งสองคนอัปเดตทันที (A เหลือ 38/40 ชม. ปกติ, B เป็น 28/40 ชม.)
  - **Given** Team Lead เลือกย้าย `STORY` (ที่มี `TASK` ลูก 4 ใบ) จาก Sprint ปัจจุบันไปยัง Sprint ถัดไปหรือ Product Backlog
  - **When** ยืนยันการย้าย
  - **Then** ทั้ง `STORY` และ `TASK` ลูกทั้งหมดถูกอัปเดต `iteration_id` พร้อมกันใน Transaction เดียว และ Capacity ของทั้งสอง Sprint อัปเดตตรงกันทันที

### US-15: ดูกราฟ Burndown, Burnup, Velocity และรายงาน Portfolio Rollup
- **Personas**: Project Manager / Team Lead, Executive / Department Manager
- **Story**: ในฐานะหัวหน้าทีมและผู้บริหาร ฉันต้องการดูกราฟ Sprint Burndown, Burnup, Team Velocity และรายงานความคืบหน้า Portfolio Rollup ระดับ Epic/Feature เพื่อติดตามความคืบหน้าและพยากรณ์การส่งมอบ
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ทีมมีข้อมูล Snapshot รายวันของ `remaining_work` และ `completed_work` ใน Sprint ปัจจุบัน
  - **When** ผู้มีสิทธิ์เปิดหน้า Analytics
  - **Then** ระบบแสดงกราฟ **Burndown** (เทียบเส้น Ideal Trend), **Burnup** (งานเสร็จสะสมเทียบ Total Scope) และ **Velocity** (ผลรวม Story Points ของ Story ที่ `CLOSED` ย้อนหลังราย Sprint)
  - **Given** Executive เปิดหน้า Portfolio Rollup
  - **When** ดูรายการ Epic และ Feature ข้ามทีม/โปรเจกต์
  - **Then** ระบบแสดงเปอร์เซ็นต์ความคืบหน้าจาก Story Points และจำนวนงานที่ปิดแล้ว โดยกรองข้อมูลเฉพาะทีม/โปรเจกต์ที่ผู้ใช้มีสิทธิ์มองเห็น

### US-24: หน้าจอ "งานของฉัน (My Work)" แยกกลุ่มตาม Project สำหรับคนทำงาน
- **Personas**: Team Member, Cross-Team Specialist, Project Manager / Team Lead
- **Story**: ในฐานะคนทำงานที่อาจสังกัดหลาย Project พร้อมกัน ฉันต้องการหน้าจอส่วนตัว (My Work) ที่แสดงงานทั้งหมดที่ได้รับมอบหมายให้ฉันโดยจัดกลุ่มแยกตามแต่ละ Project เพื่อจัดการและอัปเดตงานของตนเองได้ครบในที่เดียว
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้สังกัด Project A และ Project B และมี Task/Story/Bug ที่ได้รับมอบหมายในทั้ง 2 โปรเจกต์
  - **When** ผู้ใช้เปิดหน้า **"งานของฉัน (My Work)"**
  - **Then** ระบบแสดงเฉพาะงานที่มอบหมายให้ผู้ใช้คนนั้น (บังคับกรองสิทธิ์ฝั่งเซิร์ฟเวอร์ตาม `SECURITY-08`) โดยจัดกลุ่มชัดเจนแยกตาม Project (เช่น Section ของ Project A และ Section ของ Project B) พร้อมแสดงสถานะคอลัมน์, Priority, Sprint, `planned_start_date`/`due_date` และผลรวม `remaining_work` ของแต่ละโปรเจกต์
  - **Given** ผู้ใช้ต้องการปรับชั่วโมงหรือแตก Task ย่อยของตนเองจากหน้า My Work
  - **When** ผู้ใช้กดเปิดรายละเอียดการ์ดหรืออัปเดต `remaining_work` / `completed_work` / ช่วงวันที่
  - **Then** ระบบตรวจสอบสิทธิ์ของ Role ในโปรเจกต์นั้นแล้วบันทึกการอัปเดต พร้อมคำนวณชั่วโมงรวมและสถานะการซ้อนทับใหม่ทันที

### US-25: ตรวจจับและแสดงภาพการซ้อนทับของงานข้าม Project เพื่อประเมินงานของตนเอง (Work Overlap View)
- **Personas**: Team Member, Cross-Team Specialist, Project Manager / Team Lead
- **Story**: ในฐานะคนทำงาน (และหัวหน้าทีมที่ช่วยดูแลภาระงาน) ฉันต้องการเห็นมุมมอง Timeline/Calendar ที่ชี้ให้เห็นการซ้อนทับของงาน (Work Overlap) ข้ามทุก Project พร้อมภาระชั่วโมงรวมเทียบกับกำลังการผลิตของฉัน เพื่อให้ประเมินเวลาและความเป็นไปได้ของงานตนเองได้อย่างชัดเจน
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้มี Task 1 ใน Project A ช่วงวันที่ 10–14 (`remaining_work = 20 ชม.` เฉลี่ย 4 ชม./วัน) และมี Task 2 ใน Project B ช่วงวันที่ 12–16 (`remaining_work = 25 ชม.` เฉลี่ย 5 ชม./วัน) ขณะที่กำลังการผลิตปกติคือ 8 ชม./วัน
  - **When** ผู้ใช้เปิดแท็บ **Overlap Timeline / Workload Calendar** ในหน้า My Work
  - **Then** ระบบแสดงแถบงานแยกตาม Project บนแกนเวลาเดียวกัน และไฮไลต์ช่วงวันที่ **12–14** เป็นช่วง **งานซ้อนทับและเกินกำลัง (Overlap & Overload: 9 ชม./วัน > 8 ชม./วัน)** พร้อมสรุปรายการงานที่ชนกันในวันนั้น
  - **Given** งานบางชิ้นไม่ได้ระบุ `planned_start_date` หรือ `due_date` รายชิ้น แต่ผูกอยู่กับ `sprint_iteration`
  - **When** ระบบคำนวณการซ้อนทับ
  - **Then** ระบบใช้ช่วง `start_date`–`end_date` ของ Sprint นั้นเป็นช่วงเวลา Fallback พร้อมป้ายกำกับชัดเจนว่าเป็นช่วงเวลาตาม Sprint (และหักวันหยุดทีม/วันลาส่วนตัวออกจากการคำนวณกำลังการผลิตสุทธิด้วย)
  - **Given** PM / Team Lead เปิดดูภาพรวมทีมและมีสิทธิ์ดูภาระงานสมาชิก
  - **When** สมาชิกในทีมมีภาระงานซ้อนทับกับโปรเจกต์อื่นที่สมาชิกสังกัดอยู่
  - **Then** ระบบแสดงตัวชี้วัดภาระงานรวม (Aggregate Busy/Overload Indicator) โดยไม่เปิดเผยรายละเอียดชื่อ/เนื้อหางานลับของโปรเจกต์อื่นที่ PM คนนั้นไม่มีสิทธิ์มองเห็น (`SECURITY-08`)

---

## Feature Group 5: บอร์ด Kanban 2 มิติ, LexoRank O(1) และ Pragmatic DnD (FR-05)

### US-16: ตั้งค่าคอลัมน์บอร์ด (Soft WIP Limit) และ Custom Swimlanes
- **Personas**: Team Lead, System Admin
- **Story**: ในฐานะหัวหน้าทีมหรือ Admin ฉันต้องการกำหนดคอลัมน์สถานะ (พร้อมค่า WIP Limit) และสร้าง Custom Swimlanes (เช่น Expedite, Standard, Low) บนบอร์ดของทีม เพื่อสะท้อนขั้นตอนการทำงานจริง
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** Team Lead มีสิทธิ์ `board.configure` ในทีมนั้น
  - **When** เพิ่ม/แก้ไข/เรียงลำดับคอลัมน์ (เช่น To Do, In Progress WIP=5, Review WIP=3, Done) และกำหนด Swimlanes (เช่น Expedite, Standard)
  - **Then** โครงสร้างตารางกริด 2 มิติ (`board_columns` × `swimlanes`) ของทีมถูกบันทึกและอัปเดตบนหน้าบอร์ดของสมาชิกทุกคน

### US-17: ลากวางการ์ด 2 มิติด้วย Pragmatic DnD พร้อม Soft WIP Warning และ LexoRank O(1)
- **Personas**: Team Member, Team Lead, Cross-Team Specialist
- **Story**: ในฐานะผู้ใช้งานบอร์ด ฉันต้องการลากวางการ์ดทั้งภายในเซลล์เดียวกันและข้ามคอลัมน์/Swimlane ได้อย่างลื่นไหล โดยมีเส้นบอกตำแหน่ง (Drop Indicator) และการเตือนเมื่อเกิน WIP Limit
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้ลากการ์ดไปจ่อบนพื้นที่ว่างของเซลล์ (1 Drop Target) หรือจ่อขอบบน/ขอบล่างของการ์ดเป้าหมาย (2 Drop Targets พร้อม Sticky Hitbox)
  - **When** ปล่อยการ์ดลงในตำแหน่งเป้าหมาย (ครอบคลุมทั้ง 4 กรณีของ `monitorForElements`)
  - **Then** ระบบคำนวณ LexoRank ใหม่ด้วย `rankBetween(before, after)` (หรือ Step-down สำหรับ Open Bounds ด้านบนสุด) และส่งคำสั่ง `UPDATE` ไปยัง PostgreSQL เพียง **1 แถว (O(1))**
  - **Given** คอลัมน์เป้าหมายมีจำนวนการ์ดถึงค่า `wip_limit` แล้ว
  - **When** ผู้ใช้ลากการ์ดใบใหม่เข้าไปวางในคอลัมน์นั้น
  - **Then** ระบบยอมให้วางการ์ดได้สำเร็จพร้อมแสดงแถบแจ้งเตือนสีเหลือง/แดง (Soft Warning) บนหัวคอลัมน์ว่าจำนวนการ์ดเกิน WIP Limit

### US-18: เรียงลำดับการ์ดขณะเปิด Filter โดยไม่ทำให้ลำดับการ์ดที่ซ่อนเสียหาย (Filter-Safe LexoRank)
- **Personas**: Team Member, Team Lead
- **Story**: ในฐานะผู้ใช้ที่เปิด Filter กรองดูเฉพาะงานบางส่วน (เช่น เฉพาะงานของตนเองหรือ Priority สูง) ฉันต้องการลากสลับลำดับการ์ดได้โดยไม่ทำให้ลำดับของการ์ดใบอื่นที่ถูกซ่อนอยู่เพี้ยนเมื่อปิด Filter
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** คอลัมน์หนึ่งมีการ์ด 5 ใบ `[A, B, C, D, E]` เรียงตาม `rank_code` (`COLLATE "C"`) และผู้ใช้เปิด Filter ทำให้เห็นเฉพาะ `[A, C, E]`
  - **When** ผู้ใช้ลากการ์ด `E` มาวางระหว่าง `A` กับ `C`
  - **Then** ระบบคำนวณ `newRank = rankBetween(A.rank, C.rank)` และอัปเดตเฉพาะแถวของ `E` เพียง 1 แถว โดยไม่แก้ไข `rank_code` ของ `B` และ `D` ทำให้เมื่อยกเลิก Filter ลำดับสัมพัทธ์ของการ์ดที่ถูกซ่อนยังคงสอดคล้องเดิม (`A < ... < C < D`)
  - **Given** มีการแทรกซ้ำจุดเดิมจนส่วน Minor ของ LexoRank ยาวเกิน 24 ตัวอักษร
  - **When** Background Rebalancer Worker ทำงาน
  - **Then** Worker คำนวณชุด `rank_code` ใหม่ที่เว้นระยะห่างเท่ากันทั้งคอลัมน์ใน Transaction เดียวโดยยังคงลำดับการ์ดเดิมทุกประการ

### US-19: สลับโหมด Swimlane ระหว่าง Custom Swimlanes และ Dynamic Grouping
- **Personas**: Team Lead, Executive, Team Member
- **Story**: ในฐานะหัวหน้าทีมหรือผู้ใช้งาน ฉันต้องการสลับแกนแนวนอนของบอร์ดระหว่าง Custom Swimlanes และ Dynamic Grouping (แยกแถวตามผู้รับผิดชอบ, Parent Story หรือ Priority) เพื่อวิเคราะห์งานได้หลายมิติ
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้เปิดบอร์ด Kanban ของทีมในโหมดเริ่มต้น (Custom Swimlanes)
  - **When** ผู้ใช้เปลี่ยนตัวเลือก Group By เป็น `Assignee` (หรือ `Parent Story` / `Priority`)
  - **Then** บอร์ดจัดกลุ่มแถวแนวนอนใหม่ทันทีตามเกณฑ์ที่เลือก โดยยังคงคอลัมน์สถานะและลำดับ `rank_code` เดิมของแต่ละการ์ด และหากลากการ์ดข้ามแถวในโหมด `Assignee` (สำหรับผู้มีสิทธิ์ Reassign) ระบบจะอัปเดต `assignee_id` และ Capacity Bar ให้สอดคล้องกัน

---

## Feature Group 6: การทำงานร่วมกันแบบเรียลไทม์และ WebSocket Sync (FR-06)

### US-20: Optimistic UI Update พร้อมจัดการ Version Conflict และ Rollback
- **Personas**: Team Member, Team Lead, Cross-Team Specialist
- **Story**: ในฐานะผู้ใช้ที่ลากการ์ดบนบอร์ดที่มีคนใช้งานพร้อมกัน ฉันต้องการให้หน้าจอตอบสนองทันทีโดยไม่ต้องรอเซิร์ฟเวอร์ และหากมีการแก้ไขชนกันให้ระบบย้อนคืนการ์ดอย่างปลอดภัยพร้อมแจ้งเตือนที่เข้าใจง่าย
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้ A ลากการ์ด X (ที่มี `version = 5`) ไปยังคอลัมน์ Review
  - **When** ปล่อยการ์ด
  - **Then** หน้าจอของ A ย้ายการ์ดทันที (Optimistic UI) และส่ง Mutation พร้อม `version = 5` ไปยัง Backend
  - **Given** ผู้ใช้ B ได้แก้ไขการ์ด X ตัดหน้าจนฐานข้อมูลเพิ่มเป็น `version = 6` แล้ว
  - **When** คำสั่งของ A (`version = 5`) มาถึง Backend
  - **Then** คำสั่ง `UPDATE ... WHERE id = X AND version = 5` กระทบ 0 แถว Backend ตอบกลับ `409 Conflict` และหน้าจอของ A ทำ **Rollback** การ์ด X กลับสู่ตำแหน่งล่าสุดพร้อมแสดงข้อความแจ้งเตือน (ตามภาษา TH/EN ที่เลือก)
  - **Given** ผู้ใช้ A และ B วางการ์ดคนละใบลงช่องเดียวกันพร้อมกันจนชน Unique Constraint `(column_id, rank_code)`
  - **When** Backend ตรวจพบ Collision
  - **Then** Backend อ่านเพื่อนบ้านล่าสุดและ Retry คำนวณ LexoRank ใหม่อัตโนมัติจนบันทึกสำเร็จโดยไม่เกิด Rank ซ้ำ

### US-21: รับอัปเดตบอร์ดแบบเรียลไทม์ผ่าน WebSocket ที่กรองตามสิทธิ์ผู้ใช้
- **Personas**: ทุก Persona
- **Story**: ในฐานะผู้ใช้งานที่เปิดบอร์ดเดียวกับทีม ฉันต้องการเห็นการเคลื่อนไหวของการ์ดและ Capacity Bar ที่เพื่อนร่วมทีมแก้ไขแบบเรียลไทม์ โดยได้รับเฉพาะ Event ของข้อมูลที่ฉันมีสิทธิ์มองเห็นเท่านั้น
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้ A และ B เปิดบอร์ดของทีมเดียวกันอยู่ โดย A มีสิทธิ์ `TEAM_ONLY` ส่วนผู้ใช้ C มีสิทธิ์ `OWN_ONLY`
  - **When** B ย้ายการ์ดที่มอบหมายให้ B จาก `To Do` ไป `In Progress`
  - **Then** เซิร์ฟเวอร์ตรวจสอบสิทธิ์การส่ง Event: หน้าจอของ A ได้รับ WebSocket Event และอัปเดตการ์ดทันที ส่วน C ไม่ได้รับข้อมูลการ์ดของ B ผ่าน WebSocket (`SECURITY-08`)

### US-22: กู้คืนสถานะบอร์ดโดยไม่สูญเสียข้อมูลเมื่อเปิดบอร์ดหรือเครือข่ายหลุด (Replay Queue)
- **Personas**: ทุก Persona
- **Story**: ในฐานะผู้ใช้งานที่อาจประสบปัญหาอินเทอร์เน็ตหลุดชั่วคราว ฉันต้องการให้บอร์ดแจ้งสถานะการเชื่อมต่อและซิงค์ข้อมูลกลับมาสมบูรณ์ครบทุกการเปลี่ยนแปลงโดยไม่ตกหล่นเมื่อเน็ตกลับมา
- **INVEST**: Independent ✅ | Negotiable ✅ | Valuable ✅ | Estimable ✅ | Small ✅ | Testable ✅
- **Acceptance Criteria**:
  - **Given** ผู้ใช้เปิดหน้าบอร์ดครั้งแรก
  - **When** ระบบโหลดข้อมูลบอร์ด
  - **Then** ระบบแสดงผลจาก Initial Fetch ทันที จากนั้นเปิด WebSocket โดยพัก Event ลง Queue Buffer → ส่ง Second HTTP Snapshot Fetch → Replay เฉพาะ Event ที่ `event.version > snapshot.version` → เข้าสู่โหมดรับ Event สด (ไม่มีช่องว่าง Race Condition)
  - **Given** การเชื่อมต่อ WebSocket ของผู้ใช้ขาดหายชั่วคราวและกลับมาเชื่อมต่อได้ใหม่
  - **When** Client ตรวจพบ Reconnect
  - **Then** Client ดำเนินการครบ 4 ขั้น: (1) พัก WS Event ขาเข้าลง Queue Buffer → (2) ดึง Full Board Snapshot ผ่าน HTTP → (3) ทับ Local State ด้วย Snapshot → (4) Replay เฉพาะ Event ใน Queue ที่ `version > snapshot.version` แล้วกลับสู่โหมดเรียลไทม์ปกติ (Graceful Degradation ตาม `RESILIENCY-10`)

---

## ตารางจับคู่ Persona กับ User Stories (Persona-to-Story Mapping)

| Persona | User Stories ที่เกี่ยวข้อง |
|---|---|
| **System Admin** | US-01, US-02, US-03, US-04, US-05, US-11, US-16, US-21, US-22, US-23 |
| **Executive / Department Manager** | US-01, US-02, US-03, US-07, US-08, US-15, US-19, US-21, US-22 |
| **Project Manager (PM) / Team Lead** | US-01, US-02, US-03, US-07, US-08, US-10, US-11, US-12, US-13, US-14, US-15, US-16, US-17, US-18, US-19, US-20, US-21, US-22, US-23, US-24, US-25 |
| **Team Member** | US-01, US-02, US-03, US-06, US-08, US-09, US-10, US-11, US-12, US-17, US-18, US-19, US-20, US-21, US-22, US-23, US-24, US-25 |
| **Cross-Team Specialist / Custom Role** | US-01, US-02, US-03, US-06, US-09, US-10, US-12, US-17, US-20, US-21, US-22, US-23, US-24, US-25 |

---

## ตารางตรวจสอบความเชื่อมโยงกับ Requirements (Traceability Matrix)

| รหัส FR / NFR | User Stories ที่รองรับ |
|---|---|
| **FR-01** (Auth, User Mgmt, TOTP MFA, i18n) | US-01, US-02, US-03 |
| **FR-02** (Multi-Team/Project, Project Creation & Invite, Custom Role Matrix, View Switcher) | US-04, US-05, US-06, US-07, US-23 |
| **FR-03** (4-Level Hierarchy, Dual-Mode Bug, Hygiene, Discussion/History) | US-08, US-09, US-10, US-11 |
| **FR-04** (Sprint Capacity, Copy Capacity, Rebalancing, Charts/Rollup, My Work by Project & Overlap) | US-12, US-13, US-14, US-15, US-24, US-25 |
| **FR-05** (2D Board, Soft WIP, LexoRank O(1), Filter-Safe, Dual Swimlanes) | US-16, US-17, US-18, US-19 |
| **FR-06** (Optimistic UI/Locking, Permission-Filtered WS, Replay Queue) | US-20, US-21, US-22 |
| **NFR-02 / NFR-03 / NFR-04** (Security, Resiliency, PBT Scenarios) | US-01, US-02, US-04, US-06, US-11, US-14, US-17, US-18, US-20, US-21, US-22, US-23, US-25 |
