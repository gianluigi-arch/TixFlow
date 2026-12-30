import { transactionWithRetry } from '../utils/transactions';
import { requiresSeat } from '../utils/seatInventory';
import { OrderStatus, TicketStatus, Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';
import { releaseExpiredOrders } from '../utils/orderExpiry';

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
} satisfies Prisma.EventInclude;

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
      where: { createdBy: req.user.userId }, orderBy: { eventDate: 'asc' }, include: eventInclude,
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

    const { title, description, eventDate, location } = req.body as {
      title: string;
      description: string;
      eventDate: Date;
      location: string;
    };

    const event = await prisma.event.create({
      data: {
        title,
        description,
        eventDate,
        location,
        createdBy: req.user.userId,
      },
      include: eventInclude,
    });

    res.status(201).json({
      status: 'success',
      data: { event },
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
      if (event.createdBy !== userId) throw new AppError(403, 'Anda tidak memiliki akses untuk mengelola event ini.');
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
