import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

/** Kiểm tra magic bytes thực tế (không tin phần mở rộng hay header client gửi lên) */
function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }
  return null;
}

async function uploadToCloudinary(buffer, detected) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const folder = process.env.CLOUDINARY_FOLDER || 'lucid/products';

  if (!cloudName || !apiKey || !apiSecret) {
    throw new AppError(
      500,
      'STORAGE_NOT_CONFIGURED',
      'Thiếu biến môi trường Cloudinary cho chế độ STORAGE_DRIVER=cloudinary.'
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signaturePayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signaturePayload).digest('hex');

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: detected.mime }), `${crypto.randomUUID()}${detected.ext}`);
  form.append('folder', folder);
  form.append('timestamp', String(timestamp));
  form.append('api_key', apiKey);
  form.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.secure_url) {
    throw new AppError(502, 'STORAGE_UPLOAD_FAILED', 'Tải ảnh lên Cloudinary thất bại.');
  }
  return {
    url: payload.secure_url,
    mime: detected.mime,
  };
}

export async function saveProductImage(file) {
  if (!file || !file.buffer) {
    throw AppError.badRequest('FILE_REQUIRED', 'Vui lòng chọn tệp hình ảnh.');
  }
  if (file.size > env.storage.maxSizeBytes) {
    throw AppError.badRequest('FILE_TOO_LARGE', 'Kích thước ảnh vượt quá giới hạn 5 MB.');
  }
  const detected = detectImageType(file.buffer);
  if (!detected) {
    throw AppError.badRequest(
      'INVALID_IMAGE_TYPE',
      'Chỉ chấp nhận định dạng ảnh hợp lệ JPEG, PNG hoặc WebP.'
    );
  }

  if (env.storage.driver === 'cloudinary') {
    return uploadToCloudinary(file.buffer, detected);
  }

  await fs.mkdir(env.storage.uploadDir, { recursive: true });
  const filename = `${crypto.randomUUID()}${detected.ext}`;
  const fullPath = path.join(env.storage.uploadDir, filename);
  await fs.writeFile(fullPath, file.buffer);
  return {
    url: `/uploads/${filename}`,
    mime: detected.mime,
  };
}

export async function removeLocalImageIfOwned(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  const base = path.basename(imageUrl);
  const fullPath = path.join(env.storage.uploadDir, base);
  await fs.unlink(fullPath).catch(() => {});
}
