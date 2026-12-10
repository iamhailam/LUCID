import { pool, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/errors.js';
import { formatPaginated } from '../../utils/pagination.js';
import { toVndString } from '../../utils/money.js';
import { escapeLike } from '../../utils/sql.js';
import { removeLocalImageIfOwned, saveProductImage } from '../../services/storage.service.js';
import { queueStorageCleanup, runStorageCleanup } from '../../services/storageCleanup.service.js';
import { env } from '../../config/env.js';

const PUBLIC_SORT_WHITELIST = {
  newest: 'p.created_at DESC, p.product_id DESC',
  price_asc: 'min_price ASC, p.product_id DESC',
  price_desc: 'min_price DESC, p.product_id DESC',
  name_asc: 'p.name ASC',
};

export async function listPublicCategories() {
  const res = await pool.query(
    `SELECT category_id, parent_id, name, slug, sort_order
     FROM categories WHERE status = 'ACTIVE' ORDER BY sort_order ASC, category_id ASC`
  );
  return res.rows.map((r) => ({
    categoryId: r.category_id,
    parentId: r.parent_id,
    name: r.name,
    slug: r.slug,
    sortOrder: r.sort_order,
  }));
}

export async function listPublicBrands() {
  const res = await pool.query(
    `SELECT brand_id, name, slug, description
     FROM brands WHERE status = 'ACTIVE' ORDER BY name ASC`
  );
  return res.rows.map((r) => ({
    brandId: r.brand_id,
    name: r.name,
    slug: r.slug,
    description: r.description,
  }));
}

const VI_UPPER = 'ÁÀẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬĐÉÈẺẼẸÊẾỀỂỄỆÍÌỈĨỊÓÒỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÚÙỦŨỤƯỨỪỬỮỰÝỲỶỸỴ';
const VI_LOWER = 'áàảãạăắằẳẵặâấầẩẫậđéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵ';
const VI_ALL_ACCENTS = `${VI_UPPER}${VI_LOWER}`;
const VI_ASCII_LOWER =
  'aaaaaaaaaaaaaaaaadeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyy' +
  'aaaaaaaaaaaaaaaaadeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyy';

function sqlViLower(column) {
  return `LOWER(translate(${column}, '${VI_UPPER}', '${VI_LOWER}'))`;
}

function sqlViFold(column) {
  return `LOWER(translate(${column}, '${VI_ALL_ACCENTS}', '${VI_ASCII_LOWER}'))`;
}

export async function listPublicProducts({
  search,
  category,
  brand,
  gender,
  colorId,
  sizeId,
  minPrice,
  maxPrice,
  sort = 'newest',
  page,
  limit,
  offset,
}) {
  const params = [];
  const conds = [`p.status = 'ACTIVE'`, `c.status = 'ACTIVE'`, `b.status = 'ACTIVE'`];

  if (search && search.trim()) {
    const cleaned = search.trim().toLowerCase();
    const isAsciiOnly = /^[\x20-\x7e]+$/.test(cleaned);
    params.push(`%${escapeLike(cleaned)}%`);
    if (isAsciiOnly) {
      conds.push(
        `(${sqlViFold('p.name')} LIKE $${params.length} ESCAPE '\\' OR ${sqlViFold('b.name')} LIKE $${params.length} ESCAPE '\\')`
      );
    } else {
      conds.push(
        `(${sqlViLower('p.name')} LIKE $${params.length} ESCAPE '\\' OR ${sqlViLower('b.name')} LIKE $${params.length} ESCAPE '\\')`
      );
    }
  }
  if (category) {
    params.push(category.trim());
    conds.push(`c.slug = $${params.length}`);
  }
  if (brand) {
    params.push(brand.trim());
    conds.push(`b.slug = $${params.length}`);
  }
  if (gender) {
    params.push(gender);
    conds.push(`p.gender = $${params.length}`);
  }
  if (colorId) {
    params.push(colorId);
    conds.push(`EXISTS (SELECT 1 FROM product_variants pv2 WHERE pv2.product_id = p.product_id AND pv2.status = 'ACTIVE' AND pv2.color_id = $${params.length})`);
  }
  if (sizeId) {
    params.push(sizeId);
    conds.push(`EXISTS (SELECT 1 FROM product_variants pv2 WHERE pv2.product_id = p.product_id AND pv2.status = 'ACTIVE' AND pv2.size_id = $${params.length})`);
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    const priceConds = [`pv3.product_id = p.product_id`, `pv3.status = 'ACTIVE'`];
    if (minPrice !== undefined) {
      params.push(minPrice);
      priceConds.push(`pv3.selling_price >= $${params.length}`);
    }
    if (maxPrice !== undefined) {
      params.push(maxPrice);
      priceConds.push(`pv3.selling_price <= $${params.length}`);
    }
    conds.push(`EXISTS (SELECT 1 FROM product_variants pv3 WHERE ${priceConds.join(' AND ')})`);
  }

  const orderBy = PUBLIC_SORT_WHITELIST[sort] || PUBLIC_SORT_WHITELIST.newest;
  const baseCte = `
    WITH variant_summary AS (
      SELECT pv.product_id,
             MIN(pv.selling_price) AS min_price,
             MAX(pv.selling_price) AS max_price,
             COALESCE(SUM(inv.quantity_available), 0)::int AS total_available
      FROM product_variants pv
      JOIN inventory inv ON inv.variant_id = pv.variant_id
      WHERE pv.status = 'ACTIVE'
      GROUP BY pv.product_id
    )
  `;
  const where = `WHERE ${conds.join(' AND ')}`;

  const countRes = await pool.query(
    `${baseCte}
     SELECT COUNT(*)::int AS total
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     JOIN brands b ON b.brand_id = p.brand_id
     JOIN variant_summary vs ON vs.product_id = p.product_id
     ${where}`,
    params
  );
  const total = countRes.rows[0].total;

  params.push(limit, offset);
  const dataRes = await pool.query(
    `${baseCte}
     SELECT p.product_id, p.name, p.slug, p.gender,
            b.name AS brand_name, b.slug AS brand_slug,
            c.name AS category_name, c.slug AS category_slug,
            vs.min_price, vs.max_price, vs.total_available,
            (SELECT pi.image_url FROM product_images pi
             WHERE pi.product_id = p.product_id
             ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC LIMIT 1) AS primary_image_url
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     JOIN brands b ON b.brand_id = p.brand_id
     JOIN variant_summary vs ON vs.product_id = p.product_id
     ${where}
     ORDER BY ${orderBy}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  // Public DTO: TUYỆT ĐỐI không chứa average_cost hay unit_cost
  const rows = dataRes.rows.map((r) => ({
    productId: r.product_id,
    name: r.name,
    slug: r.slug,
    gender: r.gender,
    brandName: r.brand_name,
    brandSlug: r.brand_slug,
    categoryName: r.category_name,
    categorySlug: r.category_slug,
    minPrice: r.min_price,
    maxPrice: r.max_price,
    primaryImageUrl: r.primary_image_url,
    inStock: r.total_available > 0,
    totalAvailable: r.total_available,
  }));

  return formatPaginated(rows, total, page, limit);
}

export async function getPublicProductBySlug(slug) {
  const prodRes = await pool.query(
    `SELECT p.product_id, p.name, p.slug, p.description, p.gender,
            b.brand_id, b.name AS brand_name, b.slug AS brand_slug,
            c.category_id, c.name AS category_name, c.slug AS category_slug
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     JOIN brands b ON b.brand_id = p.brand_id
     WHERE p.slug = $1 AND p.status = 'ACTIVE' AND c.status = 'ACTIVE' AND b.status = 'ACTIVE'`,
    [slug]
  );
  if (prodRes.rowCount === 0) {
    throw AppError.notFound('PRODUCT_NOT_FOUND', 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh.');
  }
  const p = prodRes.rows[0];

  const [variantsRes, imagesRes, reviewsRes, ratingSummaryRes, promoRes] = await Promise.all([
    pool.query(
      `SELECT pv.variant_id, pv.sku, pv.selling_price,
              co.color_id, co.name AS color_name, co.hex_code,
              sz.size_id, sz.size_code, sz.size_type,
              inv.quantity_available
       FROM product_variants pv
       JOIN colors co ON co.color_id = pv.color_id
       JOIN sizes sz ON sz.size_id = pv.size_id
       JOIN inventory inv ON inv.variant_id = pv.variant_id
       WHERE pv.product_id = $1 AND pv.status = 'ACTIVE'
       ORDER BY co.color_id ASC, sz.sort_order ASC`,
      [p.product_id]
    ),
    pool.query(
      `SELECT image_id, variant_id, image_url, alt_text, sort_order, is_primary
       FROM product_images WHERE product_id = $1
       ORDER BY is_primary DESC, sort_order ASC, image_id ASC`,
      [p.product_id]
    ),
    pool.query(
      `SELECT rv.review_id, rv.rating, rv.content, rv.created_at, u.full_name AS author_name
       FROM reviews rv
       JOIN users u ON u.user_id = rv.user_id
       WHERE rv.product_id = $1 AND rv.status = 'VISIBLE'
       ORDER BY rv.created_at DESC LIMIT 50`,
      [p.product_id]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total_reviews,
              COALESCE(ROUND(AVG(rating)::numeric, 1), 0)::float8 AS avg_rating
       FROM reviews
       WHERE product_id = $1 AND status = 'VISIBLE'`,
      [p.product_id]
    ),
    pool.query(
      `SELECT * FROM (
         SELECT pr.promotion_id, pr.name, pr.type, pr.discount_type, pr.discount_value, pr.max_discount,
                pr.priority, pr.start_at, pr.end_at, pp.variant_id, pp.quantity_limit, pp.quantity_used
         FROM promotions pr
         JOIN promotion_products pp ON pp.promotion_id = pr.promotion_id
         JOIN product_variants pv ON pv.variant_id = pp.variant_id AND pv.status = 'ACTIVE'
         WHERE pv.product_id = $1
           AND pr.status = 'ACTIVE'
           AND pr.type IN ('PERCENTAGE', 'FLASH_SALE')
           AND NOW() BETWEEN pr.start_at AND pr.end_at
           AND (pr.usage_limit IS NULL OR pr.usage_count < pr.usage_limit)
           AND (pp.quantity_limit IS NULL OR pp.quantity_used < pp.quantity_limit)
         UNION ALL
         SELECT pr.promotion_id, pr.name, pr.type, pr.discount_type, pr.discount_value, pr.max_discount,
                pr.priority, pr.start_at, pr.end_at, pg.buy_variant_id AS variant_id, NULL::int AS quantity_limit, 0 AS quantity_used
         FROM promotions pr
         JOIN promotion_gifts pg ON pg.promotion_id = pr.promotion_id
         JOIN product_variants pv ON pv.variant_id = pg.buy_variant_id AND pv.status = 'ACTIVE'
         WHERE pv.product_id = $1
           AND pr.status = 'ACTIVE'
           AND pr.type = 'BUY_X_GET_Y'
           AND NOW() BETWEEN pr.start_at AND pr.end_at
           AND (pr.usage_limit IS NULL OR pr.usage_count < pr.usage_limit)
       ) active_promos
       ORDER BY priority ASC, promotion_id ASC`,
      [p.product_id]
    ),
  ]);

  const ratingStats = ratingSummaryRes.rows[0] || { total_reviews: 0, avg_rating: 0 };

  return {
    productId: p.product_id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    gender: p.gender,
    brand: { brandId: p.brand_id, name: p.brand_name, slug: p.brand_slug },
    category: { categoryId: p.category_id, name: p.category_name, slug: p.category_slug },
    variants: variantsRes.rows.map((v) => ({
      variantId: v.variant_id,
      sku: v.sku,
      colorId: v.color_id,
      colorName: v.color_name,
      colorHex: v.hex_code,
      sizeId: v.size_id,
      sizeCode: v.size_code,
      sizeType: v.size_type,
      sellingPrice: v.selling_price,
      availableQuantity: v.quantity_available,
    })),
    images: imagesRes.rows.map((im) => ({
      imageId: im.image_id,
      variantId: im.variant_id,
      imageUrl: im.image_url,
      altText: im.alt_text,
      sortOrder: im.sort_order,
      isPrimary: im.is_primary,
    })),
    activePromotions: promoRes.rows.map((pr) => ({
      promotionId: pr.promotion_id,
      name: pr.name,
      type: pr.type,
      discountType: pr.discount_type,
      discountValue: pr.discount_value,
      maxDiscount: pr.max_discount,
      variantId: pr.variant_id,
      endAt: pr.end_at,
      quotaRemaining:
        pr.quantity_limit != null ? Math.max(0, pr.quantity_limit - pr.quantity_used) : null,
    })),
    ratingSummary: { average: Number(ratingStats.avg_rating || 0), count: Number(ratingStats.total_reviews || 0) },
    reviews: reviewsRes.rows.map((rv) => ({
      reviewId: rv.review_id,
      rating: rv.rating,
      content: rv.content,
      authorName: rv.author_name,
      createdAt: rv.created_at,
    })),
  };
}

