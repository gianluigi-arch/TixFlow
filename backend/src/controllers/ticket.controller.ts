import { transactionWithRetry } from '../utils/transactions';
import { TicketStatus } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';

/** Retired: all issuance must pass through the order lifecycle. */
export async function bookTicket(
  _req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  next(new AppError(410, 'Booking langsung dinonaktifkan. Gunakan checkout melalui /api/orders.'));
}

export async function getMyTickets(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }

    const tickets = await prisma.ticket.findMany({
      where: { userId: req.user.userId },
      orderBy: { createdAt: 'desc' },
      include: {
        tier: {
          include: {
            event: {
              select: {
                id: true,
                title: true,
                description: true,
                eventDate: true,
                location: true,
              },
            },
          },
        },
      },
    });

    res.status(200).json({
      status: 'success',
      data: { tickets },
    });
  } catch (err) {
    next(err);
  }
}

export async function checkinTicket(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actor = req.checkinActor;
    if (!actor) throw new AppError(401, 'Authentication required');

    const { ticketCode } = req.body as { ticketCode: string };
    const checkedInAt = new Date();

    const eventScope =
      actor.type === 'SCANNER'
        ? { tier: { eventId: actor.eventId } }
        : actor.type === 'PANITIA'
          ? { tier: { event: { managedBy: actor.userId } } }
          : {};

    const ticket = await transactionWithRetry(prisma, async (tx) => {
      // Keep event ownership/scope stable through the scan, in event-before-ticket lock order.
      if (actor.type === 'SCANNER') {
        await tx.$queryRaw`SELECT e.id FROM events e
          JOIN ticket_tiers tt ON tt.event_id = e.id JOIN tickets t ON t.tier_id = tt.id
          WHERE t.ticket_code = ${ticketCode} AND e.id = ${actor.eventId}::uuid FOR UPDATE OF e`;
      } else if (actor.type === 'PANITIA') {
        await tx.$queryRaw`SELECT e.id FROM events e
          JOIN ticket_tiers tt ON tt.event_id = e.id JOIN tickets t ON t.tier_id = tt.id
          WHERE t.ticket_code = ${ticketCode} AND e.managed_by = ${actor.userId}::uuid FOR UPDATE OF e`;
      } else {
        await tx.$queryRaw`SELECT e.id FROM events e
          JOIN ticket_tiers tt ON tt.event_id = e.id JOIN tickets t ON t.tier_id = tt.id
          WHERE t.ticket_code = ${ticketCode} FOR UPDATE OF e`;
      }

      // Atomic status transition guarantees only one concurrent scan succeeds
      const updateResult = await tx.ticket.updateMany({
        where: {
          ticketCode,
          ...eventScope,
          status: TicketStatus.VALID,
        },
        data: {
          status: TicketStatus.USED,
          checkedInAt,
          checkedInByName: actor.actorName,
          ...(actor.type === 'SCANNER' ? { scannerSessionId: actor.sessionId } : {}),
        },
      });

      if (updateResult.count === 0) {
        const existing = await tx.ticket.findFirst({
          where: { ticketCode, ...eventScope },
          select: { status: true },
        });

        if (existing?.status === TicketStatus.USED) {
          throw new AppError(409, 'Ticket already used');
        }
        if (existing?.status === TicketStatus.CANCELLED) {
          throw new AppError(409, 'Ticket is cancelled');
        }

        throw new AppError(404, 'Tiket tidak ditemukan atau bukan milik event Anda.');
      }

      if (actor.type === 'SCANNER') {
        await tx.scannerSession.update({
          where: { id: actor.sessionId },
          data: { lastUsedAt: checkedInAt },
        });
      }

      const checkedTicket = await tx.ticket.findFirst({
        where: { ticketCode, ...eventScope },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          tier: {
            include: {
              event: {
                select: {
                  id: true,
                  title: true,
                  eventDate: true,
                  location: true,
                },
              },
            },
          },
        },
      });

      if (!checkedTicket) throw new AppError(404, 'Tiket tidak ditemukan atau bukan milik event Anda.');
      return checkedTicket;
    });

    res.status(200).json({
      status: 'success',
      message: 'Ticket checked in successfully',
      data: { ticket },
    });
  } catch (err) {
    next(err);
  }
}
