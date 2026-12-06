-- ==============================================================================
-- Migration 013: Final Audit Remediation & PostgreSQL Security Hardening
-- Resolves: C-01, C-02, C-03, H-02, H-04, H-05, H-09, H-10, H-11, H-12,
--           M-09, M-10, M-11, L-01, L-04
-- Compatible with local PostgreSQL 16 and Supabase PostgreSQL 17.
-- Never edits already-applied migrations 001..012.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Schema Adjustments (M-11, L-01, C-03, H-12)
-- ------------------------------------------------------------------------------

-- M-11: Widen schema_migrations.version if table exists in public
DO $$
BEGIN
  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    ALTER TABLE public.schema_migrations ALTER COLUMN version TYPE VARCHAR(120);
  END IF;
END;
$$;

-- L-01: Scope ON DELETE SET NULL on product_images composite FK to (variant_id) only
ALTER TABLE product_images
  DROP CONSTRAINT IF EXISTS fk_product_images_variant_same_product;

ALTER TABLE product_images
  ADD CONSTRAINT fk_product_images_variant_same_product
  FOREIGN KEY (product_id, variant_id)
  REFERENCES product_variants(product_id, variant_id)
  ON DELETE SET NULL (variant_id);

-- C-03: Support chain-allocated refunds and automatic exchange-credit refunds
--       when staff cancels a replacement order.
ALTER TABLE refunds
  ADD COLUMN IF NOT EXISTS cancelled_replacement_order_id BIGINT
    REFERENCES orders(order_id) ON DELETE RESTRICT;

ALTER TABLE refunds
  DROP CONSTRAINT IF EXISTS refunds_return_id_key;

ALTER TABLE refunds
  ALTER COLUMN return_id DROP NOT NULL;

ALTER TABLE refunds
  DROP CONSTRAINT IF EXISTS chk_refunds_source_required;

