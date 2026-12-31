import { prisma } from '../config/prisma';
import { Role } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/appError';
import { AUTH_COOKIE_NAME, AuthPayload, verifyAuthToken } from '../utils/jwt';

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.[AUTH_COOKIE_NAME];

  if (typeof token !== 'string' || token.length === 0) {
    next(new AppError(401, 'Authentication required'));
    return;
  }

  let payload: AuthPayload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    next(new AppError(401, 'Invalid or expired authentication token'));
    return;
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, name: true, email: true, role: true, sessionVersion: true, isActive: true },
    });
    if (
      !user ||
      user.isActive === false ||
      user.sessionVersion !== payload.sessionVersion ||
      user.role !== payload.role
    ) {
      next(new AppError(401, 'Session revoked. Please sign in again.'));
      return;
    }
    req.user = {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      sessionVersion: user.sessionVersion,
    };
    next();
  } catch (err) {
    // Database failures must not fall back to trusting JWT claims.
    next(err);
  }
}

export function authorizeRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'Forbidden: insufficient permissions'));
      return;
    }

    next();
  };
}
