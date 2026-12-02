import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { checkDatabaseHealth } from './config/db.js';
import { createApiV1Router } from './routes/index.js';
import { errorMiddleware, notFoundMiddleware } from './middlewares/error.middleware.js';

export function createApp({ dbHealthCheck = checkDatabaseHealth } = {}) {
  const app = express();

  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        const err = new Error('Origin không nằm trong danh sách cho phép.');
        err.statusCode = 403;
        err.code = 'CORS_NOT_ALLOWED';
        return callback(err);
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  // Phục vụ ảnh upload cục bộ ở môi trường dev
  app.use('/uploads', express.static(env.storage.uploadDir));

  app.use('/api/v1', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  app.use('/api/v1', createApiV1Router({ dbHealthCheck }));

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
