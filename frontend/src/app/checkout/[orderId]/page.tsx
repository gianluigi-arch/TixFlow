'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Ticket,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ErrorBanner, RoleGuardNotice, TicketCardSkeleton } from '@/components/StateViews';
import { useAuth } from '@/context/AuthContext';
import { ApiError, ordersApi } from '@/lib/api';
import { getEventVisuals } from '@/lib/eventVisuals';
import { formatCurrency, formatDateTime } from '@/lib/format';
import type { OrderItem, PaymentMethod, TicketItem } from '@/types/api';

declare global {
  interface Window {
    snap?: {
      pay: (
        snapToken: string,
        callbacks?: {
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        },
      ) => void;
    };
  }
}

interface SupportedChannel {
  id: string;
  label: string;
  badge: string;
  logoSrc: string;
}

const MAX_DISPLAY_HOLD_MS = 10 * 60 * 1000;

const SUPPORTED_CHANNELS: SupportedChannel[] = [
  { id: 'QRIS', label: 'QRIS Instant', badge: 'INSTAN', logoSrc: '/images/payments/qris.svg' },
  { id: 'VA_BCA', label: 'BCA VA', badge: 'VIRTUAL ACCOUNT', logoSrc: '/images/payments/bca.svg' },
  { id: 'VA_MANDIRI', label: 'Mandiri Bill', badge: 'VIRTUAL ACCOUNT', logoSrc: '/images/payments/mandiri.svg' },
  { id: 'VA_BNI', label: 'BNI VA', badge: 'VIRTUAL ACCOUNT', logoSrc: '/images/payments/bni.svg' },
  { id: 'GOPAY', label: 'GoPay', badge: 'E-WALLET', logoSrc: '/images/payments/gopay.svg' },
];

const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  QRIS: 'QRIS Instant',
  VA_BCA: 'BCA Virtual Account',
  VA_MANDIRI: 'Mandiri Virtual Account',
  VA_BNI: 'BNI Virtual Account',
  GOPAY: 'GoPay',
  OVO: 'OVO',
};

function formatPaymentMethodDisplay(order: OrderItem): string {
  if (order.totalAmount === 0 || order.providerStatus === 'free_issuance') {
    return 'Tiket Gratis (Rp 0)';
  }
  if (order.paymentMethod && PAYMENT_METHOD_LABEL[order.paymentMethod]) {
    return PAYMENT_METHOD_LABEL[order.paymentMethod];
  }
  if (order.providerPaymentType) {
    return order.providerPaymentType.replace(/_/g, ' ').toUpperCase();
  }
  return 'Midtrans Snap';
}

