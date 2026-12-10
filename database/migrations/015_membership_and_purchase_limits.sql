-- Membership policy is relational; spending remains derived from financial facts.
CREATE TABLE membership_tiers (
  tier_id SMALLINT PRIMARY KEY CHECK (tier_id BETWEEN 1 AND 4),
  code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(50) NOT NULL,
  minimum_spend NUMERIC(15,2) NOT NULL UNIQUE DEFERRABLE INITIALLY IMMEDIATE CHECK (minimum_spend >= 0),
  cart_sku_limit INTEGER NOT NULL CHECK (cart_sku_limit BETWEEN 30 AND 60),
  order_value_limit NUMERIC(15,2) NOT NULL CHECK (order_value_limit BETWEEN 30000000 AND 70000000),
  pending_order_limit INTEGER NOT NULL DEFAULT 5 CHECK (pending_order_limit = 5),
  CHECK (tier_id <> 1 OR minimum_spend = 0)
);
INSERT INTO membership_tiers VALUES
 (1,'MEMBER','Thành viên',0,30,30000000,5),
 (2,'SILVER','Bạc',10000000,40,40000000,5),
 (3,'GOLD','Vàng',30000000,50,50000000,5),
 (4,'DIAMOND','Kim cương',70000000,60,70000000,5);

