# traceability.md — LUCID | Ma Trận Truy Vết Yêu Cầu (`FR / BR / NFR → Task → Test`)

> **Ngày lập**: 2026-12-02 | **Cập nhật lần cuối**: 2026-12-02, bổ sung bằng chứng kiểm thử `T30`.
> **Mục đích**: Đảm bảo 100% yêu cầu chức năng (`8 FR`), quy tắc nghiệp vụ (`53 BR`), yêu cầu phi chức năng (`10 NFR`), kịch bản kiểm thử bắt buộc (`TC-01..18 + bổ sung`), 36 bảng nền, 32 đối tượng SQL nâng cao và 34 nhóm màn hình đều được ánh xạ đầy đủ tới các nhiệm vụ `T00–T31` và có bằng chứng kiểm thử.
> **Trạng thái hiện tại**. Bằng chứng các lần nghiệm thu local được tổng hợp trong [TEST_REPORT.md](TEST_REPORT.md). `T30` đạt phần kiểm thử local và còn Gate 5 trên HTTPS công khai. [BLOCKERS.md](BLOCKERS.md)

---

## 1. Ma trận 8 Phân hệ Chức năng (`FR-01` → `FR-08`)

| Mã FR | Phân hệ | Vai trò chính | Bảng CSDL nền | Đối tượng SQL chính | Task triển khai | Test chính | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `FR-01` | Tài khoản & Phân quyền | Tất cả 5 vai trò | `roles`, `users`, `user_roles`, `addresses` | `trg_update_timestamp` | `T04, T05, T07, T20, T23` | `TC-01, TC-15` | `NOT RUN` |
| `FR-02` | Sản phẩm (Catalog) | `ADMIN`, `GUEST`, `CUSTOMER` | `categories`, `brands`, `products`, `colors`, `sizes`, `product_variants`, `product_images` | `vw_product_catalog`, `trg_update_timestamp` | `T04, T05, T08, T19, T23` | `TC-02` | `NOT RUN` |
| `FR-03` | Kho hàng & Giá vốn | `WAREHOUSE_STAFF`, `ADMIN` | `suppliers`, `inventory`, `stock_receipts`, `stock_receipt_items`, `stock_issues`, `stock_issue_items`, `stock_movements`, `stock_checks`, `stock_check_items` | `vw_inventory_summary`, `vw_low_stock`, `fn_calculate_average_cost`, `fn_get_available_stock`, `sp_receive_stock`, `sp_issue_stock`, `sp_adjust_inventory`, `trg_inventory_audit` | `T04, T05, T09, T10, T14, T15, T24` | `TC-03, TC-07, TC-17, TC-19` | `NOT RUN` |
| `FR-04` | Mua sắm (Storefront) | `CUSTOMER` | `carts`, `cart_items`, `wishlists` | `fn_get_available_stock`, `fn_validate_voucher`, `fn_calculate_discount`, `fn_calculate_order_total` | `T12, T13, T20, T21` | `TC-04, TC-05, TC-11, TC-16` | `NOT RUN` |
| `FR-05` | Khuyến mãi & Voucher | `PROMOTION_STAFF`, `ADMIN` | `promotions`, `promotion_products`, `vouchers`, `promotion_gifts`, `promotion_usages` | `vw_promotion_performance`, `fn_validate_voucher`, `fn_calculate_discount` | `T11, T12, T13, T14, T25` | `TC-08, TC-09, TC-10, TC-11, TC-22` | `NOT RUN` |
| `FR-06` | Đơn hàng & COD | `CUSTOMER`, `ORDER_STAFF`, `WAREHOUSE_STAFF`, `ADMIN` | `orders`, `order_items`, `order_status_history`, `payments` | `vw_order_details`, `sp_create_order`, `sp_cancel_order`, `sp_confirm_delivery`, `trg_order_status_history`, `trg_validate_order_transition` | `T13, T14, T21, T22, T26` | `TC-04, TC-05, TC-06, TC-07, TC-16, TC-19, TC-20` | `NOT RUN` |
| `FR-07` | Đổi trả, Hoàn tiền & Đánh giá | `CUSTOMER`, `ORDER_STAFF`, `WAREHOUSE_STAFF`, `ADMIN` | `returns`, `return_items`, `refunds`, `reviews` | `fn_check_return_eligibility`, `fn_check_review_eligibility`, `fn_calculate_refund`, `sp_process_return`, `sp_process_refund`, `trg_validate_return`, `trg_validate_review` | `T15, T22, T26` | `TC-12, TC-13, TC-14, TC-18, TC-21` | `NOT RUN` |
| `FR-08` | Báo cáo & Thống kê | `ADMIN`, nhân viên theo phạm vi | Toàn bộ bảng giao dịch/kho/KM | `vw_daily_revenue`, `vw_monthly_revenue`, `vw_monthly_profit`, `vw_best_selling_products`, `vw_customer_statistics`, `vw_promotion_performance`, `vw_inventory_summary`, `vw_low_stock` | `T16, T27` | `TC-17, TC-18` | `NOT RUN` |

