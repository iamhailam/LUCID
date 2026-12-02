import { Router } from 'express';
import { authenticate, requireRoles } from '../../middlewares/auth.middleware.js';
import { parsePagination } from '../../utils/pagination.js';
import * as reportsService from './reports.service.js';

export function createReportsRouter() {
  const router = Router();

  router.get(
    '/admin/dashboard',
    authenticate,
    requireRoles('ADMIN', 'WAREHOUSE_STAFF', 'ORDER_STAFF', 'PROMOTION_STAFF'),
    async (req, res) => {
      res.status(200).json(await reportsService.getDashboardOverview(req.user.roles));
    }
  );

  router.get('/admin/reports/revenue', authenticate, requireRoles('ADMIN'), async (req, res) => {
    res.status(200).json(
      await reportsService.getRevenueReport({
        granularity: req.query.granularity === 'month' ? 'month' : 'day',
        from: req.query.from || null,
        to: req.query.to || null,
      })
    );
  });

  router.get('/admin/reports/profit', authenticate, requireRoles('ADMIN'), async (req, res) => {
    res.status(200).json(
      await reportsService.getProfitReport({
        from: req.query.from || null,
        to: req.query.to || null,
      })
    );
  });

  router.get(
    '/admin/reports/best-sellers',
    authenticate,
    requireRoles('ADMIN', 'ORDER_STAFF'),
    async (req, res) => {
      res.status(200).json(await reportsService.getBestSellersReport({ limit: req.query.limit }));
    }
  );

  router.get(
    '/admin/reports/inventory',
    authenticate,
    requireRoles('ADMIN', 'WAREHOUSE_STAFF'),
    async (_req, res) => {
      res.status(200).json(await reportsService.getInventoryReport());
    }
  );

  router.get('/admin/reports/customers', authenticate, requireRoles('ADMIN'), async (req, res) => {
    res.status(200).json(await reportsService.getCustomersReport(parsePagination(req.query)));
  });

  router.get(
    '/admin/reports/promotions',
    authenticate,
    requireRoles('ADMIN', 'PROMOTION_STAFF'),
    async (_req, res) => {
      res.status(200).json(await reportsService.getPromotionsReport());
    }
  );

  router.get(
    '/admin/reports/order-status',
    authenticate,
    requireRoles('ADMIN', 'ORDER_STAFF', 'WAREHOUSE_STAFF'),
    async (req, res) => {
      res.status(200).json(
        await reportsService.getOrderStatusReport({
          from: req.query.from || null,
          to: req.query.to || null,
        })
      );
    }
  );

  return router;
}
