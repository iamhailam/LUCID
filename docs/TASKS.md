# TASKS.md — LUCID | Bảng Quản Lý Nhiệm Vụ & Tiêu Chí Nghiệm Thu (`T00–T31`)

> **Ngày lập**: 2026-12-02 | **Cập nhật lần cuối**: 2026-12-02. `T00–T29` và kiểm toán local `T31` đã hoàn tất. `T30` đạt kiểm thử local và đang chờ quyền triển khai cloud (`BLK-01`).
> **Quy ước trạng thái**:
> - `TODO`: Chưa bắt đầu (chờ hoàn tất phụ thuộc và được Project Owner giao task).
> - `IN_PROGRESS`: Đang triển khai.
> - `WAITING_APPROVAL`: Đã hoàn tất sản phẩm của task, đang dừng tại cổng phê duyệt của Project Owner.
> - `BLOCKED`: Thiếu điều kiện tiên quyết hoặc còn lỗi Critical/High chưa xử lý.
> - `DONE`: Đã đạt đủ Acceptance Criteria, kiểm thử PASS có bằng chứng, cập nhật tài liệu và được nghiệm thu.

---

## 1. Bảng tổng hợp 6 Cổng Phê duyệt (Approval Gates)

| Cổng | Vị trí | Nội dung cần xác minh / phê duyệt | Trạng thái |
| --- | --- | --- | --- |
| **Gate 1** | Sau `T00` (trước `T01`) | Phê duyệt bộ chính sách nghiệp vụ đang mở `DEC-09` → `DEC-24` trong [DECISIONS.md](DECISIONS.md). | `DONE` (`2026-12-02`) |
| **Gate 2** | Sau `T02` (trước `T03`) | Phê duyệt ERD 38 bảng, chuẩn hóa 3NF, Data Dictionary, ma trận SQL & hợp đồng `openapi.yaml`. | `DONE` (`2026-12-02`) |
| **Gate 3** | Sau `T17` (trước `T18`) | Nghiệm thu toàn bộ Backend (0 lỗi Critical/High, `24/24` tests, `TC-01..22` + concurrency PASS — [BACKEND_QA.md](BACKEND_QA.md)). | `DONE` (`2026-12-02`) |
| **Gate 4** | Sau `T29` (trước `T30`) | Duyệt Release Candidate (E2E/Security/Performance/Backup-Restore PASS — [E2E_REPORT.md](E2E_REPORT.md), [SECURITY.md](SECURITY.md), [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md)). | `DONE` (`2026-12-02`) |
| **Gate 5** | Sau `T30` (trước `T31`) | Xác minh URL HTTPS thật online và kết quả Smoke Test 5 vai trò. | `BLOCKED` (`BLK-01` — chờ Project Owner đăng nhập Cloud) |
| **Gate 6** | Sau `T31` | Nghiệm thu cuối cùng toàn bộ đồ án, báo cáo và kịch bản bảo vệ ([FINAL_REPORT.md](FINAL_REPORT.md), [TEST_REPORT.md](TEST_REPORT.md), [DEMO_SCRIPT.md](DEMO_SCRIPT.md)). | `DONE` (Local Audit Complete) |

---

## 2. Bảng theo dõi tổng quan (`T00–T31`)