---

## 2. Ma trận đầy đủ 53 Quy tắc Nghiệp vụ (`BR-01` → `BR-53`)

### 2.1. Sản phẩm (`BR-01` – `BR-09`)

| Mã BR | Tóm tắt quy tắc | Quyết định | Cơ chế đảm bảo (DB / Backend) | Task | Test liên quan | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| `BR-01` | SP thuộc đúng 1 thương hiệu & 1 danh mục chính | `DEC-01` | FK `NOT NULL` `category_id`, `brand_id` | `T02, T04, T08` | `T04/T08-Catalog` | `NOT RUN` |
| `BR-02` | SP có nhiều ảnh & ít nhất 1 biến thể để bán | `DEC-01` | 1–N `product_images`, 1–N `product_variants`, kiểm active variant khi mở bán | `T02, T04, T08, T19` | `T08-Catalog` | `NOT RUN` |
| `BR-03` | Mã `SKU` duy nhất toàn hệ thống | `DEC-03` | `UNIQUE(sku)` trên `product_variants` | `T04, T08` | `TC-02` | `NOT RUN` |
| `BR-04` | Bộ ba `(product_id, color_id, size_id)` duy nhất | `DEC-01` | `UNIQUE(product_id, color_id, size_id)` | `T04, T08` | `TC-02` | `NOT RUN` |
| `BR-05` | Giá bán riêng theo SKU; size S–XL / 36–45 / One Size | `DEC-01` | `product_variants.selling_price`, `sizes(size_type, size_code)` | `T04, T05, T08, T19` | `T08-Variant` | `NOT RUN` |
| `BR-06` | Giá bán và giá vốn không âm | `DEC-04` | `CHECK (selling_price >= 0)`, `CHECK (average_cost >= 0)`, `CHECK (unit_cost >= 0)` | `T04, T08, T09` | `T04-Check` | `NOT RUN` |
| `BR-07` | Chỉ SP & biến thể `ACTIVE` được mua | `DEC-01` | Filter public API + check ở `cart`/`checkout`/`sp_create_order` | `T08, T12, T13, T19` | `T08/T12-Inactive` | `NOT RUN` |
| `BR-08` | Không xóa vật lý dữ liệu đã phát sinh giao dịch | `DEC-01` | `ON DELETE RESTRICT` + soft deactivate (`status`) | `T04, T08, T23` | `T04/T08-SoftDelete` | `NOT RUN` |
| `BR-09` | 9 danh mục thời trang & giới tính (Nam/Nữ/Unisex) | `DEC-01` | Seed 9 danh mục chuẩn + `CHECK (gender IN ...)` | `T04, T05, T08, T19` | `T05/T08-Catalog` | `NOT RUN` |

### 2.2. Kho hàng & Giá vốn (`BR-10` – `BR-19`)

