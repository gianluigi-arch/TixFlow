import crypto from 'crypto';
import { validateSeat } from '../utils/seatInventory';
import { env } from '../config/env';
import { OrderStatus, PaymentMethod, Prisma, TicketStatus } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';
import { lockOrderInventory, lockTierInventory, transactionWithRetry } from '../utils/transactions';
import { expireLockedTier, releaseExpiredOrders } from '../utils/orderExpiry';
import { orderInclude, reconcileOrderFromProvider } from '../services/orderSettlement';
import {
  cancelMidtransTransaction,
  computeSnapExpiry,
  createMidtransSnapTransaction,
  extractMidtransPaymentRef,
  getMidtransTransactionStatus,
  getMidtransUrls,
} from '../services/midtrans';

const HOLD_DURATION_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_FREE_TICKETS_PER_USER_PER_EVENT = 2;

interface SnapTokenResult {
  snapToken: string;
  snapRedirectUrl: string;
  clientKey: string;
  snapJsUrl: string;
  expiresAt: Date;
}

const inFlightSnapTokens = new Map<string, Promise<SnapTokenResult>>();

interface LockedTierRow {
  id: string;
  price: number;
  remaining_quota: number;
}

interface LockedOrderRow {
  id: string;
  order_code: string;
  user_id: string;
  tier_id: string;
  seat_number: string | null;
  quantity: number;
  status: OrderStatus;
  expires_at: Date;
}

function generateOrderCode(): string {
  const bytes = crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 8);
  return `TXF-${bytes}`;
}

function generatePaymentRef(method: PaymentMethod, orderCode: string): string {
  const digest = crypto.createHash('sha256').update(orderCode).digest('hex');
  const digits = Array.from(digest)
    .map((ch) => parseInt(ch, 16) % 10)
    .join('')
    .slice(0, 12);

  switch (method) {
    case PaymentMethod.VA_BCA:
      return `8801${digits}`;
    case PaymentMethod.VA_MANDIRI:
      return `8902${digits}`;
    case PaymentMethod.VA_BNI:
      return `8810${digits}`;
    case PaymentMethod.QRIS:
      return `QRIS-${orderCode}`;
    case PaymentMethod.GOPAY:
      return `GPY-${orderCode}`;
    case PaymentMethod.OVO:
      return `OVO-${orderCode}`;
  }
}

function computeAdminFee(price: number): number {
  if (price <= 0) return 0;
  return Math.max(5000, Math.round((price * 0.025) / 1000) * 1000);
}

