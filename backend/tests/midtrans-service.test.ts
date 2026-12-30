import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import {
  computeSnapExpiry,
  createMidtransSnapTransaction,
  extractMidtransPaymentRef,
  formatMidtransTimestamp,
  getMidtransTransactionStatus,
  getMidtransUrls,
  mapMidtransPaymentMethod,
  parseMidtransGrossAmount,
  verifyMidtransSignature,
} from '../src/services/midtrans';

describe('Midtrans crypto signature & gross_amount validators', () => {
  const serverKey = 'SB-Mid-server-secret-test-key-12345';

  it('verifies valid SHA-512 signature_key with case-insensitive hex using timingSafeEqual', () => {
    const rawSig = crypto
      .createHash('sha512')
      .update(`TXF-ABCD1234200256000.00${serverKey}`)
      .digest('hex');

    expect(
      verifyMidtransSignature(
        {
          orderId: 'TXF-ABCD1234',
          statusCode: '200',
          grossAmountRaw: '256000.00',
          signatureKey: rawSig,
        },
        serverKey,
      ),
    ).toBe(true);

    expect(
      verifyMidtransSignature(
        {
          orderId: 'TXF-ABCD1234',
          statusCode: '200',
          grossAmountRaw: '256000.00',
          signatureKey: rawSig.toUpperCase(),
        },
        serverKey,
      ),
    ).toBe(true);
  });

  it('rejects tampered amounts, wrong keys, wrong lengths, and malformed types without throwing', () => {
    const validSig = crypto
      .createHash('sha512')
      .update(`TXF-ABCD1234200256000.00${serverKey}`)
      .digest('hex');

    const badCases = [
      { orderId: 'TXF-ABCD1234', statusCode: '200', grossAmountRaw: '255000.00', signatureKey: validSig },
      { orderId: 'TXF-ABCD1234', statusCode: '200', grossAmountRaw: '256000', signatureKey: validSig },
      { orderId: 'TXF-ABCD1234', statusCode: '200', grossAmountRaw: 256000, signatureKey: validSig },
      { orderId: 'TXF-ABCD1234', statusCode: '200', grossAmountRaw: '256000.00', signatureKey: 'short' },
      { orderId: 'TXF-ABCD1234', statusCode: '200', grossAmountRaw: '256000.00', signatureKey: 'z'.repeat(128) },
      { orderId: 'TXF-ABCD1234', statusCode: '200', grossAmountRaw: '256000.00', signatureKey: null },
      { orderId: null, statusCode: '200', grossAmountRaw: '256000.00', signatureKey: validSig },
    ];

    for (const c of badCases) {
      expect(verifyMidtransSignature(c, serverKey)).toBe(false);
    }
    expect(
      verifyMidtransSignature(
        { orderId: 'TXF-ABCD1234', statusCode: '200', grossAmountRaw: '256000.00', signatureKey: validSig },
        'wrong-key',
      ),
    ).toBe(false);
  });

  it('parses integer IDR and .00 Midtrans strings strictly and rejects fractional or malformed values', () => {
    expect(parseMidtransGrossAmount('256000.00')).toBe(256000);
    expect(parseMidtransGrossAmount('256000')).toBe(256000);
    expect(parseMidtransGrossAmount('0.00')).toBe(0);
    expect(parseMidtransGrossAmount(256000)).toBe(256000);

    for (const bad of ['256000.50', '256000.000', '-100.00', ' 256000.00', '1e5', '', null, undefined, NaN, -5]) {
      expect(parseMidtransGrossAmount(bad)).toBeNull();
    }
  });
});

