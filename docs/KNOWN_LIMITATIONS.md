# LUCID — Giới hạn Phạm vi & Định hướng Mở rộng (Known Limitations)

## 1. Giới hạn cố ý theo Phạm vi SRS đã phê duyệt (In-Scope Boundaries)
Các hạng mục sau đây **không nằm trong phạm vi phiên bản hiện tại** theo `docs/SRS.md` & `docs/DECISIONS.md`:
- **Thanh toán**: Chỉ hỗ trợ thanh toán tiền mặt khi nhận hàng (**COD**); hoàn tiền cho yêu cầu trả hàng là **hoàn tiền mô phỏng** ghi nhận sổ sách (`refunds`), chưa tích hợp cổng thanh toán trực tuyến (VNPay, MoMo, Stripe).
- **Kho vận & Vận chuyển**: Mô hình một cửa hàng, một kho duy nhất; phí giao hàng tiêu chuẩn cố định `30.000 ₫` (miễn phí khi đạt chương trình `FREE_SHIPPING`); chưa tích hợp API hãng vận chuyển ngoài (GHN, GHTK, Viettel Post).
- **Kinh doanh & Hội viên**: Không triển khai đa nhà bán hàng (Marketplace), không tích điểm/hạng thành viên loyalty, không có khung chat thời gian thực.

## 2. Lưu ý Vận hành Môi trường Cloud Miễn phí (Production)
- **Triển khai online (`T30` / `BLK-01`)**: Đã `RESOLVED` — hệ thống hoạt động trực tuyến qua HTTPS tại `https://lucid-fashion-boutique.netlify.app` (Netlify Full-Stack + Netlify Image CDN + Netlify Blobs + Supabase PostgreSQL `LUCID`).
- **Rate-limiter trong bộ nhớ Serverless**: `authRateLimiter` (`backend/src/middlewares/auth.middleware.js`) sử dụng bộ nhớ tiến trình Express; trên Netlify Functions có thể đặt lại khi container cold-start (phù hợp quy mô đồ án; khi mở rộng production nên chuyển sang Upstash Redis / Netlify Edge rate limiting).
- **Supabase Performance Info Lints**: Các cảnh báo mức `INFO` về unindexed FK trên bảng phụ (`audit`/`actor_id`) không ảnh hưởng tải đồ án và sẽ bổ sung dần khi số bản ghi đạt hàng trăm nghìn dòng.

## 3. Khuyến nghị Mở rộng Sau Nghiệm thu (Post-MVP Roadmap)
1. **Thông báo Email giao dịch**: Tích hợp SMTP / Resend gửi email xác nhận đơn hàng COD và cập nhật trạng thái đổi trả.
2. **Tích hợp vận chuyển & thanh toán mở rộng**: Mở rộng bảng `payments.method` và adapter giao vận khi nâng cấp sang phiên bản 2.0.
3. **Biểu mẫu chỉnh sửa inline mở rộng cho Admin**: Bổ sung nút chỉnh sửa trực tiếp cho danh mục/thương hiệu/nhà cung cấp/khuyến mãi đã tạo (hiện API `PATCH` đã sẵn sàng và có thể kích hoạt/tạm dừng trực tiếp trên UI).
