'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Expand,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ScrollReveal } from '@/components/ScrollReveal';
import {
  StadiumSeatingMap,
  type SelectedSeatInfo,
} from '@/components/StadiumSeatingMap';
import { EmptyState, ErrorBanner } from '@/components/StateViews';
import { TierPassDeck } from '@/components/TierPassDeck';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { ApiError, eventsApi, ordersApi } from '@/lib/api';
import {
  DocumentationPhoto,
  extractProvince,
  getEventVisuals,
  getTierAccessLabel,
} from '@/lib/eventVisuals';
import { formatCurrency, formatShortDate } from '@/lib/format';
import type { BookedSeatItem, EventItem, HeldSeatItem, TicketItem } from '@/types/api';

export type DetailMode = 'overview' | 'split';
export type DetailTab = 'overview' | 'tiers' | 'docs' | 'terms';

interface CinematicEventDetailProps {
  event: EventItem;
  mode: DetailMode;
  activeTab: DetailTab;
  onChangeMode: (mode: DetailMode) => void;
  onChangeTab: (tab: DetailTab) => void;
  onBack: () => void;
  onRefreshEvent: () => Promise<void>;
}

const SUB_TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'overview', label: 'Ringkasan' },
  { id: 'tiers', label: 'Pilih Tiket' },
  { id: 'docs', label: 'Galeri Konser' },
  { id: 'terms', label: 'Ketentuan' },
];

const TIER_GRADIENTS = [
  {
    card: 'from-violet-600 via-indigo-500 to-blue-500',
    dot: 'bg-blue-400',
    glow: 'rgba(99,102,241,0.38)',
  },
  {
    card: 'from-emerald-600 via-teal-500 to-cyan-500',
    dot: 'bg-emerald-400',
    glow: 'rgba(20,184,166,0.38)',
  },
  {
    card: 'from-rose-600 via-orange-500 to-amber-500',
    dot: 'bg-orange-400',
    glow: 'rgba(249,115,22,0.42)',
  },
];

function getTierPalette(index: number, total: number) {
  if (total <= 1) return TIER_GRADIENTS[0];
  if (index === total - 1) return TIER_GRADIENTS[2];
  if (index === 0) return TIER_GRADIENTS[0];
  return TIER_GRADIENTS[1];
}

function calcRemainingPct(remaining: number, total: number): number {
  if (total <= 0 || remaining <= 0) return 0;
  if (remaining >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((remaining / total) * 100)));
}

function computeAdminFee(price: number): number {
  if (price <= 0) return 0;
  return Math.max(5000, Math.round((price * 0.025) / 1000) * 1000);
}

