-- ==============================================================================
-- Migration 010 (Chien): Cart & Order Enhancements (Triggers, Views, Functions)
-- Bổ sung an toàn trên schema LUCID (BIGINT, pv.selling_price, inv.quantity_available,
-- p.status = 'ACTIVE', colors/sizes, orders.total_amount, payments, promotions)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. 3 TRIGGERS MỚI CHO CARTS & CART_ITEMS
-- ------------------------------------------------------------------------------

-- 1.1. trg_auto_create_cart_on_user_insert: Tự tạo giỏ ACTIVE khi thêm user mới
CREATE OR REPLACE FUNCTION fn_auto_create_cart_on_user_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO carts (user_id, status)
  VALUES (NEW.user_id, 'ACTIVE')
  ON CONFLICT (user_id) WHERE status = 'ACTIVE' DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_create_cart_on_user_insert ON users;
CREATE TRIGGER trg_auto_create_cart_on_user_insert
  AFTER INSERT ON users
  FOR EACH ROW
  EXECUTE FUNCTION fn_auto_create_cart_on_user_insert();

-- Đồng bộ tạo giỏ ACTIVE cho các tài khoản hiện có chưa có giỏ ACTIVE
INSERT INTO carts (user_id, status)
SELECT u.user_id, 'ACTIVE'
FROM users u
WHERE NOT EXISTS (
  SELECT 1 FROM carts c WHERE c.user_id = u.user_id AND c.status = 'ACTIVE'
);

-- 1.2. trg_touch_cart_on_item_change: Cập nhật carts.updated_at khi thêm/sửa/xóa cart_items
CREATE OR REPLACE FUNCTION fn_touch_cart_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE carts SET updated_at = NOW() WHERE cart_id = OLD.cart_id;
    RETURN OLD;
  ELSE
    UPDATE carts SET updated_at = NOW() WHERE cart_id = NEW.cart_id;
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_cart_on_item_change ON cart_items;
CREATE TRIGGER trg_touch_cart_on_item_change
  AFTER INSERT OR UPDATE OR DELETE ON cart_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_touch_cart_updated_at();

-- 1.3. trg_cart_items_max_sku: Giới hạn tối đa 30 SKU khác nhau trong 1 giỏ ACTIVE
CREATE OR REPLACE FUNCTION fn_check_cart_max_items()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_cart_status VARCHAR(20);
  v_sku_count INTEGER;
BEGIN
  SELECT status INTO v_cart_status
  FROM carts
  WHERE cart_id = NEW.cart_id
  FOR UPDATE;

  IF v_cart_status IS DISTINCT FROM 'ACTIVE' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM cart_items ci
    WHERE ci.cart_id = NEW.cart_id
      AND ci.variant_id = NEW.variant_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO v_sku_count
  FROM cart_items ci
  WHERE ci.cart_id = NEW.cart_id;

  IF v_sku_count >= 30 THEN
    RAISE EXCEPTION 'CART_MAX_SKU_EXCEEDED::Giỏ hàng đã đạt giới hạn tối đa 30 sản phẩm (SKU) khác nhau. Vui lòng xóa bớt hoặc thanh toán trước khi thêm mới.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cart_items_max_sku ON cart_items;
CREATE TRIGGER trg_cart_items_max_sku
  BEFORE INSERT ON cart_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_check_cart_max_items();

-- ------------------------------------------------------------------------------
-- 2. 3 VIEWS MỚI (vw_cart_details, vw_order_history_detailed, vw_user_order_summary)
-- ------------------------------------------------------------------------------

