import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { getR2Config, r2Client } from '../services/r2.service.js';
import { runStorageCleanup } from '../services/storageCleanup.service.js';
import { pool } from '../config/db.js';

// Configuration/read access check does not create objects or enable a public bucket.
export async function checkR2Access() {
  const config=getR2Config(), client=r2Client(config);
  try { await client.send(new HeadBucketCommand({Bucket:config.bucket})); return {bucketAccessible:true}; }
  finally { client.destroy(); }
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const action=process.argv[2] || 'status';
    if(action==='status') console.log(JSON.stringify(await checkR2Access()));
    else if(action==='cleanup' && process.argv.includes('--execute')) console.log(JSON.stringify(await runStorageCleanup()));
    else if(action==='cleanup') {
      const result=await pool.query("SELECT COUNT(*) FILTER(WHERE attempts<10)::int AS pending,COUNT(*) FILTER(WHERE attempts>=10)::int AS exhausted FROM storage_cleanup_jobs WHERE completed_at IS NULL AND created_at<NOW()-INTERVAL '1 hour'");
      console.log(JSON.stringify({dryRun:true,...result.rows[0]}));
    } else throw new Error('Invalid action');
  } catch { console.error('Storage operation failed. Verify backend configuration and access; credentials are omitted.');process.exitCode=1; }
  finally { await pool.end(); }
}
