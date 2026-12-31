'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  History,
  QrCode,
  XCircle,
} from 'lucide-react';
import { QrScannerPanel } from '@/components/QrScannerPanel';
import { RoleGuardNotice, TicketCardSkeleton } from '@/components/StateViews';
import { useAuth } from '@/context/AuthContext';
import { ApiError, ticketsApi } from '@/lib/api';
import { formatShortDate } from '@/lib/format';
import type { TicketItem } from '@/types/api';

interface ScanOutcome {
  id: string;
  code: string;
  success: boolean;
  message: string;
  ticket?: TicketItem;
  scannedAt: string;
}

export default function AdminScanPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [latestOutcome, setLatestOutcome] = useState<ScanOutcome | null>(null);
  const [history, setHistory] = useState<ScanOutcome[]>([]);

  const handleValidateCode = async (ticketCode: string) => {
    setIsCheckingIn(true);
    const scannedAt = new Date().toISOString();

    try {
      const res = await ticketsApi.checkin(ticketCode);
      const outcome: ScanOutcome = {
        id: `${Date.now()}-${Math.random()}`,
        code: ticketCode,
        success: true,
        message: res.message,
        ticket: res.ticket,
        scannedAt,
      };
      setLatestOutcome(outcome);
      setHistory((prev) => [outcome, ...prev].slice(0, 15));
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Gagal memvalidasi tiket. Periksa koneksi ke backend.';
      const outcome: ScanOutcome = {
        id: `${Date.now()}-${Math.random()}`,
        code: ticketCode,
        success: false,
        message,
        scannedAt,
      };
      setLatestOutcome(outcome);
      setHistory((prev) => [outcome, ...prev].slice(0, 15));
    } finally {
      setIsCheckingIn(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-24 sm:px-6">
        <TicketCardSkeleton />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="unauthenticated"
          requiredRole="ADMIN"
          redirectPath="/admin/scan"
        />
      </div>
    );
  }

  if (user.role !== 'PANITIA' && user.role !== 'SUPER_ADMIN') {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="forbidden"
          requiredRole="ADMIN"
          redirectPath="/admin/scan"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-14 pt-24 sm:px-6">
      <div className="mb-8 flex flex-col gap-4 border-b border-[var(--border-default)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
            <QrCode className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent-primary-ink)]">
              Kontrol Akses Event Anda
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold uppercase tracking-wide text-[var(--text-primary)] sm:text-4xl">
              Scanner Validasi Gerbang
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Validasi tiket konser secara atomik menggunakan kamera atau kode UUID manual di gerbang venue.
            </p>
          </div>
        </div>

        <Link
          href="/admin/dashboard"
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]" aria-hidden="true" />
          Dashboard
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <QrScannerPanel
            onValidateCode={handleValidateCode}
            isValidating={isCheckingIn}
          />
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* Latest Verification Result */}
          <section aria-labelledby="scan-result-heading">
            <h2
              id="scan-result-heading"
              className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]"
            >
              Hasil Validasi Terakhir
            </h2>

            {!latestOutcome ? (
              <div className="rounded-[24px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-muted)]">
                Belum ada tiket yang dipindai pada sesi ini.
              </div>
            ) : latestOutcome.success ? (
              <div
                role="status"
                aria-live="polite"
                className="rounded-[24px] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-5"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-6 w-6 shrink-0 text-[var(--status-success-text)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold uppercase tracking-[0.12em] text-[var(--status-success-text)]">
                      Validasi Berhasil
                    </p>
                    <p className="mt-1 text-sm text-[var(--text-primary)]">
                      {latestOutcome.message}
                    </p>

                    {latestOutcome.ticket && (
                      <dl className="mt-4 space-y-2 border-t border-[var(--status-success-border)] pt-3 text-xs">
                        {latestOutcome.ticket.user && (
                          <div>
                            <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--status-success-text)]">
                              Peserta
                            </dt>
                            <dd className="text-[var(--text-primary)]">
                              {latestOutcome.ticket.user.name} ({latestOutcome.ticket.user.email})
                            </dd>
                          </div>
                        )}
                        {latestOutcome.ticket.tier?.event && (
                          <div>
                            <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--status-success-text)]">
                              Event &amp; Tier
                            </dt>
                            <dd className="text-[var(--text-primary)]">
                              {latestOutcome.ticket.tier.event.title} —{' '}
                              {latestOutcome.ticket.tier.name}
                            </dd>
                          </div>
                        )}
                        {latestOutcome.ticket.seatNumber && (
                          <div>
                            <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--status-success-text)]">
                              Nomor Kursi
                            </dt>
                            <dd className="font-mono text-sm font-bold text-[var(--text-primary)]">
                              {latestOutcome.ticket.seatNumber}
                            </dd>
                          </div>
                        )}
                        {latestOutcome.ticket.checkedInByName && (
                          <div>
                            <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--status-success-text)]">
                              Divalidasi Oleh
                            </dt>
                            <dd className="text-[var(--text-primary)]">
                              {latestOutcome.ticket.checkedInByName}
                            </dd>
                          </div>
                        )}
                        <div>
                          <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--status-success-text)]">
                            Kode Tiket
                          </dt>
                          <dd className="break-all font-mono text-[var(--text-secondary)]">
                            {latestOutcome.code}
                          </dd>
                        </div>
                      </dl>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-[24px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-5 text-[var(--status-danger-text)]"
              >
                <div className="flex items-start gap-3">
                  <XCircle
                    className="mt-0.5 h-6 w-6 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold uppercase tracking-[0.12em]">
                      Validasi Ditolak
                    </p>
                    <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                      {latestOutcome.message}
                    </p>
                    <p className="mt-2 break-all font-mono text-xs opacity-90">
                      {latestOutcome.code}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Session History */}
          <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
            <h2 className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-primary)]">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              Riwayat Scan Sesi Ini ({history.length})
            </h2>

            {history.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                Riwayat hasil scan akan muncul di sini.
              </p>
            ) : (
              <ul className="hud-scroll mt-3 max-h-[380px] divide-y divide-[var(--border-default)] overflow-y-auto pr-1">
                {history.map((item) => (
                  <li key={item.id} className="py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold uppercase tracking-[0.08em] ${
                          item.success
                            ? 'text-[var(--status-success-text)]'
                            : 'text-[var(--status-danger-text)]'
                        }`}
                      >
                        {item.success ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {item.success ? 'VALID → USED' : 'DITOLAK'}
                      </span>
                      <span className="tabular-nums text-[var(--text-muted)]">
                        {formatShortDate(item.scannedAt)}
                      </span>
                    </div>
                    <p className="mt-1 truncate font-mono text-[11px] text-[var(--text-primary)]">
                      {item.code}
                    </p>
                    <p className="mt-0.5 text-[var(--text-secondary)]">{item.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