-- 2.1. vw_cart_details: Chi tiết giỏ hàng ACTIVE kèm line_total, subtotal (Window Function) & availability_status
CREATE OR REPLACE VIEW vw_cart_details AS
SELECT
  c.user_id,
  c.cart_id,
  c.updated_at AS cart_updated_at,
  ci.cart_item_id,
  ci.variant_id,
  ci.quantity,
  pv.sku,
  sz.size_code,
  co.name AS color_name,
  pv.selling_price::NUMERIC(15, 2) AS unit_price,
  pv.status AS variant_status,
  p.product_id,
  p.name AS product_name,
  p.slug AS product_slug,
  p.status AS product_status,
  cat.name AS category_name,
  COALESCE(inv.quantity_available, 0)::INTEGER AS stock_quantity,
  (
    SELECT pi.image_url
    FROM product_images pi
    WHERE pi.product_id = p.product_id
    ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC
    LIMIT 1
  ) AS image_url,
  (ci.quantity * pv.selling_price)::NUMERIC(15, 2) AS line_total,
  SUM(ci.quantity * pv.selling_price) OVER (PARTITION BY c.cart_id)::NUMERIC(15, 2) AS subtotal,
  (ci.quantity > COALESCE(inv.quantity_available, 0) OR p.status <> 'ACTIVE' OR pv.status <> 'ACTIVE') AS exceeds_stock,
  CASE
    WHEN p.status <> 'ACTIVE' OR pv.status <> 'ACTIVE' THEN 'DISCONTINUED'
    WHEN COALESCE(inv.quantity_available, 0) <= 0 THEN 'OUT_OF_STOCK'
    WHEN ci.quantity > COALESCE(inv.quantity_available, 0) THEN 'EXCEEDS_STOCK'
    ELSE 'AVAILABLE'
  END::VARCHAR(20) AS availability_status
FROM carts c
JOIN cart_items ci ON ci.cart_id = c.cart_id
JOIN product_variants pv ON pv.variant_id = ci.variant_id
JOIN products p ON p.product_id = pv.product_id
JOIN colors co ON co.color_id = pv.color_id
JOIN sizes sz ON sz.size_id = pv.size_id
LEFT JOIN categories cat ON cat.category_id = p.category_id
LEFT JOIN inventory inv ON inv.variant_id = pv.variant_id
WHERE c.status = 'ACTIVE';

-- 2.2. vw_order_history_detailed: Lịch sử đơn hàng chi tiết kèm cumulative_spent (Window Function)
CREATE OR REPLACE VIEW vw_order_history_detailed AS
WITH item_agg AS (
  SELECT
    order_id,
    COUNT(*)::INTEGER AS total_item_types,
    COALESCE(SUM(quantity), 0)::INTEGER AS total_items_quantity
  FROM order_items
  GROUP BY order_id
),
voucher_agg AS (
  SELECT DISTINCT ON (pu.order_id)
    pu.order_id,
    v.code AS voucher_code,
    pu.status AS voucher_usage_status
  FROM promotion_usages pu
  JOIN vouchers v ON v.voucher_id = pu.voucher_id
  WHERE pu.voucher_id IS NOT NULL
  ORDER BY pu.order_id, pu.usage_id DESC
)
SELECT
  o.order_id,
  o.order_code,
  o.user_id,
  o.recipient_name,
  o.recipient_phone,
  o.shipping_address_snapshot,
  o.subtotal::NUMERIC(15, 2) AS subtotal,
  o.direct_discount_amount::NUMERIC(15, 2) AS direct_discount_amount,
  o.voucher_discount_amount::NUMERIC(15, 2) AS voucher_discount_amount,
  o.discount_amount::NUMERIC(15, 2) AS discount_amount,
  o.shipping_fee::NUMERIC(15, 2) AS shipping_fee,
  o.shipping_discount::NUMERIC(15, 2) AS shipping_discount,
  o.exchange_credit_amount::NUMERIC(15, 2) AS exchange_credit_amount,
  o.total_amount::NUMERIC(15, 2) AS total_amount,
  SUM(o.total_amount) OVER (
    PARTITION BY o.user_id
    ORDER BY o.created_at ASC, o.order_id ASC
  )::NUMERIC(15, 2) AS cumulative_spent,
  COALESCE(ia.total_items_quantity, 0)::INTEGER AS total_items_quantity,
  COALESCE(ia.total_item_types, 0)::INTEGER AS total_item_types,
  pay.method AS payment_method,
  pay.status AS payment_status,
  o.status,
  o.delivered_at,
  o.completed_at,
  o.created_at,
  o.updated_at,
  va.voucher_code,
  va.voucher_usage_status
FROM orders o
LEFT JOIN payments pay ON pay.order_id = o.order_id
LEFT JOIN item_agg ia ON ia.order_id = o.order_id
LEFT JOIN voucher_agg va ON va.order_id = o.order_id;

