import crypto from 'node:crypto';
import { pool, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/errors.js';
import { Decimal, roundVnd, toVndString } from '../../utils/money.js';
import { formatPaginated } from '../../utils/pagination.js';
import { DEFAULT_SHIPPING_FEE } from '../shopping/pricing.service.js';

function generateReturnCode() {
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RET-${ymd}-${rand}`;
}

function generateReplacementOrderCode() {
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `EXC-${ymd}-${rand}`;
}

async function fetchHydratedReturn(client, returnId, { includeUnitCost = false } = {}) {
  const retRes = await client.query(
    `SELECT r.return_id, r.return_code, r.order_id, o.order_code, o.user_id AS customer_id,
            u.full_name AS customer_name, u.email AS customer_email,
            r.requested_by, r.approved_by, r.inspected_by, r.resolved_by,
            r.type, r.status, r.reason, r.rejection_reason, r.is_store_fault,
            r.requested_at, r.approved_at, r.received_at, r.inspected_at, r.resolved_at,
            r.created_at, r.updated_at
     FROM returns r
     JOIN orders o ON o.order_id = r.order_id
     JOIN users u ON u.user_id = o.user_id
     WHERE r.return_id = $1`,
    [returnId]
  );

  if (retRes.rowCount === 0) {
    throw AppError.notFound('RETURN_NOT_FOUND', 'Phiếu đổi trả không tồn tại.');
  }

  const ret = retRes.rows[0];
  const unitCostCol = includeUnitCost ? ', oi.unit_cost' : '';

  const [itemsRes, historyRes, refundRes, replRes, calcRes] = await Promise.all([
    client.query(
      `SELECT ri.return_item_id, ri.order_item_id, ri.quantity, ri.accepted_qty, ri.restock_qty,
              ri.condition, ri.exchange_variant_id, ri.gift_deduction_amount, ri.refund_amount, ri.inspection_note,
              oi.variant_id, oi.product_name_snapshot, oi.sku_snapshot, oi.color_name_snapshot, oi.size_code_snapshot,
              oi.quantity AS ordered_quantity, oi.unit_price${unitCostCol}, oi.line_total, oi.is_gift,
              oi.gift_reference_price,
              epv.sku AS exchange_sku, epv.selling_price AS exchange_price,
              ep.name AS exchange_product_name, eco.name AS exchange_color_name, esz.size_code AS exchange_size_code
       FROM return_items ri
       JOIN order_items oi ON oi.order_item_id = ri.order_item_id
       LEFT JOIN product_variants epv ON epv.variant_id = ri.exchange_variant_id
       LEFT JOIN products ep ON ep.product_id = epv.product_id
       LEFT JOIN colors eco ON eco.color_id = epv.color_id
       LEFT JOIN sizes esz ON esz.size_code IS NOT NULL AND esz.size_id = epv.size_id
       WHERE ri.return_id = $1
       ORDER BY ri.return_item_id ASC`,
      [returnId]
    ),
    client.query(
      `SELECT h.history_id, h.old_status, h.new_status, h.actor_id, u.full_name AS actor_name, h.reason, h.created_at
       FROM return_status_history h
       JOIN users u ON u.user_id = h.actor_id
       WHERE h.return_id = $1
       ORDER BY h.history_id ASC`,
      [returnId]
    ),
    client.query(
      `SELECT refund_id, payment_id, merchandise_amount, shipping_amount, amount, status, processed_by, note, refunded_at
       FROM refunds
       WHERE return_id = $1`,
      [returnId]
    ),
    client.query(
      `SELECT order_id, order_code, status, subtotal, exchange_credit_amount, shipping_fee, total_amount, created_at
       FROM orders
       WHERE source_return_id = $1`,
      [returnId]
    ),
    client.query('SELECT * FROM fn_calculate_refund($1)', [returnId]),
  ]);

  return {
    ...ret,
    items: itemsRes.rows,
    statusHistory: historyRes.rows,
    refund: refundRes.rows[0] || null,
    replacementOrder: replRes.rows[0] || null,
    refundPreview: calcRes.rows[0] || null,
  };
}

export async function createCustomerReturn(userId, { orderId, type, reason, items }) {
  const { returnId, giftNotice } = await withTransaction(async (client) => {
    // 1. Kiểm tra đủ điều kiện đổi/trả 7 ngày bằng SQL function
    const eligRes = await client.query('SELECT * FROM fn_check_return_eligibility($1, $2)', [orderId, userId]);
    const elig = eligRes.rows[0];
    if (!elig?.is_eligible) {
      const code = elig?.error_code || 'RETURN_NOT_ELIGIBLE';
      if (code === 'FORBIDDEN') throw AppError.forbidden('FORBIDDEN', 'Bạn không có quyền gửi yêu cầu đổi trả cho đơn hàng này.');
      if (code === 'ORDER_NOT_FOUND') throw AppError.notFound('ORDER_NOT_FOUND', 'Đơn hàng không tồn tại.');
      if (code === 'RETURN_WINDOW_EXPIRED') {
        throw AppError.unprocessable('RETURN_WINDOW_EXPIRED', 'Đơn hàng đã quá thời hạn 7 ngày kể từ ngày nhận hàng.');
      }
      throw AppError.conflict(code, 'Đơn hàng chưa ở trạng thái đã giao hàng (DELIVERED/COMPLETED) để đổi trả.');
    }

    // 2. Khóa toàn bộ order_items của đơn để tính chính xác số lượng còn được đổi/trả
    const oiRes = await client.query(
      `SELECT order_item_id, variant_id, quantity, is_gift, source_promotion_id,
              product_name_snapshot, gift_reference_price
       FROM order_items
       WHERE order_id = $1
       ORDER BY order_item_id ASC
       FOR UPDATE`,
      [orderId]
    );
    const oiMap = new Map(oiRes.rows.map((r) => [r.order_item_id, r]));

    const usedRes = await client.query(
      `SELECT ri.order_item_id, COALESCE(SUM(ri.quantity), 0)::int AS used_qty
       FROM return_items ri
       JOIN returns r ON r.return_id = ri.return_id
       WHERE r.order_id = $1 AND r.status <> 'REJECTED'
       GROUP BY ri.order_item_id`,
      [orderId]
    );
    const usedMap = new Map(usedRes.rows.map((r) => [r.order_item_id, r.used_qty]));

    const seenOrderItems = new Set();
    const returnedPromoIds = new Set();
    const returnedGiftOrderItemIds = new Set();

    for (const item of items) {
      if (seenOrderItems.has(item.orderItemId)) {
        throw AppError.badRequest('DUPLICATE_ORDER_ITEM', 'Không được lặp lại cùng một dòng sản phẩm trong cùng phiếu đổi trả.');
      }
      seenOrderItems.add(item.orderItemId);

      const oi = oiMap.get(item.orderItemId);
      if (!oi) {
        throw AppError.badRequest('INVALID_RETURN_ITEM', 'Dòng sản phẩm không thuộc đơn hàng này.');
      }
      const alreadyUsed = usedMap.get(item.orderItemId) || 0;
      if (alreadyUsed + item.quantity > oi.quantity) {
        throw AppError.conflict(
          'RETURN_QUANTITY_EXCEEDED',
          `Số lượng yêu cầu đổi trả vượt quá số lượng đã mua còn lại (${Math.max(0, oi.quantity - alreadyUsed)}).`
        );
      }

      if (oi.is_gift) {
        returnedGiftOrderItemIds.add(oi.order_item_id);
      } else if (oi.source_promotion_id) {
        returnedPromoIds.add(oi.source_promotion_id);
      }

      if (type === 'EXCHANGE' && !oi.is_gift) {
        if (!item.exchangeVariantId) {
          throw AppError.badRequest('EXCHANGE_VARIANT_REQUIRED', 'Yêu cầu đổi hàng phải chọn SKU biến thể muốn đổi sang.');
        }
        const evRes = await client.query(
          `SELECT pv.variant_id, pv.status AS v_status, p.status AS p_status
           FROM product_variants pv
           JOIN products p ON p.product_id = pv.product_id
           WHERE pv.variant_id = $1`,
          [item.exchangeVariantId]
        );
        if (evRes.rowCount === 0 || evRes.rows[0].v_status !== 'ACTIVE' || evRes.rows[0].p_status !== 'ACTIVE') {
          throw AppError.conflict('EXCHANGE_VARIANT_INACTIVE', 'Biến thể muốn đổi sang không tồn tại hoặc đã ngừng bán.');
        }
      }
    }

    // Cảnh báo nghĩa vụ hoàn quà tặng theo DEC-15 nếu đơn có quà gắn cùng chương trình KM
    let notice = null;
    const unreturnedGifts = oiRes.rows.filter(
      (oi) => oi.is_gift && oi.source_promotion_id && returnedPromoIds.has(oi.source_promotion_id) && !returnedGiftOrderItemIds.has(oi.order_item_id)
    );
    if (unreturnedGifts.length > 0) {
      notice =
        'Đơn hàng có quà tặng khuyến mãi đi kèm. Vui lòng gửi trả kèm quà tặng nguyên vẹn, nếu không giá trị tham chiếu quà tặng sẽ được khấu trừ khi kiểm định.';
    }

    const returnCode = generateReturnCode();
    const insRet = await client.query(
      `INSERT INTO returns (return_code, order_id, requested_by, type, status, reason)
       VALUES ($1, $2, $3, $4, 'REQUESTED', $5)
       RETURNING return_id`,
      [returnCode, orderId, userId, type, reason]
    );
    const newReturnId = insRet.rows[0].return_id;

    for (const item of items) {
      await client.query(
        `INSERT INTO return_items (return_id, order_item_id, quantity, exchange_variant_id)
         VALUES ($1, $2, $3, $4)`,
        [newReturnId, item.orderItemId, item.quantity, item.exchangeVariantId || null]
      );
    }

    await client.query(
      `INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
       VALUES ($1, NULL, 'REQUESTED', $2, $3)`,
      [newReturnId, userId, reason]
    );

    return { returnId: newReturnId, giftNotice: notice };
  });

  const detail = await fetchHydratedReturn(pool, returnId, { includeUnitCost: false });
  return { ...detail, giftNotice };
}

export async function listCustomerReturns(userId, { page, limit, offset }) {
  const [countRes, dataRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM returns r
       JOIN orders o ON o.order_id = r.order_id
       WHERE o.user_id = $1`,
      [userId]
    ),
    pool.query(
      `SELECT r.return_id, r.return_code, r.order_id, o.order_code, r.type, r.status,
              r.reason, r.rejection_reason, r.requested_at, r.resolved_at,
              rf.amount AS refunded_amount
       FROM returns r
       JOIN orders o ON o.order_id = r.order_id
       LEFT JOIN refunds rf ON rf.return_id = r.return_id
       WHERE o.user_id = $1
       ORDER BY r.return_id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    ),
  ]);
  return formatPaginated(dataRes.rows, countRes.rows[0].total, page, limit);
}

export async function getCustomerReturnDetail(userId, returnId) {
  const detail = await fetchHydratedReturn(pool, returnId, { includeUnitCost: false });
  if (detail.customer_id !== userId) {
    throw AppError.forbidden('FORBIDDEN', 'Bạn không có quyền xem phiếu đổi trả này.');
  }
  return detail;
}

// ======================= ADMIN / STAFF RETURNS =======================

export async function listAdminReturns({ status, type, page, limit, offset }) {
  const conditions = [];
  const params = [];
  let idx = 1;

  if (status) {
    conditions.push(`r.status = $${idx++}`);
    params.push(status);
  }
  if (type) {
    conditions.push(`r.type = $${idx++}`);
    params.push(type);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRes, dataRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM returns r ${where}`, params),
    pool.query(
      `SELECT r.return_id, r.return_code, r.order_id, o.order_code,
              u.full_name AS customer_name, u.email AS customer_email,
              r.type, r.status, r.is_store_fault, r.reason,
              r.requested_at, r.approved_at, r.received_at, r.inspected_at, r.resolved_at,
              rf.amount AS refunded_amount
       FROM returns r
       JOIN orders o ON o.order_id = r.order_id
       JOIN users u ON u.user_id = o.user_id
       LEFT JOIN refunds rf ON rf.return_id = r.return_id
       ${where}
       ORDER BY r.return_id DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    ),
  ]);

  return formatPaginated(dataRes.rows, countRes.rows[0].total, page, limit);
}

export async function getAdminReturnDetail(returnId, actorRoles = []) {
  const includeUnitCost = actorRoles.includes('ADMIN') || actorRoles.includes('WAREHOUSE_STAFF');
  return fetchHydratedReturn(pool, returnId, { includeUnitCost });
}

export async function approveReturn(returnId, actorId, actorRoles, { isStoreFault = false, reason = null } = {}) {
  await withTransaction(async (client) => {
    const res = await client.query('SELECT status FROM returns WHERE return_id = $1 FOR UPDATE', [returnId]);
    if (res.rowCount === 0) throw AppError.notFound('RETURN_NOT_FOUND', 'Phiếu đổi trả không tồn tại.');
    if (res.rows[0].status !== 'REQUESTED') {
      throw AppError.conflict('INVALID_STATUS_TRANSITION', 'Chỉ được duyệt phiếu đổi trả đang ở trạng thái REQUESTED.');
    }

    await client.query(
      `UPDATE returns
       SET status = 'APPROVED', approved_by = $1, approved_at = NOW(), is_store_fault = $2
       WHERE return_id = $3`,
      [actorId, Boolean(isStoreFault), returnId]
    );
    await client.query(
      `INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
       VALUES ($1, 'REQUESTED', 'APPROVED', $2, $3)`,
      [returnId, actorId, reason || (isStoreFault ? 'Duyệt yêu cầu đổi trả (lỗi từ cửa hàng)' : 'Duyệt yêu cầu đổi trả')]
    );
  });
  return getAdminReturnDetail(returnId, actorRoles);
}

export async function rejectReturn(returnId, actorId, actorRoles, { reason }) {
  await withTransaction(async (client) => {
    const res = await client.query('SELECT status FROM returns WHERE return_id = $1 FOR UPDATE', [returnId]);
    if (res.rowCount === 0) throw AppError.notFound('RETURN_NOT_FOUND', 'Phiếu đổi trả không tồn tại.');
    if (res.rows[0].status !== 'REQUESTED') {
      throw AppError.conflict('INVALID_STATUS_TRANSITION', 'Chỉ được từ chối phiếu đổi trả đang ở trạng thái REQUESTED.');
    }

    await client.query(
      `UPDATE returns
       SET status = 'REJECTED', approved_by = $1, rejection_reason = $2
       WHERE return_id = $3`,
      [actorId, reason, returnId]
    );
    await client.query(
      `INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
       VALUES ($1, 'REQUESTED', 'REJECTED', $2, $3)`,
      [returnId, actorId, reason]
    );
  });
  return getAdminReturnDetail(returnId, actorRoles);
}

export async function receiveReturn(returnId, actorId, actorRoles, { note = null } = {}) {
  await withTransaction(async (client) => {
    const res = await client.query('SELECT status FROM returns WHERE return_id = $1 FOR UPDATE', [returnId]);
    if (res.rowCount === 0) throw AppError.notFound('RETURN_NOT_FOUND', 'Phiếu đổi trả không tồn tại.');
    if (res.rows[0].status !== 'APPROVED') {
      throw AppError.conflict('INVALID_STATUS_TRANSITION', 'Chỉ được xác nhận nhận hàng trả khi phiếu đang ở trạng thái APPROVED.');
    }

    await client.query(
      `UPDATE returns SET status = 'RECEIVED', received_at = NOW() WHERE return_id = $1`,
      [returnId]
    );
    await client.query(
      `INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
       VALUES ($1, 'APPROVED', 'RECEIVED', $2, $3)`,
      [returnId, actorId, note || 'Kho đã tiếp nhận hàng hoàn từ khách']
    );
  });
  return getAdminReturnDetail(returnId, actorRoles);
}

export async function inspectReturn(returnId, actorId, actorRoles, { items }) {
  await withTransaction(async (client) => {
    const retRes = await client.query('SELECT * FROM returns WHERE return_id = $1 FOR UPDATE', [returnId]);
    if (retRes.rowCount === 0) throw AppError.notFound('RETURN_NOT_FOUND', 'Phiếu đổi trả không tồn tại.');
    if (retRes.rows[0].status !== 'RECEIVED') {
      throw AppError.conflict('INVALID_STATUS_TRANSITION', 'Chỉ được kiểm định phiếu đổi trả đang ở trạng thái RECEIVED.');
    }

    const riRes = await client.query(
      `SELECT ri.return_item_id, ri.order_item_id, ri.quantity,
              oi.quantity AS ordered_qty, oi.line_total, oi.is_gift
       FROM return_items ri
       JOIN order_items oi ON oi.order_item_id = ri.order_item_id
       WHERE ri.return_id = $1
       ORDER BY ri.return_item_id ASC`,
      [returnId]
    );
    const riMap = new Map(riRes.rows.map((r) => [r.return_item_id, r]));

    if (items.length !== riRes.rowCount) {
      throw AppError.badRequest('INCOMPLETE_INSPECTION', 'Cần nhập kết quả kiểm định cho toàn bộ dòng sản phẩm của phiếu trả.');
    }

    const seenReturnItemIds = new Set();
    for (const it of items) {
      if (seenReturnItemIds.has(it.returnItemId)) {
        throw AppError.badRequest('DUPLICATE_RETURN_ITEM', 'Danh sách kiểm định chứa dòng sản phẩm bị trùng lặp.');
      }
      seenReturnItemIds.add(it.returnItemId);
      const row = riMap.get(it.returnItemId);
      if (!row) {
        throw AppError.badRequest('INVALID_RETURN_ITEM', 'Dòng kiểm định không thuộc phiếu đổi trả này.');
      }

      const acceptedQty = it.acceptedQty;
      const restockQty = it.restockQty;

      if (acceptedQty < 0 || acceptedQty > row.quantity || restockQty < 0 || restockQty > acceptedQty) {
        throw AppError.badRequest('INVALID_INSPECTION_QTY', 'Số lượng chấp nhận và nhập lại kho không hợp lệ.');
      }
      if (it.condition === 'DAMAGED_BY_CUSTOMER' && (acceptedQty !== 0 || restockQty !== 0)) {
        throw AppError.badRequest(
          'INVALID_INSPECTION_CONDITION',
          'Hàng hư hại do khách (DAMAGED_BY_CUSTOMER) phải có acceptedQty = 0 và restockQty = 0.'
        );
      }
      if (it.condition === 'DEFECTIVE_STORE' && restockQty !== 0) {
        throw AppError.badRequest(
          'INVALID_INSPECTION_CONDITION',
          'Hàng lỗi nhà sản xuất/cửa hàng (DEFECTIVE_STORE) không được nhập lại kho bán (restockQty = 0).'
        );
      }

      const giftDeduction = new Decimal(it.giftDeductionAmount ?? '0.00');
      let itemRefund = new Decimal(0);
      if (!row.is_gift && acceptedQty > 0) {
        const grossPart =
          acceptedQty === row.ordered_qty
            ? new Decimal(row.line_total)
            : roundVnd(new Decimal(row.line_total).times(acceptedQty).div(row.ordered_qty));
        itemRefund = Decimal.max(0, grossPart.minus(giftDeduction));
      }

      await client.query(
        `UPDATE return_items
         SET condition = $1,
             accepted_qty = $2,
             restock_qty = $3,
             gift_deduction_amount = $4,
             refund_amount = $5,
             inspection_note = $6
         WHERE return_item_id = $7`,
        [
          it.condition,
          acceptedQty,
          restockQty,
          toVndString(giftDeduction),
          toVndString(itemRefund),
          it.inspectionNote ?? null,
          it.returnItemId,
        ]
      );
    }

    // Gọi sp_process_return: chỉ nhập lại hàng GOOD theo giá vốn gốc, ghi stock_movements & đổi trạng thái INSPECTED
    await client.query('CALL sp_process_return($1, $2)', [returnId, actorId]);
  });

  return getAdminReturnDetail(returnId, actorRoles);
}

export async function resolveReturn(returnId, actorId, actorRoles, { note = null } = {}) {
  await withTransaction(
    async (client) => {
      const retRes = await client.query('SELECT * FROM returns WHERE return_id = $1 FOR UPDATE', [returnId]);
      if (retRes.rowCount === 0) throw AppError.notFound('RETURN_NOT_FOUND', 'Phiếu đổi trả không tồn tại.');
      const ret = retRes.rows[0];
      if (ret.status !== 'INSPECTED') {
        throw AppError.conflict('INVALID_STATUS_TRANSITION', 'Chỉ được hoàn tất xử lý khi phiếu đang ở trạng thái INSPECTED.');
      }

      const calcRes = await client.query('SELECT * FROM fn_calculate_refund($1)', [returnId]);
      const calc = calcRes.rows[0];
      const merchRefund = new Decimal(calc.merchandise_refund || 0);
      const shipRefund = new Decimal(calc.shipping_refund || 0);
      const totalRefund = new Decimal(calc.total_refund || 0);

      if (ret.type === 'RETURN') {
        if (totalRefund.gt(0)) {
          await client.query('CALL sp_process_refund($1, $2, $3, $4, $5)', [
            returnId,
            actorId,
            toVndString(merchRefund),
            toVndString(shipRefund),
            note || 'Hoàn tiền mô phỏng cho yêu cầu trả hàng',
          ]);
        } else {
          await client.query(
            `UPDATE returns SET status = 'RESOLVED', resolved_by = $1, resolved_at = NOW() WHERE return_id = $2`,
            [actorId, returnId]
          );
          await client.query(
            `INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
             VALUES ($1, 'INSPECTED', 'RESOLVED', $2, $3)`,
            [returnId, actorId, note || 'Đóng phiếu trả hàng (không có sản phẩm đủ điều kiện hoàn tiền)']
          );
        }
        return;
      }

      // Luồng EXCHANGE (DEC-17): tạo đơn thay thế liên kết replacement_for_order_id + source_return_id + exchange_credit_amount
      const riRes = await client.query(
        `SELECT ri.return_item_id, ri.accepted_qty, ri.exchange_variant_id,
                oi.is_gift,
                pv.sku, pv.selling_price, pv.status AS v_status,
                p.name AS product_name, p.status AS p_status,
                co.name AS color_name, sz.size_code
         FROM return_items ri
         JOIN order_items oi ON oi.order_item_id = ri.order_item_id
         LEFT JOIN product_variants pv ON pv.variant_id = ri.exchange_variant_id
         LEFT JOIN products p ON p.product_id = pv.product_id
         LEFT JOIN colors co ON co.color_id = pv.color_id
         LEFT JOIN sizes sz ON sz.size_id = pv.size_id
         WHERE ri.return_id = $1 AND oi.is_gift = FALSE AND ri.accepted_qty > 0
         ORDER BY ri.return_item_id ASC`,
        [returnId]
      );

      if (riRes.rowCount === 0) {
        await client.query(
          `UPDATE returns SET status = 'RESOLVED', resolved_by = $1, resolved_at = NOW() WHERE return_id = $2`,
          [actorId, returnId]
        );
        await client.query(
          `INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
           VALUES ($1, 'INSPECTED', 'RESOLVED', $2, $3)`,
          [returnId, actorId, note || 'Đóng phiếu đổi hàng (không có sản phẩm đạt điều kiện đổi)']
        );
        return;
      }

      const origOrdRes = await client.query('SELECT * FROM orders WHERE order_id = $1', [ret.order_id]);
      const origOrder = origOrdRes.rows[0];

      let replacementSubtotal = new Decimal(0);
      for (const row of riRes.rows) {
        if (!row.exchange_variant_id || row.v_status !== 'ACTIVE' || row.p_status !== 'ACTIVE') {
          throw AppError.conflict('EXCHANGE_VARIANT_INACTIVE', 'Biến thể đổi sang không còn hoạt động.');
        }
        replacementSubtotal = replacementSubtotal.plus(new Decimal(row.selling_price).times(row.accepted_qty));
      }

      const appliedCredit = Decimal.min(merchRefund, replacementSubtotal);
      const surplusRefund = merchRefund.minus(appliedCredit);
      const shippingFee = ret.is_store_fault ? new Decimal(0) : DEFAULT_SHIPPING_FEE;
      const replacementTotal = Decimal.max(0, replacementSubtotal.minus(appliedCredit).plus(shippingFee));

      const replCode = generateReplacementOrderCode();
      const replInsert = await client.query(
        `INSERT INTO orders (
           order_code, user_id, replacement_for_order_id, source_return_id,
           recipient_name, recipient_phone, shipping_address_snapshot,
           subtotal, direct_discount_amount, voucher_discount_amount,
           shipping_fee, shipping_discount, exchange_credit_amount, total_amount, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0.00, 0.00, $9, 0.00, $10, $11, 'PENDING')
         RETURNING order_id`,
        [
          replCode,
          origOrder.user_id,
          origOrder.order_id,
          returnId,
          origOrder.recipient_name,
          origOrder.recipient_phone,
          origOrder.shipping_address_snapshot,
          toVndString(replacementSubtotal),
          toVndString(shippingFee),
          toVndString(appliedCredit),
          toVndString(replacementTotal),
        ]
      );
      const replacementOrderId = replInsert.rows[0].order_id;

      for (const row of riRes.rows) {
        const lineTotal = new Decimal(row.selling_price).times(row.accepted_qty);
        await client.query(
          `INSERT INTO order_items (
             order_id, variant_id, product_name_snapshot, sku_snapshot,
             color_name_snapshot, size_code_snapshot, quantity, unit_price, unit_cost,
             direct_discount_amount, voucher_discount_amount, line_total, is_gift
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL, 0.00, 0.00, $9, FALSE)`,
          [
            replacementOrderId,
            row.exchange_variant_id,
            row.product_name,
            row.sku,
            row.color_name,
            row.size_code,
            row.accepted_qty,
            row.selling_price,
            toVndString(lineTotal),
          ]
        );
      }

      // Giữ hàng cho đơn đổi & tạo payment COD cho phần chênh lệch (có thể 0 VND nếu đồng giá)
      await client.query('CALL sp_create_order($1, $2)', [replacementOrderId, actorId]);

      if (surplusRefund.gt(0)) {
        await client.query('CALL sp_process_refund($1, $2, $3, $4, $5)', [
          returnId,
          actorId,
          toVndString(surplusRefund),
          '0.00',
          note || `Hoàn chênh lệch đổi hàng giá thấp hơn (đơn thay thế ${replCode})`,
        ]);
      } else {
        await client.query(
          `UPDATE returns SET status = 'RESOLVED', resolved_by = $1, resolved_at = NOW() WHERE return_id = $2`,
          [actorId, returnId]
        );
        await client.query(
          `INSERT INTO return_status_history (return_id, old_status, new_status, actor_id, reason)
           VALUES ($1, 'INSPECTED', 'RESOLVED', $2, $3)`,
          [returnId, actorId, note || `Đã tạo đơn đổi thay thế ${replCode}`]
        );
      }
    },
    { actorId, reason: 'Khởi tạo đơn hàng đổi thay thế' }
  );

  return getAdminReturnDetail(returnId, actorRoles);
}
