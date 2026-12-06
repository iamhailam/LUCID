-- ==============================================================================
-- Migration 014: Final Independent QA Remediation Hardening
-- Closes residual defense-in-depth findings from independent QA re-audit:
--   - H-10: Block re-parenting finalized inventory line items on UPDATE by
--           validating BOTH OLD.<doc>_id AND NEW.<doc>_id are in DRAFT status.
--   - H-05: Enforce COUNT(DISTINCT oi.order_item_id) in sp_reconcile_failed_delivery
--           so direct SQL calls cannot submit duplicate order_item_id entries.
-- Never modifies applied migrations 001..013.
-- ==============================================================================

-- 1. H-10: Harden line-item immutability triggers to validate BOTH OLD and NEW parents on UPDATE
CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_receipt_items()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_status VARCHAR(20);
  v_new_status VARCHAR(20);
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status INTO v_old_status FROM stock_receipts WHERE receipt_id = OLD.receipt_id;
    IF v_old_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'RECEIPT_IMMUTABLE::Không thể thay đổi chi tiết phiếu nhập kho đã chốt hoặc đã hủy.';
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status INTO v_new_status FROM stock_receipts WHERE receipt_id = NEW.receipt_id;
    IF v_new_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'RECEIPT_IMMUTABLE::Không thể thay đổi chi tiết phiếu nhập kho đã chốt hoặc đã hủy.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_issue_items()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_status VARCHAR(20);
  v_new_status VARCHAR(20);
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status INTO v_old_status FROM stock_issues WHERE issue_id = OLD.issue_id;
    IF v_old_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'ISSUE_IMMUTABLE::Không thể thay đổi chi tiết phiếu xuất kho đã chốt hoặc đã hủy.';
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status INTO v_new_status FROM stock_issues WHERE issue_id = NEW.issue_id;
    IF v_new_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'ISSUE_IMMUTABLE::Không thể thay đổi chi tiết phiếu xuất kho đã chốt hoặc đã hủy.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_protect_finalized_stock_check_items()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_status VARCHAR(20);
  v_new_status VARCHAR(20);
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status INTO v_old_status FROM stock_checks WHERE check_id = OLD.check_id;
    IF v_old_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'STOCK_CHECK_IMMUTABLE::Không thể thay đổi chi tiết phiếu kiểm kê đã duyệt hoặc đã hủy.';
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status INTO v_new_status FROM stock_checks WHERE check_id = NEW.check_id;
    IF v_new_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'STOCK_CHECK_IMMUTABLE::Không thể thay đổi chi tiết phiếu kiểm kê đã duyệt hoặc đã hủy.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. H-05: Reject duplicate order_item_id entries even when restock_qty/damaged_qty differ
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

      -- Ensure every order_item_id appears strictly once with restock_qty + damaged_qty = oi.quantity
      SELECT COUNT(DISTINCT oi.order_item_id)::INTEGER INTO v_valid_match_count
      FROM (
        SELECT (elem->>'order_item_id')::BIGINT AS order_item_id,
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
        RAISE EXCEPTION 'INVALID_RECONCILE_ITEMS::Phải khai báo đủ mọi dòng sản phẩm của đơn hàng (không trùng dòng) với số nhập lại + số hư hại bằng đúng số lượng đã xuất.';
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