function loadMidtransSnapScript(snapJsUrl: string, clientKey: string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-tixflow-snap="true"]`,
    );
    if (existing) {
      const matchesConfig =
        existing.src === snapJsUrl && existing.dataset.clientKey === clientKey;
      if (matchesConfig && existing.dataset.loaded === 'true' && window.snap?.pay) {
        resolve(true);
        return;
      }
      if (matchesConfig && existing.dataset.loaded !== 'error') {
        existing.addEventListener('load', () => resolve(Boolean(window.snap?.pay)), { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        return;
      }
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = snapJsUrl;
    script.async = true;
    script.dataset.clientKey = clientKey;
    script.dataset.tixflowSnap = 'true';
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve(Boolean(window.snap?.pay));
    };
    script.onerror = () => {
      script.dataset.loaded = 'error';
      script.remove();
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

function formatCountdown(ms: number): string {
  const clamped = Math.min(MAX_DISPLAY_HOLD_MS, Math.max(0, ms));
  const safe = Math.floor(clamped / 1000);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function CheckoutStepper({ activeStep }: { activeStep: 2 | 3 }) {
  const steps = [
    { num: 1, label: 'Pilih Kursi' },
    { num: 2, label: 'Pembayaran' },
    { num: 3, label: 'E-Ticket' },
  ] as const;

  return (
    <div className="flex flex-wrap items-center gap-2.5 sm:gap-4" aria-label="Tahapan checkout">
      {steps.map((step, idx) => {
        const isCompleted = step.num < activeStep;
        const isActive = step.num === activeStep;
        return (
          <div key={step.num} className="flex items-center gap-2.5 sm:gap-4">
            <div className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition ${
                  isCompleted
                    ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] ring-1 ring-[var(--status-success-border)]'
                    : isActive
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)] shadow-sm'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] ring-1 ring-[var(--border-default)]'
                }`}
              >
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  step.num
                )}
              </span>
              <span
                className={`text-xs font-semibold ${
                  isActive
                    ? 'text-[var(--text-primary)]'
                    : isCompleted
                      ? 'text-[var(--text-secondary)]'
                      : 'text-[var(--text-muted)]'
                }`}
              >
                {step.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={`hidden h-px w-8 sm:block ${
                  step.num < activeStep
                    ? 'bg-[var(--status-success-border)]'
                    : 'bg-[var(--border-default)]'
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function CheckoutPage() {
  const params = useParams<{ orderId: string }>();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const orderId = params?.orderId;

  const [order, setOrder] = useState<OrderItem | null>(null);
  const [issuedTickets, setIssuedTickets] = useState<TicketItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const [isOpeningSnap, setIsOpeningSnap] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number>(0);

  const expirySyncStateRef = useRef<{ attempts: number; lastAttemptAt: number }>({
    attempts: 0,
    lastAttemptAt: 0,
  });

  const applyOrderState = useCallback((nextOrder: OrderItem, nextTickets?: TicketItem[]) => {
    setOrder(nextOrder);
    const ticketsList =
      nextTickets && nextTickets.length > 0
        ? nextTickets
        : nextOrder.tickets && nextOrder.tickets.length > 0
          ? nextOrder.tickets
          : nextOrder.ticket
            ? [nextOrder.ticket]
            : [];
    setIssuedTickets(ticketsList);
    setRemainingMs(new Date(nextOrder.expiresAt).getTime() - Date.now());
  }, []);

  const loadOrder = useCallback(async () => {
    if (!orderId) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await ordersApi.getById(orderId);
      applyOrderState(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Gagal memuat data pesanan.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [orderId, applyOrderState]);

  const syncWithProvider = useCallback(
    async (options?: { pollForSettlement?: boolean; silentIfUnavailable?: boolean }) => {
      if (!orderId) return;
      setIsSyncing(true);
      setActionError(null);
      try {
        const maxAttempts = options?.pollForSettlement ? 3 : 1;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const res = await ordersApi.sync(orderId);
          applyOrderState(res.order, res.tickets);
          if (res.order.status !== 'PENDING_PAYMENT') {
            setInfoNotice(null);
            return;
          }
          if (attempt < maxAttempts - 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 2000));
          }
        }
        if (options?.pollForSettlement) {
          setInfoNotice(
            'Pembayaran sedang diverifikasi Midtrans. Klik "Cek Status Pembayaran" beberapa detik lagi jika belum berubah.',
          );
        }
      } catch (err) {
        if (options?.silentIfUnavailable && err instanceof ApiError && err.status === 503) {
          await loadOrder();
          return;
        }
        setActionError(
          err instanceof ApiError
            ? err.message
            : 'Gagal menyinkronkan status pembayaran.',
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [orderId, applyOrderState, loadOrder],
  );

  useEffect(() => {
    expirySyncStateRef.current = { attempts: 0, lastAttemptAt: 0 };
  }, [orderId]);

  useEffect(() => {
    if (authLoading) return;
    if (user?.role === 'PARTICIPANT') {
      void loadOrder();
    } else {
      setIsLoading(false);
    }
  }, [authLoading, user, loadOrder]);

  useEffect(() => {
    if (!order || order.status !== 'PENDING_PAYMENT') return;

    const tick = () => {
      const diff = new Date(order.expiresAt).getTime() - Date.now();
      setRemainingMs(diff);
      if (diff <= 0) {
        const nowTs = Date.now();
        const state = expirySyncStateRef.current;
        // Bounded retries (max 3 attempts spaced 3s apart) handle minor browser-vs-DB clock skew safely.
        if (state.attempts < 3 && nowTs - state.lastAttemptAt >= 3000) {
          state.attempts += 1;
          state.lastAttemptAt = nowTs;
          void syncWithProvider({ silentIfUnavailable: true });
        }
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [order, syncWithProvider]);

  const handleOpenMidtransSnap = async () => {
    if (!order || isOpeningSnap || isCancelling) return;
    setIsOpeningSnap(true);
    setActionError(null);
    setInfoNotice(null);

    try {
      const snap = await ordersApi.createSnapToken(order.id);
      const loaded = await loadMidtransSnapScript(snap.snapJsUrl, snap.clientKey);

      if (loaded && window.snap?.pay) {
        window.snap.pay(snap.snapToken, {
          onSuccess: () => {
            setInfoNotice('Menyinkronkan konfirmasi pembayaran dari Midtrans...');
            void syncWithProvider({ pollForSettlement: true });
          },
          onPending: () => {
            setInfoNotice(
              'Instruksi pembayaran dibuat di Midtrans. Selesaikan di Midtrans Simulator lalu klik Cek Status Pembayaran.',
            );
            void syncWithProvider();
          },
          onError: () => {
            setActionError(
              'Transaksi ditolak atau gagal di Midtrans. Anda dapat mencoba metode lain selama batas waktu masih berlaku.',
            );
            void syncWithProvider();
          },
          onClose: () => {
            void syncWithProvider();
          },
        });
      } else {
        window.open(snap.snapRedirectUrl, '_blank', 'noopener,noreferrer');
        setInfoNotice(
          'Halaman pembayaran Midtrans dibuka di tab baru. Setelah selesai, klik Cek Status Pembayaran di bawah.',
        );
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Gagal membuka sesi pembayaran Midtrans Snap.',
      );
      if (err instanceof ApiError && err.status === 409) {
        await loadOrder();
      }
    } finally {
      setIsOpeningSnap(false);
    }
  };

  const handleCancel = async () => {
    if (!order || isOpeningSnap || isCancelling) return;
    setIsCancelling(true);
    setActionError(null);
    try {
      const updated = await ordersApi.cancel(order.id);
      applyOrderState(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Gagal membatalkan pesanan.',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const eventInfo = order?.tier?.event;
  const visuals = useMemo(
    () => (eventInfo?.title ? getEventVisuals(eventInfo.title) : null),
    [eventInfo?.title],
  );
  const isUrgent = remainingMs > 0 && remainingMs < 2 * 60 * 1000;

  if (authLoading || isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 pb-16 pt-24 sm:px-6">
        <TicketCardSkeleton />
        <TicketCardSkeleton />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="unauthenticated"
          requiredRole="PARTICIPANT"
          redirectPath={`/checkout/${orderId || ''}`}
        />
      </div>
    );
  }

  if (user.role !== 'PARTICIPANT') {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="forbidden"
          requiredRole="PARTICIPANT"
          redirectPath={`/checkout/${orderId || ''}`}
        />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-16 pt-28 sm:px-6">
        <ErrorBanner
          title="Pesanan Tidak Tersedia"
          message={error || 'Pesanan tidak ditemukan.'}
          onRetry={() => void loadOrder()}
        />
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Katalog
        </Link>
      </div>
    );
  }

  // ================= STATE: PAID (SUCCESS BENTO RECEIPT) =================
  if (order.status === 'PAID') {
    const displayTickets =
      issuedTickets.length > 0
        ? issuedTickets
        : order.tickets && order.tickets.length > 0
          ? order.tickets
          : order.ticket
            ? [order.ticket]
            : [];

    return (
      <div className="mx-auto max-w-4xl px-4 pb-16 pt-24 sm:px-6">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide text-[var(--text-primary)] sm:text-4xl">
            Checkout Selesai
          </h1>
          <CheckoutStepper activeStep={3} />
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* Left: Confirmation & Ticket Meta Bento */}
          <div className="rounded-[24px] border border-[var(--status-success-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] md:col-span-7">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--status-success-text)]">
                  {order.totalAmount === 0 ? 'Tiket Gratis Terkonfirmasi' : 'Pembayaran Terverifikasi'}
                </p>
                <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-[var(--text-primary)]">
                  {(order.quantity ?? 1) > 1
                    ? `${order.quantity} E-Ticket Anda Sudah Terbit`
                    : 'E-Ticket Anda Sudah Terbit'}
                </h2>
              </div>
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-xs">
              <div className="col-span-2">
                <dt className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Konser
                </dt>
                <dd className="mt-0.5 font-display text-xl font-bold uppercase tracking-wide text-[var(--text-primary)]">
                  {eventInfo?.title || 'Konser TixFlow'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Kategori
                </dt>
                <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                  {order.tier?.name}
                </dd>
              </div>
              {order.seatNumber && (
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Nomor Kursi
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm font-bold text-[var(--accent-primary-ink)]">
                    {order.seatNumber}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Metode Bayar
                </dt>
                <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                  {formatPaymentMethodDisplay(order)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Total Dibayar
                </dt>
                <dd className="mt-0.5 font-mono font-bold text-[var(--status-success-text)]">
                  {formatCurrency(order.totalAmount)}
                </dd>
              </div>
              <div className="col-span-2 border-t border-[var(--border-default)] pt-3">
                <dt className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Referensi Pembayaran
                </dt>
                <dd className="mt-0.5 break-all font-mono text-[var(--text-secondary)]">
                  {order.orderCode} • {order.paymentRef || '-'}
                </dd>
              </div>
            </dl>

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Link
                href="/my-tickets"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 text-xs font-bold uppercase tracking-[0.12em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                Tiket Saya
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                Kembali ke Katalog
              </Link>
            </div>
          </div>

          {/* Right: QR E-Ticket Preview Bento (quiet zone locked to pure #FFFFFF) */}
          <div className="flex flex-col items-center justify-center rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center shadow-[var(--shadow-card)] md:col-span-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--accent-primary-ink)]">
              QR Check-in Gerbang {displayTickets.length > 1 ? `(${displayTickets.length} Tiket)` : ''}
            </p>
            <div className="mt-4 w-full space-y-4">
              {displayTickets.map((t, idx) => (
                <div key={t.id} className="flex flex-col items-center">
                  {displayTickets.length > 1 && (
                    <span className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Tiket #{idx + 1}
                    </span>
                  )}
                  <div className="rounded-xl border border-[#DDD5C9] bg-white p-3 shadow-md">
                    <QRCodeSVG
                      value={t.ticketCode}
                      size={displayTickets.length > 1 ? 132 : 172}
                      level="M"
                      includeMargin
                      bgColor="#FFFFFF"
                      fgColor="#1E1D1B"
                    />
                  </div>
                  <p className="mt-2 break-all font-mono text-[11px] text-[var(--text-secondary)]">
                    {t.ticketCode}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Seluruh QR E-Ticket tersimpan otomatis di menu Tiket Saya.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ================= STATE: EXPIRED / CANCELLED =================
  if (order.status === 'EXPIRED' || order.status === 'CANCELLED') {
    const isExpired = order.status === 'EXPIRED';
    return (
      <div className="mx-auto max-w-xl px-4 pb-16 pt-28 sm:px-6">
        <div className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center shadow-[var(--shadow-card)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]">
            <XCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--status-danger-text)]">
            {isExpired ? 'Waktu Pembayaran Habis' : 'Pesanan Dibatalkan'}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold uppercase tracking-wide text-[var(--text-primary)]">
            {isExpired ? 'Hold Kursi Telah Berakhir' : 'Kursi Telah Dilepas Kembali'}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
            Order{' '}
            <span className="font-mono text-[var(--text-primary)]">{order.orderCode}</span>{' '}
            {order.seatNumber ? `(kursi ${order.seatNumber})` : ''} sudah{' '}
            {isExpired ? 'kedaluwarsa melewati batas 10 menit' : 'dibatalkan'}. Kuota dan
            kursi otomatis dikembalikan.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {eventInfo?.id && (
              <Link
                href={`/events/${eventInfo.id}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-6 text-xs font-bold uppercase tracking-[0.12em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
              >
                Pesan Ulang
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
            >
              Kembali ke Katalog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ================= STATE: PENDING_PAYMENT (MIDTRANS SNAP BENTO CHECKOUT) =================
  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-24 sm:px-6">
      {/* Top Utility Row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() =>
            eventInfo?.id ? router.push(`/events/${eventInfo.id}`) : router.push('/')
          }
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary-ink)] transition hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Kembali ke Detail Konser
        </button>

        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-xs text-[var(--text-muted)] sm:inline-flex">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Midtrans Snap Verified
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold tabular-nums ${
              isUrgent
                ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                : 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {formatCountdown(remainingMs)}
          </span>
        </div>
      </div>

      {/* Title + Horizontal 3-Step Progress */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide text-[var(--text-primary)] sm:text-4xl">
            Checkout
          </h1>
          <div className="mt-2">
            <CheckoutStepper activeStep={2} />
          </div>
        </div>
        <p className="font-mono text-[11px] text-[var(--text-muted)]">
          Order <span className="text-[var(--text-primary)]">{order.orderCode}</span>
        </p>
      </div>

      {actionError && (
        <div className="mb-4">
          <ErrorBanner title="Proses Pembayaran Gagal" message={actionError} />
        </div>
      )}

      {infoNotice && (
        <div
          role="status"
          className="mb-4 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warning-text)]"
        >
          {infoNotice}
        </div>
      )}

      {/* Main 2-Column Bento Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: 3 Compact Stacked Bento Tiles */}
        <div className="space-y-4 lg:col-span-7">
          {/* Bento Tile 1: Info Pemesan */}
          <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                Data Pemesan
              </h2>
              <span className="rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--status-success-text)]">
                Terverifikasi
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Nama Lengkap
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                  {user.name}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Email E-Ticket
                </p>
                <p className="mt-0.5 truncate text-sm font-medium text-[var(--text-primary)]">
                  {user.email}
                </p>
              </div>
            </div>
          </section>

          {/* Bento Tile 2: Kanal Pembayaran Midtrans Snap */}
          <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                Kanal Pembayaran Midtrans Snap
              </h2>
              <span className="shrink-0 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-primary-ink)]">
                SANDBOX GATEWAY
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {SUPPORTED_CHANNELS.map((ch) => (
                <div
                  key={ch.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3"
                >
                  {/* Keep official payment SVG badge pure white for brand fidelity */}
                  <span className="inline-flex h-8 w-fit min-w-[68px] items-center justify-center rounded-lg border border-[#DDD5C9] bg-white px-2.5 shadow-sm">
                    <img
                      src={ch.logoSrc}
                      alt={ch.label}
                      className="h-4 w-auto max-w-[76px] object-contain"
                    />
                  </span>
                  <div className="mt-3">
                    <p className="text-xs font-bold text-[var(--text-primary)]">{ch.label}</p>
                    <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      {ch.badge}
                    </p>
                  </div>
                </div>
              ))}
              <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent-primary-ink)]">
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="mt-3">
                  <p className="text-xs font-bold text-[var(--text-primary)]">Kartu &amp; Bank Lain</p>
                  <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    VIA SNAP POPUP
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Bento Tile 3: Alur Midtrans Snap Sandbox */}
          <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                Cara Pembayaran (Midtrans Sandbox)
              </h2>
              <span className="font-mono text-[10px] font-semibold text-[var(--accent-primary-ink)]">
                {formatCurrency(order.totalAmount)}
              </span>
            </div>

            <div className="mt-3 space-y-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              <p>
                Pembayaran diproses aman melalui <strong className="text-[var(--text-primary)]">Midtrans Snap Sandbox</strong>.
                Klik <strong className="text-[var(--text-primary)]">Bayar via Midtrans Snap</strong> pada panel{' '}
                <strong className="text-[var(--text-primary)]">Ringkasan Pesanan</strong> untuk
                memilih QRIS, Virtual Account, GoPay, atau Kartu Kredit sesuai sisa waktu hold 10 menit.
              </p>
              <p>
                Untuk menyelesaikan pembayaran uji coba (QRIS / Virtual Account), gunakan{' '}
                <a
                  href="https://simulator.sandbox.midtrans.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary-ink)] underline-offset-2 hover:underline"
                >
                  Midtrans Payment Simulator
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                . E-Ticket QR diterbitkan otomatis setelah konfirmasi webhook / sinkronisasi server Midtrans.
              </p>
            </div>
          </section>
        </div>

        {/* Right Column: Order Summary Bento Card */}
        <aside className="lg:col-span-5">
          <div className="sticky top-20 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Ringkasan Pesanan
            </h2>

            {/* Concert Product Row */}
            <div className="mt-4 flex gap-3.5 border-b border-[var(--border-default)] pb-5">
              {visuals && (
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]">
                  <img
                    src={visuals.coverSrc}
                    alt={eventInfo?.title || 'Poster konser'}
                    className="h-full w-full object-cover object-center"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--accent-primary-ink)]">
                  {visuals?.scopeLabel || 'KONSER'}
                </p>
                <h3 className="mt-0.5 line-clamp-2 font-display text-xl font-bold uppercase leading-tight tracking-wide text-[var(--text-primary)]">
                  {eventInfo?.title}
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <span>{order.tier?.name}</span>
                  {order.seatNumber && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-primary-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-primary-ink)]">
                      <Armchair className="h-3 w-3" aria-hidden="true" />
                      {order.seatNumber}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Venue & Schedule Compact Meta */}
            <div className="space-y-2 border-b border-[var(--border-default)] py-4 text-xs text-[var(--text-secondary)]">
              {eventInfo?.eventDate && (
                <p className="flex items-center gap-2">
                  <CalendarDays
                    className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <span>{formatDateTime(eventInfo.eventDate)}</span>
                </p>
              )}
              {eventInfo?.location && (
                <p className="flex items-center gap-2">
                  <MapPin
                    className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <span className="truncate">{eventInfo.location}</span>
                </p>
              )}
            </div>

            {/* Price Breakdown */}
            <dl className="space-y-2.5 border-b border-[var(--border-default)] py-4 text-xs">
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <dt>Subtotal ({order.quantity ?? 1} Tiket)</dt>
                <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                  {formatCurrency(order.amount)}
                </dd>
              </div>
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <dt>Biaya Layanan (2,5%)</dt>
                <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                  {formatCurrency(order.adminFee)}
                </dd>
              </div>
              <div className="flex items-center justify-between pt-2">
                <dt className="text-sm font-bold text-[var(--text-primary)]">Total</dt>
                <dd className="font-mono text-2xl font-bold tabular-nums text-[var(--accent-primary-ink)]">
                  {formatCurrency(order.totalAmount)}
                </dd>
              </div>
            </dl>

            {/* Primary Rounded CTA + Sync + Cancel */}
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                disabled={isOpeningSnap || isCancelling || remainingMs <= 0}
                onClick={() => void handleOpenMidtransSnap()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 text-xs font-extrabold uppercase tracking-[0.1em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isOpeningSnap ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Membuka Midtrans Snap...
                  </>
                ) : (
                  <>
                    <span>Bayar via Midtrans Snap</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSyncing || isOpeningSnap || isCancelling}
                onClick={() => void syncWithProvider()}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isSyncing ? 'Memeriksa Status...' : 'Cek Status Pembayaran'}
              </button>

              <button
                type="button"
                disabled={isOpeningSnap || isCancelling}
                onClick={() => void handleCancel()}
                className="flex min-h-[40px] w-full items-center justify-center rounded-full border border-[var(--border-default)] bg-transparent px-4 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-text)] disabled:opacity-50"
              >
                {isCancelling ? 'Membatalkan...' : 'Batalkan & Lepas Kursi'}
              </button>
            </div>

            {/* 3-Column Trust Mini-Bento Strip */}
            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-[var(--border-default)] pt-5 text-center">
              <div className="flex flex-col items-center gap-1.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--accent-primary-ink)]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-[10px] font-medium leading-tight text-[var(--text-muted)]">
                  Hold 10 Menit
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--status-success-text)]">
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-[10px] font-medium leading-tight text-[var(--text-muted)]">
                  Webhook Verified
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--status-warning-text)]">
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-[10px] font-medium leading-tight text-[var(--text-muted)]">
                  Auto Release
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
