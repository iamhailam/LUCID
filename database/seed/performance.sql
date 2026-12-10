INSERT INTO membership_tiers VALUES
 (1, 'MEMBER', 'Thành viên', 0, 30, 30000000, 5),
 (2, 'SILVER', 'Bạc', 10000000, 40, 40000000, 5),
 (3, 'GOLD', 'Vàng', 30000000, 50, 50000000, 5),
 (4, 'DIAMOND', 'Kim cương', 70000000, 60, 70000000, 5);

INSERT INTO roles (role_code, role_name)
SELECT code, code FROM unnest(ARRAY['CUSTOMER','ADMIN','WAREHOUSE_STAFF','ORDER_STAFF','PROMOTION_STAFF']) AS code;

INSERT INTO user_roles (user_id, role_id)
SELECT u.user_id, r.role_id FROM users u
JOIN roles r ON r.role_code = CASE WHEN u.email = 'admin@perf.lucid.test' THEN 'ADMIN' ELSE 'CUSTOMER' END;

INSERT INTO addresses (user_id, recipient_name, phone, province, district, ward, street_address, is_default)
SELECT user_id, full_name, '0900000000', 'TP. Hồ Chí Minh', 'Quận 1', 'Phường mẫu', 'Địa chỉ kiểm thử', TRUE
FROM users WHERE email <> 'admin@perf.lucid.test';

INSERT INTO categories (name, slug)
VALUES ('Áo thun', 'ao-thun'), ('Áo sơ mi', 'ao-so-mi'), ('Áo khoác', 'ao-khoac'), ('Quần dài', 'quan-dai');
INSERT INTO brands (name, slug)
SELECT 'Nhãn thử nghiệm ' || n, 'perf-brand-' || n FROM generate_series(1, 8) n;
INSERT INTO colors (name, hex_code) VALUES ('Đen', '#000000'), ('Trắng', '#FFFFFF');
INSERT INTO sizes (size_code, size_type) VALUES ('M', 'CLOTHING');
INSERT INTO suppliers (name) VALUES ('Nhà cung cấp thử nghiệm');

INSERT INTO products (name, slug, description, category_id, brand_id)
SELECT c.name || ' thử nghiệm ' || n, 'perf-product-' || n, 'Sản phẩm tổng hợp dùng đo tải', c.category_id, b.brand_id
FROM generate_series(1, 300) n
JOIN categories c ON c.slug = (ARRAY['ao-thun','ao-so-mi','ao-khoac','quan-dai'])[1 + (n - 1) % 4]
JOIN brands b ON b.slug = 'perf-brand-' || (1 + (n - 1) % 8);

INSERT INTO product_variants (product_id, color_id, size_id, sku, selling_price)
SELECT p.product_id, c.color_id, s.size_id, upper(p.slug) || '-' || c.hex_code, 1000000 + split_part(p.slug, '-', 3)::int % 20 * 100000
FROM products p CROSS JOIN colors c CROSS JOIN sizes s;

INSERT INTO product_images (product_id, image_url, alt_text, is_primary)
SELECT product_id, 'https://catalog.example.test/images/' || slug || '.webp', name, TRUE FROM products;

INSERT INTO catalog_sources (website_url, terms_url)
VALUES ('https://catalog.example.test', 'https://catalog.example.test/terms');
INSERT INTO product_provenance (product_id, source_id, source_product_id, source_product_url, collected_at)
SELECT product_id, source_id, slug, 'https://catalog.example.test/products/' || slug, now()
FROM products CROSS JOIN catalog_sources ORDER BY slug LIMIT 12;
INSERT INTO image_provenance (image_id, original_image_url, source_product_url, r2_object_key, sha256, mime_type, width, height, uploaded_at)
SELECT i.image_id, i.image_url, p.source_product_url,
       'products/00000000-0000-0000-0000-' || lpad(i.image_id::text, 12, '0') || '.webp',
       lpad(to_hex(i.image_id), 64, '0'), 'image/webp', 640, 960, now()
FROM product_images i JOIN product_provenance p USING (product_id);

