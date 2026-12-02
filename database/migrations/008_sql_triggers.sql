-- ==============================================================================
-- Migration 008: 5 Remaining Trigger Groups (SRS §8.3, ERD §6.3)
-- (Nhóm 1 trg_update_timestamp đã tạo tại Migration 005)
-- QUY TẮC: Trigger CHỈ kiểm tra (validate) hoặc ghi history — KHÔNG tự UPDATE tồn!
-- ==============================================================================

-- Nhóm 2: trg_inventory_audit — Chặn mọi chỉnh sửa inventory trái luồng không qua Procedure
CREATE OR REPLACE FUNCTION fn_trg_inventory_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.quantity_on_hand <> OLD.quantity_on_hand
      OR NEW.quantity_reserved <> OLD.quantity_reserved
      OR NEW.average_cost <> OLD.average_cost) THEN
    IF current_setting('lucid.inventory_mutation_allowed', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'DIRECT_INVENTORY_MUTATION_FORBIDDEN::Cấm cập nhật trực tiếp tồn kho ngoài Stored Procedure / Transaction được cấp phép.';
    END IF;
  END IF;

  IF NEW.quantity_reserved < 0 OR NEW.quantity_on_hand < 0 OR NEW.quantity_reserved > NEW.quantity_on_hand THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK::Vi phạm bất biến 0 <= reserved <= on_hand.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_inventory_audit
  BEFORE UPDATE ON inventory
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_inventory_audit();

-- Nhóm 3: trg_validate_order_transition — Bảo vệ máy trạng thái đơn hàng (state-machines.md)
CREATE OR REPLACE FUNCTION fn_trg_validate_order_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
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
        IF OLD.delivery_attempt_count >= 3 THEN
          RAISE EXCEPTION 'MAX_DELIVERY_ATTEMPTS_EXCEEDED::Đơn hàng đã vượt quá tối đa 3 lần giao lại.';
        END IF;
        v_allowed := TRUE;
      ELSIF NEW.status = 'CANCELLED' THEN
        IF NEW.return_reconciled_at IS NULL THEN
          RAISE EXCEPTION 'RETURN_NOT_RECONCILED::Không thể hủy đơn giao thất bại khi kho chưa xác nhận nhận và đối soát hàng hoàn.';
        END IF;
        v_allowed := TRUE;
      END IF;
    WHEN 'DELIVERED' THEN
      v_allowed := NEW.status = 'COMPLETED';
    ELSE
      v_allowed := FALSE;
  END CASE;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION::Không thể chuyển trạng thái đơn từ % sang %.', OLD.status, NEW.status;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_order_transition
  BEFORE UPDATE OF status ON orders
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_validate_order_transition();

-- Nhóm 4: trg_order_status_history — Đầu mối duy nhất ghi lịch sử trạng thái đơn (chống ghi đúp)
CREATE OR REPLACE FUNCTION fn_trg_order_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_actor_text TEXT;
  v_actor_id BIGINT;
  v_reason TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  v_actor_text := current_setting('lucid.actor_id', true);
  v_actor_id := COALESCE(NULLIF(v_actor_text, '')::BIGINT, NEW.user_id);
  v_reason := NULLIF(current_setting('lucid.status_reason', true), '');

  INSERT INTO order_status_history (order_id, old_status, new_status, actor_id, reason)
  VALUES (
    NEW.order_id,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.status END,
    NEW.status,
    v_actor_id,
    COALESCE(v_reason, CASE WHEN TG_OP = 'INSERT' THEN 'Khởi tạo đơn hàng COD' ELSE NEW.cancel_reason END)
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_order_status_history
  AFTER INSERT OR UPDATE OF status ON orders
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_order_status_history();

-- Nhóm 5: trg_validate_return — Kiểm tra điều kiện 7 ngày, trạng thái đổi trả & SL trả hợp lệ
CREATE OR REPLACE FUNCTION fn_trg_validate_return_header()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_elig RECORD;
  v_allowed BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO v_elig FROM fn_check_return_eligibility(NEW.order_id, NULL, NEW.requested_at);
    IF NOT v_elig.is_eligible THEN
      RAISE EXCEPTION '%::Đơn hàng không đủ điều kiện gửi yêu cầu đổi trả (phải đã nhận hàng và trong vòng 7 ngày).', v_elig.error_code;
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

CREATE TRIGGER trg_validate_return
  BEFORE INSERT OR UPDATE OF status ON returns
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_validate_return_header();

CREATE OR REPLACE FUNCTION fn_trg_validate_return_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_ret_order_id BIGINT;
  v_oi RECORD;
  v_other_qty INTEGER := 0;
BEGIN
  SELECT order_id INTO v_ret_order_id FROM returns WHERE return_id = NEW.return_id;
  SELECT order_id, quantity INTO v_oi FROM order_items WHERE order_item_id = NEW.order_item_id;

  IF v_oi.order_id IS DISTINCT FROM v_ret_order_id THEN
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

CREATE TRIGGER trg_validate_return_items
  BEFORE INSERT OR UPDATE OF quantity ON return_items
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_validate_return_item();

-- Nhóm 6: trg_validate_review — Chỉ người đã mua & đã nhận hàng mới được đánh giá (TC-14)
CREATE OR REPLACE FUNCTION fn_trg_validate_review()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_elig RECORD;
  v_actual_product_id BIGINT;
BEGIN
  SELECT * INTO v_elig FROM fn_check_review_eligibility(NEW.order_item_id, NEW.user_id);
  IF NOT v_elig.is_eligible THEN
    RAISE EXCEPTION '%::Bạn chỉ có thể đánh giá sản phẩm đã mua trong đơn hàng đã nhận.', v_elig.error_code;
  END IF;

  SELECT pv.product_id INTO v_actual_product_id
  FROM order_items oi
  JOIN product_variants pv ON pv.variant_id = oi.variant_id
  WHERE oi.order_item_id = NEW.order_item_id;

  IF NEW.product_id <> v_actual_product_id THEN
    RAISE EXCEPTION 'REVIEW_NOT_ELIGIBLE::Mã sản phẩm đánh giá không khớp chi tiết đơn hàng.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_review
  BEFORE INSERT ON reviews
  FOR EACH ROW
  EXECUTE FUNCTION fn_trg_validate_review();
