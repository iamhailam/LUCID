# LUCID — Triển khai bản Production HTTPS (Vercel Full-Stack + Supabase `LUCID`)

## 0. Môi trường Production Đang Chạy Thực Tế: Vercel Full-Stack + Supabase `LUCID` (`v1.0.1` — `2026-12-06`)

LUCID chạy triển khai trọn gói **Frontend + Backend API cùng origin** trực tiếp trên **Vercel** (thay thế Netlify), kết nối tới **Supabase PostgreSQL 17.12** (Organization `LUCID`, project `pedlnlxjntiyilhfaium`, Singapore `ap-southeast-1`):

| Thành phần | Nền tảng | Định danh / URL đang chạy |
| --- | --- | --- |
| **Website (Storefront + Admin + REST API cùng origin)** | **Vercel** (Hobby · Node `24.x` · Region `sin1`) | **`https://lucid-fashion-boutique.vercel.app`** (Project `prj_h9YdwktAY2gmA71LntJC1gIQgNba`, `READY`, `0` runtime errors, bật `Content-Security-Policy` & `Permissions-Policy`) |
| **Express 5 REST API (`/api/v1/*`)** | **Vercel Serverless Functions** (`sin1`) | Root `vercel.json` + `api/index.mjs` export `createApp()` (`attachDatabasePool` từ `@vercel/functions`, `sharp` Linux x64 hoạt động `0` runtime errors), rewrite `/api/(.*)` & `/uploads/(.*)` → `/api/index.mjs` |
| **Cơ sở dữ liệu PostgreSQL 17.12** | **Supabase** (`LUCID` / `pedlnlxjntiyilhfaium`) | 39 bảng, **14 migrations** (đã áp dụng `010_user_saved_vouchers`, `011_product_image_primary`, `013a..013e` và `014_audit_final_hardening`), 10 views (`security_invoker = true`), 22 functions, 9 procedures, 31 triggers, 108 indexes, RLS toàn bộ bảng (`Security Advisors = 0 lints`), role hạn quyền `lucid_vercel` (kế thừa `lucid_app`) |
| **Lưu trữ ảnh upload sản phẩm** | **Vercel Blob** (`STORAGE_DRIVER=vercel-blob`) | Store `lucid-product-uploads` (`store_fPMzrh7mkVpNp7KZ`, Singapore `sin1`, `BLOB_READ_WRITE_TOKEN` tự động gắn) |