| ID | Nhiệm vụ | Giai đoạn | Phụ thuộc | Cổng duyệt | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| `T00` | Khởi động dự án và lập kế hoạch | P1 · Thiết kế | Không | Gate 1 | `DONE` |
| `T01` | Phân tích hệ thống và thiết kế UX/Use Case | P1 · Thiết kế | `T00` + Gate 1 | — | `DONE` |
| `T02` | ERD vật lý, 3NF, từ điển dữ liệu và hợp đồng API | P1 · Thiết kế | `T01` | Gate 2 | `DONE` |
| `T03` | Khởi tạo repository và môi trường local | P2 · Hạ tầng & DB | `T02` + Gate 2 | — | `DONE` |
| `T04` | Tạo schema PostgreSQL và ràng buộc | P2 · Hạ tầng & DB | `T03` | — | `DONE` |
| `T05` | Dữ liệu mẫu, role DB và truy vấn cơ bản | P2 · Hạ tầng & DB | `T04` | — | `DONE` |
| `T06` | Nền tảng API, middleware, chuẩn lỗi và kiểm thử | P3 · Backend | `T05` | — | `DONE` |
| `T07` | Đăng ký, đăng nhập, JWT và RBAC | P3 · Backend | `T06` | — | `DONE` |
| `T08` | Catalog sản phẩm và hình ảnh | P3 · Backend | `T07` | — | `DONE` |
| `T09` | Nhà cung cấp, nhập kho và giá vốn | P3 · Backend | `T08` | — | `DONE` |
| `T10` | Xuất kho, kiểm kê, tồn và cảnh báo | P3 · Backend | `T09` | — | `DONE` |
| `T11` | Quản lý khuyến mãi và voucher | P3 · Backend | `T10` | — | `DONE` |
| `T12` | Pricing engine, giỏ hàng và checkout preview | P3 · Backend | `T11` | — | `DONE` |
| `T13` | Tạo đơn COD và giữ tồn trong transaction | P3 · Backend | `T12` | — | `DONE` |
| `T14` | Vòng đời đơn, xuất hàng, thu COD và hủy | P3 · Backend | `T13` | — | `DONE` |
| `T15` | Đổi trả, hoàn tiền, đơn thay thế và đánh giá | P3 · Backend | `T14` | — | `DONE` |
| `T16` | Views, Functions, Procedures, Triggers và báo cáo | P3 · Backend | `T15` | — | `DONE` |
| `T17` | Kiểm thử và rà soát toàn bộ Backend | P3 · Backend | `T16` | Gate 3 | `DONE` |
| `T18` | Frontend foundation và Design System LUCID | P4 · Frontend | `T17` + Gate 3 | — | `DONE` |
| `T19` | Storefront: trang chủ, catalog và chi tiết | P4 · Frontend | `T18` | — | `DONE` |
| `T20` | Storefront: tài khoản, địa chỉ và yêu thích | P4 · Frontend | `T19` | — | `DONE` |
| `T21` | Storefront: giỏ, checkout và đặt hàng | P4 · Frontend | `T20` | — | `DONE` |
| `T22` | Storefront: theo dõi đơn, đổi trả và review | P4 · Frontend | `T21` | — | `DONE` |
| `T23` | Admin shell, tài khoản và catalog | P4 · Frontend | `T22` | — | `DONE` |
| `T24` | Admin: nhà cung cấp và quản lý kho | P4 · Frontend | `T23` | — | `DONE` |
| `T25` | Admin: khuyến mãi và voucher | P4 · Frontend | `T24` | — | `DONE` |
| `T26` | Admin: xử lý đơn và đổi trả | P4 · Frontend | `T25` | — | `DONE` |
| `T27` | Dashboard và toàn bộ báo cáo | P4 · Frontend | `T26` | — | `DONE` |
| `T28` | Kiểm thử E2E và hoàn thiện UI/UX | P5 · QA & Deploy | `T27` | — | `DONE` |
| `T29` | Security, performance, backup và release candidate | P5 · QA & Deploy | `T28` | Gate 4 | `DONE` |
| `T30` | Triển khai online và smoke test | P5 · QA & Deploy | `T29` + Gate 4 | Gate 5 | `BLOCKED` (`BLK-01`) |
| `T31` | Nghiệm thu cuối, tài liệu và bảo vệ đồ án | P5 · QA & Deploy | `T29` | Gate 6 | `DONE` |

---

## 3. Chi tiết Subtask & Tiêu chí Nghiệm thu từng Task

### Giai đoạn 1 — Phân tích & Thiết kế (`T00–T02`, chỉ lập tài liệu)

#### `T00` — Khởi động dự án và lập kế hoạch (`DONE`)
- **Phụ thuộc**: Không.
- **Subtasks**:
  - [x] `T00.1`: Đọc `AGENTS.md`, `SRS.md`, `README.md`, `prompts/T00–T31.md`; kiểm tra công cụ local (Node, npm, Git, PostgreSQL/psql/pgAdmin, Docker) và phiên bản thư viện ổn định.
  - [x] `T00.2`: Phân tích mục tiêu, phạm vi, 8 FR, 10 NFR, 5 vai trò, 53 BR, 36 bảng nền, 34 nhóm màn hình, phụ thuộc module, rủi ro và chính sách còn mở.
  - [x] `T00.3`: Tạo `docs/PLAN.md`, `docs/TASKS.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/RISKS.md`, `docs/traceability.md`; chưa viết code ứng dụng.
- **Tiêu chí nghiệm thu**:
  - [x] Có kế hoạch tổng thể (`PLAN.md`) có WBS/subtasks và biểu đồ phụ thuộc `T00–T31`.
  - [x] Có bảng nhiệm vụ (`TASKS.md`) kèm phụ thuộc, trạng thái, tiêu chí nghiệm thu.
  - [x] Có ma trận truy vết (`traceability.md`) bao phủ `8 FR`, `53 BR`, `10 NFR`, `TC-01..18+`.
  - [x] Có sổ quyết định (`DECISIONS.md`) kèm mặc định rõ ràng cho mọi chính sách đang mở và sổ rủi ro (`RISKS.md`).
  - [x] Có hướng dẫn cài đặt môi trường Windows cho người mới; dừng tại **Gate 1** chờ Project Owner duyệt chính sách.

