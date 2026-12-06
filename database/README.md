# LUCID Database Directory (PostgreSQL 16/17 — SQL Thuần, Không Dùng ORM)

Thư mục lưu trữ toàn bộ mã nguồn SQL thuần PostgreSQL theo kiến trúc Modular Monolith:

## 1. Cấu trúc thực tế (Đã xác minh trực tiếp trên PostgreSQL — `2026-12-06`)
- `migrations/`: **14 file migration** (`001_init_users_catalog.sql` → `014_audit_final_hardening.sql`), hỗ trợ chạy lặp lại qua bảng `schema_migrations`. Migration `013_audit_remediation.sql` và `014_audit_final_hardening.sql` hoàn thiện toàn bộ khắc phục kiểm toán cuối (hoàn tiền lũy kế, khấu trừ quà tự động `BUY_X_GET_Y`, phân bổ hoàn tiền chuỗi đổi hàng & hủy đơn thay thế, `sp_reconcile_failed_delivery` kiểm chống trùng dòng `COUNT(DISTINCT)`, 6 trigger bất biến chứng từ kho đã chốt kiểm cả `OLD` & `NEW`, `SET search_path` cho 22 functions & 9 procedures, `security_invoker = true` cho 10 views và siết quyền tối thiểu cho `lucid_app`/`lucid_vercel`/`lucid_report_reader`):
  - **39 bảng thực tế** (`36` bảng nghiệp vụ cốt lõi SRS + `2` bảng nghiệp vụ mở rộng `return_status_history` & `user_saved_vouchers` + `1` bảng kỹ thuật `schema_migrations`).
  - **10 Views** nghiệp vụ & báo cáo (`009_sql_views.sql` + `013_audit_remediation.sql`, toàn bộ bật `security_invoker = true`).
  - **22 Functions** (`9` domain functions trong `006`/`013` gồm `fn_calculate_return_gift_deduction` + `13` trigger functions trong `005`/`008`/`013`, đều có `SET search_path = public, pg_temp`).
  - **9 Stored Procedures** nguyên tử (`007_sql_procedures.sql` + `sp_reconcile_failed_delivery` trong `013_audit_remediation.sql`).
  - **31 Triggers** (`6` trigger kiểm tra/audit nghiệp vụ + `6` trigger bất biến chứng từ kho đã chốt + `19` trigger cập nhật `updated_at`).
  - **108 Indexes** (gồm PK/UNIQUE, 8 FK hot-path indexes, `uq_product_images_one_primary`, `uq_stock_issue_items_issue_order_item`, `uq_refunds_return_payment_normal`, `uq_refunds_cancelled_replacement_payment`) & **259 Constraints** (`39` PK, `81` FK, `26` UNIQUE, `113` CHECK).
- `permissions/001_db_roles_and_grants.sql`: Cấp quyền tối thiểu cho `lucid_owner`, `lucid_app` (không có quyền DDL) và `lucid_report_reader` (chỉ đọc).
- `init/01-create-test-db.sql`: Script khởi tạo 2 DB tách biệt (`lucid_dev`, `lucid_test`) cho Docker Compose dự phòng (`DEC-21`).

## 2. Lệnh Khởi tạo & Migration từ Database Sạch
```powershell
# Chạy migration + thiết lập roles + seed dữ liệu chuẩn trên DB test tách biệt
npm run db:migrate:test
npm run db:roles:test
npm run db:seed:test
```
> Không chạy reset/test migration trên `lucid_dev` đang có dữ liệu hoặc cơ sở dữ liệu production.

## 3. Quy trình Sao lưu & Phục hồi (`Backup & Restore`)
Không bao giờ commit tệp `.dump`, `.sql.bak` hoặc `.backup` lên Git (đã chặn trong `.gitignore`).

```powershell
# 1. Sao lưu định dạng nén custom (-Fc) từ PostgreSQL (ví dụ lucid_test)
$PG_BIN = "$env:LOCALAPPDATA\Programs\PostgreSQL\16\pgsql\bin"
& "$PG_BIN\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -Fc -f "C:\temp\lucid_backup.dump" lucid_test

# 2. Tạo database sạch để diễn tập phục hồi
& "$PG_BIN\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d postgres -c "CREATE DATABASE lucid_restore_check;"

# 3. Phục hồi bằng pg_restore
& "$PG_BIN\pg_restore.exe" -h 127.0.0.1 -p 5432 -U postgres --no-owner -d lucid_restore_check "C:\temp\lucid_backup.dump"

# 4. Đối chiếu số lượng bảng, view, function, procedure, trigger, dữ liệu & bất biến tồn kho
& "$PG_BIN\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d lucid_restore_check -c "SELECT COUNT(*) AS tables FROM pg_tables WHERE schemaname='public';"
```
