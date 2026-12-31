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
import { authenticate, authorizeRole } from '../middlewares/auth';
import { validateRequest } from '../middlewares/validate';
import {
  createEventSchema,
  createTierSchema,
  eventIdParamSchema,
  reassignManagerSchema,
} from '../schemas/event.schema';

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

export default router;
