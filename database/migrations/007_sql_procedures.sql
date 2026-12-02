-- ==============================================================================
-- Migration 007: 8 Stored Procedures (SRS §8.3, ERD §6.1)
-- QUY TẮC BẮT BUỘC: Không tự COMMIT/ROLLBACK bên trong Procedure khi chạy trong
-- transaction do caller (Node withTransaction) quản lý; chỉ RAISE EXCEPTION.
-- ==============================================================================

-- 1. sp_receive_stock: Chốt phiếu nhập kho, cập nhật on_hand & giá vốn bình quân di động
CREATE OR REPLACE PROCEDURE sp_receive_stock(
  p_receipt_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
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

  SELECT * INTO v_receipt FROM stock_receipts WHERE receipt_id = p_receipt_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RECEIPT_NOT_FOUND::Phiếu nhập kho không tồn tại.';
  END IF;
  IF v_receipt.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'RECEIPT_ALREADY_POSTED::Phiếu nhập kho đã được chốt hoặc đã hủy, không thể chốt lại.';
  END IF;

  -- Khóa toàn bộ dòng inventory theo thứ tự variant_id ASC chống deadlock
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
END;
$$;

-- 2. sp_issue_stock: Chốt phiếu xuất kho (ORDER_FULFILLMENT giảm on_hand+reserved; MANUAL_OUT chỉ dùng available)
CREATE OR REPLACE PROCEDURE sp_issue_stock(
  p_issue_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_issue RECORD;
  v_order RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_new_on_hand INTEGER;
  v_new_reserved INTEGER;
  v_item_count INTEGER := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);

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
      -- MANUAL_OUT: tuyệt đối không xâm phạm quantity_reserved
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
END;
$$;

-- 3. sp_adjust_inventory: Duyệt kiểm kê tồn kho (chống stale count & cấm điều chỉnh dưới reserved)
CREATE OR REPLACE PROCEDURE sp_adjust_inventory(
  p_check_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_chk RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_delta INTEGER;
  v_cnt INTEGER := 0;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);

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
END;
$$;

-- 4. sp_create_order: Khóa inventory tăng dần (gồm cả quà), giữ reserved và tạo payment COD PENDING
CREATE OR REPLACE PROCEDURE sp_create_order(
  p_order_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_order RECORD;
  v_sku RECORD;
  v_inv RECORD;
  v_new_reserved INTEGER;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);

  SELECT * INTO v_order FROM orders WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND::Không tìm thấy đơn hàng.';
  END IF;

  -- Gom tổng SL theo variant_id (gồm cả hàng mua và quà tặng) & khóa tăng dần theo variant_id ASC
  FOR v_sku IN
    SELECT oi.variant_id,
           SUM(oi.quantity)::INTEGER AS total_qty,
           BOOL_OR(oi.is_gift) AS has_gift,
           BOOL_AND(oi.is_gift) AS only_gift
    FROM order_items oi
    WHERE oi.order_id = p_order_id
    GROUP BY oi.variant_id
    ORDER BY oi.variant_id ASC
  LOOP
    SELECT * INTO v_inv FROM inventory WHERE variant_id = v_sku.variant_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVENTORY_NOT_FOUND::Không tìm thấy tồn kho SKU.';
    END IF;

    IF v_inv.quantity_available < v_sku.total_qty THEN
      IF v_sku.only_gift THEN
        RAISE EXCEPTION 'GIFT_OUT_OF_STOCK::Quà tặng khuyến mãi vừa hết hàng. Vui lòng cập nhật lại giỏ hàng.';
      END IF;
      RAISE EXCEPTION 'INSUFFICIENT_STOCK::Sản phẩm không đủ tồn kho khả dụng.';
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

  -- Tạo bản ghi thanh toán COD PENDING (1-1 với orders)
  INSERT INTO payments (order_id, method, amount, status)
  VALUES (p_order_id, 'COD', v_order.total_amount, 'PENDING');
END;
$$;

-- 5. sp_cancel_order: Hủy đơn hợp lệ, giải phóng reserved & lượt KM đúng 1 lần (TC-06, TC-20)
CREATE OR REPLACE PROCEDURE sp_cancel_order(
  p_order_id BIGINT,
  p_actor_id BIGINT,
  p_reason TEXT,
  p_is_customer BOOLEAN DEFAULT FALSE
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_order RECORD;
  v_issued BOOLEAN;
  v_sku RECORD;
  v_inv RECORD;
  v_new_reserved INTEGER;
  v_usage RECORD;
  v_fs_item RECORD;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);
  PERFORM set_config('lucid.actor_id', p_actor_id::TEXT, true);
  PERFORM set_config('lucid.status_reason', COALESCE(p_reason, 'Hủy đơn hàng'), true);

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

  -- Nếu chưa xuất kho -> giải phóng reserved đúng 1 lần
  IF NOT v_issued THEN
    FOR v_sku IN
      SELECT variant_id, SUM(quantity)::INTEGER AS total_qty
      FROM order_items
      WHERE order_id = p_order_id
      GROUP BY variant_id
      ORDER BY variant_id ASC
    LOOP
      SELECT * INTO v_inv FROM inventory WHERE variant_id = v_sku.variant_id FOR UPDATE;
      v_new_reserved := GREATEST(0, v_inv.quantity_reserved - v_sku.total_qty);

      UPDATE inventory SET quantity_reserved = v_new_reserved WHERE variant_id = v_sku.variant_id;

      INSERT INTO stock_movements (
        variant_id, movement_type, delta_on_hand, delta_reserved,
        balance_on_hand_after, balance_reserved_after, unit_cost,
        source_type, order_id, actor_id, note
      ) VALUES (
        v_sku.variant_id, 'ORDER_RELEASE', 0, -(v_inv.quantity_reserved - v_new_reserved),
        v_inv.quantity_on_hand, v_new_reserved, v_inv.average_cost,
        'ORDER', p_order_id, p_actor_id, 'Giải phóng tồn giữ khi hủy đơn ' || v_order.order_code
      );
    END LOOP;
  END IF;

  -- Giải phóng lượt sử dụng khuyến mãi/voucher/Flash Sale đúng 1 lần (chỉ dòng đang APPLIED)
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

    IF v_usage.voucher_id IS NOT NULL THEN
      UPDATE vouchers
      SET usage_count = GREATEST(0, usage_count - 1)
      WHERE voucher_id = v_usage.voucher_id;
    END IF;

    -- Hoàn quota Flash Sale SKU (nếu có)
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
  END LOOP;

  UPDATE payments
  SET status = 'CANCELLED'
  WHERE order_id = p_order_id AND status = 'PENDING';

  UPDATE orders
  SET status = 'CANCELLED',
      cancelled_at = NOW(),
      cancel_reason = p_reason
  WHERE order_id = p_order_id;
END;
$$;

-- 6. sp_confirm_delivery: Xác nhận thu tiền COD và hoàn thành đơn (idempotent)
CREATE OR REPLACE PROCEDURE sp_confirm_delivery(
  p_order_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_order RECORD;
  v_pay RECORD;
BEGIN
  PERFORM set_config('lucid.actor_id', p_actor_id::TEXT, true);
  PERFORM set_config('lucid.status_reason', 'Xác nhận đã thu tiền COD và hoàn thành đơn', true);

  SELECT * INTO v_order FROM orders WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND::Đơn hàng không tồn tại.';
  END IF;

  SELECT * INTO v_pay FROM payments WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND::Không tìm thấy bản ghi thanh toán COD.';
  END IF;

  -- Idempotent guard: nếu đã hoàn thành & thu COD thì không ghi đè mốc collected_at
  IF v_order.status = 'COMPLETED' AND v_pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED') THEN
    RETURN;
  END IF;

  IF v_order.status <> 'DELIVERED' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ được xác nhận thu COD khi đơn hàng đã ở trạng thái DELIVERED.';
  END IF;

  IF v_pay.status <> 'PENDING' THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_COLLECTED::Thanh toán COD của đơn này đã được xử lý trước đó.';
  END IF;

  UPDATE payments
  SET status = 'COLLECTED',
      collected_at = NOW(),
      confirmed_by = p_actor_id
  WHERE payment_id = v_pay.payment_id;

  UPDATE orders
  SET status = 'COMPLETED',
      completed_at = NOW()
  WHERE order_id = p_order_id;
END;
$$;

-- 7. sp_process_return: Kho chốt kiểm tra hàng trả; chỉ nhập lại hàng GOOD theo giá vốn gốc (TC-13)
CREATE OR REPLACE PROCEDURE sp_process_return(
  p_return_id BIGINT,
  p_actor_id BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_ret RECORD;
  v_item RECORD;
  v_inv RECORD;
  v_new_cost NUMERIC(15, 4);
  v_new_on_hand INTEGER;
BEGIN
  PERFORM set_config('lucid.inventory_mutation_allowed', 'true', true);

  SELECT * INTO v_ret FROM returns WHERE return_id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RETURN_NOT_FOUND::Phiếu đổi trả không tồn tại.';
  END IF;
  IF v_ret.status <> 'RECEIVED' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ được kiểm định phiếu đổi trả đang ở trạng thái RECEIVED.';
  END IF;

  -- Khóa inventory theo variant_id ASC chỉ cho các dòng đạt chuẩn GOOD và restock_qty > 0
  FOR v_item IN
    SELECT ri.return_item_id, ri.restock_qty, ri.condition,
           oi.variant_id, COALESCE(oi.unit_cost, 0.0000) AS original_unit_cost
    FROM return_items ri
    JOIN order_items oi ON oi.order_item_id = ri.order_item_id
    WHERE ri.return_id = p_return_id
      AND ri.condition = 'GOOD'
      AND ri.restock_qty > 0
    ORDER BY oi.variant_id ASC, ri.return_item_id ASC
  LOOP
    SELECT * INTO v_inv FROM inventory WHERE variant_id = v_item.variant_id FOR UPDATE;
    v_new_cost := fn_calculate_average_cost(
      v_inv.quantity_on_hand, v_inv.average_cost, v_item.restock_qty, v_item.original_unit_cost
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
      v_new_on_hand, v_inv.quantity_reserved, v_item.original_unit_cost,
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
END;
$$;

-- 8. sp_process_refund: Hoàn tiền mô phỏng, chống hoàn lặp và chống vượt COD đã thu (TC-18, TC-21)
CREATE OR REPLACE PROCEDURE sp_process_refund(
  p_return_id BIGINT,
  p_actor_id BIGINT,
  p_merchandise_amount NUMERIC,
  p_shipping_amount NUMERIC DEFAULT 0,
  p_note TEXT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_ret RECORD;
  v_pay RECORD;
  v_existing_refunded NUMERIC := 0;
  v_new_refund NUMERIC := 0;
BEGIN
  SELECT * INTO v_ret FROM returns WHERE return_id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RETURN_NOT_FOUND::Phiếu đổi trả không tồn tại.';
  END IF;
  IF v_ret.status <> 'INSPECTED' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Chỉ được hoàn tiền khi phiếu đổi trả đã qua kiểm định (INSPECTED).';
  END IF;

  SELECT * INTO v_pay FROM payments WHERE order_id = v_ret.order_id FOR UPDATE;
  IF NOT FOUND OR v_pay.status NOT IN ('COLLECTED', 'PARTIALLY_REFUNDED') THEN
    RAISE EXCEPTION 'PAYMENT_NOT_COLLECTED::Đơn hàng chưa xác nhận thu COD hoặc đã hoàn đủ tiền.';
  END IF;

  IF EXISTS (SELECT 1 FROM refunds WHERE return_id = p_return_id) THEN
    RAISE EXCEPTION 'ALREADY_REFUNDED::Yêu cầu đổi trả này đã được hoàn tiền trước đó.';
  END IF;

  v_new_refund := ROUND(COALESCE(p_merchandise_amount, 0) + COALESCE(p_shipping_amount, 0), 2);
  IF v_new_refund <= 0 THEN
    RAISE EXCEPTION 'INVALID_REFUND_AMOUNT::Số tiền hoàn phải lớn hơn 0.';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_existing_refunded
  FROM refunds
  WHERE payment_id = v_pay.payment_id AND status = 'COMPLETED';

  IF (v_existing_refunded + v_new_refund) > v_pay.amount THEN
    RAISE EXCEPTION 'REFUND_EXCEEDS_PAID_AMOUNT::Tổng số tiền hoàn vượt quá số tiền COD đã thu của đơn hàng.';
  END IF;

  INSERT INTO refunds (
    return_id, payment_id, merchandise_amount, shipping_amount, status, processed_by, note, refunded_at
  ) VALUES (
    p_return_id, v_pay.payment_id,
    ROUND(COALESCE(p_merchandise_amount, 0), 2),
    ROUND(COALESCE(p_shipping_amount, 0), 2),
    'COMPLETED', p_actor_id, p_note, NOW()
  );

  UPDATE payments
  SET status = CASE
    WHEN (v_existing_refunded + v_new_refund) >= v_pay.amount THEN 'REFUNDED'
    ELSE 'PARTIALLY_REFUNDED'
  END
  WHERE payment_id = v_pay.payment_id;

  UPDATE returns
  SET status = 'RESOLVED',
      resolved_by = p_actor_id,
      resolved_at = NOW()
  WHERE return_id = p_return_id;

  INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
  VALUES (p_return_id, 'INSPECTED', 'RESOLVED', p_actor_id, COALESCE(p_note, 'Hoàn tiền mô phỏng hoàn tất'));
END;
$$;
