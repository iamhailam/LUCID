import { Router } from 'express';
import { createHealthRouter } from './health.routes.js';

export function createApiV1Router({ dbHealthCheck }) {
  const router = Router();
  router.use(createHealthRouter({ dbHealthCheck }));
  return router;
}