export async function listActiveFlashSales() {
  const res = await pool.query(
    `SELECT pr.promotion_id, pr.name, pr.discount_type, pr.discount_value, pr.max_discount,
            pr.start_at, pr.end_at,
            p.product_id, p.name AS product_name, p.slug,
            b.name AS brand_name,
            (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.product_id
             ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image_url,
            MIN(pv.variant_id)::text AS variant_id,
            MIN(pv.sku) AS sku,
            MIN(pv.selling_price) AS selling_price,
            COUNT(DISTINCT pv.variant_id)::int AS variant_count,
            COALESCE(SUM(inv.quantity_available), 0)::int AS quantity_available,
            CASE WHEN BOOL_OR(pp.quantity_limit IS NULL) THEN NULL
                 ELSE SUM(pp.quantity_limit)::int END AS quantity_limit,
            COALESCE(SUM(pp.quantity_used), 0)::int AS quantity_used
     FROM promotions pr
     JOIN promotion_products pp ON pp.promotion_id = pr.promotion_id
     JOIN product_variants pv ON pv.variant_id = pp.variant_id AND pv.status = 'ACTIVE'
     JOIN products p ON p.product_id = pv.product_id AND p.status = 'ACTIVE'
     JOIN categories c ON c.category_id = p.category_id AND c.status = 'ACTIVE'
     JOIN brands b ON b.brand_id = p.brand_id AND b.status = 'ACTIVE'
     JOIN inventory inv ON inv.variant_id = pv.variant_id
     WHERE pr.type = 'FLASH_SALE' AND pr.status = 'ACTIVE' AND NOW() BETWEEN pr.start_at AND pr.end_at
       AND (pr.usage_limit IS NULL OR pr.usage_count < pr.usage_limit)
     GROUP BY pr.promotion_id, pr.name, pr.discount_type, pr.discount_value, pr.max_discount,
              pr.start_at, pr.end_at, p.product_id, p.name, p.slug, b.name
     ORDER BY pr.end_at ASC, p.product_id DESC`
  );
  return res.rows.map((r) => ({
    promotionId: r.promotion_id,
    promotionName: r.name,
    discountType: r.discount_type,
    discountValue: r.discount_value,
    maxDiscount: r.max_discount,
    startAt: r.start_at,
    endAt: r.end_at,
    productId: r.product_id,
    productName: r.product_name,
    brandName: r.brand_name,
    slug: r.slug,
    productSlug: r.slug,
    primaryImageUrl: r.primary_image_url,
    variantId: r.variant_id,
    sku: r.sku,
    variantCount: r.variant_count,
    sellingPrice: r.selling_price,
    availableQuantity: r.quantity_available,
    quantityLimit: r.quantity_limit,
    quantityUsed: r.quantity_used,
  }));
}

