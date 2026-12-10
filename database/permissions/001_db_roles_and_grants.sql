-- ==============================================================================
-- LUCID Least-Privilege PostgreSQL Roles & Grants Reference (SRS §9.3, T05, Audit H-10/H-11)
-- Thực thi có kiểm soát qua backend/src/db/setupRoles.js (mật khẩu đọc từ env cục bộ,
-- tuyệt đối không lưu mật khẩu thật trong Git).
-- ==============================================================================

-- 1. Thu hồi quyền CREATE & EXECUTE mặc định của PUBLIC trên schema public
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL PROCEDURES IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON ROUTINES FROM PUBLIC;

-- 2. Vai trò chủ sở hữu schema (lucid_owner — dùng chạy migration DDL)
GRANT USAGE, CREATE ON SCHEMA public TO lucid_owner;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO lucid_owner;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO lucid_owner;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO lucid_owner;

-- Chuyển quyền sở hữu thực sự các đối tượng schema public sang lucid_owner (nếu caller có quyền)
-- và thiết lập ALTER DEFAULT PRIVILEGES cho cả current_user lẫn lucid_owner
DO $$
DECLARE
  rec RECORD;
BEGIN
  IF pg_has_role(current_user, 'lucid_owner', 'MEMBER') THEN
    FOR rec IN
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    LOOP
      EXECUTE format('ALTER TABLE public.%I OWNER TO lucid_owner;', rec.tablename);
    END LOOP;

    FOR rec IN
      SELECT viewname FROM pg_views WHERE schemaname = 'public'
    LOOP
      EXECUTE format('ALTER VIEW public.%I OWNER TO lucid_owner;', rec.viewname);
    END LOOP;

    FOR rec IN
      SELECT p.proname, p.prokind, pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
    LOOP
      IF rec.prokind = 'p' THEN
        EXECUTE format('ALTER PROCEDURE public.%I(%s) OWNER TO lucid_owner;', rec.proname, rec.args);
      ELSE
        EXECUTE format('ALTER FUNCTION public.%I(%s) OWNER TO lucid_owner;', rec.proname, rec.args);
      END IF;
    END LOOP;

    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE lucid_owner IN SCHEMA public REVOKE EXECUTE ON ROUTINES FROM PUBLIC';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE lucid_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO lucid_app';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE lucid_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO lucid_app';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE lucid_owner IN SCHEMA public GRANT EXECUTE ON ROUTINES TO lucid_app';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE lucid_owner IN SCHEMA public GRANT SELECT ON TABLES TO lucid_report_reader';
  END IF;
END;
$$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO lucid_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO lucid_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON ROUTINES TO lucid_app;

-- 3. Vai trò ứng dụng Express (lucid_app): KHÔNG có quyền DDL/owner
REVOKE ALL ON SCHEMA public FROM lucid_app;
GRANT USAGE ON SCHEMA public TO lucid_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM lucid_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM lucid_app;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM lucid_app;

-- Quyền đọc/ghi tối thiểu cho dữ liệu nghiệp vụ
GRANT SELECT, INSERT, UPDATE ON
  users, user_roles, addresses,
  categories, brands, products, colors, sizes, product_variants, product_images, wishlists,
  suppliers, inventory,
  stock_receipts, stock_receipt_items, stock_issues, stock_issue_items, stock_checks, stock_check_items,
  carts, cart_items, orders, order_items, payments,
  promotions, promotion_products, vouchers, promotion_gifts, promotion_usages, user_saved_vouchers,
  returns, return_items, reviews
TO lucid_app;

-- v1.1 membership policy and derived-tier projection; history is append-only.
GRANT SELECT, INSERT, UPDATE ON membership_tiers, customer_memberships TO lucid_app;
GRANT SELECT, INSERT ON membership_history TO lucid_app;
GRANT SELECT, INSERT, UPDATE ON storage_cleanup_jobs TO lucid_app;
GRANT SELECT ON catalog_sources, product_provenance, image_provenance TO lucid_app;

-- Bảng danh mục tĩnh (roles): chỉ đọc
GRANT SELECT ON roles TO lucid_app;