-- 2.3. vw_user_order_summary: Thống kê tổng hợp đơn hàng theo user_id
CREATE OR REPLACE VIEW vw_user_order_summary AS
SELECT
  u.user_id,
  COUNT(o.order_id)::INTEGER AS total_orders,
  COUNT(o.order_id) FILTER (WHERE o.status IN ('DELIVERED', 'COMPLETED'))::INTEGER AS delivered_orders,
  COUNT(o.order_id) FILTER (WHERE o.status = 'CANCELLED')::INTEGER AS cancelled_orders,
  COALESCE(
    SUM(o.total_amount) FILTER (WHERE o.status IN ('DELIVERED', 'COMPLETED')),
    0.00
  )::NUMERIC(15, 2) AS total_paid_amount,
  MAX(o.created_at) AS last_order_at
FROM users u
LEFT JOIN orders o ON o.user_id = u.user_id
GROUP BY u.user_id;

-- ------------------------------------------------------------------------------
-- 3. 3 FUNCTIONS PL/pgSQL MỚI
-- ------------------------------------------------------------------------------

-- 3.1. fn_upsert_cart_item(p_user_id BIGINT, p_variant_id BIGINT, p_quantity INT)
CREATE OR REPLACE FUNCTION fn_upsert_cart_item(
  p_user_id BIGINT,
  p_variant_id BIGINT,
  p_quantity INTEGER DEFAULT 1
)
RETURNS TABLE (
  cart_id BIGINT,
  cart_item_id BIGINT,
  variant_id BIGINT,
  quantity INTEGER,
  available_stock INTEGER
)
LANGUAGE plpgsql
AS $$
#variable_conflict use_column
DECLARE
  v_cart_id BIGINT;
  v_cart_item_id BIGINT;
  v_existing_qty INTEGER := 0;
  v_new_qty INTEGER;
  v_stock INTEGER;
  v_v_status VARCHAR(20);
  v_p_status VARCHAR(20);
BEGIN
  IF p_user_id IS NULL OR p_variant_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT::Thiếu thông tin người dùng hoặc biến thể sản phẩm.';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY::Số lượng thêm vào giỏ hàng phải lớn hơn 0.';
  END IF;

  PERFORM 1
  FROM users u
  WHERE u.user_id = p_user_id AND u.status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_ACTIVE::Tài khoản người dùng không tồn tại hoặc đã bị khóa.';
  END IF;

  SELECT pv.status, p.status
  INTO v_v_status, v_p_status
  FROM product_variants pv
  JOIN products p ON p.product_id = pv.product_id
  WHERE pv.variant_id = p_variant_id;

  IF NOT FOUND OR v_v_status <> 'ACTIVE' OR v_p_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'VARIANT_NOT_AVAILABLE::Biến thể sản phẩm không tồn tại hoặc đã ngừng bán.';
  END IF;

  SELECT inv.quantity_available
  INTO v_stock
  FROM inventory inv
  WHERE inv.variant_id = p_variant_id
  FOR UPDATE;

  v_stock := COALESCE(v_stock, 0);

  SELECT c.cart_id
  INTO v_cart_id
  FROM carts c
  WHERE c.user_id = p_user_id AND c.status = 'ACTIVE';

  IF v_cart_id IS NULL THEN
    INSERT INTO carts (user_id, status)
    VALUES (p_user_id, 'ACTIVE')
    ON CONFLICT (user_id) WHERE status = 'ACTIVE' DO NOTHING
    RETURNING carts.cart_id INTO v_cart_id;

    IF v_cart_id IS NULL THEN
      SELECT c.cart_id
      INTO v_cart_id
      FROM carts c
      WHERE c.user_id = p_user_id AND c.status = 'ACTIVE';
    END IF;
  END IF;

  SELECT ci.cart_item_id, ci.quantity
  INTO v_cart_item_id, v_existing_qty
  FROM cart_items ci
  WHERE ci.cart_id = v_cart_id
    AND ci.variant_id = p_variant_id
  FOR UPDATE;

  v_new_qty := COALESCE(v_existing_qty, 0) + p_quantity;

  IF v_new_qty > v_stock THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK::Số lượng yêu cầu (%) vượt quá tồn khả dụng (%).', v_new_qty, v_stock;
  END IF;

  INSERT INTO cart_items (cart_id, variant_id, quantity)
  VALUES (v_cart_id, p_variant_id, p_quantity)
  ON CONFLICT (cart_id, variant_id)
  DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity
  RETURNING cart_items.cart_item_id, cart_items.quantity
  INTO v_cart_item_id, v_new_qty;

  RETURN QUERY
  SELECT v_cart_id, v_cart_item_id, p_variant_id, v_new_qty, v_stock;
