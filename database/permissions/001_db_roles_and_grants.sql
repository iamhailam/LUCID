-- ==============================================================================
-- LUCID Least-Privilege PostgreSQL Roles & Grants Reference (SRS §9.3, T05)
-- Thực thi có kiểm soát qua backend/src/db/setupRoles.js (mật khẩu đọc từ env cục bộ,
-- tuyệt đối không lưu mật khẩu thật trong Git).
-- ==============================================================================

-- 1. Thu hồi quyền CREATE mặc định của PUBLIC trên schema public
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- 2. Vai trò chủ sở hữu schema (dùng chạy migration DDL)
GRANT USAGE, CREATE ON SCHEMA public TO lucid_owner;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO lucid_owner;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO lucid_owner;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO lucid_owner;

-- 3. Vai trò ứng dụng Express (lucid_app): KHÔNG có quyền DDL/owner
REVOKE ALL ON SCHEMA public FROM lucid_app;
GRANT USAGE ON SCHEMA public TO lucid_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM lucid_app;

-- Quyền đọc/ghi dữ liệu nghiệp vụ
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO lucid_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lucid_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO lucid_app;
GRANT EXECUTE ON ALL PROCEDURES IN SCHEMA public TO lucid_app;

-- Chỉ cấp DELETE trên các bảng tạm / cấu hình nháp được phép xóa
GRANT DELETE ON
  user_roles, addresses, product_images, wishlists, user_saved_vouchers,
  carts, cart_items, promotion_products, promotion_gifts,
  stock_receipt_items, stock_issue_items, stock_check_items
TO lucid_app;

-- Chặn xóa trên bảng lịch sử / kế toán / kiểm toán (phòng vệ nhiều lớp)
REVOKE DELETE, TRUNCATE ON
  roles, users, categories, brands, products, colors, sizes, product_variants,
  suppliers, inventory, stock_receipts, stock_issues, stock_movements, stock_checks,
  orders, order_items, order_status_history, payments,
  promotions, vouchers, promotion_usages,
  returns, return_items, refunds, reviews, return_status_history, schema_migrations
FROM lucid_app;

-- 4. Vai trò đọc báo cáo (lucid_report_reader): CHỈ ĐỌC, cấm mọi DML & cấm đọc bảng users (password_hash)
REVOKE ALL ON SCHEMA public FROM lucid_report_reader;
GRANT USAGE ON SCHEMA public TO lucid_report_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM lucid_report_reader;

GRANT SELECT ON
  categories, brands, products, colors, sizes, product_variants, product_images,
  suppliers, inventory, stock_receipts, stock_receipt_items,
  stock_issues, stock_issue_items, stock_movements, stock_checks, stock_check_items,
  orders, order_items, order_status_history, payments,
  promotions, promotion_products, vouchers, promotion_gifts, promotion_usages, user_saved_vouchers,
  returns, return_items, refunds, reviews, return_status_history
TO lucid_report_reader;

-- Đặc biệt cấm đọc users (chứa password_hash & token_version)
REVOKE SELECT ON users FROM lucid_report_reader;

-- Cấp SELECT trên các Views báo cáo (nếu đã tồn tại) cho lucid_app và lucid_report_reader
DO $$
DECLARE
  v TEXT;
  views_list TEXT[] := ARRAY[
    'vw_product_catalog', 'vw_inventory_summary', 'vw_low_stock', 'vw_order_details',
    'vw_daily_revenue', 'vw_monthly_revenue', 'vw_monthly_profit',
    'vw_best_selling_products', 'vw_customer_statistics', 'vw_promotion_performance'
  ];
BEGIN
  FOREACH v IN ARRAY views_list LOOP
    IF EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = v) THEN
      EXECUTE format('GRANT SELECT ON %I TO lucid_app, lucid_report_reader;', v);
    END IF;
  END LOOP;
END;
$$;
