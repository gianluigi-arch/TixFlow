import { z } from 'zod';

export const paymentMethodValues = [
  'QRIS',
  'VA_BCA',
  'VA_MANDIRI',
  'VA_BNI',
  'GOPAY',
  'OVO',
] as const;

export const createOrderSchema = z.object({
  body: z.object({
    tierId: z.string().uuid('Invalid ticket tier ID format'),
    seatNumber: z
      .string()
      .trim()
      .min(2, 'Seat number is too short')
      .max(24, 'Seat number is too long')
      .regex(/^[A-Za-z0-9-]+$/, 'Invalid seat number format')
      .optional(),
    quantity: z.number().int().min(1).max(4).optional(),
  }),
});

export const orderIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid order ID format'),
  }),
});

export const payOrderSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid order ID format'),
  }),
  body: z.object({
    paymentMethod: z.enum(paymentMethodValues, {
      errorMap: () => ({ message: 'Metode pembayaran tidak valid' }),
    }),
  }),
});