ALTER TABLE refunds
  ADD CONSTRAINT chk_refunds_source_required
  CHECK (return_id IS NOT NULL OR cancelled_replacement_order_id IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_refunds_return_payment_normal
  ON refunds (return_id, payment_id)
  WHERE cancelled_replacement_order_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_refunds_cancelled_replacement_payment
  ON refunds (cancelled_replacement_order_id, payment_id)
  WHERE cancelled_replacement_order_id IS NOT NULL;

-- H-12: Prevent duplicate order_item_id inside the same stock_issue
CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_issue_items_issue_order_item
  ON stock_issue_items (issue_id, order_item_id)
  WHERE order_item_id IS NOT NULL;

-- M-11: Add 8 missing hot-path FK indexes used by stored procedures & views
CREATE INDEX IF NOT EXISTS idx_promotion_usages_order_id ON promotion_usages (order_id);
CREATE INDEX IF NOT EXISTS idx_stock_issue_items_issue_id ON stock_issue_items (issue_id);
CREATE INDEX IF NOT EXISTS idx_refunds_payment_id ON refunds (payment_id);
CREATE INDEX IF NOT EXISTS idx_promotion_products_variant_id ON promotion_products (variant_id);
CREATE INDEX IF NOT EXISTS idx_promotion_gifts_buy_variant_id ON promotion_gifts (buy_variant_id);
CREATE INDEX IF NOT EXISTS idx_return_status_history_return_time ON return_status_history (return_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON reviews (user_id);
CREATE INDEX IF NOT EXISTS idx_vouchers_promotion_id ON vouchers (promotion_id);

-- ------------------------------------------------------------------------------
-- 2. Functions Hardening & Unified Financial Logic (C-01, C-02, C-03, M-09, M-10)
-- ------------------------------------------------------------------------------

-- Harden untouched functions from 001 and 006 with explicit search_path
ALTER FUNCTION fn_set_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION fn_get_available_stock(BIGINT) SET search_path = public, pg_temp;
ALTER FUNCTION fn_calculate_discount(NUMERIC, VARCHAR, NUMERIC, NUMERIC) SET search_path = public, pg_temp;
ALTER FUNCTION fn_calculate_order_total(NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) SET search_path = public, pg_temp;

-- M-10: Guard NULL p_in_qty
CREATE OR REPLACE FUNCTION fn_calculate_average_cost(
  p_old_qty INTEGER,
  p_old_cost NUMERIC,
  p_in_qty INTEGER,
  p_in_cost NUMERIC
)
RETURNS NUMERIC(15, 4)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total_qty INTEGER;
BEGIN
  IF COALESCE(p_in_qty, 0) <= 0 THEN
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

-- M-10: Guard NULL p_now with COALESCE(p_now, NOW())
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
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rec RECORD;
  v_user_used INTEGER := 0;
  v_now TIMESTAMPTZ := COALESCE(p_now, NOW());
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

  IF v_now < v_rec.start_at OR v_now > v_rec.end_at THEN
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

-- C-03 & M-10: Require collected COD before return/exchange & guard NULL/backdated timestamps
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
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_pay RECORD;
  v_deadline TIMESTAMPTZ;
  v_now TIMESTAMPTZ := COALESCE(p_now, NOW());
BEGIN
  SELECT order_id, user_id, status, delivered_at, replacement_for_order_id
  INTO v_order
  FROM orders
  WHERE order_id = p_order_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'ORDER_NOT_FOUND'::VARCHAR, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF p_user_id IS NOT NULL AND v_order.user_id IS DISTINCT FROM p_user_id THEN
    RETURN QUERY SELECT FALSE, 'FORBIDDEN'::VARCHAR, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_order.status NOT IN ('DELIVERED', 'COMPLETED') OR v_order.delivered_at IS NULL THEN
    RETURN QUERY SELECT FALSE, 'ORDER_NOT_DELIVERED'::VARCHAR, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT payment_id, status, collected_at
  INTO v_pay
  FROM payments
  WHERE order_id = p_order_id;

  IF NOT FOUND
     OR v_pay.collected_at IS NULL
     OR NOT (
       v_pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED')
       OR (v_order.replacement_for_order_id IS NOT NULL AND v_pay.status = 'REFUNDED')
     ) THEN
    RETURN QUERY SELECT FALSE, 'PAYMENT_NOT_COLLECTED'::VARCHAR, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_now < v_order.delivered_at THEN
    RETURN QUERY SELECT FALSE, 'ORDER_NOT_DELIVERED'::VARCHAR, v_order.delivered_at + INTERVAL '7 days';
    RETURN;
  END IF;

  v_deadline := v_order.delivered_at + INTERVAL '7 days';
  IF v_now > v_deadline THEN
    RETURN QUERY SELECT FALSE, 'RETURN_WINDOW_EXPIRED'::VARCHAR, v_deadline;
    RETURN;
  END IF;

  RETURN QUERY SELECT TRUE, NULL::VARCHAR, v_deadline;
END;
$$;

-- M-10: Use IS DISTINCT FROM for p_user_id NULL safety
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
SET search_path = public, pg_temp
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

  IF v_rec.user_id IS DISTINCT FROM p_user_id THEN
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

-- C-02: Automated BUY_X_GET_Y gift clawback calculation per DEC-15
-- Evaluates lost gift entitlement cumulatively up to and including p_return_id,
-- subtracting any gift deductions already applied on strictly prior returns.
CREATE OR REPLACE FUNCTION fn_calculate_return_gift_deduction(p_return_id BIGINT)
RETURNS NUMERIC(15, 2)
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ret RECORD;
  v_gift RECORD;
  v_rule RECORD;
  v_rule_count INTEGER;
  v_promo_cap INTEGER;
  v_entitled_after INTEGER;
  v_remaining_buy_qty INTEGER;
  v_ordered_paid_total INTEGER;
  v_returned_paid_total INTEGER;
  v_required_gift_returns INTEGER;
  v_returned_gift_qty INTEGER;
  v_missing_gift_qty INTEGER;
  v_cum_deduction NUMERIC := 0;
  v_prior_deduction NUMERIC := 0;
BEGIN
  SELECT * INTO v_ret FROM returns WHERE return_id = p_return_id;
  IF NOT FOUND THEN
    RETURN 0.00;
  END IF;

  -- Check if this return has any accepted paid items at all
  IF NOT EXISTS (
    SELECT 1
    FROM return_items ri
    JOIN order_items oi ON oi.order_item_id = ri.order_item_id
    WHERE ri.return_id = p_return_id
      AND oi.is_gift = FALSE
      AND ri.accepted_qty > 0
  ) THEN
    RETURN 0.00;
  END IF;

  -- Sum gift items on the order grouped by (source_promotion_id, variant_id, gift_reference_price)
  FOR v_gift IN
    SELECT oi.order_item_id AS gift_order_item_id,
           oi.source_promotion_id,
           oi.variant_id AS gift_variant_id,
           oi.quantity AS ordered_gift_qty,
           oi.gift_reference_price
    FROM order_items oi
    WHERE oi.order_id = v_ret.order_id
      AND oi.is_gift = TRUE
      AND oi.quantity > 0
      AND oi.gift_reference_price > 0
    ORDER BY oi.order_item_id ASC
  LOOP
    v_rule_count := 0;
    v_entitled_after := 0;
    v_promo_cap := NULL;

    IF v_gift.source_promotion_id IS NOT NULL THEN
      FOR v_rule IN
        SELECT pg.buy_variant_id, pg.buy_qty, pg.gift_qty, pg.max_gift_per_order,
               COALESCE(SUM(oi_buy.quantity), 0)::INTEGER AS ordered_buy_qty
        FROM promotion_gifts pg
        JOIN order_items oi_buy
          ON oi_buy.order_id = v_ret.order_id
         AND oi_buy.is_gift = FALSE
         AND oi_buy.variant_id = pg.buy_variant_id
        WHERE pg.promotion_id = v_gift.source_promotion_id
          AND pg.gift_variant_id = v_gift.gift_variant_id
        GROUP BY pg.buy_variant_id, pg.buy_qty, pg.gift_qty, pg.max_gift_per_order
      LOOP
        v_rule_count := v_rule_count + 1;
        IF v_rule.max_gift_per_order IS NOT NULL THEN
          v_promo_cap := CASE
            WHEN v_promo_cap IS NULL THEN v_rule.max_gift_per_order
            ELSE LEAST(v_promo_cap, v_rule.max_gift_per_order)
          END;
        END IF;

        -- Count accepted returned qty for this buy_variant_id up to & including p_return_id.
        -- For EXCHANGE into another qualifying buy_variant_id of the same promo, treat as retained.
        SELECT GREATEST(
          0,
          v_rule.ordered_buy_qty - COALESCE(SUM(
            CASE
              WHEN r.type = 'EXCHANGE'
                   AND ri.exchange_variant_id IS NOT NULL
                   AND EXISTS (
                     SELECT 1
                     FROM promotion_gifts pg2
                     WHERE pg2.promotion_id = v_gift.source_promotion_id
                       AND pg2.buy_variant_id = ri.exchange_variant_id
                   ) THEN 0
              ELSE ri.accepted_qty
            END
          ), 0)::INTEGER
        )
        INTO v_remaining_buy_qty
        FROM return_items ri
        JOIN returns r ON r.return_id = ri.return_id
        JOIN order_items oi_b ON oi_b.order_item_id = ri.order_item_id
        WHERE r.order_id = v_ret.order_id
          AND oi_b.is_gift = FALSE
          AND oi_b.variant_id = v_rule.buy_variant_id
          AND (
            r.return_id = p_return_id
            OR (
              r.status IN ('INSPECTED', 'RESOLVED')
              AND r.inspected_at IS NOT NULL
              AND (
                v_ret.inspected_at IS NULL
                OR r.inspected_at < v_ret.inspected_at
                OR (r.inspected_at = v_ret.inspected_at AND r.return_id < p_return_id)
              )
            )
          );

        v_entitled_after := v_entitled_after
          + LEAST(
              COALESCE(v_rule.max_gift_per_order, 2147483647),
              (v_remaining_buy_qty / v_rule.buy_qty) * v_rule.gift_qty
            );
      END LOOP;

      IF v_promo_cap IS NOT NULL THEN
        v_entitled_after := LEAST(v_entitled_after, v_promo_cap);
      END IF;
    END IF;

    -- Fallback if promotion_gifts rule was removed after order creation
    IF v_rule_count = 0 THEN
      SELECT COALESCE(SUM(quantity), 0)::INTEGER INTO v_ordered_paid_total
      FROM order_items WHERE order_id = v_ret.order_id AND is_gift = FALSE;

      SELECT COALESCE(SUM(ri.accepted_qty), 0)::INTEGER INTO v_returned_paid_total
      FROM return_items ri
      JOIN returns r ON r.return_id = ri.return_id
      JOIN order_items oi_b ON oi_b.order_item_id = ri.order_item_id
      WHERE r.order_id = v_ret.order_id
        AND oi_b.is_gift = FALSE
        AND (
          r.return_id = p_return_id
          OR (
            r.status IN ('INSPECTED', 'RESOLVED')
            AND r.inspected_at IS NOT NULL
            AND (
              v_ret.inspected_at IS NULL
              OR r.inspected_at < v_ret.inspected_at
              OR (r.inspected_at = v_ret.inspected_at AND r.return_id < p_return_id)
            )
          )
        );

      IF v_ordered_paid_total <= 0 OR v_returned_paid_total >= v_ordered_paid_total THEN
        v_entitled_after := 0;
      ELSE
        v_entitled_after := FLOOR(
          v_gift.ordered_gift_qty::NUMERIC
          * GREATEST(0, v_ordered_paid_total - v_returned_paid_total)::NUMERIC
          / v_ordered_paid_total::NUMERIC
        )::INTEGER;
      END IF;
    END IF;

    v_entitled_after := LEAST(v_gift.ordered_gift_qty, GREATEST(0, v_entitled_after));
    v_required_gift_returns := GREATEST(0, v_gift.ordered_gift_qty - v_entitled_after);

    -- Count gifts validly returned (GOOD, or DEFECTIVE_STORE when is_store_fault = TRUE per DEC-15)
    SELECT COALESCE(SUM(ri.accepted_qty), 0)::INTEGER INTO v_returned_gift_qty
    FROM return_items ri
    JOIN returns r ON r.return_id = ri.return_id
    WHERE ri.order_item_id = v_gift.gift_order_item_id
      AND (
        ri.condition = 'GOOD'
        OR (ri.condition = 'DEFECTIVE_STORE' AND r.is_store_fault = TRUE)
      )
      AND (
        r.return_id = p_return_id
        OR (
          r.status IN ('INSPECTED', 'RESOLVED')
          AND r.inspected_at IS NOT NULL
          AND (
            v_ret.inspected_at IS NULL
            OR r.inspected_at < v_ret.inspected_at
            OR (r.inspected_at = v_ret.inspected_at AND r.return_id < p_return_id)
          )
        )
      );

    v_missing_gift_qty := GREATEST(0, v_required_gift_returns - v_returned_gift_qty);
    v_cum_deduction := v_cum_deduction + ROUND(v_missing_gift_qty::NUMERIC * v_gift.gift_reference_price, 0);
  END LOOP;

  -- Subtract gift deductions already recorded on strictly prior inspected/resolved returns
  SELECT COALESCE(SUM(ri.gift_deduction_amount), 0) INTO v_prior_deduction
  FROM return_items ri
  JOIN returns r ON r.return_id = ri.return_id
  WHERE r.order_id = v_ret.order_id
    AND r.return_id <> p_return_id
    AND r.status IN ('INSPECTED', 'RESOLVED')
    AND r.inspected_at IS NOT NULL
    AND (
      v_ret.inspected_at IS NULL
      OR r.inspected_at < v_ret.inspected_at
      OR (r.inspected_at = v_ret.inspected_at AND r.return_id < p_return_id)
    );

  RETURN ROUND(GREATEST(0, v_cum_deduction - v_prior_deduction), 2)::NUMERIC(15, 2);
END;
$$;

-- C-01, C-02, C-03: Single-source-of-truth cumulative refund calculator
CREATE OR REPLACE FUNCTION fn_calculate_refund(p_return_id BIGINT)
RETURNS TABLE (
  merchandise_refund NUMERIC(15, 2),
  shipping_refund NUMERIC(15, 2),
  gift_deduction NUMERIC(15, 2),
  total_refund NUMERIC(15, 2)
)
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ret RECORD;
  v_order RECORD;
  v_gross_merch NUMERIC := 0;
  v_manual_gift_deduct NUMERIC := 0;
  v_auto_gift_deduct NUMERIC := 0;
  v_gift_deduct NUMERIC := 0;
  v_merch NUMERIC := 0;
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

  -- C-01: Cumulative per-order-item rounding using strict (inspected_at, return_id) total order
  WITH prior_qty_by_oi AS (
    SELECT ri2.order_item_id,
           COALESCE(SUM(ri2.accepted_qty), 0)::INTEGER AS prior_qty
    FROM return_items ri2
    JOIN returns r2 ON r2.return_id = ri2.return_id
    WHERE r2.order_id = v_ret.order_id
      AND r2.return_id <> p_return_id
      AND r2.status IN ('INSPECTED', 'RESOLVED')
      AND r2.inspected_at IS NOT NULL
      AND (
        v_ret.inspected_at IS NULL
        OR r2.inspected_at < v_ret.inspected_at
        OR (r2.inspected_at = v_ret.inspected_at AND r2.return_id < p_return_id)
      )
    GROUP BY ri2.order_item_id
  ),
  line_calc AS (
    SELECT
      ri.return_item_id,
      ri.gift_deduction_amount,
      CASE
        WHEN ri.accepted_qty <= 0 OR oi.is_gift THEN 0::NUMERIC
        ELSE GREATEST(
          0::NUMERIC,
          (
            CASE
              WHEN (COALESCE(pq.prior_qty, 0) + ri.accepted_qty) >= oi.quantity THEN oi.line_total
              ELSE ROUND((oi.line_total * (COALESCE(pq.prior_qty, 0) + ri.accepted_qty)::NUMERIC) / oi.quantity::NUMERIC, 0)
            END
          ) - (
            CASE
              WHEN COALESCE(pq.prior_qty, 0) <= 0 THEN 0::NUMERIC
              WHEN COALESCE(pq.prior_qty, 0) >= oi.quantity THEN oi.line_total
              ELSE ROUND((oi.line_total * COALESCE(pq.prior_qty, 0)::NUMERIC) / oi.quantity::NUMERIC, 0)
            END
          )
        )
      END AS gross_line_refund
    FROM return_items ri
    JOIN order_items oi ON oi.order_item_id = ri.order_item_id
    LEFT JOIN prior_qty_by_oi pq ON pq.order_item_id = ri.order_item_id
    WHERE ri.return_id = p_return_id
  )
  SELECT COALESCE(SUM(gross_line_refund), 0),
         COALESCE(SUM(gift_deduction_amount), 0)
  INTO v_gross_merch, v_manual_gift_deduct
  FROM line_calc;

  -- C-02: Combine automated BUY_X_GET_Y gift clawback with manual staff adjustment
  v_auto_gift_deduct := fn_calculate_return_gift_deduction(p_return_id);
  v_gift_deduct := ROUND(GREATEST(v_manual_gift_deduct, v_auto_gift_deduct), 0);

  v_merch := GREATEST(0, ROUND(v_gross_merch - v_gift_deduct, 0));

  -- C-03 / DEC-14: Refund shipping ONLY when 100% of paid items are returned via store-fault RETURN
  IF v_ret.is_store_fault AND v_ret.type = 'RETURN' THEN
    SELECT COALESCE(SUM(quantity), 0)::INTEGER INTO v_total_ordered_paid_qty
    FROM order_items WHERE order_id = v_ret.order_id AND is_gift = FALSE;

    SELECT COALESCE(SUM(ri.accepted_qty), 0)::INTEGER INTO v_total_accepted_paid_qty
    FROM return_items ri
    JOIN returns r ON r.return_id = ri.return_id
    JOIN order_items oi ON oi.order_item_id = ri.order_item_id
    WHERE r.order_id = v_ret.order_id
      AND (r.status IN ('INSPECTED', 'RESOLVED') OR r.return_id = p_return_id)
      AND r.type = 'RETURN'
      AND r.is_store_fault = TRUE
      AND oi.is_gift = FALSE;

    SELECT COALESCE(SUM(rf.shipping_amount), 0) INTO v_already_refunded_ship
    FROM refunds rf
    JOIN returns r ON r.return_id = rf.return_id
    WHERE r.order_id = v_ret.order_id
      AND rf.cancelled_replacement_order_id IS NULL
      AND rf.status = 'COMPLETED';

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

-- ------------------------------------------------------------------------------
-- 3. Stored Procedures Hardening (C-03, H-02, H-04, H-05, H-09, H-12, M-09, M-10)
-- ------------------------------------------------------------------------------

-- 3.1 sp_receive_stock (search_path + guaranteed GUC reset)
CREATE OR REPLACE PROCEDURE sp_receive_stock(
  p_receipt_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_receipt RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_new_cost NUMERIC(15, 4);
  v_new_on_hand INTEGER;
  v_item_count INTEGER := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  BEGIN
    SELECT * INTO v_receipt FROM stock_receipts WHERE receipt_id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RECEIPT_NOT_FOUND::Phiếu nhập kho không tồn tại.';
    END IF;
    IF v_receipt.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'RECEIPT_ALREADY_POSTED::Phiếu nhập kho đã được chốt hoặc đã hủy, không thể chốt lại.';
    END IF;

    FOR v_item IN
      SELECT sri.variant_id, sri.quantity, sri.unit_cost
      FROM stock_receipt_items sri
      WHERE sri.receipt_id = p_receipt_id
      ORDER BY sri.variant_id ASC
    LOOP
      v_item_count := v_item_count + 1;
      SELECT * INTO v_inv FROM inventory WHERE variant_id = v_item.variant_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy bản ghi tồn kho cho biến thể %.', v_item.variant_id;
      END IF;

      v_new_cost := fn_calculate_average_cost(v_inv.quantity_on_hand, v_inv.average_cost, v_item.quantity, v_item.unit_cost);
      v_new_on_hand := v_inv.quantity_on_hand + v_item.quantity;

      UPDATE inventory
      SET quantity_on_hand = v_new_on_hand,
          average_cost = v_new_cost
      WHERE variant_id = v_item.variant_id;

      INSERT INTO stock_movements (
        variant_id, movement_type, delta_on_hand, delta_reserved,
        balance_on_hand_after, balance_reserved_after, unit_cost,
        source_type, receipt_id, actor_id, note
      ) VALUES (
        v_item.variant_id, 'RECEIPT', v_item.quantity, 0,
        v_new_on_hand, v_inv.quantity_reserved, v_item.unit_cost,
        'STOCK_RECEIPT', p_receipt_id, p_actor_id, 'Chốt phiếu nhập kho ' || v_receipt.receipt_code
      );
    END LOOP;

    IF v_item_count = 0 THEN
      RAISE EXCEPTION 'EMPTY_RECEIPT::Phiếu nhập kho phải có ít nhất một dòng sản phẩm.';
    END IF;

    UPDATE stock_receipts
    SET status = 'POSTED',
        posted_by = p_actor_id,
        posted_at = NOW()
    WHERE receipt_id = p_receipt_id;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
    RAISE;
  END;
  PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
END;
$$;

-- 3.2 sp_issue_stock (H-12 1-1 order_items validation + search_path + GUC reset)
CREATE OR REPLACE PROCEDURE sp_issue_stock(
  p_issue_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_issue RECORD;
  v_order RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_new_on_hand INTEGER;
  v_new_reserved INTEGER;
  v_item_count INTEGER := 0;
  v_order_item_count INTEGER := 0;
  v_mismatch_count INTEGER := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  BEGIN
    SELECT * INTO v_issue FROM stock_issues WHERE issue_id = p_issue_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ISSUE_NOT_FOUND::Phiếu xuất kho không tồn tại.';
    END IF;
    IF v_issue.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'ISSUE_ALREADY_POSTED::Phiếu xuất kho đã được chốt hoặc đã hủy.';
    END IF;

    IF v_issue.issue_type = 'ORDER_FULFILLMENT' THEN
      SELECT * INTO v_order FROM orders WHERE order_id = v_issue.order_id FOR UPDATE;
      IF NOT FOUND OR v_order.status <> 'PACKING' THEN
        RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ được xuất kho cho đơn hàng đang ở trạng thái PACKING.';
      END IF;
      IF EXISTS (SELECT 1 FROM stock_issues WHERE order_id = v_issue.order_id AND status = 'POSTED') THEN
        RAISE EXCEPTION 'ORDER_ALREADY_ISSUED::Đơn hàng này đã được xuất kho trước đó.';
      END IF;

      -- H-12: Verify stock_issue_items matches order_items 1-to-1
      SELECT COUNT(*)::INTEGER INTO v_order_item_count
      FROM order_items WHERE order_id = v_issue.order_id;

      SELECT COUNT(*)::INTEGER INTO v_mismatch_count
      FROM (
        SELECT oi.order_item_id, oi.variant_id, oi.quantity
        FROM order_items oi
        WHERE oi.order_id = v_issue.order_id
        EXCEPT
        SELECT sii.order_item_id, sii.variant_id, sii.quantity
        FROM stock_issue_items sii
        WHERE sii.issue_id = p_issue_id
      ) diff1;

      IF v_order_item_count = 0
         OR v_mismatch_count > 0
         OR (SELECT COUNT(*)::INTEGER FROM stock_issue_items WHERE issue_id = p_issue_id) <> v_order_item_count
         OR EXISTS (
           SELECT 1 FROM stock_issue_items sii
           WHERE sii.issue_id = p_issue_id AND sii.order_item_id IS NULL
         ) THEN
        RAISE EXCEPTION 'ISSUE_ITEMS_MISMATCH_ORDER::Chi tiết phiếu xuất phải khớp chính xác 1-1 với các dòng sản phẩm của đơn hàng.';
      END IF;
    END IF;

    FOR v_item IN
      SELECT sii.issue_item_id, sii.variant_id, sii.order_item_id, sii.quantity
      FROM stock_issue_items sii
      WHERE sii.issue_id = p_issue_id
      ORDER BY sii.variant_id ASC, sii.issue_item_id ASC
    LOOP
      v_item_count := v_item_count + 1;
      SELECT * INTO v_inv FROM inventory WHERE variant_id = v_item.variant_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy tồn kho cho biến thể %.', v_item.variant_id;
      END IF;

      IF v_issue.issue_type = 'ORDER_FULFILLMENT' THEN
        IF v_inv.quantity_reserved < v_item.quantity OR v_inv.quantity_on_hand < v_item.quantity THEN
          RAISE EXCEPTION 'INSUFFICIENT_STOCK::Tồn giữ hoặc tồn thực tế không đủ để xuất đơn hàng.';
        END IF;
        v_new_on_hand := v_inv.quantity_on_hand - v_item.quantity;
        v_new_reserved := v_inv.quantity_reserved - v_item.quantity;

        UPDATE inventory
        SET quantity_on_hand = v_new_on_hand,
            quantity_reserved = v_new_reserved
        WHERE variant_id = v_item.variant_id;

        UPDATE stock_issue_items SET unit_cost = v_inv.average_cost WHERE issue_item_id = v_item.issue_item_id;
        IF v_item.order_item_id IS NOT NULL THEN
          UPDATE order_items SET unit_cost = v_inv.average_cost WHERE order_item_id = v_item.order_item_id;
        END IF;

        INSERT INTO stock_movements (
          variant_id, movement_type, delta_on_hand, delta_reserved,
          balance_on_hand_after, balance_reserved_after, unit_cost,
          source_type, issue_id, actor_id, note
        ) VALUES (
          v_item.variant_id, 'ORDER_ISSUE', -v_item.quantity, -v_item.quantity,
          v_new_on_hand, v_new_reserved, v_inv.average_cost,
          'STOCK_ISSUE', p_issue_id, p_actor_id, 'Xuất kho theo đơn hàng ' || v_issue.issue_code
        );
      ELSE
        IF v_inv.quantity_available < v_item.quantity THEN
          RAISE EXCEPTION 'INSUFFICIENT_AVAILABLE_STOCK::Tồn khả dụng không đủ để xuất ngoài đơn (không được chạm tồn đang giữ).';
        END IF;
        v_new_on_hand := v_inv.quantity_on_hand - v_item.quantity;

        UPDATE inventory
        SET quantity_on_hand = v_new_on_hand
        WHERE variant_id = v_item.variant_id;

        UPDATE stock_issue_items SET unit_cost = v_inv.average_cost WHERE issue_item_id = v_item.issue_item_id;

        INSERT INTO stock_movements (
          variant_id, movement_type, delta_on_hand, delta_reserved,
          balance_on_hand_after, balance_reserved_after, unit_cost,
          source_type, issue_id, actor_id, note
        ) VALUES (
          v_item.variant_id, 'MANUAL_ISSUE', -v_item.quantity, 0,
          v_new_on_hand, v_inv.quantity_reserved, v_inv.average_cost,
          'STOCK_ISSUE', p_issue_id, p_actor_id, COALESCE(v_issue.reason, 'Xuất kho ngoài đơn')
        );
      END IF;
    END LOOP;

    IF v_item_count = 0 THEN
      RAISE EXCEPTION 'EMPTY_ISSUE::Phiếu xuất kho phải có ít nhất một dòng sản phẩm.';
    END IF;

    UPDATE stock_issues
    SET status = 'POSTED',
        posted_by = p_actor_id,
        posted_at = NOW()
    WHERE issue_id = p_issue_id;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
    RAISE;
  END;
  PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
END;
$$;

-- 3.3 sp_adjust_inventory (search_path + guaranteed GUC reset)
CREATE OR REPLACE PROCEDURE sp_adjust_inventory(
  p_check_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_chk RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_delta INTEGER;
  v_cnt INTEGER := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  BEGIN
    SELECT * INTO v_chk FROM stock_checks WHERE check_id = p_check_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'STOCK_CHECK_NOT_FOUND::Phiếu kiểm kê không tồn tại.';
    END IF;
    IF v_chk.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Phiếu kiểm kê đã được duyệt hoặc đã hủy.';
    END IF;

    FOR v_item IN
      SELECT variant_id, expected_qty, counted_qty
      FROM stock_check_items
      WHERE check_id = p_check_id
      ORDER BY variant_id ASC
    LOOP
      v_cnt := v_cnt + 1;
      SELECT * INTO v_inv FROM inventory WHERE variant_id = v_item.variant_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy tồn kho cho biến thể %.', v_item.variant_id;
      END IF;

      IF v_inv.quantity_on_hand <> v_item.expected_qty THEN
        RAISE EXCEPTION 'STALE_STOCK_COUNT::Tồn kho đã thay đổi kể từ lúc mở phiếu kiểm kê. Vui lòng tạo phiếu mới.';
      END IF;

      IF v_item.counted_qty < v_inv.quantity_reserved THEN
        RAISE EXCEPTION 'ADJUSTMENT_BELOW_RESERVED::Số thực đếm không được nhỏ hơn số lượng đang giữ cho đơn hàng.';
      END IF;

      v_delta := v_item.counted_qty - v_inv.quantity_on_hand;
      IF v_delta <> 0 THEN
        UPDATE inventory
        SET quantity_on_hand = v_item.counted_qty
        WHERE variant_id = v_item.variant_id;

        INSERT INTO stock_movements (
          variant_id, movement_type, delta_on_hand, delta_reserved,
          balance_on_hand_after, balance_reserved_after, unit_cost,
          source_type, check_id, actor_id, note
        ) VALUES (
          v_item.variant_id, 'STOCK_ADJUST', v_delta, 0,
          v_item.counted_qty, v_inv.quantity_reserved, v_inv.average_cost,
          'STOCK_CHECK', p_check_id, p_actor_id, v_chk.reason
        );
      END IF;
    END LOOP;

    IF v_cnt = 0 THEN
      RAISE EXCEPTION 'EMPTY_STOCK_CHECK::Phiếu kiểm kê phải có ít nhất một SKU.';
    END IF;

    UPDATE stock_checks
    SET status = 'APPROVED',
        approved_by = p_actor_id,
        approved_at = NOW()
    WHERE check_id = p_check_id;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
    RAISE;
  END;
  PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
END;
$$;

-- 3.4 sp_create_order (H-04 paid_qty vs gift_qty, H-09 active catalog guard, M-10 PENDING/empty guard)
CREATE OR REPLACE PROCEDURE sp_create_order(
  p_order_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_sku RECORD;
  v_inv RECORD;
  v_new_reserved INTEGER;
  v_sku_count INTEGER := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  BEGIN
    SELECT * INTO v_order FROM orders WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ORDER_NOT_FOUND::Không tìm thấy đơn hàng.';
    END IF;
    IF v_order.status <> 'PENDING' THEN
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ được khởi tạo giữ kho cho đơn hàng ở trạng thái PENDING.';
    END IF;
    IF EXISTS (SELECT 1 FROM payments WHERE order_id = p_order_id) THEN
      RAISE EXCEPTION 'ORDER_ALREADY_INITIALIZED::Đơn hàng đã được khởi tạo thanh toán và giữ kho trước đó.';
    END IF;

    -- H-09: Verify all SKUs and their parent product/category/brand are ACTIVE
    IF EXISTS (
      SELECT 1
      FROM order_items oi
      JOIN product_variants pv ON pv.variant_id = oi.variant_id
      JOIN products p ON p.product_id = pv.product_id
      JOIN categories c ON c.category_id = p.category_id
      JOIN brands b ON b.brand_id = p.brand_id
      WHERE oi.order_id = p_order_id
        AND (pv.status <> 'ACTIVE' OR p.status <> 'ACTIVE' OR c.status <> 'ACTIVE' OR b.status <> 'ACTIVE')
    ) THEN
      RAISE EXCEPTION 'PRODUCT_INACTIVE::Sản phẩm, danh mục hoặc thương hiệu trong đơn hàng hiện không còn mở bán.';
    END IF;

    -- Lock inventory rows in ascending variant_id order (canonical global lock order)
    FOR v_sku IN
      SELECT oi.variant_id,
             SUM(oi.quantity)::INTEGER AS total_qty,
             SUM(CASE WHEN NOT oi.is_gift THEN oi.quantity ELSE 0 END)::INTEGER AS paid_qty,
             SUM(CASE WHEN oi.is_gift THEN oi.quantity ELSE 0 END)::INTEGER AS gift_qty
      FROM order_items oi
      WHERE oi.order_id = p_order_id
      GROUP BY oi.variant_id
      ORDER BY oi.variant_id ASC
    LOOP
      v_sku_count := v_sku_count + 1;
      SELECT * INTO v_inv FROM inventory WHERE variant_id = v_sku.variant_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy tồn kho SKU.';
      END IF;

      -- H-04: Distinguish paid stock shortfall vs gift stock shortfall even when buy_variant_id = gift_variant_id
      IF v_inv.quantity_available < v_sku.paid_qty THEN
        RAISE EXCEPTION 'INSUFFICIENT_STOCK::Sản phẩm không đủ tồn kho khả dụng.';
      END IF;
      IF v_inv.quantity_available < v_sku.total_qty THEN
        RAISE EXCEPTION 'GIFT_OUT_OF_STOCK::Quà tặng khuyến mãi vừa hết hàng. Vui lòng cập nhật lại giỏ hàng.';
      END IF;

      v_new_reserved := v_inv.quantity_reserved + v_sku.total_qty;
      UPDATE inventory
      SET quantity_reserved = v_new_reserved
      WHERE variant_id = v_sku.variant_id;

      INSERT INTO stock_movements (
        variant_id, movement_type, delta_on_hand, delta_reserved,
        balance_on_hand_after, balance_reserved_after, unit_cost,
        source_type, order_id, actor_id, note
      ) VALUES (
        v_sku.variant_id, 'ORDER_RESERVE', 0, v_sku.total_qty,
        v_inv.quantity_on_hand, v_new_reserved, v_inv.average_cost,
        'ORDER', p_order_id, p_actor_id, 'Giữ hàng cho đơn ' || v_order.order_code
      );
    END LOOP;

    IF v_sku_count = 0 THEN
      RAISE EXCEPTION 'EMPTY_ORDER::Đơn hàng phải có ít nhất một dòng sản phẩm.';
    END IF;

    INSERT INTO payments (order_id, method, amount, status)
    VALUES (p_order_id, 'COD', v_order.total_amount, 'PENDING');
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
    RAISE;
  END;
  PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
END;
$$;

-- 3.5 sp_cancel_order (H-02 canonical lock order, C-03 replacement credit refund, H-12 ownership/underflow guard)
CREATE OR REPLACE PROCEDURE sp_cancel_order(
  p_order_id BIGINT,
  p_actor_id BIGINT,
  p_reason TEXT,
  p_is_customer BOOLEAN DEFAULT FALSE
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_issued BOOLEAN;
  v_sku RECORD;
  v_inv RECORD;
  v_new_reserved INTEGER;
  v_usage RECORD;
  v_fs_item RECORD;
  v_credit_rem NUMERIC := 0;
  v_anc RECORD;
  v_anc_refunded NUMERIC := 0;
  v_anc_avail NUMERIC := 0;
  v_alloc NUMERIC := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  PERFORM set_config('lucid.actor_id', p_actor_id::TEXT, true);
  PERFORM set_config('lucid.status_reason', COALESCE(p_reason, 'Hủy đơn hàng'), true);
  BEGIN
    SELECT * INTO v_order FROM orders WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ORDER_NOT_FOUND::Không tìm thấy đơn hàng.';
    END IF;

    IF v_order.status = 'CANCELLED' THEN
      RAISE EXCEPTION 'ORDER_ALREADY_CANCELLED::Đơn hàng đã được hủy trước đó.';
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM stock_issues WHERE order_id = p_order_id AND status = 'POSTED'
    ) INTO v_issued;

    IF p_is_customer THEN
      IF v_order.user_id IS DISTINCT FROM p_actor_id THEN
        RAISE EXCEPTION 'FORBIDDEN::Bạn không có quyền hủy đơn hàng này.';
      END IF;
      IF v_order.replacement_for_order_id IS NOT NULL THEN
        RAISE EXCEPTION 'REPLACEMENT_ORDER_CANCEL_STAFF_ONLY::Đơn hàng thay thế từ đổi hàng cần nhân viên hỗ trợ hủy để hoàn trả tín dụng đổi hàng.';
      END IF;
      IF v_order.status NOT IN ('PENDING', 'CONFIRMED') THEN
        RAISE EXCEPTION 'ORDER_CANNOT_BE_CANCELLED::Khách hàng chỉ được tự hủy đơn trước trạng thái đóng gói (PACKING).';
      END IF;
    ELSE
      IF v_order.status IN ('PENDING', 'CONFIRMED', 'PACKING') THEN
        IF v_issued THEN
          RAISE EXCEPTION 'ORDER_ALREADY_ISSUED::Đơn hàng đã xuất kho, không thể hủy theo luồng trước xuất.';
        END IF;
      ELSIF v_order.status = 'DELIVERY_FAILED' THEN
        IF v_order.return_reconciled_at IS NULL THEN
          RAISE EXCEPTION 'RETURN_NOT_RECONCILED::Chỉ được hủy đơn giao thất bại sau khi kho đã nhận và đối soát hàng hoàn.';
        END IF;
      ELSE
        RAISE EXCEPTION 'ORDER_CANNOT_BE_CANCELLED::Không thể hủy đơn ở trạng thái hiện tại.';
      END IF;
    END IF;

    -- STEP 1 (Canonical Lock Order): Lock & release inventory (variant_id ASC) BEFORE promotions/vouchers
    IF NOT v_issued THEN
      FOR v_sku IN
        SELECT variant_id, SUM(quantity)::INTEGER AS total_qty
        FROM order_items
        WHERE order_id = p_order_id
        GROUP BY variant_id
        ORDER BY variant_id ASC
      LOOP
        SELECT * INTO v_inv FROM inventory WHERE variant_id = v_sku.variant_id FOR UPDATE;
        IF NOT FOUND OR v_inv.quantity_reserved < v_sku.total_qty THEN
          RAISE EXCEPTION 'INVENTORY_INTEGRITY_ERROR::Số lượng tồn giữ không khớp với đơn hàng cần hủy.';
        END IF;
        v_new_reserved := v_inv.quantity_reserved - v_sku.total_qty;

        UPDATE inventory SET quantity_reserved = v_new_reserved WHERE variant_id = v_sku.variant_id;

        INSERT INTO stock_movements (
          variant_id, movement_type, delta_on_hand, delta_reserved,
          balance_on_hand_after, balance_reserved_after, unit_cost,
          source_type, order_id, actor_id, note
        ) VALUES (
          v_sku.variant_id, 'ORDER_RELEASE', 0, -v_sku.total_qty,
          v_inv.quantity_on_hand, v_new_reserved, v_inv.average_cost,
          'ORDER', p_order_id, p_actor_id, 'Giải phóng tồn giữ khi hủy đơn ' || v_order.order_code
        );
      END LOOP;
    END IF;

    -- STEP 2 (Canonical Lock Order): Lock promotions (ASC) -> promotion_products (ASC) -> vouchers (ASC)
    PERFORM 1
    FROM promotions p
    WHERE p.promotion_id IN (
      SELECT pu.promotion_id FROM promotion_usages pu
      WHERE pu.order_id = p_order_id AND pu.status = 'APPLIED'
    )
    ORDER BY p.promotion_id ASC
    FOR UPDATE;

    PERFORM 1
    FROM promotion_products pp
    WHERE (pp.promotion_id, pp.variant_id) IN (
      SELECT DISTINCT oi.source_promotion_id, oi.variant_id
      FROM order_items oi
      JOIN promotion_usages pu
        ON pu.order_id = oi.order_id
       AND pu.promotion_id = oi.source_promotion_id
       AND pu.status = 'APPLIED'
      WHERE oi.order_id = p_order_id
        AND oi.is_gift = FALSE
        AND oi.source_promotion_id IS NOT NULL
    )
    ORDER BY pp.promotion_id ASC, pp.variant_id ASC
    FOR UPDATE;

    PERFORM 1
    FROM vouchers v
    WHERE v.voucher_id IN (
      SELECT pu.voucher_id FROM promotion_usages pu
      WHERE pu.order_id = p_order_id AND pu.status = 'APPLIED' AND pu.voucher_id IS NOT NULL
    )
    ORDER BY v.voucher_id ASC
    FOR UPDATE;

    FOR v_usage IN
      SELECT usage_id, promotion_id, voucher_id
      FROM promotion_usages
      WHERE order_id = p_order_id AND status = 'APPLIED'
      ORDER BY promotion_id ASC
      FOR UPDATE
    LOOP
      UPDATE promotion_usages
      SET status = 'RELEASED', released_at = NOW()
      WHERE usage_id = v_usage.usage_id;

      UPDATE promotions
      SET usage_count = GREATEST(0, usage_count - 1)
      WHERE promotion_id = v_usage.promotion_id;

      FOR v_fs_item IN
        SELECT variant_id, SUM(quantity)::INTEGER AS qty
        FROM order_items
        WHERE order_id = p_order_id AND source_promotion_id = v_usage.promotion_id AND is_gift = FALSE
        GROUP BY variant_id
        ORDER BY variant_id ASC
      LOOP
        UPDATE promotion_products
        SET quantity_used = GREATEST(0, quantity_used - v_fs_item.qty)
        WHERE promotion_id = v_usage.promotion_id AND variant_id = v_fs_item.variant_id;
      END LOOP;

      IF v_usage.voucher_id IS NOT NULL THEN
        UPDATE vouchers
        SET usage_count = GREATEST(0, usage_count - 1)
        WHERE voucher_id = v_usage.voucher_id;
      END IF;
    END LOOP;

    -- STEP 3 (C-03): When staff cancels a replacement order carrying exchange credit,
    -- automatically refund that exchange credit against ancestor order payment(s) so customer credit is never lost.
    IF v_order.replacement_for_order_id IS NOT NULL
       AND COALESCE(v_order.exchange_credit_amount, 0) > 0
       AND NOT EXISTS (SELECT 1 FROM refunds WHERE cancelled_replacement_order_id = p_order_id) THEN
      v_credit_rem := ROUND(v_order.exchange_credit_amount, 2);

      -- Lock all ancestor payments in ascending payment_id order to avoid deadlocks
      PERFORM 1
      FROM payments p
      WHERE p.order_id IN (
        WITH RECURSIVE anc AS (
          SELECT order_id, replacement_for_order_id, 1 AS depth
          FROM orders
          WHERE order_id = v_order.replacement_for_order_id
          UNION ALL
          SELECT o.order_id, o.replacement_for_order_id, a.depth + 1
          FROM orders o
          JOIN anc a ON o.order_id = a.replacement_for_order_id
          WHERE a.depth < 20
        )
        SELECT order_id FROM anc
      )
      ORDER BY p.payment_id ASC
      FOR UPDATE;

      FOR v_anc IN
        WITH RECURSIVE anc AS (
          SELECT order_id, replacement_for_order_id, 1 AS depth
          FROM orders
          WHERE order_id = v_order.replacement_for_order_id
          UNION ALL
          SELECT o.order_id, o.replacement_for_order_id, a.depth + 1
          FROM orders o
          JOIN anc a ON o.order_id = a.replacement_for_order_id
          WHERE a.depth < 20
        )
        SELECT pay.payment_id, pay.amount, pay.status, anc.depth
        FROM anc
        JOIN payments pay ON pay.order_id = anc.order_id
        WHERE pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED')
          AND pay.collected_at IS NOT NULL
        ORDER BY anc.depth ASC, pay.payment_id DESC
      LOOP
        EXIT WHEN v_credit_rem <= 0;

        SELECT COALESCE(SUM(rf.amount), 0) INTO v_anc_refunded
        FROM refunds rf
        WHERE rf.payment_id = v_anc.payment_id AND rf.status = 'COMPLETED';

        v_anc_avail := GREATEST(0, v_anc.amount - v_anc_refunded);
        IF v_anc_avail <= 0 THEN
          CONTINUE;
        END IF;

        v_alloc := ROUND(LEAST(v_credit_rem, v_anc_avail), 2);
        IF v_alloc > 0 THEN
          INSERT INTO refunds (
            return_id, cancelled_replacement_order_id, payment_id,
            merchandise_amount, shipping_amount, status, processed_by, note, refunded_at
          ) VALUES (
            v_order.source_return_id, p_order_id, v_anc.payment_id,
            v_alloc, 0.00, 'COMPLETED', p_actor_id,
            'Hoàn trả tín dụng đổi hàng do hủy đơn thay thế ' || v_order.order_code,
            NOW()
          );

          UPDATE payments
          SET status = CASE
            WHEN (v_anc_refunded + v_alloc) >= v_anc.amount THEN 'REFUNDED'
            ELSE 'PARTIALLY_REFUNDED'
          END
          WHERE payment_id = v_anc.payment_id;

          v_credit_rem := ROUND(v_credit_rem - v_alloc, 2);
        END IF;
      END LOOP;

      IF v_credit_rem > 0 THEN
        RAISE EXCEPTION 'REFUND_EXCEEDS_PAID_AMOUNT::Không đủ số dư đã thu trên chuỗi đơn gốc để hoàn tín dụng đổi hàng.';
      END IF;
    END IF;

    UPDATE payments
    SET status = 'CANCELLED'
    WHERE order_id = p_order_id AND status = 'PENDING';

    UPDATE orders
    SET status = 'CANCELLED',
        cancelled_at = NOW(),
        cancel_reason = p_reason
    WHERE order_id = p_order_id;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
    RAISE;
  END;
  PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
END;
$$;

-- 3.6 sp_confirm_delivery (search_path)
ALTER PROCEDURE sp_confirm_delivery(BIGINT, BIGINT) SET search_path = public, pg_temp;

-- 3.7 sp_process_return (M-10 empty/uninspected guard + average_cost fallback + GUC reset)
CREATE OR REPLACE PROCEDURE sp_process_return(
  p_return_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ret RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_orig_cost NUMERIC(15, 4);
  v_new_cost NUMERIC(15, 4);
  v_new_on_hand INTEGER;
  v_total_items INTEGER := 0;
  v_uninspected_items INTEGER := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  BEGIN
    SELECT * INTO v_ret FROM returns WHERE return_id = p_return_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RETURN_NOT_FOUND::Phiếu đổi trả không tồn tại.';
    END IF;
    IF v_ret.status <> 'RECEIVED' THEN
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ được kiểm định phiếu đổi trả đang ở trạng thái RECEIVED.';
    END IF;

    SELECT COUNT(*)::INTEGER,
           COUNT(*) FILTER (WHERE condition IS NULL)::INTEGER
    INTO v_total_items, v_uninspected_items
    FROM return_items
    WHERE return_id = p_return_id;

    IF v_total_items = 0 THEN
      RAISE EXCEPTION 'EMPTY_RETURN::Phiếu đổi trả phải có ít nhất một dòng sản phẩm.';
    END IF;
    IF v_uninspected_items > 0 THEN
      RAISE EXCEPTION 'UNINSPECTED_RETURN_ITEMS::Tất cả dòng sản phẩm trả phải được phân loại tình trạng trước khi hoàn tất kiểm định.';
    END IF;

    FOR v_item IN
      SELECT ri.return_item_id, ri.restock_qty, ri.condition,
             oi.variant_id, oi.unit_cost
      FROM return_items ri
      JOIN order_items oi ON oi.order_item_id = ri.order_item_id
      WHERE ri.return_id = p_return_id
        AND ri.condition = 'GOOD'
        AND ri.restock_qty > 0
      ORDER BY oi.variant_id ASC, ri.return_item_id ASC
    LOOP
      SELECT * INTO v_inv FROM inventory WHERE variant_id = v_item.variant_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy tồn kho SKU.';
      END IF;

      v_orig_cost := COALESCE(v_item.unit_cost, v_inv.average_cost);
      v_new_cost := fn_calculate_average_cost(
        v_inv.quantity_on_hand, v_inv.average_cost, v_item.restock_qty, v_orig_cost
      );
      v_new_on_hand := v_inv.quantity_on_hand + v_item.restock_qty;

      UPDATE inventory
      SET quantity_on_hand = v_new_on_hand,
          average_cost = v_new_cost
      WHERE variant_id = v_item.variant_id;

      INSERT INTO stock_movements (
        variant_id, movement_type, delta_on_hand, delta_reserved,
        balance_on_hand_after, balance_reserved_after, unit_cost,
        source_type, return_id, actor_id, note
      ) VALUES (
        v_item.variant_id, 'RETURN_RESTOCK', v_item.restock_qty, 0,
        v_new_on_hand, v_inv.quantity_reserved, v_orig_cost,
        'RETURN', p_return_id, p_actor_id, 'Nhập lại hàng trả đạt chuẩn theo giá vốn gốc ' || v_ret.return_code
      );
    END LOOP;

    UPDATE returns
    SET status = 'INSPECTED',
        inspected_by = p_actor_id,
        inspected_at = NOW()
    WHERE return_id = p_return_id;

    INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
    VALUES (p_return_id, 'RECEIVED', 'INSPECTED', p_actor_id, 'Kho đã kiểm định chất lượng hàng trả');
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
    RAISE;
  END;
  PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
END;
$$;

-- 3.8 sp_process_refund (C-03 chain payment allocation, shipping cap under lock, M-10 non-negative parts)
CREATE OR REPLACE PROCEDURE sp_process_refund(
  p_return_id BIGINT,
  p_actor_id BIGINT,
  p_merchandise_amount NUMERIC,
  p_shipping_amount NUMERIC DEFAULT 0,
  p_note TEXT DEFAULT NULL
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ret RECORD;
  v_order RECORD;
  v_cur_pay RECORD;
  v_chain_pay RECORD;
  v_merch NUMERIC := ROUND(COALESCE(p_merchandise_amount, 0), 2);
  v_ship NUMERIC := ROUND(COALESCE(p_shipping_amount, 0), 2);
  v_new_refund NUMERIC := 0;
  v_already_refunded_ship NUMERIC := 0;
  v_max_ship NUMERIC := 0;
  v_total_avail NUMERIC := 0;
  v_pay_refunded NUMERIC := 0;
  v_pay_avail NUMERIC := 0;
  v_rem_merch NUMERIC := 0;
  v_rem_ship NUMERIC := 0;
  v_alloc_ship NUMERIC := 0;
  v_alloc_merch NUMERIC := 0;
  v_alloc_total NUMERIC := 0;
BEGIN
  SELECT * INTO v_ret FROM returns WHERE return_id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RETURN_NOT_FOUND::Phiếu đổi trả không tồn tại.';
  END IF;
  IF v_ret.status <> 'INSPECTED' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ được hoàn tiền khi phiếu đổi trả đã qua kiểm định (INSPECTED).';
  END IF;

  IF v_merch < 0 OR v_ship < 0 THEN
    RAISE EXCEPTION 'INVALID_REFUND_AMOUNT::Tiền hoàn hàng hóa và phí vận chuyển không được âm.';
  END IF;

  v_new_refund := ROUND(v_merch + v_ship, 2);
  IF v_new_refund <= 0 THEN
    RAISE EXCEPTION 'INVALID_REFUND_AMOUNT::Số tiền hoàn phải lớn hơn 0.';
  END IF;

  SELECT * INTO v_order FROM orders WHERE order_id = v_ret.order_id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM refunds
    WHERE return_id = p_return_id AND cancelled_replacement_order_id IS NULL
  ) THEN
    RAISE EXCEPTION 'ALREADY_REFUNDED::Yêu cầu đổi trả này đã được hoàn tiền trước đó.';
  END IF;

  -- Lock all payments in the replacement chain in payment_id ASC order to prevent deadlocks
  PERFORM 1
  FROM payments pay
  WHERE pay.order_id IN (
    WITH RECURSIVE chain AS (
      SELECT order_id, replacement_for_order_id, 0 AS depth
      FROM orders
      WHERE order_id = v_ret.order_id
      UNION ALL
      SELECT o.order_id, o.replacement_for_order_id, c.depth + 1
      FROM orders o
      JOIN chain c ON o.order_id = c.replacement_for_order_id
      WHERE c.depth < 20
    )
    SELECT order_id FROM chain
  )
  ORDER BY pay.payment_id ASC
  FOR UPDATE;

  SELECT * INTO v_cur_pay FROM payments WHERE order_id = v_ret.order_id;
  IF NOT FOUND
     OR v_cur_pay.collected_at IS NULL
     OR NOT (
       v_cur_pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED')
       OR (v_order.replacement_for_order_id IS NOT NULL AND v_cur_pay.status = 'REFUNDED')
     ) THEN
    RAISE EXCEPTION 'PAYMENT_NOT_COLLECTED::Đơn hàng chưa xác nhận thu COD hoặc đã hoàn đủ tiền.';
  END IF;

  -- C-03: Enforce shipping refund cap atomically under orders + payments lock
  IF v_ship > 0 THEN
    SELECT COALESCE(SUM(rf.shipping_amount), 0) INTO v_already_refunded_ship
    FROM refunds rf
    JOIN returns r ON r.return_id = rf.return_id
    WHERE r.order_id = v_ret.order_id
      AND rf.cancelled_replacement_order_id IS NULL
      AND rf.status = 'COMPLETED';

    v_max_ship := GREATEST(0, (v_order.shipping_fee - v_order.shipping_discount) - v_already_refunded_ship);
    IF v_ship > v_max_ship THEN
      RAISE EXCEPTION 'REFUND_EXCEEDS_SHIPPING_FEE::Số tiền hoàn phí vận chuyển vượt quá phí vận chuyển đã thu của đơn hàng.';
    END IF;
  END IF;

  -- Verify combined remaining collected balance across order + replacement ancestors
  SELECT COALESCE(SUM(GREATEST(0, pay.amount - COALESCE(ref_agg.refunded_sum, 0))), 0)
  INTO v_total_avail
  FROM (
    WITH RECURSIVE chain AS (
      SELECT order_id, replacement_for_order_id, 0 AS depth
      FROM orders
      WHERE order_id = v_ret.order_id
      UNION ALL
      SELECT o.order_id, o.replacement_for_order_id, c.depth + 1
      FROM orders o
      JOIN chain c ON o.order_id = c.replacement_for_order_id
      WHERE c.depth < 20
    )
    SELECT order_id FROM chain
  ) ch
  JOIN payments pay ON pay.order_id = ch.order_id
  LEFT JOIN (
    SELECT payment_id, SUM(amount) AS refunded_sum
    FROM refunds
    WHERE status = 'COMPLETED'
    GROUP BY payment_id
  ) ref_agg ON ref_agg.payment_id = pay.payment_id
  WHERE pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED')
    AND pay.collected_at IS NOT NULL;

  IF v_new_refund > v_total_avail THEN
    RAISE EXCEPTION 'REFUND_EXCEEDS_PAID_AMOUNT::Tổng số tiền hoàn vượt quá số tiền COD đã thu của đơn hàng.';
  END IF;

  -- Allocate across chain payments starting from current order (depth 0), then ancestors
  v_rem_merch := v_merch;
  v_rem_ship := v_ship;

  FOR v_chain_pay IN
    WITH RECURSIVE chain AS (
      SELECT order_id, replacement_for_order_id, 0 AS depth
      FROM orders
      WHERE order_id = v_ret.order_id
      UNION ALL
      SELECT o.order_id, o.replacement_for_order_id, c.depth + 1
      FROM orders o
      JOIN chain c ON o.order_id = c.replacement_for_order_id
      WHERE c.depth < 20
    )
    SELECT pay.payment_id, pay.amount, ch.depth
    FROM chain ch
    JOIN payments pay ON pay.order_id = ch.order_id
    WHERE pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED')
      AND pay.collected_at IS NOT NULL
    ORDER BY ch.depth ASC, pay.payment_id DESC
  LOOP
    EXIT WHEN (v_rem_merch + v_rem_ship) <= 0;

    SELECT COALESCE(SUM(rf.amount), 0) INTO v_pay_refunded
    FROM refunds rf
    WHERE rf.payment_id = v_chain_pay.payment_id AND rf.status = 'COMPLETED';

    v_pay_avail := GREATEST(0, v_chain_pay.amount - v_pay_refunded);
    IF v_pay_avail <= 0 THEN
      CONTINUE;
    END IF;

    v_alloc_ship := ROUND(LEAST(v_rem_ship, v_pay_avail), 2);
    v_alloc_merch := ROUND(LEAST(v_rem_merch, GREATEST(0, v_pay_avail - v_alloc_ship)), 2);
    v_alloc_total := ROUND(v_alloc_ship + v_alloc_merch, 2);

    IF v_alloc_total > 0 THEN
      INSERT INTO refunds (
        return_id, payment_id, merchandise_amount, shipping_amount,
        status, processed_by, note, refunded_at
      ) VALUES (
        p_return_id, v_chain_pay.payment_id, v_alloc_merch, v_alloc_ship,
        'COMPLETED', p_actor_id, p_note, NOW()
      );

      UPDATE payments
      SET status = CASE
        WHEN (v_pay_refunded + v_alloc_total) >= v_chain_pay.amount THEN 'REFUNDED'
        ELSE 'PARTIALLY_REFUNDED'
      END
      WHERE payment_id = v_chain_pay.payment_id;

      v_rem_ship := ROUND(v_rem_ship - v_alloc_ship, 2);
      v_rem_merch := ROUND(v_rem_merch - v_alloc_merch, 2);
    END IF;
  END LOOP;

  UPDATE returns
  SET status = 'RESOLVED',
      resolved_by = p_actor_id,
      resolved_at = NOW()
  WHERE return_id = p_return_id;

  INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
  VALUES (p_return_id, 'INSPECTED', 'RESOLVED', p_actor_id, COALESCE(p_note, 'Hoàn tiền mô phỏng hoàn tất'));
END;
$$;

-- 3.9 NEW Procedure sp_reconcile_failed_delivery (H-05 & H-12: replaces direct Node inventory update)
CREATE OR REPLACE PROCEDURE sp_reconcile_failed_delivery(
  p_order_id BIGINT,
  p_actor_id BIGINT,
  p_items JSONB DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_oi_count INTEGER := 0;
  v_in_count INTEGER := 0;
  v_valid_match_count INTEGER := 0;
  v_orig_cost NUMERIC(15, 4);
  v_new_cost NUMERIC(15, 4);
  v_new_on_hand INTEGER;
  v_total_restock INTEGER := 0;
  v_total_damaged INTEGER := 0;
  v_audit_note TEXT;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  BEGIN
    SELECT * INTO v_order FROM orders WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ORDER_NOT_FOUND::Đơn hàng không tồn tại.';
    END IF;
    IF v_order.status <> 'DELIVERY_FAILED' THEN
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ đối soát hàng hoàn khi đơn ở trạng thái DELIVERY_FAILED.';
    END IF;
    IF v_order.return_reconciled_at IS NOT NULL THEN
      RAISE EXCEPTION 'ALREADY_RECONCILED::Đơn hàng giao thất bại đã được nhận và đối soát hàng hoàn trước đó.';
    END IF;

    SELECT COUNT(*)::INTEGER INTO v_oi_count FROM order_items WHERE order_id = p_order_id;
    IF v_oi_count = 0 THEN
      RAISE EXCEPTION 'EMPTY_ORDER::Đơn hàng không có chi tiết sản phẩm để đối soát.';
    END IF;

    IF p_items IS NOT NULL THEN
      IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'INVALID_RECONCILE_ITEMS::Danh sách kiểm đếm hàng hoàn không được để trống.';
      END IF;

      v_in_count := jsonb_array_length(p_items);

      -- Ensure every order_item_id appears exactly once with restock_qty + damaged_qty = oi.quantity
      SELECT COUNT(*)::INTEGER INTO v_valid_match_count
      FROM (
        SELECT DISTINCT (elem->>'order_item_id')::BIGINT AS order_item_id,
               (elem->>'restock_qty')::INTEGER AS restock_qty,
               (elem->>'damaged_qty')::INTEGER AS damaged_qty
        FROM jsonb_array_elements(p_items) elem
      ) parsed
      JOIN order_items oi
        ON oi.order_id = p_order_id
       AND oi.order_item_id = parsed.order_item_id
      WHERE parsed.restock_qty >= 0
        AND parsed.damaged_qty >= 0
        AND (parsed.restock_qty + parsed.damaged_qty) = oi.quantity;

      IF v_in_count <> v_oi_count OR v_valid_match_count <> v_oi_count THEN
        RAISE EXCEPTION 'INVALID_RECONCILE_ITEMS::Phải khai báo đủ mọi dòng sản phẩm của đơn hàng với số nhập lại + số hư hại bằng đúng số lượng đã xuất.';
      END IF;

      FOR v_item IN
        SELECT oi.order_item_id, oi.variant_id, oi.quantity, oi.unit_cost,
               (elem->>'restock_qty')::INTEGER AS restock_qty,
               (elem->>'damaged_qty')::INTEGER AS damaged_qty
        FROM jsonb_array_elements(p_items) elem
        JOIN order_items oi
          ON oi.order_id = p_order_id
         AND oi.order_item_id = (elem->>'order_item_id')::BIGINT
        ORDER BY oi.variant_id ASC, oi.order_item_id ASC
      LOOP
        v_total_restock := v_total_restock + v_item.restock_qty;
        v_total_damaged := v_total_damaged + v_item.damaged_qty;

        IF v_item.restock_qty > 0 THEN
          SELECT * INTO v_inv FROM inventory WHERE variant_id = v_item.variant_id FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy tồn kho cho biến thể %.', v_item.variant_id;
          END IF;

          v_orig_cost := COALESCE(v_item.unit_cost, v_inv.average_cost);
          v_new_cost := fn_calculate_average_cost(
            v_inv.quantity_on_hand, v_inv.average_cost, v_item.restock_qty, v_orig_cost
          );
          v_new_on_hand := v_inv.quantity_on_hand + v_item.restock_qty;

          UPDATE inventory
          SET quantity_on_hand = v_new_on_hand,
              average_cost = v_new_cost
          WHERE variant_id = v_item.variant_id;

          INSERT INTO stock_movements (
            variant_id, movement_type, delta_on_hand, delta_reserved,
            balance_on_hand_after, balance_reserved_after, unit_cost,
            source_type, order_id, actor_id, note
          ) VALUES (
            v_item.variant_id, 'DELIVERY_FAILED_RESTOCK', v_item.restock_qty, 0,
            v_new_on_hand, v_inv.quantity_reserved, v_orig_cost,
            'ORDER', p_order_id, p_actor_id,
            COALESCE(NULLIF(TRIM(p_note), ''), 'Nhập lại hàng hoàn giao thất bại đơn ' || v_order.order_code)
          );
        END IF;
      END LOOP;
    ELSE
      -- Default mode when p_items IS NULL: all shipped items returned intact
      FOR v_item IN
        SELECT oi.order_item_id, oi.variant_id, oi.quantity, oi.unit_cost
        FROM order_items oi
        WHERE oi.order_id = p_order_id
        ORDER BY oi.variant_id ASC, oi.order_item_id ASC
      LOOP
        v_total_restock := v_total_restock + v_item.quantity;

        SELECT * INTO v_inv FROM inventory WHERE variant_id = v_item.variant_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy tồn kho cho biến thể %.', v_item.variant_id;
        END IF;

        v_orig_cost := COALESCE(v_item.unit_cost, v_inv.average_cost);
        v_new_cost := fn_calculate_average_cost(
          v_inv.quantity_on_hand, v_inv.average_cost, v_item.quantity, v_orig_cost
        );
        v_new_on_hand := v_inv.quantity_on_hand + v_item.quantity;

        UPDATE inventory
        SET quantity_on_hand = v_new_on_hand,
            average_cost = v_new_cost
        WHERE variant_id = v_item.variant_id;

        INSERT INTO stock_movements (
          variant_id, movement_type, delta_on_hand, delta_reserved,
          balance_on_hand_after, balance_reserved_after, unit_cost,
          source_type, order_id, actor_id, note
        ) VALUES (
          v_item.variant_id, 'DELIVERY_FAILED_RESTOCK', v_item.quantity, 0,
          v_new_on_hand, v_inv.quantity_reserved, v_orig_cost,
          'ORDER', p_order_id, p_actor_id,
          COALESCE(NULLIF(TRIM(p_note), ''), 'Nhập lại hàng hoàn giao thất bại đơn ' || v_order.order_code)
        );
      END LOOP;
    END IF;

    UPDATE orders
    SET return_reconciled_at = NOW()
    WHERE order_id = p_order_id;

    v_audit_note := COALESCE(
      NULLIF(TRIM(p_note), ''),
      format('Kho đã nhận & đối soát hàng hoàn (nhập lại: %s, hư hại không nhập: %s)', v_total_restock, v_total_damaged)
    );

    INSERT INTO order_status_history (order_id, old_status, new_status, actor_id, reason)
    VALUES (p_order_id, 'DELIVERY_FAILED', 'DELIVERY_FAILED', p_actor_id, v_audit_note);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
    RAISE;
  END;
  PERFORM set_config('lucid.inventory_mutation_allowed', 'false', true);
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Triggers Hardening & Document Immutability (H-10, H-12, M-09, M-10)
-- ------------------------------------------------------------------------------

ALTER FUNCTION fn_trg_order_status_history() SET search_path = public, pg_temp;

-- H-12: Guard non-zero INSERT on inventory for application roles as well as UPDATE
CREATE OR REPLACE FUNCTION fn_trg_inventory_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (NEW.quantity_on_hand <> 0 OR NEW.quantity_reserved <> 0 OR NEW.average_cost <> 0)
       AND current_setting('lucid.inventory_mutation_allowed', true) IS DISTINCT FROM 'true'
       AND current_user NOT IN ('postgres', 'lucid_owner') THEN
      RAISE EXCEPTION 'DIRECT_INVENTORY_MUTATION_FORBIDDEN::Cấm khởi tạo tồn kho khác 0 trực tiếp ngoài Stored Procedure được cấp phép.';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.quantity_on_hand <> OLD.quantity_on_hand
        OR NEW.quantity_reserved <> OLD.quantity_reserved
        OR NEW.average_cost <> OLD.average_cost) THEN
      IF current_setting('lucid.inventory_mutation_allowed', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'DIRECT_INVENTORY_MUTATION_FORBIDDEN::Cấm cập nhật trực tiếp tồn kho ngoài Stored Procedure / Transaction được cấp phép.';
      END IF;
    END IF;
  END IF;

  IF NEW.quantity_reserved < 0 OR NEW.quantity_on_hand < 0 OR NEW.quantity_reserved > NEW.quantity_on_hand THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK::Vi phạm bất biến 0 <= reserved <= on_hand.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_audit ON inventory;
CREATE TRIGGER trg_inventory_audit
  BEFORE INSERT OR UPDATE ON inventory
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_inventory_audit();

-- H-12: Block DELIVERY_FAILED -> SHIPPING after reconciliation, check OLD.return_reconciled_at
--       on CANCELLED, and require collected COD on DELIVERED -> COMPLETED
CREATE OR REPLACE FUNCTION fn_trg_validate_order_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_allowed BOOLEAN := FALSE;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  CASE OLD.status
    WHEN 'PENDING' THEN
      v_allowed := NEW.status IN ('CONFIRMED', 'CANCELLED');
    WHEN 'CONFIRMED' THEN
      v_allowed := NEW.status IN ('PACKING', 'CANCELLED');
    WHEN 'PACKING' THEN
      IF NEW.status = 'SHIPPING' THEN
        IF NOT EXISTS (SELECT 1 FROM stock_issues WHERE order_id = NEW.order_id AND status = 'POSTED') THEN
          RAISE EXCEPTION 'STOCK_NOT_ISSUED::Không thể chuyển sang SHIPPING khi kho chưa chốt phiếu xuất hàng cho đơn.';
        END IF;
        v_allowed := TRUE;
      ELSIF NEW.status = 'CANCELLED' THEN
        IF EXISTS (SELECT 1 FROM stock_issues WHERE order_id = NEW.order_id AND status = 'POSTED') THEN
          RAISE EXCEPTION 'ORDER_ALREADY_ISSUED::Đơn hàng đã xuất kho, không thể hủy trực tiếp.';
        END IF;
        v_allowed := TRUE;
      END IF;
    WHEN 'SHIPPING' THEN
      v_allowed := NEW.status IN ('DELIVERED', 'DELIVERY_FAILED');
    WHEN 'DELIVERY_FAILED' THEN
      IF NEW.status = 'SHIPPING' THEN
        IF OLD.return_reconciled_at IS NOT NULL THEN
          RAISE EXCEPTION 'ORDER_ALREADY_RECONCILED::Đơn hàng đã đối soát hàng hoàn về kho, không thể giao lại.';
        END IF;
        IF OLD.delivery_attempt_count >= 3 THEN
          RAISE EXCEPTION 'MAX_DELIVERY_ATTEMPTS_EXCEEDED::Đơn hàng đã vượt quá tối đa 3 lần giao lại.';
        END IF;
        v_allowed := TRUE;
      ELSIF NEW.status = 'CANCELLED' THEN
        IF OLD.return_reconciled_at IS NULL THEN
          RAISE EXCEPTION 'RETURN_NOT_RECONCILED::Không thể hủy đơn giao thất bại khi kho chưa xác nhận nhận và đối soát hàng hoàn.';
        END IF;
        v_allowed := TRUE;
      END IF;
    WHEN 'DELIVERED' THEN
      IF NEW.status = 'COMPLETED' THEN
        IF NOT EXISTS (
          SELECT 1 FROM payments
          WHERE order_id = NEW.order_id
            AND status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
            AND collected_at IS NOT NULL
        ) THEN
          RAISE EXCEPTION 'PAYMENT_NOT_COLLECTED::Không thể hoàn thành đơn hàng khi chưa xác nhận thu tiền COD.';
        END IF;
        v_allowed := TRUE;
      END IF;
    ELSE
      v_allowed := FALSE;
  END CASE;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Không thể chuyển trạng thái đơn từ % sang %.', OLD.status, NEW.status;
  END IF;

  RETURN NEW;
END;
$$;

-- H-12 & M-10: Enforce initial status REQUESTED on return INSERT
CREATE OR REPLACE FUNCTION fn_trg_validate_return_header()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_elig RECORD;
  v_allowed BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'REQUESTED' THEN
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Yêu cầu đổi trả mới phải được khởi tạo ở trạng thái REQUESTED.';
    END IF;
    SELECT * INTO v_elig FROM fn_check_return_eligibility(NEW.order_id, NULL, NEW.requested_at);
    IF NOT v_elig.is_eligible THEN
      RAISE EXCEPTION '%::Đơn hàng không đủ điều kiện gửi yêu cầu đổi trả (đã nhận hàng, đã thu COD và trong vòng 7 ngày).', v_elig.error_code;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> OLD.status THEN
    CASE OLD.status
      WHEN 'REQUESTED' THEN v_allowed := NEW.status IN ('APPROVED', 'REJECTED');
      WHEN 'APPROVED' THEN v_allowed := NEW.status = 'RECEIVED';
      WHEN 'RECEIVED' THEN v_allowed := NEW.status = 'INSPECTED';
      WHEN 'INSPECTED' THEN v_allowed := NEW.status = 'RESOLVED';
      ELSE v_allowed := FALSE;
    END CASE;

    IF NOT v_allowed THEN
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Không thể chuyển trạng thái đổi trả từ % sang %.', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- H-12: Lock order_items FOR UPDATE & cover UPDATE OF return_id, order_item_id, quantity
CREATE OR REPLACE FUNCTION fn_trg_validate_return_item()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ret_order_id BIGINT;
  v_oi RECORD;
  v_other_qty INTEGER := 0;
BEGIN
  SELECT order_id INTO v_ret_order_id FROM returns WHERE return_id = NEW.return_id;
  SELECT order_id, quantity INTO v_oi FROM order_items WHERE order_item_id = NEW.order_item_id FOR UPDATE;

  IF NOT FOUND OR v_oi.order_id IS DISTINCT FROM v_ret_order_id THEN
    RAISE EXCEPTION 'INVALID_RETURN_ITEM::Dòng sản phẩm trả không thuộc đơn hàng của phiếu đổi trả.';
  END IF;

  SELECT COALESCE(SUM(ri.quantity), 0)::INTEGER INTO v_other_qty
  FROM return_items ri
  JOIN returns r ON r.return_id = ri.return_id
  WHERE ri.order_item_id = NEW.order_item_id
    AND r.status <> 'REJECTED'
    AND (TG_OP = 'INSERT' OR ri.return_item_id <> NEW.return_item_id);

  IF (v_other_qty + NEW.quantity) > v_oi.quantity THEN
    RAISE EXCEPTION 'RETURN_QUANTITY_EXCEEDED::Tổng số lượng yêu cầu đổi trả vượt quá số lượng đã mua còn đủ điều kiện.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_return_items ON return_items;
CREATE TRIGGER trg_validate_return_items
  BEFORE INSERT OR UPDATE OF return_id, order_item_id, quantity ON return_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_validate_return_item();

-- M-10: Cover UPDATE OF order_item_id, product_id, user_id on reviews
CREATE OR REPLACE FUNCTION fn_trg_validate_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_elig RECORD;
  v_actual_product_id BIGINT;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.order_item_id = OLD.order_item_id
     AND NEW.product_id = OLD.product_id
     AND NEW.user_id = OLD.user_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_elig FROM fn_check_review_eligibility(NEW.order_item_id, NEW.user_id);
  IF NOT v_elig.is_eligible THEN
    RAISE EXCEPTION '%::Bạn chỉ có thể đánh giá sản phẩm đã mua trong đơn hàng đã nhận.', v_elig.error_code;
  END IF;

  SELECT pv.product_id INTO v_actual_product_id
  FROM order_items oi
  JOIN product_variants pv ON pv.variant_id = oi.variant_id
  WHERE oi.order_item_id = NEW.order_item_id;

  IF NEW.product_id IS DISTINCT FROM v_actual_product_id THEN
    RAISE EXCEPTION 'REVIEW_NOT_ELIGIBLE::Mã sản phẩm đánh giá không khớp chi tiết đơn hàng.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_review ON reviews;
CREATE TRIGGER trg_validate_review
  BEFORE INSERT OR UPDATE OF order_item_id, product_id, user_id ON reviews
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_validate_review();

-- H-10: Immutability triggers protecting finalized stock receipts, issues, checks & their line items
CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_receipt()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status IN ('POSTED', 'CANCELLED') THEN
    RAISE EXCEPTION 'RECEIPT_IMMUTABLE::Không thể chỉnh sửa hoặc xóa phiếu nhập kho đã chốt hoặc đã hủy.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_finalized_stock_receipt ON stock_receipts;
CREATE TRIGGER trg_protect_finalized_stock_receipt
  BEFORE UPDATE OR DELETE ON stock_receipts
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_protect_finalized_stock_receipt();

CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_receipt_items()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status VARCHAR(20);
  v_receipt_id BIGINT := CASE WHEN TG_OP = 'DELETE' THEN OLD.receipt_id ELSE NEW.receipt_id END;
BEGIN
  SELECT status INTO v_status FROM stock_receipts WHERE receipt_id = v_receipt_id;
  IF v_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'RECEIPT_IMMUTABLE::Không thể thay đổi chi tiết phiếu nhập kho đã chốt hoặc đã hủy.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_finalized_stock_receipt_items ON stock_receipt_items;
CREATE TRIGGER trg_protect_finalized_stock_receipt_items
  BEFORE INSERT OR UPDATE OR DELETE ON stock_receipt_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_protect_finalized_stock_receipt_items();

CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_issue()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status IN ('POSTED', 'CANCELLED') THEN
    RAISE EXCEPTION 'ISSUE_IMMUTABLE::Không thể chỉnh sửa hoặc xóa phiếu xuất kho đã chốt hoặc đã hủy.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_finalized_stock_issue ON stock_issues;
CREATE TRIGGER trg_protect_finalized_stock_issue
  BEFORE UPDATE OR DELETE ON stock_issues
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_protect_finalized_stock_issue();

CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_issue_items()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status VARCHAR(20);
  v_issue_id BIGINT := CASE WHEN TG_OP = 'DELETE' THEN OLD.issue_id ELSE NEW.issue_id END;
BEGIN
  SELECT status INTO v_status FROM stock_issues WHERE issue_id = v_issue_id;
  IF v_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'ISSUE_IMMUTABLE::Không thể thay đổi chi tiết phiếu xuất kho đã chốt hoặc đã hủy.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_finalized_stock_issue_items ON stock_issue_items;
CREATE TRIGGER trg_protect_finalized_stock_issue_items
  BEFORE INSERT OR UPDATE OR DELETE ON stock_issue_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_protect_finalized_stock_issue_items();

CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_check()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status IN ('APPROVED', 'CANCELLED') THEN
    RAISE EXCEPTION 'STOCK_CHECK_IMMUTABLE::Không thể chỉnh sửa hoặc xóa phiếu kiểm kê đã duyệt hoặc đã hủy.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_finalized_stock_check ON stock_checks;
CREATE TRIGGER trg_protect_finalized_stock_check
  BEFORE UPDATE OR DELETE ON stock_checks
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_protect_finalized_stock_check();

CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_check_items()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status VARCHAR(20);
  v_check_id BIGINT := CASE WHEN TG_OP = 'DELETE' THEN OLD.check_id ELSE NEW.check_id END;
BEGIN
  SELECT status INTO v_status FROM stock_checks WHERE check_id = v_check_id;
  IF v_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'STOCK_CHECK_IMMUTABLE::Không thể thay đổi chi tiết phiếu kiểm kê đã duyệt hoặc đã hủy.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_finalized_stock_check_items ON stock_check_items;
CREATE TRIGGER trg_protect_finalized_stock_check_items
  BEFORE INSERT OR UPDATE OR DELETE ON stock_check_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_protect_finalized_stock_check_items();

-- ------------------------------------------------------------------------------
-- 5. Views Remediation & security_invoker = true (C-03, M-09, M-10, L-04)
-- ------------------------------------------------------------------------------

-- L-04: Append product_status to vw_inventory_summary and filter ACTIVE products in vw_low_stock
CREATE OR REPLACE VIEW vw_inventory_summary AS
SELECT inv.variant_id,
       pv.sku,
       pv.selling_price,
       pv.status AS variant_status,
       p.product_id,
       p.name AS product_name,
       p.slug AS product_slug,
       c.name AS category_name,
       b.name AS brand_name,
       co.name AS color_name,
       sz.size_code,
       inv.quantity_on_hand,
       inv.quantity_reserved,
       inv.quantity_available,
       inv.average_cost,
       ROUND(inv.quantity_on_hand::NUMERIC * inv.average_cost, 2) AS inventory_value,
       inv.low_stock_threshold,
       (inv.quantity_available <= inv.low_stock_threshold) AS is_low_stock,
       inv.updated_at,
       p.status AS product_status
FROM inventory inv
JOIN product_variants pv ON pv.variant_id = inv.variant_id
JOIN products p ON p.product_id = pv.product_id
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
JOIN colors co ON co.color_id = pv.color_id
JOIN sizes sz ON sz.size_id = pv.size_id;

CREATE OR REPLACE VIEW vw_low_stock AS
SELECT *
FROM vw_inventory_summary
WHERE variant_status = 'ACTIVE'
  AND product_status = 'ACTIVE'
  AND quantity_available <= low_stock_threshold
ORDER BY quantity_available ASC, variant_id ASC;

-- C-03 & DEC-13: Require collected COD on cogs_restocked and round VND to integer (ROUND_HALF_UP)
CREATE OR REPLACE VIEW vw_monthly_profit AS
WITH cogs_sold AS (
  SELECT TO_CHAR((p.collected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM') AS report_month,
         ROUND(COALESCE(SUM(oi.quantity::NUMERIC * COALESCE(oi.unit_cost, 0)), 0), 0)::NUMERIC(15,2) AS gross_cogs
  FROM orders o
  JOIN payments p ON p.order_id = o.order_id
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status IN ('DELIVERED', 'COMPLETED')
    AND p.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND p.collected_at IS NOT NULL
  GROUP BY TO_CHAR((p.collected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM')
),
cogs_restocked AS (
  SELECT TO_CHAR((r.inspected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM') AS report_month,
         ROUND(COALESCE(SUM(ri.restock_qty::NUMERIC * COALESCE(oi.unit_cost, 0)), 0), 0)::NUMERIC(15,2) AS reversed_cogs
  FROM returns r
  JOIN orders o ON o.order_id = r.order_id
  JOIN payments p ON p.order_id = o.order_id
  JOIN return_items ri ON ri.return_id = r.return_id
  JOIN order_items oi ON oi.order_item_id = ri.order_item_id
  WHERE r.status IN ('INSPECTED', 'RESOLVED')
    AND r.inspected_at IS NOT NULL
    AND ri.restock_qty > 0
    AND o.status IN ('DELIVERED', 'COMPLETED')
    AND p.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND p.collected_at IS NOT NULL
  GROUP BY TO_CHAR((r.inspected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM')
),
all_months AS (
  SELECT report_month FROM vw_monthly_revenue
  UNION SELECT report_month FROM cogs_sold
  UNION SELECT report_month FROM cogs_restocked
)
SELECT m.report_month,
       COALESCE(mr.net_merchandise_revenue, 0.00)::NUMERIC(15,2) AS net_merchandise_revenue,
       COALESCE(cs.gross_cogs, 0.00)::NUMERIC(15,2) AS gross_cogs,
       COALESCE(cr.reversed_cogs, 0.00)::NUMERIC(15,2) AS reversed_cogs,
       (COALESCE(cs.gross_cogs, 0.00) - COALESCE(cr.reversed_cogs, 0.00))::NUMERIC(15,2) AS net_cogs,
       (COALESCE(mr.net_merchandise_revenue, 0.00) - (COALESCE(cs.gross_cogs, 0.00) - COALESCE(cr.reversed_cogs, 0.00)))::NUMERIC(15,2) AS gross_profit
FROM all_months m
LEFT JOIN vw_monthly_revenue mr ON mr.report_month = m.report_month
LEFT JOIN cogs_sold cs ON cs.report_month = m.report_month
LEFT JOIN cogs_restocked cr ON cr.report_month = m.report_month
ORDER BY m.report_month DESC;

-- C-03: Include replacement-cancellation refunds in customer net_spend
CREATE OR REPLACE VIEW vw_customer_statistics AS
WITH cust_orders AS (
  SELECT o.user_id,
         COUNT(o.order_id)::INTEGER AS completed_order_count,
         COALESCE(SUM(GREATEST(0, (o.subtotal - o.discount_amount) - o.exchange_credit_amount)), 0)::NUMERIC(15,2) AS gross_spend,
         MAX(o.created_at) AS last_order_at
  FROM orders o
  JOIN payments p ON p.order_id = o.order_id
  WHERE o.status IN ('DELIVERED', 'COMPLETED')
    AND p.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND p.collected_at IS NOT NULL
  GROUP BY o.user_id
),
cust_refunds AS (
  SELECT o.user_id,
         COALESCE(SUM(rf.merchandise_amount), 0)::NUMERIC(15,2) AS refunded_amount
  FROM refunds rf
  LEFT JOIN returns r ON r.return_id = rf.return_id
  JOIN orders o ON o.order_id = COALESCE(r.order_id, rf.cancelled_replacement_order_id)
  WHERE rf.status = 'COMPLETED'
  GROUP BY o.user_id
)
SELECT u.user_id, u.full_name, u.email, u.status,
       COALESCE(co.completed_order_count, 0)::INTEGER AS completed_order_count,
       (COALESCE(co.gross_spend, 0.00) - COALESCE(cr.refunded_amount, 0.00))::NUMERIC(15,2) AS net_spend,
       co.last_order_at
FROM users u
JOIN user_roles ur ON ur.user_id = u.user_id
JOIN roles r ON r.role_id = ur.role_id AND r.role_code = 'CUSTOMER'
LEFT JOIN cust_orders co ON co.user_id = u.user_id
LEFT JOIN cust_refunds cr ON cr.user_id = u.user_id
ORDER BY net_spend DESC, u.user_id ASC;

-- M-10: Require collected COD on vw_promotion_performance revenue metrics
CREATE OR REPLACE VIEW vw_promotion_performance AS
SELECT pr.promotion_id, pr.name, pr.type, pr.status, pr.start_at, pr.end_at,
       pr.usage_limit, pr.usage_count,
       COUNT(pu.usage_id) FILTER (WHERE pu.status = 'APPLIED')::INTEGER AS active_usage_count,
       COUNT(DISTINCT pu.order_id) FILTER (
         WHERE pu.status = 'APPLIED'
           AND o.status IN ('DELIVERED', 'COMPLETED')
           AND pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
           AND pay.collected_at IS NOT NULL
       )::INTEGER AS completed_order_count,
       COALESCE(SUM(pu.discount_amount) FILTER (WHERE pu.status = 'APPLIED'), 0.00)::NUMERIC(15,2) AS total_discount_amount,
       COALESCE(SUM(GREATEST(0, (o.subtotal - o.discount_amount) - o.exchange_credit_amount))
         FILTER (
           WHERE pu.status = 'APPLIED'
             AND o.status IN ('DELIVERED', 'COMPLETED')
             AND pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
             AND pay.collected_at IS NOT NULL
         ), 0.00)::NUMERIC(15,2) AS related_merchandise_revenue
FROM promotions pr
LEFT JOIN promotion_usages pu ON pu.promotion_id = pr.promotion_id
LEFT JOIN orders o ON o.order_id = pu.order_id
LEFT JOIN payments pay ON pay.order_id = o.order_id
GROUP BY pr.promotion_id
ORDER BY pr.promotion_id DESC;

-- M-09: Set security_invoker = true on all 10 views inside repository migration
ALTER VIEW vw_product_catalog SET (security_invoker = true);
ALTER VIEW vw_inventory_summary SET (security_invoker = true);
ALTER VIEW vw_low_stock SET (security_invoker = true);
ALTER VIEW vw_order_details SET (security_invoker = true);
ALTER VIEW vw_daily_revenue SET (security_invoker = true);
ALTER VIEW vw_monthly_revenue SET (security_invoker = true);
ALTER VIEW vw_monthly_profit SET (security_invoker = true);
ALTER VIEW vw_best_selling_products SET (security_invoker = true);
ALTER VIEW vw_customer_statistics SET (security_invoker = true);
ALTER VIEW vw_promotion_performance SET (security_invoker = true);

-- ------------------------------------------------------------------------------
-- 6. Least-Privilege Role Hardening for Existing Environments (H-10, H-11)
-- Guarded with pg_roles existence checks so it applies safely on both local & Supabase.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  r_name TEXT;
  v_name TEXT;
  views_list TEXT[] := ARRAY[
    'vw_product_catalog', 'vw_inventory_summary', 'vw_low_stock', 'vw_order_details',
    'vw_daily_revenue', 'vw_monthly_revenue', 'vw_monthly_profit',
    'vw_best_selling_products', 'vw_customer_statistics', 'vw_promotion_performance'
  ];
BEGIN
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
  REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
  REVOKE EXECUTE ON ALL PROCEDURES IN SCHEMA public FROM PUBLIC;

  FOREACH r_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I;', r_name);
      EXECUTE format('REVOKE EXECUTE ON ALL PROCEDURES IN SCHEMA public FROM %I;', r_name);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lucid_owner') THEN
    GRANT USAGE, CREATE ON SCHEMA public TO lucid_owner;
    GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO lucid_owner;
    GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO lucid_owner;
    GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO lucid_owner;
  END IF;

  FOREACH r_name IN ARRAY ARRAY['lucid_app', 'lucid_vercel'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r_name) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA public TO %I;', r_name);
      EXECUTE format('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO %I;', r_name);
      EXECUTE format('GRANT EXECUTE ON ALL PROCEDURES IN SCHEMA public TO %I;', r_name);

      IF to_regclass('public.schema_migrations') IS NOT NULL THEN
        EXECUTE format('REVOKE ALL ON TABLE public.schema_migrations FROM %I;', r_name);
      END IF;

      -- Append-only ledger & static reference tables: revoke UPDATE/DELETE/TRUNCATE
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE roles FROM %I;', r_name);
      EXECUTE format('GRANT SELECT ON TABLE roles TO %I;', r_name);
      EXECUTE format(
        'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE stock_movements, order_status_history, return_status_history, refunds FROM %I;',
        r_name
      );
      EXECUTE format(
        'GRANT SELECT, INSERT ON TABLE stock_movements, order_status_history, return_status_history, refunds TO %I;',
        r_name
      );

      FOREACH v_name IN ARRAY views_list LOOP
        EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON %I FROM %I;', v_name, r_name);
        EXECUTE format('GRANT SELECT ON %I TO %I;', v_name, r_name);
      END LOOP;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lucid_report_reader') THEN
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM lucid_report_reader;
    REVOKE EXECUTE ON ALL PROCEDURES IN SCHEMA public FROM lucid_report_reader;
    REVOKE ALL ON TABLE users FROM lucid_report_reader;
    -- Column-level SELECT on non-sensitive user fields so security_invoker views work
    -- while keeping password_hash, token_version and phone strictly unreadable
    GRANT SELECT (user_id, full_name, email, status) ON TABLE users TO lucid_report_reader;
    GRANT SELECT ON TABLE roles, user_roles TO lucid_report_reader;
    FOREACH v_name IN ARRAY views_list LOOP
      EXECUTE format('GRANT SELECT ON %I TO lucid_report_reader;', v_name);
    END LOOP;
  END IF;
END;
$$;
