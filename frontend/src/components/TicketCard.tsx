'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair,
  CalendarDays,
  Check,
  Copy,
  Download,
  MapPin,
  Maximize2,
  Ticket,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { TicketStatusBadge } from '@/components/StatusBadge';
import { getEventVisuals, getTierAccessLabel } from '@/lib/eventVisuals';
import { formatCurrency, formatDateTime, formatShortDate } from '@/lib/format';
import type { TicketItem } from '@/types/api';

const SCOPE_DISPLAY_LABEL = {
  WORLD_TOUR: 'TUR DUNIA',
  FESTIVAL: 'FESTIVAL',
  LOCAL: 'TIKET LOKAL',
} as const;

export function TicketCard({ ticket }: { ticket: TicketItem }) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const qrWrapperRef = useRef<HTMLDivElement | null>(null);

  const eventTitle = ticket.tier?.event?.title || 'Konser & Live Show';
  const eventDate = ticket.tier?.event?.eventDate;
  const eventLocation = ticket.tier?.event?.location || 'Lokasi belum tersedia';
  const tierName = ticket.tier?.name || 'Tiket';
  const tierPrice = ticket.tier?.price ?? 0;

  const visuals = useMemo(() => getEventVisuals(eventTitle), [eventTitle]);
  const scopeBadgeLabel = SCOPE_DISPLAY_LABEL[visuals.scope];
  const accessLabel = useMemo(() => {
    if (!ticket.tier) {
      return 'Area Berdiri';
    }
    return getTierAccessLabel(visuals.scope, ticket.tier);
  }, [ticket.tier, visuals.scope]);

  useEffect(() => {
    if (!isQrModalOpen) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsQrModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isQrModalOpen]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(ticket.ticketCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadPng = () => {
    const svgEl = qrWrapperRef.current?.querySelector('svg');
    if (!svgEl) {
      return;
    }

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([svgString], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const svgUrl = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const size = 512;
      const padding = 32;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, padding, padding, size - padding * 2, size - padding * 2);

        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `tixflow-qr-${ticket.ticketCode.slice(0, 8)}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        setDownloaded(true);
        window.setTimeout(() => setDownloaded(false), 2000);
      }
      URL.revokeObjectURL(svgUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(svgUrl);
    };
    img.src = svgUrl;
  };

  const statusPill =
    ticket.status === 'VALID'
      ? {
          label: 'TIKET VALID',
          cls: 'bg-[var(--accent-brand)] text-[var(--accent-brand-ink)]',
        }
      : ticket.status === 'USED'
        ? { label: 'SUDAH MASUK', cls: 'bg-[#E5DDD2] text-[#1E1D1B]' }
        : { label: 'DIBATALKAN', cls: 'bg-rose-100 text-rose-800' };

  return (
    <>
      <article className="overflow-hidden rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 text-[var(--text-primary)] [box-shadow:var(--shadow-card)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] sm:p-3">
        {/* ================= UPPER WARM CHARCOAL CONCERT HERO ================= */}
        <div className="keep-dark relative overflow-hidden rounded-[22px] bg-[#1E1D1B] text-[#F3EEE8]">
          {!coverFailed && (
            <img
              src={visuals.coverSrc}
              alt={`Foto konser ${eventTitle}`}
              onError={() => setCoverFailed(true)}
              className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#121110]/[0.94] via-[#1E1D1B]/[0.76] to-[#1E1D1B]/[0.42]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121110]/[0.90] via-transparent to-[#1E1D1B]/[0.30]" />

          {/* Subtle Acid Lime Micro-Accent Bar */}
          <span
            aria-hidden="true"
            className="absolute bottom-5 left-0 top-5 w-1 rounded-r-full bg-[var(--accent-brand)]"
          />

          <div className="relative z-10 flex h-[156px] flex-col justify-between p-5 sm:h-[164px] sm:px-6 sm:py-5">
            {/* Top Floating Pill Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-[#121110]/80 p-1 pr-3 text-[#F3EEE8] ring-1 ring-white/10 backdrop-blur-md">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[var(--accent-brand-ink)]">
                  <Ticket className="h-3.5 w-3.5 stroke-[2.25]" aria-hidden="true" />
                </span>
                <span className="pl-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em]">
                  {scopeBadgeLabel}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.1em] ${statusPill.cls}`}
                >
                  {statusPill.label}
                </span>
              </div>

              <div className="inline-flex items-center rounded-full bg-white/[0.12] px-3.5 py-1.5 font-mono text-xs font-bold text-[#F3EEE8] ring-1 ring-white/20 backdrop-blur-md">
                {formatCurrency(tierPrice)}
              </div>
            </div>

            {/* Single-line Headline & Genre Chip */}
            <div className="min-w-0">
              <h2
                title={eventTitle}
                className="line-clamp-1 font-display text-2xl font-extrabold uppercase leading-tight tracking-wide text-[#F3EEE8] sm:text-[26px]"
              >
                {eventTitle}
              </h2>
              <div className="mt-2.5 flex items-center gap-2 text-[11px] font-medium text-[#F3EEE8]/85">
                <span className="rounded-full bg-white/[0.12] px-3 py-1 backdrop-blur-sm">
                  {visuals.genre}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ================= LOWER DETAILS & QR STUB ================= */}
        <div className="grid grid-cols-1 items-center gap-5 p-4 sm:p-5 md:grid-cols-12">
          {/* Left & Center: Deduplicated Info + Pill Actions */}
          <div className="flex flex-col justify-between gap-4 md:col-span-8">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                Detail Tiket Resmi
              </p>
              <h3 className="mt-0.5 font-display text-2xl font-extrabold uppercase tracking-wide text-[var(--text-primary)] sm:text-3xl">
                {tierName}
              </h3>

              <dl className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {eventDate && (
                  <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent-primary-ink)] ring-1 ring-[var(--border-default)]">
                      <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <dt className="text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                        Jadwal Acara
                      </dt>
                      <dd className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {formatDateTime(eventDate)}
                      </dd>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent-primary-ink)] ring-1 ring-[var(--border-default)]">
                    {ticket.seatNumber ? (
                      <Armchair className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Ticket className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                      {ticket.seatNumber ? 'Nomor Kursi' : 'Akses Area'}
                    </dt>
                    <dd
                      className={`truncate text-xs text-[var(--text-primary)] ${
                        ticket.seatNumber ? 'font-mono text-sm font-extrabold' : 'font-semibold'
                      }`}
                    >
                      {ticket.seatNumber || accessLabel}
                    </dd>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 sm:col-span-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)]">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                      Lokasi Acara
                    </dt>
                    <dd className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {eventLocation}
                    </dd>
                  </div>
                </div>
              </dl>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsQrModalOpen(true)}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 text-[11px] font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Perbesar QR
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPng}
                  aria-live="polite"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                >
                  {downloaded ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-[var(--status-success-text)]"
                        aria-hidden="true"
                      />
                      Disimpan
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Unduh PNG
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap gap-x-4 text-[10px] font-medium text-[var(--text-secondary)]">
                <span>
                  Dipesan:{' '}
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatShortDate(ticket.createdAt)}
                  </strong>
                </span>
                <span>
                  Status Masuk:{' '}
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {ticket.checkedInAt ? formatShortDate(ticket.checkedInAt) : 'Belum'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* Right: PURE WHITE QR Gate Pass (explicitly locked bg-white for scanner reliability) */}
          <div className="flex flex-col items-center justify-center border-t border-dashed border-[var(--border-strong)] pt-4 md:col-span-4 md:border-l md:border-t-0 md:pl-5 md:pt-0">
            <span className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.2em] text-[var(--text-muted)]">
              Pindai di Gerbang
            </span>
            <div
              ref={qrWrapperRef}
              role="img"
              aria-label={`Kode QR tiket untuk ${eventTitle} dengan kode ${ticket.ticketCode}`}
              onClick={() => setIsQrModalOpen(true)}
              title="Klik untuk memperbesar QR"
              className="cursor-pointer rounded-xl bg-white p-2.5 shadow-md ring-1 ring-[var(--border-default)] transition hover:scale-[1.03]"
            >
              <QRCodeSVG
                value={ticket.ticketCode}
                size={136}
                level="M"
                includeMargin
                bgColor="#FFFFFF"
                fgColor="#1E1D1B"
              />
            </div>

            <div className="mt-2.5 inline-flex max-w-[205px] items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[var(--text-primary)]">
              <span
                title={ticket.ticketCode}
                className="max-w-[144px] truncate font-mono text-[10px] font-semibold"
              >
                {copied ? 'Disalin' : ticket.ticketCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                aria-label={copied ? 'Kode disalin' : 'Salin kode tiket'}
                aria-live="polite"
                title={copied ? 'Kode disalin' : 'Salin kode tiket'}
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition ${
                  copied
                    ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {copied ? (
                  <Check className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      </article>

      {/* Enlarged QR Modal */}
      {isQrModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`qr-modal-title-${ticket.id}`}
          onClick={() => setIsQrModalOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[26px] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-6 text-center text-[var(--text-primary)] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4 text-left">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-primary-ink)]">
                  Kode QR Gerbang Masuk
                </p>
                <h3
                  id={`qr-modal-title-${ticket.id}`}
                  className="mt-1 truncate font-display text-2xl font-bold uppercase tracking-wide text-[var(--text-primary)]"
                >
                  {eventTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsQrModalOpen(false)}
                aria-label="Tutup modal QR"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">
                {tierName}
              </span>
              {ticket.seatNumber && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--accent-primary-subtle)] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--accent-primary-ink)]">
                  <Armchair className="h-3 w-3" aria-hidden="true" />
                  KURSI {ticket.seatNumber}
                </span>
              )}
              <TicketStatusBadge status={ticket.status} />
            </div>

            {/* Explicitly locked pure white quiet zone */}
            <div className="mx-auto mt-5 inline-flex rounded-2xl bg-white p-4 shadow-xl ring-1 ring-[var(--border-default)]">
              <QRCodeSVG
                value={ticket.ticketCode}
                size={256}
                level="M"
                includeMargin
                bgColor="#FFFFFF"
                fgColor="#1E1D1B"
              />
            </div>

            <div className="mx-auto mt-4 flex max-w-full items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[var(--text-primary)]">
              <span className="truncate font-mono text-[11px] font-semibold">
                {ticket.ticketCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                aria-label={copied ? 'Kode disalin' : 'Salin kode tiket'}
                aria-live="polite"
                title={copied ? 'Kode disalin' : 'Salin kode tiket'}
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition ${
                  copied
                    ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh PNG
              </button>
              <button
                type="button"
                onClick={() => setIsQrModalOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
