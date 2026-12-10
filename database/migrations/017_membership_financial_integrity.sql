-- Financial facts can be repaired by the database owner as well as through the
-- normal lifecycle API. Keep the derived tier projection synchronized for both.
CREATE OR REPLACE FUNCTION fn_membership_financial_change() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_user BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtext('lucid_membership_policy'));
  IF TG_TABLE_NAME='orders' THEN
    v_user:=CASE WHEN TG_OP='DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  ELSIF TG_TABLE_NAME='payments' THEN
    SELECT user_id INTO v_user FROM orders WHERE order_id=CASE WHEN TG_OP='DELETE' THEN OLD.order_id ELSE NEW.order_id END;
  ELSE
    SELECT o.user_id INTO v_user FROM payments p JOIN orders o USING(order_id)
      WHERE p.payment_id=CASE WHEN TG_OP='DELETE' THEN OLD.payment_id ELSE NEW.payment_id END;
  END IF;
  IF v_user IS NOT NULL THEN PERFORM fn_refresh_membership(v_user,'FINANCIAL_CHANGE'); END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER trg_membership_order ON orders;
DROP TRIGGER trg_membership_payment ON payments;
DROP TRIGGER trg_membership_refund ON refunds;
CREATE TRIGGER trg_membership_order AFTER UPDATE OR DELETE ON orders
FOR EACH ROW EXECUTE FUNCTION fn_membership_financial_change();
CREATE TRIGGER trg_membership_payment AFTER INSERT OR UPDATE OR DELETE ON payments
FOR EACH ROW EXECUTE FUNCTION fn_membership_financial_change();
CREATE TRIGGER trg_membership_refund AFTER INSERT OR UPDATE OR DELETE ON refunds
FOR EACH ROW EXECUTE FUNCTION fn_membership_financial_change();

-- Customer ownership and financial linkage are immutable. A correction changes
-- amounts/status through an audited transaction, never moves money to a user.
CREATE FUNCTION fn_membership_financial_identity() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF (TG_TABLE_NAME='orders' AND NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
   RAISE EXCEPTION 'FINANCIAL_IDENTITY_IMMUTABLE::Không thể chuyển giao dịch tài chính sang khách hàng khác.';
 END IF;
 RETURN NEW;
END; $$;
-- Separate trigger functions avoid referencing record fields from other tables.
CREATE FUNCTION fn_membership_payment_identity() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.order_id IS DISTINCT FROM OLD.order_id THEN
   RAISE EXCEPTION 'FINANCIAL_IDENTITY_IMMUTABLE::Không thể chuyển thanh toán sang đơn hàng khác.';
 END IF;
 RETURN NEW;
END; $$;
CREATE FUNCTION fn_membership_refund_identity() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF NEW.payment_id IS DISTINCT FROM OLD.payment_id THEN
   RAISE EXCEPTION 'FINANCIAL_IDENTITY_IMMUTABLE::Không thể chuyển hoàn tiền sang thanh toán khác.';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER trg_membership_order_identity BEFORE UPDATE OF user_id ON orders
FOR EACH ROW EXECUTE FUNCTION fn_membership_financial_identity();
CREATE TRIGGER trg_membership_payment_identity BEFORE UPDATE OF order_id ON payments
FOR EACH ROW EXECUTE FUNCTION fn_membership_payment_identity();
CREATE TRIGGER trg_membership_refund_identity BEFORE UPDATE OF payment_id ON refunds
FOR EACH ROW EXECUTE FUNCTION fn_membership_refund_identity();

REVOKE EXECUTE ON FUNCTION fn_membership_financial_identity(),fn_membership_payment_identity(),fn_membership_refund_identity() FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='lucid_app') THEN
  GRANT EXECUTE ON FUNCTION fn_membership_financial_identity(),fn_membership_payment_identity(),fn_membership_refund_identity() TO lucid_app;
 END IF;
END; $$;
