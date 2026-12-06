# คำถามเพื่อยืนยันและขยายความต้องการของระบบ (Requirements Clarification Questions)

ระบบได้วิเคราะห์ความต้องการจากข้อความของคุณและพิมพ์เขียวใน `Detail/Requiment.md` เรียบร้อยแล้ว กรุณาตอบคำถามด้านล่างโดยใส่ตัวอักษรตัวเลือกหลังแท็ก `[Answer]:` ของแต่ละข้อ (หากต้องการระบุเพิ่มเติมหรือไม่มีตัวเลือกที่ตรงใจ ให้เลือกตัวเลือก "อื่นๆ" แล้วพิมพ์รายละเอียดต่อท้ายแท็ก `[Answer]:`)

---

## Question 1
ระบบควรรองรับวิธีการเข้าสู่ระบบ (Authentication) แบบใด?

A) อีเมลและรหัสผ่าน (Email & Password) ภายในระบบเอง พร้อมระบบจัดการบัญชีผู้ใช้โดย Admin

B) เข้าสู่ระบบผ่านผู้ให้บริการภายนอก (SSO / OAuth เช่น Google หรือ Microsoft Entra ID)

C) รองรับทั้งอีเมล/รหัสผ่าน และ SSO / OAuth (Google / Microsoft)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 2
สำหรับ **สมาชิกทีมทั่วไป (Member)** เมื่อเข้าสู่ระบบแล้ว ขอบเขตการมองเห็นงานควรเป็นแบบใด?

A) จำกัดสิทธิ์เด็ดขาดระดับข้อมูล (Strict Isolation): เห็นเฉพาะ Task/Bug ที่ได้รับมอบหมายให้ตนเอง (พร้อมบริบทชื่อ User Story/Feature แม่) ไม่สามารถเปิดดูงานของเพื่อนร่วมทีมคนอื่นได้

B) แสดงเฉพาะงานของตนเองเป็นค่าเริ่มต้น (My Work Default): เมื่อเข้าบอร์ดจะกรองแสดงเฉพาะงานของตนเองอัตโนมัติ แต่สามารถสลับ/ปลดตัวกรองเพื่อดูงานของเพื่อนร่วมทีมในทีมเดียวกันได้ (แบบอ่านอย่างเดียวหรือแก้ไขได้เฉพาะงานตัวเอง)

C) เห็นบอร์ดของทั้งทีมที่สังกัดได้ แต่แก้ไข/ลากย้ายสถานะได้เฉพาะงานที่ได้รับมอบหมายให้ตนเองเท่านั้น

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: C แต่การปรับแก้เพิ่มลดให้เป็นไปตรมสิทธิ์ ที่ให้เพราะการแตกการ์ดเพื่อประเมิณงานตนเองถือว่าต้องทำด้วยตัวเเองแบ่งการให้สิทธิ์สามารถ custom ตาม role ได้ permision การมองเห็นเช่นกัน 

---

## Question 3
โครงสร้างบทบาทสิทธิ์ (Roles) สำหรับหัวหน้าทีมและการสังกัดทีมควรเป็นแบบใด?

A) 3 ระดับ (Admin, Team Lead, Member) โดย 1 คนสังกัดได้ 1 ทีม: หัวหน้าทีมเห็นภาพรวมและจัดการงาน/Capacity ของทีมตนเองได้ทั้งหมด และสลับมุมมองระหว่าง "งานของฉัน" กับ "ภาพรวมทีม/รายบุคคล" ได้

B) 3 ระดับ (Admin, Team Lead, Member) โดยรองรับ **1 คนสังกัดได้หลายทีม** (สอดคล้องกับหัวข้อ 3.1 ที่แบ่งชั่วโมงข้ามทีมได้) และสามารถมีบทบาทแยกตามแต่ละทีมได้

C) 4 ระดับ (Admin, Executive/Department Manager, Team Lead, Member) รองรับหลายทีม โดย Executive/Manager สามารถดูภาพรวมข้ามทุกทีม (Cross-Team Overview) และรายงาน Rollup ระดับ Epic/Feature ได้

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: 4

---

## Question 4
ตามกฎ Hierarchy Hygiene ในหัวข้อ 2.3 ของ `Detail/Requiment.md` ต้องการกำหนดตำแหน่งของ **Bug** ในโครงสร้างลำดับชั้นอย่างไร?

A) จัด Bug ให้อยู่ระดับเดียวกับ Task (ผูกใต้ User Story/PBI และเก็บชั่วโมง Remaining Work เพื่อนำไปคำนวณ Capacity Bar และ Burndown Chart)