END;
$$;

-- 3.2. fn_calculate_cod_checkout(p_user_id BIGINT, p_voucher_code VARCHAR)
-- Kiểm tra quy tắc tối đa 3 đơn COD PENDING và trần thanh toán COD <= 20.000.000đ
CREATE OR REPLACE FUNCTION fn_calculate_cod_checkout(
  p_user_id BIGINT,
  p_voucher_code VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  subtotal NUMERIC(15, 2),
  discount_amount NUMERIC(15, 2),
  final_amount NUMERIC(15, 2),
  pending_cod_count INTEGER,
  is_eligible BOOLEAN,
  message TEXT
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_subtotal NUMERIC(15, 2) := 0;
  v_discount NUMERIC(15, 2) := 0;
  v_final NUMERIC(15, 2) := 0;
  v_pending_cod INTEGER := 0;
  v_has_stock_issue BOOLEAN := FALSE;
  v_user_status VARCHAR(20);
  v_code VARCHAR(50);
  v_val RECORD;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN QUERY SELECT 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), 0, FALSE,
      'Thiếu thông tin người dùng.'::TEXT;
    RETURN;
  END IF;

  SELECT u.status INTO v_user_status FROM users u WHERE u.user_id = p_user_id;
  IF NOT FOUND OR v_user_status <> 'ACTIVE' THEN
    RETURN QUERY SELECT 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), 0, FALSE,
      'Tài khoản người dùng không tồn tại hoặc đã bị khóa.'::TEXT;
    RETURN;
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO v_pending_cod
  FROM orders o
  JOIN payments pay ON pay.order_id = o.order_id
  WHERE o.user_id = p_user_id
    AND pay.method = 'COD'
    AND o.status = 'PENDING';

  SELECT
    COALESCE(SUM(vcd.line_total), 0.00)::NUMERIC(15, 2),
    COALESCE(BOOL_OR(vcd.availability_status <> 'AVAILABLE'), FALSE)
  INTO v_subtotal, v_has_stock_issue
  FROM vw_cart_details vcd
  WHERE vcd.user_id = p_user_id;

  IF v_subtotal <= 0 THEN
    RETURN QUERY SELECT 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), v_pending_cod, FALSE,
      'Giỏ hàng của bạn đang trống.'::TEXT;
    RETURN;
  END IF;

  v_final := v_subtotal;
  v_code := NULLIF(UPPER(TRIM(COALESCE(p_voucher_code, ''))), '');

  IF v_code IS NOT NULL THEN
    SELECT * INTO v_val FROM fn_validate_voucher(v_code, p_user_id, v_subtotal, NOW());
    IF NOT v_val.is_valid THEN
      RETURN QUERY SELECT v_subtotal, 0.00::NUMERIC(15,2), v_subtotal, v_pending_cod, FALSE,
        format('Mã giảm giá "%s" không hợp lệ (%s).', v_code, v_val.error_code)::TEXT;
      RETURN;
    END IF;

    v_discount := fn_calculate_discount(v_subtotal, v_val.discount_type, v_val.discount_value, v_val.max_discount);
    v_final := GREATEST(0.00, v_subtotal - v_discount)::NUMERIC(15, 2);
  END IF;

  IF v_pending_cod >= 3 THEN
    RETURN QUERY SELECT v_subtotal, v_discount, v_final, v_pending_cod, FALSE,
      'Bạn đang có từ 3 đơn hàng COD trở lên ở trạng thái Chờ xác nhận. Vui lòng chờ xác nhận hoặc hoàn tất các đơn hiện tại trước khi đặt thêm.'::TEXT;
    RETURN;
  END IF;

  IF v_has_stock_issue THEN
    RETURN QUERY SELECT v_subtotal, v_discount, v_final, v_pending_cod, FALSE,
      'Một số sản phẩm trong giỏ vượt quá tồn kho hoặc đã ngừng kinh doanh.'::TEXT;
    RETURN;
  END IF;

  IF v_final > 20000000 THEN
    RETURN QUERY SELECT v_subtotal, v_discount, v_final, v_pending_cod, FALSE,
      'Tổng giá trị đơn hàng thanh toán COD vượt quá hạn mức cho phép 20.000.000đ.'::TEXT;
    RETURN;
  END IF;

  RETURN QUERY SELECT v_subtotal, v_discount, v_final, v_pending_cod, TRUE,
    'Đủ điều kiện thanh toán COD.'::TEXT;
