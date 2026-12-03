import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { login, api } from './helpers.js';
import { pool } from '../../backend/src/config/db.js';

const sharp = createRequire(new URL('../../backend/package.json', import.meta.url))('sharp');

test('real customer checkout → admin delivery/COD → review → return/refund with PostgreSQL reconciliation', async ({ browser }) => {
  const adminContext = await browser.newContext();
  const customerContext = await browser.newContext();
  const admin = await adminContext.newPage();
  const customer = await customerContext.newPage();
  try {
    await login(admin, 'admin');
    const stamp = Date.now();
    const categories = await api(admin, 'get', '/admin/categories');
    const brands = await api(admin, 'get', '/admin/brands');
    const colors = await api(admin, 'get', '/admin/colors');
    const sizes = await api(admin, 'get', '/admin/sizes');
    const suppliers = await api(admin, 'get', '/admin/suppliers');

    const product = await api(admin, 'post', '/admin/products', {
      name: `E2E Workflow ${stamp}`,
      slug: `e2e-workflow-${stamp}`,
      categoryId: categories.data[0].categoryId,
      brandId: brands.data[0].brandId,
      gender: 'UNISEX',
    }, 201);
    const sku = await api(admin, 'post', `/admin/products/${product.productId}/variants`, {
      colorId: colors.data[0].colorId,
      sizeId: sizes.data[0].sizeId,
      sku: `E2E-${stamp}`,
      sellingPrice: '1000000',
    }, 201);
    const receipt = await api(admin, 'post', '/admin/stock-receipts', {
      supplierId: suppliers.data[0].supplierId,
      items: [{ variantId: sku.variantId, quantity: 40, unitCost: '300000' }],
    }, 201);
    await api(admin, 'post', `/admin/stock-receipts/${receipt.receiptId}/post`);

    const period = {
      startAt: new Date(Date.now() - 86400000).toISOString(),
      endAt: new Date(Date.now() + 86400000).toISOString(),
    };
    await api(admin, 'post', '/admin/promotions', {
      ...period, name: 'E2E 20%', type: 'PERCENTAGE', discountType: 'PERCENT', discountValue: '20', priority: 0,
      products: [{ variantId: sku.variantId }],
    }, 201);
    await api(admin, 'post', '/admin/promotions', {
      ...period, name: 'E2E voucher', type: 'VOUCHER', discountType: 'PERCENT', discountValue: '10', voucherCode: `E2E${stamp}`,
    }, 201);
    await api(admin, 'post', '/admin/promotions', {
      ...period, name: 'E2E freeship', type: 'FREE_SHIPPING', discountType: 'FREE_SHIP', discountValue: '30000', minOrderValue: '0', priority: 0,
    }, 201);

    await customer.goto('/register');
    await customer.getByLabel('Họ và tên').fill('E2E Customer');
    await customer.getByLabel('Email').fill(`e2e-${stamp}@lucid.test`);
    await customer.getByLabel('Số điện thoại').fill('0901234567');
    await customer.getByLabel(/^Mật khẩu\*?$/).fill(process.env.SEED_DEMO_PASSWORD);
    await customer.getByLabel('Xác nhận mật khẩu').fill(process.env.SEED_DEMO_PASSWORD);
    await customer.getByRole('button', { name: 'Đăng ký tài khoản', exact: true }).click();
    await expect(customer).not.toHaveURL(/\/register/);

    await api(customer, 'post', '/vouchers/saved', { code: `E2E${stamp}` }, 201);
    await customer.goto(`/products/${product.slug}`);
    await customer.getByRole('button', { name: colors.data[0].name, exact: true }).click();
    await customer.getByRole('button', { name: sizes.data[0].sizeCode, exact: true }).click();
    await customer.getByRole('button', { name: 'Thêm vào giỏ hàng', exact: true }).click();

    await customer.goto('/cart');
    await customer.getByRole('button', { name: 'Tăng số lượng', exact: true }).click();
    await expect.poll(async () => (await api(customer, 'get', '/cart')).items[0].quantity).toBe(2);
    await customer.getByRole('button', { name: 'Giảm số lượng', exact: true }).click();
    await expect.poll(async () => (await api(customer, 'get', '/cart')).items[0].quantity).toBe(1);

    await customer.goto('/checkout');
    await customer.getByLabel('Họ tên người nhận').fill('E2E Receiver');
    await customer.getByLabel('Số điện thoại').fill('0901234567');
    await customer.getByLabel('Tỉnh / Thành phố').fill('Hà Nội');
    await customer.getByLabel('Quận / Huyện').fill('Thanh Xuân');
    await customer.getByLabel('Phường / Xã').fill('Khương Đình');
    await customer.getByLabel('Số nhà, tên đường').fill('123 Test Street');
    await customer.getByRole('button', { name: 'Lưu & chọn địa chỉ này' }).click();
    await customer.getByLabel('Chọn voucher đã lưu').selectOption(`E2E${stamp}`);
    await expect(customer.getByText('720.000', { exact: false }).first()).toBeVisible();

    const created = customer.waitForResponse((r) => r.url().endsWith('/api/v1/orders') && r.request().method() === 'POST');
    await customer.getByRole('button', { name: 'Xác nhận đặt hàng COD', exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const order = await response.json();
    await expect(customer).toHaveURL(/order-success/);
    expect(order.total_amount).toBe('720000.00');

    let inv = (await pool.query('SELECT quantity_on_hand,quantity_reserved FROM inventory WHERE variant_id=$1', [sku.variantId])).rows[0];
    expect(inv).toEqual({ quantity_on_hand: 40, quantity_reserved: 1 });

    await admin.goto('/admin/orders');
    await admin.getByLabel('Tìm đơn hàng').fill(order.order_code);
    await admin.getByRole('row').filter({ hasText: order.order_code }).getByRole('button', { name: 'Xử lý' }).click();
    await admin.getByRole('button', { name: 'Xác nhận đơn', exact: true }).click();
    await admin.getByRole('button', { name: 'Chuyển đóng gói', exact: true }).click();
    await admin.getByRole('button', { name: 'Xuất kho đơn hàng', exact: true }).click();
    await admin.getByRole('dialog', { name: 'Xác nhận xuất kho đơn hàng', exact: true }).getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await admin.getByRole('button', { name: 'Bắt đầu giao hàng', exact: true }).click();
    await admin.getByRole('button', { name: 'Giao thành công', exact: true }).click();
    await admin.getByRole('button', { name: 'Xác nhận thu COD', exact: true }).click();
    await admin.getByRole('dialog', { name: 'Xác nhận đã thu tiền COD', exact: true }).getByRole('button', { name: 'Xác nhận', exact: true }).click();

    await expect.poll(async () => (await api(customer, 'get', `/orders/${order.order_id}`)).status).toBe('COMPLETED');
    inv = (await pool.query('SELECT quantity_on_hand,quantity_reserved FROM inventory WHERE variant_id=$1', [sku.variantId])).rows[0];
    expect(inv).toEqual({ quantity_on_hand: 39, quantity_reserved: 0 });

    await customer.goto('/account/reviews');
    await customer.getByRole('button', { name: 'Gửi đánh giá', exact: true }).first().click();
    await expect.poll(async () => (await api(customer, 'get', '/reviews/mine')).reviews.length).toBe(1);

    await customer.goto(`/account/returns?orderId=${order.order_id}`);
    const requestModal = customer.getByRole('dialog', { name: 'Gửi yêu cầu Đổi / Trả hàng' });
    await requestModal.getByRole('checkbox').first().check();
    await requestModal.getByLabel('Lý do đổi / trả chi tiết').fill('E2E return: wrong size');
    await requestModal.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).click();
    await expect(requestModal).not.toBeVisible();
    const returns = await api(customer, 'get', '/returns');
    const ret = returns.data.find((r) => r.order_id === order.order_id);
    expect(ret).toBeTruthy();

    await admin.goto('/admin/returns');
    await admin.getByRole('row').filter({ hasText: ret.return_code }).getByRole('button', { name: 'Xem & xử lý' }).click();
    await admin.getByRole('button', { name: 'Duyệt yêu cầu', exact: true }).click();
    await admin.getByRole('button', { name: 'Xác nhận kho đã nhận hàng', exact: true }).click();
    await admin.getByRole('button', { name: 'Xác nhận kết quả kiểm định', exact: true }).click();
    await admin.getByRole('button', { name: 'Hoàn tiền & Hoàn tất', exact: true }).click();
    const confirm = admin.getByRole('dialog').last();
    await confirm.getByRole('button', { name: 'Xác nhận thực hiện' }).click();

    await expect.poll(async () => (await api(customer, 'get', `/returns/${ret.return_id}`)).status).toBe('RESOLVED');
    const refund = (await pool.query('SELECT amount FROM refunds WHERE return_id=$1', [ret.return_id])).rows[0];
    expect(refund.amount).toBe('720000.00');
    inv = (await pool.query('SELECT quantity_on_hand,quantity_reserved FROM inventory WHERE variant_id=$1', [sku.variantId])).rows[0];
    expect(inv).toEqual({ quantity_on_hand: 40, quantity_reserved: 0 });

    await admin.goto('/admin/reports');
    await expect(admin.getByRole('heading', { name: 'Trung tâm Báo cáo & Thống kê' })).toBeVisible();
  } finally {
    await adminContext.close();
    await customerContext.close();
  }
});

test('Customer self-cancels PENDING order via UI and releases reserved inventory in PostgreSQL', async ({ page }) => {
  await login(page, 'customer1');
  const detail = await api(page, 'get', '/products/ao-thun-cotton-supima-lucid');
  const activeVariant = detail.variants.find((v) => Number(v.quantityAvailable ?? v.availableQuantity ?? 0) >= 2);
  expect(activeVariant).toBeTruthy();

  const beforeInv = (await pool.query('SELECT quantity_on_hand,quantity_reserved FROM inventory WHERE variant_id=$1', [activeVariant.variantId])).rows[0];
  const cart = await api(page, 'get', '/cart');
  for (const it of cart.items || []) {
    await api(page, 'delete', `/cart/items/${it.cartItemId}`);
  }
  await api(page, 'post', '/cart/items', { variantId: activeVariant.variantId, quantity: 1 });

  await page.goto('/checkout');
  const created = page.waitForResponse((r) => r.url().endsWith('/api/v1/orders') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Xác nhận đặt hàng COD', exact: true }).click();
  const order = await (await created).json();

  await page.goto(`/account/orders/${order.order_id}`);
  await page.getByRole('button', { name: 'Hủy đơn hàng', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận hủy đơn hàng' });
  await dialog.getByLabel('Lý do hủy đơn').fill('Khách đổi ý qua E2E');
  await dialog.getByRole('button', { name: 'Xác nhận hủy đơn', exact: true }).click();
  await expect(dialog).not.toBeVisible();

  await expect.poll(async () => (await api(page, 'get', `/orders/${order.order_id}`)).status).toBe('CANCELLED');
  const afterInv = (await pool.query('SELECT quantity_on_hand,quantity_reserved FROM inventory WHERE variant_id=$1', [activeVariant.variantId])).rows[0];
  expect(afterInv).toEqual(beforeInv);
});

test('Admin uploads multiple decoded images, changes primary/order and persists gallery after reload', async ({ page }) => {
  await login(page, 'admin');
  const stamp = Date.now();
  const categories = await api(page, 'get', '/admin/categories');
  const brands = await api(page, 'get', '/admin/brands');
  const product = await api(page, 'post', '/admin/products', {
    name: `E2E Gallery ${stamp}`,
    slug: `e2e-gallery-${stamp}`,
    categoryId: categories.data[0].categoryId,
    brandId: brands.data[0].brandId,
    gender: 'UNISEX',
  }, 201);

  await page.goto('/admin/variants');
  await page.getByLabel('Chọn sản phẩm').selectOption(String(product.productId));
  const pngA = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'white' } }).png().toBuffer();
  const pngB = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'black' } }).png().toBuffer();
  await expect(page.getByLabel('Tải ảnh sản phẩm')).toBeVisible();
  await page.getByLabel('Tải ảnh sản phẩm').setInputFiles([
    { name: 'e2e-a.png', mimeType: 'image/png', buffer: pngA },
    { name: 'e2e-b.png', mimeType: 'image/png', buffer: pngB },
  ]);

  await expect(page.getByRole('button', { name: 'Ảnh chính', exact: true })).toHaveCount(1);
  const choices = page.getByRole('button', { name: 'Đặt ảnh chính', exact: true });
  await expect(choices.last()).toBeVisible();
  await choices.last().click();
  await expect(page.getByRole('button', { name: 'Ảnh chính', exact: true })).toHaveCount(1);

  const up = page.getByRole('button', { name: /Chuyển ảnh .* lên/ }).last();
  await up.click();

  await page.reload();
  await page.getByLabel('Chọn sản phẩm').selectOption(String(product.productId));
  await expect(page.getByRole('button', { name: 'Ảnh chính', exact: true })).toHaveCount(1);
  const dbImgs = (await pool.query('SELECT image_id, is_primary, sort_order FROM product_images WHERE product_id=$1 ORDER BY sort_order ASC, image_id ASC', [product.productId])).rows;
  expect(dbImgs).toHaveLength(2);
  expect(dbImgs.filter((i) => i.is_primary)).toHaveLength(1);
});

