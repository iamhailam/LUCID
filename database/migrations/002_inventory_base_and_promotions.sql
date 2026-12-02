-- ==============================================================================
-- Migration 002: Suppliers, Inventory (1-1 SKU) & Promotions (#13, #14, #28-#31)
-- ==============================================================================

-- #13 suppliers
CREATE TABLE suppliers (
  supplier_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  phone VARCHAR(20),
  email VARCHAR(255),
  address TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- #14 inventory (1-1 với product_variants)
CREATE TABLE inventory (
  variant_id BIGINT PRIMARY KEY REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  quantity_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  quantity_reserved INTEGER NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
  quantity_available INTEGER GENERATED ALWAYS AS (quantity_on_hand - quantity_reserved) STORED,
  average_cost NUMERIC(15, 4) NOT NULL DEFAULT 0.0000 CHECK (average_cost >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_inventory_reserved_le_on_hand CHECK (quantity_reserved <= quantity_on_hand)
);

-- #28 promotions
CREATE TABLE promotions (
  promotion_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  description TEXT,
  type VARCHAR(20) NOT NULL
    CHECK (type IN ('PERCENTAGE', 'FLASH_SALE', 'BUY_X_GET_Y', 'VOUCHER', 'FREE_SHIPPING')),
  discount_type VARCHAR(20) NOT NULL
    CHECK (discount_type IN ('PERCENT', 'FIXED_AMOUNT', 'GIFT', 'FREE_SHIP')),
  discount_value NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (discount_value >= 0),
  min_order_value NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (min_order_value >= 0),
  max_discount NUMERIC(15, 2) CHECK (max_discount IS NULL OR max_discount >= 0),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  per_user_limit INTEGER CHECK (per_user_limit IS NULL OR per_user_limit > 0),
  priority INTEGER NOT NULL DEFAULT 100 CHECK (priority >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'ACTIVE', 'PAUSED', 'ENDED')),
  created_by BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_promotions_window CHECK (start_at < end_at),
  CONSTRAINT chk_promotions_usage_limit CHECK (usage_limit IS NULL OR usage_count <= usage_limit),
  CONSTRAINT chk_promotions_percent_cap CHECK (discount_type <> 'PERCENT' OR discount_value <= 100)
);

-- #29 promotion_products (kèm quota Flash Sale DEC-11)
CREATE TABLE promotion_products (
  promotion_id BIGINT NOT NULL REFERENCES promotions(promotion_id) ON DELETE RESTRICT,
  variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  quantity_limit INTEGER CHECK (quantity_limit IS NULL OR quantity_limit > 0),
  quantity_used INTEGER NOT NULL DEFAULT 0 CHECK (quantity_used >= 0),
  PRIMARY KEY (promotion_id, variant_id),
  CONSTRAINT chk_promotion_products_quota CHECK (quantity_limit IS NULL OR quantity_used <= quantity_limit)
);

-- #30 vouchers
CREATE TABLE vouchers (
  voucher_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  promotion_id BIGINT NOT NULL REFERENCES promotions(promotion_id) ON DELETE RESTRICT,
  code VARCHAR(50) NOT NULL UNIQUE
    CHECK (code = UPPER(TRIM(code)) AND LENGTH(code) >= 2),
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'PAUSED', 'EXPIRED')),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_vouchers_usage_limit CHECK (usage_limit IS NULL OR usage_count <= usage_limit)
);

-- #31 promotion_gifts
CREATE TABLE promotion_gifts (
  gift_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  promotion_id BIGINT NOT NULL REFERENCES promotions(promotion_id) ON DELETE RESTRICT,
  buy_variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  gift_variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  buy_qty INTEGER NOT NULL CHECK (buy_qty > 0),
  gift_qty INTEGER NOT NULL CHECK (gift_qty > 0),
  max_gift_per_order INTEGER CHECK (max_gift_per_order IS NULL OR max_gift_per_order > 0),
  UNIQUE (promotion_id, buy_variant_id, gift_variant_id)
);
