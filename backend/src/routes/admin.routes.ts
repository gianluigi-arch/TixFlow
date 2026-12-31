import { Role } from '@prisma/client';
import { Router } from 'express';
import {
  getAdminPaymentSummary,
  listAdminPayments,
  listOrganizers,
  resetOrganizerPassword,
  revokeOrganizerSessions,
  setOrganizerStatus,
} from '../controllers/admin.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';
import { validateRequest } from '../middlewares/validate';
import {
  listAdminPaymentsSchema,
  organizerIdParamSchema,
  paymentSummaryQuerySchema,
  resetOrganizerPasswordSchema,
  setOrganizerStatusSchema,
} from '../schemas/admin.schema';

const router = Router();

// Organizer Account Management (SUPER_ADMIN only)
router.get(
  '/organizers',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN),
  listOrganizers,
);
router.post(
  '/organizers/:id/reset-password',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN),
  validateRequest(resetOrganizerPasswordSchema),
  resetOrganizerPassword,
);
router.post(
  '/organizers/:id/revoke-sessions',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN),
  validateRequest(organizerIdParamSchema),
  revokeOrganizerSessions,
);
router.patch(
  '/organizers/:id/status',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN),
  validateRequest(setOrganizerStatusSchema),
  setOrganizerStatus,
);

// Payment & Reconciliation Monitor (SUPER_ADMIN full + PANITIA own events net-only)
router.get(
  '/payments',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(listAdminPaymentsSchema),
  listAdminPayments,
);
router.get(
  '/payments/summary',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(paymentSummaryQuerySchema),
  getAdminPaymentSummary,
);

export default router;
