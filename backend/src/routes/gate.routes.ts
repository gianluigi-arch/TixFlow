import { Router } from 'express';
import {
  getGateSession,
  logoutGateSession,
  redeemGateCode,
} from '../controllers/gate.controller';
import {
  authenticateScannerSession,
  gateRedeemRateLimiter,
} from '../middlewares/scannerAuth';
import { validateRequest } from '../middlewares/validate';
import { redeemGateCodeSchema } from '../schemas/gate.schema';

const router = Router();

router.post(
  '/redeem',
  gateRedeemRateLimiter,
  validateRequest(redeemGateCodeSchema),
  redeemGateCode,
);
router.get('/session', authenticateScannerSession, getGateSession);
router.post('/logout', logoutGateSession);

export default router;
