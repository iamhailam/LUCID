import fs from 'node:fs/promises';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrate.js';
import { runSeed } from '../src/db/seed.js';

const app=createApp(); let token; let productId;
beforeAll(async () => {
  await runMigrations({target:'test'}); await runSeed({target:'test'});
  const r=await request(app).post('/api/v1/auth/login').send({email:'admin@lucid.local',password:process.env.SEED_DEMO_PASSWORD});
  expect(r.status).toBe(200);token=r.body.accessToken;
  productId=(await pool.query('SELECT product_id FROM products ORDER BY product_id LIMIT 1')).rows[0].product_id;
});
describe('T33 calendar dates and range validation',()=> {
  it.each(['revenue','profit','order-status','best-sellers','inventory','customers','promotions'])('%s rejects invalid or reversed dates before SQL',async report=> {
    for(const query of ['from=2026-99-99','from=2026-02-29','from=2024-02-30','from=2026-12','from=invalid','from=2026-12-31&to=2026-12-01','to=0000-01-01']){
      const r=await request(app).get(`/api/v1/admin/reports/${report}?${query}`).set('Authorization',`Bearer ${token}`);
      expect(r.status,query).toBe(400);expect(r.body.code).toBe('VALIDATION_ERROR');
    }
  });
  it.each(['revenue','profit','order-status'])('%s accepts leap day and equal date bounds', async report=> {
    for(const range of ['from=2024-02-29&to=2024-02-29','from=2026-01-01&to=2026-12-31']) {
      expect((await request(app).get(`/api/v1/admin/reports/${report}?${range}`).set('Authorization',`Bearer ${token}`)).status).toBe(200);
    }
  });
  it('enforces auth/RBAC (401/403) before report date validation and validates /admin/orders calendar dates', async () => {
    const unauth = await request(app).get('/api/v1/admin/reports/revenue?from=2026-99-99');
    expect(unauth.status).toBe(401);
    const custLogin = await request(app).post('/api/v1/auth/login').send({ email: 'customer1@lucid.local', password: process.env.SEED_DEMO_PASSWORD });
    const forbidden = await request(app).get('/api/v1/admin/reports/revenue?from=2026-99-99').set('Authorization', `Bearer ${custLogin.body.accessToken}`);
    expect(forbidden.status).toBe(403);
    for (const q of ['from=2026-99-99', 'from=2026-02-29', 'from=2026-12-31&to=2026-12-01']) {
      const ordBad = await request(app).get(`/api/v1/admin/orders?${q}`).set('Authorization', `Bearer ${token}`);
      expect(ordBad.status, q).toBe(400);
      expect(ordBad.body.code).toBe('VALIDATION_ERROR');
    }
  });
});
describe('T33 decoded uploads',()=>{
  const upload=buffer=>request(app).post(`/api/v1/admin/products/${productId}/images`).set('Authorization',`Bearer ${token}`).attach('file',buffer,'test.png');
  it('rejects empty, truncated, fake, oversize and excessive pixel/dimension files without persisting anything',async()=>{
    const before=(await pool.query('SELECT COUNT(*)::int AS n FROM product_images')).rows[0].n;
    const files=await fs.readdir(env.storage.uploadDir);
    const huge=await sharp({create:{width:4100,height:4100,channels:3,background:'white'}}).png().toBuffer();
    const wide=await sharp({create:{width:9000,height:1,channels:3,background:'white'}}).png().toBuffer();
    const truncated=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13]);
    for(const buffer of [Buffer.alloc(0),truncated,Buffer.from('fake image file'),Buffer.alloc(5*1024*1024+1),huge,wide]) {
      expect((await upload(buffer)).status).toBe(400);
    }
    expect((await pool.query('SELECT COUNT(*)::int AS n FROM product_images')).rows[0].n).toBe(before);
    expect(await fs.readdir(env.storage.uploadDir)).toEqual(files);
  });
  it.each(['png','jpeg','webp'])('stores and serves a decodable %s, then removes it',async format=>{
    const buffer=await sharp({create:{width:8,height:8,channels:3,background:'white'}})[format]().toBuffer();
    const r=await upload(buffer);expect(r.status).toBe(201);
    const image=await request(app).get(r.body.imageUrl);expect(image.status).toBe(200);
    expect((await sharp(image.body).metadata()).width).toBe(8);
    expect((await request(app).delete(`/api/v1/admin/images/${r.body.imageId}`).set('Authorization',`Bearer ${token}`)).status).toBe(204);
  });
});
