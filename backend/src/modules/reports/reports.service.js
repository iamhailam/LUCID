import { pool } from '../../config/db.js';
import { Decimal, toVndString } from '../../utils/money.js';
import { formatPaginated } from '../../utils/pagination.js';

export async function getRevenueReport({ granularity = 'day', from = null, to = null }) {
  const conditions = [];
  const params = [];

  if (granularity === 'year') {
    if (from) {
      params.push(from.slice(0, 4));
      conditions.push(`LEFT(report_month, 4) >= $${params.length}`);
    }
    if (to) {
      params.push(to.slice(0, 4));
      conditions.push(`LEFT(report_month, 4) <= $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await pool.query(
      `SELECT LEFT(report_month, 4) AS report_year,
              SUM(order_count)::int AS order_count,
              SUM(gross_merchandise_revenue)::numeric(15,2) AS gross_merchandise_revenue,
              SUM(merchandise_refunded)::numeric(15,2) AS merchandise_refunded,
              SUM(net_merchandise_revenue)::numeric(15,2) AS net_merchandise_revenue,
              SUM(shipping_collected)::numeric(15,2) AS shipping_collected,
              SUM(shipping_refunded)::numeric(15,2) AS shipping_refunded,
              SUM(net_shipping_revenue)::numeric(15,2) AS net_shipping_revenue
       FROM vw_monthly_revenue
       ${where}
       GROUP BY LEFT(report_month, 4)
       ORDER BY report_year ASC`,
      params
    );
    const summary = res.rows.reduce(
      (acc, r) => ({
        orderCount: acc.orderCount + Number(r.order_count),
        grossMerchandiseRevenue: acc.grossMerchandiseRevenue.plus(r.gross_merchandise_revenue),
        merchandiseRefunded: acc.merchandiseRefunded.plus(r.merchandise_refunded),
        netMerchandiseRevenue: acc.netMerchandiseRevenue.plus(r.net_merchandise_revenue),
        shippingCollected: acc.shippingCollected.plus(r.shipping_collected),
        shippingRefunded: acc.shippingRefunded.plus(r.shipping_refunded),
        netShippingRevenue: acc.netShippingRevenue.plus(r.net_shipping_revenue),
      }),
      {
        orderCount: 0,
        grossMerchandiseRevenue: new Decimal(0),
        merchandiseRefunded: new Decimal(0),
        netMerchandiseRevenue: new Decimal(0),
        shippingCollected: new Decimal(0),
        shippingRefunded: new Decimal(0),
        netShippingRevenue: new Decimal(0),
      }
    );
    return {
      granularity: 'year',
      timezone: 'Asia/Ho_Chi_Minh',
      summary: {
        orderCount: summary.orderCount,
        grossMerchandiseRevenue: toVndString(summary.grossMerchandiseRevenue),
        merchandiseRefunded: toVndString(summary.merchandiseRefunded),
        netMerchandiseRevenue: toVndString(summary.netMerchandiseRevenue),
        shippingCollected: toVndString(summary.shippingCollected),
        shippingRefunded: toVndString(summary.shippingRefunded),
        netShippingRevenue: toVndString(summary.netShippingRevenue),
      },
      series: res.rows,
    };
  }

  const isMonth = granularity === 'month';

  if (isMonth) {
    if (from) {
      params.push(from.slice(0, 7));
      conditions.push(`report_month >= $${params.length}`);
    }
    if (to) {
      params.push(to.slice(0, 7));
      conditions.push(`report_month <= $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await pool.query(`SELECT * FROM vw_monthly_revenue ${where} ORDER BY report_month ASC`, params);
    const summary = res.rows.reduce(
      (acc, r) => ({
        orderCount: acc.orderCount + Number(r.order_count),
        grossMerchandiseRevenue: acc.grossMerchandiseRevenue.plus(r.gross_merchandise_revenue),
        merchandiseRefunded: acc.merchandiseRefunded.plus(r.merchandise_refunded),
        netMerchandiseRevenue: acc.netMerchandiseRevenue.plus(r.net_merchandise_revenue),
        shippingCollected: acc.shippingCollected.plus(r.shipping_collected),
        shippingRefunded: acc.shippingRefunded.plus(r.shipping_refunded),
        netShippingRevenue: acc.netShippingRevenue.plus(r.net_shipping_revenue),
      }),
      {
        orderCount: 0,
        grossMerchandiseRevenue: new Decimal(0),
        merchandiseRefunded: new Decimal(0),
        netMerchandiseRevenue: new Decimal(0),
        shippingCollected: new Decimal(0),
        shippingRefunded: new Decimal(0),
        netShippingRevenue: new Decimal(0),
      }
    );

    return {
      granularity: 'month',
      timezone: 'Asia/Ho_Chi_Minh',
      summary: {
        orderCount: summary.orderCount,
        grossMerchandiseRevenue: toVndString(summary.grossMerchandiseRevenue),
        merchandiseRefunded: toVndString(summary.merchandiseRefunded),
        netMerchandiseRevenue: toVndString(summary.netMerchandiseRevenue),
        shippingCollected: toVndString(summary.shippingCollected),
        shippingRefunded: toVndString(summary.shippingRefunded),
        netShippingRevenue: toVndString(summary.netShippingRevenue),
      },
      series: res.rows,
    };
  }

  if (from) {
    params.push(from);
    conditions.push(`report_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    conditions.push(`report_date <= $${params.length}::date`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await pool.query(`SELECT * FROM vw_daily_revenue ${where} ORDER BY report_date ASC`, params);

  const summary = res.rows.reduce(
    (acc, r) => ({
      orderCount: acc.orderCount + Number(r.order_count),
      grossMerchandiseRevenue: acc.grossMerchandiseRevenue.plus(r.gross_merchandise_revenue),
      merchandiseRefunded: acc.merchandiseRefunded.plus(r.merchandise_refunded),
      netMerchandiseRevenue: acc.netMerchandiseRevenue.plus(r.net_merchandise_revenue),
      shippingCollected: acc.shippingCollected.plus(r.shipping_collected),
      shippingRefunded: acc.shippingRefunded.plus(r.shipping_refunded),
      netShippingRevenue: acc.netShippingRevenue.plus(r.net_shipping_revenue),
    }),
    {
      orderCount: 0,
      grossMerchandiseRevenue: new Decimal(0),
      merchandiseRefunded: new Decimal(0),
      netMerchandiseRevenue: new Decimal(0),
      shippingCollected: new Decimal(0),
      shippingRefunded: new Decimal(0),
      netShippingRevenue: new Decimal(0),
    }
  );

  return {
    granularity: 'day',
    timezone: 'Asia/Ho_Chi_Minh',
    summary: {
      orderCount: summary.orderCount,
      grossMerchandiseRevenue: toVndString(summary.grossMerchandiseRevenue),
      merchandiseRefunded: toVndString(summary.merchandiseRefunded),
      netMerchandiseRevenue: toVndString(summary.netMerchandiseRevenue),
      shippingCollected: toVndString(summary.shippingCollected),
      shippingRefunded: toVndString(summary.shippingRefunded),
      netShippingRevenue: toVndString(summary.netShippingRevenue),
    },
    series: res.rows,
  };
}

export async function getProfitReport({ from = null, to = null }) {
  const conditions = [];
  const params = [];

  if (from) {
    params.push(from.slice(0, 7));
    conditions.push(`report_month >= $${params.length}`);
  }
  if (to) {
    params.push(to.slice(0, 7));
    conditions.push(`report_month <= $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await pool.query(`SELECT * FROM vw_monthly_profit ${where} ORDER BY report_month ASC`, params);

  const totals = res.rows.reduce(
    (acc, r) => ({
      netMerchandiseRevenue: acc.netMerchandiseRevenue.plus(r.net_merchandise_revenue),
      grossCogs: acc.grossCogs.plus(r.gross_cogs),
      reversedCogs: acc.reversedCogs.plus(r.reversed_cogs),
      netCogs: acc.netCogs.plus(r.net_cogs),
      grossProfit: acc.grossProfit.plus(r.gross_profit),
    }),
    {
      netMerchandiseRevenue: new Decimal(0),
      grossCogs: new Decimal(0),
      reversedCogs: new Decimal(0),
      netCogs: new Decimal(0),
      grossProfit: new Decimal(0),
    }
  );

  return {
    timezone: 'Asia/Ho_Chi_Minh',
    summary: {
      netMerchandiseRevenue: toVndString(totals.netMerchandiseRevenue),
      grossCogs: toVndString(totals.grossCogs),
      reversedCogs: toVndString(totals.reversedCogs),
      netCogs: toVndString(totals.netCogs),
      grossProfit: toVndString(totals.grossProfit),
    },
    series: res.rows,
  };
}

export async function getBestSellersReport({ limit = 20 }) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const res = await pool.query('SELECT * FROM vw_best_selling_products LIMIT $1', [safeLimit]);
  return { data: res.rows };
}

export async function getInventoryReport() {
  const [summaryRes, lowStockRes, topValueRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total_skus,
              COALESCE(SUM(quantity_on_hand), 0)::int AS total_on_hand,
              COALESCE(SUM(quantity_reserved), 0)::int AS total_reserved,
              COALESCE(SUM(quantity_available), 0)::int AS total_available,
              COALESCE(SUM(inventory_value), 0.00)::numeric(15,2) AS total_inventory_value,
              COUNT(*) FILTER (WHERE is_low_stock AND variant_status = 'ACTIVE')::int AS low_stock_count
       FROM vw_inventory_summary`
    ),
    pool.query('SELECT * FROM vw_low_stock LIMIT 50'),
    pool.query('SELECT * FROM vw_inventory_summary ORDER BY inventory_value DESC, variant_id ASC LIMIT 30'),
  ]);

  return {
    summary: summaryRes.rows[0],
    lowStock: lowStockRes.rows,
    topValuation: topValueRes.rows,
  };
}

export async function getCustomersReport({ page, limit, offset }) {
  const [countRes, dataRes] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS total FROM vw_customer_statistics'),
    pool.query('SELECT * FROM vw_customer_statistics LIMIT $1 OFFSET $2', [limit, offset]),
  ]);
  return formatPaginated(dataRes.rows, countRes.rows[0].total, page, limit);
}

export async function getPromotionsReport() {
  const res = await pool.query('SELECT * FROM vw_promotion_performance');
  return { data: res.rows };
}

export async function getOrderStatusReport({ from = null, to = null }) {
  const conditions = [];
  const params = [];

  if (from) {
    params.push(from);
    conditions.push(`(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    conditions.push(`(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date <= $${params.length}::date`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await pool.query(
    `SELECT status,
            COUNT(*)::int AS order_count,
            COALESCE(SUM(total_amount), 0.00)::numeric(15,2) AS total_amount
     FROM orders
     ${where}
     GROUP BY status
     ORDER BY order_count DESC, status ASC`,
    params
  );
  return { data: res.rows };
}

export async function getDashboardOverview(roles = []) {
  const isAdmin = roles.includes('ADMIN');
  const isWarehouse = isAdmin || roles.includes('WAREHOUSE_STAFF');
  const isOrder = isAdmin || roles.includes('ORDER_STAFF');
  const isPromo = isAdmin || roles.includes('PROMOTION_STAFF');

  const payload = { roles };

  if (isAdmin) {
    const [rev, prof] = await Promise.all([
      getRevenueReport({ granularity: 'month' }),
      getProfitReport({}),
    ]);
    payload.revenue = rev;
    payload.profit = prof;
  }

  if (isOrder || isWarehouse) {
    const [statusCounts, pendingReturns] = await Promise.all([
      getOrderStatusReport({}),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE status = 'REQUESTED')::int AS requested,
                COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
                COUNT(*) FILTER (WHERE status = 'RECEIVED')::int AS received,
                COUNT(*) FILTER (WHERE status = 'INSPECTED')::int AS inspected
         FROM returns`
      ),
    ]);
    payload.orderStatus = statusCounts.data;
    payload.pendingReturns = pendingReturns.rows[0];
  }

  if (isWarehouse) {
    const inv = await getInventoryReport();
    payload.inventory = { summary: inv.summary, lowStock: inv.lowStock.slice(0, 10) };
  }

  if (isPromo) {
    const promos = await getPromotionsReport();
    payload.promotions = promos.data.slice(0, 10);
  }

  return payload;
}