| Mã BR | Tóm tắt quy tắc | Quyết định | Cơ chế đảm bảo (DB / Backend) | Task | Test liên quan | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| `BR-10` | Quản lý tồn 1–1 theo từng SKU | `DEC-03` | `inventory.variant_id` là `PK` kiêm `FK`; tạo cùng SKU trong tx | `T04, T08` | `T04/T08-Inventory` | `NOT RUN` |
| `BR-11` | `available = on_hand - reserved`; `0 <= reserved <= on_hand` | `DEC-03` | Cột sinh `GENERATED ALWAYS AS`, `CHECK` constraints | `T04, T09, T10, T13` | `TC-04, TC-05` | `NOT RUN` |
| `BR-12` | Ngưỡng cảnh báo tồn thấp riêng từng SKU, mặc định 5 | `DEC-03` | `low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (>=0)`, `vw_low_stock` | `T04, T10, T24` | `T10-LowStock` | `NOT RUN` |
| `BR-13` | Đặt đơn khóa tồn theo thứ tự SKU & tăng `reserved` ngay | `DEC-03` | `SELECT ... FOR UPDATE ORDER BY variant_id` trong `sp_create_order` | `T13, T17` | `TC-04, TC-05` | `NOT RUN` |
| `BR-14` | Hủy trước xuất giải phóng `reserved` đúng 1 lần | `DEC-03` | `sp_cancel_order` kiểm status + `FOR UPDATE` + idempotent | `T14, T17` | `TC-06, TC-20` | `NOT RUN` |
| `BR-15` | Xuất kho giảm đồng thời `on_hand` & `reserved`, snapshot `unit_cost`, không trừ 2 lần | `DEC-03, DEC-04` | `sp_issue_stock` (nhánh đơn hàng) + khóa status + 1 tầng cập nhật | `T10, T14, T17` | `TC-07, TC-17, TC-19` | `NOT RUN` |
| `BR-16` | Giao thất bại không tự cộng kho; chỉ hoàn sau khi nhận & kiểm tra | `DEC-18` | `return_reconciled_at` do `WAREHOUSE_STAFF` xác nhận trước khi hủy | `T14, T26` | `T14-DeliveryFailed` | `NOT RUN` |
| `BR-17` | Mọi biến động ghi `stock_movements` (chứng từ, actor, thời gian, giá vốn) | `DEC-23` | FK nguồn nullable + `actor_id` + `TIMESTAMPTZ` + audit thống nhất | `T04, T09, T10, T14, T15` | `TC-03, TC-07` | `NOT RUN` |
| `BR-18` | Phiếu `POSTED` bất biến; kiểm kê có lý do/duyệt & `on_hand >= reserved` | `DEC-03` | State check `DRAFT -> POSTED`, kiểm stale count, `sp_adjust_inventory` | `T09, T10, T24` | `T09/T10-Immutable` | `NOT RUN` |
| `BR-19` | Giá vốn bình quân gia quyền di động; restock theo giá vốn gốc; Transaction nguyên tử | `DEC-04, DEC-13` | `fn_calculate_average_cost`, `withTransaction(client)`, `ROLLBACK` khi lỗi | `T09, T13, T15, T16` | `TC-03, TC-16, TC-17` | `NOT RUN` |

### 2.3. Khuyến mãi & Voucher (`BR-20` – `BR-29`)

| Mã BR | Tóm tắt quy tắc | Quyết định | Cơ chế đảm bảo (DB / Backend) | Task | Test liên quan | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| `BR-20` | Đủ 5 loại KM: `PERCENTAGE`, `FLASH_SALE`, `BUY_X_GET_Y`, `VOUCHER`, `FREE_SHIPPING` | `DEC-09..12` | `CHECK (type IN ...)`, bảng cấu hình chuyên biệt + Pricing Engine | `T04, T11, T12, T25` | `TC-08..11` | `NOT RUN` |
| `BR-21` | Kiểm tra thời gian hiệu lực (`start_at < end_at`) & trạng thái `ACTIVE` | `DEC-07` | `CHECK (start_at < end_at)` + check `NOW()` tại server | `T04, T11, T12, T13` | `TC-08` | `NOT RUN` |
| `BR-22` | Kiểm soát `usage_limit`, `per_user_limit`, quota SKU Flash Sale đồng thời | `DEC-11` | `FOR UPDATE` trên `promotions`/`promotion_products`/`vouchers` + `CHECK` | `T04, T11, T13, T17` | `TC-09, TC-22` | `NOT RUN` |
| `BR-23` | Quà `BUY_X_GET_Y` đủ tồn khả dụng, giữ & xuất như hàng thường | `DEC-12` | Khóa tồn SKU quà cùng đơn, tạo `order_items(is_gift=true)`, xuất kho & tính COGS | `T12, T13, T14, T16` | `TC-10` | `NOT RUN` |
| `BR-24` | Voucher unique code, `min_order_value`, `max_discount`, tổng/per-user limit | `DEC-10` | `UNIQUE(code)`, `fn_validate_voucher`, kiểm tra trong tx | `T04, T11, T12, T13` | `TC-08, TC-09, TC-22` | `NOT RUN` |
| `BR-25` | `FREE_SHIPPING` miễn tối đa phí ship (`30.000 đ`) khi đạt ngưỡng | `DEC-10` | So sánh `merchandise_net_before_ship >= min_order_value`, cap bằng `shipping_fee` | `T11, T12, T13` | `TC-11` | `NOT RUN` |
| `BR-26` | 1 ưu đãi trực tiếp/SP + tối đa 1 Voucher + 1 Freeship/đơn | `DEC-09, DEC-10` | Thuật toán ưu tiên + tie-break tất định trong Pricing Engine | `T12, T13` | `TC-11` | `NOT RUN` |
| `BR-27` | Thứ tự tính: Giá gốc → Trực tiếp/quà → Voucher → Ship → Freeship | `DEC-10, DEC-13` | `fn_calculate_order_total` + `decimal.js`, fixture `1m-200k-80k+30k-30k=720k` | `T12, T13` | `TC-11` | `NOT RUN` |
| `BR-28` | Mức giảm không vượt giá trị hợp lệ; tổng thanh toán không âm | `DEC-13` | Clamp mức giảm + `CHECK (total_amount >= 0)` | `T04, T12, T13` | `TC-11` | `NOT RUN` |
| `BR-29` | Snapshot giảm giá (tổng & dòng), `promotion_usages`; hủy giải phóng 1 lần; không xóa KM đã dùng | `DEC-13` | Lưu `direct_discount_amount`/`voucher_discount_amount`, trạng thái `RELEASED` idempotent | `T04, T11, T13, T14` | `TC-06, TC-20` | `NOT RUN` |