export async function createOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }

    const { tierId, seatNumber, quantity } = req.body as {
      tierId: string;
      seatNumber?: string;
      quantity?: number;
    };
    const normalizedSeat = seatNumber ? seatNumber.trim().toUpperCase() : null;
    const qty = quantity ?? 1;
    const userId = req.user.userId;

    const idempotencyKey = req.get('Idempotency-Key');
    if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey)) {
      throw new AppError(400, 'Idempotency-Key wajib diisi (8-128 karakter huruf, angka, tanda - atau _).');
    }
    let replayed = false;
    let order;
    try {
      order = await transactionWithRetry(prisma, async (tx) => {
        // Lock this user's intent before inventory, including requests targeting different tiers.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId + ':' + idempotencyKey}, 0))::text`;
        const existing = await tx.order.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey } }, include: orderInclude,
        });
        if (existing) {
          if (existing.tierId !== tierId || existing.seatNumber !== normalizedSeat || existing.quantity !== qty) {
            throw new AppError(409, 'Idempotency-Key sudah digunakan untuk pesanan berbeda.');
          }
          replayed = true;
          return existing;
        }
        replayed = false;
        // Serialize inventory configuration and reservations on the event first.
        await tx.$queryRaw`SELECT id FROM events WHERE id =
          (SELECT event_id FROM ticket_tiers WHERE id = ${tierId}::uuid) FOR UPDATE`;
        const tier = await tx.ticketTier.findUnique({ where: { id: tierId }, include: {
          event: { include: { ticketTiers: { orderBy: [{ price: 'asc' }, { id: 'asc' }] } } },
        } });
        if (!tier) throw new AppError(404, 'Ticket tier not found');
        validateSeat(tier.event, tierId, normalizedSeat, qty);
        const lockedTiers = await tx.$queryRaw<LockedTierRow[]>`
          SELECT id, price, remaining_quota FROM ticket_tiers WHERE id = ${tierId}::uuid FOR UPDATE
        `;

        if (lockedTiers.length === 0) {
          throw new AppError(404, 'Ticket tier not found');
        }

        // Sweep expired holds on this tier while holding the tier lock
        await expireLockedTier(tx, tierId);

        const refreshed = await tx.$queryRaw<LockedTierRow[]>`
          SELECT id, price, remaining_quota FROM ticket_tiers WHERE id = ${tierId}::uuid
        `;

        const tierRow = refreshed[0];
        if (!tierRow || tierRow.remaining_quota < qty) {
          throw new AppError(
            409,
            !tierRow || tierRow.remaining_quota <= 0
              ? 'Kuota tiket sudah habis'
              : `Sisa kuota hanya ${tierRow.remaining_quota} tiket`,
          );
        }

        if (normalizedSeat) {
          const existingTicket = await tx.ticket.findFirst({
            where: {
              tierId,
              seatNumber: normalizedSeat,
              status: { not: TicketStatus.CANCELLED },
            },
            select: { id: true },
          });

          if (existingTicket) {
            throw new AppError(409, `Kursi ${normalizedSeat} sudah dipesan orang lain`);
          }

          const existingHold = await tx.order.findFirst({
            where: {
              tierId,
              seatNumber: normalizedSeat,
              status: OrderStatus.PENDING_PAYMENT,
              expiresAt: { gt: new Date() },
            },
            select: { id: true },
          });

          if (existingHold) {
            throw new AppError(
              409,
              `Kursi ${normalizedSeat} sedang dalam proses pembayaran pembeli lain`,
            );
          }
        }

        if (tierRow.price < 0) {
          throw new AppError(400, 'Harga kategori tiket tidak valid.');
        }

        const isFreeTier = tierRow.price === 0;
        if (isFreeTier) {
          const existingFreeCount = await tx.ticket.count({
            where: {
              userId,
              status: { not: TicketStatus.CANCELLED },
              tier: { eventId: tier.eventId, price: 0 },
            },
          });
          if (existingFreeCount + qty > MAX_FREE_TICKETS_PER_USER_PER_EVENT) {
            throw new AppError(
              409,
              `Maksimal ${MAX_FREE_TICKETS_PER_USER_PER_EVENT} tiket gratis per akun untuk setiap acara.`,
            );
          }
        }

        await tx.ticketTier.update({
          where: { id: tierId },
          data: { remainingQuota: { decrement: qty } },
        });

        const amount = tierRow.price * qty;
        const adminFee = isFreeTier ? 0 : computeAdminFee(amount);
        const totalAmount = amount + adminFee;
        const now = new Date();
        const orderCode = generateOrderCode();

        if (isFreeTier && totalAmount === 0) {
          const createdOrder = await tx.order.create({
            data: {
              orderCode,
              idempotencyKey,
              userId,
              tierId,
              seatNumber: normalizedSeat,
              quantity: qty,
              amount: 0,
              adminFee: 0,
              totalAmount: 0,
              paymentRef: `FREE-${orderCode}`,
              providerStatus: 'free_issuance',
              status: OrderStatus.PAID,
              expiresAt: now,
              paidAt: now,
            },
          });

          const createdTickets = [];
          for (let i = 0; i < qty; i++) {
            const ticket = await tx.ticket.create({
              data: {
                userId,
                tierId,
                orderId: createdOrder.id,
                seatNumber: i === 0 ? normalizedSeat : null,
                status: TicketStatus.VALID,
              },
            });
            createdTickets.push(ticket);
          }

          return tx.order.update({
            where: { id: createdOrder.id },
            data: { ticketId: createdTickets[0].id },
            include: orderInclude,
          });
        }

        const expiresAt = new Date(now.getTime() + HOLD_DURATION_MS);

        return tx.order.create({
          data: {
            orderCode,
            idempotencyKey,
            userId,
            tierId,
            seatNumber: normalizedSeat,
            quantity: qty,
            amount,
            adminFee,
            totalAmount,
            status: OrderStatus.PENDING_PAYMENT,
            expiresAt,
          },
          include: orderInclude,
        });
      });
    } catch (txErr) {
      if (
        normalizedSeat &&
        txErr instanceof Prisma.PrismaClientKnownRequestError &&
        txErr.code === 'P2002'
      ) {
        throw new AppError(409, `Kursi ${normalizedSeat} sedang dipesan pembeli lain`);
      }
      throw txErr;
    }

    res.setHeader('Idempotency-Replayed', String(replayed));
    res.status(replayed ? 200 : 201).json({
      status: 'success',
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyOrders(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }

    await releaseExpiredOrders(prisma);

    const orders = await prisma.order.findMany({
      where: { userId: req.user.userId },
      orderBy: { createdAt: 'desc' },
      include: orderInclude,
    });

    res.status(200).json({
      status: 'success',
      data: { orders },
    });
  } catch (err) {
    next(err);
  }
}

