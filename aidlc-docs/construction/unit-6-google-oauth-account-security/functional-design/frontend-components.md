# Frontend Components — Unit 6 (`unit-6-google-oauth-account-security`)

## 1. การปรับปรุง `LoginPage.tsx` (`US-32`, `US-33`, `US-34`, `US-37`)

### 1.1 Conditional Google Sign-In Button
- เมื่อ mount หน้า `/login`: เรียก `GET /api/v1/auth/providers` (ไม่บล็อกการพิมพ์อีเมล/รหัสผ่านหาก API ช้า)
- เมื่อ `googleEnabled === true`:
  - แสดงเส้นคั่น `"หรือ / or"` และปุ่ม **"เข้าสู่ระบบด้วย Google" / "Continue with Google"** (`data-testid="login-google-button"`) พร้อมโลโก้ SVG Google 4 สีอย่างเป็นทางการ
  - รองรับทั้ง Light mode (พื้นขาวขอบเทา) และ Dark mode (`dark:bg-zinc-900 dark:border-zinc-700 dark:text-white dark:hover:bg-zinc-800`)
  - เมื่อคลิก: ทำ full-page navigation ไปยัง `/api/v1/auth/google/start?mode=login`
- เมื่อ `googleEnabled === false` (หรือเรียก API ไม่ได้):
  - ซ่อนปุ่ม Google และเส้นคั่นโดยอัตโนมัติ (Zero broken button)

### 1.2 Bilingual OAuth Error Banner
- อ่าน query parameter `?oauthError=<code>` จาก `useSearchParams()` และแสดงกล่องแจ้งเตือนสีแดงที่ชัดเจนทั้งภาษาไทยและอังกฤษ:
  - `not_invited`: บัญชี Gmail นี้ยังไม่ได้รับเชิญเข้าองค์กร กรุณาติดต่อผู้ดูแลองค์กร
  - `org_quota_exceeded`: องค์กรของคุณมีจำนวนสมาชิกครบตามโควตาแล้ว
  - `account_disabled`: บัญชีผู้ใช้นี้ถูกระงับการใช้งาน
  - `org_suspended`: องค์กรของคุณถูกระงับการใช้งานชั่วคราว
  - `email_not_verified`: บัญชี Google นี้ยังไม่ได้ยืนยันอีเมล
  - `invalid_state` / `state_expired`: เซสชันการเข้าสู่ระบบหมดอายุ กรุณาลองใหม่อีกครั้ง
  - `provider_unavailable`: ไม่สามารถเชื่อมต่อ Google ได้ชั่วคราว กรุณาลองใหม่หรือใช้อีเมลและรหัสผ่าน
  - `oauth_cancelled`: ยกเลิกการเข้าสู่ระบบด้วย Google

---

## 2. การปรับปรุง `SecuritySettingsPage.tsx` (`US-36`)

เพิ่มการ์ดใหม่ 2 ส่วนภายใต้หน้า `/settings/security` (รองรับ TH/EN + Light/Dark และใส่ `dark:focus:bg-zinc-900 dark:text-white` ครบทุก input):

### 2.1 Google Account Connection Card
- แสดงสถานะจาก `user.googleLinked` และ `user.googleEmail` (และเช็ค `googleEnabled` จาก `/api/v1/auth/providers`):
  - **กรณีเชื่อมแล้ว**: แสดง Badge สีเขียว `"เชื่อมต่อแล้ว / Connected"` + อีเมล Google + ปุ่ม **"ยกเลิกการเชื่อมต่อ Google" (`data-testid="security-google-unlink-btn"`)**
    - หาก `!user.hasPassword`: ปิดปุ่ม (`disabled`) และแสดงข้อความแนะนำสีอำพัน *"กรุณาตั้งรหัสผ่านสำรองด้านล่างก่อนยกเลิกการเชื่อมต่อ Google เพื่อป้องกันการถูกล็อกออกจากบัญชี"*
  - **กรณียังไม่เชื่อม** (และ `googleEnabled === true`): แสดงปุ่ม **"เชื่อมบัญชี Google" (`data-testid="security-google-link-btn"`)** ซึ่งพาไปยัง `/api/v1/auth/google/start?mode=link`
  - **Toast Feedback**: หากกลับมาจาก callback พร้อม `?oauthLinked=1` แสดง toast สำเร็จ และล้าง query string; หากมี `?oauthError=...` แสดง toast ข้อผิดพลาด 2 ภาษา

### 2.2 Backup Password / Change Password Card
- หัวข้อปรับตามสถานะ `user.hasPassword`:
  - หาก `hasPassword === false`: **"ตั้งรหัสผ่านสำรอง (Set Backup Password)"** + Badge แจ้งว่ายังไม่มีรหัสผ่าน (กรอกเฉพาะ `newPassword` + `confirmPassword`)
  - หาก `hasPassword === true`: **"เปลี่ยนรหัสผ่าน (Change Password)"** (กรอก `currentPassword` + `newPassword` + `confirmPassword` ตาม Q2 = A)
- Stable `data-testid`:
  - `security-current-password-input`
  - `security-new-password-input`
  - `security-confirm-password-input`
  - `security-save-password-btn`

---

## 3. เอกสารคู่มือการตั้งค่า (`docs/GOOGLE_OAUTH_SETUP.md`)
- อธิบายขั้นตอนสร้าง OAuth 2.0 Client ID ใน Google Cloud Console, การกำหนด Authorized Redirect URI (`http://localhost:8080/api/v1/auth/google/callback` และ production domain), การใส่ค่าลงใน `.env` และ `docker-compose.yml` และวิธีทดสอบแบบ Local
