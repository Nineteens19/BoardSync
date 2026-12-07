# คู่มือการ Build ระบบ — BoardSync (`build-instructions.md`)

## 1. ข้อกำหนดเบื้องต้น (Prerequisites)
- **Runtime**: Node.js `>= 22.0.0` (แนะนำ `22.14.0` ตาม CI/Docker)
- **Package Manager**: `corepack pnpm` (`pnpm@10.6.5` ระบุไว้ใน `package.json`)
- **Database**: PostgreSQL `16.8` (รันผ่าน `docker-compose.dev.yml` สำหรับ Local Dev หรือ `docker-compose.yml` สำหรับ Production)
- **Environment Variables**: คัดลอก `.env.example` เป็น `.env` และตั้งค่า `DATABASE_URL`, `SESSION_SECRET` (≥ 32 ตัวอักษร), `MFA_ENCRYPTION_KEY` (64-char hex AES-256) และ `CORS_ALLOWED_ORIGINS` (ห้ามใช้ `*`)

---

## 2. ขั้นตอนการ Build (Build Steps)

### 2.1 ติดตั้ง Dependencies (Frozen Lockfile)
```bash
corepack pnpm install --frozen-lockfile
```

### 2.2 ตรวจสอบ TypeScript ทั้ง Monorepo
```bash
corepack pnpm typecheck
```
คำสั่งนี้จะ Build `@boardsync/shared` ก่อน แล้วรัน `tsc --noEmit` ครบทั้ง 3 Packages (`packages/shared`, `apps/api`, `apps/web`)

### 2.3 Build Production Artifacts ทุก Unit
```bash
corepack pnpm build
```
- **ผลลัพธ์ที่คาดหวัง**:
  - `packages/shared/dist/` — Compiled ES Modules + Type Definitions (`.d.ts`) สำหรับ Pure Domain Engines และ Zod Schemas
  - `apps/api/dist/` — Compiled Fastify API Server (`dist/server.js`), Dedicated Worker (`dist/worker.js`), Migrator (`dist/db/migrate.js`) และ Bootstrap Admin CLI (`dist/db/bootstrap-admin.js`)
  - `apps/web/dist/` — Production Vite React 19 SPA Bundle (`index.html`, CSS, JS assets)

### 2.4 Build Production Docker Images (4 Core Containers)
```bash
docker build -f apps/api/Dockerfile -t boardsync-api:0.4.0 .
docker build -f apps/web/Dockerfile -t boardsync-web:0.4.0 .
```

---

## 3. การแก้ไขปัญหาเบื้องต้น (Troubleshooting)
- **`pnpm: command not found`**: ใช้ `corepack pnpm ...` แทนการเรียก `pnpm` โดยตรง หรือรัน `corepack enable`
- **`argon2` native binding error**: ตรวจสอบว่า `pnpm-workspace.yaml` มี `onlyBuiltDependencies: [argon2, esbuild]` แล้วรัน `corepack pnpm rebuild argon2`
- **`TS2307` หา `@boardsync/shared` ไม่เจอ**: รัน `corepack pnpm --filter @boardsync/shared build` ก่อนรัน Typecheck/Test


---

## v2.0 Multi-Tenant Platform & Google OAuth Addendum (Units 5 & 6)
- **Migrations**: `0002_multitenant_organizations.sql` และ `0003_google_oauth_identities.sql` จะถูกคัดลอกเข้าสู่ `apps/api/dist/db/migrations` อัตโนมัติเมื่อ build Docker image
- **คำสั่งรัน Migration บน Docker**:
  ```bash
  docker compose build api web worker
  docker compose run --rm api node apps/api/dist/db/migrate.js
  docker compose up -d api worker web
  ```
- **Optional Google OAuth**: ตั้งค่า `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, และ `APP_PUBLIC_BASE_URL` ใน `.env` ตามคู่มือ `docs/GOOGLE_OAUTH_SETUP.md` (หากเว้นว่างไว้ ระบบจะซ่อนปุ่ม Google Login โดยอัตโนมัติ)
