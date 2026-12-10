# LUCID — Nhật ký Trở ngại Ngoại vi (Blockers)

## v1.1.0 — 2026-12-10 (cập nhật sau tiếp quản Agent & xác minh R2/Pilot)

| Hạng mục | Tình trạng | Cần bổ sung / Xác nhận |
| --- | --- | --- |
| Cloudflare R2 live (`lucid01`) | **RESOLVED (Local Live Verified)** · Chờ xác nhận thu hồi token cũ | Đã xác minh live 6/6 thao tác S3 + HTTPS (`HeadBucket`, `PutObject`, `HeadObject`, `GetObject`, `GET 200`, `DeleteObject`) trên bucket `lucid01`. Cần Project Owner xác nhận đã thu hồi token từng lộ qua ảnh chụp màn hình trước khi upload hàng loạt/production; khuyến nghị gắn Custom Domain thay vì `*.r2.dev` cho production. |
| Nguồn catalog & ảnh (`CC BY 4.0` vs Luxury thương mại) | **RESOLVED cho Pilot 50 (CC BY 4.0)** · Chờ duyệt chiến lược nguồn | Đã xác minh trực tiếp giấy phép **`CC BY 4.0`** của **Amazon Berkeley Objects (ABO)** (2.814+ SP studio độ phân giải cao: Giày dép, Túi xách, Phụ kiện) và **Wargön Innovation / RISE** (`doi:10.5281/zenodo.13788681`, 43.132 mẫu quần áo nhiều thương hiệu nhưng ảnh HF là 224×224 đồ secondhand). Các nguồn thương mại/affiliate 1–8 không cho phép tải hàng loạt & lưu R2 vĩnh viễn khi chưa có gói trả phí hoặc văn bản đồng ý học thuật. |
| Pilot 50 sản phẩm | **WAITING_APPROVAL** | Đã xuất đủ 50 sản phẩm thật ABO (`CC BY 4.0`) tại `C:/ProjectGit/LUCID-DATA-AUDIT/pilot-review.html` + 7 file CSV/MD kiểm định; chờ Project Owner kiểm duyệt 1 lần trước khi mở rộng lên 2.000 sản phẩm. |
| Production PostgreSQL backup, reset & cutover `v1.1.0` | **GATED (Chưa kích hoạt)** | Đã hoàn tất Migration `018_v110_rls_and_grants_hardening.sql` (RLS + quyền tối thiểu khớp Supabase) và xác minh local (`148/148` Backend + `26/26` Frontend + Playwright Membership E2E `2/2`). Chỉ thực hiện backup/restore rehearsal production, reset dữ liệu nghiệp vụ và phát hành `v1.1.0` sau khi Pilot 50, catalog 2.000 SP, staging ~12.000 dòng và UAT 6 tác nhân hoàn tất và có xác nhận rõ ràng của Project Owner. |

Các cổng phê duyệt trên không cản việc hoàn thiện migration, RLS hardening, membership, R2 adapter và kiểm thử cục bộ. Không dùng kết quả local để tuyên bố production PASS.

Theo quy tắc làm việc (`AGENTS.md` §2 & §3), hệ thống chỉ ghi nhận `BLOCKED` đối với các hạng mục đòi hỏi thông tin đăng nhập tài khoản dịch vụ bên ngoài hoặc quyền hệ điều hành ngoài phạm vi Agent — tuyệt đối không giả lập kết quả hoặc bịa URL triển khai.

## Danh sách Trở ngại

| Mã | Task | Trạng thái | Mô tả trở ngại | Hạng mục đã hoàn thiện sẵn | Hành động cần Project Owner thực hiện |
|---|---|---|---|---|---|
| `BLK-01` | `T30` (Triển khai online) | **RESOLVED** (`2026-12-02`) | Trước đây chờ kết nối dịch vụ cloud công khai. | Đã triển khai full-stack trực tiếp lên **Netlify** (`https://lucid-fashion-boutique.netlify.app`, Deploy `6b103d86185bd5ef6e2ececc`) + **Supabase PostgreSQL 17** trên organization **`LUCID`** (`pedlnlxjntiyilhfaium`, `ap-southeast-1`) + **Netlify Blobs** và vượt qua toàn bộ Smoke Test HTTPS ([TEST_REPORT.md](TEST_REPORT.md#5-triển-khai-production-https--smoke-test-trực-tiếp-t30--gate-5-pass)). | Không còn hành động chờ. |

> [!TIP]
> Toàn bộ `T00–T31` (`32 / 32`) và **Gate 1 → Gate 6** đã hoàn tất `DONE` với bằng chứng kiểm thử thực tế trên cả môi trường local và production HTTPS.
