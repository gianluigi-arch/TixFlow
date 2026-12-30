import crypto from 'node:crypto';
import { PaymentMethod } from '@prisma/client';
import { env } from '../config/env';
import { AppError } from '../utils/appError';

const MIDTRANS_TIMEOUT_MS = 10_000;
const MIN_SNAP_EXPIRY_SECONDS = 20;
const MAX_SNAP_EXPIRY_SECONDS = 600;

export interface MidtransUrls {
  snapApiUrl: string;
  coreApiUrl: string;
  snapJsUrl: string;
}

export interface MidtransVaNumber {
  bank?: string;
  va_number?: string;
}

export interface MidtransStatusPayload {
  order_id: string;
  status_code?: string;
  transaction_id?: string;
  transaction_status: string;
  fraud_status?: string;
  payment_type?: string;
  gross_amount: string | number;
  currency?: string;
  signature_key?: string;
  va_numbers?: MidtransVaNumber[];
  permata_va_number?: string;
  biller_code?: string;
  bill_key?: string;
}

export interface CreateSnapInput {
  orderCode: string;
  tierId: string;
  tierName: string;
  unitPrice: number;
  quantity: number;
  adminFee: number;
  totalAmount: number;
  customerName: string;
  customerEmail: string;
  expiresAt: Date;
  now?: Date;
}

export function getMidtransUrls(isProduction: boolean): MidtransUrls {
  if (isProduction) {
    return {
      snapApiUrl: 'https://app.midtrans.com/snap/v1/transactions',
      coreApiUrl: 'https://api.midtrans.com/v2',
      snapJsUrl: 'https://app.midtrans.com/snap/snap.js',
    };
  }
  return {
    snapApiUrl: 'https://app.sandbox.midtrans.com/snap/v1/transactions',
    coreApiUrl: 'https://api.sandbox.midtrans.com/v2',
    snapJsUrl: 'https://app.sandbox.midtrans.com/snap/snap.js',
  };
}

/** Formats a UTC Date as Midtrans timestamp in WIB (+0700): "YYYY-MM-DD HH:mm:ss +0700". */
export function formatMidtransTimestamp(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = wib.getUTCFullYear();
  const m = pad(wib.getUTCMonth() + 1);
  const d = pad(wib.getUTCDate());
  const hh = pad(wib.getUTCHours());
  const mm = pad(wib.getUTCMinutes());
  const ss = pad(wib.getUTCSeconds());
  return `${y}-${m}-${d} ${hh}:${mm}:${ss} +0700`;
}

export function computeSnapExpiry(expiresAt: Date, now: Date = new Date()) {
  const remainingSeconds = Math.floor((expiresAt.getTime() - now.getTime()) / 1000);
  if (remainingSeconds <= 0) {
    throw new AppError(409, 'Batas waktu pembayaran 10 menit telah habis. Silakan buat pesanan baru.');
  }
  if (remainingSeconds < MIN_SNAP_EXPIRY_SECONDS) {
    throw new AppError(
      409,
      'Waktu pembayaran tersisa kurang dari 20 detik. Silakan buat pesanan baru.',
    );
  }
  const duration = Math.min(MAX_SNAP_EXPIRY_SECONDS, remainingSeconds);
  return {
    remainingSeconds,
    expiry: {
      start_time: formatMidtransTimestamp(now),
      unit: 'seconds' as const,
      duration,
    },
    page_expiry: {
      duration: Math.max(5, Math.ceil(duration / 60)),
      unit: 'minutes' as const,
    },
  };
}

