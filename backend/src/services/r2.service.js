import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import crypto from 'node:crypto';
import { AppError } from '../utils/errors.js';
import { pool } from '../config/db.js';

const KEY = /^products\/[a-f0-9-]{36}\.(jpg|png|webp)$/;

export function getR2Config() {
  const account = process.env.R2_ACCOUNT_ID || '';
  const bucket = process.env.R2_BUCKET_NAME || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || '';
  let endpoint, publicBase;
  try {
    endpoint = new URL(process.env.R2_ENDPOINT || `https://${account}.r2.cloudflarestorage.com`);
    publicBase = new URL(process.env.R2_PUBLIC_BASE_URL || '');
    if (!/^[a-f0-9]{32}$/.test(account) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)
      || !accessKeyId || !secretAccessKey
      || endpoint.origin !== `https://${account}.r2.cloudflarestorage.com`
      || endpoint.pathname !== '/' || endpoint.search || endpoint.hash || endpoint.username || endpoint.password
      || publicBase.protocol !== 'https:' || publicBase.username || publicBase.password || publicBase.search || publicBase.hash) throw new Error();
  } catch {
    throw new AppError(500, 'STORAGE_NOT_CONFIGURED', 'Cấu hình Cloudflare R2 chưa hợp lệ hoặc chưa đầy đủ.');
  }
  return { bucket, endpoint: endpoint.origin, publicBase: publicBase.href.replace(/\/+$/, ''), accessKeyId, secretAccessKey };
}

export function r2Client(config) {
  return new S3Client({ region: 'auto', endpoint: config.endpoint,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    maxAttempts: 3, requestHandler: { connectionTimeout: 5000, requestTimeout: 15000 },
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' });
}

export function ownedR2Key(imageUrl, config = getR2Config()) {
  try {
    const base = new URL(`${config.publicBase}/`);
    const target = new URL(imageUrl);
    if (target.origin !== base.origin || target.search || target.hash || target.username || target.password
      || !target.pathname.startsWith(base.pathname)) return null;
    const key = target.pathname.slice(base.pathname.length);
    return KEY.test(key) ? key : null;
  } catch { return null; }
}

export async function uploadR2Image(buffer, detected) {
  const config = getR2Config();
  const key = `products/${crypto.randomUUID()}${detected.ext}`;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const url = `${config.publicBase}/${key}`;
  // Persist intent BEFORE object creation. Unattached uploads become cleanup candidates after a grace period.
  await pool.query('INSERT INTO storage_cleanup_jobs(image_url) VALUES ($1)', [url]);
  const client = r2Client(config);
  try {
    await client.send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: buffer,
      ContentType: detected.mime, CacheControl: 'public, max-age=31536000, immutable', Metadata: { sha256 } }));
    const head = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
    if (head.ContentLength !== buffer.length || head.Metadata?.sha256 !== sha256) throw new Error('R2 object verification failed');
    return { url, mime: detected.mime, objectKey: key, sha256, byteSize: buffer.length };
  } catch {
    try {
      await client.send(new DeleteObjectCommand({Bucket:config.bucket,Key:key}));
      await pool.query('UPDATE storage_cleanup_jobs SET completed_at=NOW() WHERE image_url=$1',[url]);
    } catch { /* Durable intent remains pending for the cleanup worker. */ }
    throw new AppError(502, 'STORAGE_UPLOAD_FAILED', 'Không thể tải ảnh lên hoặc xác minh ảnh trên Cloudflare R2.');
  } finally { client.destroy(); }
}

export async function deleteR2Image(imageUrl) {
  const config = getR2Config();
  const key = ownedR2Key(imageUrl, config);
  if (!key) return false;
  const client = r2Client(config);
  try { await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key })); return true; }
  finally { client.destroy(); }
}
