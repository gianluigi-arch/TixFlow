'use client';

import { useState } from 'react';
import {
  Ban,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { adminApi, ApiError } from '@/lib/api';
import { formatShortDate } from '@/lib/format';
import type { OrganizerAccountItem } from '@/types/api';

interface OrganizerAccountsPanelProps {
  organizers: OrganizerAccountItem[];
  isLoading: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
  onOpenEventScannerCodes: (eventId: string) => void;
}

export function OrganizerAccountsPanel({
  organizers,
  isLoading,
  onRefresh,
  onToast,
  onOpenEventScannerCodes,
}: OrganizerAccountsPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<OrganizerAccountItem | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const handleToggleStatus = async (org: OrganizerAccountItem) => {
    setError(null);
    setBusyId(org.id);
    try {
      const res = await adminApi.setOrganizerStatus(org.id, !org.isActive);
      onToast(res.message);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status akun.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeSessions = async (org: OrganizerAccountItem) => {
    setError(null);
    setBusyId(org.id);
    try {
      const msg = await adminApi.revokeOrganizerSessions(org.id);
      onToast(`${org.name}: ${msg}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencabut sesi.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setResetting(true);
    try {
      const msg = await adminApi.resetOrganizerPassword(resetTarget.id, newPassword);
      onToast(`${resetTarget.name}: ${msg}`);
      setResetTarget(null);
      setNewPassword('');
      setResetError(null);
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'Gagal mereset password.');
    } finally {
      setResetting(false);
    }
  };

  const generatePwd = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    setNewPassword(Array.from(bytes, (b) => chars[b % chars.length]).join(''));
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
              Akun Admin Event ({organizers.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Kendali akun penyelenggara di bawah Developer. Menonaktifkan akun memutus sesi login EO tanpa mematikan scanner gerbang hari-H; cabut kode scanner terpisah jika diperlukan.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={isLoading}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--bg-subtle)] px-4 text-xs font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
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

      {organizers.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          Belum ada akun Admin Event terdaftar. Buat event baru untuk membuatkan akun Admin Event otomatis.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {organizers.map((org) => {
            const busy = busyId === org.id;
            return (
              <article
                key={org.id}
                className="flex flex-col justify-between gap-4 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-[var(--text-primary)]">
                        {org.name}
                      </h3>
                      <p className="truncate font-mono text-xs text-[var(--text-secondary)]">
                        {org.email}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.1em] ${
                        org.isActive
                          ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)]'
                          : 'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border border-[var(--status-danger-border)]'
                      }`}
                    >
                      {org.isActive ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Aktif
                        </>
                      ) : (
                        <>
                          <Ban className="h-3 w-3" aria-hidden="true" />
                          Nonaktif
                        </>
                      )}
                    </span>
                  </div>

                  {/* Managed events list + direct scanner revoke shortcut */}
                  <div className="mt-4 space-y-2 border-t border-[var(--border-default)] pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                      Event Dikelola ({org.managedEvents.length})
                    </p>
                    {org.managedEvents.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">Belum ada event ditugaskan.</p>
                    ) : (
                      <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                        {org.managedEvents.map((ev) => (
                          <li
                            key={ev.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[var(--text-primary)]">
                                {ev.title}
                              </p>
                              <p className="truncate text-[10px] text-[var(--text-muted)]">
                                {formatShortDate(ev.eventDate)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenEventScannerCodes(ev.id)}
                              title="Kelola atau cabut kode/sesi scanner untuk event ini"
                              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                            >
                              <QrCode className="h-3 w-3 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                              Scanner
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-default)] pt-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setResetTarget(org);
                      setNewPassword('');
                      setResetError(null);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3.5 text-[11px] font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset Password
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevokeSessions(org)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3.5 text-[11px] font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Cabut Sesi
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleStatus(org)}
                    className={`ml-auto inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-bold transition disabled:opacity-50 ${
                      org.isActive
                        ? 'border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                        : 'border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : org.isActive ? (
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {org.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setResetTarget(null)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tix-modal-glass w-full max-w-md rounded-[26px] border border-[var(--border-strong)] p-6 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-extrabold uppercase tracking-wide">
                  Reset Password EO
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {resetTarget.name} ({resetTarget.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Tutup"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-3 text-xs text-[var(--text-secondary)]">
              Mengganti password akan langsung mencabut seluruh sesi login aktif akun ini.
            </p>
            {resetError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--status-danger-text)]"
              >
                {resetError}
              </div>
            )}
            <form onSubmit={(e) => void handleResetPassword(e)} className="mt-4 space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Password baru (min. 8 karakter)"
                  className="h-11 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={generatePwd}
                  className="inline-flex h-11 items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-3.5 text-xs font-bold"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Acak
                </button>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="h-10 rounded-full bg-[var(--bg-subtle)] px-4 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 text-xs font-bold text-[var(--accent-primary-text)] disabled:opacity-50"
                >
                  {resetting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  Simpan Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
