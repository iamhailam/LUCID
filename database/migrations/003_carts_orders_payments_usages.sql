-- ==============================================================================
-- Migration 003: Carts, Orders, Order Items, History, Payments, Promotion Usages
-- Bảng #22 - #27 và #32
-- ==============================================================================

-- #22 carts (1 giỏ hàng ACTIVE duy nhất mỗi khách hàng)
CREATE TABLE carts (
  cart_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'CONVERTED', 'ABANDONED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_carts_user_active ON carts (user_id) WHERE status = 'ACTIVE';

-- #23 cart_items
CREATE TABLE cart_items (
  cart_item_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cart_id BIGINT NOT NULL REFERENCES carts(cart_id) ON DELETE CASCADE,
  variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cart_id, variant_id)
);

-- #24 orders (source_return_id FK sẽ được gắn ở Migration 004 sau khi tạo bảng returns)
CREATE TABLE orders (
  order_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_code VARCHAR(40) NOT NULL UNIQUE,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(100),
  replacement_for_order_id BIGINT REFERENCES orders(order_id) ON DELETE RESTRICT,
  source_return_id BIGINT,
  recipient_name VARCHAR(150) NOT NULL,
  recipient_phone VARCHAR(20) NOT NULL,
  shipping_address_snapshot TEXT NOT NULL,
  subtotal NUMERIC(15, 2) NOT NULL CHECK (subtotal >= 0),
  direct_discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (direct_discount_amount >= 0),
  voucher_discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (voucher_discount_amount >= 0),
  discount_amount NUMERIC(15, 2) GENERATED ALWAYS AS (direct_discount_amount + voucher_discount_amount) STORED,
  shipping_fee NUMERIC(15, 2) NOT NULL DEFAULT 30000.00 CHECK (shipping_fee >= 0),
  shipping_discount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (shipping_discount >= 0),
  exchange_credit_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (exchange_credit_amount >= 0),
  total_amount NUMERIC(15, 2) NOT NULL CHECK (total_amount >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN (
      'PENDING', 'CONFIRMED', 'PACKING', 'SHIPPING',
      'DELIVERY_FAILED', 'DELIVERED', 'COMPLETED', 'CANCELLED'
    )),
  delivery_attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (delivery_attempt_count BETWEEN 0 AND 3),
  delivered_at TIMESTAMPTZ,
  return_reconciled_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_orders_not_self_replacement
    CHECK (replacement_for_order_id IS NULL OR replacement_for_order_id <> order_id),
  CONSTRAINT chk_orders_discount_le_subtotal
    CHECK ((direct_discount_amount + voucher_discount_amount) <= subtotal),
  CONSTRAINT chk_orders_ship_discount_le_fee
    CHECK (shipping_discount <= shipping_fee)
);

CREATE UNIQUE INDEX uq_orders_user_idempotency
  ON orders (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- #25 order_items
CREATE TABLE order_items (
  order_item_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(order_id) ON DELETE RESTRICT,
  variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  product_name_snapshot VARCHAR(200) NOT NULL,
  sku_snapshot VARCHAR(64) NOT NULL,
  color_name_snapshot VARCHAR(60) NOT NULL,
  size_code_snapshot VARCHAR(20) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(15, 2) NOT NULL CHECK (unit_price >= 0),
  unit_cost NUMERIC(15, 4) CHECK (unit_cost IS NULL OR unit_cost >= 0),
  direct_discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (direct_discount_amount >= 0),
  voucher_discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (voucher_discount_amount >= 0),
  discount_amount NUMERIC(15, 2) GENERATED ALWAYS AS (direct_discount_amount + voucher_discount_amount) STORED,
  line_total NUMERIC(15, 2) NOT NULL CHECK (line_total >= 0),
  is_gift BOOLEAN NOT NULL DEFAULT FALSE,
  gift_reference_price NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (gift_reference_price >= 0),
  source_promotion_id BIGINT REFERENCES promotions(promotion_id) ON DELETE RESTRICT,
  CONSTRAINT chk_order_items_line_math CHECK (
    (is_gift = TRUE AND unit_price = 0 AND direct_discount_amount = 0 AND voucher_discount_amount = 0 AND line_total = 0)
    OR
    (is_gift = FALSE AND line_total = (unit_price * quantity) - direct_discount_amount - voucher_discount_amount)
  )
);

-- #26 order_status_history
CREATE TABLE order_status_history (
  history_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(order_id) ON DELETE RESTRICT,
  old_status VARCHAR(20),
  new_status VARCHAR(20) NOT NULL
    CHECK (new_status IN (
      'PENDING', 'CONFIRMED', 'PACKING', 'SHIPPING',
      'DELIVERY_FAILED', 'DELIVERED', 'COMPLETED', 'CANCELLED'
    )),
  actor_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- #27 payments (1-1 với orders, chỉ hỗ trợ COD)
CREATE TABLE payments (
  payment_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL UNIQUE REFERENCES orders(order_id) ON DELETE RESTRICT,
  method VARCHAR(20) NOT NULL DEFAULT 'COD' CHECK (method = 'COD'),
  amount NUMERIC(15, 2) NOT NULL CHECK (amount >= 0),
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED')),
  collected_at TIMESTAMPTZ,
  confirmed_by BIGINT REFERENCES users(user_id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- #32 promotion_usages
CREATE TABLE promotion_usages (
  usage_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  promotion_id BIGINT NOT NULL REFERENCES promotions(promotion_id) ON DELETE RESTRICT,
  order_id BIGINT NOT NULL REFERENCES orders(order_id) ON DELETE RESTRICT,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  voucher_id BIGINT REFERENCES vouchers(voucher_id) ON DELETE RESTRICT,
  discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'APPLIED'
    CHECK (status IN ('APPLIED', 'RELEASED')),
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ,
  UNIQUE (promotion_id, order_id)
);
