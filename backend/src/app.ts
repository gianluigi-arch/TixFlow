import { isGateAllowedPath, productionOrigin } from './middlewares/productionOrigin';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Application } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { swaggerSpec } from './docs/swagger';
import { checkinTicket } from './controllers/ticket.controller';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import {
  authenticateCheckinActor,
  checkinActorRateLimiter,
  preAuthCheckinRateLimiter,
} from './middlewares/scannerAuth';
import { validateRequest } from './middlewares/validate';
import adminRoutes from './routes/admin.routes';
import authRoutes from './routes/auth.routes';
import eventRoutes from './routes/event.routes';
import gateRoutes from './routes/gate.routes';
import orderRoutes from './routes/order.routes';
import ticketRoutes from './routes/ticket.routes';
import webhookRoutes from './routes/webhook.routes';
import { checkinTicketSchema } from './schemas/ticket.schema';

export function createApp(): Application {
  const app = express();
  app.set(
    'trust proxy',
    env.TRUST_PROXY_HOPS ?? (env.TRUST_PROXY_CIDRS.length > 0 ? env.TRUST_PROXY_CIDRS : false),
  );

  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin');
      const isAllowed =
        !origin ||
        origin === env.CORS_ORIGIN ||
        (Boolean(env.GATE_ORIGIN) &&
          origin === env.GATE_ORIGIN &&
          isGateAllowedPath(req.originalUrl || req.path));
      callback(null, { origin: isAllowed, credentials: true });
    }),
  );

  // Serve Swagger UI before strict Helmet CSP so inline UI assets load cleanly
  app.get('/api/docs.json', (_req, res) => {
    res.json(swaggerSpec);
  });
  app.use(
    '/api/docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, { explorer: true }),
  );

  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Server-to-server payment provider webhooks have no browser Origin header;
  // mount before productionOrigin and authenticate via provider cryptographic signature.
  app.use('/api/webhooks', webhookRoutes);

  // Venue-safe check-in: mounted outside IP-based globalRateLimiter so 20+ gate staff
  // sharing one venue Wi-Fi/NAT IP are rate-limited per device/user instead of per IP.
  app.post(
    '/api/tickets/checkin',
    productionOrigin,
    preAuthCheckinRateLimiter,
    authenticateCheckinActor,
    checkinActorRateLimiter,
    validateRequest(checkinTicketSchema),
    checkinTicket,
  );

  const globalRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: {
      status: 'error',
      message: 'Too many requests, please try again later',
    },
  });
  app.use('/api', globalRateLimiter, productionOrigin);

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'tixflow-backend',
    });
  });

  app.use('/api/admin', adminRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/gate', gateRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/tickets', ticketRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
