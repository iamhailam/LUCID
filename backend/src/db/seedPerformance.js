import fs from 'node:fs/promises';
import pg from 'pg';
import { getMigrationDbConfig, runMigrations } from './migrate.js';
import { quoteIdentifier } from './safety.js';
import { seedPerformance } from './performanceFixture.js';
import { hashPassword } from '../utils/password.js';

const database = 'lucid_test_perf';
if (process.env.NODE_ENV === 'production' || process.env.VERCEL ||
    !process.argv.includes('--reset-local-perf')) {
  throw new Error('Run npm run db:reset:perf -- --reset-local-perf for the dedicated local benchmark database.');
}
process.env.TEST_DB_NAME = database;
const config = getMigrationDbConfig('test');
const loopback = ['localhost', '127.0.0.1', '::1'];
if (!loopback.includes(config.host)) throw new Error('A loopback test database host is required.');

const password = process.env.LUCID_PERF_PASSWORD || process.env.SEED_DEMO_PASSWORD;
const hash = await hashPassword(password);
const grants = await fs.readFile(new URL('../../../database/permissions/001_db_roles_and_grants.sql', import.meta.url), 'utf8');
const admin = new pg.Client({ ...config, database: 'postgres' });
await admin.connect();
try {
  const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [database]);
  if (!existing.rowCount) await admin.query(`CREATE DATABASE ${quoteIdentifier(database)} TEMPLATE template0`);
} finally {
  await admin.end();
}

await runMigrations({ target: 'test' });
const db = new pg.Client(config);
await db.connect();
try {
  const identity = (await db.query('SELECT current_database() AS db, host(inet_server_addr()) AS address')).rows[0];
  if (identity.db !== database || !loopback.includes(identity.address)) throw new Error('Benchmark database mismatch.');

  await db.query('BEGIN');
  await db.query("SELECT pg_advisory_xact_lock(hashtext('lucid_perf_seed'))");
  await db.query("SET LOCAL lock_timeout = '5s'");
  await db.query(grants);
  const tables = (await db.query(`SELECT tablename FROM pg_tables
    WHERE schemaname='public' AND tablename <> 'schema_migrations' ORDER BY tablename`)).rows
    .map(({ tablename }) => ({ name: tablename, sql: `public.${quoteIdentifier(tablename)}` }));
  await db.query(`TRUNCATE TABLE ${tables.map(({ sql }) => sql).join(', ')} CONTINUE IDENTITY RESTRICT`);
  await seedPerformance(db, { adminHash: hash, customerHash: hash });

  const counts = {};
  for (const { name, sql } of tables) {
    counts[name] = (await db.query(`SELECT count(*)::int AS count FROM ${sql}`)).rows[0].count;
  }
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (total < 4900 || total > 5100) throw new Error(`Unexpected fixture size: ${total} rows.`);
  await db.query('COMMIT');
  await db.query('ANALYZE');
  console.log(JSON.stringify({ database, tables: tables.length, total, counts }, null, 2));
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
} finally {
  await db.end();
}
