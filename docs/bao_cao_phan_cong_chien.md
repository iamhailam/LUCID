# BÁO CÁO KỸ THUẬT PHÂN HỆ GIỎ HÀNG, ĐẶT HÀNG COD & LỊCH SỬ MUA HÀNG

> Báo cáo lưu phiên bản thử nghiệm `5c928a9`. Phạm vi hiện hành được ghi tại [DECISIONS.md](DECISIONS.md).

**Dự án:** LUCID — Cửa Hàng Thời Trang Đa Thương Hiệu (`LUCID`)  
**Người phụ trách:** Nguyễn Trọng Anh Chiến  
**Nhánh làm việc:** `feature/chien-cart-orders`  
**Hệ quản trị CSDL:** PostgreSQL (SQL thuần tham số hóa qua `pg`, không dùng ORM)

---

## 1. Tổng Quan Phạm Vi & Các File Thay Đổi Trên Nhánh `feature/chien-cart-orders`

### 1.1. Tầng Cơ sở dữ liệu (Migration)
- `database/migrations/011_chien_cart_order_enhancements.sql`: Bổ sung an toàn **3 Triggers**, **3 Views** và **3 Functions PL/pgSQL** trên schema hiện có của LUCID (`BIGINT`, `carts.status = 'ACTIVE'`, `pv.selling_price`, `inv.quantity_available`, `colors`/`sizes`, `orders.total_amount`, `payments`, `promotions`/`promotion_usages`), giữ nguyên toàn bộ bảng và trigger/view nền (`005`, `008`, `009`).

### 1.2. Tầng Backend (Express + `pg` thuần tham số hóa)
- `backend/src/modules/shopping/shopping.service.js`:
  - `getCart`: Truy vấn giỏ hàng `ACTIVE` qua View `vw_cart_details`, giữ nguyên cấu trúc JSON `{ items: [...] }`.
  - `addCartItem`: Gọi Function `fn_upsert_cart_item($1, $2, $3)` trong transaction (`withTransaction`), giữ nguyên mã lỗi `VARIANT_NOT_AVAILABLE` (404) và `INSUFFICIENT_STOCK` (409).
  - `clearCart`: Xóa toàn bộ `cart_items` thuộc giỏ `ACTIVE` của người dùng.
- `backend/src/modules/shopping/shopping.routes.js`:
  - Bổ sung route `DELETE /api/v1/cart` (`clearCart`, trả về HTTP `204`).
- `backend/src/modules/orders/orders.service.js`:
  - `createOrder`: Tích hợp kiểm tra hạn mức COD (tối đa 3 đơn COD `PENDING` và trần thanh toán COD `<= 20.000.000 đ`) qua `fn_calculate_cod_checkout`.
  - `listCustomerOrders`: Truy vấn lịch sử đơn hàng qua View `vw_order_history_detailed` (kèm `cumulative_spent`, `voucher_code`, `total_item_types AS line_count`, `total_items_quantity AS total_quantity`), giữ nguyên format phân trang.
  - `getCustomerOrderSummary`: Đọc thống kê tổng hợp đơn hàng theo `user_id` từ `vw_user_order_summary`.
  - `getCustomerTopPurchased`: Gọi `fn_get_user_top_purchased($1, $2)` trả về Top SKU khách hàng đã mua nhiều nhất.
- `backend/src/modules/orders/orders.routes.js`:
  - Bổ sung `GET /api/v1/orders/summary` và `GET /api/v1/orders/top-purchased` (đặt trước `/orders/:orderId`).

### 1.3. Tầng Kiểm Thử (Tests)
- `backend/tests/schema.test.js`: Cập nhật bước tạo giỏ `ACTIVE` mẫu dùng `ON CONFLICT (user_id) WHERE status = 'ACTIVE' DO NOTHING` để tương thích với `trg_auto_create_cart_on_user_insert`.

---

## 2. Tổng Hợp Cơ Sở Dữ Liệu Bổ Sung (`011_chien_cart_order_enhancements.sql`)

### 2.1. Danh Sách 3 Triggers Mới

| STT | Tên Trigger | Bảng áp dụng | Thời điểm & Sự kiện | Hàm thực thi (`EXECUTE FUNCTION`) | Mô tả nghiệp vụ |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | `trg_auto_create_cart_on_user_insert` | `users` | `AFTER INSERT FOR EACH ROW` | `fn_auto_create_cart_on_user_insert()` | Tự động tạo giỏ hàng `status = 'ACTIVE'` khi thêm `users` mới (`ON CONFLICT (user_id) WHERE status = 'ACTIVE' DO NOTHING`). Đồng bộ tạo giỏ `ACTIVE` cho các `users` hiện có chưa có giỏ `ACTIVE`. |
| 2 | `trg_touch_cart_on_item_change` | `cart_items` | `AFTER INSERT OR UPDATE OR DELETE FOR EACH ROW` | `fn_touch_cart_updated_at()` | Tự động cập nhật `carts.updated_at = NOW()` khi thêm, sửa hoặc xóa dòng trong `cart_items`. |
| 3 | `trg_cart_items_max_sku` | `cart_items` | `BEFORE INSERT FOR EACH ROW` | `fn_check_cart_max_items()` | Khóa dòng `carts` (`FOR UPDATE`); nếu giỏ là `ACTIVE` và SKU chưa có trong giỏ thì giới hạn **tối đa 30 SKU khác nhau** (`CART_MAX_SKU_EXCEEDED`). |

*(Các trigger có sẵn của LUCID trong `005` và `008` như `trg_*_update_timestamp`, `trg_inventory_audit`, `trg_validate_order_transition`, `trg_order_status_history` được giữ nguyên hoàn toàn.)*

