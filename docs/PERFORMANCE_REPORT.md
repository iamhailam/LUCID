# LUCID — Báo Cáo Kiểm Thử Hiệu Năng & `EXPLAIN ANALYZE` (`T39.1`)

- **Ngày thực hiện**: `2026-12-03`
- **Môi trường kiểm thử**: Local Windows + Node.js `v26.13.0` + PostgreSQL `16.16` cục bộ trên database kiểm thử tách biệt **`lucid_test`** (`DB_POOL_MAX = 10`, Express 5 chạy in-process trên `127.0.0.1`).
- **Quy mô dữ liệu test**: `121` sản phẩm, `765` biến thể SKU, `16` thương hiệu, `9` danh mục, nhiều đơn hàng/phiếu kho/khuyến mãi phát sinh từ bộ kiểm thử tích hợp.
- **Lưu ý phạm vi**: Tuyệt đối **không** chạy load test vào hệ thống production công khai. Kết quả dưới đây phản ánh hiệu năng cục bộ (không bao gồm độ trễ mạng Internet hay cold-start của Vercel Serverless Functions / giới hạn kết nối của gói Supabase Free).

---

## 1. Kết quả Load Test 8 Kịch bản Đồng thời (Tổng `818` Requests)

| # | Kịch bản kiểm thử | VUs (Đồng thời) | Tổng req | Thông lượng (req/s) | Avg (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Lỗi 5xx | Kết quả HTTP |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| 1 | Xem catalog (`GET /products?limit=24`) | 15 | 150 | 516.1 | 28.58 | 21.54 | 108.95 | 139.04 | 0.00% | `150 × 200` |
| 2 | Tìm kiếm (`GET /products?search=áo thun`) | 15 | 150 | 689.0 | 21.15 | 20.65 | 27.65 | 29.37 | 0.00% | `150 × 200` |
| 3 | Chi tiết sản phẩm (`GET /products/:slug`) | 15 | 150 | 636.7 | 23.00 | 21.91 | 30.13 | 37.24 | 0.00% | `150 × 200` |
| 4 | Xem giỏ hàng (`GET /cart`) | 10 | 100 | 886.3 | 11.00 | 10.03 | 22.89 | 25.95 | 0.00% | `100 × 200` |
| 5 | Checkout preview (`POST /checkout/preview`) | 10 | 100 | 488.1 | 20.09 | 19.65 | 26.90 | 29.80 | 0.00% | `100 × 200` |
| 6 | **Đặt hàng đồng thời** (`8` khách tranh `3` tồn cuối) | 8 | 8 | 76.2 | 73.37 | 65.99 | 103.96 | 103.96 | 0.00% | **`3 × 201`, `5 × 409`** |
| 7 | Báo cáo doanh thu (`GET /admin/reports/revenue`) | 10 | 80 | 986.6 | 9.92 | 8.79 | 20.60 | 26.67 | 0.00% | `80 × 200` |
| 8 | Báo cáo tồn kho (`GET /admin/reports/inventory`) | 10 | 80 | 253.3 | 38.02 | 37.95 | 45.94 | 51.00 | 0.00% | `80 × 200` |

- **Trạng thái Database Connection Pool**: `totalCount = 10`, `idleCount = 10`, `waitingCount = 0` sau toàn bộ 8 kịch bản (không xảy ra rò rỉ kết nối hay cạn pool).
- **Kiểm chứng tồn kho sau kịch bản tranh chấp #6**: `quantity_on_hand = 3`, `quantity_reserved = 3`, `quantity_available = 0` — đúng `3` đơn thắng (`201`) và `5` đơn bị từ chối sạch (`409`), **0 oversell**.

---

## 2. Phân tích Kế hoạch Truy vấn (`EXPLAIN ANALYZE` trên `lucid_test`)

| Truy vấn cốt lõi | Planning Time | Execution Time | Top Plan Node | Nhận xét |
| --- | :---: | :---: | --- | --- |
| Danh sách sản phẩm công khai (`LIMIT 24`) | `0.316 ms` | **`0.096 ms`** | `Limit` | Đáp ứng tức thời |
| Tìm kiếm sản phẩm theo từ khóa (`LIMIT 24`) | `0.150 ms` | **`0.258 ms`** | `Limit` | Nhanh trên tập 121 SP; khi >100k SP nên cân nhắc `pg_trgm` GIN index |
| View báo cáo doanh thu ngày (`vw_daily_revenue`) | `0.797 ms` | **`0.429 ms`** | `Merge Join` | Tách CTE chống double-count, thực thi <1 ms |
| View tổng hợp tồn kho (`vw_inventory_summary`, `LIMIT 50`) | `3.876 ms` | **`0.317 ms`** | `Limit` | Phản hồi nhanh cho màn hình kho |
| Lịch sử đơn hàng theo khách (`orders WHERE user_id = ...`) | `0.156 ms` | **`0.049 ms`** | `Limit` | Sử dụng index theo `user_id` hiệu quả |

- **Kết luận tối ưu**: Toàn bộ P99 cục bộ đều dưới **`140 ms`** (mục tiêu NFR-01 `< 2,000 ms`) và mọi `EXPLAIN ANALYZE` đều `< 1 ms`. Không cần bổ sung index dư thừa trên quy mô hiện tại.

---