#### `T01` — Phân tích hệ thống và thiết kế UX/Use Case (`DONE`)
- **Phụ thuộc**: `T00` + **Gate 1** (đã duyệt `DEC-09..24` ngày `2026-12-02`).
- **Đầu ra**: `docs/use-cases.md`, `docs/dfd.md`, `docs/state-machines.md`, `docs/UI_SPEC.md`, `docs/ACCESS_MATRIX.md`.
- **Subtasks**:
  - [x] `T01.1`: Đặc tả 28 Use Case (`UC-01..28`) cho 6 actor + Ma trận phân quyền 5 vai trò/ownership/3 DB roles (`ACCESS_MATRIX.md`).
  - [x] `T01.2`: DFD mức 0 & mức 1 cho luồng Kho–KM–Đơn–Đổi trả–Báo cáo (`dfd.md`) + 6 máy trạng thái & phối hợp `ORDER_STAFF`/`WAREHOUSE_STAFF` (`state-machines.md`).
  - [x] `T01.3`: Design System LUCID (`#111111`/`#F6F4EF`/`#FFFFFF`/`#B49B72`/`#858585` + WCAG AA), Sitemap 17+17 nhóm màn hình (`SF-01..17`, `AD-01..17`) và Wireframe điều hướng (`UI_SPEC.md`).
- **Tiêu chí nghiệm thu**:
  - [x] Mọi luồng SRS có actor, transition, quyền, ngoại lệ và màn hình tương ứng; không có mâu thuẫn với quy tắc kho/COD và `DECISIONS.md`; toàn bộ 15 sơ đồ Mermaid đúng cú pháp và render được.

#### `T02` — ERD vật lý, 3NF, từ điển dữ liệu và hợp đồng API (`DONE`)
- **Phụ thuộc**: `T01` (`DONE`).
- **Đầu ra**: `docs/ERD.md`, `docs/DATA_DICTIONARY.md`, `docs/NORMALIZATION.md`, `docs/openapi.yaml`.
- **Subtasks**:
  - [x] `T02.1`: Thiết kế ERD vật lý 36 bảng nền (5 sơ đồ Mermaid `erDiagram`) + đề xuất 2 bảng bổ sung có giải trình (`#37 schema_migrations`, `#38 return_status_history`) & chứng minh 1NF→2NF→3NF + 8 ngoại lệ snapshot (`NORMALIZATION.md`).
  - [x] `T02.2`: Từ điển dữ liệu đầy đủ cột/kiểu/PK/FK/ON DELETE/UNIQUE/Partial UNIQUE/CHECK (`DATA_DICTIONARY.md`), chiến lược Index, thứ tự khóa chống deadlock và ma trận trách nhiệm 10 Views / 8 Functions / 8 Procedures / 6 nhóm Triggers / Backend Service chống double write (`ERD.md`).
  - [x] `T02.3`: Hợp đồng REST API OpenAPI 3.0.3 (`docs/openapi.yaml` — 84 paths, 106 operations, 33 components, 205 `$ref` hợp lệ, chuẩn lỗi/pagination/`BIGINT` string/VND/RBAC/ownership/Idempotency-Key).
- **Tiêu chí nghiệm thu**:
  - [x] ERD/DDL plan khớp mọi nghiệp vụ, giữ trọn 36 bảng nền SRS (+ 2 bảng đề xuất minh bạch trình duyệt); 3NF và denormalization có giải thích đầy đủ; hợp đồng `openapi.yaml` đã kiểm tra cấu trúc & 0 lỗi `$ref`.
  - [x] **Gate 2**: Project Owner đã phê duyệt (`2026-12-02`, giữ cả `#37 schema_migrations` và `#38 return_status_history`).

---

### Giai đoạn 2 — Khởi tạo Repository & Cơ sở dữ liệu (`T03–T05`)

#### `T03` — Khởi tạo repository và môi trường local (`DONE`)
- **Phụ thuộc**: `T02` + **Gate 2** (`DONE`).
- **Tiêu chí nghiệm thu**:
  - [x] `npm install`, `npm run lint`, `npm run build`, `npm test` PASS (0 lỗi, 0 vulnerabilities).
  - [x] Khởi chạy PostgreSQL 16.16 chính thức (EnterpriseDB) cục bộ, tạo `lucid_dev` & `lucid_test`; `GET /api/v1/health` = `200 OK` và `GET /api/v1/ready` = `200 OK` trên kết nối PostgreSQL thật (dùng role `lucid_app`).
  - [x] `README.md` và `scripts/pg-local.ps1` hỗ trợ chạy Windows PowerShell.

#### `T04` — Tạo schema PostgreSQL và ràng buộc (`DONE`)
- **Phụ thuộc**: `T03` (`DONE`).
- **Tiêu chí nghiệm thu**:
  - [x] 5 migration SQL (`001`–`005`) tạo đủ **38 bảng** (36 bảng nghiệp vụ nền + `schema_migrations` + `return_status_history`), 24 index, 19 triggers `trg_update_timestamp`, chạy idempotent trên cả `lucid_test` & `lucid_dev`.
  - [x] `backend/tests/schema.test.js` PASS (3/3): duplicate email/SKU/triple/active cart, generated `quantity_available`, `reserved <= on_hand`, FK `ON DELETE RESTRICT` và `ROLLBACK`.

