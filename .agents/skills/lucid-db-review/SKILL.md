---
name: lucid-db-review
description: >-
  Use when designing, writing, migrating, or reviewing LUCID PostgreSQL
  schemas, SQL migrations, constraints, indexes, transactions, row-locking,
  stored procedures, functions, triggers, views, or DB role privileges.
---

# LUCID Database Review (`lucid-db-review`)

## Scope
Runbook kiểm tra chuyên sâu tầng PostgreSQL cho dự án LUCID (áp dụng từ `T02`, `T04–T05`, `T09–T17`, `T29`, `T31`). Không lặp lại nguyên tắc chung trong `AGENTS.md`; chỉ tập trung vào các điểm dễ phát sinh lỗi ngầm về dữ liệu, đồng thời và báo cáo.

## Review Workflow

### 1. Chuẩn bị ngữ cảnh
1. Đọc `docs/DECISIONS.md` (đặc biệt `DEC-03`, `DEC-04`, `DEC-11..19`, `DEC-23`), `docs/ERD.md` và `docs/DATA_DICTIONARY.md` (nếu đã tạo).
2. Kiểm tra diff các file trong `database/` và `backend/src/repositories/`.
3. Xác nhận môi trường kiểm thử là DB test tách biệt (`lucid_test`), **tuyệt đối không chạy test/reset trên DB dev có dữ liệu hoặc production**.

### 2. Checklist Schema, Migration & Ràng buộc
| Hạng mục | Tiêu chuẩn bắt buộc kiểm tra | Dấu hiệu lỗi (`Critical`/`High`) |
| --- | --- | --- |
| Migration tracking | Có bảng tracking (`schema_migrations`), thứ tự tạo bảng khớp FK, chạy lặp idempotent | Migration tự `DROP SCHEMA`/reset DB hoặc fail khi chạy lại |
| Kiểu dữ liệu | PK `BIGINT GENERATED AS IDENTITY`; tiền `NUMERIC(15,2)`; giá vốn `NUMERIC(15,4)`; số lượng `INTEGER`; thời gian `TIMESTAMPTZ` | Dùng `FLOAT`/`DOUBLE PRECISION` cho tiền/giá vốn hoặc `TIMESTAMP` không có timezone |
| Bất biến tồn kho | `inventory.variant_id` là PK+FK (1–1); `quantity_available` generated (`on_hand - reserved`); `CHECK (0 <= quantity_reserved AND quantity_reserved <= quantity_on_hand)` | Thiếu `CHECK`, để `reserved > on_hand` hoặc thiếu 1–1 SKU |
| Tính duy nhất | `UNIQUE` email chuẩn hóa (lowercase), `sku`, `(product_id, color_id, size_id)`, `order_code`, `voucher.code`, `reviews(order_item_id)`, partial unique 1 active cart/user | Cho phép 2 active cart/user hoặc trùng email hoa/thường |
| Chống xóa dữ liệu giao dịch | `ON DELETE RESTRICT` trên bảng cha đã phát sinh giao dịch; dùng soft deactivate (`status`) | Dùng `ON DELETE CASCADE` xóa dây chuyền đơn hàng/lịch sử kho |
| Audit & Snapshot | `stock_movements` có FK nguồn chứng từ nullable + `actor_id` + `cost`; `order_items` có snapshot tên/SKU/biến thể/giá/giảm giá/`unit_cost` | Bảng lịch sử thiếu chứng từ nguồn hoặc phải join giá hiện tại thay vì snapshot |

### 3. Checklist Transaction, Locking & Anti-Double-Write
1. **Một kết nối duy nhất**: Mọi câu lệnh trong một nghiệp vụ nguyên tử phải dùng cùng một `pg` `client` từ helper `withTransaction(client)`. Không gọi `pool.query(...)` xen giữa transaction.
2. **Không tự COMMIT trong Procedure**: Procedure được caller (Node service) gọi bên trong `BEGIN ... COMMIT` **không được** chứa lệnh `COMMIT` hoặc `ROLLBACK` nội bộ.
3. **Thứ tự khóa chống Deadlock**: Khóa hàng bằng `SELECT ... FOR UPDATE` theo thứ tự cố định tăng dần:
   `inventory (variant_id ASC)` (gồm cả SKU quà tặng) → `promotions (promotion_id ASC)` → `promotion_products` → `vouchers` → `orders` → `order_items` → `payments`.
4. **Chống trừ kho hai lần (`TC-07`)**: Chỉ **một đầu mối** cập nhật `inventory` (`sp_receive_stock`, `sp_issue_stock`, `sp_create_order`, `sp_cancel_order`, `sp_process_return`, `sp_adjust_inventory`). Trigger chỉ làm nhiệm vụ `validate` hoặc ghi `audit`/`history`, **không cập nhật lại tồn kho**.
5. **Idempotency**: Kiểm tra khóa chống lặp (`UNIQUE (user_id, idempotency_key)` trên `orders`; kiểm trạng thái `DRAFT → POSTED` trước khi post kho; chặn hủy/xuất/thu COD/hoàn tiền lần hai).

### 4. Checklist Giá vốn, Báo cáo & Phân quyền DB
- **Giá vốn bình quân di động**: Dùng công thức `(old_on_hand * old_avg + in_qty * in_cost) / (old_on_hand + in_qty)` với `NUMERIC(15,4)`; hàng trả `GOOD` nhập lại đúng `order_items.unit_cost` gốc; hàng không đạt (`restock_qty = 0`) không tăng tồn và không đảo COGS.
- **Chống Double Count trong Views**: Tổng hợp riêng trong CTE/subquery trước khi `JOIN` các bảng 1–N (`order_items`, `payments`, `refunds`, `promotion_usages`); xử lý `exchange_credit_amount`; gom nhóm ngày/tháng theo `AT TIME ZONE 'Asia/Ho_Chi_Minh'`.
- **Hiệu năng & Index**: Mọi index đề xuất mới phải có kiểm chứng `EXPLAIN ANALYZE` trên `lucid_test` (không dùng dữ liệu thật).
- **3 DB Roles**: Xác minh `lucid_app` không là owner/superuser và không có quyền DDL; `lucid_report_reader` chỉ có quyền `SELECT` trên views/bảng cần thiết (test thử `INSERT`/`UPDATE` phải bị từ chối).

## Lệnh xác minh cục bộ (Windows PowerShell — không cần MCP)
```powershell
# Kiểm tra kết nối & danh sách bảng trên DB test
psql -d lucid_test -c "\dt" -c "\dv" -c "\df"

# Kiểm tra quyền tối thiểu của role báo cáo (kỳ vọng lỗi permission denied)
psql -U lucid_report_reader -d lucid_test -c "DELETE FROM orders WHERE order_id = -1;"

# Chạy bộ test SQL/DB (khi đã thiết lập ở T04/T06)
npm --prefix backend test
```

## Định dạng báo cáo Review bắt buộc
1. **Phạm vi kiểm tra**: Danh sách file SQL/repository và DB test đã chạy.
2. **Findings** theo mức độ `Critical` → `High` → `Medium` → `Low`, mỗi mục gồm: `file:line`, mô tả lỗi, cách tái hiện, Expected vs Actual, đề xuất sửa tối thiểu.
3. **Bằng chứng kiểm tra**: Lệnh đã chạy và kết quả `PASS` / `FAIL` / `NOT RUN`.
4. **Kết luận**: `PASS` (0 Critical/High, đủ evidence) | `FAIL` | `BLOCKED`.
