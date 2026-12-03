import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authenticate, requireRoles } from '../../middlewares/auth.middleware.js';
import { bigIntIdSchema, moneyInputSchema, validate } from '../../middlewares/validate.middleware.js';
import { parsePagination } from '../../utils/pagination.js';
import * as catalogService from './catalog.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.storage.maxSizeBytes },
});

const STAFF_READ_ROLES = ['ADMIN', 'WAREHOUSE_STAFF', 'ORDER_STAFF', 'PROMOTION_STAFF'];

const optionalPositiveBigInt = z
  .union([z.string().regex(/^\d+$/), z.literal('')])
  .optional()
  .transform((v) => (v ? v : undefined));

const optionalPriceQuery = z
  .union([z.string().regex(/^\d+(\.\d+)?$/), z.literal('')])
  .optional()
  .transform((v) => (v ? Number(v) : undefined));

function setPublicCache(res, { browserMaxAge = 15, cdnMaxAge = 30, swr = 120 } = {}) {
  res.set('Cache-Control', `public, max-age=${browserMaxAge}, stale-while-revalidate=${swr}`);
  res.set('Netlify-CDN-Cache-Control', `public, max-age=${cdnMaxAge}, stale-while-revalidate=${swr * 2}`);
}

export function createCatalogRouter() {
  const router = Router();

  // ==================== PUBLIC CATALOG ====================
  router.get('/categories', async (_req, res) => {
    setPublicCache(res, { browserMaxAge: 60, cdnMaxAge: 180, swr: 600 });
    res.status(200).json({ data: await catalogService.listPublicCategories() });
  });

  router.get('/brands', async (_req, res) => {
    setPublicCache(res, { browserMaxAge: 60, cdnMaxAge: 180, swr: 600 });
    res.status(200).json({ data: await catalogService.listPublicBrands() });
  });

  router.get(
    '/products',
    validate({
      query: z.object({
        search: z.string().max(120).optional(),
        category: z.string().max(140).optional(),
        brand: z.string().max(140).optional(),
        gender: z.enum(['MEN', 'WOMEN', 'UNISEX', '']).optional(),
        colorId: optionalPositiveBigInt,
        sizeId: optionalPositiveBigInt,
        minPrice: optionalPriceQuery,
        maxPrice: optionalPriceQuery,
        sort: z.enum(['newest', 'price_asc', 'price_desc', '']).optional(),
        page: z.string().optional(),
        limit: z.string().optional(),
      }),
    }),
    async (req, res) => {
      const q = req.validatedQuery;
      const pg = parsePagination(req.query, { defaultLimit: 12 });
      const result = await catalogService.listPublicProducts({
        search: q.search,
        category: q.category,
        brand: q.brand,
        gender: q.gender || undefined,
        colorId: q.colorId,
        sizeId: q.sizeId,
        minPrice: q.minPrice,
        maxPrice: q.maxPrice,
        sort: q.sort || undefined,
        ...pg,
      });
      setPublicCache(res, { browserMaxAge: 15, cdnMaxAge: 30, swr: 120 });
      res.status(200).json(result);
    }
  );

  router.get('/products/:slug', async (req, res) => {
    const product = await catalogService.getPublicProductBySlug(req.params.slug);
    setPublicCache(res, { browserMaxAge: 15, cdnMaxAge: 30, swr: 120 });
    res.status(200).json(product);
  });

  router.get('/flash-sales', async (_req, res) => {
    setPublicCache(res, { browserMaxAge: 15, cdnMaxAge: 30, swr: 120 });
    res.status(200).json({ data: await catalogService.listActiveFlashSales() });
  });

  router.get('/colors', async (_req, res) => {
    setPublicCache(res, { browserMaxAge: 60, cdnMaxAge: 300, swr: 600 });
    res.status(200).json({ data: await catalogService.listColors() });
  });

  router.get('/sizes', async (_req, res) => {
    setPublicCache(res, { browserMaxAge: 60, cdnMaxAge: 300, swr: 600 });
    res.status(200).json({ data: await catalogService.listSizes() });
  });

  // ==================== ADMIN CATALOG ====================
  router.get('/admin/categories', authenticate, requireRoles(...STAFF_READ_ROLES), async (_req, res) => {
    res.status(200).json({ data: await catalogService.listAdminCategories() });
  });

  router.post(
    '/admin/categories',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      body: z.object({
        name: z.string().trim().min(2).max(120),
        slug: z.string().trim().min(2).max(140),
        parentId: bigIntIdSchema.nullable().optional(),
        sortOrder: z.number().int().optional(),
      }),
    }),
    async (req, res) => {
      res.status(201).json(await catalogService.createCategory(req.validatedBody));
    }
  );

  router.patch(
    '/admin/categories/:categoryId',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      params: z.object({ categoryId: bigIntIdSchema }),
      body: z.object({
        name: z.string().trim().min(2).max(120).optional(),
        slug: z.string().trim().min(2).max(140).optional(),
        parentId: bigIntIdSchema.nullable().optional(),
        status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
        sortOrder: z.number().int().optional(),
      }),
    }),
    async (req, res) => {
      res.status(200).json(await catalogService.updateCategory(req.validatedParams.categoryId, req.validatedBody));
    }
  );

  router.get('/admin/brands', authenticate, requireRoles(...STAFF_READ_ROLES), async (_req, res) => {
    res.status(200).json({ data: await catalogService.listAdminBrands() });
  });

  router.post(
    '/admin/brands',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      body: z.object({
        name: z.string().trim().min(2).max(120),
        slug: z.string().trim().min(2).max(140),
        description: z.string().nullable().optional(),
      }),
    }),
    async (req, res) => {
      res.status(201).json(await catalogService.createBrand(req.validatedBody));
    }
  );

  router.patch(
    '/admin/brands/:brandId',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      params: z.object({ brandId: bigIntIdSchema }),
      body: z.object({
        name: z.string().trim().min(2).max(120).optional(),
        slug: z.string().trim().min(2).max(140).optional(),
        description: z.string().nullable().optional(),
        status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
      }),
    }),
    async (req, res) => {
      res.status(200).json(await catalogService.updateBrand(req.validatedParams.brandId, req.validatedBody));
    }
  );

  router.get('/admin/colors', authenticate, requireRoles(...STAFF_READ_ROLES), async (_req, res) => {
    res.status(200).json({ data: await catalogService.listColors() });
  });

  router.post(
    '/admin/colors',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      body: z.object({
        name: z.string().trim().min(1).max(60),
        hexCode: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
      }),
    }),
    async (req, res) => {
      res.status(201).json(await catalogService.createColor(req.validatedBody));
    }
  );

  router.get('/admin/sizes', authenticate, requireRoles(...STAFF_READ_ROLES), async (_req, res) => {
    res.status(200).json({ data: await catalogService.listSizes() });
  });

  router.post(
    '/admin/sizes',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      body: z.object({
        sizeCode: z.string().trim().min(1).max(20),
        sizeType: z.enum(['CLOTHING', 'SHOE', 'ONE_SIZE']),
        sortOrder: z.number().int().optional(),
      }),
    }),
    async (req, res) => {
      res.status(201).json(await catalogService.createSize(req.validatedBody));
    }
  );

  router.get('/admin/products', authenticate, requireRoles(...STAFF_READ_ROLES), async (req, res) => {
    const pg = parsePagination(req.query);
    res.status(200).json(
      await catalogService.listAdminProducts({
        search: req.query.search,
        status: req.query.status,
        ...pg,
      })
    );
  });

  router.post(
    '/admin/products',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      body: z.object({
        categoryId: bigIntIdSchema,
        brandId: bigIntIdSchema,
        name: z.string().trim().min(2).max(200),
        slug: z.string().trim().min(2).max(220),
        description: z.string().nullable().optional(),
        gender: z.enum(['MEN', 'WOMEN', 'UNISEX']).default('UNISEX'),
        status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
      }),
    }),
    async (req, res) => {
      res.status(201).json(await catalogService.createProduct(req.validatedBody));
    }
  );

  router.get(
    '/admin/products/:productId',
    authenticate,
    requireRoles(...STAFF_READ_ROLES),
    validate({ params: z.object({ productId: bigIntIdSchema }) }),
    async (req, res) => {
      const includeCost = req.user.roles.some((r) => ['ADMIN', 'WAREHOUSE_STAFF'].includes(r));
      res.status(200).json(
        await catalogService.getAdminProductDetail(req.validatedParams.productId, { includeCost })
      );
    }
  );

  router.patch(
    '/admin/products/:productId',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      params: z.object({ productId: bigIntIdSchema }),
      body: z.object({
        categoryId: bigIntIdSchema.optional(),
        brandId: bigIntIdSchema.optional(),
        name: z.string().trim().min(2).max(200).optional(),
        slug: z.string().trim().min(2).max(220).optional(),
        description: z.string().nullable().optional(),
        gender: z.enum(['MEN', 'WOMEN', 'UNISEX']).optional(),
        status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
      }),
    }),
    async (req, res) => {
      res.status(200).json(await catalogService.updateProduct(req.validatedParams.productId, req.validatedBody));
    }
  );

  router.post(
    '/admin/products/:productId/variants',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      params: z.object({ productId: bigIntIdSchema }),
      body: z.object({
        colorId: bigIntIdSchema,
        sizeId: bigIntIdSchema,
        sku: z.string().trim().min(2).max(64),
        sellingPrice: moneyInputSchema,
        lowStockThreshold: z.number().int().min(0).optional(),
      }),
    }),
    async (req, res) => {
      res.status(201).json(
        await catalogService.createVariant(req.validatedParams.productId, req.validatedBody)
      );
    }
  );

  router.patch(
    '/admin/variants/:variantId',
    authenticate,
    requireRoles('ADMIN'),
    validate({
      params: z.object({ variantId: bigIntIdSchema }),
      body: z.object({
        sellingPrice: moneyInputSchema.optional(),
        status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
      }),
    }),
    async (req, res) => {
      res.status(200).json(await catalogService.updateVariant(req.validatedParams.variantId, req.validatedBody));
    }
  );

  router.post(
    '/admin/products/:productId/images',
    authenticate,
    requireRoles('ADMIN'),
    upload.single('file'),
    validate({ params: z.object({ productId: bigIntIdSchema }) }),
    async (req, res) => {
      const created = await catalogService.uploadProductImage(req.validatedParams.productId, req.file, {
        variantId: req.body?.variantId || null,
        altText: req.body?.altText || null,
        sortOrder: Number.parseInt(req.body?.sortOrder || '0', 10) || 0,
        isPrimary: req.body?.isPrimary === 'true' || req.body?.isPrimary === true,
      });
      res.status(201).json(created);
    }
  );

  router.patch('/admin/products/:productId/images', authenticate, requireRoles('ADMIN'), validate({
    params: z.object({productId:bigIntIdSchema}),
    body: z.object({imageIds:z.array(bigIntIdSchema).min(1).max(100),primaryImageId:bigIntIdSchema}).strict(),
  }), async(req,res)=>{res.status(200).json(await catalogService.updateProductImages(req.validatedParams.productId,req.validatedBody));});

  router.delete(
    '/admin/images/:imageId',
    authenticate,
    requireRoles('ADMIN'),
    validate({ params: z.object({ imageId: bigIntIdSchema }) }),
    async (req, res) => {
      await catalogService.deleteProductImage(req.validatedParams.imageId);
      res.status(204).send();
    }
  );

  return router;
}
