# Requirements Verification Questions — การล็อกอินด้วย Gmail / Google (Google OAuth 2.0 / OIDC)

กรุณาตอบคำถามด้านล่างโดยพิมพ์ตัวอักษรตัวเลือก (เช่น `A`, `B`, `C`) หลังแท็ก `[Answer]:` ของแต่ละข้อ หากไม่มีตัวเลือกที่ตรงใจ ให้เลือกข้อสุดท้าย (`Other`) แล้วพิมพ์รายละเอียดเพิ่มเติมต่อท้าย `[Answer]:` ครับ

---

## Question 1
เมื่อผู้ใช้กด "เข้าสู่ระบบด้วย Google" ด้วยบัญชี Gmail / Google Workspace ที่ **ยังไม่มีบัญชีใน BoardSync มาก่อน** ควรให้ระบบจัดการอย่างไร?

A) **เฉพาะผู้ใช้ที่ได้รับอนุญาตล่วงหน้า (Pre-provisioned / Invite-Only — แนะนำสำหรับทีม/องค์กร)**: อนุญาตให้ล็อกอินเฉพาะอีเมลที่ Admin สร้างบัญชีไว้แล้ว หรือมีคำเชิญเข้าโปรเจกต์ที่ยังไม่หมดอายุ (ป้องกันบุคคลภายนอกสมัครเอง)

B) **สร้างบัญชีอัตโนมัติเฉพาะโดเมนที่กำหนด (Domain Allowlist Auto-Provisioning)**: สร้างบัญชีใหม่อัตโนมัติเฉพาะอีเมลในโดเมนที่ตั้งค่าไว้ใน `.env` (เช่น `company.com` หรือ `gmail.com`) โดยให้สิทธิ์เริ่มต้นเป็น Member (`OWN_ONLY`)

C) **เปิดสมัครอัตโนมัติทุกบัญชี Google (Open Auto-Provisioning)**: ใครที่มีบัญชี Google (`@gmail.com` หรือ Google Workspace) สามารถล็อกอินและสร้างบัญชีใหม่เข้าสู่ระบบได้ทันที โดยได้สิทธิ์เริ่มต้นเป็น Member (`OWN_ONLY`)

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 2
หากผู้ใช้ **มีบัญชี Email/Password ใน BoardSync อยู่แล้ว** และมากดล็อกอินด้วย Google ที่ใช้อีเมลเดียวกัน (โดย Google ยืนยันว่า `email_verified = true`) ควรให้ระบบทำอย่างไร?

A) **เชื่อมบัญชีอัตโนมัติ (Auto-Link — แนะนำ)**: ผูก `google_sub` เข้ากับบัญชีเดิมโดยอัตโนมัติเมื่อ `email_verified = true` ทำให้ล็อกอินได้ทั้ง 2 วิธี (Email/Password และ Google)

B) **ต้องเชื่อมเองในหน้าโปรไฟล์ก่อน (Manual Link Only)**: ปฏิเสธการล็อกอินอัตโนมัติ และให้ผู้ใช้ล็อกอินด้วยรหัสผ่านเดิมเข้าไปกด "เชื่อมบัญชี Google" ในหน้าความปลอดภัย & โปรไฟล์ก่อน

C) **ไม่อนุญาตให้ใช้อีเมลซ้ำ (Block Linking)**: แจ้งเตือนว่าอีเมลนี้ลงทะเบียนด้วยรหัสผ่านอยู่แล้ว ให้ล็อกอินด้วยรหัสผ่านเดิมหรือให้ Admin ดำเนินการ

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 3
ต้องการใช้รูปแบบการเชื่อมต่อยืนยันตัวตนกับ Google แบบใด?

A) **OAuth 2.0 / OIDC Authorization Code Flow + PKCE (Backend Redirect — แนะนำ)**: กดปุ่ม "เข้าสู่ระบบด้วย Google" → Redirect ไปหน้า Google Sign-In → Callback กลับมาที่ API (`/api/v1/auth/google/callback`) → ตรวจ `state`, `nonce`, PKCE และ ID Token ฝั่งเซิร์ฟเวอร์ แล้วออก HttpOnly Session Cookie ของ BoardSync ตามมาตรฐานเดิม (ปลอดภัยสูงสุดและไม่ติดปัญหา Third-Party Cookie)

B) **Google Identity Services (GIS) Client-Side Button / One Tap**: โหลด Google JS SDK บนหน้า Login เพื่อรับ ID Token จากฝั่ง Browser แล้วส่งมาให้ Backend ตรวจสอบ (`POST /api/v1/auth/google`)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 4
สำหรับผู้ใช้ที่ **เปิดใช้งาน TOTP MFA** หรือ **Global Admin** (ซึ่งระบบเดิมบังคับ TOTP MFA) เมื่อล็อกอินผ่าน Google สำเร็จแล้ว ควรให้ระบบจัดการ MFA อย่างไร?

A) **ยังคงบังคับ TOTP MFA ของ BoardSync ตามเดิม (แนะนำ — ความปลอดภัยสูงสุด)**: หลังยืนยันตัวตนกับ Google สำเร็จ หากเป็น Global Admin หรือผู้ใช้ที่เปิด MFA ไว้ ยังต้องยืนยันรหัส TOTP 6 หลักต่อ

