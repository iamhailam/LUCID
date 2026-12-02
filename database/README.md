# LUCID Database Directory

Thư mục lưu trữ mã nguồn SQL thuần PostgreSQL theo kiến trúc Modular Monolith (không dùng ORM):

- `migrations/`: Các file migration DDL đánh số tuần tự (`001_...sql` sẽ triển khai tại `T04`).
- `seed/`: Dữ liệu mẫu tái lập (`T05`).
- `views/`: 10 Views nghiệp vụ & báo cáo (`T08/T10/T14/T16`).
- `functions/`: 8 SQL Functions tính toán & kiểm tra (`T09/T12/T15/T16`).
- `procedures/`: 8 Stored Procedures cập nhật giao dịch nguyên tử (`T09/T10/T13–T16`).
- `triggers/`: 6 nhóm Triggers kiểm tra & audit (`T04/T09/T14–T16`).
- `indexes/`: Chiến lược index có kiểm chứng `EXPLAIN ANALYZE` (`T04/T16`).
- `permissions/`: Cấp quyền tối thiểu cho `lucid_owner`, `lucid_app`, `lucid_report_reader` (`T05/T16`).
- `tests/`: Kịch bản kiểm thử SQL độc lập trên `lucid_test` (`T04+`).
- `init/`: Script khởi tạo 2 DB tách biệt (`lucid_dev`, `lucid_test`) cho Docker Compose dự phòng (`DEC-21`).
