import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { login, api } from './helpers.js';

test('customer membership, cart and order queue display the PostgreSQL policy at mobile and desktop widths', async ({ page }) => {
  await login(page, 'customer1');
  const membership = await api(page, 'get', '/membership/me');
  await page.goto('/account/membership');
  await expect(page.getByRole('heading', { name: `Hạng ${membership.tier.name}`, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lịch sử thay đổi hạng' })).toBeVisible();
  await expect(page.locator('progress')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole('heading', { name: `Hạng ${membership.tier.name}`, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('membership-mobile.png'), fullPage: true });
  await page.goto('/cart');
  await expect(page.getByRole('heading', { name: `Hạng ${membership.tier.name}`, exact: true })).toBeVisible();
  await page.goto('/account/orders');
  await expect(page.getByText(`Đang có ${membership.pendingCount}/${membership.tier.pendingOrderLimit} đơn hàng chờ xác nhận.`)).toBeVisible();
});

test('admin can inspect policy, filter customers and open membership history', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/admin/membership');
  await expect(page.getByRole('heading', { name: 'Chính sách hạng' })).toBeVisible();
  await expect(page.getByLabel('Giới hạn SKU')).toHaveCount(4);
  await page.getByLabel('Hạng thành viên', { exact: true }).selectOption('MEMBER');
  await page.getByLabel('Tìm khách hàng', { exact: true }).fill('customer1@lucid.local');
  await expect(page.getByRole('button', { name: 'Xem lịch sử', exact: true })).toHaveCount(1);
  await expect(page.getByRole('cell', { name: 'customer1@lucid.local', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Xem lịch sử', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByText(/Khởi tạo/)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('membership-admin.png'), fullPage: true });
});
