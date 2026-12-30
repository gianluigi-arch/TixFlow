import { z } from 'zod';

export const bookTicketSchema = z.object({
  body: z.object({
    tierId: z.string().uuid('Invalid ticket tier ID format'),
    seatNumber: z
      .string()
      .trim()
      .min(2, 'Seat number is too short')
      .max(24, 'Seat number is too long')
      .regex(/^[A-Za-z0-9-]+$/, 'Invalid seat number format')
      .optional(),
  }),
});

export const checkinTicketSchema = z.object({
  body: z.object({
    ticketCode: z.string().uuid('Invalid ticket code format'),
  }),
});
