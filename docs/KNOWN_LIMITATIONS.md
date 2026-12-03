# LUCID — Giới hạn Phạm vi & Định hướng Mở rộng (Known Limitations)

## 1. Giới hạn cố ý theo Phạm vi SRS đã phê duyệt (In-Scope Boundaries)
Các hạng mục sau đây **không nằm trong phạm vi phiên bản hiện tại** theo `docs/SRS.md` & `docs/DECISIONS.md`:
- **Thanh toán**: Chỉ hỗ trợ thanh toán tiền mặt khi nhận hàng (**COD**); hoàn tiền cho yêu cầu trả hàng là **hoàn tiền mô phỏng** ghi nhận sổ sách (`refunds`), chưa tích hợp cổng thanh toán trực tuyến (VNPay, MoMo, Stripe).
- **Kho vận & Vận chuyển**: Mô hình một cửa hàng, một kho duy nhất; phí giao hàng tiêu chuẩn cố định `30.000 ₫` (miễn phí khi đạt chương trình `FREE_SHIPPING`); chưa tích hợp API hãng vận chuyển ngoài (GHN, GHTK, Viettel Post).
- **Kinh doanh & Hội viên**: Không triển khai đa nhà bán hàng (Marketplace), không tích điểm/hạng thành viên loyalty, không có khung chat thời gian thực.

## 2. Lưu ý Vận hành Môi trường Cloud Miễn phí & Hiện trạng Thực tế
- **Triển khai online hiện hành (`2026-12-03`)**: Toàn bộ bản vá & tính năng `T00–T48` (gồm migration `011_product_image_primary`, `sharp`, `lucid-sha256-bcrypt-v1:`, CSRF hằng thời gian, rate limit IP+email, toàn bộ Admin SRS UI và phân trang Voucher) đã được phát hành chính thức tại **`https://lucid-fashion-boutique.vercel.app`** (Vercel Full-Stack `sin1` · Deploy `dpl_8p2kbmeY4xf8Nh3qWzeWX4gwGknH` · Vercel Blob `lucid-product-uploads` · Supabase PostgreSQL 17.12 `LUCID`; `0` runtime errors, Supabase Security Advisors = `0` lints).
- **Rate-limiter trong bộ nhớ Serverless**: `authRateLimiter`, `loginAccountLimiter` (`IP + email`) và `refreshLimiter` (`60 req/15p/IP`) lưu bộ đếm trong bộ nhớ tiến trình Express; trên môi trường Vercel Serverless có thể đặt lại khi cold-start hoặc tách độc lập giữa các instance song song (phù hợp quy mô đồ án; khi vận hành production lưu lượng lớn nên chuyển sang Upstash Redis hoặc Vercel Firewall WAF).
- **Khôi phục tài khoản hash bcrypt cũ `> 72` byte UTF-8 (`DEC-26`)**: Các mật khẩu mới dùng `lucid-sha256-bcrypt-v1:` bảo toàn đủ 8–128 ký tự; các hash bcrypt thuần cũ có mật khẩu `<= 72` byte vẫn đăng nhập bình thường. Nếu tồn tại tài khoản cũ đặt mật khẩu `> 72` byte UTF-8, hệ thống trả mã lỗi tường minh `LEGACY_PASSWORD_RECOVERY_REQUIRED` và cần quản trị viên hỗ trợ đặt lại mật khẩu vì SRS không có luồng quên mật khẩu qua email công khai.
- **Trình duyệt kiểm thử E2E & kiểm chứng live**: Bộ Playwright E2E tự động (`22/22 PASS`) chạy trên **Chromium** (chưa mở rộng WebKit/Firefox cross-browser). Kiểm chứng trực tuyến sau phát hành trên `https://lucid-fashion-boutique.vercel.app` thực hiện hoàn toàn ở chế độ **chỉ đọc** (và thử các ranh giới `401`/`403` không ghi dữ liệu) để tuyệt đối không tạo dữ liệu rác trong CSDL production; toàn bộ thao tác ghi/đặt đơn/đổi trả/upload được kiểm chứng trên DB test cục bộ `lucid_test` & `lucid_e2e`.
- **Trạng thái Netlify dự phòng**: Bản Netlify cũ (`https://lucid-fashion-boutique.netlify.app`) trước đây từng gặp giới hạn credit gói miễn phí và hiện chỉ còn giữ cấu hình `netlify.toml` làm phương án dự phòng; kênh phát hành chính thức là **Vercel**.
- **Supabase Performance Info Lints**: Các cảnh báo mức `INFO` về unindexed FK trên bảng phụ (`audit`/`actor_id`) không ảnh hưởng tải đồ án và sẽ bổ sung dần khi số bản ghi đạt hàng trăm nghìn dòng.

## 3. Khuyến nghị Mở rộng Sau Nghiệm thu (Post-MVP Roadmap)
1. **Thông báo Email giao dịch & Quên mật khẩu**: Tích hợp SMTP / Resend gửi email xác nhận đơn hàng COD, cập nhật trạng thái đổi trả và quy trình đặt lại mật khẩu có token hết hạn ngắn.
2. **Tích hợp vận chuyển & thanh toán mở rộng**: Mở rộng bảng `payments.method` và adapter giao vận khi nâng cấp sang phiên bản 2.0.
3. **Rate limiting phân tán**: Di chuyển bộ đếm rate-limit đăng nhập/refresh sang Upstash Redis hoặc Vercel Firewall khi vận hành nhiều instance serverless song song.