#### `T05` — Dữ liệu mẫu, role DB và truy vấn cơ bản (`DONE`)
- **Phụ thuộc**: `T04` (`DONE`).
- **Tiêu chí nghiệm thu**:
  - [x] `backend/src/db/seed.js` chạy idempotent tạo đủ 5 roles, 9 danh mục, 6 thương hiệu, 8 màu, 15 size, 24 sản phẩm, 118 SKU kèm 1–1 `inventory` (`on_hand=0`, không fake audit), 4 NCC, 6 tài khoản demo 5 vai trò băm `bcrypt` từ env cục bộ.
  - [x] 3 DB roles (`lucid_owner`, `lucid_app`, `lucid_report_reader`) với `GRANT`/`REVOKE` tối thiểu; `backend/tests/seed_and_roles.test.js` PASS (3/3).

---

### Giai đoạn 3 — Backend Modular Monolith (`T06–T17`)

#### `T06` — Nền tảng API, middleware, chuẩn lỗi và kiểm thử (`TODO`)
- **Phụ thuộc**: `T05`.
- **Subtasks**: `T06.1` Tách `app` factory khỏi `server`, cấu trúc 5 tầng & `withTransaction(client)`; `T06.2` Helmet, CORS allowlist, rate limit, Pino redact logger, Zod validation, chuẩn error/pagination/BIGINT string/decimal; `T06.3` Vitest + Supertest chạy với `lucid_test`.
- **Tiêu chí nghiệm thu**: Test tự động PASS cho `/health`, malformed JSON, invalid input, error mapping và transaction rollback (dữ liệu DB không thay đổi sau rollback); không lộ secret/stack trace.

#### `T07` — Đăng ký, đăng nhập, JWT và RBAC (`TODO`)
- **Phụ thuộc**: `T06`.
- **Subtasks**: `T07.1` Register/Login/Refresh/Logout/Me/Change-password (`bcrypt`, JWT + HttpOnly Cookie + CSRF + `token_version`, rate limit, email chuẩn hóa); `T07.2` Middleware `authenticate`/`requireRoles`/`requireOwnership` + CRUD nhân viên/vai trò/khóa tài khoản; `T07.3` Test 5 roles, 401/403, IDOR, chống leo thang quyền.
- **Tiêu chí nghiệm thu**: Đủ 5 vai trò; đăng ký public không thể tự gán quyền staff/admin; tài khoản bị khóa lập tức bị từ chối; `password_hash` không bao giờ trả về API; toàn bộ test DB thật PASS.

#### `T08` — Catalog sản phẩm và hình ảnh (`TODO`)
- **Phụ thuộc**: `T07`.
- **Subtasks**: `T08.1` Admin CRUD danh mục, thương hiệu, màu, size (S–XL, 36–45, One Size), sản phẩm, biến thể (tạo kèm `inventory` trong transaction, chặn xóa vật lý có giao dịch); `T08.2` `StorageAdapter` upload ảnh (kiểm MIME thực, max 5MB, tên UUID); `T08.3` Public `/products` (search/filter/sort/pagination) & `/products/:slug`.
- **Tiêu chí nghiệm thu**: Public chỉ trả sản phẩm/biến thể `ACTIVE`, không lộ giá vốn; test role, duplicate SKU/(product,color,size), upload file sai định dạng bị từ chối, filter/pagination PASS.

#### `T09` — Nhà cung cấp, nhập kho và giá vốn (`TODO`)
- **Phụ thuộc**: `T08`.
- **Subtasks**: `T09.1` CRUD nhà cung cấp & phiếu nhập `DRAFT`; `T09.2` `fn_calculate_average_cost`, `sp_receive_stock`, chốt `POSTED` (khóa SKU tăng dần, chống post lặp, bất biến sau post, ghi `stock_movements`); `T09.3` Tồn đầu kỳ dữ liệu demo qua phiếu nhập thật + test concurrent receipt.
- **Tiêu chí nghiệm thu**: Test đúng công thức `100×150.000 + 50×180.000 = 160.000`, lỗi 1 dòng rollback toàn phiếu, post lặp không cộng 2 lần, phiếu `POSTED` không sửa/xóa được, quyền `WAREHOUSE_STAFF`/`ADMIN` đúng.

