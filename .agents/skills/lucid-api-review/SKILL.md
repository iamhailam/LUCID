---
name: lucid-api-review
description: >-
  Use when designing, implementing, or reviewing LUCID Express REST API
  endpoints, OpenAPI 3.x contracts, Zod validation, JWT/cookie/CSRF auth,
  5-role RBAC/ownership checks, pricing/checkout logic, uploads, or API security.
---

# LUCID API & Security Review (`lucid-api-review`)

## Scope
Runbook rà soát tầng Express REST API (`/api/v1`) cho dự án LUCID (áp dụng từ `T02`, `T06–T17`, `T29`). Tập trung vào đối chiếu hợp đồng OpenAPI, bảo mật xác thực/phân quyền, chống giả mạo giá và an toàn dữ liệu.

## Review Workflow

### 1. Chuẩn bị ngữ cảnh
1. Đọc `docs/openapi.yaml`, `docs/ACCESS_MATRIX.md` và `docs/DECISIONS.md` (`DEC-09..13`, `DEC-20`, `DEC-21`).
2. Kiểm tra diff theo đúng 5 tầng Modular Monolith: `routes → middlewares → controllers → services → repositories`.

### 2. Checklist Hợp đồng API & Định dạng dữ liệu
- **Khớp OpenAPI**: Method, path (`/api/v1/...`), query/body schema, pagination (`page`, `limit`, `total`, `totalPages`) và status codes (`200/201/400/401/403/404/409/422/429`) khớp `docs/openapi.yaml`.
- **Chuẩn lỗi an toàn**: Trả JSON lỗi thống nhất (`code`, `message`, `details` tùy chọn), **không bao giờ trả `stack`, tên cột/SQL nội bộ hay secret** ra response.
- **Số nguyên lớn & Tiền tệ**:
  - ID `BIGINT` trả dạng `string` an toàn, validate bằng regex số nguyên dương (không ép `Number()` bừa bãi).
  - Tiền VND tính bằng `decimal.js` hoặc SQL `NUMERIC`, làm tròn `ROUND_HALF_UP` theo `DEC-13`, không dùng cộng/nhân float JS thô.
- **Chống rò rỉ dữ liệu nhạy cảm (`SELECT` tường minh)**:
  - API công khai & `CUSTOMER` tuyệt đối không trả `password_hash`, `token_version`, `average_cost`, `unit_cost`, `supplier` hay ghi chú nội bộ nhân viên.
  - Logger (`pino`) cấu hình `redact` cho `password`, `authorization`, `cookie`, `token`, `secret`.

### 3. Checklist Auth, RBAC & Ownership (IDOR)
| Kiểm tra | Yêu cầu bắt buộc | Kịch bản test âm tính cần có |
| --- | --- | --- |
| Đăng ký công khai | Hardcode chỉ gán vai trò `CUSTOMER`; email chuẩn hóa lowercase + trim | Gửi `role: "ADMIN"` hoặc `roles: ["ADMIN"]` trong body vẫn không nâng quyền |
| Mật khẩu & JWT | `bcrypt` (`saltRounds >= 12`), Access/Refresh JWT có hạn; kiểm `users.status = 'ACTIVE'` và `token_version` (`DEC-20`) | Tài khoản vừa bị khóa hoặc đổi mật khẩu → token cũ bị `401` ngay lập tức |
| Cookie & CSRF | HttpOnly Cookie (`SameSite=Lax` local, `SameSite=None; Secure` prod) + CSRF Double-Submit (`X-CSRF-Token`) + CORS Origin Allowlist | Request mutation khác origin hoặc thiếu CSRF header bị chặn `403` |
| RBAC 5 vai trò | Middleware `requireRoles(...)` trên mọi route admin/staff; phân rõ `WAREHOUSE_STAFF` vs `ORDER_STAFF` vs `PROMOTION_STAFF` vs `ADMIN` | `ORDER_STAFF` gọi API nhập kho/chỉnh giá vốn → `403`; `CUSTOMER` gọi `/admin/*` → `403` |
| Ownership (IDOR) | Mọi endpoint `addresses`, `cart`, `wishlists`, `orders`, `returns`, `reviews` kiểm `resource.user_id === req.user.userId` | Khách A đọc/hủy đơn hoặc sửa địa chỉ/review của Khách B → `403` hoặc `404` |
| Rate Limit | Áp dụng giới hạn tần suất cho `/auth/login`, `/auth/register`, `/auth/refresh` | Spam đăng nhập vượt ngưỡng trả `429` |

### 4. Checklist Nghiệp vụ Server-Side, SQLi & Upload
1. **Không tin dữ liệu giá từ Frontend**: `POST /checkout/preview` và `POST /orders` chỉ nhận `variant_id`, `quantity`, `address_id`, `voucher_code` (và tùy chọn `expected_total` để báo `409` nếu giá thay đổi); toàn bộ đơn giá, tồn kho, 5 loại KM, quà tặng, phí ship `30.000` đ và phân bổ voucher do server tính từ DB.
2. **SQL Injection**: 100% truy vấn `pg` dùng tham số `$1, $2...`; mọi cột `ORDER BY` / `sort` đi qua bảng ánh xạ whitelist tĩnh; không nội suy chuỗi trực tiếp vào SQL.
3. **Validation đầu vào**: Mọi `params`, `query`, `body` đều qua schema Zod; Express 5 async errors đi về error middleware thống nhất.
4. **Upload ảnh an toàn**: Kiểm tra MIME thực/magic bytes (`image/jpeg`, `image/png`, `image/webp`), giới hạn kích thước `<= 5 MB`, đổi tên file thành UUID (không dùng tên gốc của client), đi qua tầng `StorageAdapter`.
5. **Idempotency & Concurrency**: Kiểm `idempotency_key` trên `POST /orders`; kiểm tranh chấp tồn/quà/lượt voucher cuối trả `409 CONFLICT` sạch sau khi `ROLLBACK`.

## Lệnh xác minh cục bộ
```powershell
# Chạy unit + API integration tests (Vitest + Supertest trên lucid_test)
npm --prefix backend test

# Kiểm tra lint & rà lỗi bảo mật dependency
npm --prefix backend run lint
npm --prefix backend audit --omit=dev
```

## Định dạng báo cáo Review bắt buộc
1. **Endpoint đã rà soát**: Liệt kê route/module và bộ test đã chạy.
2. **Findings** theo mức độ `Critical` → `High` → `Medium` → `Low` (`file:line`, request tái hiện, Expected vs Actual, đề xuất sửa).
3. **Kết quả xác minh**: Bảng lệnh + `PASS` / `FAIL` / `NOT RUN` (kèm các `TC` liên quan).
4. **Kết luận**: `PASS` | `FAIL` | `BLOCKED`.
