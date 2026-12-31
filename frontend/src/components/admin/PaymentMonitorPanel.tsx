'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Loader2,
  RefreshCw,
  Search,
  Wallet,
} from 'lucide-react';
import { adminApi, ApiError } from '@/lib/api';
import { formatCurrency, formatShortDate } from '@/lib/format';
import type {
  AdminPaymentItem,
  AdminPaymentSummary,
  EventItem,
  OrderStatus,
  PaymentChannel,
} from '@/types/api';

interface PaymentMonitorPanelProps {
  isSuperAdmin: boolean;
  events: EventItem[];
  initialEventId?: string;
}

const CHANNEL_LABEL: Record<PaymentChannel, string> = {
  GOPAY: 'GoPay',
  QRIS: 'QRIS',
  VA_BCA: 'BCA VA',
  VA_MANDIRI: 'Mandiri VA',
  VA_BNI: 'BNI VA',
  OVO: 'OVO',
  FREE: 'Gratis (Rp 0)',
  OTHER: 'Lainnya (Midtrans)',
};

const STATUS_BADGE: Record<OrderStatus, { label: string; cls: string }> = {
  PAID: {
    label: 'LUNAS',
    cls: 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]',
  },
  PENDING_PAYMENT: {
    label: 'MENUNGGU',
    cls: 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
  },
  EXPIRED: {
    label: 'KEDALUWARSA',
    cls: 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-muted)]',
  },
  CANCELLED: {
    label: 'DIBATALKAN',
    cls: 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]',
  },
};

