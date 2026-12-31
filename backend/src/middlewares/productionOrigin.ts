import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/appError';

export function isGateAllowedPath(rawUrl: string): boolean {
  const pathname = rawUrl.split('?')[0] ?? '';
  if (
    !pathname ||
    pathname.includes('..') ||
    pathname.includes('//') ||
    pathname.includes('\\') ||
    /%2e|%2f|%5c/i.test(pathname)
  ) {
    return false;
  }
  return pathname === '/api/tickets/checkin' || pathname.startsWith('/api/gate/');
}

/** CORS alone does not stop cookie-authenticated writes from untrusted origins. */
export function productionOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (env.NODE_ENV === 'production' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('Origin');
    const isMainOrigin = origin === env.CORS_ORIGIN;
    const isScopedGateOrigin =
      Boolean(env.GATE_ORIGIN) &&
      origin === env.GATE_ORIGIN &&
      isGateAllowedPath(req.originalUrl || req.path);

    if (!isMainOrigin && !isScopedGateOrigin) {
      next(new AppError(403, 'Origin tidak diizinkan.'));
      return;
    }
  }
  next();
}
