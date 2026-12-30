import { Role } from '@prisma/client';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import {
  cancelOrder,
  createOrder,
  createOrderSnapToken,
  getMyOrders,
  getOrderById,
  payOrder,
  syncOrderStatus,
} from '../controllers/order.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';
import { validateRequest } from '../middlewares/validate';
import {
  createOrderSchema,
  orderIdParamSchema,
  payOrderSchema,
} from '../schemas/order.schema';

const router = Router();

const orderCreateRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    status: 'error',
    message: 'Terlalu banyak permintaan pembuatan pesanan. Coba lagi beberapa menit lagi.',
  },
});

router.post(
  '/',
  orderCreateRateLimiter,
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  validateRequest(createOrderSchema),
  createOrder,
);

router.get(
  '/my',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  getMyOrders,
);

router.get(
  '/:id',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  validateRequest(orderIdParamSchema),
  getOrderById,
);

router.post(
  '/:id/snap-token',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  validateRequest(orderIdParamSchema),
  createOrderSnapToken,
);

router.post(
  '/:id/sync',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  validateRequest(orderIdParamSchema),
  syncOrderStatus,
);

router.post(
  '/:id/pay',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  validateRequest(payOrderSchema),
  payOrder,
);

router.post(
  '/:id/cancel',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  validateRequest(orderIdParamSchema),
  cancelOrder,
);

export default router;
