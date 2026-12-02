import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import { checkDatabaseHealth } from './config/db.js';
import { createApiV1Router } from './routes/index.js';
import { errorMiddleware, notFoundMiddleware } from './middlewares/error.middleware.js';

export function createApp({ dbHealthCheck = checkDatabaseHealth } = {}) {
  const app = express();

  app.use(helmet());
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
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1', createApiV1Router({ dbHealthCheck }));

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
