import { pool, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/errors.js';
import { calculateCartPricing } from './pricing.service.js';

// ==================== WISHLISTS ====================
export async function listWishlist(userId) {
  const res = await pool.query(
    `SELECT w.product_id, w.created_at, p.name, p.slug, p.gender, b.name AS brand_name,
            (SELECT MIN(pv.selling_price) FROM product_variants pv WHERE pv.product_id = p.product_id AND pv.status = 'ACTIVE') AS min_price,
            (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.product_id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS primary_image_url
     FROM wishlists w
     JOIN products p ON p.product_id = w.product_id
     JOIN brands b ON b.brand_id = p.brand_id
     WHERE w.user_id = $1 AND p.status = 'ACTIVE'
     ORDER BY w.created_at DESC`,
    [userId]
  );
  return res.rows.map((r) => ({
    productId: r.product_id,
    name: r.name,
    slug: r.slug,
    gender: r.gender,
    brandName: r.brand_name,
    minPrice: r.min_price,
    primaryImageUrl: r.primary_image_url,
    createdAt: r.created_at,
  }));
}

export async function addWishlist(userId, productId) {
  const pRes = await pool.query(`SELECT 1 FROM products WHERE product_id = $1 AND status = 'ACTIVE'`, [productId]);
  if (pRes.rowCount === 0) throw AppError.notFound('PRODUCT_NOT_FOUND', 'Sản phẩm không tồn tại.');
  await pool.query(
    `INSERT INTO wishlists (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [userId, productId]
  );
  return { productId };
}

export async function removeWishlist(userId, productId) {
  await pool.query('DELETE FROM wishlists WHERE user_id = $1 AND product_id = $2', [userId, productId]);
}

// ==================== ACTIVE CART ====================
export async function getCart(userId) {
  const res = await pool.query(
    `SELECT ci.cart_item_id, ci.variant_id, p.product_id, p.name AS product_name, p.slug,
            pv.sku, co.name AS color_name, sz.size_code, pv.selling_price, ci.quantity,
            COALESCE(inv.quantity_available, 0) AS quantity_available,
            (SELECT pi.image_url
             FROM product_images pi
             WHERE pi.product_id = p.product_id
             ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC
             LIMIT 1) AS image_url,
            p.status AS product_status, pv.status AS variant_status
     FROM carts c
     JOIN cart_items ci ON ci.cart_id = c.cart_id
     JOIN product_variants pv ON pv.variant_id = ci.variant_id
     JOIN products p ON p.product_id = pv.product_id
     JOIN colors co ON co.color_id = pv.color_id
     JOIN sizes sz ON sz.size_id = pv.size_id
     LEFT JOIN inventory inv ON inv.variant_id = pv.variant_id
     WHERE c.user_id = $1 AND c.status = 'ACTIVE'
     ORDER BY ci.cart_item_id ASC`,
    [userId]
  );
  return {
    items: res.rows.map((r) => ({
      cartItemId: r.cart_item_id,
      variantId: r.variant_id,
      productId: r.product_id,
      productName: r.product_name,
      slug: r.slug,
      sku: r.sku,
      colorName: r.color_name,
      sizeCode: r.size_code,
      sellingPrice: r.selling_price,
      quantity: r.quantity,
      availableQuantity: r.quantity_available,
      imageUrl: r.image_url,
      isActive: r.product_status === 'ACTIVE' && r.variant_status === 'ACTIVE',
    })),
  };
}

export async function addCartItem(userId, { variantId, quantity }) {
  try {
    await withTransaction(async (client) => {
      const { rows: [schema] } = await client.query(
        "SELECT to_regprocedure('public.fn_upsert_cart_item(bigint,bigint,integer)') IS NOT NULL AS has_cart_function"
      );
      if (schema.has_cart_function) {
        await client.query('SELECT public.fn_upsert_cart_item($1, $2, $3)', [userId, variantId, quantity]);
        return;
      }
      await addCartItemWithoutFunction(client, userId, variantId, quantity);
    });
  } catch (err) {
    if (err?.code === 'P0001' && typeof err.message === 'string' && err.message.startsWith('VARIANT_NOT_AVAILABLE::')) {
      throw AppError.notFound('VARIANT_NOT_AVAILABLE', 'Biến thể sản phẩm không tồn tại hoặc đã ngừng bán.');
    }
    throw err;
  }
  return getCart(userId);
}

async function addCartItemWithoutFunction(client, userId, variantId, quantity) {
  await client.query(
    `INSERT INTO carts (user_id, status) VALUES ($1, 'ACTIVE')
     ON CONFLICT (user_id) WHERE status = 'ACTIVE' DO NOTHING`,
    [userId]
  );
  const { rows: [cart] } = await client.query(
    "SELECT cart_id FROM carts WHERE user_id = $1 AND status = 'ACTIVE' FOR UPDATE",
    [userId]
  );
  const { rows: [variant] } = await client.query(
    `SELECT inv.quantity_available
     FROM product_variants pv
     JOIN products p ON p.product_id = pv.product_id
     LEFT JOIN inventory inv ON inv.variant_id = pv.variant_id
     WHERE pv.variant_id = $1 AND pv.status = 'ACTIVE' AND p.status = 'ACTIVE'`,
    [variantId]
  );
  if (!variant) {
    throw AppError.notFound('VARIANT_NOT_AVAILABLE', 'Biến thể sản phẩm không tồn tại hoặc đã ngừng bán.');
  }
  const { rows: [item] } = await client.query(
    'SELECT quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2 FOR UPDATE',
    [cart.cart_id, variantId]
  );
  if ((item?.quantity ?? 0) + quantity > (variant.quantity_available ?? 0)) {
    throw AppError.conflict('INSUFFICIENT_STOCK', 'Số lượng yêu cầu vượt quá tồn kho khả dụng.');
  }
  await client.query(
    `INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)
     ON CONFLICT (cart_id, variant_id)
     DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`,
    [cart.cart_id, variantId, quantity]
  );
}

export async function updateCartItem(userId, cartItemId, { quantity }) {
  await withTransaction(async (client) => {
    const ciRes = await client.query(
      `SELECT ci.cart_item_id, c.user_id, inv.quantity_available
       FROM cart_items ci
       JOIN carts c ON c.cart_id = ci.cart_id
       JOIN inventory inv ON inv.variant_id = ci.variant_id
       WHERE ci.cart_item_id = $1 FOR UPDATE OF ci`,
      [cartItemId]
    );
    if (ciRes.rowCount === 0) throw AppError.notFound('CART_ITEM_NOT_FOUND', 'Dòng giỏ hàng không tồn tại.');
    if (ciRes.rows[0].user_id !== userId) throw AppError.forbidden();
    if (quantity > ciRes.rows[0].quantity_available) {
      throw AppError.conflict(
        'INSUFFICIENT_STOCK',
        `Chỉ còn ${ciRes.rows[0].quantity_available} sản phẩm khả dụng.`
      );
    }
    await client.query('UPDATE cart_items SET quantity = $1 WHERE cart_item_id = $2', [quantity, cartItemId]);
  });
  return getCart(userId);
}

export async function deleteCartItem(userId, cartItemId) {
  const res = await pool.query(
    `DELETE FROM cart_items ci USING carts c
     WHERE ci.cart_id = c.cart_id AND ci.cart_item_id = $1 AND c.user_id = $2
     RETURNING ci.cart_item_id`,
    [cartItemId, userId]
  );
  if (res.rowCount === 0) throw AppError.notFound('CART_ITEM_NOT_FOUND', 'Không tìm thấy sản phẩm trong giỏ.');
}

export async function clearCart(userId) {
  await pool.query(
    `DELETE FROM cart_items ci
     USING carts c
     WHERE ci.cart_id = c.cart_id AND c.user_id = $1 AND c.status = 'ACTIVE'`,
    [userId]
  );
}

// ==================== CHECKOUT PREVIEW (READ-ONLY) ====================
export async function previewCheckout(userId, { voucherCode = null }) {
  const result = await calculateCartPricing(pool, { userId, voucherCode });
  const publicPreview = { ...result };
  delete publicPreview._meta;
  return publicPreview;
}