### 2.4. Đơn hàng & COD (`BR-30` – `BR-39`)

| Mã BR | Tóm tắt quy tắc | Quyết định | Cơ chế đảm bảo (DB / Backend) | Task | Test liên quan | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| `BR-30` | Bắt buộc đăng nhập, giỏ hợp lệ & địa chỉ hợp lệ mới đặt đơn | `DEC-02` | `authenticate` + kiểm giỏ/SKU active + kiểm địa chỉ thuộc user | `T12, T13, T21` | `TC-04, TC-15` | `NOT RUN` |
| `BR-31` | Chỉ hỗ trợ COD; phí ship mặc định `30.000 VND` | `DEC-02` | `CHECK (method = 'COD')`, hằng số `SHIPPING_FEE = 30000` ở server | `T04, T12, T13` | `TC-11` | `NOT RUN` |
| `BR-32` | Server tự tính lại giá/tồn/KM/tổng tiền, không tin Frontend | `DEC-06` | `POST /orders` đọc DB & tính lại trong transaction | `T12, T13, T21` | `T12/T13-PriceTamper` | `NOT RUN` |
| `BR-33` | Lưu snapshot địa chỉ, SP/SKU/biến thể, đơn giá, giảm giá | `DEC-23` | Cột snapshot trên `orders` và `order_items` | `T04, T13, T22, T26` | `T13-Snapshot` | `NOT RUN` |
| `BR-34` | Chuỗi trạng thái chuẩn `PENDING→CONFIRMED→PACKING→SHIPPING→DELIVERED→COMPLETED` | `DEC-05` | State machine ở Service + `trg_validate_order_transition` | `T01, T14, T16, T26` | `T14-Transitions` | `NOT RUN` |
| `BR-35` | Khách tự hủy ở `PENDING`/`CONFIRMED` (trước `PACKING`) | `DEC-05` | Kiểm ownership + status trong `sp_cancel_order` | `T14, T22` | `TC-06` | `NOT RUN` |
| `BR-36` | Nhân viên hủy được tại `PENDING`/`CONFIRMED`/`PACKING` (trước xuất) có lý do | `DEC-05` | RBAC `ORDER_STAFF`/`ADMIN` + kiểm chưa có phiếu xuất `POSTED` + bắt buộc `reason` | `T14, T26` | `T14-StaffCancel` | `NOT RUN` |
| `BR-37` | `SHIPPING → DELIVERY_FAILED`, cho giao lại, chỉ hủy sau kho đối soát | `DEC-18` | `delivery_attempt_count <= 3`, `return_reconciled_at IS NOT NULL` | `T14, T26` | `T14-DeliveryFailed` | `NOT RUN` |
| `BR-38` | Mọi chuyển trạng thái ghi `order_status_history` (cũ/mới/actor/lý do/thời gian) | `DEC-23` | `trg_order_status_history` (hoặc 1 đầu mối duy nhất chống ghi trùng) | `T14, T16, T22, T26` | `T14-History` | `NOT RUN` |
| `BR-39` | Ghi doanh thu khi `DELIVERED/COMPLETED` & COD `COLLECTED` (idempotent) | `DEC-19` | `sp_confirm_delivery` + `payments.status = 'COLLECTED'` + view báo cáo | `T14, T16, T26, T27` | `TC-17, TC-18` | `NOT RUN` |

### 2.5. Đổi trả & Hoàn tiền (`BR-40` – `BR-48`)