export function PaymentMonitorPanel({
  isSuperAdmin,
  events,
  initialEventId = '',
}: PaymentMonitorPanelProps) {
  const [eventId, setEventId] = useState(initialEventId);
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [channel, setChannel] = useState<PaymentChannel | ''>('');
  const [onlyReconciliation, setOnlyReconciliation] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [summary, setSummary] = useState<AdminPaymentSummary | null>(null);
  const [orders, setOrders] = useState<AdminPaymentItem[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const listReqIdRef = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadSummary = useCallback(async () => {
    try {
      const sumRes = await adminApi.paymentSummary(eventId || undefined);
      setSummary(sumRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat ringkasan pembayaran.');
    }
  }, [eventId]);

  const loadOrders = useCallback(async () => {
    const reqId = ++listReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const listRes = await adminApi.listPayments({
        eventId: eventId || undefined,
        status: status || undefined,
        paymentMethod: channel || undefined,
        needsReconciliation: onlyReconciliation ? true : undefined,
        search: debouncedSearch || undefined,
        page,
        limit: 20,
      });
      if (reqId !== listReqIdRef.current) return;
      setOrders(listRes.orders);
      setPagination(listRes.pagination);
    } catch (err) {
      if (reqId !== listReqIdRef.current) return;
      setError(err instanceof ApiError ? err.message : 'Gagal memuat data pembayaran.');
    } finally {
      if (reqId === listReqIdRef.current) setLoading(false);
    }
  }, [eventId, status, channel, onlyReconciliation, debouncedSearch, page]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const loadData = async () => {
    await Promise.all([loadSummary(), loadOrders()]);
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
              {isSuperAdmin ? 'Monitor Pembayaran & Rekonsiliasi' : 'Riwayat Transaksi Event Saya'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isSuperAdmin
                ? 'Pantau aliran transaksi lintas seluruh event, kanal bayar Midtrans (GoPay, QRIS, VA), Hak EO vs Biaya Layanan Platform, dan anomali rekonsiliasi.'
                : 'Pantau status pembayaran dan metode bayar tiket untuk event yang Anda kelola (nominal Hak Penyelenggara).'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--bg-subtle)] px-4 text-xs font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Segarkan
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--status-danger-text)]"
        >
          {error}
        </div>
      )}

      {/* KPI Row */}
      {summary && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {isSuperAdmin && summary.totals.grossRevenue !== undefined && (
            <div className="rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Total Masuk (Bruto)
              </p>
              <p className="mt-2 font-mono text-xl font-extrabold text-[var(--text-primary)]">
                {formatCurrency(summary.totals.grossRevenue)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {summary.totals.paidOrders} transaksi lunas
              </p>
            </div>
          )}

          <div className="rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Hak Penyelenggara (EO)
            </p>
            <p className="mt-2 font-mono text-xl font-extrabold text-[var(--accent-primary-ink)]">
              {formatCurrency(summary.totals.organizerRevenue)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {summary.totals.paidOrders} order lunas
            </p>
          </div>

          {isSuperAdmin && summary.totals.platformFeeRevenue !== undefined ? (
            <div className="rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Biaya Layanan Platform
              </p>
              <p className="mt-2 font-mono text-xl font-extrabold text-[var(--status-success-text)]">
                {formatCurrency(summary.totals.platformFeeRevenue)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Fee layanan 2,5% terkumpul
              </p>
            </div>
          ) : (
            <div className="rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Menunggu Pembayaran
              </p>
              <p className="mt-2 font-mono text-xl font-extrabold text-[var(--status-warning-text)]">
                {summary.totals.pendingOrders}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Order dalam hold 10 menit
              </p>
            </div>
          )}

          <div className="rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Perlu Rekonsiliasi
            </p>
            <p
              className={`mt-2 font-mono text-xl font-extrabold ${
                summary.totals.needsReconciliationCount > 0
                  ? 'text-[var(--status-danger-text)]'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {summary.totals.needsReconciliationCount}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {summary.totals.pendingOrders} pending • {summary.totals.expiredOrCancelledOrders}{' '}
              batal/expired
            </p>
          </div>
        </div>
      )}

      {/* Channel Breakdown Strip */}
      {summary && summary.byPaymentMethod.length > 0 && (
        <div className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="mb-3 flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[var(--accent-primary-ink)]" aria-hidden="true" />
            <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[var(--text-primary)]">
              Distribusi Kanal Pembayaran (Lunas)
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {summary.byPaymentMethod.map((item) => (
              <button
                key={item.method}
                type="button"
                onClick={() => {
                  if (channel === item.method) {
                    setChannel('');
                    setStatus('');
                  } else {
                    setChannel(item.method);
                    setStatus('PAID');
                  }
                  setPage(1);
                }}
                className={`rounded-2xl border p-3 text-left transition ${
                  channel === item.method
                    ? 'border-[var(--surface-ink)] bg-[var(--bg-subtle)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    {CHANNEL_LABEL[item.method]}
                  </span>
                  <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--text-secondary)]">
                    {item.count}×
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-xs font-extrabold text-[var(--accent-primary-ink)]">
                  {formatCurrency(
                    isSuperAdmin && item.totalAmount !== undefined ? item.totalAmount : item.amount,
                  )}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Per-event summary for SUPER_ADMIN when viewing all events */}
      {isSuperAdmin && summary?.byEvent && summary.byEvent.length > 0 && !eventId && (
        <div className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="mb-3 flex items-center gap-2">
            <Banknote className="h-4 w-4 text-[var(--accent-primary-ink)]" aria-hidden="true" />
            <h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[var(--text-primary)]">
              Aliran Dana per Event
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Event &amp; Pengelola</th>
                  <th className="px-2 py-2 text-right">Lunas</th>
                  <th className="px-2 py-2 text-right">Hak EO</th>
                  <th className="px-2 py-2 text-right">Platform Fee</th>
                  <th className="px-2 py-2 text-right">Bruto</th>
                  <th className="pl-2 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {summary.byEvent.map((ev) => (
                  <tr key={ev.eventId} className="hover:bg-[var(--bg-elevated)]">
                    <td className="py-2.5 pr-3">
                      <p className="font-bold text-[var(--text-primary)]">{ev.title}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        EO: {ev.managerName || 'Belum ditugaskan'}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono">{ev.paidOrders}</td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-[var(--accent-primary-ink)]">
                      {formatCurrency(ev.organizerRevenue)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[var(--status-success-text)]">
                      {formatCurrency(ev.platformFeeRevenue)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-[var(--text-primary)]">
                      {formatCurrency(ev.grossRevenue)}
                    </td>
                    <td className="pl-2 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEventId(ev.eventId);
                          setPage(1);
                        }}
                        className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[10px] font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                      >
                        Filter
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Filter Bar & Ledger */}
      <div className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <select
            aria-label="Filter Event"
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          >
            <option value="">Semua Event</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as OrderStatus | '');
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          >
            <option value="">Semua Status</option>
            <option value="PAID">Lunas (PAID)</option>
            <option value="PENDING_PAYMENT">Menunggu Bayar</option>
            <option value="EXPIRED">Kedaluwarsa</option>
            <option value="CANCELLED">Dibatalkan</option>
          </select>

          <select
            aria-label="Filter Metode Pembayaran"
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value as PaymentChannel | '');
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          >
            <option value="">Semua Kanal</option>
            {(Object.keys(CHANNEL_LABEL) as PaymentChannel[]).map((ch) => (
              <option key={ch} value={ch}>
                {CHANNEL_LABEL[ch]}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Order, email, ID Midtrans..."
              className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setOnlyReconciliation((v) => !v);
              setPage(1);
            }}
            className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
              onlyReconciliation
                ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                : 'border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Rekonsiliasi
          </button>
        </div>

        {/* Orders List */}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Memuat riwayat transaksi...
          </div>
        ) : orders.length === 0 ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">
            Belum ada transaksi yang sesuai filter.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {orders.map((ord) => {
              const badge = STATUS_BADGE[ord.status];
              return (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-[var(--text-primary)]">
                          {ord.orderCode}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
                          {CHANNEL_LABEL[ord.channel]}
                          {ord.channel === 'OTHER' && ord.providerPaymentType
                            ? ` (${ord.providerPaymentType})`
                            : ''}
                        </span>
                      </div>
                      <p className="mt-1 font-bold text-[var(--text-primary)]">
                        {ord.event.title} — {ord.tier.name}
                        {ord.seatNumber ? ` (Kursi ${ord.seatNumber})` : ` (${ord.quantity}×)`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        Pembeli: {ord.buyer.name} ({ord.buyer.email})
                        {ord.event.managerName ? ` • EO: ${ord.event.managerName}` : ''}
                      </p>
                    </div>

                    <div className="text-right font-mono">
                      <p className="text-sm font-extrabold text-[var(--accent-primary-ink)]">
                        {formatCurrency(
                          isSuperAdmin && ord.totalAmount !== undefined
                            ? ord.totalAmount
                            : ord.amount,
                        )}
                      </p>
                      {isSuperAdmin && ord.adminFee !== undefined && (
                        <p className="text-[10px] text-[var(--text-muted)]">
                          EO {formatCurrency(ord.amount)} + Fee {formatCurrency(ord.adminFee)}
                        </p>
                      )}
                      <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                        {ord.paidAt
                          ? `Lunas ${formatShortDate(ord.paidAt)}`
                          : `Dibuat ${formatShortDate(ord.createdAt)}`}
                      </p>
                    </div>
                  </div>

                  {(ord.providerTransactionId || ord.paymentRef || ord.reconciliationNote) && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-dashed border-[var(--border-default)] pt-2 font-mono text-[10px] text-[var(--text-muted)]">
                      {ord.providerTransactionId && (
                        <span>Midtrans TX: {ord.providerTransactionId}</span>
                      )}
                      {ord.paymentRef && <span>Ref: {ord.paymentRef}</span>}
                      {ord.providerStatus && <span>Status GW: {ord.providerStatus}</span>}
                      <span>E-Ticket terbit: {ord.ticketCount}</span>
                    </div>
                  )}

                  {ord.reconciliationNote && (
                    <div className="mt-2 flex items-start gap-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[11px] font-medium text-[var(--status-danger-text)]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Rekonsiliasi: {ord.reconciliationNote}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-xs text-[var(--text-secondary)]">
            <span>
              Halaman {pagination.page} / {pagination.totalPages} ({pagination.total} order)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-3 font-bold disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-3 font-bold disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