test('Admin creates and edits promotion via UI and navigates multi-page pagination cleanly', async ({ page }) => {
  await login(page, 'admin');
  const stamp = Date.now();
  const baseName = `E2E UI Promo ${stamp}`;
  const editedName = `${baseName} Edited`;

  await page.goto('/admin/promotions');
  await page.getByRole('button', { name: 'Tạo chương trình KM', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên chương trình').fill(baseName);
  await dialog.getByLabel('Loại khuyến mãi').selectOption('FREE_SHIPPING');
  await dialog.getByRole('button', { name: 'Lưu chương trình', exact: true }).click();
  await expect(dialog).not.toBeVisible();

  await page.getByLabel('Tìm chương trình').fill(baseName);
  const row = page.getByRole('row').filter({ hasText: baseName });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên chương trình').fill(editedName);
  await dialog.getByRole('button', { name: 'Lưu chương trình', exact: true }).click();
  await expect(dialog).not.toBeVisible();

  await page.reload();
  await page.getByLabel('Tìm chương trình').fill(editedName);
  await expect(page.getByRole('row').filter({ hasText: editedName })).toBeVisible();

  // Seed enough draft promotions so pagination has >= 2 pages and verify UI page navigation
  const startAt = new Date().toISOString();
  const endAt = new Date(Date.now() + 86400000).toISOString();
  for (let i = 0; i < 21; i++) {
    await api(page, 'post', '/admin/promotions', {
      name: `E2E Page Promo ${stamp}-${i}`,
      type: 'FREE_SHIPPING',
      discountType: 'FREE_SHIP',
      discountValue: '30000',
      startAt,
      endAt,
      status: 'DRAFT',
    }, 201);
  }
  await page.goto('/admin/promotions');
  await expect(page.getByRole('button', { name: 'Sau' })).toBeEnabled();
  const page1FirstRow = await page.locator('tbody tr').first().innerText();
  await page.getByRole('button', { name: 'Sau' }).click();
  await expect.poll(async () => page.locator('tbody tr').first().innerText()).not.toBe(page1FirstRow);
  await page.getByRole('button', { name: 'Trước' }).click();
  await expect.poll(async () => page.locator('tbody tr').first().innerText()).toBe(page1FirstRow);
});