| Mã BR | Tóm tắt quy tắc | Quyết định | Cơ chế đảm bảo (DB / Backend) | Task | Test liên quan | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| `BR-40` | Gửi yêu cầu đổi/trả trong vòng 7 ngày từ `delivered_at`, có lý do | `DEC-05` | `fn_check_return_eligibility` + `trg_validate_return` | `T15, T22` | `TC-12` | `NOT RUN` |
| `BR-41` | Tổng SL đang xử lý + đã duyệt không vượt SL đã mua của từng `order_item` | `DEC-05` | `FOR UPDATE` trên `order_items` + tổng hợp `return_items` không bị `REJECTED` | `T15, T17` | `T15-OverReturn` | `NOT RUN` |
| `BR-42` | Luồng chuẩn `REQUESTED → APPROVED/REJECTED → RECEIVED → INSPECTED → RESOLVED` | `DEC-05` | Validate transition đổi trả ở Service & Trigger | `T01, T15, T26` | `T15-Transitions` | `NOT RUN` |
| `BR-43` | `ORDER_STAFF` duyệt/từ chối; `WAREHOUSE_STAFF` nhận & kiểm tra chất lượng | `DEC-06` | RBAC tách rõ endpoint duyệt vs endpoint nhận/kiểm hàng | `T15, T26` | `TC-15, T15-RBAC` | `NOT RUN` |
| `BR-44` | Chỉ hàng đạt (`GOOD`, `restock_qty`) nhập lại tồn theo giá vốn gốc & tính lại BQ | `DEC-04, DEC-16` | `sp_process_return` + `fn_calculate_average_cost` + `stock_movements` | `T15, T16` | `TC-13, TC-18` | `NOT RUN` |
| `BR-45` | Hàng không đạt (`DEFECTIVE_STORE`/`DAMAGED_BY_CUSTOMER`) không tăng tồn bán được | `DEC-16` | `restock_qty = 0` khi `condition <> 'GOOD'`, `CHECK` ràng buộc | `T04, T15` | `TC-13` | `NOT RUN` |
| `BR-46` | Hoàn tiền mô phỏng lưu `refunds` (số tiền, `return_id`, `payment_id`, actor, thời gian), idempotent | `DEC-14, DEC-15` | `sp_process_refund` + khóa `returns`/`payments` + chống hoàn đúp | `T15, T26` | `TC-18, TC-21` | `NOT RUN` |
| `BR-47` | Tổng hoàn tiền không vượt số tiền COD đã thu | `DEC-14, DEC-15` | `fn_calculate_refund` + kiểm tổng `refunds.amount <= payments.amount` dưới khóa | `T15, T17` | `TC-18, T15-OverRefund` | `NOT RUN` |
| `BR-48` | Đổi hàng bằng trả hàng + đơn thay thế liên kết, kiểm tồn, xử lý chênh lệch, không double count | `DEC-17` | `orders.replacement_for_order_id` + `exchange_credit_amount` + view báo cáo | `T15, T16, T26` | `T15-Exchange, T16-Report` | `NOT RUN` |

### 2.6. Đánh giá (`BR-49` – `BR-53`)

| Mã BR | Tóm tắt quy tắc | Quyết định | Cơ chế đảm bảo (DB / Backend) | Task | Test liên quan | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| `BR-49` | Chỉ người đã mua và đơn đã `DELIVERED`/`COMPLETED` được đánh giá | `DEC-05` | `fn_check_review_eligibility` + `trg_validate_review` | `T15, T22` | `TC-14` | `NOT RUN` |
| `BR-50` | Điểm đánh giá từ `1` đến `5` | `DEC-05` | `CHECK (rating BETWEEN 1 AND 5)` + Zod | `T04, T15, T22` | `T15-ReviewValidation` | `NOT RUN` |
| `BR-51` | Mỗi `order_item_id` tối đa 1 đánh giá | `DEC-05` | `UNIQUE(order_item_id)` trên `reviews` | `T04, T15` | `T15-ReviewUnique` | `NOT RUN` |
| `BR-52` | Khách chỉ được sửa đánh giá của chính mình | `DEC-06` | Ownership check `review.user_id === req.user.userId` | `T15, T22` | `TC-15, T15-ReviewIDOR` | `NOT RUN` |
| `BR-53` | Chỉ `ADMIN` được ẩn/hiện đánh giá vi phạm | `DEC-06` | `requireRoles('ADMIN')` cập nhật `reviews.status` | `T15, T23` | `TC-15, T15-Moderation` | `NOT RUN` |

---

## 3. Ma trận 10 Yêu cầu Phi chức năng (`NFR-01` → `NFR-10`)

