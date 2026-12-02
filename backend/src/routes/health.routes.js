import { Router } from 'express';
import { createHealthController } from '../controllers/health.controller.js';

export function createHealthRouter({ dbHealthCheck }) {
  const router = Router();
  const controller = createHealthController({ dbHealthCheck });

  router.get('/health', controller.getHealth);
  router.get('/ready', controller.getReady);

  return router;
}
