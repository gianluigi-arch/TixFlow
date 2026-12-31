import { Role } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';
import {
  AUTH_COOKIE_NAME,
  getClearScannerCookieOptions,
  SCANNER_COOKIE_NAME,
  verifyAuthToken,
} from '../utils/jwt';
import { hashOpaqueToken } from '../utils/scannerCode';

export type CheckinActor =
  | {
      type: 'SUPER_ADMIN' | 'PANITIA';
      userId: string;
      actorName: string;
    }
  | {
      type: 'SCANNER';
      sessionId: string;
      eventId: string;
      actorName: string;
      startsAt: Date;
      expiresAt: Date;
      event: {
        id: string;
        title: string;
        eventDate: Date;
        location: string;
      };
    };

declare global {
  namespace Express {
    interface Request {
      checkinActor?: CheckinActor;
    }
  }
}

export const gateRedeemRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  // Only count invalid/revoked code attempts (401) toward IP brute-force lockout so
  // legitimate early arrival (403) or maxDevices (409) never locks out shared venue Wi-Fi.
  requestWasSuccessful: (_req, res) => res.statusCode !== 401,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    status: 'error',
    message: 'Terlalu banyak percobaan kode akses gagal. Coba lagi dalam 15 menit.',
  },
});

export const preAuthCheckinRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  // Only count unauthenticated/forbidden (401/403) hits per IP to prevent DB-flood DoS
  // without penalizing legitimate authenticated scans (200/400/404/409) on shared venue Wi-Fi.
  requestWasSuccessful: (_req, res) => res.statusCode !== 401 && res.statusCode !== 403,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    status: 'error',
    message: 'Terlalu banyak percobaan autentikasi scanner gagal dari jaringan ini.',
  },
});

export const checkinActorRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  keyGenerator: (req) => {
    const actor = req.checkinActor;
    if (actor?.type === 'SCANNER') return `scanner:${actor.sessionId}`;
    if (actor) return `user:${actor.userId}`;
    return req.ip || 'unknown';
  },
  message: {
    status: 'error',
    message: 'Batas scan sementara untuk perangkat ini tercapai. Tunggu sebentar.',
  },
});

async function resolveActiveScannerSession(
  req: Request,
  res: Response,
): Promise<Extract<CheckinActor, { type: 'SCANNER' }>> {
  const rawToken = req.cookies?.[SCANNER_COOKIE_NAME];
  if (typeof rawToken !== 'string' || rawToken.length < 32) {
    throw new AppError(401, 'Sesi scanner gerbang tidak ditemukan. Masukkan kode akses Anda.');
  }

  const tokenHash = hashOpaqueToken(rawToken);
  const session = await prisma.scannerSession.findUnique({
    where: { tokenHash },
    include: {
      accessCode: {
        select: {
          id: true,
          startsAt: true,
          expiresAt: true,
          revokedAt: true,
        },
      },
      event: {
        select: {
          id: true,
          title: true,
          eventDate: true,
          location: true,
        },
      },
    },
  });

  if (!session) {
    res.clearCookie(SCANNER_COOKIE_NAME, getClearScannerCookieOptions());
    throw new AppError(401, 'Sesi scanner tidak valid. Silakan masukkan kode akses kembali.');
  }

  if (session.revokedAt || session.accessCode.revokedAt) {
    res.clearCookie(SCANNER_COOKIE_NAME, getClearScannerCookieOptions());
    throw new AppError(401, 'Akses scanner perangkat Anda telah dicabut.');
  }

  const now = new Date();
  if (now < session.accessCode.startsAt) {
    throw new AppError(401, 'Masa aktif kode akses scanner belum dimulai.');
  }

  if (now > session.accessCode.expiresAt) {
    res.clearCookie(SCANNER_COOKIE_NAME, getClearScannerCookieOptions());
    throw new AppError(401, 'Masa berlaku kode akses scanner telah berakhir.');
  }

  return {
    type: 'SCANNER',
    sessionId: session.id,
    eventId: session.eventId,
    actorName: session.staffName,
    startsAt: session.accessCode.startsAt,
    expiresAt: session.accessCode.expiresAt,
    event: session.event,
  };
}

export async function authenticateScannerSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    req.checkinActor = await resolveActiveScannerSession(req, res);
    next();
  } catch (err) {
    next(err);
  }
}

export async function authenticateCheckinActor(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actorHint = req.header('x-tixflow-actor')?.trim().toLowerCase();

    // Explicit scanner header from /gate guarantees scanner cookie is used even when
    // staff also have a PARTICIPANT or PANITIA auth cookie in the same browser.
    if (actorHint === 'scanner') {
      req.checkinActor = await resolveActiveScannerSession(req, res);
      next();
      return;
    }

    const authToken = req.cookies?.[AUTH_COOKIE_NAME];
    const hasScannerCookie =
      typeof req.cookies?.[SCANNER_COOKIE_NAME] === 'string' &&
      req.cookies[SCANNER_COOKIE_NAME].length >= 32;

    if (typeof authToken === 'string' && authToken.length > 0) {
      let payload;
      try {
        payload = verifyAuthToken(authToken);
      } catch {
        if (hasScannerCookie) {
          req.checkinActor = await resolveActiveScannerSession(req, res);
          next();
          return;
        }
        throw new AppError(401, 'Invalid or expired authentication token');
      }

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
        if (hasScannerCookie) {
          req.checkinActor = await resolveActiveScannerSession(req, res);
          next();
          return;
        }
        throw new AppError(401, 'Session revoked. Please sign in again.');
      }

      if (user.role === Role.SUPER_ADMIN || user.role === Role.PANITIA) {
        req.user = {
          userId: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          sessionVersion: user.sessionVersion,
        };
        req.checkinActor = {
          type: user.role,
          userId: user.id,
          actorName: user.name,
        };
        next();
        return;
      }

      // PARTICIPANT cookie present — fall through to scanner cookie if present.
      if (hasScannerCookie) {
        req.checkinActor = await resolveActiveScannerSession(req, res);
        next();
        return;
      }

      throw new AppError(403, 'Forbidden: insufficient permissions');
    }

    if (hasScannerCookie) {
      req.checkinActor = await resolveActiveScannerSession(req, res);
      next();
      return;
    }

    throw new AppError(401, 'Authentication required');
  } catch (err) {
    next(err);
  }
}
