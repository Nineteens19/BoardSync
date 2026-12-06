# โมเดลตรรกะทางธุรกิจและสมบัติการทดสอบ — Unit 1: `unit-1-shared-foundation` (Business Logic & PBT-01)

เอกสารนี้ออกแบบอัลกอริทึมเชิงลึกของ Pure Domain Engines ทั้ง 4 ส่วนใน `packages/shared` พร้อมระบุ **Testable Properties (`PBT-01`)** ตามมาตรฐาน Property-Based Testing Extension (บังคับเต็มรูปแบบ)

---

## 1. อัลกอริทึม 1: `LexoRankEngine` (Base-62 O(1) Ordering)

### 1.1 โครงสร้างรหัส Rank
- ชุดอักขระ Base-62 เรียงตามรหัส ASCII ตรงกันเป๊ะกับ `COLLATE "C"` ใน PostgreSQL:
  `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz` (รหัส ASCII: `48..57 < 65..90 < 97..122`)
- รูปแบบสตริง: `<bucket>|<major>:<minor>`
  - `bucket`: `'0' | '1' | '2'` (สลับเป็น `(bucket + 1) % 3` ตอน Rebalance เพื่อไม่ชน Unique Constraint ระหว่างอัปเดต)
  - `major`: ความยาวคงที่ **6 ตัวอักษร** (ค่าพื้นที่ $62^6 = 56,800,235,584$)
  - `minor`: สตริง Base-62 ความยาว 0 ถึงไม่จำกัด (ปกติว่างเปล่า; เพิ่มความยาวเมื่อช่องว่าง Major เต็ม)
- ค่าคงที่หลัก:
  - `FIRST_RANK = "0|UUUUUU:"` (กึ่งกลางของ Base-62 6 หลัก)
  - `DEFAULT_STEP = 1_000_000n` (BigInt เว้นระยะห่าง 1 ล้านหน่วยต่อก้าว)
  - `REBALANCE_MINOR_THRESHOLD = 24`

### 1.2 กติกาการคำนวณฟังก์ชันหลัก
1. **`firstRank(bucket = 0)`**: คืน `"<bucket>|UUUUUU:"`
2. **`rankAfter(current, withEntropy)`**: เพิ่มค่า `major` ขึ้น `DEFAULT_STEP` (หากเกินขีดบน `zzzzzz` ให้แบ่งครึ่งระหว่าง `current` กับขีดบนโดยต่อ `minor`); ต่อท้ายด้วยสุ่ม Entropy Base-62 4 หลักหากเปิด `withEntropy`
3. **`rankBefore(current, withEntropy)` (Open Bounds Step-Down)**: ลดค่า `major` ลง `DEFAULT_STEP` จาก `current` (แทนการแบ่งครึ่งจาก `000000` ซึ่งจะเต็มใน ~669 ครั้ง) หากเหลือช่องว่างน้อยกว่า `DEFAULT_STEP` จึงค่อยแบ่งครึ่งระหว่าง `000000` กับ `current`
4. **`rankBetween(prev, next, withEntropy)`**:
   - หาก `prev === null && next === null` → คืน `firstRank()`
   - หาก `prev === null && next !== null` → เรียก `rankBefore(next, withEntropy)` (Open Bounds ด้านบน)
   - หาก `prev !== null && next === null` → เรียก `rankAfter(prev, withEntropy)` (Open Bounds ด้านล่าง)
   - หาก `prev === next` → โยน **`DuplicateRankError`** ทันที (ห้ามเดาค่า)
   - หาก `prev > next` (ตาม Byte/ASCII order) → โยน **`InvalidRankOrderError`**
   - กรณี `prev < next`: แปลงสตริงส่วน `major + minor` ให้ความยาวเท่ากัน (Pad ด้านขวาด้วย `'0'`) เป็น `BigInt` ฐาน 62 → คำนวณ `mid = (a + b) / 2n` → หาก `mid === a` (ช่องว่างเต็ม) ขยายความยาวขึ้น 1 หลัก (`a * 62n`, `b * 62n`) แล้วหาค่ากึ่งกลาง `mid = (a*62n + b*62n) / 2n` ซึ่งรับประกันว่า `prev < result < next` เสมอ!
