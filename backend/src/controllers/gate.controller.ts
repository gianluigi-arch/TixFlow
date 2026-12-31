import { Role } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';
import {
  getClearScannerCookieOptions,
  getScannerCookieOptions,
  SCANNER_COOKIE_NAME,
} from '../utils/jwt';
import {
  generateScannerCode,
  generateSessionToken,
  hashOpaqueToken,
  normalizeScannerCode,
} from '../utils/scannerCode';
import { transactionWithRetry } from '../utils/transactions';

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;
const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (supports multi-day festivals)

function validateScannerWindow(startsAt: Date, expiresAt: Date): void {
  const diff = expiresAt.getTime() - startsAt.getTime();
  if (diff <= 0) {
    throw new AppError(400, 'Waktu berakhir harus lebih besar dari waktu mulai aktif.');
  }
  if (diff > MAX_DURATION_MS) {
    throw new AppError(400, 'Durasi maksimal satu kode akses scanner adalah 7 hari (168 jam).');
  }
}

function computeCodeStatus(code: {
  startsAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}): 'REVOKED' | 'EXPIRED' | 'SCHEDULED' | 'ACTIVE' {
  if (code.revokedAt) return 'REVOKED';
  const now = new Date();
  if (now > code.expiresAt) return 'EXPIRED';
  if (now < code.startsAt) return 'SCHEDULED';
  return 'ACTIVE';
}

async function assertCanManageEventScanners(req: Request, eventId: string) {
  if (!req.user) throw new AppError(401, 'Authentication required');
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, title: true, eventDate: true, location: true, managedBy: true },
  });
  if (!event) throw new AppError(404, 'Event tidak ditemukan.');
  if (req.user.role !== Role.SUPER_ADMIN && event.managedBy !== req.user.userId) {
    throw new AppError(403, 'Anda tidak memiliki akses untuk mengelola scanner event ini.');
  }
  return event;
}

