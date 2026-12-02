-- ==============================================================================
-- Migration 009: 10 Reporting & Operational Views (SRS §8.3, ERD §6.4, DEC-19)
-- Tất cả báo cáo chuẩn múi giờ Asia/Ho_Chi_Minh, tách phí ship, hoàn tiền theo ngày hoàn,
-- COGS tính cả quà & chỉ đảo hàng restock, trừ exchange_credit chống double count.
-- ==============================================================================

-- 1. vw_product_catalog (KHÔNG lộ giá vốn)
CREATE OR REPLACE VIEW vw_product_catalog AS
WITH variant_agg AS (
  SELECT pv.product_id,
         MIN(pv.selling_price) AS min_price,
         MAX(pv.selling_price) AS max_price,
         COUNT(pv.variant_id)::INTEGER AS active_variant_count,
         COALESCE(SUM(inv.quantity_available), 0)::INTEGER AS total_available
  FROM product_variants pv
  JOIN inventory inv ON inv.variant_id = pv.variant_id
  WHERE pv.status = 'ACTIVE'
  GROUP BY pv.product_id
)
SELECT p.product_id, p.name, p.slug, p.gender, p.status, p.created_at,
       c.category_id, c.name AS category_name, c.slug AS category_slug,
       b.brand_id, b.name AS brand_name, b.slug AS brand_slug,
       va.min_price, va.max_price, va.active_variant_count, va.total_available,
       (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.product_id
        ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC LIMIT 1) AS primary_image_url
FROM products p
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
JOIN variant_agg va ON va.product_id = p.product_id
WHERE p.status = 'ACTIVE' AND c.status = 'ACTIVE' AND b.status = 'ACTIVE';

-- 2. vw_inventory_summary
CREATE OR REPLACE VIEW vw_inventory_summary AS
SELECT inv.variant_id,
       pv.sku,
       pv.selling_price,
       pv.status AS variant_status,
       p.product_id,
       p.name AS product_name,
       p.slug AS product_slug,
       c.name AS category_name,
       b.name AS brand_name,
       co.name AS color_name,
       sz.size_code,
       inv.quantity_on_hand,
       inv.quantity_reserved,
       inv.quantity_available,
       inv.average_cost,
       ROUND(inv.quantity_on_hand::NUMERIC * inv.average_cost, 2) AS inventory_value,
       inv.low_stock_threshold,
       (inv.quantity_available <= inv.low_stock_threshold) AS is_low_stock,
       inv.updated_at
FROM inventory inv
JOIN product_variants pv ON pv.variant_id = inv.variant_id
JOIN products p ON p.product_id = pv.product_id
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
JOIN colors co ON co.color_id = pv.color_id
JOIN sizes sz ON sz.size_id = pv.size_id;

-- 3. vw_low_stock
CREATE OR REPLACE VIEW vw_low_stock AS
SELECT *
FROM vw_inventory_summary
WHERE variant_status = 'ACTIVE'
  AND quantity_available <= low_stock_threshold
ORDER BY quantity_available ASC, variant_id ASC;

-- 4. vw_order_details (Pre-aggregate items tránh JOIN nhân bản)
CREATE OR REPLACE VIEW vw_order_details AS
WITH item_agg AS (
  SELECT order_id,
         COUNT(*)::INTEGER AS line_count,
         COALESCE(SUM(quantity), 0)::INTEGER AS total_quantity,
         COALESCE(SUM(CASE WHEN is_gift THEN quantity ELSE 0 END), 0)::INTEGER AS gift_quantity
  FROM order_items
  GROUP BY order_id
),
issue_agg AS (
  SELECT order_id,
         BOOL_OR(status = 'POSTED') AS is_stock_issued
  FROM stock_issues
  WHERE order_id IS NOT NULL
  GROUP BY order_id
)
SELECT o.order_id, o.order_code, o.user_id, u.email AS customer_email, u.full_name AS customer_name,
       o.replacement_for_order_id, o.status, o.subtotal, o.direct_discount_amount,
       o.voucher_discount_amount, o.discount_amount, o.shipping_fee, o.shipping_discount,
       o.exchange_credit_amount, o.total_amount, o.delivery_attempt_count,
       o.delivered_at, o.return_reconciled_at, o.completed_at, o.created_at,
       p.payment_id, p.method AS payment_method, p.status AS payment_status, p.collected_at,
       COALESCE(ia.line_count, 0) AS line_count,
       COALESCE(ia.total_quantity, 0) AS total_quantity,
       COALESCE(ia.gift_quantity, 0) AS gift_quantity,
       COALESCE(isa.is_stock_issued, FALSE) AS is_stock_issued
