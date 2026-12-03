import crypto from 'node:crypto';
import { CSRF_COOKIE } from '../utils/jwt.js';
import { AppError } from '../utils/errors.js';

export function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function requireCookieCsrf(req, _res, next) {
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.headers['x-csrf-token'];
  if (!timingSafeStringEqual(cookie, header)) {
    return next(AppError.forbidden('CSRF_TOKEN_INVALID', 'Mã xác thực CSRF không hợp lệ.'));
  }
  return next();
}
