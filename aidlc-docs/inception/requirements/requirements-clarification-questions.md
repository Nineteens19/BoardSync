# คำถามเพิ่มเติมเพื่อความชัดเจนและการตั้งค่า Resiliency Baseline (Requirements Clarification Questions)

จากการตรวจคำตอบใน `requirement-verification-questions.md` พบจุดที่ต้องยืนยันเพิ่มเติม 2 ประเด็น (คำตอบข้อ Q3 ที่ระบุเป็นตัวเลข `4` และรายละเอียด Custom Role/Permission จากข้อ Q2) รวมถึงคำถามบังคับจาก **Resiliency Baseline Extension** ที่คุณเลือกเปิดใช้งาน (ตามกฎของ AI-DLC ระบบจะไม่ตัดสินใจแทนผู้ใช้ในเรื่อง RTO/RPO, Change Management, CI/CD, Rollback และ Incident Response)

กรุณาตอบคำถามด้านล่างโดยใส่ตัวอักษรตัวเลือกหลังแท็ก `[Answer]:` ของแต่ละข้อครับ

---

## Question 1 (ยืนยันคำตอบข้อ Q3 เดิม)
ในคำถามข้อ Q3 เดิม คุณระบุคำตอบเป็น `4` ซึ่งไม่ตรงกับตัวอักษร A/B/C/D เพื่อไม่ให้ระบบตีความคลาดเคลื่อน กรุณายืนยันว่าโครงสร้างบทบาทตั้งต้น (Default Roles) ที่ต้องการคือข้อใด?

A) 4 ระดับตั้งต้น (**Admin, Executive/Department Manager, Team Lead, Member**) รองรับ 1 คนสังกัดได้หลายทีม โดย Executive/Manager ดูภาพรวมข้ามทุกทีมและรายงาน Rollup ระดับ Epic/Feature ได้ (ตรงกับตัวเลือก C เดิม)

B) 3 ระดับตั้งต้น (**Admin, Team Lead, Member**) รองรับ 1 คนสังกัดได้หลายทีม

C) 3 ระดับตั้งต้น (**Admin, Team Lead, Member**) แบบ 1 คนสังกัดได้ 1 ทีม

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 2 (ขยายความข้อ Q2: ระบบ Custom Role และ Permission Matrix)
จากที่คุณระบุเพิ่มเติมในข้อ Q2 ว่า **"การปรับแก้/เพิ่ม/ลดการ์ด (เช่น การแตกการ์ดเพื่อประเมินงานตนเอง) และ Permission การมองเห็น ต้องสามารถ Custom ตาม Role ได้"** ต้องการให้ระบบสิทธิ์ Custom Role ทำงานแบบใด?

A) **Permission Matrix แบบยืดหยุ่นเต็มรูปแบบ (แนะนำ)**: Admin สามารถสร้าง/แก้ไข Role เองได้ และติ๊กกำหนดสิทธิ์แยกตามหมวดหมู่ ได้แก่ (1) **ขอบเขตการมองเห็น (Visibility Scope)**: `OWN_ONLY` / `TEAM_ONLY` / `ALL_TEAMS`, (2) **สิทธิ์จัดการงาน**: สร้าง/แตก Task จาก Story, แก้ไข/ย้าย/ลบงานของตนเอง vs งานทั้งทีม, จัดการ Story/Feature/Epic, และ (3) **สิทธิ์จัดการบอร์ด/Sprint**: จัดการ Capacity, ตั้งค่า Columns/WIP/Swimlanes, ดูภาพรวมข้ามทีม โดยกำหนด Role ให้ผู้ใช้แยกตามทีมได้

B) **Preset Roles ที่ปรับแก้ Permission ได้**: ใช้ Role มาตรฐาน 4 ระดับ (Admin, Executive, Team Lead, Member) โดยไม่สร้าง Role ใหม่ แต่ให้ Admin เปิด-ปิด Toggle สิทธิ์การมองเห็นและการสร้าง/แก้ไข/ลบการ์ดของแต่ละ Role ได้

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 3: เป้าหมาย RTO/RPO และกลยุทธ์ Disaster Recovery (RESILIENCY-02)
เป้าหมายระยะเวลาการกู้คืนระบบ (**RTO**) และขอบเขตข้อมูลที่ยอมรับให้สูญหายได้สูงสุด (**RPO**) ของระบบนี้คือระดับใด? (ใช้กำหนดกลยุทธ์ DR และการสำรองข้อมูล)

A) **RPO/RTO ระดับชั่วโมง — Backup & Restore**: ต้นทุนต่ำสุด สำรองข้อมูลอัตโนมัติ (เช่น PostgreSQL backup รายชั่วโมง/รายวัน) เมื่อระบบล่มจะนำ Container/IaC ขึ้นใหม่แล้ว Restore จาก Backup (เหมาะสำหรับระบบที่รัน Self-hosted Docker Compose ในระยะเริ่มต้น)

B) **RPO/RTO หลักสิบนาที — Pilot Light**: ข้อมูล Sync อยู่ตลอดเวลา แต่ฝั่ง Compute สำรองปิดไว้และเปิดเมื่อ Failover

C) **RPO/RTO หลักนาที — Warm Standby**: ข้อมูล Sync ตลอดเวลา และมีระบบสำรองรันแบบลดขนาดพร้อมขยายเมื่อ Failover

D) **RPO/RTO เกือบ Real-time — Multi-site Active/Active**: ต้นทุนสูงสุด รันหลาย Region พร้อมกันแบบ Zero-downtime

