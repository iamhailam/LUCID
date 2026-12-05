-- Remove objects from the retired cart/order migration on databases that applied it.
-- Existing carts, items, orders and recorded migration checksums stay intact.
DROP TRIGGER IF EXISTS trg_cart_items_max_sku ON cart_items;
DROP TRIGGER IF EXISTS trg_touch_cart_on_item_change ON cart_items;
DROP TRIGGER IF EXISTS trg_auto_create_cart_on_user_insert ON users;

DROP FUNCTION IF EXISTS fn_check_cart_max_items();
DROP FUNCTION IF EXISTS fn_touch_cart_updated_at();
DROP FUNCTION IF EXISTS fn_auto_create_cart_on_user_insert();
DROP FUNCTION IF EXISTS fn_upsert_cart_item(BIGINT, BIGINT, INTEGER);
DROP FUNCTION IF EXISTS fn_calculate_cod_checkout(BIGINT, VARCHAR);
DROP FUNCTION IF EXISTS fn_get_user_top_purchased(BIGINT, INTEGER);

DROP VIEW IF EXISTS vw_cart_details;
DROP VIEW IF EXISTS vw_order_history_detailed;
DROP VIEW IF EXISTS vw_user_order_summary;
