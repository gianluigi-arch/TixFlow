import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/appError';

/** CORS alone does not stop cookie-authenticated writes from untrusted origins. */
export function productionOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (env.NODE_ENV === 'production' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('Origin') !== env.CORS_ORIGIN) {
    next(new AppError(403, 'Origin tidak diizinkan.'));
    return;
  }
  next();
}
