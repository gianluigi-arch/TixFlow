import { OrderStatus, PaymentMethod, Prisma, Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { PaymentChannel } from '../schemas/admin.schema';
import { AppError } from '../utils/appError';

const BCRYPT_SALT_ROUNDS = 10;

export function classifyOrderChannel(order: {
  status: OrderStatus;
  totalAmount: number;
  paymentMethod: PaymentMethod | null;
}): PaymentChannel {
  if (order.status === OrderStatus.PAID && order.totalAmount === 0) {
    return 'FREE';
  }
  if (order.paymentMethod !== null) {
    return order.paymentMethod;
  }
  return 'OTHER';
}

async function assertTargetIsPanitia(id: string) {
  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
  if (!target) {
    throw new AppError(404, 'Akun Admin Event tidak ditemukan.');
  }
  if (target.role !== Role.PANITIA) {
    throw new AppError(400, 'Aksi ini hanya berlaku untuk akun Admin Event (PANITIA).');
  }
  return target;
}

export async function listOrganizers(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const organizers = await prisma.user.findMany({
      where: { role: Role.PANITIA },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        managedEvents: {
          orderBy: { eventDate: 'asc' },
          select: {
            id: true,
            title: true,
            eventDate: true,
            location: true,
          },
        },
      },
    });

    res.status(200).json({
      status: 'success',
      data: { organizers },
    });
  } catch (err) {
    next(err);
  }
}

export async function resetOrganizerPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { newPassword } = req.body as { newPassword: string };

    await assertTargetIsPanitia(id);
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);

    const organizer = await prisma.user.update({
      where: { id },
      data: { passwordHash },
      select: { id: true, name: true, email: true, isActive: true },
    });

    res.status(200).json({
      status: 'success',
      message: 'Password Admin Event diperbarui dan seluruh sesi lama telah dicabut.',
      data: { organizer },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeOrganizerSessions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await assertTargetIsPanitia(id);

    await prisma.user.update({
      where: { id },
      data: { sessionVersion: { increment: 1 } },
      select: { id: true, sessionVersion: true },
    });

    res.status(200).json({
      status: 'success',
      message: 'Seluruh sesi aktif Admin Event telah dicabut.',
    });
  } catch (err) {
    next(err);
  }
}

export async function setOrganizerStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { isActive } = req.body as { isActive: boolean };
    await assertTargetIsPanitia(id);

    // Note: Intentionally does NOT cascade-revoke scanner_access_codes or scanner_sessions
    // so live event-day gate check-in is not disrupted. Super Admin can revoke scanners separately.
    const organizer = await prisma.user.update({
      where: { id },
      data: { isActive },
      select: { id: true, name: true, email: true, isActive: true },
    });

    res.status(200).json({
      status: 'success',
      message: isActive
        ? 'Akun Admin Event diaktifkan kembali.'
        : 'Akun Admin Event dinonaktifkan dan sesi loginnya dicabut. Scanner gate aktif tetap berjalan.',
      data: { organizer },
    });
  } catch (err) {
    next(err);
  }
}

async function assertEventScopeIfPanitia(
  req: Request,
  eventId?: string,
): Promise<Prisma.OrderWhereInput> {
  if (!req.user) throw new AppError(401, 'Authentication required');

  const isSuperAdmin = req.user.role === Role.SUPER_ADMIN;
  if (!isSuperAdmin && eventId) {
    const ev = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, managedBy: true },
    });
    if (!ev) throw new AppError(404, 'Event tidak ditemukan.');
    if (ev.managedBy !== req.user.userId) {
      throw new AppError(403, 'Anda tidak memiliki akses ke transaksi event ini.');
    }
  }

  const tierWhere: Prisma.TicketTierWhereInput = {};
  if (eventId) {
    tierWhere.eventId = eventId;
  }
  if (!isSuperAdmin) {
    tierWhere.event = { managedBy: req.user.userId };
  }

  return Object.keys(tierWhere).length > 0 ? { tier: tierWhere } : {};
}

