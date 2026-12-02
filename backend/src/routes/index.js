import { Router } from 'express';
import { createHealthRouter } from './health.routes.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import { createCatalogRouter } from '../modules/catalog/catalog.routes.js';

export function createApiV1Router({ dbHealthCheck }) {
  const router = Router();
  router.use(createHealthRouter({ dbHealthCheck }));
  router.use('/auth', createAuthRouter());
  router.use(createUsersRouter());
  router.use(createCatalogRouter());
  return router;
}
