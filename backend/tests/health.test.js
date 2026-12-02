import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('T03 Health & Readiness API', () => {
  it('GET /api/v1/health trả về 200 ok', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('lucid-api');
    expect(res.body.timestamp).toBeTruthy();
  });

  it('GET /api/v1/ready trả về 200 khi PostgreSQL kết nối thành công', async () => {
    const app = createApp({
      dbHealthCheck: async () => ({ connected: true, database: 'lucid_test', latencyMs: 3 }),
    });
    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.database).toEqual({ status: 'connected', name: 'lucid_test', latencyMs: 3 });
  });

  it('GET /api/v1/ready trả về 503 an toàn (không lộ stack/secret) khi PostgreSQL lỗi', async () => {
    const app = createApp({
      dbHealthCheck: async () => {
        throw new Error('password authentication failed for user postgres');
      },
    });
    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(503);
    expect(res.body.code).toBe('DATABASE_UNAVAILABLE');
    expect(res.body.stack).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('password authentication');
  });

  it('Trả về 404 chuẩn ErrorResponse cho route không tồn tại', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});
