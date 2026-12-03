import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { login, api } from './helpers.js';

test('public storefront routes, search, filters and sort use real API',async({page})=>{
  await page.goto('/products?search=ao+thun');
  await expect(page.locator('article').first()).toBeVisible();
  const cards=page.locator('article');expect(await cards.count()).toBeGreaterThan(0);
  await page.goto('/products?gender=MEN&sort=price_asc');await expect(page.locator('article').first()).toBeVisible();
  for(const path of ['/','/brands','/flash-sale','/login','/register']){await page.goto(path);await expect(page.locator('h1').first()).toBeVisible();}
});

for(const role of ['customer1','admin','warehouse','orders','promo'])test(`five-role UI login/session recovery/API and UI denial: ${role}`,async({page})=>{
  await login(page,role);
  await page.goto(role==='customer1'?'/account':'/admin');
  await expect(page).not.toHaveURL(/\/login/);
  let refreshes=0;page.on('request',r=>{if(r.url().endsWith('/auth/refresh'))refreshes++;});
  await page.context().clearCookies({name:'lucid_access_token'});
  await page.reload();
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
  await expect.poll(async()=> (await api(page,'get','/auth/session')).authenticated).toBe(true);
  expect(refreshes).toBe(1);
  const denied=role==='admin'?null:role==='customer1'?'/admin':'/admin/staff';
  if(denied){await page.goto(denied);await expect(page.getByRole('heading',{name:'Bạn không có quyền truy cập'})).toBeVisible();}
  if(role!=='admin')await api(page,'get','/admin/users',undefined,403);
  if(role==='customer1')await api(page,'get','/admin/orders',undefined,403);
  await api(page,'post','/auth/logout',{});await page.goto(role==='customer1'?'/account':'/admin');await expect(page).toHaveURL(/\/login/);
});

test('invalid refresh does not loop and returns to login',async({page})=>{
  await login(page,'customer1');let refreshes=0;page.on('request',r=>{if(r.url().endsWith('/auth/refresh'))refreshes++;});
  const c=(await page.context().cookies()).find(c=>c.name==='lucid_refresh_token');
  await page.context().addCookies([{...c,value:'invalid'}]);await page.context().clearCookies({name:'lucid_access_token'});
  await page.goto('/account');await expect(page).toHaveURL(/\/login/);expect(refreshes).toBe(1);
});

for(const width of [375,768,1024,1440])test(`responsive and accessibility ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const path of ['/','/products','/brands','/flash-sale','/login','/register']){
    await page.goto(path);await expect(page.locator('h1').first()).toBeVisible();
    if(path==='/products')await expect(page.locator('article').first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path).toBe(true);
  }
  await login(page,'admin');
  for(const path of ['/admin','/admin/products','/admin/variants','/admin/categories','/admin/brands','/admin/suppliers','/admin/promotions','/admin/stock-receipts','/admin/stock-issues','/admin/stock-checks','/admin/orders','/admin/returns','/admin/reports']){
    await page.goto(path);await expect(page.locator('h1').first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path).toBe(true);
  }
  await page.goto('/admin/categories');await page.getByRole('button',{name:'Thêm mới',exact:true}).click();
  const modal=page.getByRole('dialog');await expect(modal).toBeVisible();
  expect(await modal.evaluate(d=>d.contains(document.activeElement))).toBe(true);
  for(let i=0;i<12;i++){await page.keyboard.press(i%2?'Shift+Tab':'Tab');expect(await modal.evaluate(d=>d.contains(document.activeElement))).toBe(true);}
  const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(axe.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
  await page.screenshot({path:info.outputPath(`modal-${width}.png`)});
  await page.keyboard.press('Escape');await expect(modal).not.toBeVisible();await expect(page.getByRole('button',{name:'Thêm mới',exact:true})).toBeFocused();
  expect(errors).toEqual([]);
});

test('Admin edits category brand supplier and SKU price, persisted after reload',async({page})=>{
  await login(page,'admin');const stamp=Date.now();
  for(const [route,nameLabel,extra] of [['categories','Tên danh mục',{Slug:`e2e-category-${stamp}`}],['brands','Tên thương hiệu',{Slug:`e2e-brand-${stamp}`,'Mô tả':'E2E description'}],['suppliers','Tên nhà cung cấp',{'Điện thoại':'0901234567',Email:'e2e@lucid.test','Địa chỉ':'Test address'}]]){
    const name=`E2E ${route} ${stamp}`;
    await page.goto(`/admin/${route}`);await page.getByRole('button',{name:'Thêm mới',exact:true}).click();let modal=page.getByRole('dialog');await modal.getByLabel(nameLabel).fill(name);
    for(const [label,value] of Object.entries(extra))await modal.getByLabel(label).fill(value);
    await modal.getByRole('button',{name:'Lưu thông tin'}).click();await expect(modal).not.toBeVisible();
    const row=page.getByRole('row').filter({hasText:name});await row.getByRole('button',{name:'Chỉnh sửa'}).click();modal=page.getByRole('dialog');await modal.getByLabel(nameLabel).fill(name+' edited');await modal.getByRole('button',{name:'Lưu thông tin'}).click();await expect(modal).not.toBeVisible();
    await page.reload();await expect(page.getByRole('row').filter({hasText:name+' edited'})).toBeVisible();
  }
  const baseProd=await api(page,'get','/products/ao-thun-cotton-supima-lucid');
  await page.goto('/admin/variants');
  await page.getByLabel(/Tìm nhanh sản phẩm/).fill('Áo Thun Cotton Supima');
  await expect.poll(async()=>page.getByLabel('Chọn sản phẩm').locator(`option[value="${baseProd.productId}"]`).count()).toBe(1);
  await page.getByLabel('Chọn sản phẩm').selectOption(String(baseProd.productId));
  await page.getByRole('button',{name:'Sửa giá',exact:true}).first().click();const modal=page.getByRole('dialog');await modal.getByLabel('Giá bán (VND)').fill('790000');await modal.getByRole('button',{name:'Lưu giá bán'}).click();await expect(modal).not.toBeVisible();
  await page.reload();
  await page.getByLabel(/Tìm nhanh sản phẩm/).fill('Áo Thun Cotton Supima');
  await expect.poll(async()=>page.getByLabel('Chọn sản phẩm').locator(`option[value="${baseProd.productId}"]`).count()).toBe(1);
  await page.getByLabel('Chọn sản phẩm').selectOption(String(baseProd.productId));
  await expect(page.getByText('790.000',{exact:false}).first()).toBeVisible();
});
