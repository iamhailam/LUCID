import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

// pg giữ mặc định BIGINT (OID 20) và NUMERIC (OID 1700) ở dạng string để tránh mất độ chính xác JS Number.
export const pool = new Pool({
  host: env.db.host,
  port: env.db.port,
  database: env.db.database,
  user: env.db.user,
  password: env.db.password,
  ssl: env.db.ssl,
  max: env.db.max,
  idleTimeoutMillis: env.db.idleTimeoutMillis,
  connectionTimeoutMillis: env.db.connectionTimeoutMillis,
});

pool.on('error', (err) => {
  console.error('[LUCID DB] Unexpected idle client error:', err.code || err.message);
});

export async function checkDatabaseHealth() {
  const startedAt = Date.now();
  const result = await pool.query('SELECT 1 AS ok, current_database() AS database');
  return {
    connected: result.rows[0]?.ok === 1,
    database: result.rows[0]?.database || env.db.database,
    latencyMs: Date.now() - startedAt,
  };
}

export async function closePool() {
  await pool.end();
}
