-- ==============================================================================
-- Migration 004: Returns, Refunds, Reviews, Return History (#33-#36, #38)
--                & Stock Documents / Movements (#15-#21)
-- ==============================================================================

-- #33 returns
CREATE TABLE returns (
  return_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  return_code VARCHAR(40) NOT NULL UNIQUE,
  order_id BIGINT NOT NULL REFERENCES orders(order_id) ON DELETE RESTRICT,
  requested_by BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  approved_by BIGINT REFERENCES users(user_id) ON DELETE RESTRICT,
  inspected_by BIGINT REFERENCES users(user_id) ON DELETE RESTRICT,
  resolved_by BIGINT REFERENCES users(user_id) ON DELETE RESTRICT,
  type VARCHAR(20) NOT NULL CHECK (type IN ('RETURN', 'EXCHANGE')),
  status VARCHAR(20) NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'RECEIVED', 'INSPECTED', 'RESOLVED')),
  reason TEXT NOT NULL,
  rejection_reason TEXT,
  is_store_fault BOOLEAN NOT NULL DEFAULT FALSE,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  inspected_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Gắn FK orders.source_return_id -> returns(return_id)
ALTER TABLE orders
  ADD CONSTRAINT fk_orders_source_return
  FOREIGN KEY (source_return_id) REFERENCES returns(return_id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX uq_orders_source_return
  ON orders (source_return_id)
  WHERE source_return_id IS NOT NULL;

-- #34 return_items
CREATE TABLE return_items (
  return_item_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  return_id BIGINT NOT NULL REFERENCES returns(return_id) ON DELETE RESTRICT,
  order_item_id BIGINT NOT NULL REFERENCES order_items(order_item_id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  accepted_qty INTEGER NOT NULL DEFAULT 0 CHECK (accepted_qty >= 0),
  restock_qty INTEGER NOT NULL DEFAULT 0 CHECK (restock_qty >= 0),
  condition VARCHAR(30)
    CHECK (condition IS NULL OR condition IN ('GOOD', 'DEFECTIVE_STORE', 'DAMAGED_BY_CUSTOMER')),
  exchange_variant_id BIGINT REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  gift_deduction_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (gift_deduction_amount >= 0),
  refund_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (refund_amount >= 0),
  inspection_note TEXT,
  UNIQUE (return_id, order_item_id),
  CONSTRAINT chk_return_items_qty_bounds
    CHECK (accepted_qty <= quantity AND restock_qty <= accepted_qty),
  CONSTRAINT chk_return_items_non_good_no_restock
    CHECK (condition IS NULL OR condition = 'GOOD' OR restock_qty = 0),
  CONSTRAINT chk_return_items_customer_damaged_no_accept
    CHECK (condition IS NULL OR condition <> 'DAMAGED_BY_CUSTOMER' OR accepted_qty = 0)
);

-- #35 refunds (UNIQUE(return_id) chống hoàn tiền lặp TC-21)
CREATE TABLE refunds (
  refund_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  return_id BIGINT NOT NULL UNIQUE REFERENCES returns(return_id) ON DELETE RESTRICT,
  payment_id BIGINT NOT NULL REFERENCES payments(payment_id) ON DELETE RESTRICT,
  merchandise_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (merchandise_amount >= 0),
  shipping_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (shipping_amount >= 0),
  amount NUMERIC(15, 2) GENERATED ALWAYS AS (merchandise_amount + shipping_amount) STORED,
  status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'
    CHECK (status IN ('PENDING', 'COMPLETED')),
  processed_by BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  note TEXT,
  refunded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_refunds_positive_amount CHECK ((merchandise_amount + shipping_amount) > 0)
);

-- #36 reviews
CREATE TABLE reviews (
  review_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_item_id BIGINT NOT NULL UNIQUE REFERENCES order_items(order_item_id) ON DELETE RESTRICT,
  product_id BIGINT NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  content TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'VISIBLE'
    CHECK (status IN ('VISIBLE', 'HIDDEN')),
  hidden_reason TEXT,
  moderated_by BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- #38 return_status_history (đã duyệt tại Gate 2)
CREATE TABLE return_status_history (
  history_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  return_id BIGINT NOT NULL REFERENCES returns(return_id) ON DELETE RESTRICT,
  old_status VARCHAR(20),
  new_status VARCHAR(20) NOT NULL
    CHECK (new_status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'RECEIVED', 'INSPECTED', 'RESOLVED')),
  actor_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- #15 stock_receipts
CREATE TABLE stock_receipts (
  receipt_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  supplier_id BIGINT NOT NULL REFERENCES suppliers(supplier_id) ON DELETE RESTRICT,
  created_by BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  posted_by BIGINT REFERENCES users(user_id) ON DELETE RESTRICT,
  receipt_code VARCHAR(40) NOT NULL UNIQUE,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'POSTED', 'CANCELLED')),
  note TEXT,
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_stock_receipts_posted_at
    CHECK ((status = 'POSTED' AND posted_at IS NOT NULL) OR status <> 'POSTED')
);

-- #16 stock_receipt_items
CREATE TABLE stock_receipt_items (
  receipt_item_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  receipt_id BIGINT NOT NULL REFERENCES stock_receipts(receipt_id) ON DELETE RESTRICT,
  variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(15, 4) NOT NULL CHECK (unit_cost >= 0),
  UNIQUE (receipt_id, variant_id)
);

-- #17 stock_issues
CREATE TABLE stock_issues (
  issue_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT REFERENCES orders(order_id) ON DELETE RESTRICT,
  created_by BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  posted_by BIGINT REFERENCES users(user_id) ON DELETE RESTRICT,
  issue_code VARCHAR(40) NOT NULL UNIQUE,
  issue_type VARCHAR(25) NOT NULL
    CHECK (issue_type IN ('ORDER_FULFILLMENT', 'MANUAL_OUT')),
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'POSTED', 'CANCELLED')),
  reason TEXT,
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_stock_issues_type_order CHECK (
    (issue_type = 'ORDER_FULFILLMENT' AND order_id IS NOT NULL)
    OR
    (issue_type = 'MANUAL_OUT' AND order_id IS NULL)
  ),
  CONSTRAINT chk_stock_issues_posted_at
    CHECK ((status = 'POSTED' AND posted_at IS NOT NULL) OR status <> 'POSTED')
);