## 3. Giới hạn & Lưu ý Hạ tầng Production
1. Kết quả trên đo trên `127.0.0.1` với PostgreSQL cục bộ; trên môi trường cloud (Vercel `sin1` ↔ Supabase `ap-southeast-1`), mỗi truy vấn mạng phát sinh thêm khoảng `20–40 ms` RTT và có thể gặp cold-start ở request đầu tiên sau thời gian nghỉ.
2. Trên kiến trúc serverless (`VERCEL=1`), mỗi instance giữ pool tối đa `DB_POOL_MAX = 5` và gọi `attachDatabasePool(pool)` (`@vercel/functions`) để giải phóng kết nối nhàn rỗi trước khi container tạm dừng.
3. Bộ đếm rate-limiter auth hiện lưu trong bộ nhớ tiến trình Express (xem thêm [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)).

## 4. Kiểm thử v1.1.0 trên Supabase production — 2026-12-10

Supabase LUCID `pedlnlxjntiyilhfaium` chạy PostgreSQL 17.12. Sau khi chủ dự án duyệt, bản sao lưu 8.090 dòng được khôi phục trên một PostgreSQL 17 riêng để đối chiếu số dòng và SHA-256 theo từng bảng. Sau đó 45 bảng nghiệp vụ được reset và nạp trong cùng một giao dịch. Dữ liệu sau reset gồm **5.077 dòng**, trong đó có 300 sản phẩm, 600 SKU và dòng tồn kho tương ứng, 310 đơn hàng và thanh toán COD, 126 tài khoản ứng dụng và 125 hồ sơ thành viên. Có hai tài khoản thử nghiệm đăng nhập được. Kiểm tra sau giao dịch ghi nhận 0 ràng buộc chưa xác thực và 0 vi phạm tồn kho.

### Hiệu năng

API Express từ nhánh v1.1 chạy trên Windows và truy vấn Supabase production qua TLS trong phiên chỉ đọc. Mỗi kịch bản dùng 5 luồng đồng thời, 3 lượt làm nóng tuần tự và 50 yêu cầu được tính vào kết quả. Thời gian bao gồm mạng từ máy kiểm thử đến Supabase và xử lý API. Tất cả **600/600** yêu cầu trả HTTP 200 và đạt kiểm tra nội dung phản hồi.

| Kịch bản | req/s | P50 (ms) | P95 (ms) | P99 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Danh sách sản phẩm | 18,96 | 180,52 | 900,59 | 905,41 |
| Tìm kiếm sản phẩm | 22,76 | 214,88 | 243,07 | 246,83 |
| Chi tiết sản phẩm | 16,18 | 255,26 | 458,73 | 799,99 |
| Giỏ hàng | 17,07 | 267,09 | 355,53 | 396,69 |
| Xem trước thanh toán | 6,63 | 732,19 | 814,93 | 821,71 |
| Lịch sử đơn hàng | 24,02 | 196,79 | 275,84 | 297,64 |
| Bảng hạng thành viên | 54,17 | 82,53 | 113,48 | 118,80 |
| Hồ sơ thành viên | 17,33 | 279,58 | 349,56 | 368,26 |
| Danh sách thành viên cho quản trị | 24,89 | 189,46 | 250,08 | 253,66 |
| Thống kê hạng thành viên | 26,66 | 174,18 | 212,88 | 249,01 |
| Báo cáo doanh thu | 23,47 | 202,78 | 256,93 | 260,33 |
| Báo cáo tồn kho | 16,66 | 241,39 | 630,72 | 693,28 |

P99 cao nhất là 905,41 ms, dưới mốc 2.000 ms trong phép đo này. Xem trước thanh toán có trung vị cao nhất, 732,19 ms. Pool kết thúc với 10 kết nối rảnh và 0 yêu cầu chờ. API benchmark dùng vai trò `postgres` ở chế độ chỉ đọc. Kiểm tra quyền SQL riêng xác nhận `lucid_app` và `lucid_vercel` có quyền đọc bảng thành viên và chạy hàm tính chi tiêu.

### Chức năng và phạm vi

- Backend 148/148, Frontend 26/26, Chromium E2E 31/31. Hai kịch bản Membership cũng chạy lại thành công sau thay đổi truy vấn. Build, lint và quét secret đạt.
- Đã gom truy vấn hạng hiện tại và hạng tiếp theo vào cùng một câu SQL và tính lại hạng theo lô khi đổi chính sách. Trong lần kiểm tra API cục bộ, nâng ngưỡng hạng Bạc làm số khách ở hạng này giảm từ 67 xuống 5. Khôi phục ngưỡng đưa kết quả về 67. Ca kiểm thử khôi phục phiên trên Chromium dùng thao tác hết hạn cookie trực tiếp để kiểm chứng refresh ổn định.
- Vercel trả HTTP 200 cho kiểm tra sẵn sàng, đăng nhập tài khoản mẫu, giỏ hàng, lịch sử đơn và chi tiết sản phẩm vừa nạp. Tuyến thành viên trên Vercel vẫn trả HTTP 404. Kết quả tải ở trên đo mã ứng dụng v1.1 kết nối tới Supabase, nên chưa bao gồm CDN và thời gian khởi động Vercel của bản v1.1.
- Catalog, ảnh tham chiếu và tài khoản trong tập đo là dữ liệu tổng hợp. Kiểm thử R2 và kiểm duyệt catalog trong đợt này dùng các bộ test cục bộ.

### Chạy lại trên PostgreSQL cục bộ

```powershell
npm run db:reset:perf -- --reset-local-perf
$env:NODE_ENV = 'test'
$env:TEST_DB_NAME = 'lucid_test_perf'
npm run test:perf
```

CLI reset cục bộ dùng `TEST_DB_HOST`, `TEST_DB_PORT` và thông tin kết nối PostgreSQL của test. Đặt `LUCID_PERF_PASSWORD` hoặc `SEED_DEMO_PASSWORD` cho hai tài khoản dùng đo tải.
