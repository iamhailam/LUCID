import { env } from '../config/env.js';

export function createHealthController({ dbHealthCheck }) {
  return {
    getHealth(_req, res) {
      res.status(200).json({
        status: 'ok',
        service: 'lucid-api',
        timestamp: new Date().toISOString(),
      });
    },

    async getReady(_req, res) {
      try {
        const dbStatus = await dbHealthCheck();
        if (!dbStatus?.connected) {
          return res.status(503).json({
            code: 'DATABASE_UNAVAILABLE',
            message: 'Không thể xác nhận kết nối PostgreSQL.',
          });
        }
        const database = {
          status: 'connected',
          latencyMs: dbStatus.latencyMs,
        };
        if (!env.isProduction) {
          database.name = dbStatus.database;
        }
        return res.status(200).json({
          status: 'ready',
          service: 'lucid-api',
          database,
          timestamp: new Date().toISOString(),
        });
      } catch {
        return res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          message: 'Không thể kết nối tới cơ sở dữ liệu PostgreSQL.',
        });
      }
    },
  };
}
