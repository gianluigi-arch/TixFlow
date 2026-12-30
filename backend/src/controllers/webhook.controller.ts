import { OrderStatus } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import {
  extractMidtransPaymentRef,
  getMidtransTransactionStatus,
  isConsistentMidtransStatusCode,
  MidtransStatusPayload,
  verifyMidtransSignature,
} from '../services/midtrans';
import { reconcileOrderFromProvider } from '../services/orderSettlement';
import { AppError } from '../utils/appError';

const TERMINAL_STATUSES = new Set(['settlement', 'capture', 'expire', 'cancel']);

export async function handleMidtransWebhook(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (env.PAYMENT_PROVIDER !== 'midtrans' || !env.MIDTRANS_SERVER_KEY) {
      throw new AppError(503, 'Gateway pembayaran Midtrans belum aktif.');
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const webhookSecret = env.MIDTRANS_SIGNATURE_SECRET_KEY || env.MIDTRANS_SERVER_KEY;
    const isValidSig = verifyMidtransSignature(
      {
        orderId: body.order_id,
        statusCode: body.status_code,
        grossAmountRaw: body.gross_amount,
        signatureKey: body.signature_key,
      },
      webhookSecret,
    );

    if (!isValidSig) {
      throw new AppError(401, 'Invalid Midtrans webhook signature');
    }

    if (typeof body.order_id !== 'string' || typeof body.transaction_status !== 'string') {
      throw new AppError(400, 'Invalid Midtrans notification payload');
    }

    if (!isConsistentMidtransStatusCode(body.status_code, body.transaction_status)) {
      throw new AppError(400, 'Inconsistent Midtrans status_code and transaction_status');
    }

    let authoritativePayload = body as unknown as MidtransStatusPayload;
    const incomingStatus = body.transaction_status.toLowerCase();

    // Defense-in-depth: Midtrans signature_key signs order_id+status_code+gross_amount,
    // not transaction_status/fraud_status. Confirm terminal transitions directly with Midtrans Core Status API.
    if (TERMINAL_STATUSES.has(incomingStatus)) {
      const existing = await prisma.order.findUnique({
        where: { orderCode: body.order_id },
        select: { id: true, status: true },
      });
      if (!existing) {
        res.status(200).json({ status: 'success', data: { outcome: 'not_found' } });
        return;
      }
      if (existing.status === OrderStatus.PENDING_PAYMENT) {
        const verified = await getMidtransTransactionStatus(body.order_id);
        if (!verified.found) {
          res.status(200).json({ status: 'success', data: { outcome: 'ignored' } });
          return;
        }
        authoritativePayload = verified.payload;
      }
    }

    const vaBank = Array.isArray(authoritativePayload.va_numbers)
      ? authoritativePayload.va_numbers[0]?.bank ?? null
      : null;
    const paymentRef = extractMidtransPaymentRef(authoritativePayload);

    const result = await reconcileOrderFromProvider(prisma, {
      orderCode: authoritativePayload.order_id || body.order_id,
      transactionId:
        typeof authoritativePayload.transaction_id === 'string'
          ? authoritativePayload.transaction_id
          : null,
      transactionStatus: authoritativePayload.transaction_status,
      fraudStatus:
        typeof authoritativePayload.fraud_status === 'string'
          ? authoritativePayload.fraud_status
          : null,
      paymentType:
        typeof authoritativePayload.payment_type === 'string'
          ? authoritativePayload.payment_type
          : null,
      vaBank: typeof vaBank === 'string' ? vaBank : null,
      paymentRef,
      grossAmountRaw: authoritativePayload.gross_amount,
      currency:
        typeof authoritativePayload.currency === 'string'
          ? authoritativePayload.currency
          : null,
      source: 'webhook',
    });

    res.status(200).json({
      status: 'success',
      data: {
        outcome: result.outcome,
      },
    });
  } catch (err) {
    next(err);
  }
}
