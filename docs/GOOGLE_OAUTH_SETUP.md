# คู่มือการตั้งค่า Google / Gmail Login (OAuth 2.0 / OIDC) สำหรับ BoardSync

BoardSync v2.0 รองรับการเข้าสู่ระบบด้วยบัญชี **Google / Gmail / Google Workspace** ผ่านมาตรฐาน OAuth 2.0 / OIDC Authorization Code Flow + PKCE (`S256`) โดยไม่ต้องติดตั้งไลบรารีภายนอกเพิ่มเติม และจะซ่อนปุ่ม Google บนหน้า Login โดยอัตโนมัติหากยังไม่ได้กำหนดค่าตัวแปรด้านล่าง

---

## 1. สร้าง OAuth 2.0 Client ID บน Google Cloud Console

1. ไปที่ [Google Cloud Console — APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials)
2. เลือกหรือสร้าง Project ขององค์กร
3. ไปที่ **OAuth consent screen** (Google Auth Platform → Branding / Audience):
   - เลือก **Internal** (หากใช้เฉพาะ Google Workspace ภายในองค์กร) หรือ **External** (หากต้องการให้บัญชี `@gmail.com` ใช้งานด้วย)
   - กำหนด App Name = `BoardSync` และอีเมลผู้ดูแล
   - Scope ที่ต้องใช้มีเพียง `openid`, `email`, `profile` (ไม่ต้องขอ sensitive scopes)
4. กลับไปที่ **Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `BoardSync Web`
   - **Authorized JavaScript origins**:
     - Local Docker: `http://localhost:8080`
     - Local Vite Dev: `http://localhost:5173`
     - Production: `https://boardsync.yourdomain.com`
   - **Authorized redirect URIs**:
     - Local Docker: `http://localhost:8080/api/v1/auth/google/callback`
     - Local API Dev: `http://localhost:3000/api/v1/auth/google/callback`
     - Production: `https://boardsync.yourdomain.com/api/v1/auth/google/callback`
5. คัดลอก **Client ID** และ **Client Secret** เก็บไว้ในที่ปลอดภัย (ห้าม commit ลง Git)

---

## 2. ตั้งค่า Environment Variables ใน `.env`

เพิ่มค่าลงในไฟล์ `.env` ที่ root ของโปรเจกต์:

```dotenv
GOOGLE_OAUTH_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=GOCSPX-your-client-secret
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:8080/api/v1/auth/google/callback
APP_PUBLIC_BASE_URL=http://localhost:8080
```

> **หมายเหตุ Production:** เปลี่ยน `GOOGLE_OAUTH_REDIRECT_URI` และ `APP_PUBLIC_BASE_URL` เป็นโดเมน HTTPS จริง และตั้งค่า `COOKIE_SECURE=true`

---

## 3. รีสตาร์ต API Container และตรวจสอบการทำงาน

```bash
docker compose up -d --build api
curl -s http://localhost:8080/api/v1/auth/providers
# คาดหวัง: {"googleEnabled":true}
```

---

## 4. วิธีควบคุมสิทธิ์การเข้าใช้งานด้วย Google ระดับองค์กร

BoardSync ใช้แนวทาง **Invite-Only Default (Fail-Closed)** เพื่อความปลอดภัยสูงสุดของแพลตฟอร์ม Multi-Tenant:
1. **บัญชีที่มีอยู่แล้ว**: หากอีเมล Gmail/Google ตรงกับบัญชีเดิมใน BoardSync และ `email_verified = true` ระบบจะเชื่อมและล็อกอินให้อัตโนมัติ
2. **คำเชิญเข้าองค์กร (`organization_invitations`)**: Org Admin สามารถเชิญอีเมลใหม่ได้ที่เมนู **ตั้งค่าองค์กร & สมาชิก (`/admin/org-settings`)** เมื่อผู้ใช้ล็อกอินด้วย Google จะสร้างบัญชีและเข้าองค์กรตามคำเชิญอัตโนมัติ
3. **Domain Auto-Join (Optional)**: Org Admin สามารถเปิด `Enable Domain Auto-Join` และเพิ่มโดเมนขององค์กร (เช่น `company.com`) ที่ `/admin/org-settings` เพื่อให้พนักงานใหม่เข้าองค์กรอัตโนมัติภายใต้โควตา `maxUsers`
4. **TOTP MFA**: Platform Super Admin, Org Admin และผู้ใช้ที่เปิด MFA ยังคงต้องยืนยันรหัส 6 หลักหลังล็อกอินด้วย Google ทุกครั้ง
5. **การยกเลิกเชื่อม Google**: ผู้ใช้สามารถจัดการเชื่อม/ยกเลิกเชื่อม และตั้งรหัสผ่านสำรองได้ที่ `/settings/security` (ระบบป้องกันไม่ให้ยกเลิกเชื่อมหากยังไม่ได้ตั้งรหัสผ่านสำรอง)
