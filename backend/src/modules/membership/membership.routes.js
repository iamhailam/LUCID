import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middlewares/auth.middleware.js';
import { validate, bigIntIdSchema } from '../../middlewares/validate.middleware.js';
import { parsePagination } from '../../utils/pagination.js';
import * as service from './membership.service.js';

const money = z.union([z.string().regex(/^\d{1,13}(\.\d{1,2})?$/), z.number().finite().nonnegative().max(9999999999999.99)]).transform(String);
const policy = z.object({ tiers: z.array(z.object({
  tierId: z.union([z.enum(['1','2','3','4']),z.number().int().min(1).max(4)]).transform(String),
  minimumSpend: money,
  cartSkuLimit: z.number().int().min(30).max(60),
  orderValueLimit: money.refine((v) => Number(v)>=30000000 && Number(v)<=70000000),
}).strict()).length(4) }).strict();

export function createMembershipRouter() {
  const router = Router();
  router.get('/membership/tiers', async (_req,res) => res.json({ data: await service.listTiers() }));
  router.get('/membership/me',authenticate,requireRoles('CUSTOMER'),async (req,res) => res.json(await service.getMembership(req.user.userId)));
  router.get('/admin/membership/tiers',authenticate,requireRoles('ADMIN'),async (_req,res) => res.json({ data: await service.listTiers() }));
  router.put('/admin/membership/tiers',authenticate,requireRoles('ADMIN'),validate({ body: policy }),async (req,res) => res.json(await service.updateTiers(req.user.userId,req.validatedBody.tiers)));
  router.get('/admin/membership/customers',authenticate,requireRoles('ADMIN'),validate({ query: z.object({ search:z.string().max(120).optional(),tier:z.enum(['','MEMBER','SILVER','GOLD','DIAMOND']).optional(),page:z.string().optional(),limit:z.string().optional() }) }),async (req,res) => res.json(await service.listMembershipCustomers({ ...req.validatedQuery,...parsePagination(req.query) })));
  router.get('/admin/membership/statistics',authenticate,requireRoles('ADMIN'),async (_req,res) => res.json(await service.membershipStatistics()));
  router.get('/admin/membership/customers/:userId/history',authenticate,requireRoles('ADMIN'),validate({ params: z.object({ userId: bigIntIdSchema }) }),async (req,res) => res.json(await service.getMembership(req.validatedParams.userId)));
  return router;
}
