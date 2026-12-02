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

  // Local dev adapter (Cloudinary adapter hỗ trợ mở rộng khi cấu hình env ở T30)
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
