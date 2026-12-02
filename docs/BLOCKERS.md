# LUCID — Nhật ký Trở ngại Ngoại vi (Blockers)

Theo quy tắc làm việc (`AGENTS.md` §2 & §3), hệ thống chỉ ghi nhận `BLOCKED` đối với các hạng mục đòi hỏi thông tin đăng nhập tài khoản dịch vụ bên ngoài hoặc quyền hệ điều hành ngoài phạm vi Agent — tuyệt đối không giả lập kết quả hoặc bịa URL triển khai.

## Danh sách Trở ngại

| Mã | Task | Trạng thái | Mô tả trở ngại | Hạng mục đã hoàn thiện sẵn | Hành động cần Project Owner thực hiện |
|---|---|---|---|---|---|
| `BLK-01` | `T30` (Triển khai online) | **BLOCKED** | Phiên làm việc cần quyền trên Render và Vercel để tạo dịch vụ công khai, cùng cấu hình Neon và Cloudinary cho bản demo sử dụng lâu dài. | Project Owner đã duyệt gói miễn phí. GitHub đã nhận commit phát hành `477bae4` trên `main`. Smoke test HTTPS local đạt với 5 vai trò và quy trình COD. [TEST_REPORT.md](TEST_REPORT.md) | Xác thực Render và Vercel, cấp quyền kết nối repository `iamhailam/LUCID` và cấu hình Neon, Cloudinary qua các dashboard. [DEPLOYMENT.md](DEPLOYMENT.md) |

> [!NOTE]
> `T00–T29` và kiểm toán local `T31` đã hoàn tất. Gate 5 còn chờ URL HTTPS công khai, kiểm thử 5 vai trò, luồng COD và xác minh tải ảnh Cloudinary.