- **Cài đặt trên Vercel Project (Deploy từ gốc Repository — Root Directory để trống `.`)**:
  - `Framework Preset`: **Other** (`vercel.json` tự khai báo `installCommand: npm --prefix backend install --omit=dev && npm --prefix frontend install --include=dev`, `buildCommand: npm --prefix frontend run build`, `outputDirectory: frontend/dist`, `functions`, `rewrites`, `headers`).
  - `Deployment Protection`: `ssoProtection = preview` (Production công khai cho khách hàng trên Internet; Preview giữ bảo vệ nhóm).
  - **Environment Variables đang cấu hình trên Vercel** (Production & Preview, không commit secret vào Git):
    - `NODE_ENV=production`
    - `DATABASE_URL` *(Secret — Supavisor `:6543` Singapore với role hạn quyền `lucid_vercel`)*
    - `DB_SSL=true`, `DB_SSL_REJECT_UNAUTHORIZED=true`, `DB_SSL_CA_BASE64` *(chứng chỉ X.509 công khai `prod-ca-2021.crt` — `Supabase Root 2021 CA`, serial `6CBC4CA1DEB63F692D0A2024C67289C2D13D54F6` — đã xác minh TLS 1.3 trên Preview & Production; `env.js` và `migrate.js` tự động loại `sslmode` xung đột để `pg` 8.x luôn dùng đúng CA)*, `DB_POOL_MAX=5`, `DB_IDLE_TIMEOUT_MS=20000`
    - `COOKIE_SAME_SITE=lax`
    - `CORS_ORIGIN=https://lucid-fashion-boutique.vercel.app` *(backend tự động cho phép thêm `VERCEL_URL`, `VERCEL_BRANCH_URL` và `VERCEL_PROJECT_PRODUCTION_URL`)*
    - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` *(Secret — hai chuỗi ngẫu nhiên độc lập >= 32 ký tự)*
    - `STORAGE_DRIVER=vercel-blob` + `BLOB_READ_WRITE_TOKEN` *(tự gắn từ Vercel Blob store `lucid-product-uploads`)*

- **Trạng thái Phát hành Production (`T32–T48` — ĐÃ TRIỂN KHAI LIVE `2026-12-03`)**:
  1. **Migration DB mới (`APPLIED`)**: Đã áp dụng thành công `011_product_image_primary` (`uq_product_images_one_primary`) trên Supabase `pedlnlxjntiyilhfaium` trước khi phát hành code; `get_advisors(security)` xác nhận **`0` lỗi / `0` cảnh báo**.
  2. **Dependency Linux cho Vercel (`sharp`) (`VERIFIED`)**: Vercel build commit `2cf326e` hoàn tất sạch thành deployment **`dpl_8p2kbmeY4xf8Nh3qWzeWX4gwGknH`** (`READY`), `get_runtime_errors` trong cửa sổ 1 giờ ghi nhận **`0` runtime errors** sau toàn bộ lưu lượng API và trình duyệt.
  3. **Bảo mật & Tương thích mật khẩu/Cookie/CSRF (`LIVE`)**: Kiểm chứng trực tiếp trên HTTPS xác nhận `GET /api/v1/auth/session` (`200`), `POST /api/v1/auth/refresh` thiếu CSRF bị chặn `403 CSRF_TOKEN_INVALID`, untrusted Origin bị chặn `403 CORS_NOT_ALLOWED`, và `/admin/reports/*` chưa xác thực trả `401` trước khi kiểm ngày.
  4. **Kiểm chứng Trực tuyến Sau Phát hành (chỉ đọc — 0 dữ liệu rác ghi vào production)**: `21/21` HTTPS API/security/SPA checks `PASS` (`121` sản phẩm, `5` áo thun, `10` sản phẩm Flash Sale độc nhất) và Headless Chromium QA trên `10` route (`1440px` & `375px`) đạt `0` console error, `0` failed request, `0` ảnh vỡ, `0` tràn ngang.
  5. **Kiểm thử cấu hình tự động**: `frontend/tests/vercel.test.js` (`9/9`) và `backend/tests/deployment_config.test.js` (`4/4`) đều `PASS`.

---

## 0.1. Môi trường Netlify trước đây (`2026-12-02`)

| Thành phần | Nền tảng | Định danh / URL công khai |
| --- | --- | --- |
| **Website (Storefront + Admin + REST API cùng origin)** | **Netlify** (Free plan) | **`https://lucid-fashion-boutique.netlify.app`** (Site ID `23263fca-45c6-4dc1-821d-a4edf6ee6ece`, Deploy `6b103d86185bd5ef6e2ececc`) |
| **Cơ sở dữ liệu PostgreSQL 17.12** | **Supabase** (Organization **`LUCID`**, Free plan) | Project `lucid-fashion` (`pedlnlxjntiyilhfaium`, Singapore `ap-southeast-1`, kết nối Supavisor TLS qua role hạn quyền `lucid_app`) |
| **Lưu trữ ảnh upload sản phẩm** | **Netlify Blobs** (`STORAGE_DRIVER=netlify-blobs`) | Store `lucid-product-uploads`, phục vụ qua `GET /api/v1/uploads/:key` |

- **Lợi ích cùng origin (Same-Origin HTTPS)**: Frontend (`frontend/dist`) và Express 5 API (`/api/v1/*` qua `netlify/functions/api.mjs` + `backend/src/serverless.js`) chạy trên cùng một domain `https://lucid-fashion-boutique.netlify.app`, giúp cookie `HttpOnly; Secure; SameSite=Lax` + CSRF hoạt động ổn định trên mọi trình duyệt (kể cả khi chặn cookie bên thứ ba).
- **Bảo mật Supabase (mốc Netlify `2026-12-02` trước `010`)**: Đã bật Row Level Security (RLS) cho toàn bộ 38 bảng khi đó (sau mở rộng lên 39 bảng cùng `010_user_saved_vouchers.sql` có RLS), đặt `security_invoker = true` cho cả 10 views và khóa `search_path = public, pg_temp` cho 23 functions/procedures (`Supabase Security Advisors = 0 lints`). PostgREST public (`anon`/`authenticated`) không thể đọc/ghi dữ liệu; chỉ role `lucid_app`/`lucid_vercel` kết nối từ backend mới có quyền thao tác tối thiểu.
- **Biến môi trường cấu hình trên Netlify (không lưu secret trong Git)**: `NODE_ENV=production`, `TZ=Asia/Ho_Chi_Minh`, `DATABASE_URL` (Supavisor `:6543` với `lucid_app`), `DB_SSL=true`, `DB_SSL_REJECT_UNAUTHORIZED=false`, `DB_POOL_MAX=5`, `DB_IDLE_TIMEOUT_MS=20000`, `CORS_ORIGIN=https://lucid-fashion-boutique.netlify.app`, `COOKIE_SAME_SITE=lax`, `STORAGE_DRIVER=netlify-blobs`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`.

---

## 1. Tài khoản và gói dịch vụ dự phòng (Render + Vercel + Neon + Cloudinary)

Project Owner đã duyệt gói miễn phí cho bản demo. Dùng nhánh `main` của `iamhailam/LUCID` trên Render và Vercel. Nhập thông tin đăng nhập và secret trực tiếp trong dashboard hoặc môi trường dòng lệnh riêng.

| Dịch vụ | Gói dự kiến cho đồ án, kiểm tra ngày 2026-12-02 |
| --- | --- |
| Vercel | Hobby miễn phí cho dự án cá nhân phi thương mại. [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Fair Use Guidelines](https://vercel.com/docs/limits/fair-use-guidelines) |
| Render | Free Web Service. Dịch vụ ngủ sau 15 phút không có lưu lượng và có thể cần khoảng một phút để khởi động lại. [Render Free](https://render.com/docs/free) |
| Neon | Free PostgreSQL. Trang giá công bố 100 CU-giờ/tháng và 1 GB lưu trữ cho mỗi project. [Neon Pricing](https://neon.com/pricing) |
| Supabase (dự phòng) | Free PostgreSQL với 500 MB mỗi project và tạm dừng sau một tuần không hoạt động. [Supabase Pricing](https://supabase.com/pricing) |
| Cloudinary | Free với 25 credit cho lưu trữ, băng thông và biến đổi ảnh. [Cloudinary Credits](https://cloudinary.com/documentation/developer_onboarding_faq_credits) |

## 2. Tạo cơ sở dữ liệu demo

1. Tạo PostgreSQL 16 riêng cho demo. Chọn Singapore nếu khả dụng để cùng khu vực với API. Lấy host và port từ kết nối **direct** của Neon.
2. Trong phiên PowerShell riêng ở gốc repository, cung cấp `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` và `DB_PASSWORD` của tài khoản quản trị database demo. Đặt `DB_SSL=true`. Nếu nhà cung cấp yêu cầu CA riêng, đặt `NODE_EXTRA_CA_CERTS` thành đường dẫn tệp PEM do nhà cung cấp cấp trước khi chạy Node. [node-postgres SSL](https://node-postgres.com/features/ssl), [Supabase SSL](https://supabase.com/docs/guides/platform/ssl-enforcement)
3. Cung cấp `DB_APP_USER=lucid_app`, ba mật khẩu ngẫu nhiên riêng biệt `DB_APP_PASSWORD`, `DB_OWNER_PASSWORD`, `DB_REPORT_PASSWORD`, và một `SEED_DEMO_PASSWORD` mạnh. Xác nhận đích là cơ sở dữ liệu demo mới rồi chạy lần lượt. Các script có hậu tố `:dev` đọc nhóm biến `DB_*`. Script seed cấp quyền SQL cho các role trước khi tạo dữ liệu.

   ```powershell
   npm run db:migrate:dev
   npm run db:seed:dev
   node backend/src/db/seedDemoOps.js
   ```

4. Kiểm tra các lệnh kết thúc thành công. `seedDemoOps.js` tạo tồn kho, voucher `LUCID10` và địa chỉ mẫu. Trên Neon dùng SQL để tạo các role hạn quyền vì role tạo từ console mặc định được cấp quyền quản trị của Neon. Với Supabase, dùng kết nối trực tiếp hoặc session pooler phù hợp và xác minh quyền của ba role trước khi nối API. [Neon Manage Roles](https://neon.com/docs/manage/roles), [Supabase Database Connections](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 3. Cấu hình Cloudinary và Render

1. Lấy `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` và `CLOUDINARY_API_SECRET` từ tài khoản demo. Tạo Blueprint từ `render.yaml` ở gốc repository. Blueprint dùng Node 24, build bằng `npm ci --omit=dev` từ `backend` và sinh hai JWT secret độc lập. [Render Blueprints](https://render.com/docs/blueprint-spec), [Render Node.js](https://render.com/docs/node-version)
2. Nhập cấu hình trong Render Dashboard.

   | Biến | Giá trị |
   | --- | --- |
   | `NODE_ENV`, `DB_SSL` | `production`, `true` |
   | `DB_HOST`, `DB_PORT`, `DB_NAME` | Thông số kết nối PostgreSQL demo |
   | `DB_APP_USER`, `DB_APP_PASSWORD` | Role `lucid_app` đã cấp quyền ở bước 2 và mật khẩu tương ứng |
   | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Giá trị Blueprint tự sinh. Nếu cấu hình thủ công, cung cấp hai chuỗi ngẫu nhiên riêng biệt, ít nhất 32 ký tự mỗi chuỗi |
   | `CORS_ORIGIN` | Origin HTTPS chính thức của frontend Vercel, gồm scheme và host. Có thể điền giá trị dự kiến rồi cập nhật bằng origin thực tế ở bước 4 |
   | `STORAGE_DRIVER` | `cloudinary` |
   | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Giá trị từ Dashboard Cloudinary |
   | `NODE_EXTRA_CA_CERTS` | Khi dùng CA riêng, đường dẫn tới PEM được mount vào Render bằng Secret File |

3. Kiểm tra `GET /api/v1/health` và `GET /api/v1/ready` trên origin Render. Cả hai phải trả `200`, trong đó `/ready` có `database.status: "connected"`.

## 4. Cấu hình Vercel

1. Import nhánh `main` mới nhất. Đặt **Root Directory** là `frontend`, **Framework Preset** là Vite và **Node.js Version** là 24.x. Nếu form Import cũ đang báo `rewrites[0]` thiếu `destination`, mở lại trang Import để lấy cấu hình mới nhất. [Vercel Import](https://vercel.com/new)
2. Trước khi deploy, đặt biến Production `LUCID_API_ORIGIN` thành origin HTTPS của API Render đã tạo ở bước 3, gồm scheme và host. Frontend lấy `VITE_API_BASE_URL=/api/v1` theo mặc định. `frontend/vercel.js` khai báo fallback `index.html` để bước Import đọc tĩnh và thêm rewrite `/api/v1/*` tới Render khi chạy build. Trình duyệt nhận cookie từ cùng origin với frontend. [Vercel Programmatic Configuration](https://vercel.com/docs/project-configuration/vercel-ts), [Vercel Rewrites](https://vercel.com/docs/routing/rewrites)
3. Sau khi có domain Vercel, đối chiếu `CORS_ORIGIN` trên Render với domain thực tế và cập nhật nếu khác. Mở `/api/v1/ready` trên Vercel và xác nhận phản hồi JSON. Tải trực tiếp `/products` và `/admin/orders` để xác minh định tuyến và chuyển hướng đăng nhập.

## 5. Smoke test trên URL HTTPS đã deploy (`PASS` — `2026-12-02`)

- [x] Ghi URL live (`https://lucid-fashion-boutique.netlify.app`), Deploy ID (`6b103d86185bd5ef6e2ececc`) và bằng chứng kiểm thử vào [TEST_REPORT.md](TEST_REPORT.md#5-triển-khai-production-https--smoke-test-trực-tiếp-t30--gate-5-pass).
- [x] Mở Storefront ở desktop (`1440px`) và mobile (`375px`), xác minh catalog đọc Supabase PostgreSQL, `0` lỗi Console/CORS/Mixed Content, `0` tràn ngang và `0` text kỹ thuật thừa.
- [x] Đăng ký tài khoản `CUSTOMER` mới trên HTTPS, kiểm tra giữ phiên sau reload, thêm sản phẩm vào giỏ, tạo địa chỉ, đặt đơn COD thật (`/order-success/1`) và tự hủy đơn (`sp_cancel_order` hoàn nguyên `total_reserved = 0` và `lucid10_used = 0`).
- [x] Xác minh toàn bộ **6/6 tài khoản mẫu đủ 5 vai trò** đăng nhập `HTTP 200` với 3 cookie (`HttpOnly; Secure; SameSite=Lax`) + CSRF.
- [x] Xác minh `ADMIN` truy cập Dashboard (`totalOnHand = 3,122`, `lowStock = 3`), Báo cáo kho (`200 OK`) và tải ảnh PNG lên **Netlify Blobs** (`POST 201` → `GET 200 image/png` → `DELETE 204`).
- [x] Cập nhật [TASKS.md](TASKS.md), [PROGRESS.md](PROGRESS.md) và [BLOCKERS.md](BLOCKERS.md) chốt **Gate 5 = PASS** (`T30 = DONE`).
# v1.1.0 — database audit, backup và rehearsal (2026-12-10)

Nâng cấp đang phát triển trên `feature/v1.1.0-catalog-membership-r2`. Production vẫn ở v1.0.1; chưa có cutover hoặc tag v1.1.0. Các hướng dẫn triển khai cũ bên dưới không tự cấp phép reset production.

Các lệnh chạy từ repository root; cấu hình kết nối lấy từ `backend/.env` đã ignore, không đưa connection string vào argv/log. Audit/reset mặc định chỉ đọc. Các file báo cáo và backup phải nằm ngoài repository và dùng tên mới (không ghi đè). File mới được cấp quyền riêng tư `0600` trên Unix hoặc NTFS ACL chỉ người dùng hiện tại trên Windows.

```powershell
node backend/src/db/safety-cli.js audit --target=dev --out=C:/ProjectGit/LUCID-DATA-AUDIT/db-audit-new.json
node backend/src/db/safety-cli.js reset --target=dev --out=C:/ProjectGit/LUCID-DATA-AUDIT/reset-dry-run-new.json

$taskPgBin = Join-Path $env:LOCALAPPDATA 'Programs/PostgreSQL/16/pgsql/bin'
node backend/src/db/safety-cli.js backup --target=dev --out=C:/ProjectGit/LUCID-private-backups/pre-cutover-new.dump "--pg-bin=$taskPgBin"
node backend/src/db/safety-cli.js rehearse --target=dev --backup=C:/ProjectGit/LUCID-private-backups/pre-cutover-new.dump.json --out=C:/ProjectGit/LUCID-private-backups/restore-proof-new.json "--pg-bin=$taskPgBin"
```

`backup` dùng snapshot PostgreSQL được export từ transaction `REPEATABLE READ READ ONLY`, để audit và `pg_dump` thấy cùng trạng thái. Với remote TLS, công cụ PostgreSQL cần `PGSSLROOTCERT` trỏ tới CA file riêng tư; không hạ kiểm tra TLS. `rehearse` chỉ tạo database mới tên ngẫu nhiên `lucid_restore_*` trên localhost bằng `template0`, không ghi lên database nguồn; giữ bản restore để kiểm tra thủ công. So sánh số dòng mọi bảng, schema counts, migration checksum, account checksum, constraint validation và invariant tồn kho. Backup không chứa mật khẩu/global roles và không được công khai qua bucket ảnh.

`reset --execute` chỉ chấp nhận database local `lucid_dev`, `lucid_test`, `lucid_staging` hoặc `lucid_restore_*`, có `--expected-database` trùng tuyệt đối và `--proof` là báo cáo restore thành công với SHA-256 backup vẫn khớp. Production, Vercel runtime, database/địa chỉ khác đều bị từ chối. Không đổi tên một database production hoặc dùng tunnel để vượt guard. Không dùng lệnh này làm production cutover.

Reset local chạy trong một transaction `SERIALIZABLE`, timeout khóa 5 giây, statement timeout 60 giây, phân loại mọi bảng và kiểm tra FK đi vào bảng reset. `TRUNCATE` liệt kê toàn bộ nhóm đã phân tích với `CONTINUE IDENTITY RESTRICT`; không dùng CASCADE, không tắt trigger/constraint, không reset sequence. Giữ nguyên users/roles/user_roles/addresses/schema_migrations và chính sách membership; khi có module mới, tái tính membership về chi tiêu thực tế sau reset. Bảng mới chưa phân loại làm thao tác thất bại. Checksum toàn bộ bốn bảng tài khoản trước/sau phải trùng thì mới COMMIT. Lỗi trước commit ROLLBACK; sau commit cần restore backup đã kiểm chứng, khôi phục cấu hình ứng dụng/storage đi kèm. Không xóa storage cũ khi còn thời hạn rollback.

**Cloudflare R2 (`v1.1.0` — đã xác minh live trên bucket `lucid01`, chưa bật trên Production):**
- `backend/.env` cục bộ (đã gitignore) đã cấu hình `STORAGE_DRIVER=r2`, `R2_BUCKET_NAME=lucid01`, `R2_ACCOUNT_ID`, `R2_ENDPOINT`, `R2_PUBLIC_BASE_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. Đã vượt qua 6/6 thao tác S3 + HTTPS (`HeadBucket`, `PutObject`, `HeadObject`, `GetObject`, public `GET 200`, `DeleteObject`).
- `backend/src/config/env.js` tự động cô lập `NODE_ENV=test` về `TEST_STORAGE_DRIVER || 'local'` để bộ test tự động không ghi đối tượng thử nghiệm lên bucket R2 thật.
- **Lưu ý bảo mật & vận hành trước khi cắt chuyển Production**: (1) Xác nhận đã thu hồi/rotate bộ R2 token từng lộ qua ảnh chụp màn hình trước đó; (2) Subdomain công khai `*.r2.dev` mang tính phát triển và có giới hạn tốc độ của Cloudflare — khuyến nghị gắn Custom Domain cho production; (3) Chỉ chuyển biến môi trường Vercel Production sang `STORAGE_DRIVER=r2` và giữ nguyên Vercel Blob cũ cho cửa sổ rollback sau khi hoàn tất toàn bộ gates.

**Production gate:** cần backup và restore thực tế của production; nhận diện giao dịch thật/đang xử lý; dữ liệu thay thế 2.000 sản phẩm đã xác minh, pilot 50 được duyệt, ảnh R2 sẵn sàng, migrations `015`–`018` (đã có RLS hardening) kiểm chứng trên staging/UAT; sau đó trình database đích, các bảng/số dòng xóa, tài khoản bảo toàn, downtime dự kiến và rollback để chủ sở hữu xác nhận riêng. Chưa được đáp ứng trong mốc này.

