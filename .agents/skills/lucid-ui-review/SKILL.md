---
name: lucid-ui-review
description: >-
  Use when designing, building, or reviewing LUCID React/Tailwind Storefront
  or Admin interfaces, design tokens, responsive layouts (375/768/1440),
  interactive states, accessibility, or visual browser verification.
---

# LUCID UI/UX & Accessibility Review (`lucid-ui-review`)

## Scope
Runbook kiểm tra giao diện Storefront (17 nhóm màn hình) và Admin Backoffice (17 nhóm màn hình) cho dự án LUCID (áp dụng từ `T01`, `T18–T28`). Đảm bảo chuẩn thẩm mỹ **Luxury & Minimalism**, dữ liệu API thật, responsive và accessibility.

## Review Workflow

### 1. Chuẩn bị ngữ cảnh
1. Đọc `docs/UI_SPEC.md` (nếu đã tạo) và kiểm tra diff trong `frontend/src/`.
2. Xác nhận API Backend và DB local đang chạy thật trước khi kiểm tra trình duyệt.

### 2. Checklist Nhận diện Thương hiệu & Design System LUCID
- **Bảng màu chuẩn**: Đen `#111111`, kem `#F6F4EF`, trắng `#FFFFFF`, vàng đồng `#B49B72`, xám phụ `#858585` dùng thống nhất qua CSS tokens/Tailwind theme (đúng cú pháp phiên bản Tailwind đã cài, ví dụ Tailwind v4 `@theme`).
- **Typography**: Tiêu đề dùng serif sang trọng (`Cormorant Garamond` / `Playfair Display` có fallback), nội dung và bảng dữ liệu dùng `Inter` (số tiền căn thẳng hàng `tabular-nums`, định dạng VND nhất quán, tiếng Việt có dấu chuẩn).
- **Bản quyền hình ảnh & Nội dung**: **Tuyệt đối không** dùng logo, tên, ảnh sản phẩm hoặc nội dung sao chép từ Gucci; mọi ảnh mẫu có giấy phép/nguồn hợp pháp, có `alt` mô tả và `loading="lazy"` cho ảnh danh sách.
- **Không gian & Nhịp điệu**: Bố cục thoáng, tránh nhồi nhét badge/viền nặng tay; bảng Admin gọn rõ, đọc nhanh trạng thái đơn/tồn kho.

### 3. Checklist Dữ liệu thật, Trạng thái & Luồng nghiệp vụ UI
| Hạng mục | Tiêu chuẩn bắt buộc | Lỗi cần bắt ngay |
| --- | --- | --- |
| 4 trạng thái UI | Mọi màn hình/widget gọi API có đủ `loading` (skeleton/spinner), `empty`, `error` (thông báo tiếng Việt + nút thử lại), `success` (toast/banner) | Màn hình trắng, kẹt loading vô hạn hoặc nuốt lỗi im lặng |
| Không mock nghiệp vụ | Toàn bộ catalog, giỏ, preview, đơn hàng, kho, KM, KPI Dashboard lấy từ REST API thật | Hardcode số liệu KPI hoặc tự tính tổng checkout ở FE thay vì dùng `POST /checkout/preview` |
| An toàn thao tác | Nút đặt hàng có `submit lock` + `idempotency_key`; thao tác không đảo (`POSTED` phiếu kho, hủy đơn, hoàn tiền) có hộp thoại xác nhận + ô nhập lý do bắt buộc | Double-click tạo 2 đơn; cho sửa phiếu đã `POSTED` |
| Ẩn/hiện theo RBAC | Sidebar Admin & nút hành động khớp đúng 5 vai trò (ví dụ `ORDER_STAFF` không thấy nút nhập kho, `WAREHOUSE_STAFF` không thấy nút thu COD) | Hiển thị nút trái transition hoặc trái vai trò |
| Xử lý hết phiên | Bắt `401/403` rõ ràng; redirect đăng nhập giữ `intended path`; không lưu thông tin nhạy cảm tùy tiện trong `localStorage` | Crash màn hình khi token hết hạn |

### 4. Checklist Responsive & Accessibility (A11y)
Kiểm tra trực tiếp bằng **Browser subagent**, **Chrome DevTools MCP** hoặc **Playwright** ở cả 3 kích thước:
- **Mobile (`375×812`)**: Menu gọn (drawer/sheet), không tràn ngang (`document.documentElement.scrollWidth <= window.innerWidth`), nút bấm đủ vùng chạm (`>= 40px`), bảng Admin có cuộn ngang có kiểm soát hoặc card view.
- **Tablet (`768×1024`)** và **Desktop (`1440×900`)**: Lưới sản phẩm/bảng/biểu đồ Recharts cân đối, không cắt chữ, không che khuất nút hành động.
- **Keyboard & Semantic HTML**: Di chuyển `Tab` hợp lý, focus ring rõ ràng, modal đóng được bằng `Esc`, mọi `input`/`select`/`textarea` có `<label>` gắn `htmlFor` hoặc `aria-label`, nút chỉ có icon có `aria-label`, tương phản chữ/nền dễ đọc.
- **Console & Network sạch**: `0` lỗi JavaScript console, `0` ảnh vỡ (`naturalWidth === 0`), `0` request API thất bại bất thường.

## Lệnh xác minh cục bộ
```powershell
# Kiểm tra build & lint Frontend
npm --prefix frontend run lint
npm --prefix frontend run build

# Chạy E2E Playwright (khi đã cấu hình ở T28)
npx --prefix frontend playwright test
```

## Định dạng báo cáo Review bắt buộc
1. **Màn hình & Breakpoint đã kiểm tra**: Liệt kê route và kết quả ở `375px` / `768px` / `1440px` (kèm ảnh chụp nếu có).
2. **Findings** theo mức độ `Critical` → `High` → `Medium` → `Low` (`file:line` hoặc route, bước tái hiện, Expected vs Actual, đề xuất sửa).
3. **Kết quả xác minh**: `build`, `lint`, console/network check (`PASS` / `FAIL` / `NOT RUN`).
4. **Kết luận**: `PASS` | `FAIL` | `BLOCKED`.