5. **`generateRebalancedRanks(count, nextBucket)`**: กระจาย `count` ค่าในช่วง `[000001..zzzzze]` ด้วยระยะห่างเท่ากัน (`step = space / BigInt(count + 1)`), `minor` ว่างเปล่าทั้งหมด (`minorLength === 0`)

---

## 2. อัลกอริทึม 2: `CapacityOverlapEngine` (Sprint Capacity & Cross-Project Overlap)

### 2.1 การนับวันทำงาน (Mon–Fri ตาม Q2 = A)
- ฟังก์ชัน `countWorkingDays(startDate, endDate, excludedDatesSet)`:
  - วนทีละวันปฏิทินตั้งแต่ `startDate` ถึง `endDate` (inclusive, รูปแบบ UTC ISO Date `YYYY-MM-DD`)
  - นับเฉพาะวันจันทร์–ศุกร์ (`dayOfWeek ∈ {1, 2, 3, 4, 5}`) ที่ไม่อยู่ในชุดวันหยุด (`team_days_off ∪ member_days_off`)
  - รับประกันผลลัพธ์ $\ge 0$ เสมอ

### 2.2 การคัดกรอง Leaf Workload Tasks (ไม่นับชั่วโมงซ้ำ)
- ฟังก์ชัน `filterLeafWorkloadTasks(items)`:
  - คัดออกทุกแถวที่ `deleted_at !== null` หรือ `state === 'CLOSED'`
  - รับเฉพาะรายการที่เป็น:
    - `type === 'TASK'` (Leaf operational task)
    - `type === 'BUG' && bug_level === 'TASK_LEVEL'`
    - `type === 'BUG' && bug_level === 'STORY_LEVEL'` **เฉพาะกรณีที่ไม่มี Child Task ที่ Active ผูกอยู่ใต้ Bug นั้น** (หากมีการแตก Child Task แล้ว จะนับเฉพาะ Child Task เพื่อป้องกันการนับซ้ำ 100%)

### 2.3 สูตร Sprint Capacity Bar
- กำลังการผลิตสุทธิของสมาชิก $i$ ต่อ Activity $a$:
  $$C_{i,a} = \max(0, D_{\text{work}}(S, \text{TeamOff} \cup \text{MemberOff}_{i,a})) \times H_{\text{daily},i,a}$$
- กำลังการผลิตสุทธิรวมของสมาชิก $i$: $C_i = \sum_a C_{i,a}$
- กำลังการผลิตรวมทั้งทีม: $C_{\text{team}} = \sum_{i=1}^{N} C_i$
- ภาระงานที่ได้รับมอบหมาย: $L_i = \sum_{j \in \text{LeafTasks}_i} \text{RemainingWork}_j$
- อัตราส่วนใช้งาน:
  - หาก $C_i > 0$: $U_i = \text{round}((L_i / C_i) \times 100, 2)$ และ `isOverCapacity = (L_i > C_i)`
  - หาก $C_i === 0$: $U_i = (L_i > 0 ? \infty \text{ (แสดงเป็น } 999\% \text{ flag)} : 0)$ และ `isOverCapacity = (L_i > 0)` (ไม่เกิด `NaN` หรือหารด้วยศูนย์)

