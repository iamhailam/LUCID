import { pool, withTransaction } from '../../config/db.js';
import { Decimal, toVndString } from '../../utils/money.js';
import { AppError } from '../../utils/errors.js';
import { escapeLike } from '../../utils/sql.js';
import { formatPaginated } from '../../utils/pagination.js';

const tierFields = (r) => ({
  tierId: String(r.tier_id), code: r.code, name: r.name,
  minimumSpend: r.minimum_spend, cartSkuLimit: r.cart_sku_limit,
  orderValueLimit: r.order_value_limit, pendingOrderLimit: r.pending_order_limit,
});

// Acquire before any cart, order, payment, inventory or promotion row locks.
export async function lockCustomer(client, userId) {
  await client.query("SELECT pg_advisory_xact_lock_shared(hashtext('lucid_membership_policy'))");
  await client.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE', [userId]);
}

export async function lockOrderCustomer(client, orderId) {
  const result = await client.query('SELECT user_id FROM orders WHERE order_id=$1', [orderId]);
  if (result.rowCount) await lockCustomer(client, result.rows[0].user_id);
}

export async function lockReturnCustomer(client, returnId) {
  const result = await client.query('SELECT o.user_id FROM returns r JOIN orders o USING(order_id) WHERE r.return_id=$1', [returnId]);
  if (result.rowCount) await lockCustomer(client, result.rows[0].user_id);
}

export async function listTiers(client = pool) {
  return (await client.query('SELECT * FROM membership_tiers ORDER BY tier_id')).rows.map(tierFields);
}

export async function getMembership(userId, client = pool, { includeHistory = true } = {}) {
  // Read both tiers from the same policy snapshot if an admin is editing thresholds.
  const result = await client.query(
    `WITH facts AS (SELECT fn_membership_spending($1) AS spending)
     SELECT t.*, f.spending,
       (SELECT COUNT(*)::int FROM orders WHERE user_id=$1 AND status='PENDING') AS pending_count,
       (SELECT jsonb_build_object(
         'tier_id', n.tier_id, 'code', n.code, 'name', n.name,
         'minimum_spend', n.minimum_spend::text, 'cart_sku_limit', n.cart_sku_limit,
         'order_value_limit', n.order_value_limit::text, 'pending_order_limit', n.pending_order_limit)
        FROM membership_tiers n WHERE n.minimum_spend>f.spending ORDER BY n.minimum_spend LIMIT 1) AS next_tier
     FROM facts f
     JOIN LATERAL (SELECT * FROM membership_tiers WHERE minimum_spend<=f.spending ORDER BY minimum_spend DESC LIMIT 1) t ON TRUE`, [userId]);
  const row = result.rows[0];
  if (!row) throw new AppError(500, 'MEMBERSHIP_NOT_CONFIGURED', 'Chính sách thành viên chưa được cấu hình.');
  const next = row.next_tier;
  const history = includeHistory ? await client.query(
    `SELECT h.history_id AS "historyId",ot.name AS "oldTierName",nt.name AS "newTierName",h.spending,h.reason,h.created_at AS "createdAt"
     FROM membership_history h LEFT JOIN membership_tiers ot ON ot.tier_id=h.old_tier_id
     JOIN membership_tiers nt ON nt.tier_id=h.new_tier_id WHERE h.user_id=$1 ORDER BY h.history_id DESC LIMIT 100`, [userId]) : { rows: [] };
  return {
    tier: tierFields(row), spending: row.spending, pendingCount: row.pending_count,
    nextTier: next ? { ...tierFields(next), remainingSpend: toVndString(new Decimal(next.minimum_spend).minus(row.spending)) } : null,
    history: history.rows,
  };
}

