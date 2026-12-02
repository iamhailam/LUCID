# UI_SPEC.md — LUCID | Design System, Sitemap 34 Màn Hình & Wireframe

> **Ngày lập**: 2026-12-02 | **Task nguồn**: `T01`
> **Nguồn sự thật**: [SRS.md](SRS.md) §10.1–§10.2, [DECISIONS.md](DECISIONS.md) (`DEC-08`), [use-cases.md](use-cases.md), [ACCESS_MATRIX.md](ACCESS_MATRIX.md).
> **Nguyên tắc bản quyền**: Lấy cảm hứng từ ngôn ngữ bố cục thời trang cao cấp (editorial full-bleed, chữ serif thanh lịch, khoảng trắng hào phóng, tối giản chi tiết thừa) nhưng xây dựng **100% nhận diện riêng của LUCID** — tuyệt đối không sao chép logo, hình ảnh, tên sản phẩm hay nội dung của Gucci.

---

## 1. Hệ thống Nhận diện & Design System LUCID

### 1.1. Bảng màu & Design Tokens (Chuẩn Tailwind v4 `@theme` / CSS Variables)

| Token CSS | Giá trị Hex | Vai trò sử dụng | Lưu ý Tương phản (WCAG AA 4.5:1) |
| --- | --- | --- | --- |
| `--color-ink` | `#111111` | Chữ chính, nút CTA chính (Primary button), header đậm | Tương phản ~18.9:1 trên `#FFFFFF` và ~17.1:1 trên `#F6F4EF` |
| `--color-cream` | `#F6F4EF` | Nền section editorial, nền thẻ sản phẩm, sidebar Admin nhẹ | Nền ấm cao cấp, không dùng chữ xám quá nhạt trên nền này |
| `--color-canvas` | `#FFFFFF` | Nền trang chính, thẻ form, bảng dữ liệu | Nền chuẩn cho đọc hiểu dài |
| `--color-bronze` | `#B49B72` | Điểm nhấn thương hiệu (đường kẻ mảnh, gạch chân active, badge nền đồng + chữ `#111111`) | Không dùng `#B49B72` làm chữ nhỏ trực tiếp trên `#FFFFFF` (chỉ ~2.6:1) |
| `--color-bronze-text` | `#8C7248` | Chữ/link điểm nhấn màu đồng đậm trên nền trắng/kem | Đạt >= 4.5:1 trên `#FFFFFF` |
| `--color-muted` | `#858585` | Nhãn phụ kích thước lớn, icon phụ, placeholder | Với chữ nhỏ `<= 14px` cần độ đọc cao, ưu tiên `--color-muted-strong` |
| `--color-muted-strong` | `#595959` | Chữ mô tả phụ, metadata, chú thích bảng | Đạt ~7.0:1 trên `#FFFFFF` |
| `--color-border` | `#E5E2DC` | Viền mảnh (`1px`) ngăn cách thẻ, dòng bảng, input | Sắc nét, nhẹ mắt |
| `--color-success` | `#166534` *(nền `#ECFDF5`)* | Trạng thái `COMPLETED`, `POSTED`, `ACTIVE`, `GOOD`, còn hàng | Đạt >= 4.5:1 |
| `--color-warning` | `#92400E` *(nền `#FFFBEB`)* | Trạng thái `PENDING`, `PACKING`, sắp hết hàng (`low_stock`), Flash Sale | Đạt >= 4.5:1 |
| `--color-error` | `#991B1B` *(nền `#FEF2F2`)* | Trạng thái `CANCELLED`, `DELIVERY_FAILED`, `REJECTED`, hết hàng, lỗi validation | Đạt >= 4.5:1 |
| `--color-info` | `#1E40AF` *(nền `#EFF6FF`)* | Trạng thái `CONFIRMED`, `SHIPPING`, `APPROVED`, `RECEIVED` | Đạt >= 4.5:1 |