export async function listAdminPayments(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required');
    const isSuperAdmin = req.user.role === Role.SUPER_ADMIN;
    const {
      eventId,
      status,
      paymentMethod,
      needsReconciliation,
      search,
      page = 1,
      limit = 20,
    } = req.query as unknown as {
      eventId?: string;
      status?: OrderStatus;
      paymentMethod?: PaymentChannel;
      needsReconciliation?: boolean;
      search?: string;
      page?: number;
      limit?: number;
    };

    const scopeWhere = await assertEventScopeIfPanitia(req, eventId);
    const andClauses: Prisma.OrderWhereInput[] = [];
    if (Object.keys(scopeWhere).length > 0) andClauses.push(scopeWhere);
    if (status) andClauses.push({ status });

    if (paymentMethod === 'FREE') {
      andClauses.push({ status: OrderStatus.PAID, totalAmount: 0 });
    } else if (paymentMethod === 'OTHER') {
      andClauses.push({
        paymentMethod: null,
        NOT: { status: OrderStatus.PAID, totalAmount: 0 },
      });
    } else if (paymentMethod) {
      andClauses.push({ paymentMethod });
    }

    if (needsReconciliation === true) {
      andClauses.push({ reconciliationNote: { not: null } });
    } else if (needsReconciliation === false) {
      andClauses.push({ reconciliationNote: null });
    }

    if (search && search.length > 0) {
      andClauses.push({
        OR: [
          { orderCode: { contains: search, mode: 'insensitive' } },
          { providerTransactionId: { contains: search, mode: 'insensitive' } },
          { paymentRef: { contains: search, mode: 'insensitive' } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
          { user: { name: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    const where: Prisma.OrderWhereInput = andClauses.length > 0 ? { AND: andClauses } : {};
    const skip = (page - 1) * limit;

    const [total, rawOrders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          orderCode: true,
          status: true,
          quantity: true,
          seatNumber: true,
          amount: true,
          adminFee: true,
          totalAmount: true,
          paymentMethod: true,
          providerPaymentType: true,
          paymentRef: true,
          providerTransactionId: true,
          providerStatus: true,
          reconciliationNote: true,
          createdAt: true,
          expiresAt: true,
          paidAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          tier: {
            select: {
              id: true,
              name: true,
              event: {
                select: {
                  id: true,
                  title: true,
                  manager: {
                    select: {
                      id: true,
                      name: true,
                      email: true,
                    },
                  },
                },
              },
            },
          },
          _count: {
            select: {
              tickets: true,
            },
          },
        },
      }),
    ]);

    const orders = rawOrders.map((o) => {
      const base = {
        id: o.id,
        orderCode: o.orderCode,
        status: o.status,
        quantity: o.quantity,
        seatNumber: o.seatNumber,
        amount: o.amount,
        channel: classifyOrderChannel(o),
        paymentMethod: o.paymentMethod,
        providerPaymentType: o.providerPaymentType,
        paymentRef: o.paymentRef,
        providerTransactionId: o.providerTransactionId,
        providerStatus: o.providerStatus,
        reconciliationNote: o.reconciliationNote,
        createdAt: o.createdAt,
        expiresAt: o.expiresAt,
        paidAt: o.paidAt,
        buyer: o.user,
        tier: { id: o.tier.id, name: o.tier.name },
        event: {
          id: o.tier.event.id,
          title: o.tier.event.title,
          managerName: o.tier.event.manager?.name ?? null,
        },
        ticketCount: o._count.tickets,
      };

      // Strictly omit adminFee & totalAmount for PANITIA so platform fee cannot be reverse-engineered.
      if (isSuperAdmin) {
        return {
          ...base,
          adminFee: o.adminFee,
          totalAmount: o.totalAmount,
        };
      }
      return base;
    });

    res.status(200).json({
      status: 'success',
      data: {
        orders,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminPaymentSummary(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Authentication required');
    const isSuperAdmin = req.user.role === Role.SUPER_ADMIN;
    const { eventId } = req.query as { eventId?: string };

    const where = await assertEventScopeIfPanitia(req, eventId);
    const rows = await prisma.order.findMany({
      where,
      select: {
        status: true,
        amount: true,
        adminFee: true,
        totalAmount: true,
        paymentMethod: true,
        providerPaymentType: true,
        reconciliationNote: true,
        tier: {
          select: {
            event: {
              select: {
                id: true,
                title: true,
                manager: {
                  select: {
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    let paidOrders = 0;
    let pendingOrders = 0;
    let expiredOrCancelledOrders = 0;
    let needsReconciliationCount = 0;
    let organizerRevenue = 0;
    let platformFeeRevenue = 0;
    let grossRevenue = 0;

    const channelMap = new Map<
      PaymentChannel,
      { method: PaymentChannel; count: number; amount: number; totalAmount: number }
    >();
    const eventMap = new Map<
      string,
      {
        eventId: string;
        title: string;
        managerName: string | null;
        paidOrders: number;
        organizerRevenue: number;
        platformFeeRevenue: number;
        grossRevenue: number;
        needsReconciliationCount: number;
      }
    >();

    for (const row of rows) {
      if (row.reconciliationNote) needsReconciliationCount++;

      const ev = row.tier.event;
      let evBucket = eventMap.get(ev.id);
      if (!evBucket) {
        evBucket = {
          eventId: ev.id,
          title: ev.title,
          managerName: ev.manager?.name ?? null,
          paidOrders: 0,
          organizerRevenue: 0,
          platformFeeRevenue: 0,
          grossRevenue: 0,
          needsReconciliationCount: 0,
        };
        eventMap.set(ev.id, evBucket);
      }
      if (row.reconciliationNote) evBucket.needsReconciliationCount++;

      if (row.status === OrderStatus.PAID) {
        paidOrders++;
        organizerRevenue += row.amount;
        platformFeeRevenue += row.adminFee;
        grossRevenue += row.totalAmount;

        evBucket.paidOrders++;
        evBucket.organizerRevenue += row.amount;
        evBucket.platformFeeRevenue += row.adminFee;
        evBucket.grossRevenue += row.totalAmount;

        const ch = classifyOrderChannel(row);
        const existing = channelMap.get(ch) ?? { method: ch, count: 0, amount: 0, totalAmount: 0 };
        existing.count++;
        existing.amount += row.amount;
        existing.totalAmount += row.totalAmount;
        channelMap.set(ch, existing);
      } else if (row.status === OrderStatus.PENDING_PAYMENT) {
        pendingOrders++;
      } else {
        expiredOrCancelledOrders++;
      }
    }

    const byPaymentMethod = Array.from(channelMap.values())
      .sort((a, b) => b.amount - a.amount || b.count - a.count)
      .map((entry) =>
        isSuperAdmin
          ? entry
          : { method: entry.method, count: entry.count, amount: entry.amount },
      );

    if (isSuperAdmin) {
      const byEvent = eventId
        ? undefined
        : Array.from(eventMap.values()).sort(
            (a, b) => b.grossRevenue - a.grossRevenue || b.paidOrders - a.paidOrders,
          );

      res.status(200).json({
        status: 'success',
        data: {
          totals: {
            paidOrders,
            pendingOrders,
            expiredOrCancelledOrders,
            needsReconciliationCount,
            organizerRevenue,
            platformFeeRevenue,
            grossRevenue,
          },
          byPaymentMethod,
          ...(byEvent ? { byEvent } : {}),
        },
      });
      return;
    }

    // PANITIA summary omits grossRevenue, platformFeeRevenue, and byEvent completely.
    res.status(200).json({
      status: 'success',
      data: {
        totals: {
          paidOrders,
          pendingOrders,
          expiredOrCancelledOrders,
          needsReconciliationCount,
          organizerRevenue,
        },
        byPaymentMethod,
      },
    });
  } catch (err) {
    next(err);
  }
}
