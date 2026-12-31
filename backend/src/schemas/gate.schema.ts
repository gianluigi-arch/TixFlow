import { z } from 'zod';

const isoDateField = z
  .string()
  .datetime({ offset: true, message: 'Datetime must be valid ISO-8601' })
  .or(z.string().datetime({ message: 'Datetime must be valid ISO-8601' }))
  .transform((v) => new Date(v));

export const createScannerCodeSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid event ID format'),
  }),
  body: z.object({
    label: z.string().trim().max(100, 'Label maksimal 100 karakter').optional(),
    startsAt: isoDateField.optional(),
    expiresAt: isoDateField.optional(),
    maxDevices: z.coerce.number().int().min(1).max(200).default(20),
    revokePrevious: z.boolean().default(false),
  }),
});

export const updateScannerCodeSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid event ID format'),
    codeId: z.string().uuid('Invalid scanner code ID format'),
  }),
  body: z.object({
    label: z.string().trim().max(100).nullable().optional(),
    startsAt: isoDateField.optional(),
    expiresAt: isoDateField.optional(),
    maxDevices: z.coerce.number().int().min(1).max(200).optional(),
  }),
});

export const scannerCodeParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid event ID format'),
    codeId: z.string().uuid('Invalid scanner code ID format'),
  }),
});

export const scannerSessionParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid event ID format'),
    sessionId: z.string().uuid('Invalid scanner session ID format'),
  }),
});

export const redeemGateCodeSchema = z.object({
  body: z.object({
    code: z
      .string()
      .trim()
      .min(6, 'Kode akses tidak valid')
      .max(32, 'Kode akses tidak valid'),
    staffName: z
      .string()
      .trim()
      .min(2, 'Nama petugas minimal 2 karakter')
      .max(80, 'Nama petugas maksimal 80 karakter'),
  }),
});