### 2.4 สูตรตรวจจับการซ้อนทับข้ามโปรเจกต์ (Cross-Project Overlap Timeline — `US-25`)
- สำหรับผู้ใช้คนหนึ่งในช่วงวันที่ `[rangeStart, rangeEnd]`:
  1. ดึง Leaf Tasks ที่ยังไม่ปิดทั้งหมดของผู้ใช้จากทุก Project ที่เป็นสมาชิก
  2. หาช่วงวันที่ของแต่ละ Task: ใช้ `[planned_start_date, due_date]` หากมี มิฉะนั้นใช้ `[sprint.start_date, sprint.end_date]` (พร้อมธง `dateSource: 'TASK' | 'SPRINT_FALLBACK'`)
  3. คำนวณจำนวนวันทำงาน $W_t$ ของ Task $t$ ในช่วงวันที่ของมัน (จันทร์–ศุกร์ หักวันหยุด/วันลา):
     - `dailyHoursRequired(t) = remaining_work(t) / max(1, W_t)` (หาก $W_t = 0$ แต่งานมี `remaining_work > 0` ให้ผูกภาระทั้งหมดลงในวันสิ้นสุดพร้อม Flag `NO_WORKING_DAYS_IN_WINDOW`)
  4. สำหรับแต่ละวันทำงาน $d \in [\text{rangeStart}, \text{rangeEnd}]$:
     - รวมรายการ Task ทั้งหมดที่ครอบคลุมวัน $d$ และแยกตาม `projectId`
     - `totalDailyLoad(d) = Σ dailyHoursRequired(t)`
     - `hasMultiProjectOverlap(d) = (จำนวน unique projectIds ที่มีงานในวัน d >= 2)`
     - `hasConcurrentTaskOverlap(d) = (จำนวน tasks ในวัน d >= 2)`
     - `personalCap(d) = (วัน d เป็นวันลาส่วนตัว ? 0 : user.default_daily_hours)` (ตาม Q3 = A)
     - `isOverloaded(d) = (totalDailyLoad(d) > personalCap(d))`
  5. รวมวันติดกันที่มี overlap/overload เป็น **Overlap Intervals** เพื่อแสดงแถบไฮไลต์บน Timeline UI อย่างชัดเจน

---

## 3. อัลกอริทึม 3: `PolicyEvaluator` (Custom RBAC & Visibility Matrix)

- **หลักการ Deny-by-Default**: หากไม่มี Assignment ที่เปิดสิทธิ์ให้ จะคืน `false` เสมอ
- **Visibility Hierarchy**: `NONE < OWN_ONLY < TEAM_ONLY < ALL_TEAMS`
  - หากผู้ใช้มีหลาย Role ในบริบทเดียวกัน เลือกค่า Visibility สูงสุด (Union of Permissions)
  - การมองเห็น Work Item $w$ ของผู้ใช้ $u$:
    - `ALL_TEAMS` → `true`
    - `TEAM_ONLY` → `w.projectId ∈ u.memberProjectIds`
    - `OWN_ONLY` → `w.projectId ∈ u.memberProjectIds && (w.assigneeId === u.id || w.id ∈ ancestorContextIdsOfOwnItems)` (โดย Ancestor Context เป็น Read-Only เท่านั้น)
- **Privilege Escalation Guard (`canAssignRole`)**:
  - ผู้เชิญ (`actor`) จะมอบหมาย Role $R$ ให้ผู้อื่นได้ก็ต่อเมื่อ `actor` มีสิทธิ์ `project.invite_member` **และ** (เป็น Global `Admin` หรือชุด Permissions ของ $R$ เป็น Subset ของ Permissions ที่ `actor` ถืออยู่และ `R.visibilityScope <= actor.visibilityScope`)

---

## 4. อัลกอริทึม 4: `ReplayQueueStateMachine` (Optimistic UI + 4-Step WebSocket Sync)