FROM orders o
JOIN users u ON u.user_id = o.user_id
LEFT JOIN payments p ON p.order_id = o.order_id
LEFT JOIN item_agg ia ON ia.order_id = o.order_id
LEFT JOIN issue_agg isa ON isa.order_id = o.order_id;

-- 5. vw_daily_revenue (Asia/Ho_Chi_Minh, tách ship, trừ refund theo ngày hoàn, trừ exchange_credit)
CREATE OR REPLACE VIEW vw_daily_revenue AS
WITH recognized_orders AS (
  SELECT (p.collected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE AS report_date,
         COUNT(o.order_id)::INTEGER AS order_count,
         COALESCE(SUM(GREATEST(0, (o.subtotal - o.discount_amount) - o.exchange_credit_amount)), 0)::NUMERIC(15,2) AS gross_merchandise_revenue,
         COALESCE(SUM(o.shipping_fee - o.shipping_discount), 0)::NUMERIC(15,2) AS shipping_collected
  FROM orders o
  JOIN payments p ON p.order_id = o.order_id
  WHERE o.status IN ('DELIVERED', 'COMPLETED')
    AND p.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND p.collected_at IS NOT NULL
  GROUP BY (p.collected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE
),
daily_refunds AS (
  SELECT (rf.refunded_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE AS report_date,
         COALESCE(SUM(rf.merchandise_amount), 0)::NUMERIC(15,2) AS merchandise_refunded,
         COALESCE(SUM(rf.shipping_amount), 0)::NUMERIC(15,2) AS shipping_refunded
  FROM refunds rf
  WHERE rf.status = 'COMPLETED'
  GROUP BY (rf.refunded_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE
),
all_dates AS (
  SELECT report_date FROM recognized_orders
  UNION
  SELECT report_date FROM daily_refunds
)
SELECT d.report_date,
       COALESCE(ro.order_count, 0)::INTEGER AS order_count,
       COALESCE(ro.gross_merchandise_revenue, 0.00)::NUMERIC(15,2) AS gross_merchandise_revenue,
       COALESCE(dr.merchandise_refunded, 0.00)::NUMERIC(15,2) AS merchandise_refunded,
       (COALESCE(ro.gross_merchandise_revenue, 0.00) - COALESCE(dr.merchandise_refunded, 0.00))::NUMERIC(15,2) AS net_merchandise_revenue,
       COALESCE(ro.shipping_collected, 0.00)::NUMERIC(15,2) AS shipping_collected,
       COALESCE(dr.shipping_refunded, 0.00)::NUMERIC(15,2) AS shipping_refunded,
       (COALESCE(ro.shipping_collected, 0.00) - COALESCE(dr.shipping_refunded, 0.00))::NUMERIC(15,2) AS net_shipping_revenue
FROM all_dates d
LEFT JOIN recognized_orders ro ON ro.report_date = d.report_date
LEFT JOIN daily_refunds dr ON dr.report_date = d.report_date
ORDER BY d.report_date DESC;

-- 6. vw_monthly_revenue
CREATE OR REPLACE VIEW vw_monthly_revenue AS
SELECT TO_CHAR(report_date, 'YYYY-MM') AS report_month,
       SUM(order_count)::INTEGER AS order_count,
       SUM(gross_merchandise_revenue)::NUMERIC(15,2) AS gross_merchandise_revenue,
       SUM(merchandise_refunded)::NUMERIC(15,2) AS merchandise_refunded,
       SUM(net_merchandise_revenue)::NUMERIC(15,2) AS net_merchandise_revenue,
       SUM(shipping_collected)::NUMERIC(15,2) AS shipping_collected,
       SUM(shipping_refunded)::NUMERIC(15,2) AS shipping_refunded,
       SUM(net_shipping_revenue)::NUMERIC(15,2) AS net_shipping_revenue
FROM vw_daily_revenue
GROUP BY TO_CHAR(report_date, 'YYYY-MM')
ORDER BY report_month DESC;

-- 7. vw_monthly_profit (Doanh thu hàng hóa thuần - Net COGS gồm cả quà & chỉ đảo hàng restock)
CREATE OR REPLACE VIEW vw_monthly_profit AS
WITH cogs_sold AS (
  SELECT TO_CHAR((p.collected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM') AS report_month,
         ROUND(COALESCE(SUM(oi.quantity::NUMERIC * COALESCE(oi.unit_cost, 0)), 0), 2)::NUMERIC(15,2) AS gross_cogs
  FROM orders o
  JOIN payments p ON p.order_id = o.order_id
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status IN ('DELIVERED', 'COMPLETED')
    AND p.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
    AND p.collected_at IS NOT NULL
  GROUP BY TO_CHAR((p.collected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM')
),
cogs_restocked AS (
  SELECT TO_CHAR((r.inspected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM') AS report_month,
         ROUND(COALESCE(SUM(ri.restock_qty::NUMERIC * COALESCE(oi.unit_cost, 0)), 0), 2)::NUMERIC(15,2) AS reversed_cogs
  FROM returns r
  JOIN return_items ri ON ri.return_id = r.return_id
  JOIN order_items oi ON oi.order_item_id = ri.order_item_id
  WHERE r.status IN ('INSPECTED', 'RESOLVED')
    AND r.inspected_at IS NOT NULL
    AND ri.restock_qty > 0
  GROUP BY TO_CHAR((r.inspected_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM')
),
all_months AS (
  SELECT report_month FROM vw_monthly_revenue
  UNION SELECT report_month FROM cogs_sold
  UNION SELECT report_month FROM cogs_restocked
)
SELECT m.report_month,
       COALESCE(mr.net_merchandise_revenue, 0.00)::NUMERIC(15,2) AS net_merchandise_revenue,
       COALESCE(cs.gross_cogs, 0.00)::NUMERIC(15,2) AS gross_cogs,
       COALESCE(cr.reversed_cogs, 0.00)::NUMERIC(15,2) AS reversed_cogs,
       (COALESCE(cs.gross_cogs, 0.00) - COALESCE(cr.reversed_cogs, 0.00))::NUMERIC(15,2) AS net_cogs,
       (COALESCE(mr.net_merchandise_revenue, 0.00) - (COALESCE(cs.gross_cogs, 0.00) - COALESCE(cr.reversed_cogs, 0.00)))::NUMERIC(15,2) AS gross_profit
FROM all_months m
LEFT JOIN vw_monthly_revenue mr ON mr.report_month = m.report_month
LEFT JOIN cogs_sold cs ON cs.report_month = m.report_month
LEFT JOIN cogs_restocked cr ON cr.report_month = m.report_month
ORDER BY m.report_month DESC;

-- 8. vw_best_selling_products (Tách SL bán ròng và SL quà tặng)
CREATE OR REPLACE VIEW vw_best_selling_products AS
WITH returned_by_oi AS (
  SELECT ri.order_item_id,
         COALESCE(SUM(ri.accepted_qty), 0)::INTEGER AS returned_qty
  FROM return_items ri
  JOIN returns r ON r.return_id = ri.return_id
  WHERE r.status IN ('INSPECTED', 'RESOLVED')
  GROUP BY ri.order_item_id
)
SELECT pv.product_id,
       p.name AS product_name,
       p.slug AS product_slug,
       oi.variant_id,
       pv.sku,
       COALESCE(SUM(CASE WHEN NOT oi.is_gift THEN GREATEST(0, oi.quantity - COALESCE(rb.returned_qty, 0)) ELSE 0 END), 0)::INTEGER AS net_sold_qty,
       COALESCE(SUM(CASE WHEN oi.is_gift THEN oi.quantity ELSE 0 END), 0)::INTEGER AS gift_qty,
       ROUND(COALESCE(SUM(CASE WHEN NOT oi.is_gift THEN
         CASE WHEN COALESCE(rb.returned_qty, 0) >= oi.quantity THEN 0
              ELSE oi.line_total * (oi.quantity - COALESCE(rb.returned_qty, 0))::NUMERIC / oi.quantity::NUMERIC END
       ELSE 0 END), 0), 2)::NUMERIC(15,2) AS net_sales_amount
FROM order_items oi
JOIN orders o ON o.order_id = oi.order_id
JOIN payments pay ON pay.order_id = o.order_id
JOIN product_variants pv ON pv.variant_id = oi.variant_id
JOIN products p ON p.product_id = pv.product_id
LEFT JOIN returned_by_oi rb ON rb.order_item_id = oi.order_item_id
WHERE o.status IN ('DELIVERED', 'COMPLETED')
  AND pay.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
GROUP BY pv.product_id, p.name, p.slug, oi.variant_id, pv.sku
ORDER BY net_sold_qty DESC, net_sales_amount DESC;

-- 9. vw_customer_statistics
CREATE OR REPLACE VIEW vw_customer_statistics AS
WITH cust_orders AS (
  SELECT o.user_id,
         COUNT(o.order_id)::INTEGER AS completed_order_count,
         COALESCE(SUM(GREATEST(0, (o.subtotal - o.discount_amount) - o.exchange_credit_amount)), 0)::NUMERIC(15,2) AS gross_spend,
         MAX(o.created_at) AS last_order_at
  FROM orders o
  JOIN payments p ON p.order_id = o.order_id
  WHERE o.status IN ('DELIVERED', 'COMPLETED')
    AND p.status IN ('COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED')
  GROUP BY o.user_id
),
cust_refunds AS (
  SELECT o.user_id,
         COALESCE(SUM(rf.merchandise_amount), 0)::NUMERIC(15,2) AS refunded_amount
  FROM refunds rf
  JOIN returns r ON r.return_id = rf.return_id
  JOIN orders o ON o.order_id = r.order_id
  WHERE rf.status = 'COMPLETED'
  GROUP BY o.user_id
)
SELECT u.user_id, u.full_name, u.email, u.status,
       COALESCE(co.completed_order_count, 0)::INTEGER AS completed_order_count,
       (COALESCE(co.gross_spend, 0.00) - COALESCE(cr.refunded_amount, 0.00))::NUMERIC(15,2) AS net_spend,
       co.last_order_at
FROM users u
JOIN user_roles ur ON ur.user_id = u.user_id
JOIN roles r ON r.role_id = ur.role_id AND r.role_code = 'CUSTOMER'
LEFT JOIN cust_orders co ON co.user_id = u.user_id
LEFT JOIN cust_refunds cr ON cr.user_id = u.user_id
ORDER BY net_spend DESC, u.user_id ASC;

-- 10. vw_promotion_performance (Chỉ thống kê mô tả, không diễn giải nhân quả)
CREATE OR REPLACE VIEW vw_promotion_performance AS
SELECT pr.promotion_id, pr.name, pr.type, pr.status, pr.start_at, pr.end_at,
       pr.usage_limit, pr.usage_count,
       COUNT(pu.usage_id) FILTER (WHERE pu.status = 'APPLIED')::INTEGER AS active_usage_count,
       COUNT(DISTINCT pu.order_id) FILTER (WHERE pu.status = 'APPLIED' AND o.status IN ('DELIVERED', 'COMPLETED'))::INTEGER AS completed_order_count,
       COALESCE(SUM(pu.discount_amount) FILTER (WHERE pu.status = 'APPLIED'), 0.00)::NUMERIC(15,2) AS total_discount_amount,
       COALESCE(SUM(GREATEST(0, (o.subtotal - o.discount_amount) - o.exchange_credit_amount))
         FILTER (WHERE pu.status = 'APPLIED' AND o.status IN ('DELIVERED', 'COMPLETED')), 0.00)::NUMERIC(15,2) AS related_merchandise_revenue
FROM promotions pr
LEFT JOIN promotion_usages pu ON pu.promotion_id = pr.promotion_id
LEFT JOIN orders o ON o.order_id = pu.order_id
GROUP BY pr.promotion_id
ORDER BY pr.promotion_id DESC;