B) จัด Bug ให้อยู่ระดับเดียวกับ PBI/User Story (ผูกใต้ Feature ประเมินด้วย Story Points และสามารถแตก Task ย่อยภายใต้ Bug ได้)

C) รองรับทั้ง 2 แบบ โดยกำหนดค่าได้ตามระดับทีมหรือเลือกได้ตอนสร้าง Bug (มีกฎป้องกันการนับชั่วโมงซ้ำตามหลัก Leaf-Level)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: C

---

## Question 5
เมื่อผู้ใช้ลากการ์ดเข้าคอลัมน์บนบอร์ด Kanban จนจำนวนการ์ดเกินค่า **WIP Limit** ที่กำหนดไว้ ระบบควรทำงานอย่างไร?

A) Soft Warning: แจ้งเตือนด้วยสี/ข้อความบนคอลัมน์ แต่ยังอนุญาตให้วางการ์ดได้

B) Hard Block: ปฏิเสธการวางการ์ดทั้งฝั่งหน้าจอและ Backend (Rollback การ์ดกลับตำแหน่งเดิมพร้อมแจ้งเหตุผล)

C) Role-based Override: บล็อกไม่ให้ Member วางการ์ดเกิน WIP Limit แต่ให้ Team Lead / Admin สามารถยืนยันเพื่อวางเกินขีดจำกัดได้

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 6
รูปแบบ **Swimlanes (แกนแนวนอน)** บนบอร์ด Kanban 2 มิติ ควรทำงานแบบใด?

A) แบบกำหนดเองตามบอร์ด (Custom Swimlanes เช่น Expedite, Standard, Low Priority ตามตาราง `swimlanes` ในฐานข้อมูล) โดยลากการ์ดย้ายข้าม Swimlane ได้

B) แบบจัดกลุ่มอัตโนมัติ (Dynamic Grouping) ให้ผู้ใช้เลือกสลับแถวตาม ผู้รับผิดชอบ (Assignee), Parent User Story, หรือระดับความสำคัญ (Priority) ได้

C) รองรับทั้ง 2 แบบ: ใช้ Custom Swimlanes เป็นค่าหลัก และมีโหมดสลับมุมมองการจัดกลุ่มแบบ Dynamic (เช่น ดูแยกตามรายคนสำหรับหัวหน้าทีม)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: C

---

## Question 7
ขอบเขตฟีเจอร์ที่ต้องการสร้างในรอบการพัฒนานี้คือระดับใด?

A) Full Blueprint: พัฒนาครบทุกความสามารถใน `Detail/Requiment.md` ทั้ง 5 ระยะ + ระบบ Auth/RBAC + กราฟ Burndown/Burnup/Velocity + Orphan Check + Discussion/History + Test Case/Build links

B) Core System (แนะนำ): พัฒนาครบแกนหลักทั้ง 5 ระยะ (Hierarchy 4 ระดับ, LexoRank + Rebalancing, Sprint Capacity + Copy Capacity, บอร์ด 2 มิติ Pragmatic DnD + Filter-safe, Real-time WebSocket + Optimistic Locking) + Auth/RBAC + กราฟ Burndown/Burnup/Velocity + Discussion/History (ยังไม่รวมโมดูล Test Case Management และ Integrated in Build)

C) Focused MVP: เริ่มจาก Auth/RBAC + Hierarchy 4 ระดับ + บอร์ด 2 มิติ (Pragmatic DnD + LexoRank) + Sprint Capacity Bar พื้นฐานก่อน (ค่อยเพิ่ม Real-time WebSocket Replay Queue และกราฟพยากรณ์ในเฟสถัดไป)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: B

---

## Question 8
ต้องการเลือกใช้ชุดเทคโนโลยี (Tech Stack) ใดในการพัฒนา? (อ้างอิงจากพิมพ์เขียวที่ใช้ PostgreSQL และ `@atlaskit/pragmatic-drag-and-drop`)

A) Monorepo TypeScript: React (Vite) + Tailwind CSS + Zustand (Frontend) และ Node.js (Fastify หรือ NestJS) + Prisma/Drizzle + WebSocket + PostgreSQL (Backend)

B) Next.js (App Router, TypeScript) + Custom WebSocket Server (หรือ Socket.IO) + Prisma/Drizzle + PostgreSQL

C) React (Vite, TypeScript) Frontend + Python (FastAPI + WebSocket + SQLAlchemy) + PostgreSQL Backend

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]:  A

---

## Question 9
สภาพแวดล้อมการรัน/ติดตั้งระบบ (Deployment Target) และขนาดผู้ใช้งานที่คาดไว้คือแบบใด?