### 1.2. Typography & Định dạng Việt Nam
- **Heading Font (`--font-serif`)**: `'Cormorant Garamond', 'Playfair Display', Georgia, serif` — dùng cho Wordmark `L U C I D` (`letter-spacing: 0.25em`), tiêu đề Hero (`36px–56px`), tiêu đề trang (`28px–36px`) và tiêu đề section (`22px–28px`).
- **Body & UI Font (`--font-sans`)**: `'Inter', system-ui, -apple-system, sans-serif` — cỡ chữ cơ bản `16px` (`line-height: 1.5`) cho nội dung, `14px` cho bảng Admin, nhãn uppercase nhỏ `11px–12px` (`letter-spacing: 0.12em`) cho category/eyebrow.
- **Số tiền & Số lượng**: Luôn bật `font-variant-numeric: tabular-nums`, hiển thị chuẩn VND tiếng Việt (ví dụ `1.250.000 ₫` hoặc `1.250.000 VND`), ngày giờ hiển thị theo `Asia/Ho_Chi_Minh` (`dd/MM/yyyy HH:mm`).

### 1.3. Spacing, Shape, Icon & Motion
- **Storefront (Editorial — thoáng)**: Max-width `1360px`, padding ngang `16px` (mobile) / `32px` (tablet) / `48px` (desktop), khoảng cách section `64px–96px`, bo góc sắc nét (`0px–2px`) tạo cảm giác nhà mốt tối giản.
- **Admin Backoffice (Gọn rõ — hiệu suất)**: Sidebar trái cố định `248px` (desktop) / drawer (mobile), padding vùng nội dung `24px`, bo góc `4px–6px`, ưu tiên độ rõ của bảng dữ liệu và thanh lọc.
- **Iconography**: `Lucide React` (`strokeWidth={1.5}`), kích thước `18px–20px`; **không dùng emoji làm icon UI**; mọi nút chỉ có icon phải có `aria-label` tiếng Việt rõ ràng.
- **Chuyển động (Motion)**: Tinh tế (`150ms–250ms ease-out`) cho hover ảnh, drawer, modal; tôn trọng tuyệt đối `@media (prefers-reduced-motion: reduce)`.
- **Ảnh sản phẩm**: Tỷ lệ thống nhất `3:4` cho thẻ sản phẩm, `object-cover`, `loading="lazy"`, giữ khung cố định tránh giật bố cục (`CLS < 0.1`), nguồn ảnh hợp pháp có bản quyền (Unsplash/Pexels ghi rõ nguồn hoặc ảnh placeholder gắn nhãn mẫu).

### 1.4. Danh mục Component Tái sử dụng (`T18`)
- **Điều khiển**: `Button` (`primary` `#111111`, `secondary` viền `#111111`, `ghost`, `danger`; có trạng thái `loading` khóa double-click), `Input`, `Select`, `Textarea`, `Checkbox`, `RadioGroup` (mọi ô nhập có `<label>` gắn `htmlFor` và dòng lỗi ngay dưới ô).
- **Hiển thị & Phản hồi**: `StatusBadge` (ánh xạ nhất quán màu theo trạng thái đơn/kho/đổi trả), `PriceText` (VND `tabular-nums`), `Toast` (success/error/warning/info), `ConfirmDialog` (bắt buộc cho thao tác không đảo: chốt phiếu `POSTED`, hủy đơn, hoàn tiền, ẩn review), `Drawer` (menu mobile, bộ lọc mobile, giỏ hàng nhanh).
- **Trạng thái dữ liệu**: `SkeletonCard` / `SkeletonTable` (`loading`), `EmptyState` (có hành động gợi ý), `ErrorState` (thông báo tiếng Việt + nút thử lại), `DataTable` + `Pagination` (hỗ trợ sắp xếp theo whitelist và cuộn ngang trên mobile).

---

## 2. Sitemap Đầy đủ 34 Nhóm Màn hình (`17 Storefront + 17 Admin`)

### 2.1. Storefront — 17 Nhóm Màn hình (`SF-01` → `SF-17`)

