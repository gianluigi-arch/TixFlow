import bcrypt from 'bcrypt';
import { transactionWithRetry } from '../utils/transactions';
import { requiresSeat } from '../utils/seatInventory';
import { OrderStatus, Prisma, Role, TicketStatus } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';
import { releaseExpiredOrders } from '../utils/orderExpiry';

const BCRYPT_SALT_ROUNDS = 10;

const eventInclude = {
  ticketTiers: {
    orderBy: [{ price: 'asc' }, { id: 'asc' }],
  },
  creator: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
  manager: {
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
    },
  },
} satisfies Prisma.EventInclude;

interface AdminAccountDraft {
  name: string;
  email: string;
  password: string;
}

async function resolveOrCreateEventManager(
  tx: Prisma.TransactionClient,
  input: { adminAccount?: AdminAccountDraft; managedByUserId?: string },
) {
  if (input.adminAccount) {
    const existing = await tx.user.findUnique({
      where: { email: input.adminAccount.email },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(409, 'Email admin event sudah terdaftar.');
    }
    const passwordHash = await bcrypt.hash(input.adminAccount.password, BCRYPT_SALT_ROUNDS);
    return tx.user.create({
      data: {
        name: input.adminAccount.name,
        email: input.adminAccount.email,
        passwordHash,
        role: Role.PANITIA,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });
  }

  const target = await tx.user.findUnique({
    where: { id: input.managedByUserId! },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  });
  if (!target) {
    throw new AppError(404, 'Akun Admin Event tidak ditemukan.');
  }
  if (target.role !== Role.PANITIA) {
    throw new AppError(400, 'Pengelola event harus ber-role Admin Event (PANITIA).');
  }
  if (target.isActive === false) {
    throw new AppError(400, 'Akun Admin Event sedang nonaktif. Aktifkan dulu sebelum menugaskan event.');
  }
  return target;
}

export async function listEvents(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await releaseExpiredOrders(prisma);
    const events = await prisma.event.findMany({
      orderBy: { eventDate: 'asc' },
      include: eventInclude,
    });

    res.status(200).json({
      status: 'success',
      data: { events },
    });
  } catch (err) {
    next(err);
  }
}

export async function listManagedEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required');
    await releaseExpiredOrders(prisma);
    const events = await prisma.event.findMany({
      ...(req.user.role === Role.SUPER_ADMIN ? {} : { where: { managedBy: req.user.userId } }),
      orderBy: { eventDate: 'asc' },
      include: eventInclude,
    });
    res.status(200).json({ status: 'success', data: { events } });
  } catch (err) { next(err); }
}

export async function getEventById(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await releaseExpiredOrders(prisma);

    const event = await prisma.event.findUnique({
      where: { id },
      include: eventInclude,
    });

    if (!event) {
      throw new AppError(404, 'Event not found');
    }

    res.status(200).json({
      status: 'success',
      data: { event },
    });
  } catch (err) {
    next(err);
  }
}

export async function getEventSeats(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await releaseExpiredOrders(prisma);

    const event = await prisma.event.findUnique({
      where: { id },
      select: {
        id: true,
        ticketTiers: {
          select: {
            id: true,
            name: true,
            totalQuota: true,
            remainingQuota: true,
          },
        },
      },
    });

    if (!event) {
      throw new AppError(404, 'Event not found');
    }

    const [bookedTickets, heldOrders] = await Promise.all([
      prisma.ticket.findMany({
        where: {
          seatNumber: { not: null },
          status: { not: TicketStatus.CANCELLED },
          tier: { eventId: id },
        },
        select: {
          tierId: true,
          seatNumber: true,
        },
        orderBy: { seatNumber: 'asc' },
      }),
      prisma.order.findMany({
        where: {
          seatNumber: { not: null },
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: { gt: new Date() },
          tier: { eventId: id },
        },
        select: {
          tierId: true,
          seatNumber: true,
          expiresAt: true,
        },
        orderBy: { seatNumber: 'asc' },
      }),
    ]);

    res.status(200).json({
      status: 'success',
      data: {
        eventId: id,
        bookedSeats: bookedTickets.map((t) => ({
          tierId: t.tierId,
          seatNumber: t.seatNumber,
        })),
        heldSeats: heldOrders.map((o) => ({
          tierId: o.tierId,
          seatNumber: o.seatNumber,
          expiresAt: o.expiresAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createEvent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }

    const { title, description, eventDate, location, adminAccount, managedByUserId } = req.body as {
      title: string;
      description: string;
      eventDate: Date;
      location: string;
      adminAccount?: AdminAccountDraft;
      managedByUserId?: string;
    };

    const creatorId = req.user.userId;
    const result = await transactionWithRetry(prisma, async (tx) => {
      const assignedAdmin = await resolveOrCreateEventManager(tx, {
        adminAccount,
        managedByUserId,
      });

      const event = await tx.event.create({
        data: {
          title,
          description,
          eventDate,
          location,
          createdBy: creatorId,
          managedBy: assignedAdmin.id,
        },
        include: eventInclude,
      });

      return { event, assignedAdmin };
    });

    res.status(201).json({
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function reassignEventManager(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required');
    const { id } = req.params as { id: string };
    const { adminAccount, managedByUserId } = req.body as {
      adminAccount?: AdminAccountDraft;
      managedByUserId?: string;
    };

    const result = await transactionWithRetry(prisma, async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${id}::uuid FOR UPDATE`;
      const existing = await tx.event.findUnique({ where: { id }, select: { id: true } });
      if (!existing) throw new AppError(404, 'Event not found');

      const assignedAdmin = await resolveOrCreateEventManager(tx, {
        adminAccount,
        managedByUserId,
      });

      const event = await tx.event.update({
        where: { id },
        data: { managedBy: assignedAdmin.id },
        include: eventInclude,
      });

      return { event, assignedAdmin };
    });

    res.status(200).json({
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function createTier(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required');
    const userId = req.user.userId;
    const isSuperAdmin = req.user.role === Role.SUPER_ADMIN;
    const { id } = req.params as { id: string };
    const { name, price, totalQuota } = req.body as {
      name: string;
      price: number;
      totalQuota: number;
    };

    const tier = await transactionWithRetry(prisma, async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${id}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id }, include: { ticketTiers: true } });
      if (!event) throw new AppError(404, 'Event not found');
      if (!isSuperAdmin && event.managedBy !== userId) {
        throw new AppError(403, 'Anda tidak memiliki akses untuk mengelola event ini.');
      }
      if (requiresSeat(event.title)) {
        const used = await tx.order.count({ where: { tier: { eventId: id } } }) +
          await tx.ticket.count({ where: { tier: { eventId: id } } });
        if (used > 0) throw new AppError(409, 'Denah sudah digunakan; tier tidak dapat ditambah setelah reservasi atau penerbitan tiket.');
        if (event.ticketTiers.length >= 3) throw new AppError(409, 'Denah stadion mendukung maksimal tiga tier.');
      }
      return tx.ticketTier.create({ data: { eventId: id, name, price, totalQuota, remainingQuota: totalQuota } });
    });

    res.status(201).json({
      status: 'success',
      data: { tier },
    });
  } catch (err) {
    next(err);
  }
}