export function assertCheckoutLimits(membership, pricing) {
  // Count sale and automatically added gift SKUs once each. A gift sharing a
  // sale SKU does not consume another slot; promotions cannot bypass the limit.
  const skuCount = new Set([...pricing.items, ...pricing.gifts].map((item) => String(item.variantId))).size;
  if (skuCount > membership.tier.cartSkuLimit) {
    throw AppError.conflict('CART_SKU_LIMIT_EXCEEDED', `Hạng ${membership.tier.name} cho phép tối đa ${membership.tier.cartSkuLimit} SKU, bao gồm quà tặng. Vui lòng điều chỉnh giỏ hàng.`, { skuCount, limit: membership.tier.cartSkuLimit });
  }
  if (new Decimal(pricing.totalAmount).gt(membership.tier.orderValueLimit)) {
    throw AppError.conflict('ORDER_VALUE_LIMIT_EXCEEDED', `Hạng ${membership.tier.name} cho phép đặt đơn tối đa ${Number(membership.tier.orderValueLimit).toLocaleString('vi-VN')}đ. Vui lòng điều chỉnh giỏ hàng.`, { limit: membership.tier.orderValueLimit });
  }
  if (membership.pendingCount >= membership.tier.pendingOrderLimit) {
    throw AppError.conflict('PENDING_ORDER_LIMIT_EXCEEDED', 'Bạn đang có 5 đơn hàng chờ xác nhận. Vui lòng chờ nhân viên xác nhận đơn hàng hiện tại trước khi đặt thêm.');
  }
}

export async function updateTiers(actorId, tiers) {
  return withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('lucid_membership_policy'))");
    const ordered = [...tiers].sort((a, b) => Number(a.tierId) - Number(b.tierId));
    if (ordered.length !== 4 || ordered.some((t, i) => Number(t.tierId) !== i + 1) || !new Decimal(ordered[0].minimumSpend).isZero() || ordered.some((t, i) => i > 0 && new Decimal(t.minimumSpend).lte(ordered[i - 1].minimumSpend))) {
      throw AppError.badRequest('INVALID_MEMBERSHIP_POLICY', 'Cần đủ 4 hạng duy nhất; hạng Thành viên bắt đầu từ 0 và ngưỡng chi tiêu tăng dần.');
    }
    // Deferring uniqueness permits moving a threshold onto another old threshold
    // when the complete final policy remains strictly increasing.
    await client.query('SET CONSTRAINTS membership_tiers_minimum_spend_key DEFERRED');
    for (const t of ordered) {
      await client.query('UPDATE membership_tiers SET minimum_spend=$2,cart_sku_limit=$3,order_value_limit=$4 WHERE tier_id=$1', [t.tierId,t.minimumSpend,t.cartSkuLimit,t.orderValueLimit]);
    }
    await client.query(`SELECT fn_refresh_membership(user_id, 'POLICY_CHANGE')
      FROM customer_memberships ORDER BY user_id`);
    return { data: await listTiers(client) };
  }, { actorId, reason: 'Cập nhật chính sách thành viên' });
}

export async function listMembershipCustomers({ search, tier, page, limit, offset }) {
  const params = [`%${escapeLike(search || '')}%`, tier || null];
  const base = `FROM users u JOIN customer_memberships m USING(user_id) JOIN membership_tiers t USING(tier_id)
    WHERE EXISTS (SELECT 1 FROM user_roles ur JOIN roles r USING(role_id) WHERE ur.user_id=u.user_id AND r.role_code='CUSTOMER')
    AND (u.full_name ILIKE $1 ESCAPE '\\' OR u.email ILIKE $1 ESCAPE '\\') AND ($2::text IS NULL OR t.code=$2)`;
  const [count, data] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total ${base}`, params),
    pool.query(`SELECT u.user_id AS "userId",u.full_name AS "fullName",u.email,t.code AS "tierCode",t.name AS "tierName",fn_membership_spending(u.user_id) AS spending ${base} ORDER BY u.user_id LIMIT $3 OFFSET $4`, [...params,limit,offset]),
  ]);
  return formatPaginated(data.rows, count.rows[0].total, page, limit);
}

export async function membershipStatistics() {
  return { data: (await pool.query(`SELECT t.code,t.name,COUNT(m.user_id)::int AS "customerCount" FROM membership_tiers t LEFT JOIN customer_memberships m ON m.tier_id=t.tier_id AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r USING(role_id) WHERE ur.user_id=m.user_id AND r.role_code='CUSTOMER') GROUP BY t.tier_id ORDER BY t.tier_id`)).rows };
}