| Mã | Tên màn hình | Route dự kiến | Truy cập | Use Case | Task |
| --- | --- | --- | --- | --- | --- |
| `SF-01` | Trang chủ (Editorial Hero, Bộ sưu tập Nam/Nữ, Nổi bật, Flash Sale) | `/` | Công khai | `UC-01` | `T19` |
| `SF-02` | Danh sách sản phẩm (9 danh mục, Nam/Nữ, Tìm kiếm, Lọc, Sắp xếp) | `/products`, `/collections/:gender`, `/categories/:slug` | Công khai | `UC-01` | `T19` |
| `SF-03` | Chi tiết sản phẩm (Gallery, chọn Màu/Size/SKU, Giá & Tồn động, Review) | `/products/:slug` | Công khai | `UC-01, UC-05, UC-06` | `T19` |
| `SF-04` | Danh sách & Chi tiết Thương hiệu | `/brands`, `/brands/:slug` | Công khai | `UC-01` | `T19` |
| `SF-05` | Trang Flash Sale (đếm ngược theo giờ VN, tiến độ quota SKU) | `/flash-sale` | Công khai | `UC-01` | `T19` |
| `SF-06` | Danh sách Yêu thích | `/account/wishlist` | `CUSTOMER` | `UC-05` | `T20` |
| `SF-07` | Giỏ hàng | `/cart` | `CUSTOMER` | `UC-06` | `T21` |
| `SF-08` | Checkout COD (Địa chỉ, Voucher, Preview breakdown, Quà tặng, Ship) | `/checkout` | `CUSTOMER` | `UC-07, UC-08` | `T21` |
| `SF-09` | Đặt hàng thành công (Snapshot đơn thực) | `/orders/:id/success` | `CUSTOMER` (own) | `UC-08` | `T21` |
| `SF-10` | Đăng nhập | `/login` | `GUEST` | `UC-02` | `T20` |
| `SF-11` | Đăng ký tài khoản | `/register` | `GUEST` | `UC-02` | `T20` |
| `SF-12` | Hồ sơ cá nhân & Đổi mật khẩu | `/account/profile` | Đã đăng nhập | `UC-03` | `T20` |
| `SF-13` | Sổ địa chỉ giao hàng | `/account/addresses` | `CUSTOMER` | `UC-04` | `T20` |
| `SF-14` | Lịch sử đơn hàng (lọc trạng thái) | `/account/orders` | `CUSTOMER` | `UC-09` | `T22` |
| `SF-15` | Chi tiết đơn hàng, Timeline & Hủy đơn hợp lệ | `/account/orders/:id` | `CUSTOMER` (own) | `UC-09` | `T22` |
| `SF-16` | Yêu cầu & Theo dõi Đổi trả / Hoàn tiền | `/account/returns`, `/account/orders/:id/return` | `CUSTOMER` (own) | `UC-10` | `T22` |
| `SF-17` | Viết & Quản lý Đánh giá sản phẩm đã nhận | `/account/reviews` *(+ modal từ `SF-15`)* | `CUSTOMER` (own) | `UC-11` | `T22` |

### 2.2. Admin Backoffice — 17 Nhóm Màn hình (`AD-01` → `AD-17`)

| Mã | Tên màn hình | Route dự kiến | Vai trò được vào | Use Case | Task |
| --- | --- | --- | --- | --- | --- |
| `AD-01` | Dashboard Tổng quan KPI & Biểu đồ | `/admin` | `ADMIN` *(staff thấy thẻ tóm tắt theo quyền)* | `UC-16` | `T23, T27` |
| `AD-02` | Quản lý Sản phẩm (& Kiểm duyệt đánh giá) | `/admin/products` | `ADMIN` *(staff xem)* | `UC-13, UC-15` | `T23` |
| `AD-03` | Quản lý Danh mục (9 danh mục + cấp con) | `/admin/categories` | `ADMIN` | `UC-12` | `T23` |
| `AD-04` | Quản lý Thương hiệu | `/admin/brands` | `ADMIN` | `UC-12` | `T23` |
| `AD-05` | Quản lý Biến thể SKU, Màu, Size & Hình ảnh | `/admin/products/:id/variants` | `ADMIN` | `UC-12, UC-13` | `T23` |
| `AD-06` | Quản lý Tồn kho, Ngưỡng cảnh báo & Lịch sử biến động | `/admin/inventory` | `WAREHOUSE_STAFF`, `ADMIN` | `UC-20` | `T24` |
| `AD-07` | Quản lý Phiếu Nhập kho (`DRAFT → POSTED`) | `/admin/stock-receipts` | `WAREHOUSE_STAFF`, `ADMIN` | `UC-18` | `T24` |
| `AD-08` | Quản lý Phiếu Xuất kho (Theo đơn & Ngoài đơn) | `/admin/stock-issues` | `WAREHOUSE_STAFF`, `ADMIN` | `UC-19` | `T24` |
| `AD-09` | Quản lý Kiểm kê & Điều chỉnh tồn kho | `/admin/stock-checks` | `WAREHOUSE_STAFF`, `ADMIN` | `UC-20` | `T24` |
| `AD-10` | Quản lý Nhà cung cấp | `/admin/suppliers` | `WAREHOUSE_STAFF`, `ADMIN` | `UC-17` | `T24` |
| `AD-11` | Quản lý Đơn hàng, Xuất kho, Giao hàng & Thu COD | `/admin/orders`, `/admin/orders/:id` | `ORDER_STAFF`, `WAREHOUSE_STAFF` *(xuất/đối soát)*, `ADMIN` | `UC-19, UC-21..24` | `T26` |
| `AD-12` | Quản lý Đổi trả, Kiểm tra hàng, Hoàn tiền & Đơn thay thế | `/admin/returns`, `/admin/returns/:id` | `ORDER_STAFF`, `WAREHOUSE_STAFF` *(nhận/kiểm)*, `ADMIN` | `UC-21, UC-25` | `T26` |
| `AD-13` | Quản lý Chương trình Khuyến mãi (5 loại) | `/admin/promotions` | `PROMOTION_STAFF`, `ADMIN` | `UC-27, UC-28` | `T25` |
| `AD-14` | Quản lý Mã Voucher | `/admin/vouchers` | `PROMOTION_STAFF`, `ADMIN` | `UC-27, UC-28` | `T25` |
| `AD-15` | Quản lý Khách hàng | `/admin/customers` | `ADMIN` | `UC-14` | `T23` |
| `AD-16` | Quản lý Nhân viên & Phân quyền 5 vai trò | `/admin/staff` | `ADMIN` | `UC-14` | `T23` |
| `AD-17` | Trung tâm Báo cáo (7 nhóm báo cáo lọc ngày/tháng/năm) | `/admin/reports` | Theo ma trận `ACCESS_MATRIX.md` | `UC-16, UC-26, UC-28` | `T27` |

