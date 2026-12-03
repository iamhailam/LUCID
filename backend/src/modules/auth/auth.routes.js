import rateLimit from 'express-rate-limit';
import { requireCookieCsrf } from '../../middlewares/csrf.middleware.js';
import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middlewares/validate.middleware.js';
import {
  authenticate,
  authRateLimiter,
  createLoginAccountRateLimiter,
  optionalAuthenticate,
} from '../../middlewares/auth.middleware.js';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from '../../utils/jwt.js';
import * as authService from './auth.service.js';

const registerSchema = z
  .object({
    email: z.string().email('Email không hợp lệ.').max(255),
    password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự.').max(128),
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(150),
    phone: z.string().trim().max(20).optional().nullable(),
  })
  .strict(); // Từ chối mọi field lạ như role/roles

const loginSchema = z.object({
  email: z.string().email('Email không hợp lệ.'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự.').max(128),
});

export function createAuthRouter({ refreshLimit = 60, loginAccountLimit } = {}) {
  const refreshLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: refreshLimit, standardHeaders: true, legacyHeaders: false, message: { code: 'TOO_MANY_REQUESTS', message: 'Bạn yêu cầu khôi phục phiên quá nhiều lần. Vui lòng thử lại sau.' } });
  const loginAccountLimiter = createLoginAccountRateLimiter(
    loginAccountLimit !== undefined ? { limit: loginAccountLimit } : {}
  );
  const router = Router();

  router.get('/session', optionalAuthenticate, (req, res) => {
    res.status(200).json({
      authenticated: Boolean(req.user),
      user: req.user || null,
    });
  });

  router.post('/register', authRateLimiter, validate({ body: registerSchema }), async (req, res) => {
    const { user, tokens } = await authService.registerCustomer(req.validatedBody);
    const csrfToken = setAuthCookies(res, tokens);
    res.status(201).json({ ...user, csrfToken, accessToken: tokens.accessToken });
  });

  router.post('/login', authRateLimiter, loginAccountLimiter, validate({ body: loginSchema }), async (req, res) => {
    const { user, tokens } = await authService.loginUser(req.validatedBody);
    const csrfToken = setAuthCookies(res, tokens);
    res.status(200).json({ ...user, csrfToken, accessToken: tokens.accessToken });
  });

  router.post('/refresh', refreshLimiter, (req, res, next) => req.cookies?.[REFRESH_COOKIE] ? requireCookieCsrf(req, res, next) : next(), async (req, res) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
    const { user, tokens } = await authService.refreshSession(refreshToken);
    const csrfToken = setAuthCookies(res, tokens);
    res.status(200).json({ ...user, csrfToken, accessToken: tokens.accessToken });
  });

  router.post('/logout', authenticate, async (req, res) => {
    if (req.body?.allDevices) {
      await authService.revokeAllSessions(req.user.userId);
    }
    clearAuthCookies(res);
    res.status(200).json({ message: 'Đăng xuất thành công.' });
  });

  router.post(
    '/change-password',
    authenticate,
    validate({ body: changePasswordSchema }),
    async (req, res) => {
      const { user, tokens } = await authService.changePassword({
        userId: req.user.userId,
        ...req.validatedBody,
      });
      const csrfToken = setAuthCookies(res, tokens);
      res.status(200).json({ ...user, csrfToken, accessToken: tokens.accessToken });
    }
  );

  return router;
}