#### `T10` — Xuất kho, kiểm kê, tồn và cảnh báo (`TODO`)
- **Phụ thuộc**: `T09`.
- **Subtasks**: `T10.1` Phiếu xuất ngoài đơn + `sp_issue_stock` (chỉ trừ `available`, giữ nguyên `reserved`, snapshot giá vốn); `T10.2` Kiểm kê `stock_checks` + `sp_adjust_inventory` (chống stale count, cấm `on_hand < reserved`); `T10.3` API tồn kho, lịch sử `stock_movements`, ngưỡng cảnh báo, views `vw_inventory_summary` & `vw_low_stock`.
- **Tiêu chí nghiệm thu**: Xuất ngoài đơn không xâm phạm `reserved`; kiểm kê từ chối nếu tồn thay đổi hoặc dưới `reserved`; post lặp không trừ hai lần; audit đầy đủ.

#### `T11` — Quản lý khuyến mãi và voucher (`TODO`)
- **Phụ thuộc**: `T10`.
- **Subtasks**: `T11.1` Admin CRUD 5 loại KM (`PERCENTAGE`, `FLASH_SALE`, `BUY_X_GET_Y`, `VOUCHER`, `FREE_SHIPPING`), scope SKU, quota Flash Sale, quà tặng, mã voucher; `T11.2` Validation theo type (`start_at < end_at`, trùng code, chặn xóa khi đã có usage); `T11.3` Test RBAC (`PROMOTION_STAFF`/`ADMIN`) và cấu hình DB thật.
- **Tiêu chí nghiệm thu**: Cấu hình đủ 5 loại từ DB; từ chối điều kiện/thời gian sai hoặc trùng mã voucher; chương trình đã có usage lịch sử không bị xóa vật lý.

#### `T12` — Pricing engine, giỏ hàng và checkout preview (`TODO`)
- **Phụ thuộc**: `T11`.
- **Subtasks**: `T12.1` API địa chỉ, wishlist, giỏ hàng (1 active cart/user); `T12.2` SQL functions (`fn_get_available_stock`, `fn_validate_voucher`, `fn_calculate_discount`, `fn_calculate_order_total`) + Pricing Engine (`decimal.js`, `DEC-09..13`); `T12.3` `POST /checkout/preview` (không giữ tồn/quota) + test case chuẩn `1.000.000 − 200.000 − 80.000 + 30.000 − 30.000 = 720.000 đ`.
- **Tiêu chí nghiệm thu**: Giỏ cách ly theo user; preview tính đúng 5 loại KM, phân bổ voucher chính xác 0 đ sai lệch, xử lý đúng hết hạn/hết quà/không đủ ngưỡng; bỏ qua mọi giá/tổng tiền do client gửi.

#### `T13` — Tạo đơn COD và giữ tồn trong transaction (`TODO`)
- **Phụ thuộc**: `T12`.
- **Subtasks**: `T13.1` `sp_create_order` & `POST /orders` (tính lại trong transaction, khóa SKU + quà + quota tăng dần, giữ `reserved`, tạo snapshot, payment COD chưa thu, usages, history, xóa giỏ); `T13.2` `idempotency_key` & xử lý lệch giá preview (`409`); `T13.3` Test concurrency thực tế + injected failure rollback.
- **Tiêu chí nghiệm thu**: 2 khách mua 4 khi tồn 5 chỉ 1 người thắng (`TC-05`); tranh chấp lượt voucher/Flash Sale cuối hoặc quà cuối chỉ 1 giao dịch hợp lệ thành công; retry cùng `idempotency_key` không nhân đôi đơn; lỗi giữa chừng rollback 100% (`TC-16`).

#### `T14` — Vòng đời đơn, xuất hàng, thu COD và hủy (`TODO`)
- **Phụ thuộc**: `T13`.
- **Subtasks**: `T14.1` API danh sách/chi tiết đơn theo ownership + trigger validate transition & ghi `order_status_history`; `T14.2` Xuất kho liên kết đơn (giảm đồng thời `on_hand` & `reserved`, snapshot `unit_cost`) + `sp_confirm_delivery` (giao hàng, `DELIVERY_FAILED`, giao lại ≤ 3 lần, thu COD idempotent, `COMPLETED`); `T14.3` `sp_cancel_order` (trước `PACKING`, tại `PACKING` trước xuất, sau đối soát kho `DELIVERY_FAILED`).
- **Tiêu chí nghiệm thu**: Mọi transition hợp lệ/sai được kiểm thử; hủy lặp, xuất lặp (`TC-07`), thu COD lặp không gây biến động lần 2; `DELIVERY_FAILED` không tự cộng kho trước khi đối soát; `unit_cost` snapshot chính xác.

