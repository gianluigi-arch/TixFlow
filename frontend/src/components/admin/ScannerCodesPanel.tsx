'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { ApiError, scannerCodesApi } from '@/lib/api';
import { formatShortDate } from '@/lib/format';
import { buildGateAppUrl, getGateAppBaseUrl } from '@/lib/gateUrl';
import type { EventItem, ScannerAccessCodeItem, ScannerSessionItem } from '@/types/api';

interface ScannerCodesPanelProps {
  events: EventItem[];
  initialEventId?: string | null;
  onToast: (message: string) => void;
}

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ScannerCodesPanel({
  events,
  initialEventId,
  onToast,
}: ScannerCodesPanelProps) {
  const [selectedEventId, setSelectedEventId] = useState<string>(
    initialEventId || events[0]?.id || '',
  );
  const [codes, setCodes] = useState<ScannerAccessCodeItem[]>([]);
  const [sessions, setSessions] = useState<ScannerSessionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [label, setLabel] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [maxDevices, setMaxDevices] = useState('20');
  const [revokePrevious, setRevokePrevious] = useState(false);
  const [creating, setCreating] = useState(false);

  // One-time plain code reveal
  const [revealedCode, setRevealedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (initialEventId) {
      setSelectedEventId(initialEventId);
    }
  }, [initialEventId]);

  useEffect(() => {
    if (!selectedEventId && events.length > 0) {
      setSelectedEventId(events[0].id);
    }
  }, [events, selectedEventId]);

  const currentEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? null,
    [events, selectedEventId],
  );

  // Prefill default H-3h .. H+8h window when event switches
  useEffect(() => {
    if (!currentEvent) return;
    const base = new Date(currentEvent.eventDate);
    if (Number.isNaN(base.getTime())) return;
    setStartsAt(toDatetimeLocalValue(new Date(base.getTime() - 3 * 3600_000)));
    setExpiresAt(toDatetimeLocalValue(new Date(base.getTime() + 8 * 3600_000)));
    setRevealedCode(null);
  }, [currentEvent]);

  const loadScannerData = useCallback(async () => {
    if (!selectedEventId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await scannerCodesApi.list(selectedEventId);
      setCodes(data.codes);
      setSessions(data.sessions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat kode akses scanner.');
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  useEffect(() => {
    void loadScannerData();
  }, [loadScannerData]);

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) return;
    setError(null);
    setCreating(true);
    try {
      const res = await scannerCodesApi.create(selectedEventId, {
        label: label.trim() || undefined,
        startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
        maxDevices: Number(maxDevices) || 20,
        revokePrevious,
      });
      setRevealedCode(res.plainCode);
      setLabel('');
      setRevokePrevious(false);
      onToast(`Kode akses scanner ${res.plainCode} berhasil dibuat.`);
      await loadScannerData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat kode scanner.');
    } finally {
      setCreating(false);
    }
  };

  const handleExtendTwoHours = async (code: ScannerAccessCodeItem) => {
    if (!selectedEventId) return;
    setBusyId(code.id);
    setError(null);
    try {
      const nextExp = new Date(new Date(code.expiresAt).getTime() + 2 * 3600_000);
      await scannerCodesApi.update(selectedEventId, code.id, {
        expiresAt: nextExp.toISOString(),
      });
      onToast(`Masa aktif kode ${code.codeHint} diperpanjang +2 jam.`);
      await loadScannerData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperpanjang waktu kode.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeCode = async (code: ScannerAccessCodeItem) => {
    if (!selectedEventId) return;
    setBusyId(code.id);
    setError(null);
    try {
      const msg = await scannerCodesApi.revokeCode(selectedEventId, code.id);
      onToast(msg);
      await loadScannerData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencabut kode.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeSession = async (session: ScannerSessionItem) => {
    if (!selectedEventId) return;
    setBusyId(session.id);
    setError(null);
    try {
      const msg = await scannerCodesApi.revokeSession(selectedEventId, session.id);
      onToast(`${session.staffName}: ${msg}`);
      await loadScannerData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencabut perangkat.');
    } finally {
      setBusyId(null);
    }
  };

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch {
      // ignore
    }
  };

  const activeSessions = sessions.filter((s) => !s.revokedAt);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
              Kode Akses Scanner Hari-H
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Buat kode sementara untuk petugas gerbang di{' '}
              <span className="font-mono font-bold">
                {getGateAppBaseUrl() || 'Web Gate Scanner terpisah'}
              </span>
              . Petugas cukup mengisi Kode + Nama tanpa membuat akun, dan akses hangus otomatis setelah acara selesai.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Pilih Event Scanner"
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="h-10 max-w-xs rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)]"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadScannerData()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-4 text-xs font-bold text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Segarkan
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--status-danger-text)]"
        >
          {error}
        </div>
      )}

      {/* One-time plainCode reveal banner */}
      {revealedCode && (
        <div className="rounded-[24px] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-5">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--status-success-text)]">
            Kode Akses Baru (Tampil 1 Kali — Segera Salin)
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-2xl font-extrabold tracking-widest text-[var(--text-primary)] sm:text-3xl">
              {revealedCode}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyText(revealedCode, 'code')}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--surface-ink)] px-4 text-xs font-bold text-[var(--surface-ink-text)]"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? 'Kode Tersalin' : 'Salin Kode'}
              </button>
              {buildGateAppUrl(revealedCode) ? (
                <button
                  type="button"
                  onClick={() => {
                    const url = buildGateAppUrl(revealedCode);
                    if (url) void copyText(url, 'link');
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-bold text-[var(--text-primary)]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Link Tersalin' : 'Salin Link Web Gate'}
                </button>
              ) : (
                <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
                  Set <span className="font-mono">NEXT_PUBLIC_GATE_APP_URL</span> untuk tombol salin link
                </span>
              )}
            </div>
          </div>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            Kode disimpan dalam bentuk hash SHA-256 di server. Jika lupa, buat kode baru dengan opsi cabut kode lama.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Create Code Form */}
        <form
          onSubmit={(e) => void handleCreateCode(e)}
          className="space-y-3.5 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] lg:col-span-5"
        >
          <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
            Buat Kode Akses Baru
          </h3>

          <div>
            <label
              htmlFor="scanner-label"
              className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
            >
              Label (Opsional)
            </label>
            <input
              id="scanner-label"
              type="text"
              maxLength={100}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Contoh: Tim Gate Hari-H"
              className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="scanner-starts"
                className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
              >
                Mulai Aktif
              </label>
              <input
                id="scanner-starts"
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label
                htmlFor="scanner-expires"
                className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
              >
                Berakhir Otomatis
              </label>
              <input
                id="scanner-expires"
                type="datetime-local"
                required
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="scanner-max-devices"
              className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
            >
              Maksimal Perangkat Petugas (1–200)
            </label>
            <input
              id="scanner-max-devices"
              type="number"
              min={1}
              max={200}
              required
              value={maxDevices}
              onChange={(e) => setMaxDevices(e.target.value)}
              className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 font-mono text-xs text-[var(--text-primary)]"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-[var(--bg-elevated)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={revokePrevious}
              onChange={(e) => setRevokePrevious(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent-primary)]"
            />
            <span>Cabut semua kode &amp; sesi lama event ini sekaligus</span>
          </label>

          <button
            type="submit"
            disabled={creating || !selectedEventId}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
          >
            {creating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            {revokePrevious ? 'Cabut Lama & Buat Kode Baru' : 'Buat Kode Scanner'}
          </button>
        </form>

        {/* Right: Existing Codes & Active Devices */}
        <div className="space-y-4 lg:col-span-7">
          {/* Codes List */}
          <div className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
            <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
              Daftar Kode ({codes.length})
            </h3>
            {codes.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                Belum ada kode akses untuk event ini.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {codes.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-[var(--text-primary)]">
                          {c.codeHint}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            c.status === 'ACTIVE'
                              ? 'bg-[var(--accent-brand)] text-[var(--accent-brand-ink)]'
                              : c.status === 'SCHEDULED'
                                ? 'bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {c.status}
                        </span>
                        {c.label && (
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            • {c.label}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          {formatShortDate(c.startsAt)} &rarr; {formatShortDate(c.expiresAt)}
                        </span>
                        <span className="font-mono font-bold text-[var(--text-secondary)]">
                          ({c.activeDeviceCount}/{c.maxDevices} HP)
                        </span>
                      </p>
                    </div>

                    {!c.revokedAt && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleExtendTwoHours(c)}
                          className="h-8 rounded-full bg-[var(--bg-subtle)] px-3 text-[11px] font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
                        >
                          +2 Jam
                        </button>
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleRevokeCode(c)}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 text-[11px] font-bold text-[var(--status-danger-text)] disabled:opacity-50"
                        >
                          <Ban className="h-3 w-3" aria-hidden="true" />
                          Cabut
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Device Sessions */}
          <div className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[var(--accent-primary-ink)]" aria-hidden="true" />
              <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                Perangkat Petugas Aktif ({activeSessions.length})
              </h3>
            </div>
            {activeSessions.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                Belum ada petugas yang masuk menggunakan kode akses event ini.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--border-default)]">
                {activeSessions.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text-primary)]">{s.staffName}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Masuk: {formatShortDate(s.createdAt)}
                        {s.lastUsedAt ? ` • Scan terakhir: ${formatShortDate(s.lastUsedAt)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === s.id}
                      onClick={() => void handleRevokeSession(s)}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 text-[11px] font-bold text-[var(--status-danger-text)] disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Cabut HP Ini
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
