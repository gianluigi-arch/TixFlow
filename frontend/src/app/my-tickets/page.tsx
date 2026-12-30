'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Armchair, ArrowRight, Clock, RefreshCw, Ticket } from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  RoleGuardNotice,
  TicketCardSkeleton,
} from '@/components/StateViews';
import { ScrollReveal } from '@/components/ScrollReveal';
import { TicketCard } from '@/components/TicketCard';
import { useAuth } from '@/context/AuthContext';
import { ApiError, ordersApi, ticketsApi } from '@/lib/api';
import { formatCurrency } from '@/lib/format';
import type { OrderItem, TicketItem, TicketStatus } from '@/types/api';

type FilterTab = 'ALL' | TicketStatus;

export default function MyTicketsPage() {
  const { user, isLoading: authLoading } = useAuth();

  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>('ALL');

  const loadTickets = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [ticketData, orderData] = await Promise.all([
        ticketsApi.myTickets(),
        ordersApi.myOrders().catch(() => [] as OrderItem[]),
      ]);
      setTickets(ticketData);
      setOrders(orderData);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat tiket Anda. Silakan coba lagi.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleCancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await ordersApi.cancel(orderId);
      await loadTickets();
    } finally {
      setCancellingId(null);
    }
  };

  const pendingOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'PENDING_PAYMENT' &&
          new Date(o.expiresAt).getTime() > Date.now(),
      ),
    [orders],
  );

  useEffect(() => {
    if (authLoading) {
      return;
    }
    if (user?.role === 'PARTICIPANT') {
      void loadTickets();
    } else {
      setIsLoading(false);
    }
  }, [authLoading, user, loadTickets]);

  const filteredTickets = useMemo(() => {
    if (filter === 'ALL') {
      return tickets;
    }
    return tickets.filter((t) => t.status === filter);
  }, [tickets, filter]);

  if (authLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 pb-12 pt-24 sm:px-6">
        <TicketCardSkeleton />
        <TicketCardSkeleton />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="unauthenticated"
          requiredRole="PARTICIPANT"
          redirectPath="/my-tickets"
        />
      </div>
    );
  }

  if (user.role !== 'PARTICIPANT') {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="forbidden"
          requiredRole="PARTICIPANT"
          redirectPath="/my-tickets"
        />
      </div>
    );
  }

  const filterTabs: Array<{ value: FilterTab; label: string; count: number }> = [
    { value: 'ALL', label: 'SEMUA', count: tickets.length },
    {
      value: 'VALID',
      label: 'VALID',
      count: tickets.filter((t) => t.status === 'VALID').length,
    },
    {
      value: 'USED',
      label: 'SUDAH MASUK',
      count: tickets.filter((t) => t.status === 'USED').length,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 pb-14 pt-24 sm:px-6">
      <div className="mb-7 flex flex-col gap-4 border-b border-[var(--border-default)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-default)] bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
            <Ticket className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent-primary-ink)]">
              Koleksi Tiket
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold uppercase tracking-wide text-[var(--text-primary)] sm:text-4xl">
              Tiket Saya
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Tunjukkan tiket digital dan kode QR di bawah kepada panitia saat memasuki gerbang.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadTickets()}
          disabled={isLoading}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Muat Ulang
        </button>
      </div>

      {/* Active Pending Payment Orders Banner */}
      {!isLoading && pendingOrders.length > 0 && (
        <section
          aria-label="Pesanan menunggu pembayaran"
          className="mb-7 space-y-3"
        >
          <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--status-warning-text)]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Menunggu Pembayaran ({pendingOrders.length})
          </p>
          {pendingOrders.map((ord, idx) => (
            <ScrollReveal key={ord.id} delay={Math.min(idx * 0.06, 0.24)} y={18}>
              <div className="flex flex-col gap-4 rounded-[22px] border border-[var(--status-warning-border)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-[var(--status-warning-text)]">
                      {ord.orderCode}
                    </span>
                    {ord.seatNumber && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--text-primary)]">
                        <Armchair
                          className="h-3 w-3 text-[var(--accent-primary-ink)]"
                          aria-hidden="true"
                        />
                        {ord.seatNumber}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate font-display text-xl font-bold uppercase tracking-wide text-[var(--text-primary)]">
                    {ord.tier?.event?.title || 'Konser TixFlow'}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {ord.tier?.name} •{' '}
                    <span className="font-mono font-bold text-[var(--text-primary)]">
                      {formatCurrency(ord.totalAmount)}
                    </span>
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={cancellingId === ord.id}
                    onClick={() => void handleCancelOrder(ord.id)}
                    className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-text)] disabled:opacity-50"
                  >
                    {cancellingId === ord.id ? 'Membatalkan...' : 'Batalkan'}
                  </button>
                  <Link
                    href={`/checkout/${ord.id}`}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 text-[11px] font-extrabold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
                  >
                    Lanjutkan Bayar
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          ))}
        </section>
      )}

      {/* Floating Pill Filter Bar (Active tab uses Charcoal Ink) */}
      <div
        role="group"
        aria-label="Filter status tiket"
        className="mb-7 inline-flex flex-wrap gap-1.5 rounded-full bg-[var(--bg-subtle)] p-1.5 ring-1 ring-[var(--border-default)]"
      >
        {filterTabs.map((tab) => {
          const isActive = filter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => setFilter(tab.value)}
              className={`inline-flex min-h-[34px] items-center gap-2 rounded-full px-4 py-1 text-xs font-semibold transition ${
                isActive
                  ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                style={
                  isActive
                    ? {
                        backgroundColor:
                          'color-mix(in srgb, var(--surface-ink-text) 20%, transparent)',
                      }
                    : undefined
                }
                className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                  isActive
                    ? 'text-[var(--surface-ink-text)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <TicketCardSkeleton />
          <TicketCardSkeleton />
        </div>
      ) : error ? (
        <ErrorBanner
          title="Gagal Memuat Tiket"
          message={error}
          onRetry={() => void loadTickets()}
        />
      ) : tickets.length === 0 ? (
        <EmptyState
          title="Anda Belum Memiliki Tiket"
          description="Jelajahi jadwal konser tur dunia, festival, dan konser lokal Indonesia lalu pesan tiket pertamamu."
          actionLabel="Jelajahi Konser"
          actionHref="/"
        />
      ) : filteredTickets.length === 0 ? (
        <EmptyState
          title="Tidak Ada Tiket pada Filter Ini"
          description="Belum ada tiket yang sesuai dengan status yang dipilih."
          actionLabel="Tampilkan Semua Tiket"
          onAction={() => setFilter('ALL')}
        />
      ) : (
        <div className="space-y-5">
          {filteredTickets.map((ticket, idx) => (
            <ScrollReveal
              key={ticket.id}
              delay={Math.min(idx * 0.07, 0.28)}
              y={24}
              skeleton={<TicketCardSkeleton />}
            >
              <TicketCard ticket={ticket} />
            </ScrollReveal>
          ))}
        </div>
      )}
    </div>
  );
}
