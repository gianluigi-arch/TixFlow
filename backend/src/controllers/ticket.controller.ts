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
    if (!req.user) throw new AppError(401, 'Authentication required');
    const eventScope = { tier: { event: { createdBy: req.user.userId } } };
    const { ticketCode } = req.body as { ticketCode: string };
    const checkedInAt = new Date();

    const userId = req.user.userId;
    const ticket = await transactionWithRetry(prisma, async (tx) => {
      // Keep ownership stable through the scan, in event-before-ticket lock order.
      await tx.$queryRaw`SELECT e.id FROM events e
        JOIN ticket_tiers tt ON tt.event_id = e.id JOIN tickets t ON t.tier_id = tt.id
        WHERE t.ticket_code = ${ticketCode} AND e.created_by = ${userId}::uuid FOR UPDATE OF e`;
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