export async function getOrderById(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }

    const { id } = req.params as { id: string };
    await releaseExpiredOrders(prisma);

    const order = await prisma.order.findUnique({
      where: { id },
      include: orderInclude,
    });

    if (!order) {
      throw new AppError(404, 'Pesanan tidak ditemukan');
    }

    if (order.userId !== req.user.userId) {
      throw new AppError(403, 'Anda tidak memiliki akses ke pesanan ini');
    }

    res.status(200).json({
      status: 'success',
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

export async function payOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }

    const { id } = req.params as { id: string };
    // No provider settlement integration exists yet: fail closed outside explicit demos.
    if (env.NODE_ENV === 'production' || env.PAYMENT_SIMULATION !== 'true') {
      throw new AppError(503, 'Pembayaran belum tersedia. Simulasi hanya dapat diaktifkan di lingkungan nonproduksi.');
    }

    const { paymentMethod } = req.body as { paymentMethod: PaymentMethod };
    const userId = req.user.userId;

    const result = await transactionWithRetry(prisma, async (tx) => {
      await lockOrderInventory(tx, id);
      const lockedOrders = await tx.$queryRaw<LockedOrderRow[]>`
        SELECT id, order_code, user_id, tier_id, seat_number, quantity, status, expires_at
        FROM orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;

      if (lockedOrders.length === 0) {
        throw new AppError(404, 'Pesanan tidak ditemukan');
      }

      const ord = lockedOrders[0];

      if (ord.user_id !== userId) {
        throw new AppError(403, 'Anda tidak memiliki akses ke pesanan ini');
      }

      if (ord.status === OrderStatus.PAID) {
        throw new AppError(409, 'Pesanan ini sudah dibayar');
      }

      if (ord.status !== OrderStatus.PENDING_PAYMENT) {
        throw new AppError(409, 'Pesanan sudah dibatalkan atau kedaluwarsa');
      }

      if (new Date(ord.expires_at).getTime() <= Date.now()) {
        await tx.order.update({
          where: { id },
          data: { status: OrderStatus.EXPIRED },
        });
        await tx.$executeRaw`
          UPDATE ticket_tiers
          SET remaining_quota = LEAST(total_quota, remaining_quota + ${ord.quantity})
          WHERE id = ${ord.tier_id}::uuid
        `;
        return { expired: true as const };
      }

      // Revalidate historical pending orders created before inventory validation existed.
      const tier = await tx.ticketTier.findUnique({ where: { id: ord.tier_id }, include: {
        event: { include: { ticketTiers: { orderBy: [{ price: 'asc' }, { id: 'asc' }] } } },
      } });
      if (!tier) throw new AppError(404, 'Ticket tier not found');
      validateSeat(tier.event, ord.tier_id, ord.seat_number, ord.quantity);
      const ticketCount = Math.max(1, ord.quantity ?? 1);
      const createdTickets = [];
      for (let i = 0; i < ticketCount; i++) {
        const created = await tx.ticket.create({
          data: {
            userId,
            tierId: ord.tier_id,
            orderId: id,
            seatNumber: i === 0 ? ord.seat_number : null,
            status: TicketStatus.VALID,
          },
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
        createdTickets.push(created);
      }

      const ticket = createdTickets[0];

      const order = await tx.order.update({
        where: { id },
        data: {
          status: OrderStatus.PAID,
          paymentMethod,
          paymentRef: generatePaymentRef(paymentMethod, ord.order_code),
          paidAt: new Date(),
          ticketId: ticket.id,
        },
        include: orderInclude,
      });

      return { expired: false as const, order, ticket, tickets: createdTickets };
    });

    if (result.expired) {
      throw new AppError(
        409,
        'Batas waktu pembayaran 10 menit telah habis. Kursi dilepas kembali.',
      );
    }

    res.status(200).json({
      status: 'success',
      message: 'Pembayaran berhasil dikonfirmasi',
      data: {
        order: result.order,
        ticket: result.ticket,
        tickets: result.tickets,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createOrderSnapToken(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }
    if (
      env.PAYMENT_PROVIDER !== 'midtrans' ||
      !env.MIDTRANS_SERVER_KEY ||
      !env.MIDTRANS_CLIENT_KEY
    ) {
      throw new AppError(503, 'Gateway pembayaran Midtrans belum tersedia.');
    }

    const { id } = req.params as { id: string };
    const userId = req.user.userId;
    const clientKey = env.MIDTRANS_CLIENT_KEY;
    const { snapJsUrl } = getMidtransUrls(env.MIDTRANS_IS_PRODUCTION === 'true');

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        tier: { select: { id: true, name: true, price: true } },
      },
    });

    if (!order) {
      throw new AppError(404, 'Pesanan tidak ditemukan');
    }
    if (order.userId !== userId) {
      throw new AppError(403, 'Anda tidak memiliki akses ke pesanan ini');
    }
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new AppError(409, 'Pesanan ini tidak lagi menunggu pembayaran.');
    }
    if (order.totalAmount < 1000) {
      throw new AppError(409, 'Nominal pesanan ini tidak memerlukan pembayaran Midtrans.');
    }

    if (order.snapToken && order.snapRedirectUrl) {
      if (order.expiresAt.getTime() <= Date.now()) {
        throw new AppError(409, 'Batas waktu pembayaran 10 menit telah habis.');
      }
      res.status(200).json({
        status: 'success',
        data: {
          snapToken: order.snapToken,
          snapRedirectUrl: order.snapRedirectUrl,
          clientKey,
          snapJsUrl,
          expiresAt: order.expiresAt,
        },
      });
      return;
    }

    // Validate >= 20s remaining before calling Midtrans
    computeSnapExpiry(order.expiresAt);

    let pending = inFlightSnapTokens.get(id);
    if (!pending) {
      pending = (async () => {
        const snap = await createMidtransSnapTransaction({
          orderCode: order.orderCode,
          tierId: order.tierId,
          tierName: order.tier.name,
          unitPrice: order.tier.price,
          quantity: order.quantity,
          adminFee: order.adminFee,
          totalAmount: order.totalAmount,
          customerName: order.user.name,
          customerEmail: order.user.email,
          expiresAt: order.expiresAt,
        });

        const saved = await prisma.order.updateMany({
          where: { id, status: OrderStatus.PENDING_PAYMENT, snapToken: null },
          data: { snapToken: snap.token, snapRedirectUrl: snap.redirectUrl },
        });

        if (saved.count === 0) {
          const latest = await prisma.order.findUnique({
            where: { id },
            select: { status: true, snapToken: true, snapRedirectUrl: true, expiresAt: true },
          });
          if (!latest || latest.status !== OrderStatus.PENDING_PAYMENT) {
            await cancelMidtransTransaction(order.orderCode);
            throw new AppError(409, 'Pesanan ini tidak lagi menunggu pembayaran.');
          }
          if (latest.snapToken && latest.snapRedirectUrl) {
            return {
              snapToken: latest.snapToken,
              snapRedirectUrl: latest.snapRedirectUrl,
              clientKey,
              snapJsUrl,
              expiresAt: latest.expiresAt,
            };
          }
        }

        return {
          snapToken: snap.token,
          snapRedirectUrl: snap.redirectUrl,
          clientKey,
          snapJsUrl,
          expiresAt: order.expiresAt,
        };
      })().finally(() => {
        inFlightSnapTokens.delete(id);
      });
      inFlightSnapTokens.set(id, pending);
    }

    const result = await pending;
    res.status(200).json({
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function syncOrderStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }
    if (env.PAYMENT_PROVIDER !== 'midtrans' || !env.MIDTRANS_SERVER_KEY) {
      throw new AppError(503, 'Sinkronisasi pembayaran Midtrans belum tersedia.');
    }

    const { id } = req.params as { id: string };
    const userId = req.user.userId;

    // Deliberately skip releaseExpiredOrders() before checking Midtrans so late settlements aren't swept prematurely.
    const order = await prisma.order.findUnique({
      where: { id },
      include: orderInclude,
    });

    if (!order) {
      throw new AppError(404, 'Pesanan tidak ditemukan');
    }
    if (order.userId !== userId) {
      throw new AppError(403, 'Anda tidak memiliki akses ke pesanan ini');
    }

    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      res.status(200).json({
        status: 'success',
        data: {
          order,
          tickets: order.tickets ?? [],
          outcome: order.status === OrderStatus.PAID ? 'already_paid' : 'ignored',
        },
      });
      return;
    }

    const statusLookup = await getMidtransTransactionStatus(order.orderCode);
    if (!statusLookup.found) {
      if (order.expiresAt.getTime() <= Date.now()) {
        await transactionWithRetry(prisma, async (tx) => {
          await lockTierInventory(tx, order.tierId);
          await expireLockedTier(tx, order.tierId, { bypassSnapGrace: true });
        });
        const refreshed = await prisma.order.findUnique({
          where: { id },
          include: orderInclude,
        });
        res.status(200).json({
          status: 'success',
          data: {
            order: refreshed ?? order,
            tickets: refreshed?.tickets ?? [],
            outcome: 'released',
          },
        });
        return;
      }

      res.status(200).json({
        status: 'success',
        data: {
          order,
          tickets: order.tickets ?? [],
          outcome: 'pending',
        },
      });
      return;
    }

    const payload = statusLookup.payload;
    const vaBank = payload.va_numbers?.[0]?.bank ?? null;
    const paymentRef = extractMidtransPaymentRef(payload);

    const reconciled = await reconcileOrderFromProvider(prisma, {
      orderCode: order.orderCode,
      transactionId: payload.transaction_id ?? null,
      transactionStatus: payload.transaction_status,
      fraudStatus: payload.fraud_status ?? null,
      paymentType: payload.payment_type ?? null,
      vaBank,
      paymentRef,
      grossAmountRaw: payload.gross_amount,
      currency: payload.currency ?? null,
      source: 'sync',
    });

    res.status(200).json({
      status: 'success',
      data: {
        order: reconciled.order ?? order,
        tickets: reconciled.tickets ?? [],
        outcome: reconciled.outcome,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required');
    }

    const { id } = req.params as { id: string };
    const userId = req.user.userId;

    const order = await transactionWithRetry(prisma, async (tx) => {
      await lockOrderInventory(tx, id);
      const lockedOrders = await tx.$queryRaw<LockedOrderRow[]>`
        SELECT id, order_code, user_id, tier_id, seat_number, quantity, status, expires_at
        FROM orders
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;

      if (lockedOrders.length === 0) {
        throw new AppError(404, 'Pesanan tidak ditemukan');
      }

      const ord = lockedOrders[0];
      if (ord.user_id !== userId) {
        throw new AppError(403, 'Anda tidak memiliki akses ke pesanan ini');
      }

      if (ord.status !== OrderStatus.PENDING_PAYMENT) {
        throw new AppError(
          409,
          'Hanya pesanan yang menunggu pembayaran yang dapat dibatalkan',
        );
      }

      const updated = await tx.order.update({
        where: { id },
        data: { status: OrderStatus.CANCELLED },
        include: orderInclude,
      });

      await tx.$executeRaw`
        UPDATE ticket_tiers
        SET remaining_quota = LEAST(total_quota, remaining_quota + ${ord.quantity})
        WHERE id = ${ord.tier_id}::uuid
      `;

      return updated;
    });

    if (order.snapToken && env.PAYMENT_PROVIDER === 'midtrans') {
      void cancelMidtransTransaction(order.orderCode);
    }

    res.status(200).json({
      status: 'success',
      message: 'Pesanan dibatalkan dan kursi dilepas kembali',
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}