describe('Midtrans Snap expiry alignment & payment method mapping', () => {
  it('aligns Snap expiry seconds to remaining order hold and enforces 20s minimum', () => {
    const now = new Date('2026-12-30T03:00:00.000Z'); // 10:00:00 +0700
    expect(formatMidtransTimestamp(now)).toBe('2026-12-30 10:00:00 +0700');

    const res420 = computeSnapExpiry(new Date(now.getTime() + 420_000), now);
    expect(res420.remainingSeconds).toBe(420);
    expect(res420.expiry).toEqual({
      start_time: '2026-12-30 10:00:00 +0700',
      unit: 'seconds',
      duration: 420,
    });
    expect(res420.page_expiry).toEqual({ duration: 7, unit: 'minutes' });

    const res90 = computeSnapExpiry(new Date(now.getTime() + 90_000), now);
    expect(res90.expiry.duration).toBe(90);
    expect(res90.page_expiry.duration).toBe(5); // Midtrans minimum page_expiry

    expect(() => computeSnapExpiry(new Date(now.getTime() + 19_000), now)).toThrow(/20 detik|habis/i);
    expect(() => computeSnapExpiry(new Date(now.getTime() - 1_000), now)).toThrow(/habis/i);
  });

  it('maps known Midtrans payment types and extracts payment references cleanly', () => {
    expect(mapMidtransPaymentMethod('qris')).toBe('QRIS');
    expect(mapMidtransPaymentMethod('bank_transfer', 'bca')).toBe('VA_BCA');
    expect(mapMidtransPaymentMethod('bank_transfer', 'bni')).toBe('VA_BNI');
    expect(mapMidtransPaymentMethod('echannel')).toBe('VA_MANDIRI');
    expect(mapMidtransPaymentMethod('gopay')).toBe('GOPAY');
    expect(mapMidtransPaymentMethod('credit_card')).toBeNull();

    expect(
      extractMidtransPaymentRef({
        order_id: 'TXF-1',
        transaction_status: 'settlement',
        gross_amount: '10000.00',
        va_numbers: [{ bank: 'bca', va_number: '880112345678' }],
        transaction_id: 'mid-tx-1',
      }),
    ).toBe('880112345678');

    expect(
      extractMidtransPaymentRef({
        order_id: 'TXF-1',
        transaction_status: 'settlement',
        gross_amount: '10000.00',
        biller_code: '70012',
        bill_key: '99887766',
        transaction_id: 'mid-tx-2',
      }),
    ).toBe('70012-99887766');
  });

  it('switches URLs between sandbox and production cleanly', () => {
    expect(getMidtransUrls(false).snapApiUrl).toContain('app.sandbox.midtrans.com');
    expect(getMidtransUrls(false).coreApiUrl).toContain('api.sandbox.midtrans.com');
    expect(getMidtransUrls(true).snapApiUrl).toContain('app.midtrans.com');
    expect(getMidtransUrls(true).snapApiUrl).not.toContain('sandbox');
  });

  it('validates status_code consistency with transaction_status', async () => {
    const mod = await import('../src/services/midtrans');
    expect(mod.isConsistentMidtransStatusCode('200', 'settlement')).toBe(true);
    expect(mod.isConsistentMidtransStatusCode('201', 'pending')).toBe(true);
    expect(mod.isConsistentMidtransStatusCode('202', 'deny')).toBe(true);
    expect(mod.isConsistentMidtransStatusCode('407', 'expire')).toBe(true);
    expect(mod.isConsistentMidtransStatusCode('201', 'settlement')).toBe(false);
    expect(mod.isConsistentMidtransStatusCode('407', 'settlement')).toBe(false);
  });
});

describe('Midtrans HTTP client', () => {
  const saved = { ...env };
  afterEach(() => {
    Object.assign(env, saved);
    vi.unstubAllGlobals();
  });

  it('creates Snap transaction with Basic auth and item_details summing to gross_amount', async () => {
    env.PAYMENT_PROVIDER = 'midtrans';
    env.MIDTRANS_IS_PRODUCTION = 'false';
    env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-unit-test';
    env.MIDTRANS_CLIENT_KEY = 'SB-Mid-client-unit-test';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        token: 'snap-tok-123',
        redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-tok-123',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const now = new Date('2026-12-30T03:00:00.000Z');
    const result = await createMidtransSnapTransaction({
      orderCode: 'TXF-TEST0001',
      tierId: 'tier-1',
      tierName: 'Super Long Concert VIP Soundcheck Experience Pass Name Over Fifty Chars',
      unitPrice: 250000,
      quantity: 2,
      adminFee: 13000,
      totalAmount: 513000,
      customerName: 'Raka Pratama',
      customerEmail: 'peserta@tixflow.test',
      expiresAt: new Date(now.getTime() + 500_000),
      now,
    });

    expect(result).toEqual({
      token: 'snap-tok-123',
      redirectUrl: 'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-tok-123',
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://app.sandbox.midtrans.com/snap/v1/transactions');
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from('SB-Mid-server-unit-test:').toString('base64')}`,
    );
    const body = JSON.parse(init.body);
    expect(body.transaction_details).toEqual({ order_id: 'TXF-TEST0001', gross_amount: 513000 });
    expect(body.item_details[0].name.length).toBeLessThanOrEqual(50);
    const sum = body.item_details.reduce(
      (acc: number, item: { price: number; quantity: number }) => acc + item.price * item.quantity,
      0,
    );
    expect(sum).toBe(513000);
    expect(body.expiry.duration).toBe(500);
  });

  it('handles Midtrans status 404 cleanly as { found: false }', async () => {
    env.PAYMENT_PROVIDER = 'midtrans';
    env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-unit-test';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status_code: '404', status_message: "Transaction doesn't exist." }),
      }),
    );

    const status = await getMidtransTransactionStatus('TXF-MISSING');
    expect(status).toEqual({ found: false });
  });
});