---

## 3. Sơ đồ Điều hướng (Navigation Flow)

### 3.1. Điều hướng Storefront
```mermaid
flowchart TD
  H["SF-01: Trang chủ"] --> CAT["SF-02: Danh sách SP / Lọc"]
  H --> BR["SF-04: Thương hiệu"]
  H --> FS["SF-05: Flash Sale"]
  CAT --> PDP["SF-03: Chi tiết SP (Màu/Size/SKU)"]
  BR --> PDP
  FS --> PDP

  PDP -- "Chưa ĐN -> giữ intended path" --> AUTH["SF-10/11: Đăng nhập / Đăng ký"]
  AUTH --> PDP
  PDP -- "Thêm yêu thích" --> WL["SF-06: Yêu thích"]
  PDP -- "Thêm vào giỏ" --> CART["SF-07: Giỏ hàng"]
  CART --> CHK["SF-08: Checkout COD (Preview + Voucher)"]
  CHK -- "POST /orders thành công" --> SUC["SF-09: Đặt hàng thành công"]
  SUC --> OD["SF-15: Chi tiết đơn hàng"]

  H --> ACC["Tài khoản cá nhân"]
  ACC --> PROF["SF-12: Hồ sơ & Đổi MK"]
  ACC --> ADDR["SF-13: Sổ địa chỉ"]
  ACC --> OL["SF-14: Lịch sử đơn"]
  OL --> OD
  OD -- "Đơn DELIVERED/COMPLETED <= 7 ngày" --> RET["SF-16: Đổi trả & Hoàn tiền"]
  OD -- "Đơn DELIVERED/COMPLETED" --> REV["SF-17: Đánh giá SP"]
```

### 3.2. Điều hướng Admin Backoffice theo 5 Vai trò
```mermaid
flowchart LR
  LOGIN["Đăng nhập Staff/Admin"] --> SHELL["Admin Shell & Sidebar lọc theo Role"]

  SHELL -- "ADMIN" --> G_CAT["AD-02..05: Catalog & SKU\nAD-15..16: Khách & Nhân sự\nAD-01 & AD-17: Toàn bộ Báo cáo"]
  SHELL -- "WAREHOUSE_STAFF / ADMIN" --> G_WH["AD-06..10: Kho, Nhập, Xuất, Kiểm kê, NCC\nAD-11/12: Tác vụ Xuất & Kiểm hàng hoàn\nAD-17: Báo cáo Kho"]
  SHELL -- "ORDER_STAFF / ADMIN" --> G_ORD["AD-11: Vòng đời Đơn, Giao, COD, Hủy\nAD-12: Duyệt Đổi trả, Hoàn tiền, Đơn đổi\nAD-17: Báo cáo Trạng thái đơn"]
  SHELL -- "PROMOTION_STAFF / ADMIN" --> G_PRO["AD-13..14: 5 loại KM & Voucher\nAD-17: Báo cáo Hiệu quả KM"]
```