END;
$$;

-- 3.3. fn_get_user_top_purchased(p_user_id BIGINT, p_limit INT DEFAULT 3)
CREATE OR REPLACE FUNCTION fn_get_user_top_purchased(
  p_user_id BIGINT,
  p_limit INTEGER DEFAULT 3
)
RETURNS TABLE (
  variant_id BIGINT,
  sku VARCHAR,
  size_code VARCHAR,
  color_name VARCHAR,
  current_price NUMERIC(15, 2),
  product_id BIGINT,
  product_name VARCHAR,
  product_slug VARCHAR,
  product_active BOOLEAN,
  category_name VARCHAR,
  stock_quantity INTEGER,
  total_quantity_purchased INTEGER,
  order_count INTEGER,
  total_spent_on_sku NUMERIC(15, 2),
  last_purchased_at TIMESTAMPTZ,
  purchase_rank INTEGER
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_limit INTEGER := GREATEST(1, COALESCE(p_limit, 3));
BEGIN
  RETURN QUERY
  WITH sku_stats AS (
    SELECT
      pv.variant_id,
      pv.sku,
      sz.size_code,
      co.name AS color_name,
      pv.selling_price::NUMERIC(15, 2) AS current_price,
      p.product_id,
      p.name AS product_name,
      p.slug AS product_slug,
      (p.status = 'ACTIVE' AND pv.status = 'ACTIVE') AS product_active,
      cat.name AS category_name,
      COALESCE(inv.quantity_available, 0)::INTEGER AS stock_quantity,
      SUM(oi.quantity)::INTEGER AS total_quantity_purchased,
      COUNT(DISTINCT o.order_id)::INTEGER AS order_count,
      SUM(oi.line_total)::NUMERIC(15, 2) AS total_spent_on_sku,
      MAX(o.created_at) AS last_purchased_at
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.order_id
    JOIN product_variants pv ON pv.variant_id = oi.variant_id
    JOIN products p ON p.product_id = pv.product_id
    JOIN colors co ON co.color_id = pv.color_id
    JOIN sizes sz ON sz.size_id = pv.size_id
    LEFT JOIN categories cat ON cat.category_id = p.category_id
    LEFT JOIN inventory inv ON inv.variant_id = pv.variant_id
    WHERE o.user_id = p_user_id
      AND o.status IN ('DELIVERED', 'COMPLETED')
      AND oi.is_gift = FALSE
    GROUP BY
      pv.variant_id, pv.sku, sz.size_code, co.name, pv.selling_price, pv.status,
      p.product_id, p.name, p.slug, p.status, cat.name, inv.quantity_available
  ),
  ranked_skus AS (
    SELECT
      s.*,
      DENSE_RANK() OVER (
        ORDER BY s.total_quantity_purchased DESC, s.order_count DESC, s.last_purchased_at DESC
      )::INTEGER AS purchase_rank
    FROM sku_stats s
  )
  SELECT
    r.variant_id,
    r.sku,
    r.size_code,
    r.color_name,
    r.current_price,
    r.product_id,
    r.product_name,
    r.product_slug,
    r.product_active,
    r.category_name,
    r.stock_quantity,
    r.total_quantity_purchased,
    r.order_count,
    r.total_spent_on_sku,
    r.last_purchased_at,
    r.purchase_rank
  FROM ranked_skus r
  WHERE r.purchase_rank <= v_limit
  ORDER BY r.purchase_rank ASC, r.total_quantity_purchased DESC, r.variant_id ASC
  LIMIT v_limit;
END;
$$;