-- Bảng sổ cái & lịch sử bất biến: chỉ đọc và thêm mới (cấm UPDATE / DELETE / TRUNCATE)
GRANT SELECT, INSERT ON
  stock_movements, order_status_history, return_status_history, refunds
TO lucid_app;

-- Cấm hoàn toàn truy cập bảng schema_migrations từ tài khoản ứng dụng
DO $$
BEGIN
  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.schema_migrations FROM lucid_app;
    REVOKE ALL ON TABLE public.schema_migrations FROM lucid_report_reader;
  END IF;
END;
$$;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lucid_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO lucid_app;
GRANT EXECUTE ON ALL PROCEDURES IN SCHEMA public TO lucid_app;

-- Chỉ cấp DELETE trên các bảng tạm / cấu hình nháp được phép xóa
GRANT DELETE ON
  user_roles, addresses, product_images, wishlists, user_saved_vouchers,
  carts, cart_items, promotion_products, promotion_gifts,
  stock_receipt_items, stock_issue_items, stock_check_items
TO lucid_app;

-- 4. Vai trò đọc báo cáo (lucid_report_reader): CHỈ ĐỌC, cấm mọi DML, cấm EXECUTE routine & cấm đọc cột nhạy cảm của users
REVOKE ALL ON SCHEMA public FROM lucid_report_reader;
GRANT USAGE ON SCHEMA public TO lucid_report_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM lucid_report_reader;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM lucid_report_reader;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM lucid_report_reader;

GRANT SELECT ON
  roles, user_roles,
  categories, brands, products, colors, sizes, product_variants, product_images,
  suppliers, inventory, stock_receipts, stock_receipt_items,
  stock_issues, stock_issue_items, stock_movements, stock_checks, stock_check_items,
  orders, order_items, order_status_history, payments,
  promotions, promotion_products, vouchers, promotion_gifts, promotion_usages, user_saved_vouchers,
  returns, return_items, refunds, reviews, return_status_history
TO lucid_report_reader;
GRANT SELECT ON membership_tiers, customer_memberships, membership_history, catalog_sources, product_provenance, image_provenance TO lucid_report_reader;

-- Đảm bảo RLS policies trên các bảng mới v1.1.0 khi chạy setupRoles sau migrate
DO $$
DECLARE
  tbl TEXT;
  app_tables TEXT[] := ARRAY[
    'membership_tiers', 'customer_memberships', 'membership_history',
    'catalog_sources', 'product_provenance', 'image_provenance', 'storage_cleanup_jobs'
  ];
  report_tables TEXT[] := ARRAY[
    'membership_tiers', 'customer_memberships', 'membership_history',
    'catalog_sources', 'product_provenance', 'image_provenance'
  ];
BEGIN
  FOREACH tbl IN ARRAY app_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS lucid_app_access ON public.%I;', tbl);
      EXECUTE format('CREATE POLICY lucid_app_access ON public.%I FOR ALL TO lucid_app USING (true) WITH CHECK (true);', tbl);
    END IF;
  END LOOP;
  FOREACH tbl IN ARRAY report_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS lucid_report_read ON public.%I;', tbl);
      EXECUTE format('CREATE POLICY lucid_report_read ON public.%I FOR SELECT TO lucid_report_reader USING (true);', tbl);
    END IF;
  END LOOP;
END;
$$;

-- Đặc biệt cấm đọc toàn bảng users (password_hash, token_version, phone); chỉ cấp cột định danh báo cáo cho security_invoker views
REVOKE ALL ON TABLE users FROM lucid_report_reader;
GRANT SELECT (user_id, full_name, email, status) ON TABLE users TO lucid_report_reader;

-- Cấp SELECT (chỉ đọc) trên các Views báo cáo cho lucid_app và lucid_report_reader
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
      EXECUTE format('REVOKE ALL ON %I FROM lucid_app, lucid_report_reader;', v);
      EXECUTE format('GRANT SELECT ON %I TO lucid_app, lucid_report_reader;', v);
    END IF;
  END LOOP;
END;
$$;
