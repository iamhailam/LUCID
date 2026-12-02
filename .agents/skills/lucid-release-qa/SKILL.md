---
name: lucid-release-qa
description: >-
  Use when conducting task sign-off reviews, major quality gates
  (T17/T28/T29/T30/T31), end-to-end verification, secret and dependency scans,
  backup/restore drills, or deployment readiness audits for LUCID.
---

# LUCID Release & QA Gate Review (`lucid-release-qa`)

## Scope
Runbook kiểm tra chất lượng tổng thể và phê duyệt cổng phát hành cho dự án LUCID (áp dụng khi chạy `prompts/REVIEW.md`, đặc biệt tại các cổng `T17`, `T28`, `T29`, `T30`, `T31`). Đảm bảo mọi tuyên bố hoàn thành đều có bằng chứng thực thi thật và an toàn triển khai.

## Review Workflow

### 1. Xác minh phạm vi, phụ thuộc & tài liệu quản trị
1. Đọc `docs/TASKS.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md` và `docs/traceability.md`.
2. Chạy `git status -sb` và xem `git diff` để xác nhận chỉ thay đổi đúng phạm vi task đang xét, không xóa/sửa ngoài phạm vi, không ghi đè thay đổi của người dùng.
3. Xác minh mọi phụ thuộc của task và cổng phê duyệt trước đó đã ở trạng thái `DONE`/được duyệt.

### 2. Checklist Bằng chứng Kiểm thử & Hồi quy
- **Nguyên tắc bằng chứng**: Mọi tiêu chí nghiệm thu của task phải gắn với kết quả chạy lệnh thực tế (`PASS` / `FAIL` / `NOT RUN`). Cấm đánh dấu `PASS` theo suy đoán.
- **Độ phủ 22 kịch bản lõi**: Đối chiếu `docs/traceability.md` cho `TC-01` → `TC-18` + `TC-19..22` (idempotency & concurrency).
- **Hồi quy**: Sau mỗi lần sửa lỗi (`prompts/FIX.md`), bắt buộc chạy lại test đã lỗi **và** bộ test hồi quy liên quan trên `lucid_test`.
- **Đối chiếu báo cáo tài chính (`T16/T27/T31`)**: Kiểm tra số liệu API/UI khớp 100% fixture tính tay (tách phí ship, hoàn tiền theo ngày hoàn, không double count đổi hàng, không đổi lợi nhuận đơn cũ khi nhập giá vốn mới).

### 3. Checklist Secret Scan, Bảo mật & Dependency Hygiene
| Kiểm tra | Tiêu chuẩn đạt | Hạng mục chặn (`BLOCKED`/`FAIL`) |
| --- | --- | --- |
| Secret scan | Không có `.env`, chuỗi kết nối DB chứa mật khẩu, `JWT_SECRET`, API key hay mật khẩu admin plaintext trong Git/code/docs/log | Bất kỳ secret thật nào xuất hiện trong repo hoặc output |
| Cấu hình môi trường | `.gitignore` chặn `.env`, `node_modules/`, `backend/uploads/`, logs; `.env.example` chỉ chứa placeholder | Thiếu biến cần thiết trong `.env.example` hoặc commit file upload/log |
| Dependency audit | Chạy `npm audit` ở cả `backend` & `frontend`, đánh giá rõ lỗ hổng Critical/High (không tự động nâng breaking major khi chưa duyệt) | Tồn tại lỗ hổng Critical/High chưa phân tích/xử lý |
| OWASP & DB Roles | Rà SQLi, XSS, CSRF, CORS allowlist, Helmet, upload MIME/size, IDOR 5 vai trò, `lucid_app` ≠ owner, `lucid_report_reader` chỉ đọc | Còn bất kỳ lỗi bảo mật Critical/High nào |

### 4. Checklist Hiệu năng, Backup/Restore & Cổng Deploy (`T29–T31`)
1. **Hiệu năng (`T29`)**: Có số đo thực tế cho các API phổ biến (mục tiêu `< 2s`), ghi rõ cấu hình máy, kích thước dataset test và kết quả `EXPLAIN ANALYZE` an toàn trên `lucid_test`.
2. **Backup & Restore (`T29`)**: Chạy thực tế `pg_dump` từ DB test và `pg_restore` / `psql` sang một DB test mới tinh, xác minh số bảng, dữ liệu và query hoạt động nguyên vẹn; xác minh migration chạy lại từ sạch không lỗi.
3. **Cổng phê duyệt triển khai (`T30`)**:
   - Đã có xác nhận của Project Owner về nhà cung cấp Hosting (Vercel/Render/Neon/Cloudinary), hạn mức/chi phí và quyền deploy.
   - Đã cấu hình HTTPS, SSL DB, CORS đúng domain FE, Cookie `SameSite=None; Secure`, storage ảnh bền vững (Cloudinary).
   - Smoke test thành công trên **URL HTTPS thật** cho cả 5 vai trò, đặt đơn COD và Admin (không công khai mật khẩu admin trên README công khai; không bịa URL nếu thiếu quyền → báo `BLOCKED` kèm checklist).

## Lệnh xác minh cục bộ (Windows PowerShell)
```powershell
# 1. Trạng thái Git & quét nhanh nguy cơ lộ secret trong file tracked
git status -sb
git ls-files | Select-String -Pattern "\.env($|\.)" -NotMatch "\.env\.example"

# 2. Kiểm tra build, lint, test & audit (chạy khi mã nguồn đã khởi tạo từ T03+)
npm --prefix backend test
npm --prefix frontend run build
npm --prefix backend audit --omit=dev
npm --prefix frontend audit --omit=dev

# 3. Diễn tập backup & restore trên DB test (T29)
pg_dump -Fc -d lucid_test -f lucid_test_backup.dump
pg_restore --clean --if-exists -d lucid_restore_check lucid_test_backup.dump
```

## Định dạng báo cáo Review bắt buộc
1. **Tóm tắt Gate**: Task/Gate đang xét, nhánh/commit hoặc diff đã kiểm.
2. **Bảng kiểm tra bằng chứng**: Lệnh đã chạy → Kết quả (`PASS` / `FAIL` / `NOT RUN`) → Ghi chú.
3. **Findings** theo mức độ `Critical` → `High` → `Medium` → `Low` (`file:line`, cách tái hiện, Expected vs Actual, khuyến nghị sửa).
4. **Hạn chế / Mục chưa chạy**: Liệt kê trung thực mọi phần chưa kiểm thử được.
5. **Phán quyết cuối**: `PASS` (đủ điều kiện đóng task / qua Gate và tự chuyển sang task tiếp theo ở chế độ Full Autonomous Mode) | `FAIL` (tự chạy sửa lỗi gốc và kiểm thử hồi quy) | `BLOCKED` (chỉ khi thiếu quyền hệ điều hành/tài khoản dịch vụ ngoài thực sự không thể tự xử lý).
