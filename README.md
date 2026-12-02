# LUCID — Website Thương Mại Điện Tử Thời Trang Luxury & Minimalism

Website thương mại điện tử thời trang nam/nữ đa thương hiệu theo mô hình **một cửa hàng, một kho, thanh toán COD (phí ship 30.000 VND)**, tích hợp quản lý kho, 5 loại khuyến mãi, xử lý đơn hàng, đổi trả 7 ngày, đánh giá và báo cáo kinh doanh — xây dựng theo kiến trúc **Modular Monolith**.

- **Frontend**: React 19 + Vite 8 + Tailwind CSS v4 + React Router 7 (JavaScript)
- **Backend**: Node.js + Express 5 + `node-postgres (pg)` (SQL trực tiếp tham số hóa, không dùng ORM)
- **Database**: PostgreSQL 16/17 (36 bảng nghiệp vụ nền + `schema_migrations` + `return_status_history`)
- **Tài liệu nguồn**: [AGENTS.md](AGENTS.md) · [docs/SRS.md](docs/SRS.md) · [docs/PLAN.md](docs/PLAN.md) · [docs/DECISIONS.md](docs/DECISIONS.md) · [docs/ERD.md](docs/ERD.md) · [docs/openapi.yaml](docs/openapi.yaml)

---

## 1. Cấu trúc thư mục dự án

```text
LUCID/
├── frontend/          # React + Vite + Tailwind CSS v4 + React Router
│   └── src/{components,layouts,pages,services,contexts,routes}
├── backend/           # Express 5 Modular Monolith + pg Pool
│   └── src/{config,routes,middlewares,controllers,services,repositories}
├── database/          # SQL thuần: migrations, seed, views, functions, procedures, triggers, indexes, permissions, tests, init
├── docs/              # SRS, PLAN, TASKS, PROGRESS, DECISIONS, RISKS, traceability, use-cases, ACCESS_MATRIX, dfd, state-machines, UI_SPEC, ERD, DATA_DICTIONARY, NORMALIZATION, openapi.yaml
├── scripts/           # Script PowerShell tiện ích kiểm tra môi trường
├── prompts/           # Bộ prompt chuẩn theo từng task T00–T31
├── .agents/skills/    # 4 Workspace Skills review (db, api, ui, release-qa)
├── docker-compose.yml # Tùy chọn chạy PostgreSQL 16 dự phòng bằng Docker Desktop
├── .env.example       # Mẫu biến môi trường gốc (không chứa secret)
└── package.json       # Lệnh quản lý tiện lợi cho toàn dự án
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

### Các lệnh kiểm tra chất lượng (Lint / Build / Test)
```powershell
npm run lint
npm run build
npm test
```

---

## 4. Các cổng phê duyệt & Danh mục nhiệm vụ (`T00–T31`)

- **Cổng phê duyệt**:
  - **Gate 1 (`T00`)**: Duyệt chính sách mở `DEC-09..24` (`DONE`).
  - **Gate 2 (`T02`)**: Duyệt ERD 36+2 bảng & hợp đồng `openapi.yaml` (`DONE`).
  - **Gate 3 (`T17`)**: Nghiệm thu toàn bộ Backend (0 Critical/High).
  - **Gate 4 (`T29`)**: Nghiệm thu E2E/Security/Backup-Restore & duyệt dịch vụ/chi phí Hosting.
  - **Gate 5 (`T30`)**: Xác minh URL HTTPS thật online.
  - **Gate 6 (`T31`)**: Nghiệm thu cuối & bảo vệ đồ án.
- **Theo dõi tiến độ chi tiết**: Xem [docs/TASKS.md](docs/TASKS.md) và [docs/PROGRESS.md](docs/PROGRESS.md).
- **Quy tắc vận hành**: Không tự ý thay đổi phạm vi/stack, không lưu secret vào Git, mỗi task hoàn thành đều cần bằng chứng kiểm thử thực tế.
