import { OrderStatus, PrismaClient, TicketStatus } from '@prisma/client';
import { AppError } from '../utils/appError';
import { validateSeat } from '../utils/seatInventory';
import { lockOrderInventory, transactionWithRetry } from '../utils/transactions';
import { mapMidtransPaymentMethod, parseMidtransGrossAmount } from './midtrans';

export const orderInclude = {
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
  ticket: true,
  tickets: { orderBy: { id: 'asc' } },
} as const;

interface LockedOrderForSettlement {
  id: string;
  order_code: string;
  user_id: string;
  tier_id: string;
  seat_number: string | null;
  quantity: number;
  total_amount: number;
  status: OrderStatus;
  expires_at: Date;
}

export interface ProviderSettlementInput {
  orderCode: string;
  transactionId?: string | null;
  transactionStatus: string;
  fraudStatus?: string | null;
  paymentType?: string | null;
  vaBank?: string | null;
  paymentRef?: string | null;
  grossAmountRaw: unknown;
  currency?: string | null;
  source: 'webhook' | 'sync';
}

export type ReconcileOutcome =
  | 'not_found'
  | 'already_paid'
  | 'paid'
  | 'pending'
  | 'released'
  | 'late_settlement_flagged'
  | 'ignored';

type MidtransClassification = 'SETTLED' | 'PENDING' | 'EXPIRED' | 'CANCELLED' | 'UNKNOWN';

function classifyProviderStatus(
  transactionStatus: string,
  fraudStatus?: string | null,
): MidtransClassification {
  const status = transactionStatus.toLowerCase();
  const fraud = fraudStatus?.toLowerCase();

  if (status === 'settlement') return 'SETTLED';
  if (status === 'capture') {
    if (fraud === 'challenge') return 'PENDING';
    if (!fraud || fraud === 'accept') return 'SETTLED';
    return 'PENDING';
  }
  // In Midtrans Snap, 'deny' keeps the Snap session open so the buyer can retry under the same order_id.
  if (status === 'pending' || status === 'deny') return 'PENDING';
  if (status === 'expire') return 'EXPIRED';
  if (status === 'cancel') return 'CANCELLED';
  return 'UNKNOWN';
}

/**
 * Single atomic, idempotent settlement entry point shared by both
 * POST /api/webhooks/midtrans and POST /api/orders/:id/sync.
 * Enforces universal lock order: event -> tier -> order -> ticket.
 */
