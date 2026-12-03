import { CSRF_COOKIE } from '../utils/jwt.js';
import { AppError } from '../utils/errors.js';

export function requireCookieCsrf(req, _res, next) {
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.headers['x-csrf-token'];
  if (!cookie || typeof header !== 'string' || cookie !== header) {
    return next(AppError.forbidden('CSRF_TOKEN_INVALID', 'Mã xác thực CSRF không hợp lệ.'));
  }
  return next();
}
