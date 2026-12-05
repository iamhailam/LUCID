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
async function ensureActiveCartId(client, userId) {
  const lockActiveCart = "SELECT cart_id FROM carts WHERE user_id = $1 AND status = 'ACTIVE' FOR UPDATE";
  const ex = await client.query(lockActiveCart, [userId]);
  if (ex.rowCount > 0) return ex.rows[0].cart_id;
  const ins = await client.query(
    `INSERT INTO carts (user_id, status) VALUES ($1, 'ACTIVE')
     ON CONFLICT (user_id) WHERE status = 'ACTIVE' DO NOTHING
     RETURNING cart_id`,
    [userId]
  );
  if (ins.rowCount > 0) return ins.rows[0].cart_id;
  const concurrent = await client.query(lockActiveCart, [userId]);
  return concurrent.rows[0].cart_id;
}

export async function getCart(userId) {
  const res = await pool.query(
    `SELECT ci.cart_item_id, ci.variant_id, ci.quantity,
            pv.sku, pv.selling_price, pv.status AS variant_status,
            p.product_id, p.name AS product_name, p.slug, p.status AS product_status,
            co.name AS color_name, sz.size_code,
            inv.quantity_available,
            (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.product_id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS image_url
     FROM carts c
     JOIN cart_items ci ON ci.cart_id = c.cart_id
     JOIN product_variants pv ON pv.variant_id = ci.variant_id
     JOIN products p ON p.product_id = pv.product_id
     JOIN colors co ON co.color_id = pv.color_id
     JOIN sizes sz ON sz.size_id = pv.size_id
     JOIN inventory inv ON inv.variant_id = pv.variant_id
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
  await withTransaction(async (client) => {
    const vRes = await client.query(
      `SELECT pv.variant_id, pv.status AS v_status, p.status AS p_status, inv.quantity_available
       FROM product_variants pv
       JOIN products p ON p.product_id = pv.product_id
       JOIN inventory inv ON inv.variant_id = pv.variant_id
       WHERE pv.variant_id = $1`,
      [variantId]
    );
    if (vRes.rowCount === 0 || vRes.rows[0].v_status !== 'ACTIVE' || vRes.rows[0].p_status !== 'ACTIVE') {
      throw AppError.notFound('VARIANT_NOT_AVAILABLE', 'Biến thể sản phẩm không tồn tại hoặc đã ngừng bán.');
    }

    const cartId = await ensureActiveCartId(client, userId);
    const existing = await client.query(
      'SELECT cart_item_id, quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2 FOR UPDATE',
      [cartId, variantId]
    );
    const newQty = (existing.rows[0]?.quantity || 0) + quantity;
    if (newQty > vRes.rows[0].quantity_available) {
      throw AppError.conflict(
        'INSUFFICIENT_STOCK',
        `Số lượng yêu cầu (${newQty}) vượt quá tồn khả dụng (${vRes.rows[0].quantity_available}).`
      );
    }

    if (existing.rowCount > 0) {
      await client.query('UPDATE cart_items SET quantity = $1 WHERE cart_item_id = $2', [
        newQty,
        existing.rows[0].cart_item_id,
      ]);
    } else {
      await client.query('INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)', [
        cartId,
        variantId,
        newQty,
      ]);
    }
  });
  return getCart(userId);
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
  await withTransaction(async (client) => {
    const { rows: [cart] } = await client.query(
      "SELECT cart_id FROM carts WHERE user_id = $1 AND status = 'ACTIVE' FOR UPDATE",
      [userId]
    );
    if (cart) {
      await client.query('DELETE FROM cart_items WHERE cart_id = $1', [cart.cart_id]);
    }
  });
}

// ==================== CHECKOUT PREVIEW (READ-ONLY) ====================
export async function previewCheckout(userId, { voucherCode = null }) {
  const result = await calculateCartPricing(pool, { userId, voucherCode });
  const publicPreview = { ...result };
  delete publicPreview._meta;
  return publicPreview;
}