// ==================== ADMIN CATALOG CRUD ====================
export async function listAdminCategories() {
  const res = await pool.query('SELECT * FROM categories ORDER BY sort_order ASC, category_id ASC');
  return res.rows.map((r) => ({
    categoryId: r.category_id,
    parentId: r.parent_id,
    name: r.name,
    slug: r.slug,
    status: r.status,
    sortOrder: r.sort_order,
  }));
}

export async function createCategory({ name, slug, parentId = null, sortOrder = 0 }) {
  const res = await pool.query(
    `INSERT INTO categories (name, slug, parent_id, sort_order, status)
     VALUES ($1, $2, $3, $4, 'ACTIVE') RETURNING *`,
    [name.trim(), slug.trim().toLowerCase(), parentId, sortOrder]
  );
  const r = res.rows[0];
  return { categoryId: r.category_id, parentId: r.parent_id, name: r.name, slug: r.slug, status: r.status, sortOrder: r.sort_order };
}

export async function updateCategory(categoryId, input) {
  if (input.parentId !== undefined && input.parentId !== null) {
    if (String(input.parentId) === String(categoryId)) {
      throw AppError.badRequest('CATEGORY_CYCLE', 'Danh mục không thể chọn chính mình làm danh mục cha.');
    }
    const cycleRes = await pool.query(
      `WITH RECURSIVE anc AS (
         SELECT category_id, parent_id, 1 AS depth FROM categories WHERE category_id = $1
         UNION ALL
         SELECT c.category_id, c.parent_id, a.depth + 1
         FROM categories c JOIN anc a ON c.category_id = a.parent_id
         WHERE a.depth < 20
       )
       SELECT 1 FROM anc WHERE category_id = $2 LIMIT 1`,
      [input.parentId, categoryId]
    );
    if (cycleRes.rowCount > 0) {
      throw AppError.badRequest('CATEGORY_CYCLE', 'Không thể tạo vòng lặp danh mục cha - con.');
    }
  }
  const res = await pool.query(
    `UPDATE categories
     SET name = COALESCE($1, name),
         slug = COALESCE($2, slug),
         parent_id = CASE WHEN $3::boolean THEN $4 ELSE parent_id END,
         status = COALESCE($5, status),
         sort_order = COALESCE($6, sort_order)
     WHERE category_id = $7 RETURNING *`,
    [
      input.name?.trim() ?? null,
      input.slug?.trim().toLowerCase() ?? null,
      input.parentId !== undefined,
      input.parentId ?? null,
      input.status ?? null,
      input.sortOrder ?? null,
      categoryId,
    ]
  );
  if (res.rowCount === 0) throw AppError.notFound('CATEGORY_NOT_FOUND', 'Danh mục không tồn tại.');
  const r = res.rows[0];
  return { categoryId: r.category_id, parentId: r.parent_id, name: r.name, slug: r.slug, status: r.status, sortOrder: r.sort_order };
}