| Mã NFR | Mô tả tóm tắt | Task cài đặt | Task kiểm chứng | Trạng thái |
| --- | --- | --- | --- | --- |
| `NFR-01` | Bảo mật Auth (`bcrypt`, JWT/HttpOnly Cookie/CSRF, `token_version`, RBAC, rate limit) | `T06, T07, T30` | `T07, T17, T29, T30` | Phiên, CSRF và RBAC `PASS` local. Phiên qua cloud chờ Gate 5. [TEST_REPORT.md](TEST_REPORT.md) |
| `NFR-02` | SQL tham số hóa, Zod validation, Helmet, CORS, ẩn secret/stack trace/giá vốn, upload an toàn | `T06, T08` | `T17, T29` | `NOT RUN` |
| `NFR-03` | 3 DB Roles tối thiểu (`lucid_owner`, `lucid_app`, `lucid_report_reader`) | `T05, T16` | `T05, T17, T29` | `NOT RUN` |
| `NFR-04` | ACID Transaction 1 client, khóa tăng dần, concurrency, idempotency, rollback toàn phần | `T04, T06, T09, T10, T13–T15` | `T09, T10, T13–T15, T17` | `NOT RUN` |
| `NFR-05` | `NUMERIC(15,2)`/`(15,4)` + `decimal.js`, `BIGINT` string, `TIMESTAMPTZ` + `Asia/Ho_Chi_Minh` | `T04, T06, T12, T16` | `T12, T16, T27` | `NOT RUN` |
| `NFR-06` | Truy vấn/API phổ biến `< 2s` trên môi trường test; `EXPLAIN ANALYZE` cho index | `T04, T16` | `T16, T29` | `NOT RUN` |
| `NFR-07` | Responsive 375/768/1440, 4 trạng thái UI, keyboard focus, label, contrast, Luxury Minimalism | `T18–T27` | `T18–T28` | `NOT RUN` |
| `NFR-08` | Kiến trúc Modular Monolith sạch, 1 tầng transaction, không mock chức năng đã nghiệm thu | `T03, T06, T18` | `T17, T28, T31` | `NOT RUN` |
| `NFR-09` | `.env.example`, migration reproducible, `pg_dump`/`pg_restore` test, HTTPS deploy, `README` Windows | `T03, T04, T29, T30` | `T29, T30, T31` | Backup/restore `PASS` local. Migration Neon qua TLS và hồi quy cấu hình Vercel `PASS`. HTTPS công khai `BLOCKED`. [TEST_REPORT.md](TEST_REPORT.md) · [BLK-01](BLOCKERS.md) |
| `NFR-10` | Không sao chép tài sản Gucci, ảnh có bản quyền hợp lệ, dữ liệu demo rõ ràng, bảo vệ admin demo | `T01, T05, T18, T30` | `T28, T30, T31` | `NOT RUN` |

---

## 4. Ma trận Kịch bản Kiểm thử Bắt buộc (`TC-01` → `TC-22`)