---

## 4. Wireframe Mô tả Chi tiết các Màn hình Trọng yếu

### 4.1. `SF-01` — Trang chủ & Thanh điều hướng (Header Sticky Tối giản)
- **Header (`64px–72px`, nền `#FFFFFF`, viền dưới `1px solid #E5E2DC`)**:
  - Trái: Liên kết tinh gọn `Nữ` · `Nam` · `Thương hiệu` · `Flash Sale` (trên mobile `375px` thu gọn vào nút Menu Drawer `44×44px`).
  - Giữa: Wordmark serif **`L U C I D`** căn giữa tuyệt đối.
  - Phải: 4 icon tối giản (`Search`, `Wishlist`, `Account`, `Cart` kèm badge số lượng).
- **Thân trang (Editorial dọc)**:
  1. **Hero Full-Bleed**: Ảnh thời trang khổ lớn có overlay gradient nhẹ bên dưới, tiêu đề serif 1 dòng + 1 nút CTA duy nhất (`Khám phá bộ sưu tập`), không nhồi nhét banner quảng cáo chói mắt.
  2. **Khối phân chia Nam / Nữ**: 2 ảnh editorial tỷ lệ `4:5` đặt song song (xếp chồng trên mobile).
  3. **Dải 9 Danh mục & Thương hiệu**: Thẻ ảnh sạch với nhãn chữ in hoa nhỏ, cuộn ngang mượt trên mobile.
  4. **Khu vực Flash Sale** *(chỉ hiển thị khi có chương trình đang hoạt động)*: Đồng hồ đếm ngược theo giờ VN, thẻ sản phẩm hiển thị giá gốc gạch ngang + giá Flash Sale + thanh số lượng còn lại.
  5. **Sản phẩm nổi bật**: Lưới 4 cột (`1440px`), 2 cột (`768px`, `375px`), khoảng trắng thoáng.
  6. **Footer (`#111111` chữ `#F6F4EF`)**: Giới thiệu LUCID, chính sách COD 30.000 đ & đổi trả 7 ngày, danh mục chính, ghi chú rõ *"Đồ án môn Cơ sở dữ liệu — dữ liệu và thanh toán mô phỏng"*.

### 4.2. `SF-02` — Danh sách Sản phẩm & Bộ lọc
- Breadcrumb + Tiêu đề danh mục + Bộ đếm số sản phẩm + Dropdown Sắp xếp (`Mới nhất`, `Giá tăng dần`, `Giá giảm dần`).
- **Desktop (`1440px`)**: Thanh lọc trái `260px` (Danh mục, Giới tính, Thương hiệu, Màu sắc dạng swatch tròn, Kích cỡ, Khoảng giá VND) + Lưới 3–4 cột sản phẩm.
- **Mobile (`375px`)**: Nút `Bộ lọc` mở `Drawer` toàn màn hình có nút `Áp dụng` & `Xóa bộ lọc`; hiển thị chip bộ lọc đang chọn có nút gỡ nhanh.
- Thẻ sản phẩm: Ảnh `3:4` (hover nhẹ hiện ảnh thứ 2), tên thương hiệu chữ nhỏ (`11px` uppercase `#595959`), tên sản phẩm, giá bán `tabular-nums` (và badge `%` tinh tế nền `#F6F4EF` viền `#B49B72` nếu có KM trực tiếp), chấm màu biến thể.

