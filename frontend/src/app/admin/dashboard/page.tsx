'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Globe,
  LayoutGrid,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Ticket,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  EventCardSkeleton,
  RoleGuardNotice,
} from '@/components/StateViews';
import { useAuth } from '@/context/AuthContext';
import { ApiError, eventsApi } from '@/lib/api';
import {
  INDONESIAN_PROVINCES,
  extractProvince,
  formatMonthLabel,
  getEventMonthKey,
  getEventVisuals,
  matchesBandSearch,
  type ConcertScope,
} from '@/lib/eventVisuals';
import { formatCurrency, formatShortDate } from '@/lib/format';
import type { EventItem } from '@/types/api';

type ScopeTab = 'ALL' | ConcertScope;
type ChartMetric = 'revenue' | 'sold' | 'count';

interface TierDraft {
  name: string;
  price: string;
  totalQuota: string;
}

const DEFAULT_TIER_DRAFT: TierDraft = {
  name: '',
  price: '0',
  totalQuota: '50',
};

const SCOPE_LABEL: Record<ConcertScope, string> = {
  WORLD_TOUR: 'TUR DUNIA',
  FESTIVAL: 'FESTIVAL',
  LOCAL: 'TIKET LOKAL',
};

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const QUICK_AVATAR_WINDOW = 6;

function getEventQuotaStats(ev: EventItem) {
  const totalQuota = ev.ticketTiers.reduce((s, t) => s + t.totalQuota, 0);
  const remainingQuota = ev.ticketTiers.reduce((s, t) => s + t.remainingQuota, 0);
  const sold = Math.max(0, totalQuota - remainingQuota);
  const revenue = ev.ticketTiers.reduce(
    (s, t) => s + Math.max(0, t.totalQuota - t.remainingQuota) * t.price,
    0,
  );
  const minPrice =
    ev.ticketTiers.length > 0
      ? Math.min(...ev.ticketTiers.map((t) => t.price))
      : 0;
  const remainingPct =
    totalQuota > 0 ? Math.round((remainingQuota / totalQuota) * 100) : 0;
  const soldPct = totalQuota > 0 ? Math.round((sold / totalQuota) * 100) : 0;

  let status: 'AVAILABLE' | 'LOW' | 'SOLD_OUT' = 'AVAILABLE';
  if (totalQuota > 0 && remainingQuota <= 0) status = 'SOLD_OUT';
  else if (totalQuota > 0 && remainingPct <= 25) status = 'LOW';

  return {
    totalQuota,
    remainingQuota,
    sold,
    revenue,
    minPrice,
    remainingPct,
    soldPct,
    status,
  };
}