- **States**: `IDLE` → `INITIAL_LOADING` → `BUFFERING` → `LIVE` (และเมื่อ WS หลุด: `DISCONNECTED` → `BUFFERING` → `LIVE`)
- **Transitions**:
  - `onSocketConnected`: เปลี่ยนสถานะเป็น `BUFFERING`, ล้าง `eventQueue = []`
  - `onSocketEventReceived(event)`:
    - หากสถานะเป็น `BUFFERING` → ดัน `event` ต่อท้าย `eventQueue` (ยังไม่แก้ `itemsById`)
    - หากสถานะเป็น `LIVE` → นำ `event` ไปอัปเดตเฉพาะเมื่อ `event.version > (itemsById[event.itemId]?.version ?? 0)` (Idempotent ต่อ Event ซ้ำหรือเก่ากว่า)
  - `onSnapshotLoaded(snapshot)`:
    - ทับ `itemsById` ด้วยข้อมูลจาก `snapshot`
    - วน Replay ทุก `event` ใน `eventQueue` ตามลำดับ โดยประยุกต์ใช้เฉพาะ `event.version > (itemsById[event.itemId]?.version ?? 0)`
    - ล้าง `eventQueue` และสลับสถานะเป็น `LIVE` (พร้อมคงไว้เฉพาะ Pending Optimistic Transactions ที่ยังไม่ได้รับการยืนยัน)
  - `applyOptimisticMove(txId, patch)` → เก็บ `previousItemSnapshot` ไว้ใน `pendingTxMap[txId]` และอัปเดต `itemsById` ทันที
  - `rollbackOptimisticMove(txId)` → คืนค่า `previousItemSnapshot` กลับเข้า `itemsById` และลบ `txId`

---

## 5. สมบัติการทดสอบเชิงคุณสมบัติ (Testable Properties — MANDATORY per `PBT-01`)

ตารางนี้ระบุ **Testable Properties** ทั้งหมดของ Unit 1 เพื่อส่งต่อไปยัง Code Generation (`fast-check` + Vitest) ตามกฎ `PBT-01` ถึง `PBT-10`:

| Component | Property ID | หมวดหมู่ (`PBT-01`) | นิยามสมบัติที่ต้องเป็นจริงเสมอ (Invariant / Specification) |
|---|---|---|---|
| **LexoRankEngine** | `PROP-LR-01` | **Invariant (Ordering)** | สำหรับคู่ Valid Rank ใดๆ ที่ `a < b` (ASCII/byte order): `r = rankBetween(a, b)` ต้องเป็นจริงว่า `a < r && r < b` เสมอ |
| **LexoRankEngine** | `PROP-LR-02` | **Round-Trip (`PBT-02`)** | สำหรับ Valid Rank ใดๆ: `formatRank(parseRank(r)) === r` และ Base-62 `decode(encode(n)) === n` |
| **LexoRankEngine** | `PROP-LR-03` | **Invariant (Open Bounds)** | การแทรกหน้าสุดซ้ำๆ `rankBetween(null, current)` จำนวน $K$ ครั้ง (เช่น 200 ครั้ง) ต้องให้ค่าลดลงอย่างเคร่งครัดทุกขั้นโดยไม่ชนและไม่ล้น |
| **LexoRankEngine** | `PROP-LR-04` | **Invariant (Filter-Safe)** | เมื่อกรองลิสต์เต็มออกเหลือ Subset ที่มองเห็น แล้วแทรกการ์ดระหว่างเพื่อนบ้านที่มองเห็นด้วย `rankBetween` ลำดับสัมพัทธ์ของการ์ดที่ถูกซ่อนทั้งหมดต้องไม่เปลี่ยนแปลง |
| **LexoRankEngine** | `PROP-LR-05` | **Invariant (Rebalance)** | `generateRebalancedRanks(n, nextBucket)` ต้องคืนอาร์เรย์ขนาด `n` เรียงลำดับเคร่งครัด (`r[i] < r[i+1]`), ค่าไม่ซ้ำ, และ `getMinorLength(r[i]) === 0` ทุกตัว |
| **LexoRankEngine** | `PROP-LR-06` | **Error Invariant** | `rankBetween(x, x)` ต้องโยน `DuplicateRankError` เสมอ และ `rankBetween(b, a)` เมื่อ `a < b` ต้องโยน `InvalidRankOrderError` |
| **CapacityOverlapEngine** | `PROP-CAP-01` | **Invariant (Non-Negative)** | สำหรับวันที่, วันหยุด และ `daily_hours >= 0` ใดๆ: $C_i \ge 0$, $L_i \ge 0$, และไม่มี `NaN` แม้ $C_i = 0$ |
| **CapacityOverlapEngine** | `PROP-CAP-02` | **Commutativity / Additivity** | $C_{\text{team}}$ ต้องเท่ากับผลรวม $\sum C_i$ เสมอ ไม่ว่าจะเรียงลำดับอาร์เรย์สมาชิกหรือ Task แบบใด |
| **CapacityOverlapEngine** | `PROP-CAP-03` | **Invariant (Leaf No-Double-Count)** | เมื่อ `STORY_LEVEL` Bug มี Child `TASK`s ผลรวม `L_i` ต้องนับเฉพาะ Child `TASK`s ไม่บวกค่าจากตัว Bug แม่ซ้ำ และไม่รวม `deleted_at !== null` หรือ `CLOSED` |
| **CapacityOverlapEngine** | `PROP-CAP-04` | **Invariant (Conservation of Work)** | ในหน้า Overlap Timeline ผลรวมภาระชั่วโมงรายวันของ Task $t$ ตลอดวันทำงานในช่วงของมัน ต้องเท่ากับ `remaining_work(t)` (ภายในค่าคลาดเคลื่อนทศนิยม $\le 10^{-2}$) |
| **CapacityOverlapEngine** | `PROP-CAP-05` | **Invariant (Overload Monotonicity)** | การเพิ่มชั่วโมง `remaining_work` ให้ Task ในวัน $d$ จะไม่ทำให้สถานะ `isOverloaded(d)` เปลี่ยนจาก `true` กลับเป็น `false` |
| **PolicyEvaluator** | `PROP-RBAC-01` | **Invariant (Deny-by-Default)** | ผู้ใช้ที่ไม่มี Role Assignment ใดๆ ต้องได้ `canPerform === false` และ `canViewWorkItem === false` สำหรับทุก Action และ Resource |
| **PolicyEvaluator** | `PROP-RBAC-02` | **Invariant (Visibility Containment)** | ชุดรายการที่เห็นภายใต้ `OWN_ONLY` ⊆ `TEAM_ONLY` ⊆ `ALL_TEAMS` เสมอ |
| **PolicyEvaluator** | `PROP-RBAC-03` | **Invariant (No Privilege Escalation)** | สำหรับ Non-Admin actor ใดๆ `canAssignRole(actor, targetRole)` ต้องเป็น `false` เสมอหาก `targetRole` มี Permission ใดที่ `actor` ไม่มี |
| **PolicyEvaluator** | `PROP-RBAC-04` | **Idempotence (`PBT-04`)** | การส่ง Role Assignment ซ้ำในอาร์เรย์ต้องให้ `resolveEffectivePolicy` ผลลัพธ์เดิมทุกประการ |
| **ReplayQueueStateMachine** | `PROP-SYNC-01` | **Stateful Model (`PBT-06`)** | ลำดับคำสั่งสุ่ม (Connect, ReceiveEvent, Disconnect, Reconnect, SnapshotLoaded, Out-of-order/Duplicate Events) ต้องทำให้สถานะสุดท้ายเมื่อเข้าสู่ `LIVE` ตรงกับ Reference Canonical Server Model เสมอ |
| **ReplayQueueStateMachine** | `PROP-SYNC-02` | **Idempotence (`PBT-04`)** | การส่ง `onSocketEventReceived(e)` ซ้ำ 2 ครั้งด้วย Event เดิมในสถานะ `LIVE` ต้องได้ State เหมือนเดิมทุกประการ |
| **ReplayQueueStateMachine** | `PROP-SYNC-03` | **Round-Trip (Optimistic Rollback)** | `rollbackOptimisticMove(applyOptimisticMove(state, tx, patch), tx)` ต้องคืนค่า Item เดิมก่อนย้ายทุกฟิลด์ |
| **Observability / Audit Foundation** | `N/A` | *No PBT properties identified* | Fastify logger bootstrap, health endpoints และ DB connection wiring เป็น I/O plumbing ทดสอบด้วย Unit/Integration tests (`PBT-01` rationale documented) |