#### `T15` — Đổi trả, hoàn tiền, đơn thay thế và đánh giá (`TODO`)
- **Phụ thuộc**: `T14`.
- **Subtasks**: `T15.1` `fn_check_return_eligibility`, `fn_calculate_refund`, `sp_process_return`, `sp_process_refund`, `trg_validate_return`; API trả hàng trong 7 ngày, khóa chống vượt SL/tiền; `T15.2` Kho nhận/kiểm tra (`GOOD`/`DEFECTIVE_STORE`/`DAMAGED_BY_CUSTOMER`), restock theo giá vốn gốc, thu hồi/khấu trừ quà, hoàn ship có điều kiện, tạo đơn thay thế không double count; `T15.3` `fn_check_review_eligibility`, `trg_validate_review`, API review 1–5 sao (tạo/sửa/Admin ẩn).
- **Tiêu chí nghiệm thu**: Pass `TC-12` (quá 7 ngày bị chặn), `TC-13` (hàng lỗi không tăng tồn), `TC-14` (chưa nhận không review), partial nhiều yêu cầu, refund không vượt COD/không đúp, đổi thiếu tồn bị chặn, review unique & ownership đúng.

#### `T16` — Views, Functions, Procedures, Triggers và báo cáo (`TODO`)
- **Phụ thuộc**: `T15`.
- **Subtasks**: `T16.1` Đối chiếu hoàn đủ 10 Views, 8 Functions, 8 Procedures, 6 nhóm Triggers không trùng lặp; `T16.2` Index có kiểm chứng `EXPLAIN ANALYZE` + `GRANT` least privilege; `T16.3` 7 API báo cáo `/api/v1/admin/reports/*` theo `DEC-19` + đối chiếu fixture tính tay.
- **Tiêu chí nghiệm thu**: 100% đối tượng SQL chạy được và có test; số liệu 7 báo cáo khớp chính xác fixture tính tay; không double count; pass `TC-17` (nhập giá vốn mới không đổi lợi nhuận đơn cũ) & `TC-18` (hoàn một phần cập nhật đúng).

#### `T17` — Kiểm thử và rà soát toàn bộ Backend (`TODO`)
- **Phụ thuộc**: `T16`.
- **Đầu ra**: `docs/BACKEND_QA.md`.
- **Subtasks**: `T17.1` Fresh migration + seed + chạy toàn bộ SQL/API tests trên `lucid_test`, đối chiếu `openapi.yaml`; `T17.2` Audit `TC-01..18`, RBAC/IDOR, SQLi, rate limit, concurrency, idempotency, DB roles; `T17.3` Lập báo cáo QA và sửa hết lỗi Critical/High.
- **Tiêu chí nghiệm thu**: **Gate 3** — 0 lỗi Critical/High, toàn bộ test core PASS có bằng chứng; nếu còn lỗi chặn, đánh dấu `BLOCKED`, không chuyển sang Frontend.

---

### Giai đoạn 4 — Frontend Storefront & Admin (`T18–T27`)

#### `T18` — Frontend foundation và Design System LUCID (`TODO`)
- **Phụ thuộc**: `T17` + **Gate 3**.
- **Subtasks**: `T18.1` Router, Layouts Storefront/Admin, API client (Cookie/CSRF/refresh), AuthContext, ProtectedRoute; `T18.2` Design Tokens LUCID (`#111111`, `#F6F4EF`, `#FFFFFF`, `#B49B72`, serif + Inter) & UI components tái sử dụng; `T18.3` Kiểm responsive 375/768/1440, keyboard focus và gọi `/health` thật.
- **Tiêu chí nghiệm thu**: `npm run build` PASS; component có đủ loading/empty/error/success, label & keyboard focus; gọi API thật thành công; không dùng tài sản Gucci.

#### `T19` — Storefront: trang chủ, catalog và chi tiết (`TODO`)
- **Phụ thuộc**: `T18`.
- **Subtasks**: `T19.1` Trang chủ, Nam/Nữ, Danh mục, Thương hiệu, Flash Sale; `T19.2` Tìm kiếm, lọc, sắp xếp, phân trang qua API thật; `T19.3` Chi tiết sản phẩm (ảnh lazy-load, chọn màu/size đổi SKU/giá/tồn, xem đánh giá).
- **Tiêu chí nghiệm thu**: 100% dữ liệu từ API thật; chọn biến thể cập nhật giá/tồn đúng; không tràn ngang 375/768/1440; 0 console error.

#### `T20` — Storefront: tài khoản, địa chỉ và yêu thích (`TODO`)
- **Phụ thuộc**: `T19`.
- **Subtasks**: `T20.1` Đăng nhập, đăng ký, đăng xuất, auth redirect giữ `intended path`; `T20.2` Hồ sơ, đổi mật khẩu, CRUD địa chỉ; `T20.3` Wishlist đồng bộ DB + xử lý 401/403 rõ ràng.
- **Tiêu chí nghiệm thu**: Toàn bộ thay đổi lưu vào PostgreSQL; refresh trình duyệt giữ phiên hợp lệ đúng chiến lược `DEC-20`; người dùng không xem được dữ liệu người khác.

