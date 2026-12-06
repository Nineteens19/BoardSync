# การตัดสินใจเลือกใช้เทคโนโลยี — Unit 1: `unit-1-shared-foundation` (Tech Stack Decisions)

เอกสารนี้บันทึกการตัดสินใจเลือกเทคโนโลยี เวอร์ชันที่ Pinned (`SECURITY-10`) และเฟรมเวิร์กการทดสอบ (**รวม `fast-check` ตามกฎบังคับ `PBT-09`**) สำหรับทั้ง Monorepo ของ **BoardSync**

---

## 1. ตารางชุดเทคโนโลยีหลัก (Pinned Technology Stack)

| หมวดหมู่ | เทคโนโลยีที่เลือก | เวอร์ชันเป้าหมาย (Pinned) | เหตุผลและทางเลือกที่เปรียบเทียบ |
|---|---|---|---|
| **Runtime & Package Manager** | Node.js LTS + pnpm workspaces | `node:22.14.0-alpine` (Docker), `pnpm@10.x` | LTS ที่รองรับระยะยาว, pnpm lockfile เร็วและจัดการ Monorepo (`packages/*`, `apps/*`) เข้มงวดกว่า npm |
| **Language** | TypeScript | `5.8.x` (`strict: true`) | แชร์ Domain Types & Zod Schemas ข้าม `packages/shared`, `apps/api`, `apps/web` ได้ 100% |
| **Backend Framework** | Fastify + `@fastify/websocket` + `@fastify/cookie` + `@fastify/helmet` + `@fastify/cors` + `@fastify/rate-limit` | Fastify `5.x` | Overhead ต่ำกว่า Express, มี Pino Structured Logging ในตัว และ Plugin Ecosystem ครบสำหรับ Security Headers & Rate Limiting |
| **Database & ORM** | PostgreSQL 16 + Drizzle ORM + `pg` | `postgres:16.8-alpine`, `drizzle-orm@0.40.x`, `pg@8.14.x` | รองรับ `COLLATE "C"`, Partial Unique Indexes, Conditional `UPDATE ... WHERE version = ...`, `LISTEN/NOTIFY` และ Advisory Locks โดยตรง (คล่องตัวและใกล้ SQL กว่า Prisma) |
| **Validation & Sanitization** | Zod + `sanitize-html` (หรือ strict HTML escape) | `zod@3.24.x` | Schema เดียวใช้ตรวจสอบได้ทั้ง REST, WebSocket และ Frontend Form (`SECURITY-05`) |
| **Auth & Cryptography** | `argon2` (Argon2id) + `otpauth` (TOTP MFA) + Node `crypto` (AES-256-GCM สำหรับเข้ารหัส MFA secret) | `argon2@0.41.x`, `otpauth@9.3.x` | Adaptive password hashing มาตรฐาน OWASP (`SECURITY-12`), Zero external auth dependency |
| **Logging & Metrics** | Pino + `prom-client` | `pino@9.x`, `prom-client@15.x` | Structured JSON + Redaction (`SECURITY-03`) และ Prometheus `/metrics` (`RESILIENCY-05`) |
| **Unit & Integration Testing** | Vitest | `vitest@3.x` | รัน TypeScript เร็วมาก ใช้ตัวเดียวกันได้ทั้ง `packages/shared`, `apps/api` และ `apps/web` |
| **Property-Based Testing (`PBT-09`)** | **`fast-check`** | `fast-check@3.23.x` | **มาตรฐานหลักสำหรับ TypeScript/Vitest**: รองรับ Custom Domain Arbitraries (`PBT-07`), Automatic Shrinking, Seed-based Reproducibility (`PBT-08`) และ Model-Based Stateful Commands (`fc.commands` สำหรับ `PBT-06`) |
| **Frontend Stack (Units 2–4)** | React 19 + Vite 6 + Tailwind CSS 4 + Zustand 5 + `react-i18next` + `@atlaskit/pragmatic-drag-and-drop` + Recharts | Pinned in `apps/web/package.json` | ตรงตามพิมพ์เขียว (Native HTML5 DnD ~4.7 kB, ไม่ Re-render ทั้งบอร์ด) + รองรับ 2 ภาษา TH/EN |
| **Reverse Proxy & Monitoring** | Nginx (`nginx:1.27.4-alpine`) + Optional Profile (`prom/prometheus:v3.2.1`, `grafana/grafana:11.5.2`, `grafana/loki:3.4.2`, `grafana/promtail:3.4.2`) | Pinned exact versions (NO `:latest`) | ตอบโจทย์ `SECURITY-01`, `SECURITY-02`, `SECURITY-04`, `SECURITY-10`, `RESILIENCY-05` โดยไม่เพิ่มภาระตอนรันโหมดปกติ |

---

## 2. การยืนยันความสอดคล้องกับ `PBT-09` (Framework Selection)
- **ภาษาหลัก**: TypeScript (ทุกแพ็กเกจใน Monorepo ใช้ TypeScript เดียวกัน)
- **PBT Framework ที่เลือก**: **`fast-check`** ทำงานร่วมกับ **Vitest**
- **ความสามารถที่ตรวจสอบแล้ว**:
  - Custom Domain Generators (`fc.record`, `fc.array`, `fc.date`, custom rank/policy/capacity arbitraries) ✅
  - Automatic Shrinking เปิดใช้งานเป็นค่าเริ่มต้น ✅
  - Seed-based Reproducibility (`FC_SEED` env var + logging seed บน CI และเมื่อเกิด Failure) ✅
  - Stateful Model-Based Testing (`fc.commands` + `fc.modelRun` สำหรับ `ReplayQueueStateMachine` ตาม `PBT-06`) ✅
- **การติดตั้ง**: จะถูกเพิ่มใน `devDependencies` ของ `packages/shared/package.json` และ `apps/api/package.json` ในขั้น Code Generation
