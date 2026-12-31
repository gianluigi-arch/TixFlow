import { Role } from '@prisma/client';
import { Router } from 'express';
import {
  bookTicket,
  getMyTickets,
} from '../controllers/ticket.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';
import { validateRequest } from '../middlewares/validate';
import { bookTicketSchema } from '../schemas/ticket.schema';

const router = Router();

router.post(
  '/book',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  validateRequest(bookTicketSchema),
  bookTicket,
);

router.get(
  '/my',
  authenticate,
  authorizeRole(Role.PARTICIPANT),
  getMyTickets,
);

export default router;