export function CinematicEventDetail({
  event,
  mode,
  activeTab,
  onChangeMode,
  onChangeTab,
  onBack,
  onRefreshEvent,
}: CinematicEventDetailProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { isLight, setOverDarkHero } = useTheme();
  const visuals = useMemo(() => getEventVisuals(event.title), [event.title]);
  const isWorldTour = visuals.scope === 'WORLD_TOUR';

  const currentTab: DetailTab = mode === 'overview' ? 'overview' : activeTab;

  // Always false since all detail tabs live inside the unified themed Bento shell
  useEffect(() => {
    setOverDarkHero(false);
    return () => setOverDarkHero(false);
  }, [setOverDarkHero]);

  const [selectedTierIndex, setSelectedTierIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [hoveredGuestIdx, setHoveredGuestIdx] = useState<number | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<DocumentationPhoto | null>(null);
  const [bookingTierId, setBookingTierId] = useState<string | null>(null);
  const [bookedTicket, setBookedTicket] = useState<TicketItem | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  const [bookedSeats, setBookedSeats] = useState<BookedSeatItem[]>([]);
  const [heldSeats, setHeldSeats] = useState<HeldSeatItem[]>([]);
  const [isLoadingSeats, setIsLoadingSeats] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState<SelectedSeatInfo | null>(null);

  const loadBookedSeats = useCallback(async () => {
    if (!isWorldTour) {
      setBookedSeats([]);
      setHeldSeats([]);
      return;
    }
    setIsLoadingSeats(true);
    try {
      const res = await eventsApi.getSeats(event.id);
      setBookedSeats(res.bookedSeats);
      setHeldSeats(res.heldSeats);
    } catch {
      setBookedSeats([]);
      setHeldSeats([]);
    } finally {
      setIsLoadingSeats(false);
    }
  }, [event.id, isWorldTour]);

  const refreshEventAndSeats = useCallback(async () => {
    await onRefreshEvent();
    if (isWorldTour) {
      await loadBookedSeats();
    }
  }, [isWorldTour, loadBookedSeats, onRefreshEvent]);

  useEffect(() => {
    setSelectedTierIndex(0);
    setQuantity(1);
    setSelectedPhotoIndex(0);
    setHoveredGuestIdx(null);
    setBookedTicket(null);
    setBookingError(null);
    setLightboxPhoto(null);
    setCoverFailed(false);
    setSelectedSeat(null);
  }, [event.id]);

  useEffect(() => {
    void loadBookedSeats();
  }, [loadBookedSeats]);

  useEffect(() => {
    if (selectedTierIndex >= event.ticketTiers.length && event.ticketTiers.length > 0) {
      setSelectedTierIndex(0);
    }
  }, [event.ticketTiers.length, selectedTierIndex]);

  const hasTiers = event.ticketTiers.length > 0;
  const totalQuota = event.ticketTiers.reduce((sum, t) => sum + t.totalQuota, 0);
  const remainingQuota = event.ticketTiers.reduce((sum, t) => sum + t.remainingQuota, 0);
  const soldCount = Math.max(0, totalQuota - remainingQuota);
  const lowestPrice = hasTiers
    ? Math.min(...event.ticketTiers.map((t) => t.price))
    : null;
  const overallQuotaPct = calcRemainingPct(remainingQuota, totalQuota);

  const selectedTier = hasTiers ? event.ticketTiers[selectedTierIndex] ?? event.ticketTiers[0] : null;
  const maxQty = selectedTier ? Math.max(1, Math.min(4, selectedTier.remainingQuota)) : 1;

  useEffect(() => {
    setQuantity((prev) => Math.min(maxQty, Math.max(1, prev)));
  }, [maxQty]);

  const effectiveQty = isWorldTour ? 1 : quantity;
  const subtotal = selectedTier ? selectedTier.price * effectiveQty : 0;
  const adminFee = selectedTier ? computeAdminFee(subtotal) : 0;
  const totalAmount = subtotal + adminFee;

  const selectedPhoto =
    visuals.gallery[selectedPhotoIndex] ?? visuals.gallery[0] ?? null;

  const organizerName = event.creator?.name || 'TixFlow Live Promoter';
  const province = extractProvince(event.location);

  const handleSelectTab = (tab: DetailTab) => {
    onChangeTab(tab);
    onChangeMode(tab === 'overview' ? 'overview' : 'split');
  };

  const handleSelectTierById = (tierId: string) => {
    const idx = event.ticketTiers.findIndex((t) => t.id === tierId);
    if (idx !== -1 && idx !== selectedTierIndex) {
      setSelectedTierIndex(idx);
      setQuantity(1);
    }
    if (selectedSeat && selectedSeat.tierId !== tierId) {
      setSelectedSeat(null);
    }
  };

  // Retain an intent key across uncertain responses and page reloads in this tab.
  const orderIntent = useRef<{ fingerprint: string; key: string } | null>(null);
  const handleBookTier = async (tierId: string) => {
    if (bookingTierId) return;
    if (isWorldTour && (!selectedSeat || selectedSeat.tierId !== tierId)) {
      setBookingError('Pilih nomor kursi terlebih dahulu pada denah stadion.');
      return;
    }

    setBookingTierId(tierId);
    setBookingError(null);
    setBookedTicket(null);

    try {
      const seatToBook =
        isWorldTour && selectedSeat?.tierId === tierId ? selectedSeat.seatNumber : undefined;
      const fingerprint = JSON.stringify([user?.id, tierId, seatToBook ?? null, effectiveQty]);
      const storageKey = `tixflow-order-intent:${fingerprint}`;
      if (orderIntent.current?.fingerprint !== fingerprint) {
        let key: string | null = null;
        try { key = sessionStorage.getItem(storageKey); } catch { /* In-memory fallback */ }
        orderIntent.current = { fingerprint, key: key ?? crypto.randomUUID() };
      }
      try { sessionStorage.setItem(storageKey, orderIntent.current.key); } catch { /* In-memory fallback */ }
      const order = await ordersApi.create(tierId, seatToBook, effectiveQty, orderIntent.current.key);
      try { sessionStorage.removeItem(storageKey); } catch { /* No storage access */ }
      router.push(`/checkout/${order.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setBookingError(err.message);
        if (err.status === 409) {
          setSelectedSeat(null);
          await refreshEventAndSeats();
        }
      } else {
        setBookingError('Gagal membuat pesanan pembayaran. Silakan coba lagi.');
      }
      setBookingTierId(null);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (lightboxPhoto) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setLightboxPhoto(null);
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === '[') {
        e.preventDefault();
        const currentIdx = SUB_TABS.findIndex((t) => t.id === currentTab);
        const prevIdx = (currentIdx - 1 + SUB_TABS.length) % SUB_TABS.length;
        handleSelectTab(SUB_TABS[prevIdx].id);
        return;
      }

      if (e.key === 'ArrowRight' || e.key === ']') {
        e.preventDefault();
        const currentIdx = SUB_TABS.findIndex((t) => t.id === currentTab);
        const nextIdx = (currentIdx + 1) % SUB_TABS.length;
        handleSelectTab(SUB_TABS[nextIdx].id);
        return;
      }

      if (currentTab === 'overview') {
        if (e.key === 'Enter' || e.key === 'ArrowDown') {
          e.preventDefault();
          handleSelectTab('tiers');
        }
        return;
      }

      if (currentTab === 'tiers' && event.ticketTiers.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedTierIndex((prev) => (prev + 1) % event.ticketTiers.length);
          setQuantity(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedTierIndex(
            (prev) => (prev - 1 + event.ticketTiers.length) % event.ticketTiers.length,
          );
          setQuantity(1);
        } else if (
          e.key === 'Enter' &&
          selectedTier &&
          user?.role === 'PARTICIPANT' &&
          selectedTier.remainingQuota > 0 &&
          (!isWorldTour || (selectedSeat && selectedSeat.tierId === selectedTier.id))
        ) {
          e.preventDefault();
          void handleBookTier(selectedTier.id);
        }
      } else if (currentTab === 'docs' && visuals.gallery.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedPhotoIndex((prev) => (prev + 1) % visuals.gallery.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedPhotoIndex(
            (prev) => (prev - 1 + visuals.gallery.length) % visuals.gallery.length,
          );
        } else if (e.key === 'Enter' && selectedPhoto) {
          e.preventDefault();
          setLightboxPhoto(selectedPhoto);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const renderPrimaryCta = () => {
    const primaryBtnCls =
      'flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 text-xs font-extrabold uppercase tracking-[0.1em] text-[var(--accent-primary-text)] shadow-[0_10px_24px_rgba(67,56,202,0.28)] transition hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-muted)] disabled:shadow-none';

    if (!selectedTier) {
      return (
        <button
          type="button"
          disabled
          className="flex h-12 w-full cursor-not-allowed items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-muted)]"
        >
          Belum Ada Kategori
        </button>
      );
    }

    const soldOut = selectedTier.remainingQuota <= 0;
    const isBookingThis = bookingTierId === selectedTier.id;
    const hasMatchingSeat =
      !isWorldTour || (selectedSeat !== null && selectedSeat.tierId === selectedTier.id);

    if (!user) {
      return (
        <Link
          href={`/login?redirect=${encodeURIComponent(`/events/${event.id}`)}`}
          className={primaryBtnCls}
        >
          <span>Masuk untuk Memesan</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      );
    }

    if (user.role === 'PANITIA' || user.role === 'SUPER_ADMIN') {
      return (
        <button
          type="button"
          disabled
          className="flex h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-full bg-[var(--bg-subtle)] px-5 text-[11px] font-semibold text-[var(--text-muted)]"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Pemesanan Khusus Penonton
        </button>
      );
    }

    if (isWorldTour && !hasMatchingSeat && currentTab !== 'tiers' && !soldOut) {
      return (
        <button
          type="button"
          onClick={() => handleSelectTab('tiers')}
          className={primaryBtnCls}
        >
          <span>Pilih Kursi di Denah</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      );
    }

    return (
      <button
        type="button"
        disabled={soldOut || bookingTierId !== null || !hasMatchingSeat}
        onClick={() => void handleBookTier(selectedTier.id)}
        className={primaryBtnCls}
      >
        {isBookingThis ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Mengunci {isWorldTour ? 'Kursi' : 'Tiket'}...</span>
          </>
        ) : soldOut ? (
          <span>Kuota Habis</span>
        ) : isWorldTour ? (
          hasMatchingSeat && selectedSeat ? (
            <>
              <span>
                Lanjut Bayar {selectedSeat.seatNumber} • {formatCurrency(totalAmount)}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          ) : (
            <span>Pilih Kursi di Denah</span>
          )
        ) : (
          <>
            <span>Lanjut Bayar • {formatCurrency(totalAmount)}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </>
        )}
      </button>
    );
  };

  const renderGuestStarStrip = () => {
    if (!visuals.lineup || visuals.lineup.length === 0) return null;

    return (
      <ScrollReveal delay={0.06} y={22} scale={0.98}>
      <div className="relative overflow-hidden rounded-[26px] bg-[var(--bg-elevated)] px-5 py-4 ring-1 ring-[var(--border-default)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-amber-500/15 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Guest Star &amp; Lineup
            </h2>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--status-warning-text)]">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.95)]" />
              Headliner
            </span>
          </div>
          <span className="rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--status-warning-text)] ring-1 ring-[var(--status-warning-border)]">
            {visuals.lineup.length} Artis &amp; Band
          </span>
        </div>

        <div
          onMouseLeave={() => setHoveredGuestIdx(null)}
          className={`relative mt-4 grid gap-2 ${
            visuals.lineup.length > 6
              ? 'grid-cols-4 sm:grid-cols-6 md:grid-cols-8'
              : 'grid-cols-3 sm:grid-cols-6'
          }`}
        >
          {visuals.lineup.map((guest, idx) => {
            const isHovered = hoveredGuestIdx === idx;
            const isDimmed = hoveredGuestIdx !== null && !isHovered;

            return (
              <div
                key={guest.name}
                onMouseEnter={() => setHoveredGuestIdx(idx)}
                className={`flex cursor-pointer flex-col items-center text-center transition-all duration-300 ease-out ${
                  isHovered
                    ? 'z-10 -translate-y-1 scale-105 opacity-100'
                    : isDimmed
                      ? 'scale-95 opacity-45'
                      : 'opacity-95'
                }`}
              >
                <div
                  className={`relative h-16 w-16 overflow-hidden rounded-full bg-[var(--bg-subtle)] transition-all duration-300 sm:h-20 sm:w-20 xl:h-[84px] xl:w-[84px] ${
                    isHovered
                      ? guest.isHeadliner
                        ? 'shadow-[0_0_20px_rgba(245,158,11,0.55)] ring-2 ring-amber-400'
                        : 'shadow-[0_0_20px_rgba(99,102,241,0.55)] ring-2 ring-[var(--accent-primary)]'
                      : guest.isHeadliner
                        ? 'ring-1 ring-amber-400/50'
                        : 'ring-1 ring-[var(--border-strong)]'
                  }`}
                >
                  <img
                    src={guest.photoSrc}
                    alt={guest.name}
                    className={`h-full w-full object-cover object-top transition-transform duration-300 ${
                      isHovered ? 'scale-110' : 'scale-100'
                    }`}
                  />
                </div>
                <p className="mt-2 line-clamp-2 text-xs font-semibold leading-tight text-[var(--text-primary)] transition-colors">
                  {guest.name}
                </p>
                <p
                  className={`mt-0.5 text-[10px] leading-tight ${
                    guest.isHeadliner
                      ? 'text-[var(--status-warning-text)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {guest.isHeadliner ? 'Headliner' : 'Guest Star'}
                </p>
              </div>
            );
          })}
        </div>
      </div>
      </ScrollReveal>
    );
  };

  const scopeBadgeCls = isLight
    ? visuals.scope === 'WORLD_TOUR'
      ? 'bg-blue-600/10 text-blue-800 ring-1 ring-blue-600/25'
      : visuals.scope === 'FESTIVAL'
        ? 'bg-amber-600/10 text-amber-800 ring-1 ring-amber-600/25'
        : 'bg-emerald-700/10 text-emerald-800 ring-1 ring-emerald-700/25'
    : visuals.scope === 'WORLD_TOUR'
      ? 'bg-blue-500/25 text-blue-200 ring-1 ring-blue-400/40'
      : visuals.scope === 'FESTIVAL'
        ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40'
        : 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40';

  return (
    <div className="min-h-[100dvh] w-full bg-[var(--bg-canvas)] px-4 pb-14 pt-20 text-[var(--text-primary)] transition-colors duration-300 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        {/* Persistent Top Navigation Bar — Tab Pill STRICTLY Centered on Desktop */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:grid sm:grid-cols-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 justify-self-start rounded-full bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-default)] transition hover:bg-[var(--bg-surface)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Katalog
          </button>

          <div
            role="tablist"
            aria-label="Navigasi detail konser"
            className="no-scrollbar inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto justify-self-center rounded-full bg-[var(--bg-subtle)] p-1.5 ring-1 ring-[var(--border-default)] backdrop-blur-md"
          >
            {SUB_TABS.map((tab) => {
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'tiers' && (
                    <span
                      style={
                        isActive
                          ? {
                              backgroundColor:
                                'color-mix(in srgb, var(--surface-ink-text) 20%, transparent)',
                            }
                          : undefined
                      }
                      className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                        isActive
                          ? 'text-[var(--surface-ink-text)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)]'
                      }`}
                    >
                      {event.ticketTiers.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onBack}
            className="hidden items-center gap-1.5 justify-self-end rounded-full bg-[var(--bg-elevated)] px-3.5 py-2 text-[11px] font-medium text-[var(--text-secondary)] ring-1 ring-[var(--border-default)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] sm:inline-flex"
          >
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              ESC
            </span>
            Katalog
          </button>
        </div>

        {/* Persistent 12-Column Asymmetric Bento Grid */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* ================= LEFT 8 COLUMNS ================= */}
          <div className="flex flex-col gap-5 lg:col-span-8">
            {/* Persistent Top Row: Concert Spotlight Card + 2 Stacked Mini KPI Bento Cards */}
            <ScrollReveal y={18} scale={0.985} duration={0.42}>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              <div className="relative flex min-h-[206px] flex-col justify-between overflow-hidden rounded-[26px] bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)] ring-1 ring-[var(--border-default)] sm:p-6 md:col-span-8">
                {!coverFailed && (
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 w-full sm:w-[56%]"
                    style={{
                      maskImage:
                        'linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.35) 24%, rgba(0,0,0,0.88) 58%, rgba(0,0,0,1) 100%)',
                      WebkitMaskImage:
                        'linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.35) 24%, rgba(0,0,0,0.88) 58%, rgba(0,0,0,1) 100%)',
                    }}
                  >
                    <img
                      src={visuals.coverSrc}
                      alt={event.title}
                      onError={() => setCoverFailed(true)}
                      className="h-full w-full object-cover object-[50%_20%]"
                    />
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="tix-spotlight-scrim pointer-events-none absolute inset-0"
                />

                <div className="relative z-10 flex flex-wrap items-center gap-2 sm:max-w-[68%]">
                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] backdrop-blur-sm ${scopeBadgeCls}`}
                  >
                    {visuals.scopeLabel}
                  </span>
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--text-primary)] ring-1 ring-[var(--border-default)] backdrop-blur-sm">
                    {province}
                  </span>
                </div>

                <div className="relative z-10 mt-5 max-w-[90%] sm:max-w-[68%]">
                  <h1 className="font-display text-3xl font-bold uppercase leading-[1.02] tracking-wide text-[var(--text-primary)] sm:text-4xl">
                    {event.title}
                  </h1>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays
                        className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]"
                        aria-hidden="true"
                      />
                      {formatShortDate(event.eventDate)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin
                        className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]"
                        aria-hidden="true"
                      />
                      <span className="truncate">{event.location}</span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:col-span-4 md:grid-cols-1">
                <div className="relative overflow-hidden rounded-[22px] bg-[var(--bg-elevated)] p-3.5 ring-1 ring-[var(--border-default)] sm:rounded-[24px] sm:p-4">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-emerald-500/20 blur-2xl"
                  />
                  <div className="relative flex items-center justify-between gap-1.5">
                    <p className="truncate text-[11px] font-medium text-[var(--text-secondary)]">
                      Kuota Tersedia
                    </p>
                    <span className="shrink-0 rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 font-mono text-[9px] font-bold text-[var(--status-success-text)] sm:px-2.5 sm:text-[10px]">
                      {overallQuotaPct}%<span className="hidden sm:inline"> tersisa</span>
                    </span>
                  </div>
                  <p className="relative mt-1.5 whitespace-nowrap font-display text-2xl font-bold leading-none tabular-nums text-[var(--text-primary)] sm:text-3xl">
                    {remainingQuota}{' '}
                    <span className="font-mono text-[11px] font-medium text-[var(--text-muted)] sm:text-xs">
                      / {totalQuota}
                    </span>
                  </p>
                  <p className="relative mt-2 text-[10px] text-[var(--text-muted)]">
                    Sisa kuota • {soldCount} terjual
                  </p>
                  <div className="relative mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--status-success-text)] transition-all duration-300"
                      style={{ width: `${overallQuotaPct}%` }}
                    />
                  </div>
                </div>

                <div className="relative overflow-hidden rounded-[22px] bg-[var(--bg-elevated)] p-3.5 ring-1 ring-[var(--border-default)] sm:rounded-[24px] sm:p-4">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-indigo-500/20 blur-2xl"
                  />
                  <div className="relative flex items-center justify-between gap-1.5">
                    <p className="truncate text-[11px] font-medium text-[var(--text-secondary)]">
                      Mulai Dari
                    </p>
                    <span className="shrink-0 rounded-full bg-[var(--accent-primary-subtle)] px-2 py-0.5 text-[9px] font-bold text-[var(--accent-primary-ink)] sm:px-2.5 sm:text-[10px]">
                      {event.ticketTiers.length} Pilihan
                    </span>
                  </div>
                  <p className="relative mt-1.5 whitespace-nowrap font-display text-[22px] font-bold leading-none tabular-nums text-[var(--text-primary)] sm:text-2xl lg:text-3xl">
                    {lowestPrice !== null ? formatCurrency(lowestPrice) : 'Segera'}
                  </p>
                  <p className="relative mt-2.5 truncate text-[10px] text-[var(--text-muted)] sm:text-[11px]">
                    {organizerName}
                  </p>
                </div>
              </div>
            </div>
            </ScrollReveal>

            {/* Error / Feedback Banners */}
            {bookedTicket && (
              <div
                role="status"
                className="flex flex-col gap-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-4 text-[var(--status-success-text)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-[0.12em]">
                      Tiket Berhasil Dipesan
                    </h3>
                    <p className="mt-0.5 break-all font-mono text-xs opacity-90">
                      {bookedTicket.seatNumber ? `Kursi ${bookedTicket.seatNumber} • ` : ''}
                      {bookedTicket.ticketCode}
                    </p>
                  </div>
                </div>
                <Link
                  href="/my-tickets"
                  className="inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
                >
                  Tiket Saya
                </Link>
              </div>
            )}

            {bookingError && (
              <ErrorBanner title="Pemesanan Ditolak" message={bookingError} />
            )}

            {/* Dynamic Tab Content (swaps smoothly inside the same 8-column Bento slot) */}
            <AnimatePresence mode="wait">
              {currentTab === 'overview' && (
                <motion.div
                  key="tab-overview"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex flex-1 flex-col gap-5"
                >
                  <div className="flex flex-1 flex-col justify-between rounded-[26px] bg-[var(--bg-elevated)] p-5 ring-1 ring-[var(--border-default)] sm:p-6 lg:min-h-[342px]">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                          Tentang Konser
                        </h2>
                        <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                          {visuals.genre}
                        </span>
                      </div>

                      <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                        {event.description}
                      </p>

                      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[
                          {
                            label: 'Pintu Gerbang',
                            value: isWorldTour
                              ? 'Buka 90 menit sebelum show'
                              : 'Buka 60 menit sebelum acara',
                          },
                          {
                            label: 'Format Akses',
                            value: isWorldTour
                              ? 'Pilih kursi satuan (Denah)'
                              : visuals.scope === 'FESTIVAL'
                                ? 'Multi-panggung & zona F&B'
                                : 'Akses venue sesuai kategori',
                          },
                          {
                            label: 'Hold Pembayaran',
                            value: '10 menit kunci otomatis',
                          },
                          {
                            label: 'Validasi Masuk',
                            value: 'E-Ticket QR 1x scan',
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="rounded-2xl bg-[var(--bg-subtle)] p-3.5"
                          >
                            <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                              {item.label}
                            </dt>
                            <dd className="mt-1 text-xs font-bold leading-snug text-[var(--text-primary)]">
                              {item.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => handleSelectTab('tiers')}
                        className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)]"
                      >
                        <span>
                          {isWorldTour ? 'Buka Denah Stadion' : 'Pilih Kategori Tiket'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {renderGuestStarStrip()}
                </motion.div>
              )}

              {currentTab === 'tiers' && (
                <motion.div
                  key="tab-tiers"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex flex-1 flex-col gap-5"
                >
                  {isWorldTour && hasTiers ? (
                    <StadiumSeatingMap
                      event={event}
                      bookedSeats={bookedSeats}
                      heldSeats={heldSeats}
                      isLoadingSeats={isLoadingSeats}
                      selectedTierId={selectedTier?.id ?? null}
                      selectedSeat={selectedSeat}
                      onSelectTier={handleSelectTierById}
                      onSelectSeat={(sel) => {
                        setSelectedSeat(sel);
                        setBookingError(null);
                      }}
                      hidePricingBar
                    />
                  ) : (
                    <>
                      {visuals.lineup && visuals.lineup.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-[var(--bg-elevated)] px-4 py-3 ring-1 ring-[var(--border-default)]">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex shrink-0 -space-x-2">
                              {visuals.lineup.slice(0, 5).map((guest) => (
                                <img
                                  key={guest.name}
                                  src={guest.photoSrc}
                                  alt={guest.name}
                                  className="h-8 w-8 rounded-full object-cover object-top ring-2 ring-[var(--bg-elevated)]"
                                />
                              ))}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[var(--text-primary)]">
                                Lineup {visuals.lineup.length} Guest Star
                              </p>
                              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                                {visuals.lineup
                                  .slice(0, 4)
                                  .map((g) => g.name)
                                  .join(', ')}
                                {visuals.lineup.length > 4
                                  ? ` +${visuals.lineup.length - 4} lainnya`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSelectTab('overview')}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                          >
                            <span>Lihat Semua</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      <div className="flex flex-1 flex-col justify-between rounded-[26px] bg-[var(--bg-elevated)] p-5 ring-1 ring-[var(--border-default)] sm:p-6 lg:min-h-[342px]">
                        <div className="mb-4 flex items-center justify-between">
                          <h2 className="text-sm font-bold text-[var(--text-primary)]">
                            Pilih Kategori Tiket
                          </h2>
                          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                            {event.ticketTiers.length} pilihan
                          </span>
                        </div>

                        {!hasTiers ? (
                          <EmptyState
                            title="Belum Ada Kategori Tiket"
                            description="Panitia belum menambahkan kategori tiket untuk event ini."
                          />
                        ) : (
                          <div
                            className={`grid grid-cols-1 gap-4 ${
                              event.ticketTiers.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                            }`}
                          >
                            {event.ticketTiers.map((tier, idx) => {
                              const isSelected = idx === selectedTierIndex;
                              const palette = getTierPalette(idx, event.ticketTiers.length);
                              const pct = calcRemainingPct(
                                tier.remainingQuota,
                                tier.totalQuota,
                              );
                              const soldOut = tier.remainingQuota <= 0;
                              const accessLabel = getTierAccessLabel(visuals.scope, tier);
                              const perks = visuals.getTierPerks(tier).slice(0, 3);

                              return (
                                <button
                                  key={tier.id}
                                  type="button"
                                  onClick={() => handleSelectTierById(tier.id)}
                                  className={`relative flex flex-col justify-between gap-4 overflow-hidden rounded-[20px] p-4 text-left transition sm:p-5 ${
                                    isSelected
                                      ? 'bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] ring-2 ring-[var(--surface-ink)]'
                                      : 'bg-[var(--bg-subtle)] ring-1 ring-[var(--border-default)] hover:bg-[var(--bg-surface)] hover:ring-[var(--border-strong)]'
                                  }`}
                                >
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full blur-2xl"
                                    style={{
                                      backgroundColor: palette.glow,
                                      opacity: isLight ? 0.35 : 0.7,
                                    }}
                                  />

                                  {/* Top Row */}
                                  <div className="relative flex w-full items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${palette.dot}`}
                                      />
                                      {isSelected && (
                                        <span className="rounded-full bg-[var(--surface-ink)] px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.08em] text-[var(--surface-ink-text)]">
                                          Dipilih
                                        </span>
                                      )}
                                    </div>
                                    <span
                                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                                        soldOut
                                          ? 'border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                                          : 'border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                                      }`}
                                    >
                                      {soldOut ? 'Habis' : `${tier.remainingQuota} sisa`}
                                    </span>
                                  </div>

                                  {/* Title, Price & Access Type */}
                                  <div className="relative">
                                    <p className="font-display text-xl font-bold uppercase leading-tight tracking-wide text-[var(--text-primary)] sm:text-2xl">
                                      {tier.name}
                                    </p>
                                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--accent-primary-ink)] sm:text-base">
                                      {formatCurrency(tier.price)}
                                    </p>
                                    <span className="mt-2 inline-flex items-center rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] ring-1 ring-[var(--border-default)]">
                                      {accessLabel}
                                    </span>
                                  </div>

                                  {/* Differentiating Benefits per Tier */}
                                  <ul className="relative space-y-1.5 border-t border-[var(--border-default)] pt-3 text-[11px] leading-snug text-[var(--text-secondary)]">
                                    {perks.map((perk) => (
                                      <li key={perk} className="flex items-start gap-2">
                                        <Check
                                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-success-text)]"
                                          aria-hidden="true"
                                        />
                                        <span>{perk}</span>
                                      </li>
                                    ))}
                                  </ul>

                                  {/* Explicitly Labeled Quota Bar */}
                                  <div className="relative">
                                    <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-[var(--text-muted)]">
                                      <span>Sisa kuota</span>
                                      <span className="font-mono tabular-nums">
                                        {tier.remainingQuota}/{tier.totalQuota} ({pct}%)
                                      </span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-default)]">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${
                                          isSelected ? palette.dot : 'bg-[var(--text-muted)]'
                                        }`}
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </motion.div>
              )}

              {currentTab === 'docs' && (
                <motion.div
                  key="tab-docs"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex flex-1 flex-col rounded-[26px] bg-[var(--bg-elevated)] p-5 ring-1 ring-[var(--border-default)] sm:p-6 lg:min-h-[342px]"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      Galeri Foto Konser &amp; Tur
                    </h2>
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                      {visuals.gallery.length} foto
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {visuals.gallery.map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onMouseEnter={() => setSelectedPhotoIndex(idx)}
                        onClick={() => {
                          setSelectedPhotoIndex(idx);
                          setLightboxPhoto(photo);
                        }}
                        className="group overflow-hidden rounded-[20px] bg-[var(--bg-subtle)] text-left ring-1 ring-[var(--border-default)] transition hover:-translate-y-0.5 hover:ring-[var(--border-strong)]"
                      >
                        <div className="relative aspect-[16/9] w-full overflow-hidden">
                          <img
                            src={photo.src}
                            alt={photo.alt}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <span className="keep-dark absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
                            <Expand className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </div>
                        <div className="p-3">
                          <p className="text-xs font-bold text-[var(--text-primary)]">
                            {photo.title}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                            {photo.caption}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}

              {currentTab === 'terms' && (
                <motion.div
                  key="tab-terms"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="grid flex-1 grid-cols-1 gap-5 md:grid-cols-2 lg:min-h-[342px]"
                >
                  <div className="rounded-[26px] bg-[var(--bg-elevated)] p-6 ring-1 ring-[var(--border-default)]">
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      Kebijakan Tiket &amp; Area Venue
                    </h2>
                    <ul className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <li className="flex items-start gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3.5">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary-ink)]" />
                        <span>
                          <strong className="text-[var(--text-primary)]">
                            Batas Hold Pembayaran:
                          </strong>{' '}
                          Kursi atau kuota terkunci selama 10 menit saat checkout dan otomatis dilepas jika melewati batas waktu.
                        </span>
                      </li>
                      <li className="flex items-start gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3.5">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success-text)]" />
                        <span>
                          <strong className="text-[var(--text-primary)]">
                            Pembatalan &amp; Pemindahtanganan:
                          </strong>{' '}
                          Tiket yang sudah diterbitkan bersifat final (non-refundable), kecuali terjadi pembatalan resmi dari promotor.
                        </span>
                      </li>
                      <li className="flex items-start gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3.5">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning-text)]" />
                        <span>
                          <strong className="text-[var(--text-primary)]">
                            Barang Bawaan di Venue:
                          </strong>{' '}
                          Dilarang membawa kamera profesional/DSLR, senjata tajam, laser pointer, serta makanan atau minuman dari luar.
                        </span>
                      </li>
                    </ul>
                  </div>
                  <div className="rounded-[26px] bg-[var(--bg-elevated)] p-6 ring-1 ring-[var(--border-default)]">
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      Ketentuan Check-in Gerbang
                    </h2>
                    <ul className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <li className="flex items-start gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary-ink)]" />
                        <span>
                          Satu kode QR hanya berlaku untuk{' '}
                          <strong className="text-[var(--text-primary)]">
                            1 kali check-in
                          </strong>{' '}
                          dan langsung berubah status menjadi{' '}
                          <code className="text-[var(--accent-primary-ink)]">
                            USED
                          </code>
                          .
                        </span>
                      </li>
                      <li className="flex items-start gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success-text)]" />
                        <span>
                          Siapkan E-Ticket dari menu{' '}
                          <strong className="text-[var(--text-primary)]">
                            Tiket Saya
                          </strong>{' '}
                          sebelum tiba di lokasi acara.
                        </span>
                      </li>
                      <li className="flex items-start gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning-text)]" />
                        <span>
                          Hadir minimal 60 menit sebelum gerbang dibuka dengan kartu identitas sesuai nama pemesan.
                        </span>
                      </li>
                    </ul>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ================= RIGHT 4 COLUMNS: PERSISTENT RINGKASAN PESANAN ================= */}
          <aside className="lg:sticky lg:top-24 lg:col-span-4">
            <ScrollReveal delay={0.08} y={20} scale={0.985} duration={0.45}>
            <div className="flex flex-col gap-5 rounded-[26px] bg-[var(--bg-elevated)] p-5 [box-shadow:var(--shadow-elevated)] ring-1 ring-[var(--border-default)]">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    Ringkasan Pesanan
                  </span>
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                    {isWorldTour
                      ? 'STADION'
                      : visuals.scope === 'FESTIVAL'
                        ? 'FESTIVAL'
                        : 'LOKAL'}
                  </span>
                </div>

                <TierPassDeck
                  tiers={event.ticketTiers}
                  selectedIndex={selectedTierIndex}
                  scope={visuals.scope}
                  isWorldTour={isWorldTour}
                  selectedSeat={selectedSeat}
                  onSelectTier={handleSelectTierById}
                />
              </div>

              {isWorldTour ? (
                <div>
                  <p className="mb-2 text-xs font-bold text-[var(--text-primary)]">
                    Zona &amp; Kategori ({event.ticketTiers.length})
                  </p>
                  <div className="space-y-2">
                    {event.ticketTiers.map((tier, idx) => {
                      const isSelected = idx === selectedTierIndex;
                      const palette = getTierPalette(idx, event.ticketTiers.length);
                      const soldOut = tier.remainingQuota <= 0;
                      const seatChip =
                        selectedSeat?.tierId === tier.id ? selectedSeat.seatNumber : null;

                      return (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => handleSelectTierById(tier.id)}
                          className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition ${
                            isSelected
                              ? 'bg-[var(--bg-surface)] ring-1 ring-[var(--surface-ink)]'
                              : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)]'
                          }`}
                        >
                          <span
                            className={`h-8 w-2 shrink-0 rounded-full ${palette.dot}`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                                {tier.name}
                              </p>
                              {seatChip && (
                                <span className="shrink-0 rounded-md bg-[var(--surface-ink)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--surface-ink-text)]">
                                  {seatChip}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                              {soldOut
                                ? 'Kuota habis'
                                : `${tier.remainingQuota} kursi tersisa`}
                            </p>
                          </div>
                          <p className="shrink-0 font-mono text-xs font-bold tabular-nums text-[var(--text-primary)]">
                            {formatCurrency(tier.price)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                selectedTier && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3.5 ring-1 ring-[var(--border-default)]">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">
                        Jumlah Tiket
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        Maks. {maxQty} tiket per transaksi
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-surface)] p-1 ring-1 ring-[var(--border-default)]">
                      <button
                        type="button"
                        aria-label="Kurangi jumlah tiket"
                        disabled={quantity <= 1}
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="w-7 text-center font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Tambah jumlah tiket"
                        disabled={quantity >= maxQty || selectedTier.remainingQuota <= 0}
                        onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )
              )}

              {selectedTier && (
                <dl className="space-y-2 border-t border-[var(--border-default)] pt-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">
                      Harga Tiket ({effectiveQty} × {formatCurrency(selectedTier.price)})
                    </dt>
                    <dd className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                      {formatCurrency(subtotal)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">
                      Biaya Layanan (2,5%)
                    </dt>
                    <dd className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                      {formatCurrency(adminFee)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-2.5">
                    <dt className="text-sm font-bold text-[var(--text-primary)]">
                      Total Bayar
                    </dt>
                    <dd className="font-mono text-lg font-extrabold tabular-nums text-[var(--accent-primary-ink)]">
                      {formatCurrency(totalAmount)}
                    </dd>
                  </div>
                </dl>
              )}

              <div>{renderPrimaryCta()}</div>
            </div>
            </ScrollReveal>
          </aside>
        </div>
      </div>

      {/* Photo Lightbox Modal */}
      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="photo-modal-title"
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl overflow-hidden rounded-[24px] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-2xl ring-1 ring-[var(--border-default)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-default)] px-5 py-3.5">
              <h3 id="photo-modal-title" className="text-sm font-bold">
                {lightboxPhoto.title}
              </h3>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Tutup pratinjau foto"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-[var(--bg-canvas)] p-4">
              <img
                src={lightboxPhoto.src}
                alt={lightboxPhoto.alt}
                className="aspect-[16/9] max-h-[65vh] w-full rounded-2xl object-cover"
              />
            </div>
            <p className="border-t border-[var(--border-default)] px-5 py-3.5 text-sm text-[var(--text-secondary)]">
              {lightboxPhoto.caption}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