CREATE UNIQUE INDEX uq_stock_issues_order_posted
  ON stock_issues (order_id)
  WHERE order_id IS NOT NULL AND status = 'POSTED';

-- #18 stock_issue_items
CREATE TABLE stock_issue_items (
  issue_item_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  issue_id BIGINT NOT NULL REFERENCES stock_issues(issue_id) ON DELETE RESTRICT,
  variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  order_item_id BIGINT REFERENCES order_items(order_item_id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(15, 4) NOT NULL CHECK (unit_cost >= 0)
);

-- #20 stock_checks
CREATE TABLE stock_checks (
  check_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  check_code VARCHAR(40) NOT NULL UNIQUE,
  created_by BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  approved_by BIGINT REFERENCES users(user_id) ON DELETE RESTRICT,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'APPROVED', 'CANCELLED')),
  reason TEXT NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- #21 stock_check_items
CREATE TABLE stock_check_items (
  check_item_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  check_id BIGINT NOT NULL REFERENCES stock_checks(check_id) ON DELETE RESTRICT,
  variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  expected_qty INTEGER NOT NULL CHECK (expected_qty >= 0),
  counted_qty INTEGER NOT NULL CHECK (counted_qty >= 0),
  adjustment_qty INTEGER GENERATED ALWAYS AS (counted_qty - expected_qty) STORED,
  note TEXT,
  UNIQUE (check_id, variant_id)
);

-- #19 stock_movements (5 FK nguồn cụ thể + CHECK toàn vẹn theo SRS §7.3)
CREATE TABLE stock_movements (
  movement_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id BIGINT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
  movement_type VARCHAR(30) NOT NULL CHECK (movement_type IN (
    'RECEIPT', 'ORDER_RESERVE', 'ORDER_RELEASE', 'ORDER_ISSUE',
    'MANUAL_ISSUE', 'STOCK_ADJUST', 'RETURN_RESTOCK', 'DELIVERY_FAILED_RESTOCK'
  )),
  delta_on_hand INTEGER NOT NULL DEFAULT 0,
  delta_reserved INTEGER NOT NULL DEFAULT 0,
  balance_on_hand_after INTEGER NOT NULL CHECK (balance_on_hand_after >= 0),
  balance_reserved_after INTEGER NOT NULL CHECK (balance_reserved_after >= 0),
  unit_cost NUMERIC(15, 4) NOT NULL DEFAULT 0.0000 CHECK (unit_cost >= 0),
  source_type VARCHAR(25) NOT NULL
    CHECK (source_type IN ('STOCK_RECEIPT', 'STOCK_ISSUE', 'STOCK_CHECK', 'ORDER', 'RETURN')),
  receipt_id BIGINT REFERENCES stock_receipts(receipt_id) ON DELETE RESTRICT,
  issue_id BIGINT REFERENCES stock_issues(issue_id) ON DELETE RESTRICT,
  check_id BIGINT REFERENCES stock_checks(check_id) ON DELETE RESTRICT,
  order_id BIGINT REFERENCES orders(order_id) ON DELETE RESTRICT,
  return_id BIGINT REFERENCES returns(return_id) ON DELETE RESTRICT,
  actor_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_stock_movements_non_zero_delta CHECK (delta_on_hand <> 0 OR delta_reserved <> 0),
  CONSTRAINT chk_stock_movements_balance_invariant CHECK (balance_reserved_after <= balance_on_hand_after),
  CONSTRAINT chk_stock_movements_exact_source_fk CHECK (
    (source_type = 'STOCK_RECEIPT' AND receipt_id IS NOT NULL AND issue_id IS NULL AND check_id IS NULL AND order_id IS NULL AND return_id IS NULL)
    OR (source_type = 'STOCK_ISSUE' AND receipt_id IS NULL AND issue_id IS NOT NULL AND check_id IS NULL AND order_id IS NULL AND return_id IS NULL)
    OR (source_type = 'STOCK_CHECK' AND receipt_id IS NULL AND issue_id IS NULL AND check_id IS NOT NULL AND order_id IS NULL AND return_id IS NULL)
    OR (source_type = 'ORDER' AND receipt_id IS NULL AND issue_id IS NULL AND check_id IS NULL AND order_id IS NOT NULL AND return_id IS NULL)
    OR (source_type = 'RETURN' AND receipt_id IS NULL AND issue_id IS NULL AND check_id IS NULL AND order_id IS NULL AND return_id IS NOT NULL)
  )
);