### 4.3. `SF-03` — Chi tiết Sản phẩm (PDP)
- **Desktop**: Chia 2 cột `7:5` — Trái: gallery ảnh lớn (thumbnail dọc/ngang); Phải: khung mua hàng `sticky`.
- Khung mua hàng gồm: Tên thương hiệu → Tên sản phẩm serif → Điểm đánh giá trung bình & số lượt → Giá bán (cập nhật ngay theo SKU) + nhãn khuyến mãi trực tiếp/quà tặng `BUY_X_GET_Y` (nếu có) → Bộ chọn **Màu sắc** → Bộ chọn **Kích cỡ** (tự làm mờ size hết tồn `available = 0`) → Hiển thị mã `SKU` & dòng trạng thái tồn (`Còn hàng` / `Sắp hết` / `Hết hàng`) → Bộ chọn số lượng → Nút chính `Thêm vào giỏ hàng` (`#111111`) + nút `Yêu thích`.
- Bên dưới: Accordion mở rộng (`Mô tả chi tiết`, `Chính sách giao hàng COD & Phí ship 30.000 đ`, `Chính sách đổi trả 7 ngày`) và danh sách **Đánh giá từ khách đã mua**.

### 4.4. `SF-07` & `SF-08` — Giỏ hàng & Checkout COD
- **`SF-07` (Giỏ hàng)**: Bảng/danh sách từng dòng (Ảnh, Tên SP, Màu/Size/SKU, Đơn giá, Bộ tăng giảm SL kiểm tồn, Thành tiền, nút Xóa) + Khối tóm tắt phải + nút `Tiến hành thanh toán`.
- **`SF-08` (Checkout COD — 2 cột Desktop, xếp chồng Mobile)**:
  - Cột trái: (1) Chọn địa chỉ từ sổ địa chỉ hoặc thêm nhanh địa chỉ mới; (2) Ô nhập mã Voucher + nút `Áp dụng` (hiển thị lý do tiếng Việt rõ ràng nếu hết hạn/không đủ ngưỡng); (3) Phương thức thanh toán hiển thị rõ **Thanh toán khi nhận hàng (COD)** (chỉ duy nhất COD theo SRS).
  - Cột phải (Sticky Order Summary — 100% dữ liệu từ `POST /checkout/preview`):
    - Danh sách dòng hàng bán + tách riêng dòng **Quà tặng 0 đ** (`BUY_X_GET_Y`, kèm cảnh báo vàng nếu quà hết tồn theo `DEC-12`).
    - Phân rã 6 dòng minh bạch: `Tạm tính` → `Ưu đãi trực tiếp` → `Giảm giá Voucher` → `Phí vận chuyển (30.000 đ)` → `Miễn phí vận chuyển` → **`Tổng thanh toán COD`**.
    - Nút `Đặt hàng COD` (tự sinh `Idempotency-Key`, khóa nút + spinner trong lúc gửi; nếu nhận `409 PRICE_CHANGED` / `GIFT_OUT_OF_STOCK` hiển thị modal/banner cập nhật preview mới để khách xác nhận lại).

### 4.5. `SF-15` & `SF-16` — Chi tiết Đơn hàng, Đổi trả & Đánh giá
- **`SF-15`**: Header mã đơn + `StatusBadge` + Timeline trực quan `PENDING → CONFIRMED → PACKING → SHIPPING → DELIVERED → COMPLETED` (kèm mốc thời gian từ `order_status_history`). Bảng sản phẩm dùng **dữ liệu snapshot**, địa chỉ snapshot và bảng tiền. Nút `Hủy đơn` chỉ hiện khi `PENDING`/`CONFIRMED` (mở `ConfirmDialog` nhập lý do). Nút `Yêu cầu đổi/trả` chỉ hiện khi `DELIVERED`/`COMPLETED` và còn trong hạn 7 ngày. Nút `Đánh giá` hiện trên từng dòng mua chưa đánh giá.
- **`SF-16`**: Chọn loại (`Trả hàng hoàn tiền` / `Đổi hàng`), tích chọn từng dòng & số lượng `<= SL còn lại`, cảnh báo tự động nếu trả hàng làm mất điều kiện quà tặng (`DEC-15`), nếu chọn `EXCHANGE` mở bộ chọn biến thể thay thế đang có sẵn tồn, ô nhập lý do bắt buộc.

