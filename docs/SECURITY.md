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

## v1.1 development security boundaries (2026-12-10)

R2 credentials remain backend-only. The S3 endpoint must exactly match the configured Cloudflare account; public URLs require HTTPS and cannot contain credentials, query strings or fragments. Deletion accepts only generated `products/<uuid>.<image-extension>` keys on the exact configured public origin/path. The existing image upload decoder validates magic bytes, limits bytes/pixels/dimensions, strips metadata and rejects animated/corrupt images.

Before PUT, the R2 adapter inserts a durable cleanup intent. Gallery attachment marks it complete within the database transaction. Failed PUT/HEAD attempts compensate by deletion; an interrupted process leaves a retryable intent. Deleting gallery metadata commits its cleanup intent atomically. A one-hour grace protects in-flight uploads. Workers skip referenced objects, use `SKIP LOCKED`, process at most 50 jobs per invocation and stop automatic attempts at 10; exhausted jobs remain visible for manual investigation. Run `node backend/src/db/storage-cli.js cleanup` for counts; add `--execute` only for the configured environment's cleanup. Production cleanup is not scheduled or executed by this change.

The pilot pipeline uses licensed local feed files and never fetches arbitrary image URLs, preventing an external-URL fetch SSRF surface. It resolves image paths and output directories canonically, caps feed/image size, decodes images, computes SHA-256 and dHash, escapes review HTML and neutralizes CSV formula prefixes. Evidence fields are declarations requiring human review; they do not independently establish legal rights or product authenticity. Missing rights/source/visual evidence is quarantined. No external script or source website security bypass is used.

Production reset is deliberately unsupported by the reset CLI. It accepts explicit local target identity, account checksums, known table classifications and verified backup proof. No application endpoint can reset a database. Native GitHub secret protection settings still require owner access to verify; CLI login is unavailable in this session. Existing local hooks and secret scanning remain enabled.