A) รันในเครื่องหรือเซิร์ฟเวอร์ภายในผ่าน Docker Compose (รองรับการใช้งานระดับทีม 10–100 คน)

B) เตรียมพร้อมสำหรับ Cloud Deployment (AWS / GCP / Kubernetes พร้อม Docker) รองรับองค์กรขนาดกลาง 100–500 คน

C) ติดตั้งบน On-Premises Server ภายในองค์กร (ไม่มีการเชื่อมต่อ Cloud ภายนอก)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A เริ่มต้นทำใช้เอง host ใช้ภายนอกเองก่อน 

---

## Question 10
ต้องการให้ภาษาหลักของส่วนติดต่อผู้ใช้ (UI Language) เป็นแบบใด?

A) ภาษาไทย (Thai UI) โดยคงคำศัพท์เฉพาะทาง Agile/DevOps เป็นภาษาอังกฤษตามมาตรฐาน (เช่น Sprint, Backlog, Story Points, WIP Limit, Swimlane)

B) ภาษาอังกฤษทั้งหมด (English UI)

C) รองรับสลับได้ 2 ภาษา (ไทย / อังกฤษ)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: C

---

## Question 11: Security Extensions (Extension Opt-In)
ต้องการบังคับใช้ชุดกฎมาตรฐานความปลอดภัย (**Security Baseline Extension**) สำหรับโปรเจกต์นี้หรือไม่?

A) ใช่ — บังคับใช้กฎความปลอดภัย (SECURITY rules) ทั้งหมดเป็นเงื่อนไขบังคับ (แนะนำสำหรับแอปพลิเคชันระดับ Production ที่มีระบบ Login และสิทธิ์ผู้ใช้)

B) ไม่ — ข้ามกฎความปลอดภัยทั้งหมด (เหมาะสำหรับ PoC, Prototype หรือโปรเจกต์ทดลอง)

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 12: Property-Based Testing Extension (Extension Opt-In)
ต้องการบังคับใช้ชุดกฎ **Property-Based Testing (PBT)** สำหรับโปรเจกต์นี้หรือไม่?

A) ใช่ — บังคับใช้กฎ PBT ทั้งหมดเป็นเงื่อนไขบังคับ (แนะนำสำหรับโปรเจกต์ที่มี Business Logic ซับซ้อน เช่น อัลกอริทึม LexoRank, สูตรคำนวณ Capacity และ State Replay)

B) บางส่วน (Partial) — บังคับใช้กฎ PBT เฉพาะกับ Pure Functions และ Serialization Round-trips (เหมาะสำหรับส่วนคำนวณหลัก เช่น LexoRank และ Capacity Math)

C) ไม่ — ข้ามกฎ PBT ทั้งหมด (ใช้เฉพาะ Unit/Integration tests ปกติ)

D) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A

---

## Question 13: Resiliency Extensions (Extension Opt-In)
ต้องการนำชุดแนวทาง **Resiliency Baseline Extension** มาประยุกต์ใช้กับโปรเจกต์นี้หรือไม่?

**ขอบเขตของ Extension นี้:** การเปิดใช้งานจะนำแนวทางปฏิบัติระดับการออกแบบ (design-time best practices) จาก AWS Well-Architected Framework (Reliability Pillar) มาช่วยชี้นำด้านความทนทานต่อข้อผิดพลาด (Fault Tolerance), ความพร้อมใช้งานสูง (High Availability), การสังเกตการณ์ระบบ (Observability) และการกู้คืนระบบ (Recoverability) ครอบคลุม 15 หัวข้อหลัก ทั้งนี้เป็นเพียงจุดเริ่มต้นเชิงสถาปัตยกรรมเพื่อช่วยวางรากฐานที่ดีตั้งแต่ต้น ไม่ใช่การรับรองมาตรฐาน Production หรือค่า RTO/RPO โดยอัตโนมัติ

A) ใช่ — นำ Resiliency Baseline มาใช้เป็นแนวทางเชิงสถาปัตยกรรมและการออกแบบ (แนะนำสำหรับระบบที่สำคัญต่อการทำงานขององค์กร)

B) ไม่ — ข้าม Resiliency Baseline (เหมาะสำหรับโปรเจกต์ที่เน้นความรวดเร็วในการพัฒนาและปรับแก้มากกว่าความซับซ้อนด้านโครงสร้างพื้นฐาน)

C) อื่นๆ (โปรดระบุรายละเอียดหลังแท็ก `[Answer]:` ด้านล่าง)

[Answer]: A