---

### 2.2. Danh Sách 3 Views Mới

1. **`vw_cart_details`**:
   - JOIN `carts` (`status = 'ACTIVE'`), `cart_items`, `product_variants`, `products`, `colors`, `sizes`, `categories` và `inventory`.
   - Tính `line_total = ci.quantity * pv.selling_price`, `subtotal` bằng Window Function `SUM(ci.quantity * pv.selling_price) OVER (PARTITION BY c.cart_id)`, và cột `availability_status` (`AVAILABLE` | `OUT_OF_STOCK` | `EXCEEDS_STOCK` | `DISCONTINUED`).
2. **`vw_order_history_detailed`**:
   - Tổng hợp `orders`, `payments`, `order_items` (pre-aggregate `total_item_types`, `total_items_quantity`), `promotion_usages` + `vouchers` (`voucher_code`, `voucher_usage_status`).
   - Tính chi tiêu lũy kế theo từng khách hàng bằng Window Function:
     `SUM(o.total_amount) OVER (PARTITION BY o.user_id ORDER BY o.created_at ASC, o.order_id ASC)`.
3. **`vw_user_order_summary`**:
   - `LEFT JOIN` từ `users` sang `orders`, thống kê `total_orders`, `delivered_orders` (`DELIVERED`/`COMPLETED`), `cancelled_orders`, `total_paid_amount`, `last_order_at` theo từng `user_id`.

---

### 2.3. Danh Sách 3 Functions PL/pgSQL Mới

1. **`fn_upsert_cart_item(p_user_id BIGINT, p_variant_id BIGINT, p_quantity INTEGER DEFAULT 1)`**:
   - Kiểm tra người dùng `status = 'ACTIVE'`, biến thể và sản phẩm `status = 'ACTIVE'`.
   - Khóa dòng `inventory` (`FOR UPDATE`) để đọc `quantity_available` chính xác dưới tải đồng thời.
   - Tìm hoặc khởi tạo giỏ `ACTIVE` (`ON CONFLICT (user_id) WHERE status = 'ACTIVE' DO NOTHING`).
   - Khóa dòng `cart_items` (`FOR UPDATE`), kiểm tra `v_new_qty <= v_stock` (`INSUFFICIENT_STOCK`), thực hiện `INSERT ... ON CONFLICT (cart_id, variant_id) DO UPDATE`.
2. **`fn_calculate_cod_checkout(p_user_id BIGINT, p_voucher_code VARCHAR DEFAULT NULL)`**:
   - Tính `subtotal` từ `vw_cart_details`, kiểm tra voucher qua `fn_validate_voucher` và `fn_calculate_discount`.
   - Kiểm tra quy tắc hạn mức COD: tối đa **3 đơn COD `PENDING`** (`orders` JOIN `payments WHERE method = 'COD' AND o.status = 'PENDING'`) và tổng tiền thanh toán COD **<= 20.000.000 đ**.
3. **`fn_get_user_top_purchased(p_user_id BIGINT, p_limit INTEGER DEFAULT 3)`**:
   - Tổng hợp các đơn `DELIVERED`/`COMPLETED` (loại trừ quà tặng `is_gift = FALSE`), xếp hạng bằng `DENSE_RANK() OVER (ORDER BY total_quantity_purchased DESC, order_count DESC, last_purchased_at DESC)` trả về top SKU khách hàng mua nhiều nhất.

---

## 3. Danh Sách API Endpoint Phân Hệ Giỏ Hàng & Đơn Hàng (Khách hàng)

| Method | Endpoint | Mô tả | Thành phần DB liên quan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/cart` | Lấy chi tiết giỏ hàng `ACTIVE` | `vw_cart_details` |
| `POST` | `/api/v1/cart/items` | Thêm / cộng dồn SKU vào giỏ hàng | `fn_upsert_cart_item`, `trg_cart_items_max_sku`, `trg_touch_cart_on_item_change` |
| `PATCH` | `/api/v1/cart/items/:cartItemId` | Cập nhật số lượng dòng giỏ hàng | `cart_items`, `trg_touch_cart_on_item_change` |
| `DELETE` | `/api/v1/cart/items/:cartItemId` | Xóa 1 dòng khỏi giỏ hàng | `cart_items`, `trg_touch_cart_on_item_change` |
| `DELETE` | `/api/v1/cart` | Xóa toàn bộ sản phẩm trong giỏ hàng `ACTIVE` | `cart_items`, `trg_touch_cart_on_item_change` |
| `POST` | `/api/v1/checkout/preview` | Xem trước tính giá, khuyến mãi, voucher (read-only) | `calculateCartPricing` |
| `POST` | `/api/v1/orders` | Tạo đơn hàng COD (idempotency, khóa tồn kho & quota, kiểm tra hạn mức COD) | `fn_calculate_cod_checkout`, `sp_create_order`, `trg_order_status_history` |
| `GET` | `/api/v1/orders` | Lịch sử đơn hàng của khách (có phân trang & lọc `status`) | `vw_order_history_detailed` |
| `GET` | `/api/v1/orders/summary` | Thống kê tổng hợp đơn hàng của khách | `vw_user_order_summary` |
| `GET` | `/api/v1/orders/top-purchased` | Top SKU mua nhiều nhất (`?limit=1..20`, mặc định `3`) | `fn_get_user_top_purchased` |
| `GET` | `/api/v1/orders/:orderId` | Xem chi tiết đơn hàng của chính khách hàng | `orders`, `order_items`, `payments`, `order_status_history` |
| `POST` | `/api/v1/orders/:orderId/cancel` | Khách tự hủy đơn trước trạng thái `PACKING` | `sp_cancel_order`, `trg_validate_order_transition` |