CREATE TABLE customer_memberships (
  user_id BIGINT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  tier_id SMALLINT NOT NULL DEFAULT 1 REFERENCES membership_tiers(tier_id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_customer_memberships_tier ON customer_memberships(tier_id,user_id);
CREATE TABLE membership_history (
  history_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  old_tier_id SMALLINT REFERENCES membership_tiers(tier_id),
  new_tier_id SMALLINT NOT NULL REFERENCES membership_tiers(tier_id),
  spending NUMERIC(15,2) NOT NULL CHECK (spending >= 0),
  actor_id BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_membership_history_customer ON membership_history(user_id,history_id DESC);
CREATE INDEX idx_orders_pending_customer ON orders(user_id,order_id) WHERE status='PENDING';

CREATE FUNCTION fn_membership_spending(p_user_id BIGINT) RETURNS NUMERIC
LANGUAGE SQL VOLATILE SET search_path = public, pg_temp AS $$
 SELECT GREATEST(0,
   COALESCE((SELECT SUM(GREATEST(0,o.subtotal-o.discount_amount-o.exchange_credit_amount))
     FROM orders o JOIN payments p USING(order_id)
     WHERE o.user_id=p_user_id AND o.status='COMPLETED' AND p.method='COD'
       AND p.collected_at IS NOT NULL AND p.status IN ('COLLECTED','PARTIALLY_REFUNDED','REFUNDED')),0)
   - COALESCE((SELECT SUM(rf.merchandise_amount) FROM refunds rf
     JOIN payments p USING(payment_id) JOIN orders o ON o.order_id=p.order_id
     WHERE o.user_id=p_user_id AND o.status='COMPLETED' AND p.collected_at IS NOT NULL
       AND rf.status='COMPLETED'),0))::NUMERIC(15,2)
$$;

CREATE FUNCTION fn_refresh_membership(p_user_id BIGINT, p_reason TEXT DEFAULT 'FINANCIAL_CHANGE')
RETURNS VOID LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_spend NUMERIC(15,2); v_old SMALLINT; v_new SMALLINT;
BEGIN
  -- Canonical customer mutex: acquire before cart/order/inventory/financial locks.
  PERFORM user_id FROM users WHERE user_id=p_user_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r USING(role_id)
                 WHERE ur.user_id=p_user_id AND r.role_code='CUSTOMER') THEN RETURN; END IF;
  v_spend := fn_membership_spending(p_user_id);
  SELECT tier_id INTO v_new FROM membership_tiers WHERE minimum_spend<=v_spend
    ORDER BY minimum_spend DESC LIMIT 1;
  SELECT tier_id INTO v_old FROM customer_memberships WHERE user_id=p_user_id;
  INSERT INTO customer_memberships(user_id,tier_id) VALUES(p_user_id,v_new)
    ON CONFLICT(user_id) DO UPDATE SET tier_id=EXCLUDED.tier_id,updated_at=NOW();
  IF v_old IS DISTINCT FROM v_new THEN
    INSERT INTO membership_history(user_id,old_tier_id,new_tier_id,spending,actor_id,reason)
    VALUES(p_user_id,v_old,v_new,v_spend,NULLIF(current_setting('lucid.actor_id',true),'')::BIGINT,p_reason);
  END IF;
END; $$;

CREATE FUNCTION fn_membership_financial_change() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_user BIGINT;
BEGIN
  IF TG_TABLE_NAME='orders' THEN v_user:=NEW.user_id;
  ELSIF TG_TABLE_NAME='payments' THEN SELECT user_id INTO v_user FROM orders WHERE order_id=NEW.order_id;
  ELSE SELECT o.user_id INTO v_user FROM payments p JOIN orders o USING(order_id) WHERE p.payment_id=NEW.payment_id;
  END IF;
  PERFORM fn_refresh_membership(v_user,'FINANCIAL_CHANGE');
  RETURN NEW;
END; $$;
CREATE TRIGGER trg_membership_order AFTER UPDATE OF status ON orders
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION fn_membership_financial_change();
CREATE TRIGGER trg_membership_payment AFTER INSERT OR UPDATE OF status,collected_at ON payments
FOR EACH ROW EXECUTE FUNCTION fn_membership_financial_change();
CREATE TRIGGER trg_membership_refund AFTER INSERT OR UPDATE OF status ON refunds
FOR EACH ROW EXECUTE FUNCTION fn_membership_financial_change();

CREATE FUNCTION fn_membership_new_customer() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM roles WHERE role_id=NEW.role_id AND role_code='CUSTOMER') THEN
   PERFORM fn_refresh_membership(NEW.user_id,'CUSTOMER_CREATED');
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER trg_membership_new_customer AFTER INSERT ON user_roles
FOR EACH ROW EXECUTE FUNCTION fn_membership_new_customer();

-- Database backstop for every order creation path, including staff exchanges.
-- Replacement orders consume a pending slot; cap applies to the actual additional
-- payment after exchange credit. Existing orders are grandfathered on policy edits.
CREATE FUNCTION fn_order_membership_guard() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_tier membership_tiers%ROWTYPE; v_count INTEGER;
BEGIN
 PERFORM user_id FROM users WHERE user_id=NEW.user_id FOR UPDATE;
 SELECT t.* INTO v_tier FROM membership_tiers t JOIN customer_memberships m USING(tier_id) WHERE m.user_id=NEW.user_id;
 IF NOT FOUND THEN SELECT * INTO v_tier FROM membership_tiers WHERE tier_id=1; END IF;
 IF TG_OP='INSERT' AND NEW.total_amount>v_tier.order_value_limit THEN
   RAISE EXCEPTION 'ORDER_VALUE_LIMIT_EXCEEDED::Hạng % cho phép đặt đơn tối đa %đ. Vui lòng điều chỉnh giỏ hàng.',v_tier.name,v_tier.order_value_limit;
 END IF;
 IF NEW.status='PENDING' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'PENDING') THEN
   SELECT COUNT(*) INTO v_count FROM orders WHERE user_id=NEW.user_id AND status='PENDING' AND order_id<>NEW.order_id;
   IF v_count>=v_tier.pending_order_limit THEN
     RAISE EXCEPTION 'PENDING_ORDER_LIMIT_EXCEEDED::Bạn đang có 5 đơn hàng chờ xác nhận. Vui lòng chờ nhân viên xác nhận đơn hàng hiện tại trước khi đặt thêm.';
   END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER trg_order_membership_guard BEFORE INSERT OR UPDATE OF status ON orders