### 4.6. Màn hình Admin Trọng yếu (`AD-01`, `AD-06..09`, `AD-11..12`, `AD-17`)
- **Admin Shell**: Sidebar trái chỉ render các nhóm menu khớp vai trò đang đăng nhập; thanh trên cùng hiển thị tên nhân viên, vai trò (`Badge`), liên kết nhanh `Về Storefront` và `Đăng xuất`.
- **Kho (`AD-06..09`)**:
  - `AD-06`: Bảng tồn kho có cột `SKU`, `Sản phẩm`, `Thực tế (on_hand)`, `Đang giữ (reserved)`, `Khả dụng (available)`, `Giá vốn BQ`, `Ngưỡng`, badge cảnh báo đỏ khi `available <= threshold`; tab `Lịch sử biến động (stock_movements)`.
  - `AD-07`/`AD-08`/`AD-09`: Phân tách rõ trạng thái `DRAFT` (cho sửa) vs `POSTED`/`APPROVED` (chỉ đọc, khóa mọi nút sửa/xóa); nút `Chốt phiếu` bắt buộc mở `ConfirmDialog` cảnh báo *"Phiếu sau khi chốt không thể chỉnh sửa"*.
- **Đơn hàng & Đổi trả (`AD-11..12`)**:
  - Thanh tab lọc nhanh theo từng trạng thái đơn (`PENDING`, `CONFIRMED`, `PACKING`, `SHIPPING`, `DELIVERY_FAILED`, `DELIVERED`, `COMPLETED`, `CANCELLED`).
  - Trong chi tiết đơn `AD-11`, cụm nút hành động hiển thị **đúng theo vai trò + trạng thái hiện tại** (khớp tuyệt đối `state-machines.md`): ví dụ tại `PACKING` chưa xuất → `WAREHOUSE_STAFF` thấy nút `Xuất kho đơn hàng`, `ORDER_STAFF` thấy nút `Hủy đơn (trước xuất)` và chỉ mở nút `Giao hàng (SHIPPING)` sau khi phiếu xuất đã `POSTED`.
  - Trong chi tiết đổi trả `AD-12`: khối duyệt (`ORDER_STAFF`, tick `Lỗi cửa hàng`), khối kho nhận & kiểm tra (`WAREHOUSE_STAFF`, chọn `condition`: `GOOD` / `DEFECTIVE_STORE` / `DAMAGED_BY_CUSTOMER`), khối giải quyết (`ORDER_STAFF`: xem tính toán hoàn tiền tự động từ server / tạo đơn thay thế).
- **Báo cáo (`AD-17`)**: Bộ lọc khoảng ngày (`Từ ngày` – `Đến ngày`, chọn nhanh Hôm nay / 7 ngày / Tháng này / Năm nay theo `Asia/Ho_Chi_Minh`), 7 tab tương ứng 7 nhóm báo cáo (chỉ mở các tab vai trò được phép), biểu đồ Recharts kèm bảng số liệu chi tiết tách rõ `Doanh thu hàng hóa`, `Hoàn tiền`, `Phí ship`, `COGS ròng`, `Lợi nhuận gộp`.

---

## 5. Quy chuẩn Responsive & Checklist Nghiệm thu UI (`T18–T28`)

| Breakpoint | Chiều rộng | Yêu cầu bắt buộc |
| --- | --- | --- |
| **Mobile** | `375px` | `scrollWidth <= innerWidth` (0 tràn ngang), menu & bộ lọc dạng Drawer, vùng chạm nút `>= 44×44px`, bảng Admin đặt trong vùng cuộn ngang có chỉ báo rõ |
| **Tablet** | `768px` | Lưới sản phẩm 2–3 cột cân đối, sidebar Admin có thể thu gọn, biểu đồ Recharts tự co giãn (`ResponsiveContainer`) |
| **Desktop** | `1440px` | Lưới sản phẩm 4 cột editorial thoáng, trang chi tiết & checkout 2 cột có khung tóm tắt `sticky`, sidebar Admin cố định `248px` |

**Checklist Accessibility & Chất lượng UI bắt buộc**:
1. Tương phản chữ/nền `>= 4.5:1` cho toàn bộ văn bản nội dung và nhãn form.
2. Điều hướng bàn phím đầy đủ (`Tab` tuần tự, focus ring `#111111` rõ ràng, `Esc` đóng modal/drawer).
3. Mọi input có `<label>` kết nối rõ, lỗi form hiển thị ngay dưới trường bị lỗi và tóm tắt lỗi khi submit thất bại.
4. Mọi màn hình có đủ 4 trạng thái `loading` / `empty` / `error` / `success` bằng tiếng Việt tự nhiên.
5. `0` tài sản bản quyền Gucci, `0` dữ liệu KPI/tổng tiền giả, `0` lỗi console/network bất thường khi duyệt thực tế bằng trình duyệt.