export async function listAdminBrands() {
  const res = await pool.query('SELECT * FROM brands ORDER BY brand_id ASC');
  return res.rows.map((r) => ({
    brandId: r.brand_id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    status: r.status,
  }));
}

export async function createBrand({ name, slug, description = null }) {
  const res = await pool.query(
    `INSERT INTO brands (name, slug, description, status) VALUES ($1, $2, $3, 'ACTIVE') RETURNING *`,
    [name.trim(), slug.trim().toLowerCase(), description]
  );
  const r = res.rows[0];
  return { brandId: r.brand_id, name: r.name, slug: r.slug, description: r.description, status: r.status };
}

export async function updateBrand(brandId, input) {
  const hasDesc = Object.prototype.hasOwnProperty.call(input, 'description');
  const res = await pool.query(
    `UPDATE brands
     SET name = COALESCE($1, name),
         slug = COALESCE($2, slug),
         description = CASE WHEN $3::boolean THEN $4 ELSE description END,
         status = COALESCE($5, status)
     WHERE brand_id = $6 RETURNING *`,
    [input.name?.trim() ?? null, input.slug?.trim().toLowerCase() ?? null, hasDesc, input.description ?? null, input.status ?? null, brandId]
  );
  if (res.rowCount === 0) throw AppError.notFound('BRAND_NOT_FOUND', 'Thương hiệu không tồn tại.');
  const r = res.rows[0];
  return { brandId: r.brand_id, name: r.name, slug: r.slug, description: r.description, status: r.status };
}

