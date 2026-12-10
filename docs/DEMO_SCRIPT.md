# LUCID — Kịch bản Trình diễn & Bảo vệ Đồ án (Demo Script 10 Phút)

## Chuẩn bị trước khi trình diễn
1. Có thể trình diễn trực tiếp trên URL production HTTPS **`https://lucid-fashion-boutique.netlify.app`** hoặc môi trường cục bộ (`localhost:5432` PostgreSQL 16.16, `localhost:4000` API, `localhost:5173` Frontend).
2. Kiểm tra nhanh trạng thái hệ thống tại `/system-status` (cả `/health` và `/ready` đều xanh `200 OK`).
3. Chuẩn bị sẵn các email tài khoản mẫu 5 vai trò (`customer1@lucid.local`, `admin@lucid.local`, `warehouse@lucid.local`, `orders@lucid.local`, `promo@lucid.local`) với mật khẩu cấu hình cục bộ trong `backend/.env` (`SEED_DEMO_PASSWORD`).

---

## Phần 1 — Trải nghiệm Storefront Khách hàng (3 phút)
1. **Trang chủ (`/`)**: Giới thiệu phong cách Luxury & Minimalism (`#111111`, `#F6F4EF`, `#B49B72`, serif `Cormorant Garamond`), Hero hai nút Mua sắm Nữ/Nam, 4 ô ảnh studio Curated Edit, thanh 9 danh mục, dải Flash Sale thời gian thực và 16 thương hiệu thời trang/thể thao (121 sản phẩm / 765 SKU).
2. **Bộ sưu tập (`/products`) & Flash Sale (`/flash-sale`)**: Lọc theo Giới tính / Danh mục / Màu / Size / Giá; xem đồng hồ đếm ngược và thanh tiến độ suất Flash Sale thật.
3. **Chi tiết sản phẩm (`/products/:slug`)**: Đổi màu và kích cỡ để thấy SKU, giá và **số lượng tồn khả dụng thật** thay đổi tức thời.
4. **Giỏ hàng → Thanh toán COD (`/cart` → `/checkout`)**:
   - Đăng nhập `customer1@lucid.local` (hoặc đăng ký tài khoản mới ngay tại `/register`).
   - Nhập mã voucher **`LUCID10`** → bấm **Áp dụng** để minh họa **Server Pricing Engine** tính đủ 5 bước (Giá gốc → Giảm trực tiếp → Voucher → Phí ship 30.000 ₫ → Miễn phí vận chuyển ≥ 1.500.000 ₫).
   - Bấm **Xác nhận đặt hàng COD** (có khóa nút submit + `Idempotency-Key`) → xem Trang thành công & Chi tiết đơn hàng.

## Phần 2 — Phân tách 5 Vai trò & Quy trình Vận hành Backoffice (5 phút)
1. **Nhân viên Đơn hàng (`orders@lucid.local`)**:
   - Mở `/admin`: Sidebar tự động chỉ hiển thị các mục của `ORDER_STAFF` (không có menu Kho, Khuyến mãi hay Doanh thu/Lợi nhuận).
   - Mở `/admin/orders` → chọn đơn vừa đặt → bấm **Xác nhận đơn (`CONFIRMED`)** → **Chuyển đóng gói (`PACKING`)**.
   - Giải thích điểm an toàn: `ORDER_STAFF` không thấy nút xuất kho và không thấy cột `unit_cost` (giá vốn).
2. **Nhân viên Kho (`warehouse@lucid.local`)**:
   - Mở `/admin/orders` → chọn đơn đang `PACKING` → bấm **Xuất kho đơn hàng** (chốt `sp_issue_stock`, giảm đồng thời `on_hand` và `reserved`, chụp snapshot giá vốn bình quân).
   - Mở `/admin/inventory` → chuyển sang tab **Sổ biến động (Audit)** để cho hội đồng thấy 2 dòng `ORDER_RESERVE` và `ORDER_ISSUE` bất biến.
   - Mở `/admin/stock-receipts` để giới thiệu công thức giá vốn bình quân gia quyền di động (`fn_calculate_average_cost`) và khóa bất biến sau khi `POSTED`.
3. **Hoàn tất thu COD (`orders@lucid.local` hoặc `admin@lucid.local`)**:
   - Chuyển đơn `PACKING → SHIPPING → DELIVERED → Xác nhận thu COD (COMPLETED)`.
4. **Nhân viên Khuyến mãi (`promo@lucid.local`)**:
   - Mở `/admin/promotions` → bấm **Tạo chương trình KM** để giới thiệu biểu mẫu động hỗ trợ đủ 5 loại khuyến mãi (`PERCENTAGE`, `FLASH_SALE`, `BUY_X_GET_Y`, `VOUCHER`, `FREE_SHIPPING`).

## Phần 3 — Quản trị Toàn diện, Báo cáo & Kiểm chứng Kỹ thuật (2 phút)
1. **Quản trị viên (`admin@lucid.local`)**:
   - Mở `/admin` (Dashboard Recharts Doanh thu – Giá vốn – Lợi nhuận gộp + cảnh báo 3 SKU sắp hết hàng).
   - Mở `/admin/reports`: chuyển qua 7 tab báo cáo (`Asia/Ho_Chi_Minh`), nhấn mạnh không double-count khi đổi hàng và lợi nhuận đơn cũ bất biến khi nhập lô mới.
   - Mở `/admin/staff`: minh họa gán 5 vai trò RBAC & thu hồi phiên JWT tức thì qua `token_version`.
2. **Chứng minh kiểm thử tự động (Terminal)**:
   - Chạy `npm --prefix backend test` để trình diễn trực tiếp **24/24 test cases PASS** (bao gồm bài test concurrency `TC-05` & `TC-22` chạy song song thật trên PostgreSQL 16).

## v1.1 local membership demonstration (unreleased)

Use only an isolated seeded test database. Sign in as a demo customer, open T?i kho?n ? Th?nh vi?n, inspect tier, spending, next-tier progress and history. Open Gi? h?ng and Thanh to?n to inspect distinct-SKU/order/pending limits. Sign in as ADMIN, open Th?nh vi?n to inspect policies, customer filtering, statistics and history. Tier upgrades/refunds and concurrency are tested through isolated PostgreSQL fixtures, not through fabricated purchases under real accounts. The real product catalog and R2 cutover cannot be demonstrated until source rights, the pilot and live storage configuration are available.