| Mã TC | Kịch bản kiểm thử (SRS §11.1) | Ánh xạ BR/NFR | Task test đầu tiên | Task hồi quy | Kết quả |
| --- | --- | --- | --- | --- | --- |
| `TC-01` | Đăng ký email trùng (không phân biệt hoa thường) bị từ chối | `FR-01`, `NFR-01` | `T04, T07` | `T17, T28` | `NOT RUN` |
| `TC-02` | Tạo biến thể trùng `SKU` hoặc trùng `(product, color, size)` bị từ chối | `BR-03, BR-04` | `T04, T08` | `T17, T28` | `NOT RUN` |
| `TC-03` | Phiếu nhập kho cập nhật đúng `on_hand`, giá vốn bình quân (`100×150k + 50×180k = 160k`) & audit | `BR-17, BR-18, BR-19` | `T09` | `T17, T28` | `NOT RUN` |
| `TC-04` | Đặt hàng vượt tồn khả dụng (`available`) bị từ chối | `BR-11, BR-13, BR-30` | `T13` | `T17, T21, T28` | `NOT RUN` |
| `TC-05` | Hai khách đặt đồng thời (mỗi người mua 4 khi tồn còn 5) — chỉ 1 thắng, không bán vượt kho | `BR-11, BR-13, NFR-04` | `T13` | `T17, T28` | `NOT RUN` |
| `TC-06` | Khách hủy đơn trước `PACKING` giải phóng `reserved` và lượt khuyến mãi | `BR-14, BR-29, BR-35` | `T14` | `T17, T22, T28` | `NOT RUN` |
| `TC-07` | Xuất kho đơn hàng giảm đồng thời `on_hand` và `reserved`, tuyệt đối không trừ 2 lần | `BR-15, BR-17` | `T14` | `T17, T26, T28` | `NOT RUN` |
| `TC-08` | Voucher hết hạn / chưa hiệu lực / không đạt `min_order_value` bị từ chối | `BR-21, BR-24` | `T12, T13` | `T17, T21, T28` | `NOT RUN` |
| `TC-09` | Voucher vượt `usage_limit` hoặc `per_user_limit` bị từ chối | `BR-22, BR-24` | `T12, T13` | `T17, T28` | `NOT RUN` |
| `TC-10` | Chương trình `BUY_X_GET_Y` khi hết tồn kho quà tặng không được áp dụng | `BR-23, DEC-12` | `T12, T13` | `T17, T28` | `NOT RUN` |
| `TC-11` | Kết hợp ưu đãi SP + Voucher + Freeship tính đúng `1.000.000 − 200.000 − 80.000 + 30.000 − 30.000 = 720.000 đ` | `BR-25..28, DEC-10, DEC-13` | `T12, T13` | `T17, T21, T28` | `NOT RUN` |
| `TC-12` | Yêu cầu đổi/trả quá 7 ngày kể từ `delivered_at` bị từ chối | `BR-40` | `T15` | `T17, T22, T28` | `NOT RUN` |
| `TC-13` | Hàng trả kiểm tra không đạt (`DEFECTIVE_STORE`/`DAMAGED_BY_CUSTOMER`) không tăng tồn bán được | `BR-44, BR-45, DEC-16` | `T15` | `T17, T26, T28` | `NOT RUN` |
| `TC-14` | Khách chưa mua hoặc đơn chưa `DELIVERED`/`COMPLETED` bị từ chối đánh giá | `BR-49, BR-51` | `T15` | `T17, T22, T28` | `NOT RUN` |
| `TC-15` | Nhân viên truy cập API sai vai trò / khách truy cập dữ liệu người khác (IDOR) bị chặn `403` | `FR-01, BR-43, BR-52, BR-53, NFR-01` | `T07, T14, T15` | `T17, T23, T28, T29` | `NOT RUN` |
| `TC-16` | Tiêm lỗi giữa giao dịch checkout làm `ROLLBACK` toàn bộ (đơn, giỏ, tồn, quota không đổi) | `BR-19, NFR-04` | `T06, T13` | `T17` | `NOT RUN` |
| `TC-17` | Nhập kho lô mới với đơn giá khác không làm thay đổi lợi nhuận gộp của đơn đã xuất trước đó | `BR-15, BR-19, DEC-19` | `T16` | `T17, T27, T28` | `NOT RUN` |
| `TC-18` | Hoàn tiền một phần cập nhật chính xác báo cáo doanh thu thuần, hoàn tiền và lợi nhuận gộp | `BR-46, BR-47, DEC-19` | `T15, T16` | `T17, T27, T28` | `NOT RUN` |
| `TC-19` *(Bổ sung)* | Gọi xuất kho lặp (idempotency) không tạo biến động kho lần hai | `BR-15, BR-18, NFR-04` | `T10, T14` | `T17` | `NOT RUN` |
| `TC-20` *(Bổ sung)* | Gọi hủy đơn lặp (idempotency) không giải phóng `reserved` / quota lần hai | `BR-14, BR-29, NFR-04` | `T14` | `T17` | `NOT RUN` |
| `TC-21` *(Bổ sung)* | Gọi hoàn tiền lặp / hoàn vượt COD đã thu bị chặn an toàn | `BR-46, BR-47, NFR-04` | `T15` | `T17` | `NOT RUN` |
| `TC-22` *(Bổ sung)* | Hai giao dịch đồng thời dùng lượt cuối cùng của Voucher / quota Flash Sale — chỉ 1 giao dịch hợp lệ thắng | `BR-22, BR-24, DEC-11, NFR-04` | `T13` | `T17` | `NOT RUN` |

---

## 5. Ánh xạ 36 Bảng nền, 32 Đối tượng SQL & 34 Nhóm Màn hình

