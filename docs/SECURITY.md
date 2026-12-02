# LUCID — Báo cáo Kiểm tra Bảo mật (T29)

- **Ngày kiểm tra**: `2026-12-02`
- **Kết quả tổng quan**: **PASS (0 lỗ hổng Critical/High, 0 secret lộ trong Git, 0 lỗ hổng `npm audit --omit=dev`)**.

## 1. Quét Secret & Vệ sinh Git
| Hạng mục | Lệnh thực thi | Kết quả |
|---|---|---|
| Kiểm tra file `.env` tracked trong Git | `git ls-files \| Select-String "\.env"` (trừ `.env.example`) | **0 file** (**PASS**) |
| Quét chuỗi secret/connection string trong code & docs | `git grep -E "(postgresql://\|postgres://\|BEGIN RSA PRIVATE KEY\|...)"` | **0 khớp** (**PASS**) |
| Quét vi phạm sao chép logo/ảnh Gucci | `git grep -in "gucci" -- backend/src frontend/src` + kiểm tra trực quan 24 ảnh trên 2 trang Catalog | Chỉ 1 dòng comment quy tắc tại `seed.js:15`; **0 logo Gucci** (**PASS**) |
| Dependency audit Backend | `npm --prefix backend audit --omit=dev` | **0 vulnerabilities** (**PASS**) |
| Dependency audit Frontend | `npm --prefix frontend audit --omit=dev` | **0 vulnerabilities** (**PASS**) |

## 2. Kiểm tra OWASP Top 10 & Phòng thủ Đa tầng LUCID

| Nhóm bảo mật | Cơ chế đã cài đặt & Xác minh | Bằng chứng |
|---|---|---|
| **SQL Injection (A03)** | 100% truy vấn `pg` dùng tham số hóa `$1..$n`; whitelist cột `ORDER BY` cố định (`PUBLIC_SORT_WHITELIST`); không nối chuỗi input người dùng | Đã rà soát toàn bộ 10 module `backend/src/modules/*` |
| **Broken Access Control / IDOR (A01)** | Middleware `authenticate` + `requireRoles(...)` trên server cho đủ 5 vai trò (`CUSTOMER`, `ADMIN`, `WAREHOUSE_STAFF`, `ORDER_STAFF`, `PROMOTION_STAFF`); ownership check trên `addresses`, `orders`, `returns`, `reviews`; public register dùng Zod `.strict()` chống gán `roles` | Đã kiểm chứng tự động trong `auth_rbac_catalog.test.js`, `orders_concurrency_lifecycle.test.js`, `returns_reviews_reports.test.js` |
| **Authentication & Session (A07)** | Mật khẩu băm `bcrypt@6.0.0` (cost 12); Access/Refresh JWT lưu trong **HttpOnly Cookie** (`SameSite=Lax` dev / `SameSite=None; Secure` production); `token_version` thu hồi ngay phiên cũ khi đổi mật khẩu, đổi vai trò hoặc khóa tài khoản; rate limit 30 req/15p cho `/auth/*` | PASS `auth_rbac_catalog.test.js` |
| **CSRF Protection** | Double-Submit Cookie (`lucid_csrf_token` + header `X-CSRF-Token`) bắt buộc trên mọi `POST`/`PUT`/`PATCH`/`DELETE` dùng Cookie | PASS `auth_rbac_catalog.test.js` (403 `CSRF_TOKEN_INVALID` khi thiếu header) |
| **Data Exposure (A02)** | Không bao giờ trả `password_hash`, stack trace, `unit_cost`, `average_cost` cho `CUSTOMER` hay public API; `ORDER_STAFF` cũng không thấy `unit_cost`; `lucid_report_reader` bị chặn `SELECT` bảng `users` ở tầng PostgreSQL | PASS `seed_and_roles.test.js` & `orders_concurrency_lifecycle.test.js` |
| **File Upload Abuse** | `multer` giới hạn 5 MB, kiểm tra **magic bytes** thật (JPEG/PNG/WebP), sinh tên UUID mới, không thực thi file tĩnh | PASS `storage.service.js` & `auth_rbac_catalog.test.js` |
| **HTTP Headers & CORS (A05)** | `helmet` bật chuẩn bảo mật, `cors` chỉ cho phép danh sách `CORS_ORIGIN` rõ ràng với `credentials: true` | `backend/src/app.js` |
| **Least-Privilege DB Roles** | 3 role PostgreSQL tách biệt: `lucid_owner` (chỉ chạy migration), `lucid_app` (runtime API, bị chặn DDL & bị chặn `DELETE` bảng lịch sử/đơn hàng), `lucid_report_reader` (chỉ đọc 10 views & bảng phi nhạy cảm) | PASS `seed_and_roles.test.js` |
| **Business Logic Integrity** | Server Pricing Engine duy nhất (không tin giá FE), `decimal.js` `ROUND_HALF_UP`, khóa hàng `FOR UPDATE` theo thứ tự ID tăng dần, `Idempotency-Key`, trigger `trg_inventory_audit` cấm sửa tồn ngoài Procedure | PASS `TC-03` → `TC-22` |