function formatCompactIdr(value: number): string {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (value >= 1_000_000) {
    return `${Math.round(value / 1_000_000)}jt`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}rb`;
  }
  return String(value);
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, logout } = useAuth();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & interactive state
  const [scopeTab, setScopeTab] = useState<ScopeTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('revenue');
  const [activeChartMonth, setActiveChartMonth] = useState<number | null>(null);
  const [monthFilterKey, setMonthFilterKey] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [quickOffset, setQuickOffset] = useState(0);

  // Feedback banner
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Create Event modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [venue, setVenue] = useState('');
  const [province, setProvince] = useState<string>('DKI Jakarta');
  const [concertScope, setConcertScope] = useState<ConcertScope>('WORLD_TOUR');
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [eventFormError, setEventFormError] = useState<string | null>(null);

  // Inline Add Tier form state
  const [isAddTierOpen, setIsAddTierOpen] = useState(false);
  const [tierDraft, setTierDraft] = useState<TierDraft>(DEFAULT_TIER_DRAFT);
  const [creatingTier, setCreatingTier] = useState(false);
  const [tierError, setTierError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await eventsApi.managed();
      setEvents(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Gagal memuat daftar konser.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (user?.role === 'PANITIA') {
      void loadEvents();
    } else {
      setIsLoading(false);
    }
  }, [authLoading, user, loadEvents]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    if (!isCreateModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCreateModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isCreateModalOpen]);

  // Reset inline add-tier form when switching selected concert
  useEffect(() => {
    setIsAddTierOpen(false);
    setTierDraft(DEFAULT_TIER_DRAFT);
    setTierError(null);
  }, [selectedEventId]);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  // Global analytics across all concerts
  const analytics = useMemo(() => {
    let totalTiers = 0;
    let totalQuota = 0;
    let remainingQuota = 0;
    let totalRevenue = 0;
    const provinceSet = new Set<string>();

    const byScope: Record<ConcertScope, { count: number; sold: number; quota: number }> = {
      WORLD_TOUR: { count: 0, sold: 0, quota: 0 },
      FESTIVAL: { count: 0, sold: 0, quota: 0 },
      LOCAL: { count: 0, sold: 0, quota: 0 },
    };

    for (const ev of events) {
      const vis = getEventVisuals(ev.title);
      const st = getEventQuotaStats(ev);
      totalTiers += ev.ticketTiers.length;
      totalQuota += st.totalQuota;
      remainingQuota += st.remainingQuota;
      totalRevenue += st.revenue;
      provinceSet.add(extractProvince(ev.location));

      byScope[vis.scope].count += 1;
      byScope[vis.scope].sold += st.sold;
      byScope[vis.scope].quota += st.totalQuota;
    }

    const totalSold = Math.max(0, totalQuota - remainingQuota);
    const remainingPct =
      totalQuota > 0 ? Math.round((remainingQuota / totalQuota) * 100) : 0;
    const soldPct =
      totalQuota > 0 ? Math.round((totalSold / totalQuota) * 100) : 0;

    return {
      totalEvents: events.length,
      totalTiers,
      totalQuota,
      remainingQuota,
      totalSold,
      remainingPct,
      soldPct,
      totalRevenue,
      byScope,
      provinceCount: provinceSet.size,
    };
  }, [events]);

  // 12-month chart data filtered by active scope
  const chartData = useMemo(() => {
    const scopedEvents =
      scopeTab === 'ALL'
        ? events
        : events.filter((ev) => getEventVisuals(ev.title).scope === scopeTab);

    const buckets = MONTHS_SHORT.map((label, idx) => ({
      index: idx,
      label,
      monthKey: `2027-${String(idx + 1).padStart(2, '0')}`,
      revenue: 0,
      sold: 0,
      count: 0,
    }));

    let scopedRevenue = 0;
    let scopedSold = 0;
    let scopedCount = 0;

    for (const ev of scopedEvents) {
      const d = new Date(ev.eventDate);
      if (Number.isNaN(d.getTime())) continue;
      const monthIdx = d.getMonth();
      const year = d.getFullYear();
      const st = getEventQuotaStats(ev);
      buckets[monthIdx].revenue += st.revenue;
      buckets[monthIdx].sold += st.sold;
      buckets[monthIdx].count += 1;
      buckets[monthIdx].monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
      scopedRevenue += st.revenue;
      scopedSold += st.sold;
      scopedCount += 1;
    }

    const values = buckets.map((b) => b[chartMetric]);
    const maxValue = Math.max(1, ...values);

    let peakIndex = 0;
    for (let i = 1; i < buckets.length; i++) {
      if (buckets[i][chartMetric] > buckets[peakIndex][chartMetric]) {
        peakIndex = i;
      }
    }

    return {
      buckets,
      maxValue,
      peakIndex,
      scopedRevenue,
      scopedSold,
      scopedCount,
    };
  }, [events, scopeTab, chartMetric]);

  const highlightedMonthIdx =
    activeChartMonth !== null ? activeChartMonth : chartData.peakIndex;

  // Filtered directory list
  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (scopeTab !== 'ALL' && getEventVisuals(ev.title).scope !== scopeTab) {
        return false;
      }
      if (monthFilterKey && getEventMonthKey(ev.eventDate) !== monthFilterKey) {
        return false;
      }
      if (searchQuery.trim() && !matchesBandSearch(ev, searchQuery)) {
        return false;
      }
      return true;
    });
  }, [events, scopeTab, monthFilterKey, searchQuery]);

  // Keep selected event valid
  useEffect(() => {
    if (events.length === 0) {
      setSelectedEventId(null);
      return;
    }
    if (
      !selectedEventId ||
      !events.some((ev) => ev.id === selectedEventId)
    ) {
      setSelectedEventId(events[0].id);
    }
  }, [events, selectedEventId]);

  const selectedEvent = useMemo(
    () =>
      events.find((ev) => ev.id === selectedEventId) ??
      filteredEvents[0] ??
      events[0] ??
      null,
    [events, filteredEvents, selectedEventId],
  );

  const selectedStats = useMemo(
    () => (selectedEvent ? getEventQuotaStats(selectedEvent) : null),
    [selectedEvent],
  );

  const selectedVisuals = useMemo(
    () => (selectedEvent ? getEventVisuals(selectedEvent.title) : null),
    [selectedEvent],
  );

  // Clean 6-avatar window (zero mid-circle clipping)
  const visibleQuickEvents = useMemo(() => {
    if (events.length <= QUICK_AVATAR_WINDOW) return events;
    const list: EventItem[] = [];
    for (let i = 0; i < QUICK_AVATAR_WINDOW; i++) {
      list.push(events[(quickOffset + i) % events.length]);
    }
    return list;
  }, [events, quickOffset]);

  const handleAdvanceQuickStrip = () => {
    if (events.length === 0) return;
    const nextOffset =
      events.length > QUICK_AVATAR_WINDOW
        ? (quickOffset + 1) % events.length
        : 0;
    setQuickOffset(nextOffset);
    const currentIdx = events.findIndex((ev) => ev.id === selectedEvent?.id);
    const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % events.length;
    setSelectedEventId(events[nextIdx].id);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setEventFormError(null);

    const parsedDate = new Date(eventDate);
    if (Number.isNaN(parsedDate.getTime())) {
      setEventFormError('Tanggal & waktu konser tidak valid.');
      return;
    }

    setCreatingEvent(true);
    try {
      const trimmedTitle = title.trim();
      let normalizedTitle = trimmedTitle;
      if (
        concertScope === 'WORLD_TOUR' &&
        !trimmedTitle.toLowerCase().includes('world tour')
      ) {
        normalizedTitle = `${trimmedTitle} — World Tour`;
      } else if (
        concertScope === 'FESTIVAL' &&
        !trimmedTitle.toLowerCase().includes('fest')
      ) {
        normalizedTitle = `${trimmedTitle} Fest`;
      }

      const combinedLocation = venue
        .toLowerCase()
        .includes(province.toLowerCase())
        ? venue.trim()
        : `${venue.trim()}, ${province}`;

      const created = await eventsApi.create({
        title: normalizedTitle,
        description: description.trim(),
        eventDate: parsedDate.toISOString(),
        location: combinedLocation,
      });

      setTitle('');
      setDescription('');
      setEventDate('');
      setVenue('');
      setIsCreateModalOpen(false);
      setScopeTab('ALL');
      setMonthFilterKey(null);
      setSearchQuery('');
      setToastMessage(`Konser "${created.title}" berhasil dibuat.`);
      await loadEvents();
      setSelectedEventId(created.id);
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.errors?.map((item) => item.message).join(' • ');
        setEventFormError(detail ? `${err.message}: ${detail}` : err.message);
      } else {
        setEventFormError('Gagal menyimpan konser baru.');
      }
    } finally {
      setCreatingEvent(false);
    }
  };

  const handleCreateTier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setTierError(null);

    const priceNum = Number(tierDraft.price);
    const quotaNum = Number(tierDraft.totalQuota);

    if (!Number.isInteger(priceNum) || priceNum < 0 || (priceNum > 0 && priceNum < 1000)) {
      setTierError('Harga harus 0 (Gratis) atau minimal Rp 1.000.');
      return;
    }
    if (!Number.isInteger(quotaNum) || quotaNum < 1) {
      setTierError('Kuota total minimal 1 tiket.');
      return;
    }

    setCreatingTier(true);
    try {
      const created = await eventsApi.createTier(selectedEvent.id, {
        name: tierDraft.name.trim(),
        price: priceNum,
        totalQuota: quotaNum,
      });
      setTierDraft(DEFAULT_TIER_DRAFT);
      setIsAddTierOpen(false);
      setToastMessage(
        `Kategori "${created.name}" (${created.totalQuota} kuota) ditambahkan ke ${selectedEvent.title}.`,
      );
      await loadEvents();
    } catch (err) {
      setTierError(
        err instanceof ApiError
          ? err.message
          : 'Gagal menambahkan kategori tiket.',
      );
    } finally {
      setCreatingTier(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-[1480px] space-y-5 px-4 pb-16 pt-24 sm:px-8">
        <EventCardSkeleton />
        <EventCardSkeleton />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="unauthenticated"
          requiredRole="PANITIA"
          redirectPath="/admin/dashboard"
        />
      </div>
    );
  }

  if (user.role !== 'PANITIA') {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-28 sm:px-6">
        <RoleGuardNotice
          mode="forbidden"
          requiredRole="PANITIA"
          redirectPath="/admin/dashboard"
        />
      </div>
    );
  }

  const cardCls =
    'rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-card)]';

  const railPillCls =
    'rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]';

  const railItemCls = (active: boolean) =>
    active
      ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)] shadow-sm'
      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]';

  const chartHeadlineValue =
    chartMetric === 'revenue'
      ? formatCurrency(chartData.scopedRevenue)
      : chartMetric === 'sold'
        ? `${chartData.scopedSold.toLocaleString('id-ID')} Tiket`
        : `${chartData.scopedCount} Konser`;

  const activeBucket = chartData.buckets[highlightedMonthIdx];
  const activeTooltipText =
    chartMetric === 'revenue'
      ? formatCurrency(activeBucket?.revenue ?? 0)
      : chartMetric === 'sold'
        ? `${(activeBucket?.sold ?? 0).toLocaleString('id-ID')} terjual`
        : `${activeBucket?.count ?? 0} konser`;

  return (
    <div className="mx-auto max-w-[1480px] px-4 pb-16 pt-24 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        {/* ================= 1. LEFT DUAL-PILL FLOATING ICON RAIL (COMPACT) ================= */}
        <aside
          aria-label="Navigasi cepat promotor"
          className="hidden w-[60px] shrink-0 flex-col gap-4 lg:sticky lg:top-24 lg:flex"
        >
          <div className={`flex flex-col items-center gap-1.5 p-2 ${railPillCls}`}>
            {(
              [
                { id: 'ALL', label: 'Semua Konser', icon: LayoutGrid },
                { id: 'WORLD_TOUR', label: 'Tur Dunia', icon: Globe },
                { id: 'FESTIVAL', label: 'Festival', icon: Sparkles },
                { id: 'LOCAL', label: 'Tiket Lokal', icon: MapPin },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = scopeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScopeTab(item.id)}
                  aria-label={item.label}
                  title={item.label}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition ${railItemCls(active)}`}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              );
            })}

            <span className="my-0.5 h-px w-6 bg-[var(--border-default)]" />

            <button
              type="button"
              onClick={() => {
                setEventFormError(null);
                setIsCreateModalOpen(true);
              }}
              aria-label="Buat Konser Baru"
              title="Buat Konser Baru"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition ${railItemCls(false)}`}
            >
              <CalendarPlus className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            <Link
              href="/admin/scan"
              aria-label="Scanner QR Gerbang"
              title="Scanner QR Gerbang"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition ${railItemCls(false)}`}
            >
              <QrCode className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          </div>

          <div className={`flex flex-col items-center gap-1.5 p-2 ${railPillCls}`}>
            <button
              type="button"
              onClick={() => void loadEvents()}
              disabled={isLoading}
              aria-label="Muat Ulang Data"
              title="Muat Ulang Data"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition disabled:opacity-50 ${railItemCls(false)}`}
            >
              <RefreshCw
                className={`h-[17px] w-[17px] ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <Link
              href="/"
              aria-label="Lihat Katalog Publik"
              title="Lihat Katalog Publik"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition ${railItemCls(false)}`}
            >
              <ExternalLink className="h-[17px] w-[17px]" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Keluar"
              title="Keluar"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-text)]"
            >
              <LogOut className="h-[17px] w-[17px]" aria-hidden="true" />
            </button>
          </div>
        </aside>

        {/* ================= MAIN BENTO WORKSPACE (ZERO DEAD SPACE) ================= */}
        <div className="min-w-0 flex-1 space-y-4">
          {/* ROW 1: FLUSH 12-COLUMN BENTO BLOCK */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:items-stretch">
            {/* LEFT/CENTER 8 COLS */}
            <div className="flex min-w-0 flex-col gap-4 xl:col-span-8">
              {/* Greeting & Search Row */}
              <header className="flex flex-wrap items-center justify-between gap-4 pb-0.5">
                <div>
                  <h1 className="font-display text-3xl font-extrabold tracking-wide text-[var(--text-primary)] sm:text-4xl">
                    Halo, {user.name.split(' ')[0]}
                  </h1>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)] sm:text-sm">
                    Pantau penjualan tiket, sisa kuota stadion, dan kelola jadwal konser secara real-time.
                  </p>
                </div>

                <div className="relative w-full sm:w-[260px]">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-search-concert"
                    name="admin-search-concert"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari konser, artis, venue..."
                    className="h-11 w-full rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] pl-10 pr-4 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-card)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                </div>
              </header>

              {/* Success Toast */}
              {toastMessage && (
                <div
                  role="status"
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-3 text-xs font-semibold text-[var(--status-success-text)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    {toastMessage}
                  </span>
                  <button
                    type="button"
                    onClick={() => setToastMessage(null)}
                    aria-label="Tutup notifikasi"
                    className="rounded-full p-1 hover:bg-black/10"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Top Bento Stats Row (Kapasitas Konser + 2x2 KPI Grid) */}
              <section
                aria-label="Ringkasan kapasitas dan statistik konser"
                className="grid grid-cols-1 gap-4 xl:grid-cols-12"
              >
                {/* Left Feature Card */}
                <div
                  className={`flex flex-col justify-between p-5 xl:col-span-5 ${cardCls}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-[var(--text-primary)]">
                        Kapasitas Konser
                      </h2>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        Distribusi seluruh kategori
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEventFormError(null);
                        setIsCreateModalOpen(true);
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--accent-primary)] px-3.5 text-[11px] font-bold text-[var(--accent-primary-text)] shadow-sm transition hover:bg-[var(--accent-primary-hover)]"
                    >
                      <span>Tambah</span>
                      <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-4xl font-extrabold tabular-nums text-[var(--text-primary)]">
                        {analytics.totalQuota.toLocaleString('id-ID')}
                      </span>
                      <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Tiket
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      Total Kapasitas Aktif
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'WORLD_TOUR',
                          label: 'Tur Dunia',
                          count: analytics.byScope.WORLD_TOUR.count,
                          icon: Globe,
                          iconCls:
                            'bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]',
                        },
                        {
                          id: 'FESTIVAL',
                          label: 'Festival',
                          count: analytics.byScope.FESTIVAL.count,
                          icon: Sparkles,
                          iconCls:
                            'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
                        },
                        {
                          id: 'LOCAL',
                          label: 'Lokal',
                          count: analytics.byScope.LOCAL.count,
                          icon: MapPin,
                          iconCls:
                            'bg-[var(--status-success-bg)] text-[var(--status-success-text)]',
                        },
                      ] as const
                    ).map((tile) => {
                      const Icon = tile.icon;
                      const active = scopeTab === tile.id;
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          onClick={() =>
                            setScopeTab((prev) =>
                              prev === tile.id ? 'ALL' : tile.id,
                            )
                          }
                          className={`flex flex-col items-center gap-1.5 rounded-2xl bg-[var(--bg-subtle)] px-2 py-2.5 text-center transition hover:bg-[var(--bg-subtle-hover)] ${
                            active ? 'ring-2 ring-[var(--surface-ink)]' : ''
                          }`}
                        >
                          <span
                            className={`flex h-8 w-8 items-center justify-center rounded-xl ${tile.iconCls}`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="text-[11px] font-bold leading-tight text-[var(--text-primary)]">
                            {tile.label}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">
                            {tile.count} evt
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right 2x2 KPI Grid */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-7">
                  <div className={`flex flex-col justify-between p-5 ${cardCls}`}>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)]">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
                          <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                        </span>
                        Total Konser
                      </span>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                        {analytics.provinceCount} Provinsi
                      </span>
                    </div>
                    <div className="mt-5 flex items-baseline justify-between gap-2">
                      <p className="font-display text-4xl font-extrabold tabular-nums text-[var(--text-primary)]">
                        {analytics.totalEvents}
                      </p>
                      <span className="text-[11px] font-semibold text-[var(--status-success-text)]">
                        Aktif ↗
                      </span>
                    </div>
                  </div>

                  <div className={`flex flex-col justify-between p-5 ${cardCls}`}>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)]">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]">
                          <Ticket className="h-4 w-4" aria-hidden="true" />
                        </span>
                        Kategori Tiket
                      </span>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                        Terdaftar
                      </span>
                    </div>
                    <div className="mt-5 flex items-baseline justify-between gap-2">
                      <p className="font-display text-4xl font-extrabold tabular-nums text-[var(--text-primary)]">
                        {analytics.totalTiers}
                      </p>
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        ~
                        {(analytics.totalEvents > 0
                          ? analytics.totalTiers / analytics.totalEvents
                          : 0
                        ).toFixed(1)}{' '}
                        / event
                      </span>
                    </div>
                  </div>

                  <div className={`flex flex-col justify-between p-5 ${cardCls}`}>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)]">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]">
                          <TrendingUp className="h-4 w-4" aria-hidden="true" />
                        </span>
                        Tiket Terjual
                      </span>
                      <span className="rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--status-success-text)]">
                        {analytics.soldPct}% ↗
                      </span>
                    </div>
                    <div className="mt-5 flex items-baseline justify-between gap-2">
                      <p className="font-display text-4xl font-extrabold tabular-nums text-[var(--text-primary)]">
                        {analytics.totalSold.toLocaleString('id-ID')}
                      </p>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {formatCompactIdr(analytics.totalRevenue)}
                      </span>
                    </div>
                  </div>

                  <div className={`flex flex-col justify-between p-5 ${cardCls}`}>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)]">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-text)]">
                          <Users className="h-4 w-4" aria-hidden="true" />
                        </span>
                        Kuota Tersisa
                      </span>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-primary)]">
                        {analytics.remainingPct}% sisa
                      </span>
                    </div>
                    <div className="mt-5 flex items-baseline justify-between gap-2">
                      <p className="font-display text-4xl font-extrabold tabular-nums text-[var(--text-primary)]">
                        {analytics.remainingQuota.toLocaleString('id-ID')}
                      </p>
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        tersedia
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Interactive 12-Month Bar Chart Card (Stretches Flush with Right Column) */}
              <section
                aria-label="Grafik alur penjualan bulanan"
                className={`flex flex-1 flex-col justify-between p-5 sm:p-6 ${cardCls}`}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-secondary)]">
                        Alur Penjualan &amp; Jadwal
                      </p>
                      <p className="mt-1 font-display text-3xl font-extrabold tabular-nums text-[var(--text-primary)] sm:text-4xl">
                        {chartHeadlineValue}
                      </p>
                    </div>

                    <select
                      id="admin-chart-scope"
                      name="admin-chart-scope"
                      aria-label="Filter skala grafik"
                      value={scopeTab}
                      onChange={(e) => {
                        setScopeTab(e.target.value as ScopeTab);
                        setActiveChartMonth(null);
                      }}
                      className="h-9 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                    >
                      <option value="ALL">Semua Skala</option>
                      <option value="WORLD_TOUR">Tur Dunia</option>
                      <option value="FESTIVAL">Festival</option>
                      <option value="LOCAL">Tiket Lokal</option>
                    </select>
                  </div>

                  {/* Metric Tabs */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1.5">
                      {(
                        [
                          { id: 'revenue', label: 'Omzet' },
                          { id: 'sold', label: 'Terjual' },
                          { id: 'count', label: 'Konser' },
                        ] as const
                      ).map((tab) => {
                        const active = chartMetric === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setChartMetric(tab.id);
                              setActiveChartMonth(null);
                            }}
                            className={`rounded-full px-3 py-1 text-xs transition ${
                              active
                                ? 'bg-[var(--surface-ink)] font-bold text-[var(--surface-ink-text)]'
                                : 'font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    {monthFilterKey && (
                      <button
                        type="button"
                        onClick={() => setMonthFilterKey(null)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-ink)] px-3 py-1 text-[11px] font-semibold text-[var(--surface-ink-text)]"
                      >
                        <span>Filter: {formatMonthLabel(monthFilterKey)}</span>
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {/* 12-Month Bars */}
                <div className="mt-4 flex items-end gap-2 sm:gap-3">
                  <div className="hidden h-[214px] w-11 shrink-0 flex-col justify-between pb-6 text-right font-mono text-[10px] text-[var(--text-muted)] sm:flex">
                    <span>
                      {chartMetric === 'revenue'
                        ? formatCompactIdr(chartData.maxValue)
                        : chartData.maxValue}
                    </span>
                    <span>
                      {chartMetric === 'revenue'
                        ? formatCompactIdr(Math.round(chartData.maxValue / 2))
                        : Math.round(chartData.maxValue / 2)}
                    </span>
                    <span>0</span>
                  </div>

                  <div className="grid flex-1 grid-cols-12 items-end gap-1.5 sm:gap-2.5">
                    {chartData.buckets.map((bucket) => {
                      const val = bucket[chartMetric];
                      const isActive = bucket.index === highlightedMonthIdx;
                      const barHeightPx =
                        val > 0
                          ? Math.max(20, Math.round((val / chartData.maxValue) * 164))
                          : 8;

                      return (
                        <button
                          key={bucket.label}
                          type="button"
                          onClick={() => {
                            setActiveChartMonth(bucket.index);
                            if (bucket.count > 0) {
                              setMonthFilterKey((prev) =>
                                prev === bucket.monthKey ? null : bucket.monthKey,
                              );
                            }
                          }}
                          title={`${bucket.label}: ${
                            chartMetric === 'revenue'
                              ? formatCurrency(bucket.revenue)
                              : chartMetric === 'sold'
                                ? `${bucket.sold} tiket terjual`
                                : `${bucket.count} konser`
                          }`}
                          className="group relative flex flex-col items-center justify-end gap-2 focus:outline-none"
                        >
                          <div className="flex h-[204px] w-full items-end justify-center">
                            <div
                              style={{ height: `${barHeightPx}px` }}
                              className={`relative w-full max-w-[38px] rounded-b-md rounded-t-xl transition-all duration-300 ${
                                isActive
                                  ? 'bg-gradient-to-t from-[#9DE01E] to-[#C6F135] shadow-[0_8px_20px_rgba(198,241,53,0.34)]'
                                  : val > 0
                                    ? 'bg-[var(--bg-subtle-hover)] group-hover:opacity-80'
                                    : 'bg-[var(--bg-subtle)]'
                              }`}
                            >
                              {isActive && (
                                <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--surface-ink)] px-2.5 py-1 font-mono text-[10px] font-bold text-[var(--surface-ink-text)] shadow-md">
                                  {activeTooltipText}
                                  <span
                                    aria-hidden="true"
                                    className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-[var(--surface-ink)]"
                                  />
                                </div>
                              )}
                            </div>
                          </div>

                          <span
                            className={`text-[10px] font-semibold transition ${
                              isActive
                                ? 'text-[var(--text-primary)]'
                                : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {bucket.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>

            {/* RIGHT 4 COLS (STRETCHES FLUSH WITH LEFT 8 COLS) */}
            <aside
              aria-label="Inspektor konser terpilih dan aksi cepat"
              className="flex flex-col gap-4 xl:col-span-4"
            >
              {/* Card 1: Clean 6-Avatar Quick Select Window (Zero Clipping) */}
              <div className={`p-5 ${cardCls}`}>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Akses Cepat Konser
                </h2>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Pilih konser untuk cek detail &amp; tambah kategori
                </p>

                <div className="mt-3.5 flex items-center justify-between gap-2">
                  <div className="flex flex-1 items-center justify-between gap-1.5 py-1">
                    {visibleQuickEvents.map((ev) => {
                      const vis = getEventVisuals(ev.title);
                      const active = ev.id === selectedEvent?.id;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedEventId(ev.id)}
                          title={ev.title}
                          className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-full transition hover:scale-105 sm:h-11 sm:w-11 ${
                            active
                              ? 'ring-2 ring-[var(--accent-brand)] ring-offset-2 ring-offset-[var(--bg-surface)]'
                              : 'ring-1 ring-[var(--border-strong)]'
                          }`}
                        >
                          <img
                            src={vis.coverSrc}
                            alt={ev.title}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleAdvanceQuickStrip}
                    aria-label="Konser berikutnya"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Card 2: Dark Glowing Concert Pass Card + Action Pills + Tier Manager */}
              {selectedEvent && selectedStats && selectedVisuals && (
                <div className={`flex flex-1 flex-col justify-between p-5 ${cardCls}`}>
                  <div>
                    {/* Dark Glowing Pass Card (.keep-dark preserves warm charcoal hero contrast) */}
                    <div className="keep-dark relative overflow-hidden rounded-[20px] bg-gradient-to-br from-[#242320] via-[#1E1D1B] to-[#1A2213] p-5 text-[#F3EEE8] shadow-[0_18px_36px_-10px_rgba(30,29,27,0.38)]">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[#C6F135]/20 blur-2xl"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-12 -left-8 h-32 w-32 rounded-full bg-[#C6F135]/15 blur-2xl"
                      />

                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <span className="inline-flex h-7 w-9 items-center justify-center rounded-md border border-white/25 bg-white/10">
                          <Ticket
                            className="h-3.5 w-3.5 text-[#C6F135]"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="rounded-full bg-[#C6F135] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#1E1D1B]">
                          {SCOPE_LABEL[selectedVisuals.scope]}
                        </span>
                      </div>

                      <div className="relative z-10 mt-5">
                        <h3 className="line-clamp-2 font-display text-xl font-extrabold uppercase leading-tight tracking-wide text-white">
                          {selectedEvent.title}
                        </h3>
                        <p className="mt-2 font-mono text-sm font-bold tracking-wider text-[#C6F135]">
                          {selectedStats.remainingQuota} /{' '}
                          {selectedStats.totalQuota}{' '}
                          <span className="text-[10px] font-semibold uppercase text-white/70">
                            sisa tiket
                          </span>
                        </p>
                      </div>

                      <div className="relative z-10 mt-5 flex items-end justify-between gap-3 border-t border-white/15 pt-3 text-[10px]">
                        <div className="min-w-0">
                          <p className="uppercase tracking-[0.12em] text-white/55">
                            Provinsi
                          </p>
                          <p className="mt-0.5 truncate font-semibold text-white">
                            {extractProvince(selectedEvent.location)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="uppercase tracking-[0.12em] text-white/55">
                            Mulai Dari
                          </p>
                          <p className="mt-0.5 font-mono font-bold text-white">
                            {selectedEvent.ticketTiers.length > 0
                              ? formatCurrency(selectedStats.minPrice)
                              : '—'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Dual Action Pills */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTierError(null);
                          setIsAddTierOpen((prev) => !prev);
                        }}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 text-xs font-bold text-[var(--accent-primary-text)] shadow-sm transition hover:bg-[var(--accent-primary-hover)]"
                      >
                        <Plus
                          className="h-3.5 w-3.5 stroke-[2.5]"
                          aria-hidden="true"
                        />
                        <span>Tambah Tier</span>
                      </button>
                      <Link
                        href={`/events/${selectedEvent.id}`}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                      >
                        <span>Lihat Publik</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>

                    {/* Inline Add Tier Form */}
                    {isAddTierOpen && (
                      <form
                        onSubmit={(e) => void handleCreateTier(e)}
                        className="mt-4 space-y-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-primary)]">
                            Kategori Baru
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsAddTierOpen(false)}
                            aria-label="Tutup form tier"
                            className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-black/10"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {tierError && (
                          <p
                            role="alert"
                            className="rounded-xl bg-[var(--status-danger-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--status-danger-text)]"
                          >
                            {tierError}
                          </p>
                        )}

                        <input
                          id="inspector-tier-name"
                          name="inspector-tier-name"
                          type="text"
                          required
                          minLength={2}
                          value={tierDraft.name}
                          onChange={(e) =>
                            setTierDraft((prev) => ({
                              ...prev,
                              name: e.target.value,
                            }))
                          }
                          placeholder="Nama tier (mis. VIP Lounge)"
                          className="h-9 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor="inspector-tier-price"
                              className="mb-1 block text-[10px] font-semibold text-[var(--text-secondary)]"
                            >
                              Harga (IDR)
                            </label>
                            <input
                              id="inspector-tier-price"
                              name="inspector-tier-price"
                              type="number"
                              min={0}
                              step={1000}
                              required
                              value={tierDraft.price}
                              onChange={(e) =>
                                setTierDraft((prev) => ({
                                  ...prev,
                                  price: e.target.value,
                                }))
                              }
                              placeholder="250000"
                              className="h-9 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="inspector-tier-quota"
                              className="mb-1 block text-[10px] font-semibold text-[var(--text-secondary)]"
                            >
                              Kuota
                            </label>
                            <input
                              id="inspector-tier-quota"
                              name="inspector-tier-quota"
                              type="number"
                              min={1}
                              required
                              value={tierDraft.totalQuota}
                              onChange={(e) =>
                                setTierDraft((prev) => ({
                                  ...prev,
                                  totalQuota: e.target.value,
                                }))
                              }
                              placeholder="50"
                              className="h-9 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                            />
                          </div>
                        </div>
                        <button
                          type="submit"
                          disabled={creatingTier}
                          className="inline-flex h-9 w-full items-center justify-center rounded-xl bg-[var(--accent-primary)] text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                        >
                          {creatingTier ? (
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            'Simpan Kategori'
                          )}
                        </button>
                      </form>
                    )}

                    {/* Compact Tiers Breakdown */}
                    <div className="hud-scroll mt-4 max-h-[188px] space-y-2 overflow-y-auto pr-0.5">
                      {selectedEvent.ticketTiers.map((tier) => {
                        const sold = Math.max(
                          0,
                          tier.totalQuota - tier.remainingQuota,
                        );
                        const pct =
                          tier.totalQuota > 0
                            ? Math.round((sold / tier.totalQuota) * 100)
                            : 0;
                        return (
                          <div
                            key={tier.id}
                            className="rounded-2xl bg-[var(--bg-subtle)] px-3 py-2.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate font-bold text-[var(--text-primary)]">
                                {tier.name}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] font-bold text-[var(--accent-primary-ink)]">
                                {formatCurrency(tier.price)}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border-default)]">
                                <div
                                  className="h-full rounded-full bg-[var(--accent-brand)]"
                                  style={{ width: `${Math.min(100, pct)}%` }}
                                />
                              </div>
                              <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                                {tier.remainingQuota}/{tier.totalQuota}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick Action 3 Mini Tiles */}
                  <div className="mt-4 border-t border-[var(--border-default)] pt-4">
                    <p className="mb-2.5 text-xs font-bold text-[var(--text-primary)]">
                      Aksi Cepat
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEventFormError(null);
                          setIsCreateModalOpen(true);
                        }}
                        className="flex flex-col items-center gap-1 rounded-2xl bg-[var(--bg-subtle)] py-2.5 text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Konser</span>
                      </button>
                      <Link
                        href="/admin/scan"
                        className="flex flex-col items-center gap-1 rounded-2xl bg-[var(--bg-subtle)] py-2.5 text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                      >
                        <QrCode className="h-4 w-4" aria-hidden="true" />
                        <span>Scan QR</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => void loadEvents()}
                        disabled={isLoading}
                        className="flex flex-col items-center gap-1 rounded-2xl bg-[var(--bg-subtle)] py-2.5 text-[10px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Segarkan</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </aside>
          </div>

          {/* ROW 2: FULL-WIDTH BENTO CONCERT DIRECTORY GRID (0px DEAD VOID) */}
          <section aria-label="Daftar konser" className={`w-full p-5 sm:p-6 ${cardCls}`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                  Daftar Konser
                </h2>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-primary)]">
                  {filteredEvents.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'WORLD_TOUR', label: 'Tur Dunia' },
                    { id: 'FESTIVAL', label: 'Festival' },
                    { id: 'LOCAL', label: 'Lokal' },
                  ] as const
                ).map((pill) => {
                  const active = scopeTab === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setScopeTab(pill.id)}
                      className={`rounded-full px-3.5 py-1.5 text-[11px] font-bold transition ${
                        active
                          ? 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                <EventCardSkeleton />
                <EventCardSkeleton />
                <EventCardSkeleton />
              </div>
            ) : error ? (
              <ErrorBanner
                title="Gagal Memuat Konser"
                message={error}
                onRetry={() => void loadEvents()}
              />
            ) : filteredEvents.length === 0 ? (
              <EmptyState
                title="Tidak Ada Konser"
                description="Coba ubah filter pencarian atau bulan untuk melihat daftar konser lainnya."
                actionLabel="Reset Filter"
                onAction={() => {
                  setScopeTab('ALL');
                  setSearchQuery('');
                  setMonthFilterKey(null);
                }}
              />
            ) : (
              <div className="relative">
                <div className="hud-scroll grid max-h-[360px] grid-cols-1 gap-3 overflow-y-auto pb-6 pr-1 md:grid-cols-2 xl:grid-cols-3">
                  {filteredEvents.map((ev) => {
                    const vis = getEventVisuals(ev.title);
                    const st = getEventQuotaStats(ev);
                    const isSelected = ev.id === selectedEvent?.id;

                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSelectedEventId(ev.id)}
                        className={`flex flex-col justify-between gap-3 rounded-[20px] border p-4 text-left transition hover:-translate-y-0.5 ${
                          isSelected
                            ? 'border-[var(--surface-ink)] bg-[var(--bg-subtle)] ring-1 ring-[var(--surface-ink)]'
                            : 'border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <img
                            src={vis.coverSrc}
                            alt=""
                            className={`h-11 w-11 shrink-0 rounded-full object-cover ring-1 ${
                              isSelected
                                ? 'ring-[var(--accent-brand)]'
                                : 'ring-[var(--border-strong)]'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                              {ev.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                              {formatShortDate(ev.eventDate)} •{' '}
                              {extractProvince(ev.location)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-dashed border-[var(--border-default)] pt-2.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.08em] ${
                                vis.scope === 'WORLD_TOUR'
                                  ? 'bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)]'
                                  : vis.scope === 'FESTIVAL'
                                    ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                                    : 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                              }`}
                            >
                              {vis.scope === 'WORLD_TOUR'
                                ? 'Tur Dunia'
                                : vis.scope === 'FESTIVAL'
                                  ? 'Festival'
                                  : 'Lokal'}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                                st.status === 'SOLD_OUT'
                                  ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                                  : st.status === 'LOW'
                                    ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                              }`}
                            >
                              {st.remainingQuota}/{st.totalQuota}
                            </span>
                          </div>

                          <span className="font-mono text-xs font-extrabold text-[var(--accent-primary-ink)]">
                            {ev.ticketTiers.length > 0
                              ? formatCurrency(st.minPrice)
                              : '—'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
                  style={{
                    background:
                      'linear-gradient(to top, var(--bg-surface), transparent)',
                  }}
                />
              </div>
            )}
          </section>
        </div>
      </div>

      {/* ================= GLOSSY MODAL: BUAT KONSER BARU ================= */}
      {isCreateModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-event-modal-title"
          onClick={() => setIsCreateModalOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="tix-modal-glass max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-[var(--border-strong)] p-6 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-2xl sm:p-7"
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
                    Buat Konser Baru
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Setelah dibuat, tambahkan kategori tiket dari panel kanan.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                aria-label="Tutup modal"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {eventFormError && (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-danger-text)]"
              >
                {eventFormError}
              </div>
            )}

            <form
              onSubmit={(e) => void handleCreateEvent(e)}
              className="mt-5 space-y-4"
            >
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
                  name="modal-event-title"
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
                  name="modal-event-date"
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
                    name="modal-event-venue"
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
                    name="modal-event-province"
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
                  name="modal-event-description"
                  rows={3}
                  required
                  minLength={10}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan informasi konser, jadwal pintu masuk, atau lineup utama..."
                  className="w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="inline-flex h-11 items-center justify-center rounded-full bg-[var(--bg-subtle)] px-5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creatingEvent}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 text-xs font-bold text-[var(--accent-primary-text)] transition hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                >
                  {creatingEvent ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                      Simpan Konser
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
