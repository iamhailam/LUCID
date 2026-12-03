# LUCID — Giới hạn Phạm vi & Định hướng Mở rộng (Known Limitations)

## 1. Giới hạn cố ý theo Phạm vi SRS đã phê duyệt (In-Scope Boundaries)
Các hạng mục sau đây **không nằm trong phạm vi phiên bản hiện tại** theo `docs/SRS.md` & `docs/DECISIONS.md`:
- **Thanh toán**: Chỉ hỗ trợ thanh toán tiền mặt khi nhận hàng (**COD**); hoàn tiền cho yêu cầu trả hàng là **hoàn tiền mô phỏng** ghi nhận sổ sách (`refunds`), chưa tích hợp cổng thanh toán trực tuyến (VNPay, MoMo, Stripe).
- **Kho vận & Vận chuyển**: Mô hình một cửa hàng, một kho duy nhất; phí giao hàng tiêu chuẩn cố định `30.000 ₫` (miễn phí khi đạt chương trình `FREE_SHIPPING`); chưa tích hợp API hãng vận chuyển ngoài (GHN, GHTK, Viettel Post).
- **Kinh doanh & Hội viên**: Không triển khai đa nhà bán hàng (Marketplace), không tích điểm/hạng thành viên loyalty, không có khung chat thời gian thực.

## 2. Lưu ý Vận hành Môi trường Cloud Miễn phí & Hiện trạng Hậu kiểm
- **Triển khai online hiện hành (`2026-12-03`)**: Hệ thống hoạt động trực tuyến qua HTTPS tại **`https://lucid-fashion-boutique.vercel.app`** (Vercel Full-Stack `sin1` + Vercel Blob `lucid-product-uploads` + Supabase PostgreSQL 17.12 `LUCID`; Netlify `https://lucid-fashion-boutique.netlify.app` còn sống ở bản commit cũ làm dự phòng).
- **Trạng thái bản vá hậu kiểm `T32–T41`**: Các bản sửa lỗi & nâng cấp `T32–T41` (bao gồm `011_product_image_primary.sql`, `sharp`, `lucid-sha256-bcrypt-v1:`, form Admin CRUD, gallery & pagination, Modal `<dialog>`, Playwright E2E) được giữ ở nhánh `main` **cục bộ** và kiểm thử trên DB test cục bộ theo yêu cầu của Project Owner (chưa `git push` và chưa triển khai lên Vercel/Supabase production cho tới khi Project Owner duyệt phát hành).
- **Rate-limiter trong bộ nhớ Serverless**: `authRateLimiter` (`auth.middleware.js`) và `refreshLimiter` (`auth.routes.js`, `60 req/15p/IP`) sử dụng bộ nhớ tiến trình Express; trên Vercel/Netlify Serverless có thể đặt lại khi cold-start hoặc tách giữa nhiều instance (phù hợp quy mô đồ án; khi mở rộng production thực tế nên dùng Upstash Redis / Vercel Firewall WAF rate limiting).
- **Khôi phục tài khoản hash bcrypt cũ `> 72` byte UTF-8 (`DEC-26`)**: Các mật khẩu mới dùng `lucid-sha256-bcrypt-v1:` bảo toàn đủ 8–128 ký tự; các hash bcrypt thuần cũ có mật khẩu `<= 72` byte vẫn đăng nhập bình thường. Nếu tồn tại tài khoản cũ đặt mật khẩu `> 72` byte UTF-8, hệ thống trả lỗi tường minh `LEGACY_PASSWORD_RECOVERY_REQUIRED` và cần quản trị viên hỗ trợ đặt lại mật khẩu vì SRS không có luồng quên mật khẩu qua email công khai.
- **Supabase Performance Info Lints**: Các cảnh báo mức `INFO` về unindexed FK trên bảng phụ (`audit`/`actor_id`) không ảnh hưởng tải đồ án và sẽ bổ sung dần khi số bản ghi đạt hàng trăm nghìn dòng.

## 3. Khuyến nghị Mở rộng Sau Nghiệm thu (Post-MVP Roadmap)
1. **Thông báo Email giao dịch & Quên mật khẩu**: Tích hợp SMTP / Resend gửi email xác nhận đơn hàng COD, cập nhật trạng thái đổi trả và quy trình đặt lại mật khẩu có token hết hạn ngắn.
2. **Tích hợp vận chuyển & thanh toán mở rộng**: Mở rộng bảng `payments.method` và adapter giao vận khi nâng cấp sang phiên bản 2.0.
3. **Rate limiting phân tán**: Di chuyển bộ đếm rate-limit đăng nhập/refresh sang Upstash Redis hoặc Vercel Firewall khi vận hành nhiều instance serverless song song.