INSERT INTO inventory (variant_id) SELECT variant_id FROM product_variants;
INSERT INTO stock_receipts (supplier_id, created_by, receipt_code, note)
SELECT supplier_id, user_id, 'RCP-PERF-OPEN', 'Tồn đầu kỳ cho dữ liệu thử nghiệm'
FROM users CROSS JOIN suppliers WHERE users.email = 'admin@perf.lucid.test';
INSERT INTO stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
SELECT receipt_id, variant_id, CASE WHEN split_part(sku, '-', 3)::int % 10 = 0 THEN 4 ELSE 100 END, selling_price * 0.45
FROM product_variants CROSS JOIN stock_receipts;
DO $$
DECLARE
  receipt stock_receipts%ROWTYPE;
BEGIN
  SELECT * INTO STRICT receipt FROM stock_receipts WHERE receipt_code = 'RCP-PERF-OPEN';
  CALL sp_receive_stock(receipt.receipt_id, receipt.created_by);
END $$;

-- Import historical COD snapshots. The receipt above represents stock as of the benchmark.
CREATE TEMP TABLE perf_order_fixture ON COMMIT DROP AS
WITH customers AS (
  SELECT user_id, full_name, row_number() OVER (ORDER BY email) AS position
  FROM users WHERE email LIKE 'customer%@perf.lucid.test'
), variants AS (
  SELECT variant_id, row_number() OVER (ORDER BY split_part(sku, '-', 3)::int, sku) AS position
  FROM product_variants
)
SELECT 'ORD-PERF-' || n AS code, u.user_id, u.full_name, v.variant_id,
       CASE WHEN n % 15 = 0 THEN 10 WHEN n % 5 = 0 THEN 8 ELSE 1 + n % 4 END AS quantity,
       now() - make_interval(days => 1 + n % 90) AS order_date,
       n % 11 = 0 AS cancelled
FROM generate_series(1, 310) n
JOIN customers u ON u.position = 1 + (n - 1) % 125
JOIN variants v ON v.position = 1 + (n * 13) % 600;

INSERT INTO orders (order_code, user_id, recipient_name, recipient_phone, shipping_address_snapshot,
                    subtotal, total_amount, status, created_at, delivered_at, completed_at, cancelled_at)
SELECT f.code, f.user_id, f.full_name, '0900000000', 'Địa chỉ kiểm thử',
       v.selling_price * f.quantity, v.selling_price * f.quantity + 30000,
       CASE WHEN f.cancelled THEN 'CANCELLED' ELSE 'COMPLETED' END, f.order_date,
       CASE WHEN NOT f.cancelled THEN f.order_date END, CASE WHEN NOT f.cancelled THEN f.order_date END,
       CASE WHEN f.cancelled THEN f.order_date END
FROM perf_order_fixture f JOIN product_variants v USING (variant_id) ORDER BY f.order_date, f.code;

INSERT INTO order_items (order_id, variant_id, product_name_snapshot, sku_snapshot, color_name_snapshot,
                         size_code_snapshot, quantity, unit_price, unit_cost, line_total)
SELECT o.order_id, v.variant_id, p.name, v.sku, c.name, s.size_code, f.quantity,
       v.selling_price, v.selling_price * 0.45, o.subtotal
FROM perf_order_fixture f JOIN orders o ON o.order_code = f.code
JOIN product_variants v USING (variant_id) JOIN products p USING (product_id)
JOIN colors c USING (color_id) JOIN sizes s USING (size_id);

INSERT INTO payments (order_id, amount, status, created_at, collected_at, confirmed_by)
SELECT order_id, total_amount, CASE WHEN status = 'COMPLETED' THEN 'COLLECTED' ELSE 'CANCELLED' END,
       created_at, completed_at, CASE WHEN status = 'COMPLETED' THEN
         (SELECT user_id FROM users WHERE email = 'admin@perf.lucid.test') END
FROM orders ORDER BY created_at, order_id;

INSERT INTO carts (user_id)
SELECT user_id FROM users WHERE email LIKE 'customer%@perf.lucid.test' ORDER BY email LIMIT 25;
INSERT INTO cart_items (cart_id, variant_id, quantity)
SELECT cart_id, variant_id, 1 FROM carts CROSS JOIN product_variants WHERE sku LIKE 'PERF-PRODUCT-1-%';