export function verifyMidtransSignature(
  params: {
    orderId: unknown;
    statusCode: unknown;
    grossAmountRaw: unknown;
    signatureKey: unknown;
  },
  serverKey: string,
): boolean {
  if (
    typeof params.orderId !== 'string' ||
    typeof params.statusCode !== 'string' ||
    typeof params.grossAmountRaw !== 'string' ||
    typeof params.signatureKey !== 'string' ||
    !serverKey
  ) {
    return false;
  }

  const receivedHex = params.signatureKey.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(receivedHex)) {
    return false;
  }

  const expectedHex = crypto
    .createHash('sha512')
    .update(`${params.orderId}${params.statusCode}${params.grossAmountRaw}${serverKey}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(receivedHex, 'hex');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Strictly parses Midtrans IDR gross_amount strings (e.g. "256000.00" or "256000")
 * or safe non-negative integers. Rejects fractional cents, whitespace, negatives, and scientific notation.
 */
export function parseMidtransGrossAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const match = /^(\d+)(?:\.00)?$/.exec(raw);
  if (!match) {
    return null;
  }
  const parsed = Number(match[1]);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function isConsistentMidtransStatusCode(
  statusCode: unknown,
  transactionStatus: unknown,
): boolean {
  if (typeof statusCode !== 'string' || typeof transactionStatus !== 'string') {
    return false;
  }
  const code = statusCode.trim();
  const status = transactionStatus.trim().toLowerCase();
  switch (status) {
    case 'settlement':
    case 'capture':
    case 'cancel':
    case 'refund':
    case 'partial_refund':
      return code === '200';
    case 'pending':
      return code === '201';
    case 'deny':
      return code === '202';
    case 'expire':
      return code === '407';
    default:
      return false;
  }
}

export function mapMidtransPaymentMethod(
  paymentType?: string | null,
  vaBank?: string | null,
): PaymentMethod | null {
  const type = paymentType?.toLowerCase();
  const bank = vaBank?.toLowerCase();
  if (type === 'qris') return PaymentMethod.QRIS;
  if (type === 'gopay') return PaymentMethod.GOPAY;
  if (type === 'echannel') return PaymentMethod.VA_MANDIRI;
  if (type === 'bank_transfer') {
    if (bank === 'bca') return PaymentMethod.VA_BCA;
    if (bank === 'bni') return PaymentMethod.VA_BNI;
  }
  return null;
}

export function extractMidtransPaymentRef(payload: MidtransStatusPayload): string | null {
  const firstVa = payload.va_numbers?.[0]?.va_number;
  if (firstVa) return firstVa.slice(0, 64);
  if (payload.permata_va_number) return payload.permata_va_number.slice(0, 64);
  if (payload.biller_code && payload.bill_key) {
    return `${payload.biller_code}-${payload.bill_key}`.slice(0, 64);
  }
  if (payload.transaction_id) return payload.transaction_id.slice(0, 64);
  return null;
}

function getMidtransAuthHeader(): string {
  if (env.PAYMENT_PROVIDER !== 'midtrans' || !env.MIDTRANS_SERVER_KEY) {
    throw new AppError(503, 'Gateway pembayaran Midtrans belum dikonfigurasi pada server.');
  }
  return `Basic ${Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64')}`;
}

export async function createMidtransSnapTransaction(
  input: CreateSnapInput,
): Promise<{ token: string; redirectUrl: string }> {
  const authHeader = getMidtransAuthHeader();
  const { snapApiUrl } = getMidtransUrls(env.MIDTRANS_IS_PRODUCTION === 'true');
  const { expiry, page_expiry } = computeSnapExpiry(input.expiresAt, input.now);

  const itemDetails: Array<{ id: string; price: number; quantity: number; name: string }> = [
    {
      id: input.tierId.slice(0, 50),
      price: input.unitPrice,
      quantity: input.quantity,
      name: input.tierName.trim().slice(0, 50) || 'Tiket Konser',
    },
  ];
  if (input.adminFee > 0) {
    itemDetails.push({
      id: 'ADMIN-FEE',
      price: input.adminFee,
      quantity: 1,
      name: 'Biaya Layanan',
    });
  }

  let response: Response;
  try {
    response = await fetch(snapApiUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: input.orderCode,
          gross_amount: input.totalAmount,
        },
        item_details: itemDetails,
        customer_details: {
          first_name: input.customerName.trim().slice(0, 50) || 'Peserta',
          email: input.customerEmail,
        },
        expiry,
        page_expiry,
      }),
      signal: AbortSignal.timeout(MIDTRANS_TIMEOUT_MS),
    });
  } catch {
    throw new AppError(502, 'Gagal terhubung ke Midtrans Snap. Silakan coba lagi.');
  }

  const data = (await response.json().catch(() => null)) as {
    token?: string;
    redirect_url?: string;
    error_messages?: string[];
  } | null;

  if (!response.ok || !data?.token || !data?.redirect_url) {
    throw new AppError(
      502,
      'Midtrans gagal membuat sesi pembayaran Snap. Silakan coba beberapa saat lagi.',
    );
  }

  return { token: data.token, redirectUrl: data.redirect_url };
}

export async function getMidtransTransactionStatus(
  orderCode: string,
): Promise<{ found: true; payload: MidtransStatusPayload } | { found: false }> {
  const authHeader = getMidtransAuthHeader();
  const { coreApiUrl } = getMidtransUrls(env.MIDTRANS_IS_PRODUCTION === 'true');

  let response: Response;
  try {
    response = await fetch(`${coreApiUrl}/${encodeURIComponent(orderCode)}/status`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: authHeader,
      },
      signal: AbortSignal.timeout(MIDTRANS_TIMEOUT_MS),
    });
  } catch {
    throw new AppError(502, 'Gagal memeriksa status transaksi ke Midtrans.');
  }

  if (response.status === 404) {
    return { found: false };
  }

  const data = (await response.json().catch(() => null)) as MidtransStatusPayload | null;
  if (!data) {
    throw new AppError(502, 'Respons status transaksi Midtrans tidak valid.');
  }
  if (data.status_code === '404') {
    return { found: false };
  }
  if (!response.ok || !data.transaction_status) {
    throw new AppError(502, 'Gagal membaca status pembayaran dari Midtrans.');
  }

  return { found: true, payload: data };
}

export async function cancelMidtransTransaction(orderCode: string): Promise<void> {
  if (env.PAYMENT_PROVIDER !== 'midtrans' || !env.MIDTRANS_SERVER_KEY) return;
  const authHeader = getMidtransAuthHeader();
  const { coreApiUrl } = getMidtransUrls(env.MIDTRANS_IS_PRODUCTION === 'true');

  await fetch(`${coreApiUrl}/${encodeURIComponent(orderCode)}/cancel`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: authHeader,
    },
    signal: AbortSignal.timeout(MIDTRANS_TIMEOUT_MS),
  }).catch(() => undefined);
}
