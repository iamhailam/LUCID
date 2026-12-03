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