- **36 Bảng nền (+ `#37 schema_migrations`, `#38 return_status_history` đã duyệt Gate 2)**: Thiết kế chi tiết tại `T02` ([ERD.md](ERD.md), [DATA_DICTIONARY.md](DATA_DICTIONARY.md), [NORMALIZATION.md](NORMALIZATION.md) — `DONE`) → Tạo DDL & constraints tại `T04` → Seed & phân quyền DB tại `T05` → Kiểm chứng cuối tại `T31`.
- **Hợp đồng REST API `/api/v1`**: Đặc tả đầy đủ 84 paths / 106 operations tại [openapi.yaml](openapi.yaml) (`T02` — `DONE`) → Khởi tạo `/health` & `/ready` tại `T03` → Triển khai đầy đủ tại `T06–T16` → Đối chiếu kiểm thử tại `T17`.
- **10 Views**: `vw_product_catalog` (`T08/T16`), `vw_inventory_summary` & `vw_low_stock` (`T10/T16`), `vw_order_details` (`T14/T16`), 6 view báo cáo (`vw_daily_revenue`, `vw_monthly_revenue`, `vw_monthly_profit`, `vw_best_selling_products`, `vw_customer_statistics`, `vw_promotion_performance`) hoàn thiện & đối chiếu tại `T16`.
- **8 Functions**: `fn_calculate_average_cost` (`T09`), `fn_get_available_stock` (`T10/T12`), `fn_validate_voucher` / `fn_calculate_discount` / `fn_calculate_order_total` (`T12`), `fn_check_return_eligibility` / `fn_check_review_eligibility` / `fn_calculate_refund` (`T15`), rà soát tổng thể tại `T16`.
- **8 Procedures**: `sp_receive_stock` (`T09`), `sp_issue_stock` & `sp_adjust_inventory` (`T10`), `sp_create_order` (`T13`), `sp_cancel_order` & `sp_confirm_delivery` (`T14`), `sp_process_return` & `sp_process_refund` (`T15`), rà soát tổng thể tại `T16`.
- **6 nhóm Triggers**: `trg_update_timestamp` (`T04`), `trg_inventory_audit` (`T09/T10`), `trg_order_status_history` & `trg_validate_order_transition` (`T14`), `trg_validate_return` & `trg_validate_review` (`T15`), kiểm tra chống double write tại `T16`.
- **34 Nhóm Màn hình** (chi tiết tại [UI_SPEC.md](UI_SPEC.md) và [use-cases.md](use-cases.md)):
  - Storefront 17 nhóm (`SF-01` → `SF-17`): Thiết kế tại `T01` (`DONE`) → Foundation `T18` → Trang chủ/Catalog/Chi tiết/Thương hiệu/Flash Sale (`SF-01..05`, `T19`) → Đăng nhập/Đăng ký/Hồ sơ/Địa chỉ/Yêu thích (`SF-06, SF-10..13`, `T20`) → Giỏ/Checkout/Thành công (`SF-07..09`, `T21`) → Lịch sử đơn/Chi tiết đơn/Đổi trả/Đánh giá (`SF-14..17`, `T22`).
  - Admin 17 nhóm (`AD-01` → `AD-17`): Thiết kế tại `T01` (`DONE`) → Shell + Danh mục/Thương hiệu/SP/Biến thể + Khách hàng/Nhân viên (`AD-02..05, AD-15..16`, `T23`) → Nhà cung cấp/Tồn kho/Nhập/Xuất/Kiểm kê (`AD-06..10`, `T24`) → Khuyến mãi/Voucher (`AD-13..14`, `T25`) → Đơn hàng/Đổi trả (`AD-11..12`, `T26`) → Dashboard KPI/Báo cáo tổng hợp (`AD-01, AD-17`, `T27`).
- **Tài liệu thiết kế `T01` đã hoàn tất (`DONE`)**: `UC-01` → `UC-28` ([use-cases.md](use-cases.md)), Ma trận RBAC & 3 DB roles ([ACCESS_MATRIX.md](ACCESS_MATRIX.md)), DFD 0/1 & `DF-01..08` ([dfd.md](dfd.md)), 6 Máy trạng thái ([state-machines.md](state-machines.md)), Design System & 34 màn hình ([UI_SPEC.md](UI_SPEC.md)).


### 2026-12-03 ? T32/T33 implementation checkpoint
Fresh execution after changes: backend 56/56 PASS (10 suites), frontend 16/16 PASS (5 suites), both lint PASS and production build PASS. Added real PostgreSQL/Supertest regression for password suffix collision, Unicode, legacy bcrypt, 5-role expired/invalid/revoked refresh, cookie CSRF, forbidden origin, limiter, all seven report date inputs, leap days and decoded uploads. Client concurrency unit test uses a fetch stub only; business integration uses PostgreSQL. UI/E2E verification remains pending T36/T37, so this checkpoint is not final product acceptance. See DEC-25 and REMEDIATION.md.
