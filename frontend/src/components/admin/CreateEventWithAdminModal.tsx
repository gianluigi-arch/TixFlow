'use client';

import { useEffect, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ApiError, eventsApi } from '@/lib/api';
import { INDONESIAN_PROVINCES, type ConcertScope } from '@/lib/eventVisuals';
import type { EventItem, OrganizerAccountItem } from '@/types/api';

interface CreateEventWithAdminModalProps {
  isOpen: boolean;
  organizers: OrganizerAccountItem[];
  onClose: () => void;
  onCreated: (
    event: EventItem,
    credentials?: { name: string; email: string; password: string },
  ) => void;
}

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function CreateEventWithAdminModal({
  isOpen,
  organizers,
  onClose,
  onCreated,
}: CreateEventWithAdminModalProps) {
  const activeOrganizers = organizers.filter((o) => o.isActive);

  const [concertScope, setConcertScope] = useState<ConcertScope>('WORLD_TOUR');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [venue, setVenue] = useState('');
  const [province, setProvince] = useState<string>('DKI Jakarta');

  // Default mode: create 1 dedicated Admin Event account per event
  const [assignMode, setAssignMode] = useState<'new' | 'existing'>('new');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [selectedOrganizerId, setSelectedOrganizerId] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSummary, setCreatedSummary] = useState<{
    eventTitle: string;
    name: string;
    email: string;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTitle('');
        setDescription('');
        setEventDate('');
        setVenue('');
        setProvince('DKI Jakarta');
        setConcertScope('WORLD_TOUR');
        setAssignMode('new');
        setAdminName('');
        setAdminEmail('');
        setAdminPassword('');
        setError(null);
        setCreatedSummary(null);
        setCopied(false);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && !selectedOrganizerId && activeOrganizers.length > 0) {
      setSelectedOrganizerId(activeOrganizers[0].id);
    }
  }, [isOpen, activeOrganizers, selectedOrganizerId]);

  if (!isOpen) return null;

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setEventDate('');
    setVenue('');
    setProvince('DKI Jakarta');
    setConcertScope('WORLD_TOUR');
    setAssignMode('new');
    setAdminName('');
    setAdminEmail('');
    setAdminPassword('');
    setError(null);
    setCreatedSummary(null);
    setCopied(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleCopyCredentials = async () => {
    if (!createdSummary) return;
    const text = `Akun Admin Event TixFlow\nEvent: ${createdSummary.eventTitle}\nNama: ${createdSummary.name}\nEmail: ${createdSummary.email}\nPassword: ${createdSummary.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!eventDate) {
      setError('Silakan pilih jadwal & waktu konser.');
      return;
    }
    const parsedDate = new Date(eventDate);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Format jadwal tidak valid.');
      return;
    }

    const baseTitle = title.trim();
    const formattedTitle =
      concertScope === 'WORLD_TOUR' && !/world tour/i.test(baseTitle)
        ? `${baseTitle} — World Tour`
        : concertScope === 'FESTIVAL' && !/fest|pestapora|showcase/i.test(baseTitle)
          ? `${baseTitle} Fest`
          : baseTitle;

    const fullLocation = venue.trim().toLowerCase().includes(province.toLowerCase())
      ? venue.trim()
      : `${venue.trim()}, ${province}`;

    if (assignMode === 'new') {
      if (adminName.trim().length < 2) {
        setError('Nama Admin Event minimal 2 karakter.');
        return;
      }
      if (!adminEmail.trim().includes('@')) {
        setError('Format email Admin Event tidak valid.');
        return;
      }
      if (adminPassword.length < 8) {
        setError('Password Admin Event minimal 8 karakter.');
        return;
      }
    } else if (!selectedOrganizerId) {
      setError('Pilih akun Admin Event aktif terlebih dahulu.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await eventsApi.create({
        title: formattedTitle,
        description: description.trim(),
        eventDate: parsedDate.toISOString(),
        location: fullLocation,
        ...(assignMode === 'new'
          ? {
              adminAccount: {
                name: adminName.trim(),
                email: adminEmail.trim().toLowerCase(),
                password: adminPassword,
              },
            }
          : { managedByUserId: selectedOrganizerId }),
      });

      if (assignMode === 'new') {
        const creds = {
          name: adminName.trim(),
          email: adminEmail.trim().toLowerCase(),
          password: adminPassword,
        };
        setCreatedSummary({ eventTitle: result.event.title, ...creds });
        onCreated(result.event, creds);
      } else {
        onCreated(result.event);
        handleClose();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.errors?.map((item) => item.message).join(' • ');
        setError(detail ? `${err.message}: ${detail}` : err.message);
      } else {
        setError('Gagal menyimpan event dan akun Admin Event.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-modal-title"
      onClick={handleClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="tix-modal-glass max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-[28px] border border-[var(--border-strong)] p-6 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
              <CalendarPlus className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="create-event-modal-title"
                className="font-display text-2xl font-extrabold uppercase tracking-wide text-[var(--text-primary)]"
              >
                Buat Event &amp; Admin Event
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Input event baru sekaligus buat akun pengelola khusus untuk penyelenggara.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup modal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {createdSummary ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-4">
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[var(--status-success-text)]">
                Event &amp; Akun Admin Event Berhasil Dibuat
              </p>
              <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                {createdSummary.eventTitle}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Catat atau salin kredensial di bawah ini untuk diserahkan kepada penyelenggara. Password tidak dapat dilihat lagi setelah jendela ditutup.
              </p>
            </div>

            <div className="space-y-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-4 font-mono text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Nama</span>
                <span className="font-bold text-[var(--text-primary)]">{createdSummary.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Email</span>
                <span className="font-bold text-[var(--text-primary)]">{createdSummary.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Password</span>
                <span className="font-bold text-[var(--accent-primary-ink)]">
                  {createdSummary.password}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void handleCopyCredentials()}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-5 text-xs font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[var(--status-success-text)]" aria-hidden="true" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Salin Kredensial
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex h-11 items-center rounded-full bg-[var(--accent-primary)] px-6 text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
              >
                Selesai
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-danger-text)]"
              >
                {error}
              </div>
            )}

            <div>
              <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                Skala Acara
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'WORLD_TOUR', label: 'Tur Dunia' },
                    { id: 'FESTIVAL', label: 'Festival' },
                    { id: 'LOCAL', label: 'Tiket Lokal' },
                  ] as const
                ).map((item) => {
                  const active = concertScope === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setConcertScope(item.id)}
                      className={`h-10 rounded-full text-xs font-bold transition ${
                        active
                          ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="modal-event-title"
                className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]"
              >
                Judul Konser / Nama Artis
              </label>
              <input
                id="modal-event-title"
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Arctic Monkeys — Jakarta"
                className="h-11 w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="modal-event-date"
                className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]"
              >
                Jadwal &amp; Waktu
              </label>
              <input
                id="modal-event-date"
                type="datetime-local"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="h-11 w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="modal-event-venue"
                  className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]"
                >
                  Stadion / Venue
                </label>
                <input
                  id="modal-event-venue"
                  type="text"
                  required
                  minLength={2}
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="Gelora Bung Karno"
                  className="h-11 w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="modal-event-province"
                  className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]"
                >
                  Provinsi
                </label>
                <select
                  id="modal-event-province"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="h-11 w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                >
                  {INDONESIAN_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="modal-event-description"
                className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]"
              >
                Deskripsi Singkat
              </label>
              <textarea
                id="modal-event-description"
                rows={2}
                required
                minLength={10}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan informasi konser, jadwal pintu masuk, atau lineup utama..."
                className="w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              />
            </div>

            {/* Admin Event Assignment Block */}
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--accent-primary-ink)]">
                  Akun Pengelola (Admin Event)
                </span>
                <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setAssignMode('new')}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition ${
                      assignMode === 'new'
                        ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <UserPlus className="h-3 w-3" aria-hidden="true" />
                    Akun Baru
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignMode('existing')}
                    disabled={activeOrganizers.length === 0}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition disabled:opacity-40 ${
                      assignMode === 'existing'
                        ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Users className="h-3 w-3" aria-hidden="true" />
                    EO Sudah Ada
                  </button>
                </div>
              </div>

              {assignMode === 'new' ? (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="eo-new-name"
                        className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
                      >
                        Nama Penyelenggara / EO
                      </label>
                      <input
                        id="eo-new-name"
                        type="text"
                        required
                        minLength={2}
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="Promotor Konser A"
                        className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="eo-new-email"
                        className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
                      >
                        Email Login EO
                      </label>
                      <input
                        id="eo-new-email"
                        type="email"
                        required
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="eo.konsera@tixflow.test"
                        className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor="eo-new-password"
                        className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
                      >
                        Password Awal (min. 8 karakter)
                      </label>
                      <button
                        type="button"
                        onClick={() => setAdminPassword(generateStrongPassword())}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--accent-primary-ink)] hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Generate Acak
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound
                        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="eo-new-password"
                        type="text"
                        required
                        minLength={8}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Klik Generate Acak atau isi manual"
                        className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-9 pr-3 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-3">
                  <label
                    htmlFor="eo-existing-select"
                    className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]"
                  >
                    Pilih Akun Admin Event Aktif
                  </label>
                  <select
                    id="eo-existing-select"
                    value={selectedOrganizerId}
                    onChange={(e) => setSelectedOrganizerId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  >
                    {activeOrganizers.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name} ({org.email}) — {org.managedEvents.length} event
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex h-11 items-center justify-center rounded-full bg-[var(--bg-subtle)] px-5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                    Simpan Event &amp; Pengelola
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
