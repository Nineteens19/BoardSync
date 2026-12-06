# กฎทางธุรกิจและข้อจำกัด — Unit 4: `unit-4-sprint-capacity-overlap-ops` (Business Rules)

1. **BR-SP-01 (Leaf-Level No Double Count)**: การคำนวณ Sprint Capacity (`L_i`), Burndown/Burnup และ Portfolio Rollup ต้องผ่าน `CapacityOverlapEngine.filterLeafWorkloadTasks` เสมอ ห้ามนับชั่วโมงซ้ำระหว่าง Story กับ Task ลูก
2. **BR-SP-02 (Atomic Story + Tasks Sprint Move)**: เมื่อย้าย Story ไปยัง Sprint ใหม่ ระบบต้องย้าย Task ลูกทั้งหมดที่ Active ตามไปใน Transaction เดียวกัน เพื่อไม่ให้เกิด `ITERATION_MISMATCH` ใน Orphan Check
3. **BR-OV-01 (Cross-Project Privacy Isolation)**: การดู Overlap Timeline ของบุคคลอื่นต้องผ่าน `maskUnauthorizedOverlapTasks` เสมอ ห้ามเปิดเผย `projectId`, `projectName`, `title` หรือรายละเอียดของโปรเจกต์ที่ผู้ดูมี `VisibilityScope === 'NONE'` (`SECURITY-08`, `PROP-PRIV-01`)
4. **BR-OV-02 (Personal Daily Cap Default)**: ค่าขีดจำกัดชั่วโมงงานต่อวันส่วนบุคคลใช้ `user.default_daily_hours` (ค่าเริ่มต้น `8.00` ชม./วัน) และคำนวณเฉพาะวันทำงาน จันทร์–ศุกร์ หักวันหยุดทีมและวันลาส่วนตัว
5. **BR-OPS-01 (Hardened 4-Container Production Stack)**:
   - Dockerfiles ทุกตัวต้อง Pin เวอร์ชันภาพชัดเจน (`node:22.14.0-alpine`, `caddy:2.9.1-alpine`, `postgres:16.8-alpine`) และรันด้วย Non-root user (`SECURITY-13`)
   - Backup Script (`infra/backup/backup-postgres.sh`) ต้องเข้ารหัสด้วย **AES-256-GCM / OpenSSL AES-256-CBC + PBKDF2** พร้อมตรวจสิทธิ์ไฟล์ `chmod 600` และห้าม Hardcode รหัสผ่านในสคริปต์ (`SECURITY-01`, `SECURITY-14`, `RESILIENCY-04`)
   - GitHub Actions CI (`.github/workflows/ci.yml`) ต้องรัน Typecheck, Unit Tests, PBT (`FC_NUM_RUNS=250` + อัปโหลด Seed log artifact เมื่อ Fail), `pnpm audit`, CycloneDX SBOM และ Docker Build
