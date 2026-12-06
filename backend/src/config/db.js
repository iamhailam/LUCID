import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { env } from './env.js';

const { Pool } = pg;

// pg giữ mặc định BIGINT (OID 20) và NUMERIC (OID 1700) ở dạng string để tránh mất độ chính xác JS Number.
const poolConfig = env.db.connectionString
  ? {
      connectionString: env.db.connectionString,
      ssl: env.db.ssl,
      max: env.db.max,
      idleTimeoutMillis: env.db.idleTimeoutMillis,
      connectionTimeoutMillis: env.db.connectionTimeoutMillis,
    }
  : {
      host: env.db.host,
      port: env.db.port,
      database: env.db.database,
      user: env.db.user,
      password: env.db.password,
      ssl: env.db.ssl,
      max: env.db.max,
      idleTimeoutMillis: env.db.idleTimeoutMillis,
      connectionTimeoutMillis: env.db.connectionTimeoutMillis,
    };

export const pool = new Pool(poolConfig);

if (process.env.VERCEL) {
  attachDatabasePool(pool);
}

pool.on('error', (err) => {
  console.error('[LUCID DB] Unexpected idle client error:', err.code || err.message);
});

/**
 * Một transaction duy nhất dùng cùng 1 pg.PoolClient.
 * Tự động thiết lập biến cục bộ phiên (SET LOCAL qua set_config) để trigger audit/history
 * biết chính xác actor_id và reason mà không cần Service ghi trùng.
 */
export async function withTransaction(callback, { actorId, reason } = {}) {
  const client = await pool.connect();
  let destroyErr = null;
  try {
    await client.query('BEGIN');
    if (actorId != null) {
      await client.query("SELECT set_config('lucid.actor_id', $1, true)", [String(actorId)]);
    }
    if (reason != null) {
      await client.query("SELECT set_config('lucid.status_reason', $1, true)", [String(reason)]);
    }
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      // M-03: Destroy dirty connection instead of returning it to pool
      destroyErr = rollbackErr;
    }
    throw err;
  } finally {
    client.release(destroyErr || undefined);
  }
}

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
