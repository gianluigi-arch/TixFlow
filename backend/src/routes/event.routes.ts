import { Role } from '@prisma/client';
import { Router } from 'express';
import {
  createEvent,
  createTier,
  getEventById,
  getEventSeats,
  listEvents,
  listManagedEvents,
  reassignEventManager,
} from '../controllers/event.controller';
import {
  createEventScannerCode,
  listEventScannerCodes,
  revokeEventScannerCode,
  revokeEventScannerSession,
  updateEventScannerCode,
} from '../controllers/gate.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';
import { validateRequest } from '../middlewares/validate';
import {
  createEventSchema,
  createTierSchema,
  eventIdParamSchema,
  reassignManagerSchema,
} from '../schemas/event.schema';
import {
  createScannerCodeSchema,
  scannerCodeParamSchema,
  scannerSessionParamSchema,
  updateScannerCodeSchema,
} from '../schemas/gate.schema';

const router = Router();

router.get('/', listEvents);
router.get('/managed', authenticate, authorizeRole(Role.SUPER_ADMIN, Role.PANITIA), listManagedEvents);
router.get('/:id/seats', validateRequest(eventIdParamSchema), getEventSeats);
router.get('/:id', validateRequest(eventIdParamSchema), getEventById);
router.post(
  '/',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN),
  validateRequest(createEventSchema),
  createEvent,
);
router.patch(
  '/:id/manager',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN),
  validateRequest(reassignManagerSchema),
  reassignEventManager,
);
router.post(
  '/:id/tiers',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(createTierSchema),
  createTier,
);
router.get(
  '/:id/scanner-codes',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(eventIdParamSchema),
  listEventScannerCodes,
);
router.post(
  '/:id/scanner-codes',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(createScannerCodeSchema),
  createEventScannerCode,
);
router.patch(
  '/:id/scanner-codes/:codeId',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(updateScannerCodeSchema),
  updateEventScannerCode,
);
router.post(
  '/:id/scanner-codes/:codeId/revoke',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(scannerCodeParamSchema),
  revokeEventScannerCode,
);
router.post(
  '/:id/scanner-sessions/:sessionId/revoke',
  authenticate,
  authorizeRole(Role.SUPER_ADMIN, Role.PANITIA),
  validateRequest(scannerSessionParamSchema),
  revokeEventScannerSession,
);

export default router;