#### `T21` — Storefront: giỏ, checkout và đặt hàng (`TODO`)
- **Phụ thuộc**: `T20`.
- **Subtasks**: `T21.1` Giỏ hàng (cập nhật/xóa, kiểm tra tồn); `T21.2` Checkout (địa chỉ, voucher, breakdown preview server, báo khi giá/tồn/quà đổi); `T21.3` Đặt đơn COD có submit lock + `idempotency_key` & trang thành công lấy dữ liệu đơn thật.
- **Tiêu chí nghiệm thu**: E2E trình duyệt `SP → giỏ → voucher → COD → order DB` PASS; thiếu tồn hiển thị lỗi tiếng Việt rõ; double click không tạo 2 đơn.

#### `T22` — Storefront: theo dõi đơn, đổi trả và review (`TODO`)
- **Phụ thuộc**: `T21`.
- **Subtasks**: `T22.1` Lịch sử/chi tiết đơn (snapshot), timeline trạng thái, hủy đơn hợp lệ; `T22.2` Form đổi/trả (chọn dòng/SL/lý do) & theo dõi hoàn tiền; `T22.3` Viết/sửa đánh giá 1–5 sao khi đủ điều kiện.
- **Tiêu chí nghiệm thu**: Thao tác lưu API thật; khách không truy cập được đơn người khác; kiểm thử trình duyệt hủy hợp lệ/không hợp lệ, đổi trả quá 7 ngày, đánh giá chưa nhận hàng bị từ chối rõ ràng.

#### `T23` — Admin shell, tài khoản và catalog (`TODO`)
- **Phụ thuộc**: `T22`.
- **Subtasks**: `T23.1` Admin Shell/Sidebar theo 5 vai trò + route guard; `T23.2` CRUD danh mục, thương hiệu, sản phẩm, SKU, ảnh; `T23.3` Quản lý khách hàng, nhân viên, vai trò, khóa/mở khóa, ẩn đánh giá.
- **Tiêu chí nghiệm thu**: 5 vai trò đăng nhập thấy đúng menu được phép; API vẫn chặn vượt quyền; CRUD sản phẩm/SKU/ảnh phản ánh ngay trên storefront.

#### `T24` — Admin: nhà cung cấp và quản lý kho (`TODO`)
- **Phụ thuộc**: `T23`.
- **Subtasks**: `T24.1` Nhà cung cấp, bảng tồn kho (`on_hand`/`reserved`/`available`/`average_cost`), ngưỡng cảnh báo & lọc tồn thấp; `T24.2` Phiếu nhập & phiếu xuất (`DRAFT → POSTED` có modal xác nhận); `T24.3` Kiểm kê/điều chỉnh tồn & lịch sử `stock_movements`.
- **Tiêu chí nghiệm thu**: E2E nhập kho → cập nhật giá vốn → xuất → kiểm kê → low stock chạy DB thật; phiếu `POSTED` không cho chỉnh sửa; lỗi stale count hiển thị rõ; định dạng VND chuẩn.

#### `T25` — Admin: khuyến mãi và voucher (`TODO`)
- **Phụ thuộc**: `T24`.
- **Subtasks**: `T25.1` Form động cho 5 loại KM, chọn SKU/quà, thời hạn múi giờ VN, min/max/limit/priority, hiển thị quy tắc kết hợp đã duyệt; `T25.2` Quản lý Voucher, bật/tắt & xem thống kê usage thật.
- **Tiêu chí nghiệm thu**: Tạo/sửa được cả 5 loại; chương trình mới áp dụng ngay tại checkout thật; không sửa/xóa lịch sử usages; quyền `PROMOTION_STAFF`/`ADMIN` đúng.

#### `T26` — Admin: xử lý đơn và đổi trả (`TODO`)
- **Phụ thuộc**: `T25`.
- **Subtasks**: `T26.1` Bảng đơn, lọc trạng thái, chi tiết snapshot & history, nút thao tác tách đúng quyền `ORDER_STAFF` vs `WAREHOUSE_STAFF` (xác nhận, đóng gói, xuất kho, giao, giao thất bại, thu COD, hủy); `T26.2` Duyệt/từ chối đổi trả, kho nhận/kiểm tra `condition`, hoàn tiền mô phỏng, tạo đơn thay thế.
- **Tiêu chí nghiệm thu**: Browser E2E `ORDER_STAFF` + `WAREHOUSE_STAFF` phối hợp trọn vòng đời đơn & đổi trả; hàng và tiền DB khớp tuyệt đối; không hiển thị nút sai transition hoặc sai quyền.

#### `T27` — Dashboard và toàn bộ báo cáo (`TODO`)
- **Phụ thuộc**: `T26`.
- **Subtasks**: `T27.1` Dashboard KPI thật + biểu đồ Recharts (doanh thu, lợi nhuận gộp, trạng thái đơn); `T27.2` 7 báo cáo chi tiết (lọc ngày/tháng/năm `Asia/Ho_Chi_Minh`, tách doanh thu hàng hóa/ship/refund/COGS, phân quyền theo vai trò).
- **Tiêu chí nghiệm thu**: Số liệu trên UI khớp 100% với SQL fixture; không hardcode KPI; biểu đồ và bảng responsive sạch; phân quyền xem báo cáo đúng.