E) **N/A (Single-region Multi-zone)**: ไม่ต้องการ Cross-region DR ใช้ความพร้อมใช้งานแบบ Multi-zone ภายใน Region เดียว

F) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: E

---

## Question 4: กระบวนการจัดการการเปลี่ยนแปลงระบบ (Change Management — RESILIENCY-03)
การอัปเดต/ปล่อยเวอร์ชันขึ้นใช้งานจริง (Production Changes) ควรใช้กระบวนการ Change Management แบบใด?

A) ใช้กระบวนการที่มีอยู่แล้วขององค์กร (โปรดระบุชื่อเครื่องมือ/กระบวนการ เช่น ServiceNow, Jira Change, CAB หลังแท็ก `[Answer]:`)

B) ยังไม่มีกระบวนการที่เป็นทางการ — ให้ AI-DLC เสนอแนวทาง Change Management แบบกระชับ (Change Record + PR Approval + Rollback Note) เพื่อนำไปใช้งาน

C) N/A — ระบบนี้ได้รับการยกเว้นจากกระบวนการ Change Management แบบทางการ (เช่น ใช้ภายในทีม/เริ่มทำใช้เองก่อน โดยให้บันทึกเหตุผลไว้ในเอกสาร)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: C

---

## Question 5: เครื่องมือ CI/CD และการ Deploy อัตโนมัติ (RESILIENCY-04)
ต้องการใช้เครื่องมือ CI/CD แบบใดสำหรับการ Build, Test (รวม PBT และ Security Scan) และ Deploy?

A) ใช้ CI/CD Pipeline ที่มีอยู่แล้ว (โปรดระบุเครื่องมือ เช่น GitHub Actions, GitLab CI, Jenkins หลังแท็ก `[Answer]:`)

B) ยังไม่มี Pipeline — ให้ AI-DLC ออกแบบและเสนอ CI/CD Pipeline ที่เหมาะสม (เช่น GitHub Actions + Docker Build/Test)

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: B เตรียมเอาขึ้น git ได้เลย

---

## Question 6: กลไกการย้อนกลับเวอร์ชันเมื่อ Deploy ล้มเหลว (Rollback Mechanism — RESILIENCY-04)
หากการปล่อยเวอร์ชันใหม่เกิดปัญหา ต้องการใช้กลไก Rollback แบบใด?

A) Redeploy เวอร์ชันก่อนหน้า (Version-pinned Docker image / Artifact rollback)

B) Blue/Green Swap กลับไปยัง Environment ก่อนหน้า

C) Canary Auto-rollback อัตโนมัติเมื่อ Health Check หรือ Metric ผิดปกติ

D) Database-aware Rollback (รองรับการ Rollback เวอร์ชันแอปควบคู่กับแผนย้อนกลับ Schema/Migration ของ PostgreSQL)

E) ใช้ขั้นตอน Rollback ที่มีอยู่แล้วขององค์กร (โปรดระบุอ้างอิงหลังแท็ก `[Answer]:`)

F) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 7: รูปแบบการปล่อยเวอร์ชัน (Deployment Style — RESILIENCY-04)
รูปแบบการ Deploy ใดที่เหมาะสมกับระดับความเสี่ยงและแนวทาง Self-hosted Docker Compose ของคุณ?

A) Direct / In-place Deployment (อัปเดต Container ชุดเดิมโดยตรง ต้นทุนต่ำสุด มี Downtime สั้นๆ ช่วงสลับเวอร์ชัน)

B) Rolling Deployment (ทยอยเปลี่ยน Instance ทีละตัว)

C) Blue/Green Deployment (สลับ Traffic ผ่าน Reverse Proxy แบบ Zero-downtime)

D) Canary Deployment (ทยอยแบ่ง Traffic บางส่วนก่อนขยายเต็ม 100%)

E) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 8: โครงสร้างการกระจายโหนด/ภูมิภาค (Regional Topology — RESILIENCY-08)
เนื่องจากในข้อ Q9 คุณระบุว่า **"เริ่มต้นทำใช้เอง host ใช้ภายนอกเองก่อน (Docker Compose)"** ต้องการกำหนด Topology ของระบบไว้อย่างไร?

A) Single-region, Multi-zone (ออกแบบให้รองรับการรัน 2+ Zones เมื่อขยายขึ้น Cloud โดยยังพัฒนาและทดสอบบน Docker Compose ได้)

B) Multi-region Active-Passive (รองรับการสลับ Region เมื่อ Region หลักล่ม)

C) Multi-region Active-Active (รันพร้อมกันหลาย Region)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง เช่น Single-host Self-hosted Docker Compose ในเฟสแรก พร้อมออกแบบ Stateless ให้ขยายเป็น Multi-zone ได้ในอนาคต)

[Answer]: A

---

## Question 9: กระบวนการรับมือเหตุขัดข้อง (Incident Response & COE — RESILIENCY-15)
หากเกิดเหตุระบบขัดข้องหรือเหตุการณ์ด้านความปลอดภัยใน Production ต้องการใช้กระบวนการ Incident Response แบบใด?

A) ใช้กระบวนการ Incident Response ที่มีอยู่แล้วขององค์กร (โปรดระบุเครื่องมือ/แนวทาง เช่น PagerDuty, Internal On-Call หลังแท็ก `[Answer]:`)

B) ยังไม่มีกระบวนการที่เป็นทางการ — ให้ AI-DLC เสนอแนวทาง Incident Response + Correction of Errors (COE / Post-mortem) แบบกระชับสำหรับทีม

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: B
