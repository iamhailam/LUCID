import 'dotenv/config';
import { pool, withTransaction, closePool } from '../config/db.js';
import { Decimal, roundVnd, toCostString } from '../utils/money.js';

/**
 * Bootstrap dữ liệu vận hành mẫu (idempotent) cho lucid_dev:
 * - Chốt 1 phiếu nhập kho thật qua sp_receive_stock cho 118 SKU (có 3 SKU low-stock <= 5)
 * - Tạo 5 chương trình khuyến mãi mẫu đại diện đủ 5 loại (PERCENTAGE, FLASH_SALE, BUY_X_GET_Y, VOUCHER LUCID10, FREE_SHIPPING)
 * - Tạo 1 địa chỉ mặc định mẫu cho tài khoản customer@lucid.vn
 * CHỈ chạy cho dữ liệu demo ở lucid_dev, KHÔNG giả lập số tồn mà đi qua đúng Stored Procedure.
 */
async function seedDemoOperations() {
  const warehouseRes = await pool.query("SELECT user_id FROM users WHERE email = 'warehouse@lucid.local'");
  const promoStaffRes = await pool.query("SELECT user_id FROM users WHERE email = 'promo@lucid.local'");
  const customerRes = await pool.query("SELECT user_id FROM users WHERE email = 'customer1@lucid.local'");
  const supplierRes = await pool.query('SELECT supplier_id FROM suppliers ORDER BY supplier_id ASC LIMIT 1');

  if (!warehouseRes.rowCount || !promoStaffRes.rowCount || !customerRes.rowCount || !supplierRes.rowCount) {
    throw new Error('Missing base seed records. Run npm run db:seed first.');
  }

  const warehouseUserId = warehouseRes.rows[0].user_id;
  const promoUserId = promoStaffRes.rows[0].user_id;
  const customerUserId = customerRes.rows[0].user_id;
  const supplierId = supplierRes.rows[0].supplier_id;

  // 1. Phiếu nhập kho khởi tạo mẫu (đi qua đúng sp_receive_stock)
  const existingRcp = await pool.query(
    "SELECT receipt_id FROM stock_receipts WHERE receipt_code = 'RCP-DEMO-INIT-001'"
  );
  if (existingRcp.rowCount === 0) {
    await withTransaction(async (client) => {
      const variantsRes = await client.query(
        'SELECT variant_id, selling_price FROM product_variants ORDER BY variant_id ASC'
      );
      const rcpRes = await client.query(
        `INSERT INTO stock_receipts (supplier_id, created_by, receipt_code, status, note)
         VALUES ($1, $2, 'RCP-DEMO-INIT-001', 'DRAFT', '[Dữ liệu mẫu] Phiếu nhập kho khai trương hệ thống LUCID')
         RETURNING receipt_id`,
        [supplierId, warehouseUserId]
      );
      const receiptId = rcpRes.rows[0].receipt_id;

      for (let i = 0; i < variantsRes.rows.length; i += 1) {
        const v = variantsRes.rows[i];
        // 3 SKU đầu tiên cố tình đặt tồn = 4 (<= ngưỡng 5) để hiển thị cảnh báo sắp hết hàng thật
        const qty = i < 3 ? 4 : 20 + (i % 15);
        const unitCost = toCostString(roundVnd(new Decimal(v.selling_price).times('0.48')));
        await client.query(
          `INSERT INTO stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
           VALUES ($1, $2, $3, $4)`,
          [receiptId, v.variant_id, qty, unitCost]
        );
      }

      await client.query('CALL sp_receive_stock($1, $2)', [receiptId, warehouseUserId]);
    });
    console.log('[seedDemoOps] Posted initial stock receipt RCP-DEMO-INIT-001 via sp_receive_stock.');
  } else {
    console.log('[seedDemoOps] Stock receipt RCP-DEMO-INIT-001 already exists, skipped.');
  }

  // 2. Tạo 5 chương trình khuyến mãi mẫu (đủ 5 loại SRS)
  const startAt = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const endAt = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();

  const allVariants = (
    await pool.query(
      `SELECT pv.variant_id, p.category_id, c.slug AS category_slug
       FROM product_variants pv
       JOIN products p ON p.product_id = pv.product_id
       JOIN categories c ON c.category_id = p.category_id
       WHERE pv.status = 'ACTIVE'
       ORDER BY pv.variant_id ASC`
    )
  ).rows;

  // 2a. PERCENTAGE
  const pctCheck = await pool.query("SELECT 1 FROM promotions WHERE name = '[Mẫu] Ưu đãi Bộ sưu tập Thu Đông 15%'");
  if (pctCheck.rowCount === 0 && allVariants.length >= 12) {
    await withTransaction(async (client) => {
      const pRes = await client.query(
        `INSERT INTO promotions (name, description, type, discount_type, discount_value, min_order_value, start_at, end_at, priority, status, created_by)
         VALUES ('[Mẫu] Ưu đãi Bộ sưu tập Thu Đông 15%', 'Giảm trực tiếp 15% cho các thiết kế tuyển chọn mùa Thu Đông.', 'PERCENTAGE', 'PERCENT', 15.00, 0.00, $1, $2, 20, 'ACTIVE', $3)
         RETURNING promotion_id`,
        [startAt, endAt, promoUserId]
      );
      for (const v of allVariants.slice(0, 12)) {
        await client.query(
          'INSERT INTO promotion_products (promotion_id, variant_id) VALUES ($1, $2)',
          [pRes.rows[0].promotion_id, v.variant_id]
        );
      }
    });
    console.log('[seedDemoOps] Created sample PERCENTAGE promotion.');
  }

  // 2b. FLASH_SALE
  const fsCheck = await pool.query("SELECT 1 FROM promotions WHERE name = '[Mẫu] Flash Sale Cuối Tuần 25%'");
  if (fsCheck.rowCount === 0 && allVariants.length >= 24) {
    await withTransaction(async (client) => {
      const pRes = await client.query(
        `INSERT INTO promotions (name, description, type, discount_type, discount_value, min_order_value, start_at, end_at, priority, status, created_by)
         VALUES ('[Mẫu] Flash Sale Cuối Tuần 25%', 'Số lượng suất ưu đãi giới hạn cho các phiên bản giới hạn.', 'FLASH_SALE', 'PERCENT', 25.00, 0.00, $1, $2, 10, 'ACTIVE', $3)
         RETURNING promotion_id`,
        [startAt, endAt, promoUserId]
      );
      for (const v of allVariants.slice(12, 24)) {
        await client.query(
          'INSERT INTO promotion_products (promotion_id, variant_id, quantity_limit) VALUES ($1, $2, 15)',
          [pRes.rows[0].promotion_id, v.variant_id]
        );
      }
    });
    console.log('[seedDemoOps] Created sample FLASH_SALE promotion.');
  }

  // 2c. BUY_X_GET_Y
  const bxyCheck = await pool.query("SELECT 1 FROM promotions WHERE name = '[Mẫu] Mua Áo Khoác Tặng Phụ Kiện'");
  if (bxyCheck.rowCount === 0) {
    const coatVars = allVariants.filter((v) => v.category_slug === 'ao-khoac').slice(0, 4);
    const accVar = allVariants.find((v) => v.category_slug === 'phu-kien') || allVariants[allVariants.length - 1];
    if (coatVars.length > 0 && accVar) {
      await withTransaction(async (client) => {
        const pRes = await client.query(
          `INSERT INTO promotions (name, description, type, discount_type, discount_value, min_order_value, start_at, end_at, priority, status, created_by)
           VALUES ('[Mẫu] Mua Áo Khoác Tặng Phụ Kiện', 'Tặng 1 phụ kiện cao cấp khi mua từ 1 áo khoác thuộc danh sách.', 'BUY_X_GET_Y', 'GIFT', 0.00, 0.00, $1, $2, 15, 'ACTIVE', $3)
           RETURNING promotion_id`,
          [startAt, endAt, promoUserId]
        );
        for (const cv of coatVars) {
          await client.query(
            `INSERT INTO promotion_gifts (promotion_id, buy_variant_id, gift_variant_id, buy_qty, gift_qty, max_gift_per_order)
             VALUES ($1, $2, $3, 1, 1, 2)`,
            [pRes.rows[0].promotion_id, cv.variant_id, accVar.variant_id]
          );
        }
      });
      console.log('[seedDemoOps] Created sample BUY_X_GET_Y promotion.');
    }
  }

  // 2d. VOUCHER (LUCID10)
  const vCheck = await pool.query("SELECT 1 FROM vouchers WHERE code = 'LUCID10'");
  if (vCheck.rowCount === 0) {
    await withTransaction(async (client) => {
      const pRes = await client.query(
        `INSERT INTO promotions (name, description, type, discount_type, discount_value, min_order_value, max_discount, start_at, end_at, usage_limit, per_user_limit, priority, status, created_by)
         VALUES ('[Mẫu] Mã Voucher Khai Trương LUCID10', 'Giảm 10% tối đa 300.000 VND cho đơn từ 500.000 VND.', 'VOUCHER', 'PERCENT', 10.00, 500000.00, 300000.00, $1, $2, 200, 5, 30, 'ACTIVE', $3)
         RETURNING promotion_id`,
        [startAt, endAt, promoUserId]
      );
      await client.query(
        `INSERT INTO vouchers (promotion_id, code, usage_limit, status)
         VALUES ($1, 'LUCID10', 200, 'ACTIVE')`,
        [pRes.rows[0].promotion_id]
      );
    });
    console.log('[seedDemoOps] Created sample VOUCHER LUCID10.');
  }

  // 2e. FREE_SHIPPING
  const freeShipCheck = await pool.query("SELECT 1 FROM promotions WHERE name = '[Mẫu] Miễn Phí Vận Chuyển Từ 1.500.000đ'");
  if (freeShipCheck.rowCount === 0) {
    await pool.query(
      `INSERT INTO promotions (name, description, type, discount_type, discount_value, min_order_value, start_at, end_at, priority, status, created_by)
       VALUES ('[Mẫu] Miễn Phí Vận Chuyển Từ 1.500.000đ', 'Tự động miễn 30.000 VND phí vận chuyển cho đơn từ 1.500.000 VND sau giảm giá.', 'FREE_SHIPPING', 'FREE_SHIP', 30000.00, 1500000.00, $1, $2, 50, 'ACTIVE', $3)`,
      [startAt, endAt, promoUserId]
    );
    console.log('[seedDemoOps] Created sample FREE_SHIPPING promotion.');
  }

  // 3. Địa chỉ mặc định mẫu cho customer1@lucid.local
  const addrCheck = await pool.query('SELECT 1 FROM addresses WHERE user_id = $1', [customerUserId]);
  if (addrCheck.rowCount === 0) {
    await pool.query(
      `INSERT INTO addresses (user_id, recipient_name, phone, province, district, ward, street_address, is_default)
       VALUES ($1, 'Nguyễn Minh Anh', '0909123456', 'TP. Hồ Chí Minh', 'Quận 1', 'Phường Bến Nghé', '45 Lê Lợi (Địa chỉ mẫu)', TRUE)`,
      [customerUserId]
    );
    console.log('[seedDemoOps] Created default sample address for customer1@lucid.local.');
  }
}

seedDemoOperations()
  .then(async () => {
    await closePool();
    console.log('[seedDemoOps] Completed successfully.');
  })
  .catch(async (err) => {
    console.error('[seedDemoOps] Failed:', err.message);
    await closePool();
    process.exit(1);
  });