export async function reconcileOrderFromProvider(
  db: PrismaClient,
  input: ProviderSettlementInput,
): Promise<{ outcome: ReconcileOutcome; order?: unknown; tickets?: unknown[] }> {
  const located = await db.order.findUnique({
    where: { orderCode: input.orderCode },
    select: { id: true },
  });
  if (!located) {
    return { outcome: 'not_found' };
  }

  const orderId = located.id;
  const classification = classifyProviderStatus(input.transactionStatus, input.fraudStatus);
  const normalizedStatus = input.transactionStatus.toLowerCase().slice(0, 32);
  const normalizedPaymentType = input.paymentType?.toLowerCase().slice(0, 64) ?? null;
  const normalizedTxId = input.transactionId?.slice(0, 128) ?? null;

  return transactionWithRetry(db, async (tx) => {
    await lockOrderInventory(tx, orderId);
    const lockedRows = await tx.$queryRaw<LockedOrderForSettlement[]>`
      SELECT id, order_code, user_id, tier_id, seat_number, quantity, total_amount, status, expires_at
      FROM orders
      WHERE id = ${orderId}::uuid
      FOR UPDATE
    `;
    const ord = lockedRows[0];
    if (!ord) {
      return { outcome: 'not_found' as const };
    }

    if (input.currency && input.currency.toUpperCase() !== 'IDR') {
      throw new AppError(400, 'Mata uang transaksi harus IDR.');
    }
    const parsedAmount = parseMidtransGrossAmount(input.grossAmountRaw);
    if (parsedAmount === null || parsedAmount !== ord.total_amount) {
      throw new AppError(400, 'Nominal pembayaran Midtrans tidak cocok dengan total pesanan.');
    }

    if (ord.status === OrderStatus.PAID) {
      const existingOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: orderInclude,
      });
      return {
        outcome: 'already_paid' as const,
        order: existingOrder,
        tickets: existingOrder?.tickets ?? [],
      };
    }

    if (classification === 'PENDING') {
      if (ord.status !== OrderStatus.PENDING_PAYMENT) {
        const currentOrder = await tx.order.findUnique({
          where: { id: orderId },
          include: orderInclude,
        });
        return { outcome: 'ignored' as const, order: currentOrder };
      }
      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          ...(normalizedTxId ? { providerTransactionId: normalizedTxId } : {}),
          providerStatus: normalizedStatus,
          ...(normalizedPaymentType ? { providerPaymentType: normalizedPaymentType } : {}),
        },
        include: orderInclude,
      });
      return { outcome: 'pending' as const, order: updated, tickets: updated.tickets };
    }

    if (classification === 'SETTLED') {
      if (ord.status !== OrderStatus.PENDING_PAYMENT) {
        const flagged = await tx.order.update({
          where: { id: orderId },
          data: {
            ...(normalizedTxId ? { providerTransactionId: normalizedTxId } : {}),
            providerStatus: normalizedStatus,
            ...(normalizedPaymentType ? { providerPaymentType: normalizedPaymentType } : {}),
            reconciliationNote:
              'Late Midtrans settlement received after order expired/cancelled; manual refund/reconciliation required.',
          },
          include: orderInclude,
        });
        return { outcome: 'late_settlement_flagged' as const, order: flagged, tickets: [] };
      }

      // Order is still locked in PENDING_PAYMENT (seat/quota exclusively held): honor settlement even if expiresAt <= now.
      const tier = await tx.ticketTier.findUnique({
        where: { id: ord.tier_id },
        include: {
          event: {
            include: {
              ticketTiers: { orderBy: [{ price: 'asc' }, { id: 'asc' }] },
            },
          },
        },
      });
      if (!tier) {
        throw new AppError(404, 'Ticket tier not found');
      }
      validateSeat(tier.event, ord.tier_id, ord.seat_number, ord.quantity);

      // Defense-in-depth: never duplicate tickets if any already exist for this orderId.
      let issuedTickets = await tx.ticket.findMany({
        where: { orderId },
        orderBy: { id: 'asc' },
      });

      if (issuedTickets.length === 0) {
        const ticketCount = Math.max(1, ord.quantity ?? 1);
        const created = [];
        for (let i = 0; i < ticketCount; i++) {
          const ticket = await tx.ticket.create({
            data: {
              userId: ord.user_id,
              tierId: ord.tier_id,
              orderId,
              seatNumber: i === 0 ? ord.seat_number : null,
              status: TicketStatus.VALID,
            },
          });
          created.push(ticket);
        }
        issuedTickets = created;
      }

      const mappedMethod = mapMidtransPaymentMethod(input.paymentType, input.vaBank);
      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.PAID,
          paidAt: new Date(),
          ticketId: issuedTickets[0]?.id ?? null,
          ...(mappedMethod ? { paymentMethod: mappedMethod } : {}),
          paymentRef: (input.paymentRef ?? normalizedTxId ?? ord.order_code).slice(0, 64),
          ...(normalizedTxId ? { providerTransactionId: normalizedTxId } : {}),
          providerStatus: normalizedStatus,
          ...(normalizedPaymentType ? { providerPaymentType: normalizedPaymentType } : {}),
        },
        include: orderInclude,
      });

      return {
        outcome: 'paid' as const,
        order: updatedOrder,
        tickets: updatedOrder.tickets ?? issuedTickets,
      };
    }

    if (classification === 'EXPIRED' || classification === 'CANCELLED') {
      if (ord.status !== OrderStatus.PENDING_PAYMENT) {
        const currentOrder = await tx.order.findUnique({
          where: { id: orderId },
          include: orderInclude,
        });
        return { outcome: 'ignored' as const, order: currentOrder };
      }

      const nextStatus =
        classification === 'EXPIRED' ? OrderStatus.EXPIRED : OrderStatus.CANCELLED;
      const releasedOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          status: nextStatus,
          ...(normalizedTxId ? { providerTransactionId: normalizedTxId } : {}),
          providerStatus: normalizedStatus,
          ...(normalizedPaymentType ? { providerPaymentType: normalizedPaymentType } : {}),
        },
        include: orderInclude,
      });
      await tx.$executeRaw`
        UPDATE ticket_tiers
        SET remaining_quota = LEAST(total_quota, remaining_quota + ${ord.quantity})
        WHERE id = ${ord.tier_id}::uuid
      `;
      return { outcome: 'released' as const, order: releasedOrder, tickets: [] };
    }

    const unchanged = await tx.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });
    return { outcome: 'ignored' as const, order: unchanged };
  });
}
