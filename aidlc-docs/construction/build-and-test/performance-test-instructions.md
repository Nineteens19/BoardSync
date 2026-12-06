# คู่มือการทดสอบประสิทธิภาพ (`performance-test-instructions.md`)

## 1. เป้าหมายด้านประสิทธิภาพ (SLO / Performance Targets)
- **O(1) Board Card Move (`PATCH /api/v1/work-items/:id/move`)**: p95 latency `< 150ms` (อัปเดต 1 แถวด้วย Partial Unique Index `uq_work_items_column_rank_active`)
- **Board Snapshot (`GET /api/v1/projects/:projectId/board`)**: p95 latency `< 250ms` สำหรับบอร์ดขนาด 500 การ์ด (`ORDER BY rank_code COLLATE "C" ASC`)
- **WebSocket Real-Time Fan-out**: `< 100ms` จาก PG `NOTIFY` ถึง Browser Client ที่ผ่าน Permission Filter
- **Error Rate**: 5xx error rate `< 0.5%` (Alert rule ใน Prometheus ตั้งไว้ที่ `> 2%` ต่อเนื่อง 5 นาที)

---

## 2. การเตรียมและรันการทดสอบโหลด (Load & Stress Verification)
1. สตาร์ตระบบ Production Profile พร้อม Monitoring:
   ```bash
   docker compose --profile monitoring up -d --build
   ```
2. ทดสอบโหลด API ด้วย `autocannon` หรือ `k6` (50 Virtual Users นาน 5 นาที):
   - ยิง `GET /healthz`, `GET /api/v1/projects/:id/board`, และ `PATCH /api/v1/work-items/:id/move` พร้อมกันหลายผู้ใช้เพื่อจำลองการชนของ `version` (`409 Conflict`) และ Rank Collision (Bounded 3-Retry)
3. ตรวจสอบผลผ่าน Grafana Dashboard (`http://127.0.0.1:3001`, ไฟล์ `infra/monitoring/grafana-dashboard.json`) และ Prometheus metrics (`boardsync_http_request_duration_seconds`, `boardsync_http_requests_total`)

---

## 3. การทดสอบ Rebalancer & Worker Load
- จำลองการแทรกการ์ดซ้ำตำแหน่งเดิม > 25 ครั้งจน `length(split_part(rank_code, ':', 2)) > 24`
- ตรวจสอบว่า `LexoRankRebalancerJob` (PG Advisory Lock `1001`) รีบาลานซ์คอลัมน์ใน Transaction เดียวและสลับ Bucket โดยไม่บล็อกการอ่านของโปรเจกต์อื่น และไม่รันซ้ำซ้อนเมื่อเปิด Worker 2 Container พร้อมกัน