export async function listColors() {
  const res = await pool.query('SELECT color_id, name, hex_code FROM colors ORDER BY color_id ASC');
  return res.rows.map((r) => ({ colorId: r.color_id, name: r.name, hexCode: r.hex_code }));
}

export async function createColor({ name, hexCode = null }) {
  const res = await pool.query('INSERT INTO colors (name, hex_code) VALUES ($1, $2) RETURNING *', [
    name.trim(),
    hexCode,
  ]);
  return { colorId: res.rows[0].color_id, name: res.rows[0].name, hexCode: res.rows[0].hex_code };
}

export async function listSizes() {
  const res = await pool.query('SELECT size_id, size_code, size_type, sort_order FROM sizes ORDER BY sort_order ASC, size_id ASC');
  return res.rows.map((r) => ({ sizeId: r.size_id, sizeCode: r.size_code, sizeType: r.size_type, sortOrder: r.sort_order }));
}

export async function createSize({ sizeCode, sizeType, sortOrder = 0 }) {
  const res = await pool.query(
    'INSERT INTO sizes (size_code, size_type, sort_order) VALUES ($1, $2, $3) RETURNING *',
    [sizeCode.trim().toUpperCase(), sizeType, sortOrder]
  );
  const r = res.rows[0];
  return { sizeId: r.size_id, sizeCode: r.size_code, sizeType: r.size_type, sortOrder: r.sort_order };
}

