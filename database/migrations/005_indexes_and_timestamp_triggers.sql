-- ==============================================================================
-- Migration 005: Strategic Indexes (ERD §4) & trg_update_timestamp Triggers
-- ==============================================================================

-- Strategic B-Tree / Composite / Partial Indexes
CREATE INDEX idx_addresses_user_id ON addresses (user_id);
CREATE INDEX idx_products_category_status ON products (category_id, status);
CREATE INDEX idx_products_brand_status ON products (brand_id, status);
CREATE INDEX idx_products_gender_status ON products (gender, status);
CREATE INDEX idx_products_created_at_active ON products (created_at DESC) WHERE status = 'ACTIVE';
CREATE INDEX idx_variants_product_status ON product_variants (product_id, status);
CREATE INDEX idx_variants_price_active ON product_variants (selling_price) WHERE status = 'ACTIVE';
CREATE INDEX idx_product_images_product_sort ON product_images (product_id, sort_order);
CREATE INDEX idx_inventory_available_threshold ON inventory (quantity_available, low_stock_threshold);
CREATE INDEX idx_stock_movements_variant_time ON stock_movements (variant_id, created_at DESC);
CREATE INDEX idx_stock_movements_source_time ON stock_movements (source_type, created_at DESC);
CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);
CREATE INDEX idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX idx_orders_replacement ON orders (replacement_for_order_id) WHERE replacement_for_order_id IS NOT NULL;
CREATE INDEX idx_order_items_order_id ON order_items (order_id);
CREATE INDEX idx_order_items_variant_id ON order_items (variant_id);
CREATE INDEX idx_order_history_order_time ON order_status_history (order_id, created_at ASC);
CREATE INDEX idx_payments_collected_at ON payments (collected_at)
  WHERE status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED');
CREATE INDEX idx_promotions_active_window ON promotions (status, type, start_at, end_at);
CREATE INDEX idx_promo_usages_promo_user ON promotion_usages (promotion_id, user_id, status);
CREATE INDEX idx_returns_order_status ON returns (order_id, status);
CREATE INDEX idx_return_items_order_item ON return_items (order_item_id);
CREATE INDEX idx_refunds_refunded_at ON refunds (refunded_at) WHERE status = 'COMPLETED';
CREATE INDEX idx_reviews_product_visible ON reviews (product_id, created_at DESC) WHERE status = 'VISIBLE';

-- Nhóm Trigger 1: trg_update_timestamp trên tất cả các bảng có cột updated_at
DO $$
DECLARE
  tbl TEXT;
  tables_with_updated_at TEXT[] := ARRAY[
    'users', 'addresses', 'categories', 'brands', 'products', 'product_variants',
    'suppliers', 'inventory', 'stock_receipts', 'stock_issues', 'stock_checks',
    'carts', 'cart_items', 'orders', 'payments', 'promotions', 'vouchers',
    'returns', 'reviews'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables_with_updated_at LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%I_update_timestamp BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END;
$$;
