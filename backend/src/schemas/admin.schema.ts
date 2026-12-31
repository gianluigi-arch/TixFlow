import { OrderStatus, PaymentMethod } from '@prisma/client';
import { z } from 'zod';

export const organizerIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid organizer user ID format'),
  }),
});

export const resetOrganizerPasswordSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid organizer user ID format'),
  }),
  body: z.object({
    newPassword: z
      .string()
      .min(8, 'Password baru minimal 8 karakter')
      .max(128, 'Password baru maksimal 128 karakter'),
  }),
});

export const setOrganizerStatusSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid organizer user ID format'),
  }),
  body: z.object({
    isActive: z.boolean(),
  }),
});

export const PAYMENT_CHANNELS = [
  PaymentMethod.QRIS,
  PaymentMethod.VA_BCA,
  PaymentMethod.VA_MANDIRI,
  PaymentMethod.VA_BNI,
  PaymentMethod.GOPAY,
  PaymentMethod.OVO,
  'FREE',
  'OTHER',
] as const;

export type PaymentChannel = (typeof PAYMENT_CHANNELS)[number];

export const listAdminPaymentsSchema = z.object({
  query: z.object({
    eventId: z.string().uuid('Invalid eventId format').optional(),
    status: z.nativeEnum(OrderStatus).optional(),
    paymentMethod: z.enum(PAYMENT_CHANNELS).optional(),
    needsReconciliation: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const paymentSummaryQuerySchema = z.object({
  query: z.object({
    eventId: z.string().uuid('Invalid eventId format').optional(),
  }),
});
