# LUCID — Website Thương Mại Điện Tử Thời Trang Luxury & Minimalism

Website thương mại điện tử thời trang nam/nữ đa thương hiệu theo mô hình **một cửa hàng, một kho, thanh toán COD (phí ship 30.000 VND)**, tích hợp quản lý kho, 5 loại khuyến mãi, xử lý đơn hàng, đổi trả 7 ngày, đánh giá và báo cáo kinh doanh — xây dựng theo kiến trúc **Modular Monolith**.

- **Frontend**: React 19 + Vite 8 + Tailwind CSS v4 + React Router 7 (JavaScript)
- **Backend**: Node.js + Express 5 + `node-postgres (pg)` (SQL trực tiếp tham số hóa, không dùng ORM) + `sharp` (decode & tái mã hóa ảnh upload)
- **Database**: PostgreSQL 16/17 (**39 bảng**: 36 bảng nghiệp vụ nền + `schema_migrations` + `return_status_history` + `user_saved_vouchers`; **14 migrations `001–014`**, **10 views** `security_invoker = true`, **22 functions** [9 domain + 13 trigger, `search_path = public, pg_temp`], **9 procedures**, **31 triggers**, **108 indexes**, **259 constraints**)
- **Hosting Production**: Vercel Full-Stack (`sin1`, `vercel.json` + `api/index.mjs`, **`https://lucid-fashion-boutique.vercel.app`**) + Vercel Blob + Supabase PostgreSQL 17 (`LUCID`)
- **Tài liệu nguồn**: [docs/SRS.md](docs/SRS.md) · [docs/PLAN.md](docs/PLAN.md) · [docs/DECISIONS.md](docs/DECISIONS.md) · [docs/ERD.md](docs/ERD.md) · [docs/openapi.yaml](docs/openapi.yaml) · [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · [docs/GIT_SECURITY.md](docs/GIT_SECURITY.md)

---

## 1. Cấu trúc thư mục dự án

```text
LUCID/
├── api/               # Vercel Serverless entry (api/index.mjs -> createApp)
├── frontend/          # React + Vite + Tailwind CSS v4 + React Router + Playwright E2E (frontend/e2e/)
│   └── src/{components,layouts,pages,services,contexts,routes,utils}
├── backend/           # Express 5 Modular Monolith + pg Pool + Sharp upload pipeline
│   └── src/{config,routes,middlewares,controllers,modules,services,utils,db}
├── shared/            # Tiện ích chia sẻ giữa Frontend & Backend (vd dateRange.js)
├── database/          # SQL thuần: 14 migrations (001-014), permissions (3 DB roles), init, README.md
├── docs/              # SRS, PLAN, TASKS, PROGRESS, DECISIONS, RISKS, traceability, ERD, DATA_DICTIONARY, NORMALIZATION, openapi.yaml (97 paths / 122 ops), GIT_SECURITY, PERFORMANCE_REPORT, TEST_REPORT, FINAL_REPORT
├── scripts/           # Script PowerShell kiểm tra môi trường, e2e-server.mjs & secret-scan.mjs
├── .githooks/         # Git pre-commit & pre-push secret scanning hooks
├── .github/workflows/ # GitHub Actions CI secret scanning (secret-scan.yml)
├── .gitleaks.toml     # Quy tắc quét secret Gitleaks riêng cho LUCID
├── vercel.json        # Cấu hình triển khai Vercel Full-Stack (Frontend + /api/index.mjs + CSP/Permissions-Policy)
├── docker-compose.yml # Tùy chọn chạy PostgreSQL 16 dự phòng bằng Docker Desktop
├── .env.example       # Mẫu biến môi trường gốc (không chứa secret)
└── package.json       # Lệnh quản lý tiện lợi cho toàn dự án (lint, build, test, test:e2e, db:*)
```

---

## 2. Yêu cầu công cụ & Cài đặt trên Windows (PowerShell)

1. **Node.js** (`>= 20.19.0`, khuyến nghị Node 22 LTS hoặc bản tương thích đã kiểm thử) + `npm`.
2. **Git** cho Windows.
3. **PostgreSQL 16/17** (hỗ trợ cả 2 phương án đã chốt ở `DEC-21`):
   - **Cách A (Khuyến nghị cho đồ án CSDL)**: Tải & cài trực tiếp từ [postgresql.org/download/windows](https://www.postgresql.org/download/windows/) (chọn đủ PostgreSQL Server, pgAdmin 4, Command Line Tools `psql`/`pg_dump`), sau đó thêm `C:\Program Files\PostgreSQL\16\bin` (hoặc `17\bin`) vào `PATH`.
   - **Cách B (Nhanh bằng Docker Desktop dự phòng)**: Mở ứng dụng **Docker Desktop**, tạo `.env` ở thư mục gốc từ `.env.example`, đặt `POSTGRES_PASSWORD` cục bộ rồi chạy `docker compose up -d` (tự tạo sẵn 2 DB `lucid_dev` và `lucid_test`).

Kiểm tra nhanh công cụ trên máy:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-env.ps1
```

---

## 3. Hướng dẫn chạy dự án cục bộ trên Windows PowerShell

### Bước 1 — Cài đặt thư viện (đã pin trong `package-lock.json`)
```powershell
npm run install:all
```

### Bước 2 — Tạo file biến môi trường cục bộ *(KHÔNG commit lên Git)*
```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```
Mở `backend\.env` và điền `DB_PASSWORD` / `TEST_DB_PASSWORD` khớp mật khẩu PostgreSQL trên máy bạn.

### Bước 3 — Khởi tạo 2 cơ sở dữ liệu tách biệt (`lucid_dev` và `lucid_test`)
- **Nếu cài PostgreSQL trực tiếp** (hoặc tạo qua pgAdmin 4):
  ```powershell
  psql -U postgres -c "CREATE DATABASE lucid_dev;"
  psql -U postgres -c "CREATE DATABASE lucid_test;"
  ```
- **Nếu dùng Docker Desktop dự phòng**:
  ```powershell
  Copy-Item .env.example .env
  # Sửa POSTGRES_PASSWORD trong .env trước khi chạy:
  npm run db:up
  ```

### Bước 4 — Chạy Backend và Frontend (mở 2 cửa sổ PowerShell riêng)
Cửa sổ 1 — Backend API (`http://localhost:4000`):
```powershell
npm run dev:backend
```
Cửa sổ 2 — Frontend Vite (`http://localhost:5173`, tự proxy `/api` sang `:4000`):
```powershell
npm run dev:frontend
```

### Bước 5 — Kiểm tra sức khỏe API và kết nối PostgreSQL thật
```powershell
Invoke-RestMethod http://localhost:4000/api/v1/health
Invoke-RestMethod http://localhost:4000/api/v1/ready
```
- `/api/v1/health` trả `200 OK` (`status: "ok"`).
- `/api/v1/ready` trả `200 OK` (`database.status: "connected"`) khi PostgreSQL đang chạy và mật khẩu đúng; trả `503` an toàn (không lộ stack/secret) nếu DB chưa sẵn sàng.

### Các lệnh kiểm tra chất lượng & bảo mật (Lint / Build / Tests / E2E / Secret Scan)
```powershell
npm run lint                   # ESLint Backend + Frontend
npm run build                  # Production build Vite (frontend/dist)
npm test                       # Backend Vitest + Supertest (lucid_test) & Frontend Vitest
npm run test:e2e               # Playwright Chromium E2E tái lập trên DB sạch lucid_e2e (tự khởi tạo/tắt server)
npm run security:hooks:install # Kích hoạt Git hooks (.githooks/pre-commit & pre-push)
npm run security:scan          # Quét secret toàn bộ repository (scanner độc lập + gitleaks)
```

> Lưu ý DB kiểm thử: `npm test` chỉ thao tác trên `lucid_test`; `npm run test:e2e` tự tái tạo `lucid_e2e` sạch mỗi lần chạy; không bao giờ chạy test tự động vào `lucid_dev` hay database production.

---

## 4. Các cổng phê duyệt & Danh mục nhiệm vụ (`T00–T48`)

- **Cổng phê duyệt (`T00–T31` — đã `DONE`)**:
  - **Gate 1 (`T00`)**: Duyệt chính sách mở `DEC-09..24` (`DONE`).
  - **Gate 2 (`T02`)**: Duyệt ERD & hợp đồng `openapi.yaml` (`DONE`).
  - **Gate 3 (`T17`)**: Nghiệm thu toàn bộ Backend (`DONE`).
  - **Gate 4 (`T29`)**: Nghiệm thu E2E/Security/Backup-Restore & duyệt dịch vụ/chi phí Hosting (`DONE`).
  - **Gate 5 (`T30`)**: Xác minh URL HTTPS thật online (`DONE` — `https://lucid-fashion-boutique.vercel.app`).
  - **Gate 6 (`T31`)**: Nghiệm thu cuối đợt 1 & bàn giao bảo vệ đồ án (`DONE`).
- **Giai đoạn Hậu kiểm & Hoàn thiện Sản phẩm (`T32–T41`, `DONE`)**: Khắc phục bảo mật/phiên (`T32`), validation ngày & upload `sharp` (`T33`), hoàn thiện Admin CRUD/gallery/pagination (`T34–T35`), Modal `<dialog>`/WCAG 2.1 AA (`T36`), Playwright E2E tái lập (`T37`), DB integrity & `pg_dump/pg_restore` (`T38`), load test & deploy config (`T39`), đồng bộ tài liệu (`T40`) và Independent Final Audit (`T41`).
- **Giai đoạn Đóng Kiểm toán Độc lập & Phát hành Production (`T43–T48`, `DONE`)**: Khắc phục toàn bộ 2 Medium + 4 Low (`T43`), gia cố CSRF hằng thời gian + login rate limit IP/email + khớp chặt định dạng `sharp` (`T44`), hoàn thiện Admin SRS UI/API Màu sắc/Kích cỡ/Danh mục cha/Voucher pagination (`T45`), mở rộng `127/127` kiểm thử tự động (`85` Backend + `20` Frontend + `22` Playwright E2E — `T46`), áp dụng `011_product_image_primary` trên Supabase & phát hành live lên Vercel **`https://lucid-fashion-boutique.vercel.app`** kèm xác minh trực tuyến chỉ đọc (`T47`) và đồng bộ toàn bộ tài liệu (`T48`).
- **Giai đoạn Khắc phục Kiểm toán Cuối cùng, Gia cố Bảo mật & Phát hành `v1.0.0` → `v1.0.1` (`2026-12-06`, `DONE` — Feature Freeze)**: Khắc phục toàn bộ `45 / 45` lỗi (`C-01..C-03`, `H-01..H-18`, `M-01..M-16`, `L-01..L-08`, gồm xác minh chứng chỉ CA TLS Supabase `DB_SSL_REJECT_UNAUTHORIZED=true` + `DB_SSL_CA_BASE64` và `SAVEPOINT` bounded retry chống trùng mã chứng từ ở `v1.0.1`), migrations `013_audit_remediation.sql` & `014_audit_final_hardening.sql` trên local + Supabase (`0` security lints), thiết lập vĩnh viễn lớp bảo vệ secret Git, bổ sung `Content-Security-Policy` & `Permissions-Policy` trong `vercel.json`, đạt **`112/112` Backend + `22/22` Frontend + `29/29` Chromium + `7/7` Firefox + `7/7` WebKit E2E + `10/10` 6-Actor UAT**, lưu trữ riêng tài liệu điều phối nội bộ và chốt bản phát hành **`v1.0.1`**.
- **Theo dõi tiến độ chi tiết**: Xem [docs/TASKS.md](docs/TASKS.md), [docs/PROGRESS.md](docs/PROGRESS.md), [docs/REMEDIATION.md](docs/REMEDIATION.md), [docs/TEST_REPORT.md](docs/TEST_REPORT.md), [docs/FINAL_REPORT.md](docs/FINAL_REPORT.md) và [docs/GIT_SECURITY.md](docs/GIT_SECURITY.md).
- **Quy tắc vận hành**: Không tự ý thay đổi phạm vi/stack, không lưu secret vào Git, mỗi task hoàn thành đều cần bằng chứng kiểm thử thực tế.

## v1.1.0 development ? catalog, membership and R2 (2026-12-10)

Branch `feature/v1.1.0-catalog-membership-r2`. The Vercel deployment still serves the v1.0.1 API. Following explicit owner approval, the Supabase production database was backed up, restored for verification, and reseeded with 5,077 synthetic benchmark rows on 2026-12-10. See the [performance and verification report](docs/PERFORMANCE_REPORT.md#4-kiểm-thử-v110-trên-supabase-production--2026-12-10).

- Four centralized membership tiers; default limits: 30/40/50/60 distinct SKUs, order payment limits 30/40/50/70 million VND, maximum five pending orders. Spending uses completed, collected COD merchandise after merchandise refunds and exchange-credit deduplication. SQL locks and guards enforce limits alongside API checks.
- Migrations `015`–`018` add membership, provenance, durable storage cleanup and grants. Validate new migrations locally or in staging before production use.
- `STORAGE_DRIVER=r2` uses backend-only AWS SDK v3 credentials from `backend/.env.example`. Legacy adapters remain for rollback. No R2 bucket was provisioned, billed, uploaded or cut over in this development pass.
- Catalog collection requires an authorized product feed and image rights; there are currently **0 accepted pilot products**. Never use the legacy seed as the real catalog.

Local catalog pilot (licensed JSON feed plus local image files):

```powershell
node backend/src/db/catalogPipeline.js --feed=C:/ProjectGit/LUCID-DATA-AUDIT/pilot-feed.json --output=C:/ProjectGit/LUCID-DATA-AUDIT
node backend/src/db/storage-cli.js status
node backend/src/db/storage-cli.js cleanup
```

The pilot command creates CSV manifests, duplicate/quarantine reports and `pilot-review.html` outside Git. It refuses more than 50 records. Source/rights/human visual evidence is mandatory; image decoding and dHash do not establish brand/model identity. The current review page explicitly shows the missing-feed blocker. See [deployment](docs/DEPLOYMENT.md), [test evidence](docs/TEST_REPORT.md), [limitations](docs/KNOWN_LIMITATIONS.md) and [release gates](docs/RELEASE_CHECKLIST.md).
