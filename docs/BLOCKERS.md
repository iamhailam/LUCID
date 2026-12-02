# LUCID — Nhật ký Trở ngại Ngoại vi (Blockers)

Theo quy tắc làm việc (`AGENTS.md` §2 & §3), hệ thống chỉ ghi nhận `BLOCKED` đối với các hạng mục đòi hỏi thông tin đăng nhập tài khoản dịch vụ bên ngoài hoặc quyền hệ điều hành ngoài phạm vi Agent — tuyệt đối không giả lập kết quả hoặc bịa URL triển khai.

## Danh sách Trở ngại

| Mã | Task | Trạng thái | Mô tả trở ngại | Hạng mục đã hoàn thiện sẵn | Hành động cần Project Owner thực hiện |
|---|---|---|---|---|---|
| `BLK-01` | `T30` (Triển khai online) | **RESOLVED** (`2026-12-02`) | Trước đây chờ kết nối dịch vụ cloud công khai. | Đã triển khai full-stack trực tiếp lên **Netlify** (`https://lucid-fashion-boutique.netlify.app`, Deploy `6b103d86185bd5ef6e2ececc`) + **Supabase PostgreSQL 17** trên organization **`LUCID`** (`pedlnlxjntiyilhfaium`, `ap-southeast-1`) + **Netlify Blobs** và vượt qua toàn bộ Smoke Test HTTPS ([TEST_REPORT.md](TEST_REPORT.md#5-triển-khai-production-https--smoke-test-trực-tiếp-t30--gate-5-pass)). | Không còn hành động chờ. |

> [!TIP]
> Toàn bộ `T00–T31` (`32 / 32`) và **Gate 1 → Gate 6** đã hoàn tất `DONE` với bằng chứng kiểm thử thực tế trên cả môi trường local và production HTTPS.
