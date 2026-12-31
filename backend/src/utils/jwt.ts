import { Role } from '@prisma/client';
import { CookieOptions } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export const AUTH_COOKIE_NAME = 'tixflow_token';
export const SCANNER_COOKIE_NAME = 'tixflow_scanner_token';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthPayload {
  userId: string;
  email: string;
  name?: string;
  role: Role;
  sessionVersion?: number;
}

export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign({ ...payload, sessionVersion: payload.sessionVersion ?? 0 }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAuthToken(token: string): AuthPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);

  const validRoles = Object.values(Role) as string[];
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    !Number.isInteger(decoded.sessionVersion) || decoded.sessionVersion < 0 ||
    typeof decoded.userId !== 'string' ||
    typeof decoded.email !== 'string' ||
    typeof decoded.role !== 'string' ||
    !validRoles.includes(decoded.role)
  ) {
    throw new Error('Invalid token payload');
  }

  return {
    userId: decoded.userId,
    email: decoded.email,
    role: decoded.role as Role,
    sessionVersion: decoded.sessionVersion,
  };
}

function isCookieSecure(): boolean {
  if (env.NODE_ENV === 'production') return true;
  if (env.COOKIE_SECURE !== undefined) {
    return env.COOKIE_SECURE === 'true';
  }
  return false;
}

export function getAuthCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isCookieSecure(),
    sameSite: 'lax',
    path: '/',
    maxAge: SEVEN_DAYS_MS,
  };
}

export function getClearCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isCookieSecure(),
    sameSite: 'lax',
    path: '/',
  };
}

export function getScannerCookieOptions(_expiresAt?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: isCookieSecure(),
    sameSite: 'lax',
    path: '/',
    // Use 7-day ceiling (max scanner code window) so +2h extensions keep working
    // on already-redeemed phones; DB expires_at enforces actual expiry on every request.
    maxAge: SEVEN_DAYS_MS,
  };
}

export function getClearScannerCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isCookieSecure(),
    sameSite: 'lax',
    path: '/',
  };
}
