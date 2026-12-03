-- Deterministically normalize existing galleries, then enforce at most one primary.
WITH ranked AS (
  SELECT image_id, ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY is_primary DESC, sort_order, image_id) AS rn
  FROM product_images
)
UPDATE product_images pi SET is_primary = (r.rn = 1) FROM ranked r WHERE r.image_id = pi.image_id;

CREATE UNIQUE INDEX uq_product_images_one_primary ON product_images(product_id) WHERE is_primary;