---

### Giai đoạn 5 — E2E QA, Bảo mật, Triển khai & Bảo vệ (`T28–T31`)

#### `T28` — Kiểm thử E2E và hoàn thiện UI/UX (`TODO`)
- **Phụ thuộc**: `T27`.
- **Đầu ra**: `docs/E2E_REPORT.md` + screenshots/walkthrough.
- **Subtasks**: `T28.1` Playwright/Browser E2E full-flow 5 vai trò trên DB test seeded; `T28.2` Audit viewport (375/768/1440), keyboard, contrast, hình ảnh, console/network errors, đối chiếu đủ 18 case SRS + concurrency; `T28.3` Sửa lỗi trong phạm vi và lập báo cáo.
- **Tiêu chí nghiệm thu**: 0 lỗi Critical/High; E2E core PASS có bằng chứng; `build`/`lint` sạch; ghi rõ mọi hạn chế/test chưa chạy nếu có.

#### `T29` — Security, performance, backup và release candidate (`TODO`)
- **Phụ thuộc**: `T28`.
- **Đầu ra**: `docs/SECURITY.md`, `docs/RELEASE_CHECKLIST.md`.
- **Subtasks**: `T29.1` Audit OWASP (JWT/CORS/CSRF/Headers/SQLi/XSS/Upload/IDOR/DB role), `npm audit`, secret scan; `T29.2` Benchmark API phổ biến (< 2s) + `EXPLAIN ANALYZE` trên DB test; `T29.3` Thử `pg_dump` backup & `pg_restore` sang DB test mới, kiểm migration reproducible.
- **Tiêu chí nghiệm thu**: 0 secret rò rỉ, 0 lỗi bảo mật Critical/High; backup & restore đã kiểm chứng thực tế; có số đo hiệu năng thật (< 2s); dừng tại **Gate 4**.

#### `T30` — Triển khai online và smoke test (`BLOCKED` — `BLK-01`)
- **Phụ thuộc**: `T29` + **Gate 4** (Project Owner duyệt dịch vụ/chi phí).
- **Subtasks**: `T30.1` Kiểm lại docs & giá hiện tại của Vercel/Render/Neon/Cloudinary, xin xác nhận; `T30.2` Cấu hình deploy, danh sách env không secret, SSL DB, CORS/Cookie HTTPS, migration + seed demo an toàn, Cloudinary persistent upload; `T30.3` Smoke test trên URL HTTPS thật cho 5 vai trò & checkout.
- **Bằng chứng**. Đã xác minh local 9 migration, seed demo, TLS, phiên 5 vai trò và giao dịch COD qua HTTPS. Project Owner đã duyệt gói demo và commit `477bae4` đã lên GitHub. Còn xác thực cloud, hoàn tất kiểm tra Cloudinary và chạy Gate 5 trên URL thật. [Kiểm thử](TEST_REPORT.md#3-kiểm-thử-chuẩn-bị-triển-khai-t30) · [Triển khai](DEPLOYMENT.md) · [BLK-01](BLOCKERS.md)
- **Hồi quy Vercel Import**. Đã sửa cách khai báo rewrite và xác minh đọc tĩnh cùng thứ tự định tuyến khi build. [Bằng chứng](TEST_REPORT.md#kiểm-tra-hồi-quy-vercel-import)
- **Tiêu chí nghiệm thu**: **Gate 5** — URL HTTPS thật hoạt động với FE/BE/DB thật và dữ liệu demo có bằng chứng smoke test; không công khai credential admin; nếu thiếu tài khoản/quyền báo `BLOCKED` kèm checklist thao tác (không bịa URL).

#### `T31` — Nghiệm thu cuối, tài liệu và bảo vệ đồ án (`DONE` — kiểm toán local)
- **Phụ thuộc**: `T30` + **Gate 5**.
- **Đầu ra**: `docs/FINAL_REPORT.md`, `docs/DEMO_SCRIPT.md`, `docs/KNOWN_LIMITATIONS.md`, cập nhật `README.md`.
- **Subtasks**: `T31.1` Đối chiếu toàn diện SRS, `traceability.md`, 36 bảng & ERD/3NF/Data Dictionary khớp code thực, OpenAPI, SQL nâng cao; `T31.2` Soạn báo cáo tổng kết, kịch bản demo trực tiếp (nhập kho → checkout có KM → xuất → COD → đổi trả → báo cáo + concurrency) & danh mục hạn chế; `T31.3` Review độc lập và chốt **Gate 6**.
- **Tiêu chí nghiệm thu**: 100% chức năng trong phạm vi có bằng chứng xác minh (hoặc ghi trung thực nếu thiếu); website online xác minh được; bàn giao hoàn chỉnh cho buổi bảo vệ đồ án.
