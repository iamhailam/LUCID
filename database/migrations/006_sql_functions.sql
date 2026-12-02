-- ==============================================================================
-- Migration 006: 8 SQL Functions (SRS §8.3, ERD §6.2)
-- Thuần tính toán / kiểm tra (Read-Only)
-- ==============================================================================

-- 1. fn_calculate_average_cost: Giá vốn bình quân gia quyền di động NUMERIC(15,4)
CREATE OR REPLACE FUNCTION fn_calculate_average_cost(
  p_old_qty INTEGER,
  p_old_cost NUMERIC,
  p_in_qty INTEGER,
  p_in_cost NUMERIC
)
RETURNS NUMERIC(15, 4)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_total_qty INTEGER;
BEGIN
  IF p_in_qty <= 0 THEN
    RETURN ROUND(COALESCE(p_old_cost, 0), 4);
  END IF;
  v_total_qty := COALESCE(p_old_qty, 0) + p_in_qty;
  IF v_total_qty <= 0 THEN
    RETURN ROUND(COALESCE(p_in_cost, 0), 4);
  END IF;
  RETURN ROUND(
    ((COALESCE(p_old_qty, 0)::NUMERIC * COALESCE(p_old_cost, 0)) + (p_in_qty::NUMERIC * COALESCE(p_in_cost, 0)))
    / v_total_qty::NUMERIC,
    4
  );
END;
$$;

-- 2. fn_get_available_stock: Tồn khả dụng theo variant_id
CREATE OR REPLACE FUNCTION fn_get_available_stock(p_variant_id BIGINT)
RETURNS INTEGER
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (SELECT quantity_available FROM inventory WHERE variant_id = p_variant_id),
    0
  );
$$;

-- 3. fn_calculate_discount: Tính mức giảm làm tròn nguyên VND (ROUND_HALF_UP), cap <= base
CREATE OR REPLACE FUNCTION fn_calculate_discount(
  p_base_amount NUMERIC,
  p_discount_type VARCHAR,
  p_discount_value NUMERIC,
  p_max_discount NUMERIC DEFAULT NULL
)
RETURNS NUMERIC(15, 2)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_discount NUMERIC := 0;
BEGIN
  IF COALESCE(p_base_amount, 0) <= 0 THEN
    RETURN 0.00;
  END IF;

  IF p_discount_type = 'PERCENT' THEN
    v_discount := ROUND(p_base_amount * COALESCE(p_discount_value, 0) / 100.0, 0);
  ELSIF p_discount_type = 'FIXED_AMOUNT' THEN
    v_discount := ROUND(COALESCE(p_discount_value, 0), 0);
  ELSIF p_discount_type = 'FREE_SHIP' THEN
    v_discount := ROUND(p_base_amount, 0);
  ELSE
    v_discount := 0;
  END IF;

  IF p_max_discount IS NOT NULL AND v_discount > p_max_discount THEN
    v_discount := ROUND(p_max_discount, 0);
  END IF;

  IF v_discount > p_base_amount THEN
    v_discount := ROUND(p_base_amount, 0);
  END IF;

  IF v_discount < 0 THEN
    v_discount := 0;
  END IF;

  RETURN ROUND(v_discount, 2);
END;
$$;

-- 4. fn_calculate_order_total: Thứ tự SRS Giá gốc -> Trực tiếp -> Voucher -> Ship -> Freeship
CREATE OR REPLACE FUNCTION fn_calculate_order_total(
  p_subtotal NUMERIC,
  p_direct_discount NUMERIC,
  p_voucher_discount NUMERIC,
  p_shipping_fee NUMERIC,
  p_shipping_discount NUMERIC
)
RETURNS NUMERIC(15, 2)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_merchandise NUMERIC;
  v_ship NUMERIC;
  v_total NUMERIC;
BEGIN
  v_merchandise := GREATEST(0, COALESCE(p_subtotal, 0) - COALESCE(p_direct_discount, 0) - COALESCE(p_voucher_discount, 0));
  v_ship := GREATEST(0, COALESCE(p_shipping_fee, 0) - COALESCE(p_shipping_discount, 0));
  v_total := ROUND(v_merchandise + v_ship, 0);
  RETURN ROUND(GREATEST(0, v_total), 2);
END;
$$;

