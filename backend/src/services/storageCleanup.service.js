import { pool } from '../config/db.js';
import { removeLocalImageIfOwned } from './storage.service.js';

export async function queueStorageCleanup(client, url) {
  await client.query('INSERT INTO storage_cleanup_jobs(image_url) VALUES ($1) ON CONFLICT(image_url) DO UPDATE SET completed_at=NULL,attempts=0,last_attempt_at=NULL', [url]);
}

export async function runStorageCleanup({ limit = 50 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error('Invalid cleanup batch size');
  const client = await pool.connect();
  let completed = 0, failed = 0;
  try {
    await client.query('BEGIN');
    const jobs = await client.query("SELECT * FROM storage_cleanup_jobs WHERE completed_at IS NULL AND attempts<10 AND created_at < NOW() - INTERVAL '1 hour' ORDER BY last_attempt_at NULLS FIRST,cleanup_id LIMIT $1 FOR UPDATE SKIP LOCKED", [limit]);
    for (const job of jobs.rows) {
      // Never delete an object still in use by another gallery reference.
      const used = await client.query('SELECT 1 FROM product_images WHERE image_url=$1 LIMIT 1', [job.image_url]);
      if (used.rowCount) {
        await client.query('UPDATE storage_cleanup_jobs SET completed_at=NOW() WHERE cleanup_id=$1', [job.cleanup_id]);
        continue;
      }
      try {
        const removed = await removeLocalImageIfOwned(job.image_url);
        if (removed === false) throw new Error('Object does not belong to configured storage');
        await client.query('UPDATE storage_cleanup_jobs SET completed_at=NOW(), attempts=attempts+1,last_attempt_at=NOW() WHERE cleanup_id=$1', [job.cleanup_id]);
        completed++;
      } catch {
        await client.query('UPDATE storage_cleanup_jobs SET attempts=attempts+1,last_attempt_at=NOW() WHERE cleanup_id=$1', [job.cleanup_id]);
        failed++;
      }
    }
    await client.query('COMMIT');
    return { completed, failed };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
