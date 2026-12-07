# คู่มือการรัน Unit Tests และ Property-Based Tests (`unit-test-instructions.md`)

## 1. รันชุดทดสอบทั้งหมด (Unit + Example-Based + PBT)
```bash
corepack pnpm test
```
- **ผลลัพธ์ที่คาดหวัง**: **16 test files, 62 tests ผ่านทั้งหมด (0 failures)**

---

## 2. แยกรันเฉพาะ Example-Based Unit & Security Tests
```bash
corepack pnpm test:unit
```
ครอบคลุม 8 ไฟล์ทดสอบ (34 tests):
- `packages/shared/tests/{lexorank,capacity-overlap,rbac-policy,replay-queue}.test.ts`
- `apps/api/tests/{foundation,unit2-auth-rbac-projects,unit3-board-realtime,unit4-sprints-overlap}.test.ts`

---

## 3. รัน Property-Based Tests (`fast-check`, `PBT-01`..`PBT-10`)
- **Local Development (100 runs/property)**:
  ```bash
  corepack pnpm test:pbt
  ```
- **CI / Release Verification (250 runs/property — แนะนำก่อน Release)**:
  ```bash
  FC_NUM_RUNS=250 corepack pnpm test:pbt
  ```
- **ผลลัพธ์ที่คาดหวัง**: **8 PBT files, 28 properties ผ่านทั้งหมด (0 failures)** ครอบคลุม:
  - Unit 1: `PROP-LR-01..06`, `PROP-CAP-01..03`, `PROP-RBAC-01..04`, `PROP-SYNC-01..03`
  - Unit 2: `PROP-AUTH-01..03`, `PROP-INV-01`
  - Unit 3: `PROP-DND-01`, `PROP-HIER-01`, `PROP-HIST-01`
  - Unit 4: `PROP-PRIV-01`, `PROP-BURN-01`

---

## 4. การ Reproduce ความล้มเหลวของ PBT ด้วย Seed (`PBT-08`)
เมื่อ Property-Based Test ล้มเหลว ระบบจะพิมพ์ Seed และ Counterexample ออกทาง stderr/log (และใน GitHub Actions CI จะอัปโหลดไฟล์ `pbt-run.log` เป็น Artifact `pbt-failure-seed-log` อัตโนมัติ):
```text
[PBT FAILURE] seed=1733489012345 numRuns=250 counterexample=[...]
```
สามารถสั่งรันซ้ำให้ได้ Counterexample เดิมทันทีด้วย:
```bash
FC_SEED=1733489012345 FC_NUM_RUNS=250 corepack pnpm test:pbt
```
จากนั้นเพิ่ม Regression Example Test ไว้ในไฟล์ `.test.ts` คู่กันเพื่อป้องกันการเกิดซ้ำ


---

## v2.0 Unit & PBT Suites Added (Units 5 & 6)
- `packages/shared/tests/tenant-rules.pbt.test.ts` — 5 Properties (`PROP-MT-01`..`PROP-MT-05`)
- `apps/api/tests/unit5-multitenant.test.ts` — 7 API Security & Cross-Tenant Isolation Tests
- `packages/shared/tests/oauth-rules.pbt.test.ts` — 4 Properties (`PROP-GA-01`, `03`, `04`, `05`)
- `apps/api/tests/unit6-google-oauth.test.ts` — 1 Property (`PROP-GA-02` PKCE `S256`) + 7 API/Security Tests
- **Expected v2.0 Totals (`FC_NUM_RUNS=250 corepack pnpm test`)**: **20 test files passed, 89 tests passed, 0 failures**
