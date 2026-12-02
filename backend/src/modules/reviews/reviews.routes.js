import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middlewares/auth.middleware.js';
import { bigIntIdSchema, validate } from '../../middlewares/validate.middleware.js';
import { parsePagination } from '../../utils/pagination.js';
import * as reviewsService from './reviews.service.js';

export function createReviewsRouter() {
  const router = Router();

  router.get('/reviews/mine', authenticate, requireRoles('CUSTOMER'), async (req, res) => {
    res.status(200).json(await reviewsService.listMyReviews(req.user.userId));
  });

  router.post(
    '/reviews',
    authenticate,
    requireRoles('CUSTOMER'),
    validate({
      body: z.object({
        orderItemId: bigIntIdSchema,
        rating: z.number().int().min(1).max(5),
        content: z.string().trim().max(2000).nullable().optional(),
      }),
    }),
    async (req, res) => {
      res.status(201).json(await reviewsService.createReview(req.user.userId, req.validatedBody));
    }
  );

  router.patch(
    '/reviews/:reviewId',
    authenticate,
    requireRoles('CUSTOMER'),
    validate({
      params: z.object({ reviewId: bigIntIdSchema }),
      body: z.object({
        rating: z.number().int().min(1).max(5).optional(),
        content: z.string().trim().max(2000).nullable().optional(),
      }),
    }),
    async (req, res) => {
      res.status(200).json(
        await reviewsService.updateReview(req.user.userId, req.validatedParams.reviewId, req.validatedBody)
      );
    }
  );

  // Admin moderation
  router.get('/admin/reviews', authenticate, requireRoles('ADMIN'), async (req, res) => {
    const pg = parsePagination(req.query);
    res.status(200).json(
      await reviewsService.listAdminReviews({
        status: req.query.status,
        rating: req.query.rating,
        productId: req.query.productId,
        ...pg,
      })
    );
  });

  router.patch(
    '/admin/reviews/:reviewId/status',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      params: z.object({ reviewId: bigIntIdSchema }),
      body: z.object({
        status: z.enum(['VISIBLE', 'HIDDEN']),
        hiddenReason: z.string().trim().max(500).nullable().optional(),
      }),
    }),
    async (req, res) => {
      res.status(200).json(
        await reviewsService.moderateReview(req.validatedParams.reviewId, req.user.userId, req.validatedBody)
      );
    }
  );

  return router;
}
