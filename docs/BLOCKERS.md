# LUCID — Nhật ký Trở ngại Ngoại vi (Blockers)

Theo quy tắc làm việc (`AGENTS.md` §2 & §3), hệ thống chỉ ghi nhận `BLOCKED` đối với các hạng mục đòi hỏi thông tin đăng nhập tài khoản dịch vụ bên ngoài hoặc quyền hệ điều hành ngoài phạm vi Agent — tuyệt đối không giả lập kết quả hoặc bịa URL triển khai.

## Danh sách Trở ngại

| Mã | Task | Trạng thái | Mô tả trở ngại | Hạng mục đã hoàn thiện sẵn | Hành động cần Project Owner thực hiện |
|---|---|---|---|---|---|
| `BLK-01` | `T30` (Triển khai Online lên Cloud) | **BLOCKED (Chờ tài khoản Cloud)** | Việc tạo dự án và đẩy lên các dịch vụ bên thứ ba (Neon/Supabase PostgreSQL, Render, Vercel, Cloudinary) yêu cầu đăng nhập tài khoản cá nhân / API token của Project Owner. Agent không được phép tự đăng ký dịch vụ ngoài hoặc nhập thông tin tài khoản cloud thay chủ dự án. | Đã hoàn thiện 100% hạ tầng sẵn sàng deploy: `frontend/vercel.json`, `render.yaml`, adapter Cloudinary (`backend/src/services/storage.service.js`), kiểm thử build production & hướng dẫn từng bước tại `docs/DEPLOYMENT.md`. | Đăng nhập Neon + Cloudinary + Render + Vercel, nhập các biến môi trường theo `docs/DEPLOYMENT.md` (mất khoảng 10–15 phút) và chạy bước 5 Smoke Test HTTPS. |

> [!NOTE]
> Toàn bộ 31/32 nhiệm vụ còn lại (`T00–T29` và `T31` Final Audit cục bộ) đều đã hoàn thành 100% với bằng chứng chạy thực tế trên PostgreSQL 16.16, Express API, React/Vite và trình duyệt Chromium thật.
