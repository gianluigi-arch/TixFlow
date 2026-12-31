'use client';

import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, UserCog, X } from 'lucide-react';
import { ApiError, eventsApi } from '@/lib/api';
import type { EventItem, OrganizerAccountItem } from '@/types/api';

interface ReassignManagerModalProps {
  event: EventItem;
  organizers: OrganizerAccountItem[];
  onClose: () => void;
  onUpdated: (event: EventItem, message: string) => void;
}

export function ReassignManagerModal({
  event,
  organizers,
  onClose,
  onUpdated,
}: ReassignManagerModalProps) {
  const activeOrganizers = organizers.filter((o) => o.isActive);
  const [mode, setMode] = useState<'existing' | 'new'>(
    activeOrganizers.length > 0 ? 'existing' : 'new',
  );
  const [selectedId, setSelectedId] = useState<string>(() => {
    const currentActive = activeOrganizers.find((o) => o.id === event.managedBy);
    return currentActive?.id || activeOrganizers[0]?.id || '';
  });
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && activeOrganizers.length > 0) {
      setSelectedId(activeOrganizers[0].id);
    }
  }, [selectedId, activeOrganizers]);

  const generatePwd = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    setPassword(Array.from(bytes, (b) => chars[b % chars.length]).join(''));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await eventsApi.reassignManager(
        event.id,
        mode === 'existing'
          ? { managedByUserId: selectedId }
          : {
              adminAccount: {
                name: name.trim(),
                email: email.trim().toLowerCase(),
                password,
              },
            },
      );
      onUpdated(
        res.event,
        `Pengelola "${event.title}" dialihkan ke ${res.assignedAdmin.name} (${res.assignedAdmin.email}).`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengganti pengelola event.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reassign-manager-title"
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="tix-modal-glass w-full max-w-md rounded-[26px] border border-[var(--border-strong)] p-6 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
              <UserCog className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="reassign-manager-title"
                className="font-display text-xl font-extrabold uppercase tracking-wide"
              >
                Ganti Admin Event
              </h2>
              <p className="truncate text-xs text-[var(--text-secondary)]">{event.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 inline-flex rounded-full bg-[var(--bg-subtle)] p-0.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => setMode('existing')}
            className={`rounded-full px-3.5 py-1.5 transition ${
              mode === 'existing'
                ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Pilih EO Aktif
          </button>
          <button
            type="button"
            onClick={() => setMode('new')}
            className={`rounded-full px-3.5 py-1.5 transition ${
              mode === 'new'
                ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Buat EO Baru
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {mode === 'existing' ? (
            <div>
              <label
                htmlFor="reassign-org-select"
                className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
              >
                Admin Event Pengganti
              </label>
              <select
                id="reassign-org-select"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                required
                className="h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
              >
                {activeOrganizers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.email})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama EO Pengganti"
                className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@eo.test"
                className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password baru (min. 8)"
                  className="h-10 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={generatePwd}
                  className="inline-flex h-10 items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-3 text-[11px] font-bold"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Acak
                </button>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-full bg-[var(--bg-subtle)] px-4 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 text-xs font-bold text-[var(--accent-primary-text)] disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Simpan Pengelola
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
