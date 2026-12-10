import fs from 'node:fs/promises';
import { randomInt } from 'node:crypto';

export async function seedPerformance(client, { adminHash, customerHash }) {
  const fixture = await fs.readFile(new URL('../../../database/seed/performance.sql', import.meta.url), 'utf8');
  // Seed IDs remain monotonic. A different token version also invalidates any
  // historical session from a previous restore or fixture run.
  const tokenVersion = randomInt(1_000_000, 2_000_000_000);
  await client.query(`INSERT INTO users (email, password_hash, full_name, token_version)
    VALUES ('admin@perf.lucid.test', $1, 'Quản trị thử nghiệm', $2)`, [adminHash, tokenVersion]);
  await client.query(`INSERT INTO users (email, password_hash, full_name, status, token_version)
    SELECT 'customer' || lpad(n::text, 3, '0') || '@perf.lucid.test',
           CASE WHEN n = 1 THEN $1 ELSE 'fixture-login-disabled' END,
           'Khách thử nghiệm ' || n, CASE WHEN n = 1 THEN 'ACTIVE' ELSE 'LOCKED' END, $2
    FROM generate_series(1, 125) n ORDER BY n`, [customerHash, tokenVersion]);
  await client.query(fixture);
}