FOR EACH ROW EXECUTE FUNCTION fn_order_membership_guard();

CREATE FUNCTION fn_cart_membership_guard() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_user BIGINT; v_limit INTEGER; v_count INTEGER;
BEGIN
 SELECT user_id INTO v_user FROM carts WHERE cart_id=NEW.cart_id;
 PERFORM user_id FROM users WHERE user_id=v_user FOR UPDATE;
 PERFORM cart_id FROM carts WHERE cart_id=NEW.cart_id FOR UPDATE;
 SELECT t.cart_sku_limit INTO v_limit FROM membership_tiers t JOIN customer_memberships m USING(tier_id) WHERE m.user_id=v_user;
 IF v_limit IS NULL THEN SELECT cart_sku_limit INTO v_limit FROM membership_tiers WHERE tier_id=1; END IF;
 IF NOT EXISTS(SELECT 1 FROM cart_items WHERE cart_id=NEW.cart_id AND variant_id=NEW.variant_id) THEN
   SELECT COUNT(DISTINCT variant_id) INTO v_count FROM cart_items WHERE cart_id=NEW.cart_id;
   IF v_count>=v_limit THEN RAISE EXCEPTION 'CART_SKU_LIMIT_EXCEEDED::Giỏ hàng đã đạt giới hạn % SKU. Vui lòng xóa bớt sản phẩm trước khi thêm SKU mới.',v_limit; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER trg_cart_membership_guard BEFORE INSERT ON cart_items
FOR EACH ROW EXECUTE FUNCTION fn_cart_membership_guard();

CREATE FUNCTION fn_membership_policy_integrity() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF (SELECT COUNT(*) FROM membership_tiers)<>4 OR EXISTS(
   SELECT 1 FROM membership_tiers lo JOIN membership_tiers hi ON hi.tier_id=lo.tier_id+1
   WHERE hi.minimum_spend<=lo.minimum_spend
 ) THEN RAISE EXCEPTION 'INVALID_MEMBERSHIP_POLICY::Cần đủ 4 hạng với ngưỡng chi tiêu tăng dần.'; END IF;
 RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER trg_membership_policy_integrity AFTER INSERT OR UPDATE OR DELETE ON membership_tiers
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_membership_policy_integrity();

-- Initialize from existing facts without altering any account or order.
DO $$ DECLARE v_user BIGINT; BEGIN
 FOR v_user IN SELECT ur.user_id FROM user_roles ur JOIN roles r USING(role_id) WHERE r.role_code='CUSTOMER' ORDER BY ur.user_id LOOP
   PERFORM fn_refresh_membership(v_user,'MEMBERSHIP_MIGRATION');
 END LOOP;
END; $$;

-- New objects respect the established application/report roles when installed.
REVOKE EXECUTE ON FUNCTION fn_membership_spending(BIGINT),fn_refresh_membership(BIGINT,TEXT),fn_membership_financial_change(),fn_membership_new_customer(),fn_order_membership_guard(),fn_cart_membership_guard(),fn_membership_policy_integrity() FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='lucid_app') THEN
  GRANT SELECT,INSERT,UPDATE ON membership_tiers,customer_memberships TO lucid_app;
  GRANT SELECT,INSERT ON membership_history TO lucid_app;
  GRANT USAGE,SELECT ON SEQUENCE membership_history_history_id_seq TO lucid_app;
  GRANT EXECUTE ON FUNCTION fn_membership_spending(BIGINT),fn_refresh_membership(BIGINT,TEXT),fn_membership_financial_change(),fn_membership_new_customer(),fn_order_membership_guard(),fn_cart_membership_guard() TO lucid_app;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='lucid_report_reader') THEN
  GRANT SELECT ON membership_tiers,customer_memberships,membership_history TO lucid_report_reader;
 END IF;
END; $$;
