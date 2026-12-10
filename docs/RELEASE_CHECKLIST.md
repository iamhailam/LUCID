# LUCID — Danh mục Kiểm tra Release Candidate, Hiệu năng & Backup/Restore (T29)

- **Ngày xác minh**: `2026-12-02`
- **Phiên bản Release Candidate**: Nhánh `main`, PostgreSQL 16.16, Node.js `v26.13.0`, React 19 + Vite 8 + Tailwind v4.
- **Trạng thái Gate 4 (`T29`)**: **PASS (Sẵn sàng triển khai online ngay khi Project Owner đăng nhập dịch vụ cloud ở T30)**.

## 1. Đo hiệu năng API thực tế (Mục tiêu SRS < 2.000 ms)
Môi trường đo: Windows local, PostgreSQL 16.16 (`lucid_dev`, 24 sản phẩm, 118 SKU, 5 chương trình KM, dữ liệu giao dịch thực), Express API (`http://localhost:4000`).

| Endpoint | HTTP | Thời gian phản hồi đo được | Ngưỡng SRS | Kết quả |
|---|---|---|---|---|
| `GET /api/v1/health` | `200` | `39.0 ms` | `< 2,000 ms` | **PASS** |
| `GET /api/v1/ready` | `200` | `35.4 ms` | `< 2,000 ms` | **PASS** |
| `GET /api/v1/categories` | `200` | `6.9 ms` | `< 2,000 ms` | **PASS** |
| `GET /api/v1/brands` | `200` | `6.4 ms` | `< 2,000 ms` | **PASS** |
| `GET /api/v1/products?limit=12` | `200` | `19.9 ms` | `< 2,000 ms` | **PASS** |
| `GET /api/v1/products/ao-khoac-trench-coat-solaire` | `200` | `45.7 ms` | `< 2,000 ms` | **PASS** |
| `GET /api/v1/flash-sales` | `200` | `15.1 ms` | `< 2,000 ms` | **PASS** |

## 2. Kết quả `EXPLAIN ANALYZE` trên truy vấn trọng yếu (`lucid_test`)
| Truy vấn | Thời gian thực thi (`Execution Time`) | Kết quả |
|---|---|---|
| `SELECT * FROM vw_product_catalog LIMIT 12` | `0.426 ms` | **PASS** |
| `SELECT order_id, order_code, status FROM orders WHERE user_id = 1 ORDER BY created_at DESC LIMIT 20` | `0.036 ms` | **PASS** |
| `SELECT * FROM vw_monthly_profit` | `2.062 ms` | **PASS** |
| `SELECT * FROM vw_low_stock LIMIT 20` | `0.542 ms` | **PASS** |

## 3. Diễn tập Sao lưu & Phục hồi Thực tế (`pg_dump` & `pg_restore`)
- **Bước 1 (Backup)**: `pg_dump -Fc -d lucid_test -f %TEMP%\lucid_test_backup_drill.dump` → tạo tệp dump nén thành công kích thước **`268,709 bytes`**.
- **Bước 2 (Restore vào DB sạch)**: Tạo mới `lucid_restore_check`, chạy `pg_restore --no-owner --no-privileges -d lucid_restore_check ...` → thành công với exit code `0`.
- **Bước 3 (Xác minh toàn vẹn dữ liệu sau phục hồi)**:
  - Số bảng cơ sở (`BASE TABLE`): **`38 / 38`**
  - Số Reporting Views: **`10 / 10`**
  - Số Stored Procedures: **`8 / 8`**
  - Dữ liệu `products`, `product_variants`, `orders` khôi phục nguyên vẹn 100%.
- **Bước 4 (Dọn dẹp)**: Đã xóa DB tạm `lucid_restore_check` và tệp `.dump` tạm khỏi thư mục `%TEMP%`.

## 4. Checklist Release Candidate
- [x] `npm --prefix backend run lint` — **PASS (0 lỗi)**
- [x] `npm --prefix backend test` — **PASS (24/24 test cases trên `lucid_test`, phủ đủ `TC-01` → `TC-22`)**
- [x] `npm --prefix frontend run lint` — **PASS (0 lỗi)**
- [x] `npm --prefix frontend run build` — **PASS (Vite 8 production bundle)**
- [x] `npm --prefix frontend test` — **PASS (11/11 unit tests)**
- [x] Kiểm thử E2E trình duyệt thật + Responsive (`1440`/`768`/`375`) — **PASS (`docs/E2E_REPORT.md`)**
- [x] Quét Secret & `npm audit` — **PASS (0 secret, 0 vulnerabilities)**
- [x] Diễn tập `pg_dump` / `pg_restore` — **PASS**
- [x] Cấu hình phát hành và smoke test HTTPS local. [TEST_REPORT.md](TEST_REPORT.md#3-kiểm-thử-chuẩn-bị-triển-khai-t30)
- [x] Gate 5 trên URL HTTPS công khai (`https://lucid-fashion-boutique.netlify.app`), Supabase `LUCID`, Netlify Blobs & Image CDN. [TEST_REPORT.md](TEST_REPORT.md#5-triển-khai-production-https--smoke-test-trực-tiếp-t30--gate-5-pass)

## v1.1.0 release gates ? NOT RELEASED (2026-12-10)

- [x] Feature branch created from `3f64baf`; v1.0.0 and v1.0.1 tags preserved.
- [x] Local database baseline, private backup, independent restore and account-preserving reset rehearsal.
- [x] Membership policies, database guards, API and account/cart/checkout/admin UI implemented.
- [x] R2 adapter and durable cleanup journal implemented; mocked protocol tests are not live R2 acceptance.
- [ ] Authorized source/feed and image redistribution evidence received.
- [ ] Exactly 50 real pilot products source-checked and visually reviewed; owner acceptance received.
- [ ] Full 2,000-product collection, licensed image processing/R2 upload and staging import completed.
- [ ] Full catalog integrity, inventory ledger, source/image provenance and KPI audit passed.
- [ ] R2 buckets, credentials, custom domain, live upload/download/cache/cost checks verified.
- [x] Production backup, independent restore, and checksums verified for the 2026-12-10 benchmark reset.
- [x] Owner approved the Supabase production benchmark reset including application accounts. Reset and reseed completed, and [measurement results were recorded](PERFORMANCE_REPORT.md#4-kiểm-thử-v110-trên-supabase-production--2026-12-10).
- [ ] Staging UAT for six actors on accepted catalog and final independent audit completed.
- [ ] Final regression, cross-browser and security evidence reviewed with no blocking findings.
- [ ] Production cutover, account preservation and read-only smoke tests completed.
- [ ] GitHub Actions verified; main synchronized and clean; v1.1.0 tag created after acceptance.

Do not merge/deploy this branch, reset production or create v1.1.0 merely because local tests pass. The prior release checklist above is historical v1.0.x evidence.
