import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { handleMidtransWebhook } from '../controllers/webhook.controller';

const router = Router();

const webhookRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    status: 'error',
    message: 'Too many webhook requests',
  },
});

router.post('/midtrans', webhookRateLimiter, handleMidtransWebhook);

export default router;
