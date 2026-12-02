# LUCID — Hướng dẫn Triển khai Online (T30)

Tài liệu này hướng dẫn triển khai hệ thống **LUCID** lên môi trường HTTPS thật theo đúng kiến trúc đã phê duyệt:
- **Database**: Neon PostgreSQL (hoặc Supabase PostgreSQL) có SSL bắt buộc.
- **Backend API**: Render Web Service (đã cấu hình sẵn `render.yaml`).
- **Frontend SPA**: Vercel (đã cấu hình sẵn `frontend/vercel.json`).
- **Media Storage**: Cloudinary (đã tích hợp sẵn adapter `STORAGE_DRIVER=cloudinary` trong `backend/src/services/storage.service.js`).

> [!IMPORTANT]
> Không bao giờ đẩy tệp `.env` thật, chuỗi mật khẩu DB hoặc mật khẩu tài khoản quản trị lên Git/README công khai. Toàn bộ secret chỉ nhập trực tiếp trong bảng Environment Variables của Render/Vercel.

## Bước 1 — Khởi tạo PostgreSQL trên Neon (hoặc Supabase)
1. Tạo 1 project PostgreSQL 16 (region Singapore `ap-southeast-1` để tối ưu độ trễ cho Việt Nam).
2. Lấy thông tin kết nối có SSL (`DB_HOST`, `DB_PORT=5432`, `DB_NAME`, tài khoản owner).
3. Chạy Migration (`001` → `009`) và khởi tạo 3 DB roles giới hạn quyền từ máy quản trị (với `DB_SSL=true`):
   ```powershell
   node backend/src/db/migrate.js dev
   node backend/src/db/setupRoles.js dev
   node backend/src/db/seed.js dev
   node backend/src/db/seedDemoOps.js
   ```
   *(Lưu ý: với Neon/Supabase không hỗ trợ `CREATE ROLE` ở gói miễn phí, sử dụng tài khoản ứng dụng tách biệt do nền tảng cung cấp hoặc cấp quyền `GRANT` tương ứng từ `database/permissions/001_db_roles_and_grants.sql`.)*

## Bước 2 — Tạo tài khoản Cloudinary cho tải ảnh sản phẩm
1. Đăng ký gói miễn phí Cloudinary và lấy 3 thông số: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
2. Đặt `STORAGE_DRIVER=cloudinary` trên Render Backend để ảnh tải từ trang Admin (`AD-05`) được lưu bền vững trên CDN HTTPS (không mất file khi container khởi động lại).

## Bước 3 — Triển khai Backend API lên Render (`render.yaml`)
1. Kết nối repository GitHub chứa mã nguồn LUCID vào Render → chọn **New Blueprint Instance** (Render tự đọc tệp `render.yaml` ở thư mục gốc).
2. Điền các biến môi trường bí mật trong Render Dashboard:
   - `NODE_ENV=production`
   - `DB_SSL=true`
   - `DB_HOST`, `DB_PORT=5432`, `DB_NAME`, `DB_APP_USER`, `DB_APP_PASSWORD`
   - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (chuỗi ngẫu nhiên >= 32 ký tự)
   - `CORS_ORIGIN=https://<ten-mien-vercel-cua-ban>.vercel.app` (chính xác origin Frontend, không có dấu `/` cuối)
   - `STORAGE_DRIVER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
3. Sau khi deploy xong, xác minh 2 endpoint sức khỏe:
   - `GET https://<render-service>.onrender.com/api/v1/health` → `200 OK`
   - `GET https://<render-service>.onrender.com/api/v1/ready` → `200 OK` (`database.connected: true`)

## Bước 4 — Triển khai Frontend lên Vercel (`frontend/vercel.json`)
1. Import repository vào Vercel → đặt **Root Directory** là `frontend`, Framework Preset là `Vite`.
2. Khai báo biến môi trường:
   - `VITE_API_BASE_URL=https://<render-service>.onrender.com/api/v1`
3. Deploy và xác nhận tệp `frontend/vercel.json` kích hoạt SPA fallback rewrite (refresh trang `/products`, `/admin/orders` không bị lỗi `404`).

## Bước 5 — Smoke Test sau khi lên mạng (HTTPS thật)
1. Mở URL HTTPS của Vercel trên trình duyệt (Desktop + Mobile): xác nhận `0` lỗi Console/CORS/Mixed Content.
2. Đăng ký tài khoản khách mới → thêm sản phẩm vào giỏ → áp mã `LUCID10` → đặt đơn COD.
3. Đăng nhập tài khoản `ADMIN`, `ORDER_STAFF`, `WAREHOUSE_STAFF`, `PROMOTION_STAFF` (mật khẩu cấu hình cục bộ qua `SEED_DEMO_PASSWORD`) → kiểm tra xử lý đơn, xuất kho, thu COD, tải ảnh lên Cloudinary và xem biểu đồ Báo cáo.
4. Xác minh Cookie hoạt động đúng chế độ production (`HttpOnly; Secure; SameSite=None`) khi FE (Vercel) và BE (Render) khác domain.
