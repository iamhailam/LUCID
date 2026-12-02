# LUCID — Giới hạn Phạm vi & Định hướng Mở rộng (Known Limitations)

## 1. Giới hạn cố ý theo Phạm vi SRS đã phê duyệt (In-Scope Boundaries)
Các hạng mục sau đây **không nằm trong phạm vi phiên bản hiện tại** theo `docs/SRS.md` & `docs/DECISIONS.md`:
- **Thanh toán**: Chỉ hỗ trợ thanh toán tiền mặt khi nhận hàng (**COD**); hoàn tiền cho yêu cầu trả hàng là **hoàn tiền mô phỏng** ghi nhận sổ sách (`refunds`), chưa tích hợp cổng thanh toán trực tuyến (VNPay, MoMo, Stripe).
- **Kho vận & Vận chuyển**: Mô hình một cửa hàng, một kho duy nhất; phí giao hàng tiêu chuẩn cố định `30.000 ₫` (miễn phí khi đạt chương trình `FREE_SHIPPING`); chưa tích hợp API hãng vận chuyển ngoài (GHN, GHTK, Viettel Post).
- **Kinh doanh & Hội viên**: Không triển khai đa nhà bán hàng (Marketplace), không tích điểm/hạng thành viên loyalty, không có khung chat thời gian thực.

## 2. Trở ngại triển khai thực tế hiện tại
- **Triển khai Online Cloud (`T30` / `BLK-01`)**: Toàn bộ tệp cấu hình cloud (`frontend/vercel.json`, `render.yaml`, Cloudinary adapter trong `backend/src/services/storage.service.js`, hướng dẫn `docs/DEPLOYMENT.md`) đã sẵn sàng 100%, nhưng bước bấm deploy lên tài khoản Neon/Render/Vercel/Cloudinary cần đăng nhập tài khoản cá nhân của Project Owner.

## 3. Khuyến nghị tối ưu sau nghiệm thu (Post-MVP Roadmap)
1. **Tách chunk code-splitting Frontend**: Áp dụng `React.lazy` cho nhóm trang Admin (`/admin/*`) để giảm kích thước bundle tải lần đầu của khách hàng Storefront xuống dưới 400 kB (do tách riêng thư viện `recharts`).
2. **Thông báo Email giao dịch**: Tích hợp SMTP / Resend gửi email xác nhận đơn hàng COD và cập nhật trạng thái đổi trả.
3. **Tích hợp vận chuyển & thanh toán mở rộng**: Mở rộng bảng `payments.method` và adapter giao vận khi nâng cấp sang phiên bản 2.0.