export async function listAdminProducts({ search, status, page, limit, offset }) {
  const params = [];
  const conds = [];
  if (search && search.trim()) {
    const cleaned = search.trim().toLowerCase();
    const isAsciiOnly = /^[\x20-\x7e]+$/.test(cleaned);
    params.push(`%${escapeLike(cleaned)}%`);
    if (isAsciiOnly) {
      conds.push(
        `(${sqlViFold('p.name')} LIKE $${params.length} ESCAPE '\\' OR LOWER(p.slug) LIKE $${params.length} ESCAPE '\\' OR ${sqlViFold('b.name')} LIKE $${params.length} ESCAPE '\\')`
      );
    } else {
      conds.push(
        `(${sqlViLower('p.name')} LIKE $${params.length} ESCAPE '\\' OR LOWER(p.slug) LIKE $${params.length} ESCAPE '\\' OR ${sqlViLower('b.name')} LIKE $${params.length} ESCAPE '\\')`
      );
    }
  }
  if (status) {
    params.push(status);
    conds.push(`p.status = $${params.length}`);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const cnt = await pool.query(
    `SELECT COUNT(*)::int AS total FROM products p JOIN brands b ON b.brand_id = p.brand_id ${where}`,
    params
  );
  params.push(limit, offset);
  const res = await pool.query(
    `SELECT p.*, c.name AS category_name, b.name AS brand_name,
            (SELECT COUNT(*)::int FROM product_variants pv WHERE pv.product_id = p.product_id) AS variant_count,
            (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.product_id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image_url
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     JOIN brands b ON b.brand_id = p.brand_id
     ${where}
     ORDER BY p.product_id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return formatPaginated(
    res.rows.map((r) => ({
      productId: r.product_id,
      categoryId: r.category_id,
      categoryName: r.category_name,
      brandId: r.brand_id,
      brandName: r.brand_name,
      name: r.name,
      slug: r.slug,
      description: r.description,
      gender: r.gender,
      status: r.status,
      variantCount: r.variant_count,
      primaryImageUrl: r.primary_image_url,
      createdAt: r.created_at,
    })),
    cnt.rows[0].total,
    page,
    limit
  );
}

export async function getAdminProductDetail(productId, { includeCost = false } = {}) {
  const prodRes = await pool.query(
    `SELECT p.*, c.name AS category_name, b.name AS brand_name
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     JOIN brands b ON b.brand_id = p.brand_id
     WHERE p.product_id = $1`,
    [productId]
  );
  if (prodRes.rowCount === 0) throw AppError.notFound('PRODUCT_NOT_FOUND', 'Sản phẩm không tồn tại.');
  const p = prodRes.rows[0];

  const [vRes, iRes] = await Promise.all([
    pool.query(
      `SELECT pv.*, co.name AS color_name, co.hex_code, sz.size_code, sz.size_type,
              inv.quantity_on_hand, inv.quantity_reserved, inv.quantity_available, inv.average_cost, inv.low_stock_threshold
       FROM product_variants pv
       JOIN colors co ON co.color_id = pv.color_id
       JOIN sizes sz ON sz.size_id = pv.size_id
       JOIN inventory inv ON inv.variant_id = pv.variant_id
       WHERE pv.product_id = $1 ORDER BY pv.variant_id ASC`,
      [productId]
    ),
    pool.query('SELECT * FROM product_images WHERE product_id = $1 ORDER BY sort_order ASC, image_id ASC', [
      productId,
    ]),
  ]);

  return {
    productId: p.product_id,
    categoryId: p.category_id,
    categoryName: p.category_name,
    brandId: p.brand_id,
    brandName: p.brand_name,
    name: p.name,
    slug: p.slug,
    description: p.description,
    gender: p.gender,
    status: p.status,
    variants: vRes.rows.map((v) => {
      const dto = {
        variantId: v.variant_id,
        sku: v.sku,
        colorId: v.color_id,
        colorName: v.color_name,
        colorHex: v.hex_code,
        sizeId: v.size_id,
        sizeCode: v.size_code,
        sizeType: v.size_type,
        sellingPrice: v.selling_price,
        status: v.status,
        quantityOnHand: v.quantity_on_hand,
        quantityReserved: v.quantity_reserved,
        quantityAvailable: v.quantity_available,
        lowStockThreshold: v.low_stock_threshold,
      };
      if (includeCost) dto.averageCost = v.average_cost;
      return dto;
    }),
    images: iRes.rows.map((im) => ({
      imageId: im.image_id,
      variantId: im.variant_id,
      imageUrl: im.image_url,
      altText: im.alt_text,
      sortOrder: im.sort_order,
      isPrimary: im.is_primary,
    })),
  };
}

export async function createProduct({ categoryId, brandId, name, slug, description = null, gender = 'UNISEX', status = 'ACTIVE' }) {
  const res = await pool.query(
    `INSERT INTO products (category_id, brand_id, name, slug, description, gender, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [categoryId, brandId, name.trim(), slug.trim().toLowerCase(), description, gender, status]
  );
  const r = res.rows[0];
  return {
    productId: r.product_id,
    categoryId: r.category_id,
    brandId: r.brand_id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    gender: r.gender,
    status: r.status,
  };
}

export async function updateProduct(productId, input) {
  const hasDesc = Object.prototype.hasOwnProperty.call(input, 'description');
  const res = await pool.query(
    `UPDATE products
     SET category_id = COALESCE($1, category_id),
         brand_id = COALESCE($2, brand_id),
         name = COALESCE($3, name),
         slug = COALESCE($4, slug),
         description = CASE WHEN $5::boolean THEN $6 ELSE description END,
         gender = COALESCE($7, gender),
         status = COALESCE($8, status)
     WHERE product_id = $9 RETURNING *`,
    [
      input.categoryId ?? null,
      input.brandId ?? null,
      input.name?.trim() ?? null,
      input.slug?.trim().toLowerCase() ?? null,
      hasDesc,
      input.description ?? null,
      input.gender ?? null,
      input.status ?? null,
      productId,
    ]
  );
  if (res.rowCount === 0) throw AppError.notFound('PRODUCT_NOT_FOUND', 'Sản phẩm không tồn tại.');
  const r = res.rows[0];
  return {
    productId: r.product_id,
    categoryId: r.category_id,
    brandId: r.brand_id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    gender: r.gender,
    status: r.status,
  };
}

export async function createVariant(productId, { colorId, sizeId, sku, sellingPrice, lowStockThreshold = 5 }) {
  return withTransaction(async (client) => {
    const pRes = await client.query('SELECT 1 FROM products WHERE product_id = $1', [productId]);
    if (pRes.rowCount === 0) throw AppError.notFound('PRODUCT_NOT_FOUND', 'Sản phẩm không tồn tại.');

    const vRes = await client.query(
      `INSERT INTO product_variants (product_id, color_id, size_id, sku, selling_price, status)
       VALUES ($1, $2, $3, $4, $5, 'ACTIVE') RETURNING *`,
      [productId, colorId, sizeId, sku.trim().toUpperCase(), toVndString(sellingPrice)]
    );
    const v = vRes.rows[0];

    // Tự động tạo bản ghi inventory 1-1 trong cùng transaction (BR-10)
    await client.query(
      `INSERT INTO inventory (variant_id, quantity_on_hand, quantity_reserved, average_cost, low_stock_threshold)
       VALUES ($1, 0, 0, 0.0000, $2)`,
      [v.variant_id, lowStockThreshold]
    );

    return {
      variantId: v.variant_id,
      productId: v.product_id,
      colorId: v.color_id,
      sizeId: v.size_id,
      sku: v.sku,
      sellingPrice: v.selling_price,
      status: v.status,
      quantityOnHand: 0,
      quantityReserved: 0,
      quantityAvailable: 0,
      lowStockThreshold,
    };
  });
}

export async function updateVariant(variantId, { sellingPrice, status }) {
  const res = await pool.query(
    `UPDATE product_variants
     SET selling_price = COALESCE($1, selling_price),
         status = COALESCE($2, status)
     WHERE variant_id = $3 RETURNING *`,
    [sellingPrice !== undefined ? toVndString(sellingPrice) : null, status ?? null, variantId]
  );
  if (res.rowCount === 0) throw AppError.notFound('VARIANT_NOT_FOUND', 'Biến thể SKU không tồn tại.');
  const v = res.rows[0];
  return {
    variantId: v.variant_id,
    productId: v.product_id,
    sku: v.sku,
    sellingPrice: v.selling_price,
    status: v.status,
  };
}

export async function uploadProductImage(productId, file, { variantId = null, altText = null, sortOrder = 0, isPrimary = false }) {
  // M-06: Verify product (and optional variant ownership) BEFORE uploading to external storage
  const preCheck = await pool.query('SELECT product_id FROM products WHERE product_id = $1', [productId]);
  if (preCheck.rowCount === 0) {
    throw AppError.notFound('PRODUCT_NOT_FOUND', 'Sản phẩm không tồn tại.');
  }
  if (variantId) {
    const varCheck = await pool.query(
      'SELECT variant_id FROM product_variants WHERE variant_id = $1 AND product_id = $2',
      [variantId, productId]
    );
    if (varCheck.rowCount === 0) {
      throw AppError.badRequest('VARIANT_NOT_IN_PRODUCT', 'Biến thể không thuộc sản phẩm này.');
    }
  }

  const saved = await saveProductImage(file);
  try {
    return await withTransaction(async (client) => {
      const parent = await client.query('SELECT product_id FROM products WHERE product_id=$1 FOR UPDATE', [productId]);
      if (!parent.rowCount) throw AppError.notFound('PRODUCT_NOT_FOUND', 'Sản phẩm không tồn tại.');
      const existing = await client.query('SELECT 1 FROM product_images WHERE product_id=$1 LIMIT 1', [productId]);
      isPrimary = isPrimary || existing.rowCount === 0;
      if (isPrimary) {
        await client.query('UPDATE product_images SET is_primary = FALSE WHERE product_id = $1', [productId]);
      }
      const res = await client.query(
        `INSERT INTO product_images (product_id, variant_id, image_url, alt_text, sort_order, is_primary)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [productId, variantId || null, saved.url, altText, sortOrder, isPrimary]
      );
      const im = res.rows[0];
      if (env.storage.driver === 'r2') {
        await client.query('UPDATE storage_cleanup_jobs SET completed_at=NOW() WHERE image_url=$1', [saved.url]);
      }
      return {
        imageId: im.image_id,
        productId: im.product_id,
        variantId: im.variant_id,
        imageUrl: im.image_url,
        altText: im.alt_text,
        sortOrder: im.sort_order,
        isPrimary: im.is_primary,
      };
    });
  } catch (err) {
    try { await removeLocalImageIfOwned(saved.url); }
    catch { await queueStorageCleanup(pool, saved.url); }
    throw err;
  }
}

export async function updateProductImages(productId, { imageIds, primaryImageId }) {
  await withTransaction(async client => {
    const parent=await client.query('SELECT product_id FROM products WHERE product_id=$1 FOR UPDATE',[productId]);
    if(!parent.rowCount)throw AppError.notFound('PRODUCT_NOT_FOUND','Sản phẩm không tồn tại.');
    const actual=await client.query('SELECT image_id FROM product_images WHERE product_id=$1 ORDER BY image_id',[productId]);
    const ids=new Set(imageIds);
    if(ids.size!==imageIds.length || actual.rowCount!==ids.size || actual.rows.some(r=>!ids.has(r.image_id)) || !ids.has(primaryImageId))throw AppError.conflict('GALLERY_CHANGED','Danh sách ảnh không hợp lệ hoặc đã thay đổi. Vui lòng tải lại.');
    await client.query('UPDATE product_images SET is_primary=FALSE WHERE product_id=$1',[productId]);
    await client.query('UPDATE product_images SET sort_order=array_position($1::bigint[],image_id)-1, is_primary=(image_id=$2::bigint) WHERE product_id=$3',[imageIds,primaryImageId,productId]);
  });
  return { productId, imageIds, primaryImageId };
}

export async function deleteProductImage(imageId) {
  const url=await withTransaction(async client=>{
    const found=await client.query('SELECT product_id FROM product_images WHERE image_id=$1',[imageId]);
    if(!found.rowCount)throw AppError.notFound('IMAGE_NOT_FOUND','Hình ảnh không tồn tại.');
    const productId=found.rows[0].product_id;
    await client.query('SELECT product_id FROM products WHERE product_id=$1 FOR UPDATE',[productId]);
    const removed=await client.query('DELETE FROM product_images WHERE image_id=$1 RETURNING image_url,is_primary',[imageId]);
    if(!removed.rowCount)throw AppError.notFound('IMAGE_NOT_FOUND','Hình ảnh không tồn tại.');
    if(removed.rows[0].is_primary)await client.query('UPDATE product_images SET is_primary=TRUE WHERE image_id=(SELECT image_id FROM product_images WHERE product_id=$1 ORDER BY sort_order,image_id LIMIT 1)',[productId]);
    if (env.storage.driver === 'r2') await queueStorageCleanup(client, removed.rows[0].image_url);
    return removed.rows[0].image_url;
  });
  if (env.storage.driver === 'r2') {
    // The committed outbox is the durable result; transient worker failure must not turn a successful delete into a failed API call.
    await runStorageCleanup({ limit: 10 }).catch(() => console.error('[storage] Cleanup worker unavailable; durable jobs retained.'));
  }
  else await removeLocalImageIfOwned(url);
}
