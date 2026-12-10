import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';
import { env } from '../config/env.js';

const workers = 5;
const requests = 50;
const cookieHeaders = {};
const cases = [
  { path: '/products?limit=24', check: (body) => body.data?.length === 24 },
  { path: '/products?search=ao+thun&limit=24', check: (body) => body.data?.length === 24 },
  { path: '/products/perf-product-1', check: (body) => body.variants?.length === 2 },
  { path: '/cart', role: 'customer', check: (body) => body.items?.length === 2 },
  { path: '/checkout/preview', role: 'customer', body: {}, check: (body) => Number(body.totalAmount) > 0 },
  { path: '/orders', role: 'customer', check: (body) => body.data?.length > 0 },
  { path: '/membership/tiers', check: (body) => body.data?.length === 4 },
  { path: '/membership/me', role: 'customer', check: (body) => Boolean(body.tier?.code) },
  { path: '/admin/membership/customers?limit=20', role: 'admin', check: (body) => body.data?.length === 20 },
  { path: '/admin/membership/statistics', role: 'admin', check: (body) => body.data?.length === 4 },
  { path: '/admin/reports/revenue', role: 'admin', check: (body) => Object.keys(body).length > 0 },
  { path: '/admin/reports/inventory', role: 'admin', check: (body) => Object.keys(body).length > 0 },
];

function percentile(sorted, fraction) {
  return sorted[Math.ceil(sorted.length * fraction) - 1];
}

async function run(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new Error('A local HTTP or authenticated HTTPS endpoint is required.');
  }
  const api = (route, options) => fetch(new URL(`/api/v1${route}`, url), {
    redirect: 'error', signal: AbortSignal.timeout(10000), ...options,
  });
  for (const [role, account] of [['customer', 'customer001'], ['admin', 'admin']]) {
    const password = process.env[`LUCID_PERF_${role.toUpperCase()}_PASSWORD`] ||
      process.env.LUCID_PERF_PASSWORD || process.env.SEED_DEMO_PASSWORD;
    assert(password, `Missing benchmark password for ${role}.`);
    const response = await api('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${account}@perf.lucid.test`, password }),
    });
    assert.equal(response.status, 200, `Login failed for ${role}.`);
    const { csrfToken } = await response.json();
    cookieHeaders[role] = {
      Cookie: response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; '),
      'X-CSRF-Token': csrfToken,
    };
  }

  const results = [];
  let errors = 0;
  for (const scenario of cases) {
    const headers = { ...cookieHeaders[scenario.role], 'Cache-Control': 'no-cache' };
    const body = scenario.body !== undefined ? JSON.stringify(scenario.body) : undefined;
    if (body) headers['Content-Type'] = 'application/json';
    const request = () => api(scenario.path, { method: body ? 'POST' : 'GET', headers, body });
    for (let i = 0; i < 3; i++) {
      const warmup = await request();
      assert.equal(warmup.status, 200, `${scenario.path} warm-up failed`);
      assert(scenario.check(await warmup.json()), `${scenario.path} returned unexpected payload`);
    }
    const times = [];
    const statuses = {};
    const start = performance.now();
    await Promise.all(Array.from({ length: workers }, async () => {
      for (let i = 0; i < requests / workers; i++) {
        const began = performance.now();
        let status;
        try {
          const response = await request();
          const bytes = await response.arrayBuffer();
          status = response.status;
          if (status === 200 && !scenario.check(JSON.parse(Buffer.from(bytes).toString('utf8')))) status = 'invalid_payload';
        } catch {
          status = 'network_or_parse_error';
        }
        times.push(performance.now() - began);
        statuses[status] = (statuses[status] || 0) + 1;
      }
    }));
    times.sort((a, b) => a - b);
    errors += requests - (statuses[200] || 0);
    const round = (value) => Number(value.toFixed(2));
    results.push({
      path: scenario.path, statuses, requestsPerSecond: round(requests * 1000 / (performance.now() - start)),
      p50: round(percentile(times, 0.5)), p95: round(percentile(times, 0.95)), p99: round(percentile(times, 0.99)),
    });
  }
  console.log(JSON.stringify({ origin: url.origin, workers, requests: cases.length * requests, errors, results }, null, 2));
  if (errors) process.exitCode = 1;
}

const remote = process.env.LUCID_PERF_ORIGIN;
if (remote) {
  await run(remote);
} else {
  const { createApp } = await import('../app.js');
  const { pool, closePool } = await import('../config/db.js');
  if (!env.isTest || env.db.database !== 'lucid_test_perf' ||
      !['localhost', '127.0.0.1', '::1'].includes(env.db.host)) {
    throw new Error('Set NODE_ENV=test and TEST_DB_NAME=lucid_test_perf for the local benchmark.');
  }
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    await run(`http://127.0.0.1:${server.address().port}`);
    console.log(JSON.stringify({ pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount } }));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await closePool();
  }
}