-- 5. fn_validate_voucher: Xác thực mã voucher (hiệu lực, hạn mức tổng/mỗi khách, min_order_value)
CREATE OR REPLACE FUNCTION fn_validate_voucher(
  p_code VARCHAR,
  p_user_id BIGINT,
  p_eligible_subtotal NUMERIC,
  p_now TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  is_valid BOOLEAN,
  error_code VARCHAR,
  promotion_id BIGINT,
  voucher_id BIGINT,
  discount_type VARCHAR,
  discount_value NUMERIC,
  max_discount NUMERIC
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_rec RECORD;
  v_user_used INTEGER := 0;
BEGIN
  SELECT v.voucher_id, v.status AS v_status, v.usage_limit AS v_limit, v.usage_count AS v_used,
         p.promotion_id, p.type, p.status AS p_status, p.start_at, p.end_at,
         p.min_order_value, p.discount_type, p.discount_value, p.max_discount,
         p.usage_limit AS p_limit, p.usage_count AS p_used, p.per_user_limit
  INTO v_rec
  FROM vouchers v
  JOIN promotions p ON p.promotion_id = v.promotion_id
  WHERE v.code = UPPER(TRIM(COALESCE(p_code, '')))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'VOUCHER_NOT_FOUND'::VARCHAR, NULL::BIGINT, NULL::BIGINT, NULL::VARCHAR, NULL::NUMERIC, NULL::NUMERIC;
    RETURN;
  END IF;

  IF v_rec.type <> 'VOUCHER' OR v_rec.v_status <> 'ACTIVE' OR v_rec.p_status <> 'ACTIVE' THEN
    RETURN QUERY SELECT FALSE, 'VOUCHER_INACTIVE'::VARCHAR, v_rec.promotion_id, v_rec.voucher_id, v_rec.discount_type, v_rec.discount_value, v_rec.max_discount;
    RETURN;
  END IF;

  IF p_now < v_rec.start_at OR p_now > v_rec.end_at THEN
    RETURN QUERY SELECT FALSE, 'VOUCHER_EXPIRED'::VARCHAR, v_rec.promotion_id, v_rec.voucher_id, v_rec.discount_type, v_rec.discount_value, v_rec.max_discount;
    RETURN;
  END IF;

  IF (v_rec.v_limit IS NOT NULL AND v_rec.v_used >= v_rec.v_limit)
     OR (v_rec.p_limit IS NOT NULL AND v_rec.p_used >= v_rec.p_limit) THEN
    RETURN QUERY SELECT FALSE, 'VOUCHER_LIMIT_EXCEEDED'::VARCHAR, v_rec.promotion_id, v_rec.voucher_id, v_rec.discount_type, v_rec.discount_value, v_rec.max_discount;
    RETURN;
  END IF;

  IF v_rec.per_user_limit IS NOT NULL AND p_user_id IS NOT NULL THEN
    SELECT COUNT(*)::INTEGER INTO v_user_used
    FROM promotion_usages pu
    WHERE pu.promotion_id = v_rec.promotion_id
      AND pu.user_id = p_user_id
      AND pu.status = 'APPLIED';
    IF v_user_used >= v_rec.per_user_limit THEN
      RETURN QUERY SELECT FALSE, 'VOUCHER_PER_USER_LIMIT_EXCEEDED'::VARCHAR, v_rec.promotion_id, v_rec.voucher_id, v_rec.discount_type, v_rec.discount_value, v_rec.max_discount;
      RETURN;
    END IF;
  END IF;

  IF COALESCE(p_eligible_subtotal, 0) < v_rec.min_order_value THEN
    RETURN QUERY SELECT FALSE, 'VOUCHER_MIN_ORDER_NOT_MET'::VARCHAR, v_rec.promotion_id, v_rec.voucher_id, v_rec.discount_type, v_rec.discount_value, v_rec.max_discount;
    RETURN;
  END IF;

  RETURN QUERY SELECT TRUE, NULL::VARCHAR, v_rec.promotion_id, v_rec.voucher_id, v_rec.discount_type, v_rec.discount_value, v_rec.max_discount;
END;
$$;

-- 6. fn_check_return_eligibility: Kiểm tra điều kiện đổi/trả trong 7 ngày từ delivered_at (BR-40, TC-12)
CREATE OR REPLACE FUNCTION fn_check_return_eligibility(
  p_order_id BIGINT,
  p_user_id BIGINT,
  p_now TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  is_eligible BOOLEAN,
  error_code VARCHAR,
  deadline_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_order RECORD;
  v_deadline TIMESTAMPTZ;
BEGIN
  SELECT order_id, user_id, status, delivered_at
  INTO v_order
  FROM orders
  WHERE order_id = p_order_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'ORDER_NOT_FOUND'::VARCHAR, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF p_user_id IS NOT NULL AND v_order.user_id <> p_user_id THEN
    RETURN QUERY SELECT FALSE, 'FORBIDDEN'::VARCHAR, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_order.status NOT IN ('DELIVERED', 'COMPLETED') OR v_order.delivered_at IS NULL THEN
    RETURN QUERY SELECT FALSE, 'ORDER_NOT_DELIVERED'::VARCHAR, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  v_deadline := v_order.delivered_at + INTERVAL '7 days';
  IF p_now > v_deadline THEN
    RETURN QUERY SELECT FALSE, 'RETURN_WINDOW_EXPIRED'::VARCHAR, v_deadline;
    RETURN;
  END IF;

  RETURN QUERY SELECT TRUE, NULL::VARCHAR, v_deadline;
END;
$$;

-- 7. fn_check_review_eligibility: Chỉ khách đã mua & đơn DELIVERED/COMPLETED (BR-49, BR-51, TC-14)
CREATE OR REPLACE FUNCTION fn_check_review_eligibility(
  p_order_item_id BIGINT,
  p_user_id BIGINT
)
RETURNS TABLE (
  is_eligible BOOLEAN,
  error_code VARCHAR
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_rec RECORD;
BEGIN
  SELECT oi.order_item_id, oi.is_gift, o.user_id, o.status,
         EXISTS (SELECT 1 FROM reviews r WHERE r.order_item_id = oi.order_item_id) AS has_review
  INTO v_rec
  FROM order_items oi
  JOIN orders o ON o.order_id = oi.order_id
  WHERE oi.order_item_id = p_order_item_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'ORDER_ITEM_NOT_FOUND'::VARCHAR;
    RETURN;
  END IF;

  IF v_rec.user_id <> p_user_id THEN
    RETURN QUERY SELECT FALSE, 'FORBIDDEN'::VARCHAR;
    RETURN;
  END IF;

  IF v_rec.status NOT IN ('DELIVERED', 'COMPLETED') THEN
    RETURN QUERY SELECT FALSE, 'REVIEW_NOT_ELIGIBLE'::VARCHAR;
    RETURN;
  END IF;

  IF v_rec.is_gift THEN
    RETURN QUERY SELECT FALSE, 'GIFT_ITEM_NOT_REVIEWABLE'::VARCHAR;
    RETURN;
  END IF;

  IF v_rec.has_review THEN
    RETURN QUERY SELECT FALSE, 'REVIEW_ALREADY_EXISTS'::VARCHAR;
    RETURN;
  END IF;

  RETURN QUERY SELECT TRUE, NULL::VARCHAR;
END;
$$;

-- 8. fn_calculate_refund: Tính hoàn tiền theo phân bổ voucher, khấu trừ quà & phí ship (DEC-13..15)
CREATE OR REPLACE FUNCTION fn_calculate_refund(p_return_id BIGINT)
RETURNS TABLE (
  merchandise_refund NUMERIC(15, 2),
  shipping_refund NUMERIC(15, 2),
  gift_deduction NUMERIC(15, 2),
  total_refund NUMERIC(15, 2)
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_ret RECORD;
  v_order RECORD;
  v_merch NUMERIC := 0;
  v_gift_deduct NUMERIC := 0;
  v_ship NUMERIC := 0;
  v_total_ordered_paid_qty INTEGER := 0;
  v_total_accepted_paid_qty INTEGER := 0;
  v_already_refunded_ship NUMERIC := 0;
BEGIN
  SELECT * INTO v_ret FROM returns WHERE return_id = p_return_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2), 0.00::NUMERIC(15,2);
    RETURN;
  END IF;

  SELECT * INTO v_order FROM orders WHERE order_id = v_ret.order_id;

  SELECT
    COALESCE(SUM(
      CASE
        WHEN ri.accepted_qty <= 0 OR oi.is_gift THEN 0
        WHEN ri.accepted_qty = oi.quantity THEN oi.line_total
        ELSE ROUND((oi.line_total * ri.accepted_qty::NUMERIC) / oi.quantity::NUMERIC, 0)
      END
    ), 0),
    COALESCE(SUM(ri.gift_deduction_amount), 0)
  INTO v_merch, v_gift_deduct
  FROM return_items ri
  JOIN order_items oi ON oi.order_item_id = ri.order_item_id
  WHERE ri.return_id = p_return_id;

  v_merch := GREATEST(0, ROUND(v_merch - v_gift_deduct, 0));

  -- Hoàn phí ship chỉ khi trả toàn bộ hàng bán do lỗi cửa hàng (DEC-14)
  IF v_ret.is_store_fault AND v_ret.type = 'RETURN' THEN
    SELECT COALESCE(SUM(quantity), 0)::INTEGER INTO v_total_ordered_paid_qty
    FROM order_items WHERE order_id = v_ret.order_id AND is_gift = FALSE;

    SELECT COALESCE(SUM(ri.accepted_qty), 0)::INTEGER INTO v_total_accepted_paid_qty
    FROM return_items ri
    JOIN returns r ON r.return_id = ri.return_id
    JOIN order_items oi ON oi.order_item_id = ri.order_item_id
    WHERE r.order_id = v_ret.order_id
      AND r.status IN ('INSPECTED', 'RESOLVED')
      AND oi.is_gift = FALSE;

    SELECT COALESCE(SUM(rf.shipping_amount), 0) INTO v_already_refunded_ship
    FROM refunds rf
    JOIN returns r ON r.return_id = rf.return_id
    WHERE r.order_id = v_ret.order_id AND rf.status = 'COMPLETED';

    IF v_total_ordered_paid_qty > 0 AND v_total_accepted_paid_qty >= v_total_ordered_paid_qty THEN
      v_ship := GREATEST(0, (v_order.shipping_fee - v_order.shipping_discount) - v_already_refunded_ship);
    END IF;
  END IF;

  RETURN QUERY SELECT
    ROUND(v_merch, 2)::NUMERIC(15, 2),
    ROUND(v_ship, 2)::NUMERIC(15, 2),
    ROUND(v_gift_deduct, 2)::NUMERIC(15, 2),
    ROUND(v_merch + v_ship, 2)::NUMERIC(15, 2);
END;
$$;