B) **ยกเว้น MFA ให้สมาชิกทั่วไป แต่ยังคงบังคับสำหรับ Global Admin**: เชื่อถือการยืนยันตัวตนของ Google สำหรับสมาชิกทั่วไป ส่วน Global Admin ยังต้องผ่าน TOTP MFA

C) **ถือว่า Google ผ่าน MFA แล้วสำหรับทุกบทบาท**: หากล็อกอินผ่าน Google สำเร็จ ให้เข้าสู่ระบบได้ทันทีโดยไม่ต้องกรอก TOTP ซ้ำ

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 5
การจัดการบัญชีที่เชื่อมกับ Google ในหน้า **ความปลอดภัย & โปรไฟล์ (`/settings/security`)** และกรณีผู้ใช้ที่สร้างบัญชีจาก Google (ยังไม่มีรหัสผ่าน) ควรรองรับระดับใด?

A) **จัดการครบวงจร (แนะนำ)**: แสดงสถานะการเชื่อม Google ในหน้าความปลอดภัย & โปรไฟล์, รองรับการเชื่อม/ยกเลิกการเชื่อมบัญชี Google (ป้องกันการยกเลิกหากยังไม่ได้ตั้งรหัสผ่าน) และให้ผู้ใช้ที่สร้างจาก Google สามารถตั้งรหัสผ่านสำรองภายหลังได้

B) **ใช้ล็อกอินอย่างเดียว (Login Only)**: มีปุ่ม "เข้าสู่ระบบด้วย Google" บนหน้า Login เท่านั้น ยังไม่ต้องเพิ่ม UI จัดการเชื่อม/ยกเลิกเชื่อมในหน้าความปลอดภัย & โปรไฟล์

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 6
การแสดงผลปุ่ม Google Login และการทดสอบบน Local / Docker (`http://localhost:8080`) กรณีที่ยังไม่ได้ใส่ `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` ใน `.env` ต้องการให้ระบบทำงานอย่างไร?

A) **ซ่อนปุ่มอัตโนมัติเมื่อยังไม่ได้ตั้งค่า Env (แนะนำ)**: API ส่งสถานะ `{ googleEnabled: boolean }` ให้หน้า Login แสดงปุ่มเฉพาะเมื่อตั้งค่า Google Credentials ครบถ้วน พร้อมมีคู่มือขั้นตอนสร้าง OAuth Client บน Google Cloud Console และอัปเดต `.env.example` / `docker-compose.yml`

B) **แสดงปุ่มไว้เสมอแบบ Disabled พร้อมคำแนะนำ**: แสดงปุ่ม Google บนหน้า Login เสมอ แต่ปิดการใช้งานพร้อม tooltip/ข้อความแจ้ง Admin ให้ตั้งค่า Env

C) **เพิ่ม Dev Mock Mode ในโหมด `development`**: นอกจากต่อ Google OAuth จริงแล้ว ให้เปิดโหมดจำลองใน local development เพื่อทดสอบ flow การล็อกอินได้ทันทีโดยไม่ต้องสร้าง Google Cloud Client ID ก่อน

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 7 (Extension Opt-In): Security Extensions
ต้องการบังคับใช้กฎ **Security Baseline** เป็นข้อกำหนดหลัก (Blocking Constraints) สำหรับฟีเจอร์ Google Login นี้หรือไม่? *(หมายเหตุ: BoardSync v1.0.0 เดิมเปิดใช้งานไว้ ซึ่งจะครอบคลุม PKCE, CSRF state/nonce, ID Token signature verification, rate limiting, และ audit logging)*

A) **Yes — บังคับใช้กฎ Security Baseline ทั้งหมด (แนะนำสำหรับระบบที่ใช้งานจริง)**

B) **No — ข้ามกฎ Security Baseline (เหมาะสำหรับ PoC หรือต้นแบบทดลอง)**

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 8 (Extension Opt-In): Property-Based Testing Extension
ต้องการบังคับใช้กฎ **Property-Based Testing (PBT)** สำหรับฟีเจอร์นี้หรือไม่? *(หมายเหตุ: BoardSync v1.0.0 เดิมเปิดใช้งานไว้)*

A) **Yes — บังคับใช้กฎ PBT ทั้งหมด** (เหมาะกับงานที่มี business logic, state transitions หรือกฎความปลอดภัยสำคัญ)

B) **Partial — ใช้ PBT เฉพาะ pure functions** (เช่น การตรวจสอบ domain allowlist, account linking rules, และ state/PKCE token validation)

C) **No — ข้าม PBT** (ใช้เฉพาะ unit & integration tests ปกติ)

D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 9 (Extension Opt-In): Resiliency Extensions
ต้องการนำแนวทาง **Resiliency Baseline** มาปรับใช้กับฟีเจอร์นี้หรือไม่? *(หมายเหตุ: เป็นแนวทางออกแบบด้านความเสถียร เช่น timeout, retry with backoff, และ graceful degradation เมื่อ Google OIDC/Token endpoint ช้าหรือไม่ตอบสนอง — ไม่ใช่การรับรอง Production SLA)*

A) **Yes — นำ Resiliency Baseline มาใช้เป็นแนวทางออกแบบ (แนะนำ)**

B) **No — ข้าม Resiliency Baseline**

C) Other (please describe after [Answer]: tag below)

[Answer]: A