export async function listEventScannerCodes(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const event = await assertCanManageEventScanners(req, id);

    const [codes, sessions] = await Promise.all([
      prisma.scannerAccessCode.findMany({
        where: { eventId: id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          eventId: true,
          codeHint: true,
          label: true,
          startsAt: true,
          expiresAt: true,
          maxDevices: true,
          revokedAt: true,
          createdAt: true,
          creator: {
            select: { id: true, name: true, role: true },
          },
          _count: {
            select: {
              sessions: { where: { revokedAt: null } },
            },
          },
        },
      }),
      prisma.scannerSession.findMany({
        where: { eventId: id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          accessCodeId: true,
          eventId: true,
          staffName: true,
          revokedAt: true,
          lastUsedAt: true,
          createdAt: true,
        },
      }),
    ]);

    res.status(200).json({
      status: 'success',
      data: {
        event: {
          id: event.id,
          title: event.title,
          eventDate: event.eventDate,
          location: event.location,
        },
        codes: codes.map((c) => ({
          id: c.id,
          eventId: c.eventId,
          codeHint: c.codeHint,
          label: c.label,
          startsAt: c.startsAt,
          expiresAt: c.expiresAt,
          maxDevices: c.maxDevices,
          revokedAt: c.revokedAt,
          createdAt: c.createdAt,
          createdBy: c.creator,
          status: computeCodeStatus(c),
          activeDeviceCount: c._count.sessions,
        })),
        sessions,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createEventScannerCode(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const event = await assertCanManageEventScanners(req, id);
    const { label, startsAt, expiresAt, maxDevices = 20, revokePrevious = false } = req.body as {
      label?: string;
      startsAt?: Date;
      expiresAt?: Date;
      maxDevices?: number;
      revokePrevious?: boolean;
    };

    const resolvedStartsAt = startsAt ?? new Date(event.eventDate.getTime() - THREE_HOURS_MS);
    const resolvedExpiresAt = expiresAt ?? new Date(event.eventDate.getTime() + EIGHT_HOURS_MS);
    validateScannerWindow(resolvedStartsAt, resolvedExpiresAt);

    const { plainCode, codeHash, codeHint } = generateScannerCode();
    const creatorId = req.user!.userId;

    const accessCode = await transactionWithRetry(prisma, async (tx) => {
      if (revokePrevious) {
        const now = new Date();
        await tx.scannerAccessCode.updateMany({
          where: { eventId: id, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.scannerSession.updateMany({
          where: { eventId: id, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      return tx.scannerAccessCode.create({
        data: {
          eventId: id,
          createdBy: creatorId,
          codeHash,
          codeHint,
          label: label || null,
          startsAt: resolvedStartsAt,
          expiresAt: resolvedExpiresAt,
          maxDevices,
        },
        select: {
          id: true,
          eventId: true,
          codeHint: true,
          label: true,
          startsAt: true,
          expiresAt: true,
          maxDevices: true,
          revokedAt: true,
          createdAt: true,
        },
      });
    });

    res.status(201).json({
      status: 'success',
      data: {
        accessCode: {
          ...accessCode,
          status: computeCodeStatus(accessCode),
          activeDeviceCount: 0,
        },
        plainCode,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateEventScannerCode(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id, codeId } = req.params as { id: string; codeId: string };
    await assertCanManageEventScanners(req, id);
    const { label, startsAt, expiresAt, maxDevices } = req.body as {
      label?: string | null;
      startsAt?: Date;
      expiresAt?: Date;
      maxDevices?: number;
    };

    const updated = await transactionWithRetry(prisma, async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          event_id: string;
          starts_at: Date;
          expires_at: Date;
          revoked_at: Date | null;
        }>
      >`
        SELECT id, event_id, starts_at, expires_at, revoked_at
        FROM scanner_access_codes
        WHERE id = ${codeId}::uuid AND event_id = ${id}::uuid
        FOR UPDATE
      `;

      const existing = lockedRows[0];
      if (!existing) {
        throw new AppError(404, 'Kode akses scanner tidak ditemukan.');
      }
      if (existing.revoked_at) {
        throw new AppError(409, 'Kode yang sudah dicabut tidak dapat diubah. Buat kode baru.');
      }

      const nextStartsAt = startsAt ?? new Date(existing.starts_at);
      const nextExpiresAt = expiresAt ?? new Date(existing.expires_at);
      validateScannerWindow(nextStartsAt, nextExpiresAt);

      return tx.scannerAccessCode.update({
        where: { id: codeId },
        data: {
          ...(label !== undefined ? { label } : {}),
          ...(startsAt ? { startsAt } : {}),
          ...(expiresAt ? { expiresAt } : {}),
          ...(maxDevices !== undefined ? { maxDevices } : {}),
        },
        select: {
          id: true,
          eventId: true,
          codeHint: true,
          label: true,
          startsAt: true,
          expiresAt: true,
          maxDevices: true,
          revokedAt: true,
          createdAt: true,
        },
      });
    });

    res.status(200).json({
      status: 'success',
      data: {
        accessCode: {
          ...updated,
          status: computeCodeStatus(updated),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeEventScannerCode(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id, codeId } = req.params as { id: string; codeId: string };
    await assertCanManageEventScanners(req, id);

    const existing = await prisma.scannerAccessCode.findUnique({
      where: { id: codeId },
      select: { id: true, eventId: true },
    });
    if (!existing || existing.eventId !== id) {
      throw new AppError(404, 'Kode akses scanner tidak ditemukan.');
    }

    const now = new Date();
    await transactionWithRetry(prisma, async (tx) => {
      await tx.scannerAccessCode.update({
        where: { id: codeId },
        data: { revokedAt: now },
      });
      await tx.scannerSession.updateMany({
        where: { accessCodeId: codeId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    res.status(200).json({
      status: 'success',
      message: 'Kode akses scanner dan seluruh perangkat aktif di bawahnya telah dicabut.',
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeEventScannerSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id, sessionId } = req.params as { id: string; sessionId: string };
    await assertCanManageEventScanners(req, id);

    const existing = await prisma.scannerSession.findUnique({
      where: { id: sessionId },
      select: { id: true, eventId: true },
    });
    if (!existing || existing.eventId !== id) {
      throw new AppError(404, 'Sesi perangkat scanner tidak ditemukan.');
    }

    await prisma.scannerSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });

    res.status(200).json({
      status: 'success',
      message: 'Akses perangkat petugas berhasil dicabut.',
    });
  } catch (err) {
    next(err);
  }
}

export async function redeemGateCode(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { code, staffName } = req.body as { code: string; staffName: string };
    const normalized = normalizeScannerCode(code);
    if (normalized.length < 6) {
      throw new AppError(401, 'Kode akses tidak valid atau sudah dicabut.');
    }
    const codeHash = hashOpaqueToken(normalized);

    const { rawToken, tokenHash } = generateSessionToken();

    const redeemed = await transactionWithRetry(prisma, async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          event_id: string;
          starts_at: Date;
          expires_at: Date;
          max_devices: number;
          revoked_at: Date | null;
        }>
      >`
        SELECT id, event_id, starts_at, expires_at, max_devices, revoked_at
        FROM scanner_access_codes
        WHERE code_hash = ${codeHash}
        FOR UPDATE
      `;

      const locked = lockedRows[0];
      if (!locked || locked.revoked_at !== null) {
        throw new AppError(401, 'Kode akses tidak valid atau sudah dicabut.');
      }

      const now = new Date();
      if (now < new Date(locked.starts_at)) {
        throw new AppError(
          403,
          `Kode akses belum aktif. Mulai aktif pada ${new Date(locked.starts_at).toISOString()}.`,
        );
      }
      if (now > new Date(locked.expires_at)) {
        throw new AppError(403, 'Masa berlaku kode akses telah berakhir.');
      }

      const activeCount = await tx.scannerSession.count({
        where: { accessCodeId: locked.id, revokedAt: null },
      });
      if (activeCount >= locked.max_devices) {
        throw new AppError(
          409,
          'Batas maksimal perangkat untuk kode akses ini telah tercapai. Hubungi Admin Event.',
        );
      }

      const event = await tx.event.findUnique({
        where: { id: locked.event_id },
        select: { id: true, title: true, eventDate: true, location: true },
      });
      if (!event) {
        throw new AppError(404, 'Event untuk kode akses ini tidak ditemukan.');
      }

      const session = await tx.scannerSession.create({
        data: {
          accessCodeId: locked.id,
          eventId: locked.event_id,
          staffName,
          tokenHash,
        },
        select: {
          id: true,
          staffName: true,
          createdAt: true,
        },
      });

      return {
        session,
        event,
        startsAt: new Date(locked.starts_at),
        expiresAt: new Date(locked.expires_at),
      };
    });

    res.cookie(SCANNER_COOKIE_NAME, rawToken, getScannerCookieOptions(redeemed.expiresAt));
    res.status(200).json({
      status: 'success',
      data: {
        session: {
          id: redeemed.session.id,
          staffName: redeemed.session.staffName,
          event: redeemed.event,
          startsAt: redeemed.startsAt,
          expiresAt: redeemed.expiresAt,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getGateSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actor = req.checkinActor;
    if (!actor || actor.type !== 'SCANNER') {
      throw new AppError(401, 'Sesi scanner tidak ditemukan.');
    }

    res.status(200).json({
      status: 'success',
      data: {
        session: {
          id: actor.sessionId,
          staffName: actor.actorName,
          event: actor.event,
          startsAt: actor.startsAt,
          expiresAt: actor.expiresAt,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logoutGateSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rawToken = req.cookies?.[SCANNER_COOKIE_NAME];
    if (typeof rawToken === 'string' && rawToken.length >= 32) {
      const tokenHash = hashOpaqueToken(rawToken);
      await prisma.scannerSession.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.clearCookie(SCANNER_COOKIE_NAME, getClearScannerCookieOptions());
    res.status(200).json({
      status: 'success',
      message: 'Sesi petugas gerbang ditutup.',
    });
  } catch (err) {
    next(err);
  }
}
