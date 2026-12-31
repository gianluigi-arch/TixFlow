'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  History,
  KeyRound,
  Loader2,
  MapPin,
  QrCode,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { GateHeader } from '@/components/GateHeader';
import { QrScannerPanel } from '@/components/QrScannerPanel';
import {
  formatGateDate,
  gateApi,
  GateApiError,
  type GateSessionInfo,
  type GateTicketInfo,
} from '@/lib/gateApi';

interface GateScanOutcome {
  id: string;
  code: string;
  success: boolean;
  message: string;
  ticket?: GateTicketInfo;
  scannedAt: string;
}

function triggerHaptic(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore devices without vibration support
  }
}

function GateWorkspace() {
  const searchParams = useSearchParams();
  const initialCode = (searchParams.get('code') || '').trim().toUpperCase();

  const [session, setSession] = useState<GateSessionInfo | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  const [accessCode, setAccessCode] = useState(initialCode);
  const [staffName, setStaffName] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);

  const [isValidating, setIsValidating] = useState(false);
  const [latestOutcome, setLatestOutcome] = useState<GateScanOutcome | null>(null);
  const [history, setHistory] = useState<GateScanOutcome[]>([]);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const checkExistingSession = useCallback(async () => {
    setCheckingSession(true);
    try {
      const active = await gateApi.session();
      setSession(active);
    } catch {
      setSession(null);
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    void checkExistingSession();
  }, [checkExistingSession]);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setRedeemError(null);
    setRedeeming(true);
    try {
      const active = await gateApi.redeem(accessCode.trim(), staffName.trim());
      setSession(active);
      setLatestOutcome(null);
      setHistory([]);
    } catch (err) {
      setRedeemError(
        err instanceof GateApiError
          ? err.message
          : 'Gagal memverifikasi kode akses. Periksa koneksi Anda.',
      );
    } finally {
      setRedeeming(false);
    }
  };

  const handleValidateTicket = async (ticketCode: string) => {
    setIsValidating(true);
    const scannedAt = new Date().toISOString();
    try {
      const res = await gateApi.checkin(ticketCode);
      triggerHaptic(60);
      const outcome: GateScanOutcome = {
        id: `${Date.now()}-${Math.random()}`,
        code: ticketCode,
        success: true,
        message: res.message,
        ticket: res.ticket,
        scannedAt,
      };
      setLatestOutcome(outcome);
      setHistory((prev) => [outcome, ...prev].slice(0, 20));
    } catch (err) {
      triggerHaptic([80, 50, 80]);
      if (err instanceof GateApiError && err.status === 401) {
        setSession(null);
        setRedeemError(err.message);
        return;
      }
      const message =
        err instanceof GateApiError
          ? err.message
          : 'Gagal memvalidasi tiket. Periksa koneksi Anda.';
      const outcome: GateScanOutcome = {
        id: `${Date.now()}-${Math.random()}`,
        code: ticketCode,
        success: false,
        message,
        scannedAt,
      };
      setLatestOutcome(outcome);
      setHistory((prev) => [outcome, ...prev].slice(0, 20));
    } finally {
      setIsValidating(false);
    }
  };

  const handleLogout = async () => {
    setLogoutError(null);
    setLoggingOut(true);
    try {
      await gateApi.logout();
      setSession(null);
      setLatestOutcome(null);
      setHistory([]);
    } catch (err) {
      setLogoutError(
        err instanceof GateApiError
          ? err.message
          : 'Gagal menutup sesi karena koneksi terputus. Coba lagi.',
      );
    } finally {
      setLoggingOut(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-[100dvh] flex-col">
        <GateHeader />
        <main className="flex flex-1 items-center justify-center px-4">
          <div className="flex items-center gap-2.5 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary-ink)]" />
            Memeriksa sesi gerbang...
          </div>
        </main>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-[100dvh] flex-col">
        <GateHeader />
        <main className="flex flex-1 items-center justify-center px-4 py-8">
          <div className="w-full max-w-md rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-primary-ink)]">
                  Akses Petugas Hari-H
                </p>
                <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                  Masuk Gerbang Scan
                </h1>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              Masukkan kode akses sementara dari Admin Event dan nama Anda. Hak akses scan otomatis hangus setelah acara selesai.
            </p>

            {redeemError && (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--status-danger-text)]"
              >
                {redeemError}
              </div>
            )}

            <form onSubmit={(e) => void handleRedeem(e)} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="gate-code-input"
                  className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]"
                >
                  Kode Akses Scanner
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="gate-code-input"
                    type="text"
                    required
                    minLength={6}
                    maxLength={32}
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                    placeholder="TXF-XXXX-XXXX"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    className="h-12 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] pl-10 pr-4 font-mono text-sm font-bold uppercase tracking-widest text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="gate-staff-name"
                  className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]"
                >
                  Nama Petugas
                </label>
                <input
                  id="gate-staff-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="h-12 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                />
              </div>

              <button
                type="submit"
                disabled={redeeming}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {redeeming ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Memverifikasi...
                  </>
                ) : (
                  'Mulai Tugas Scan'
                )}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <GateHeader
        staffName={session.staffName}
        loggingOut={loggingOut}
        onLogout={() => void handleLogout()}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 pb-12">
        {/* Compact Event & Shift Banner */}
        <section className="mb-5 rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-brand)] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--accent-brand-ink)]">
              <UserCheck className="h-3 w-3" aria-hidden="true" />
              {session.staffName}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Aktif s/d {formatGateDate(session.expiresAt)}
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold uppercase tracking-wide text-[var(--text-primary)] sm:text-3xl">
            {session.event.title}
          </h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <span className="truncate">{session.event.location}</span>
          </p>
          {logoutError && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2 text-xs font-medium text-[var(--status-danger-text)]"
            >
              {logoutError}
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <QrScannerPanel
              onValidateCode={handleValidateTicket}
              isValidating={isValidating}
            />
          </div>

          <div className="space-y-4 lg:col-span-5">
            <section>
              <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                Hasil Validasi Terakhir
              </h2>
              {!latestOutcome ? (
                <div className="rounded-[22px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-center text-xs text-[var(--text-muted)]">
                  Arahkan kamera ke QR E-Ticket penonton untuk memvalidasi masuk.
                </div>
              ) : latestOutcome.success ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-[22px] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-4"
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[var(--status-success-text)]" />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="text-sm font-extrabold uppercase tracking-[0.1em] text-[var(--status-success-text)]">
                        Tiket Valid — Silakan Masuk
                      </p>
                      {latestOutcome.ticket?.user && (
                        <p className="mt-1.5 font-bold text-[var(--text-primary)]">
                          {latestOutcome.ticket.user.name}
                        </p>
                      )}
                      {latestOutcome.ticket?.tier && (
                        <p className="text-[var(--text-secondary)]">
                          {latestOutcome.ticket.tier.name}
                          {latestOutcome.ticket.seatNumber
                            ? ` • Kursi ${latestOutcome.ticket.seatNumber}`
                            : ''}
                        </p>
                      )}
                      <p className="mt-1.5 break-all font-mono text-[11px] text-[var(--text-muted)]">
                        {latestOutcome.code}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="rounded-[22px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-[var(--status-danger-text)]"
                >
                  <div className="flex items-start gap-3">
                    <XCircle className="mt-0.5 h-6 w-6 shrink-0" />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="text-sm font-extrabold uppercase tracking-[0.1em]">
                        Tiket Ditolak
                      </p>
                      <p className="mt-1 font-medium text-[var(--text-primary)]">
                        {latestOutcome.message}
                      </p>
                      <p className="mt-1.5 break-all font-mono text-[11px] opacity-85">
                        {latestOutcome.code}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-primary)]">
                <History className="h-4 w-4 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                Riwayat Scan ({history.length})
              </h2>
              {history.length === 0 ? (
                <p className="mt-2.5 text-xs text-[var(--text-muted)]">
                  Belum ada tiket yang dipindai.
                </p>
              ) : (
                <ul className="mt-2.5 max-h-72 divide-y divide-[var(--border-default)] overflow-y-auto pr-1 text-xs">
                  {history.map((item) => (
                    <li key={item.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-bold ${
                            item.success
                              ? 'text-[var(--status-success-text)]'
                              : 'text-[var(--status-danger-text)]'
                          }`}
                        >
                          {item.success ? 'VALID → USED' : 'DITOLAK'}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {formatGateDate(item.scannedAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-primary)]">
                        {item.code}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">{item.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function GateHomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--bg-canvas)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary-ink)]" />
        </div>
      }
    >
      <GateWorkspace />
    </Suspense>
  );
}
