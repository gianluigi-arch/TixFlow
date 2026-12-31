'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';
import {
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  LogIn,
  MapPin,
  Search,
  Ticket,
  X,
} from 'lucide-react';
import {
  CinematicEventDetail,
  DetailMode,
  DetailTab,
} from '@/components/CinematicEventDetail';
import { HeroMosaicWallpaper } from '@/components/HeroMosaicWallpaper';
import { ScrollReveal } from '@/components/ScrollReveal';
import { ConcertCardSkeleton, EmptyState, ErrorBanner } from '@/components/StateViews';
import { QuotaBadge } from '@/components/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { ApiError, eventsApi } from '@/lib/api';
import {
  CONCERT_SCOPES,
  ConcertScopeFilter,
  INDONESIAN_PROVINCES,
  extractProvince,
  formatMonthLabel,
  getEventMonthKey,
  getEventVisuals,
  matchesBandSearch,
} from '@/lib/eventVisuals';
import { formatCurrency, formatShortDate } from '@/lib/format';
import type { EventItem } from '@/types/api';

type Stage = 'catalog' | DetailMode;
type FilterPopover = 'province' | 'month' | null;

export default function CatalogPage() {
  const { user } = useAuth();
  const { isLight, setOverDarkHero } = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const heroScale = useTransform(scrollY, [0, 560], [1, 0.94]);
  const heroOpacity = useTransform(scrollY, [0, 560], [1, 0.28]);
  const heroFilter = useTransform(scrollY, [0, 480], ['blur(0px)', 'blur(10px)']);

  const [events, setEvents] = useState<EventItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stage, setStage] = useState<Stage>('catalog');
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [activeScope, setActiveScope] = useState<ConcertScopeFilter>('ALL');
  const [activeProvince, setActiveProvince] = useState<string>('ALL');
  const [activeMonth, setActiveMonth] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<FilterPopover>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isHoveringGrid, setIsHoveringGrid] = useState(false);
  const [focusSource, setFocusSource] = useState<'keyboard' | 'hover' | 'click' | 'auto'>('auto');
  const [navbarCenterEl, setNavbarCenterEl] = useState<HTMLElement | null>(null);
  const [navbarRightEl, setNavbarRightEl] = useState<HTMLElement | null>(null);

  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const gridSectionRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const desktopFilterRef = useRef<HTMLDivElement | null>(null);
  const mobileFilterRef = useRef<HTMLDivElement | null>(null);
  const focusSourceRef = useRef<'keyboard' | 'hover' | 'click' | 'auto'>('keyboard');

  useEffect(() => {
    const syncSlots = () => {
      setNavbarCenterEl(document.getElementById('navbar-center-slot'));
      setNavbarRightEl(document.getElementById('navbar-right-slot'));
    };
    syncSlots();
    window.addEventListener('tixflow:navbar-mounted', syncSlots);
    return () => window.removeEventListener('tixflow:navbar-mounted', syncSlots);
  }, [stage]);

  useEffect(() => {
    const handleGoHome = () => {
      setStage('catalog');
      setActiveTab('overview');
      setActiveScope('ALL');
      setActiveProvince('ALL');
      setActiveMonth('ALL');
      setSearchQuery('');
      setSearchOpen(false);
      setOpenPopover(null);
      setScheduleOpen(false);
      setFocusedIndex(0);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('tixflow:go-home', handleGoHome);
    return () => window.removeEventListener('tixflow:go-home', handleGoHome);
  }, []);

  const loadEvents = useCallback(async () => {
    setError(null);
    try {
      const data = await eventsApi.list();
      setEvents(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat jadwal konser. Silakan coba lagi.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  // Track vertical scroll so hero fades cleanly and full-screen card grid takes over
  useEffect(() => {
    if (stage !== 'catalog') return;
    const onScroll = () => {
      setIsScrolled(window.scrollY > 72);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [stage]);

  // Close popovers on outside click
  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopFilterRef.current?.contains(target) ?? false;
      const inMobile = mobileFilterRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobile) {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openPopover]);

  // Auto-focus search input when toggled open
  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  // Count events per province
  const provinceCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of events) {
      const prov = extractProvince(ev.location);
      map.set(prov, (map.get(prov) ?? 0) + 1);
    }
    return map;
  }, [events]);

  const provinceOptions = useMemo(() => {
    const active = INDONESIAN_PROVINCES.filter((p) => (provinceCounts.get(p) ?? 0) > 0);
    const others = INDONESIAN_PROVINCES.filter((p) => (provinceCounts.get(p) ?? 0) === 0);
    return [...active, ...others];
  }, [provinceCounts]);

  const monthOptions = useMemo(() => {
    const keys = new Set<string>();
    for (const ev of events) {
      const key = getEventMonthKey(ev.eventDate);
      if (key) keys.add(key);
    }
    return Array.from(keys).sort();
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      const visuals = getEventVisuals(ev.title);
      const prov = extractProvince(ev.location);
      const monthKey = getEventMonthKey(ev.eventDate);

      const matchScope = activeScope === 'ALL' || visuals.scope === activeScope;
      const matchProvince = activeProvince === 'ALL' || prov === activeProvince;
      const matchMonth = activeMonth === 'ALL' || monthKey === activeMonth;
      const matchSearch = matchesBandSearch(ev, searchQuery);

      return matchScope && matchProvince && matchMonth && matchSearch;
    });
  }, [events, activeScope, activeProvince, activeMonth, searchQuery]);

  useEffect(() => {
    if (filteredEvents.length === 0) {
      setFocusedIndex(0);
    } else if (focusedIndex >= filteredEvents.length) {
      setFocusedIndex(filteredEvents.length - 1);
    }
  }, [filteredEvents.length, focusedIndex]);

  useEffect(() => {
    if (stage !== 'catalog' || focusSourceRef.current !== 'keyboard') return;
    const node = cardRefs.current[focusedIndex];
    node?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [focusedIndex, stage]);

  const focusedEvent = filteredEvents[focusedIndex] ?? null;

  // Always keep dark-hero false on Stage 1 (navbar sits cleanly on Warm Cream #F3EEE8 or Warm Obsidian #121110)
  useEffect(() => {
    if (stage === 'catalog') {
      setOverDarkHero(false);
    }
  }, [stage, setOverDarkHero]);

  const openOverview = useCallback(() => {
    if (!focusedEvent) return;
    window.scrollTo({ top: 0 });
    setActiveTab('overview');
    setStage('overview');
  }, [focusedEvent]);

  const openSplit = useCallback(() => {
    if (!focusedEvent) return;
    window.scrollTo({ top: 0 });
    setActiveTab('tiers');
    setStage('split');
  }, [focusedEvent]);

  const scrollToAllCards = () => {
    gridSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToTopHero = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetAllFilters = () => {
    setActiveScope('ALL');
    setActiveProvince('ALL');
    setActiveMonth('ALL');
    setSearchQuery('');
    setSearchOpen(false);
    setOpenPopover(null);
    setFocusedIndex(0);
  };

  // Stage 1 keyboard controls
  useEffect(() => {
    if (stage !== 'catalog') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (scheduleOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setScheduleOpen(false);
        }
        return;
      }

      if (openPopover && e.key === 'Escape') {
        e.preventDefault();
        setOpenPopover(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        if (e.key === 'Escape' && searchOpen && !searchQuery) {
          setSearchOpen(false);
        }
        return;
      }

      if (filteredEvents.length === 0) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        focusSourceRef.current = 'keyboard';
        setFocusSource('keyboard');
        setFocusedIndex((prev) => (prev + 1) % filteredEvents.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        focusSourceRef.current = 'keyboard';
        setFocusSource('keyboard');
        setFocusedIndex(
          (prev) => (prev - 1 + filteredEvents.length) % filteredEvents.length,
        );
      } else if (e.key === 'ArrowDown' && isScrolled) {
        e.preventDefault();
        focusSourceRef.current = 'keyboard';
        setFocusSource('keyboard');
        setFocusedIndex((prev) => Math.min(filteredEvents.length - 1, prev + 5));
      } else if (e.key === 'ArrowUp' && isScrolled) {
        e.preventDefault();
        focusSourceRef.current = 'keyboard';
        setFocusSource('keyboard');
        setFocusedIndex((prev) => Math.max(0, prev - 5));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        openOverview();
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        openSplit();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    stage,
    filteredEvents.length,
    openOverview,
    openSplit,
    scheduleOpen,
    openPopover,
    searchOpen,
    searchQuery,
    isScrolled,
  ]);

  const cycleScope = (dir: -1 | 1) => {
    const idx = CONCERT_SCOPES.findIndex((s) => s.id === activeScope);
    const nextIdx = (idx + dir + CONCERT_SCOPES.length) % CONCERT_SCOPES.length;
    setActiveScope(CONCERT_SCOPES[nextIdx].id);
    setFocusedIndex(0);
  };

  if (stage !== 'catalog' && focusedEvent) {
    return (
      <CinematicEventDetail
        event={focusedEvent}
        mode={stage}
        activeTab={activeTab}
        onChangeMode={(nextMode) => setStage(nextMode)}
        onChangeTab={setActiveTab}
        onBack={() => {
          setStage('catalog');
          setActiveTab('overview');
        }}
        onRefreshEvent={loadEvents}
      />
    );
  }

  const utilityCard =
    user?.role === 'SUPER_ADMIN'
      ? { href: '/admin/dashboard', label: 'Console', sub: 'Developer', icon: LayoutDashboard }
      : user?.role === 'PANITIA'
        ? { href: '/admin/dashboard', label: 'Dashboard', sub: 'Admin Event', icon: LayoutDashboard }
        : user?.role === 'PARTICIPANT'
          ? { href: '/my-tickets', label: 'Tiket Saya', sub: 'QR Pass', icon: Ticket }
          : { href: '/login', label: 'Masuk Akun', sub: 'Member', icon: LogIn };
  const UtilityIcon = utilityCard.icon;

  const useLightChrome = isLight;

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-300">
      {/* Subtle Clean Canvas Spotlight */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className={`absolute left-1/2 top-0 h-[520px] w-[1100px] -translate-x-1/2 rounded-full blur-[120px] transition-colors duration-500 ${
            useLightChrome ? 'bg-amber-200/25' : 'bg-indigo-500/[0.08]'
          }`}
        />
      </div>

      {/* Desktop Unified Navbar Portals (Center Scope Pills + Right Icon Controls) */}
      {stage === 'catalog' &&
        navbarCenterEl &&
        createPortal(
          <div className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] p-1 ring-1 ring-[var(--border-default)] backdrop-blur-md transition-colors duration-300">
            {CONCERT_SCOPES.map((scope) => {
              const isActive = activeScope === scope.id;
              return (
                <button
                  key={scope.id}
                  type="button"
                  onClick={() => {
                    setActiveScope(scope.id);
                    setFocusedIndex(0);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.11em] transition ${
                    isActive
                      ? scope.id === 'WORLD_TOUR'
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)] shadow-sm'
                        : scope.id === 'FESTIVAL'
                          ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] ring-1 ring-[var(--status-warning-border)]'
                          : scope.id === 'LOCAL'
                            ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] ring-1 ring-[var(--status-success-border)]'
                            : 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {scope.label}
                </button>
              );
            })}
          </div>,
          navbarCenterEl,
        )}

      {stage === 'catalog' &&
        navbarRightEl &&
        createPortal(
          <div ref={desktopFilterRef} className="relative flex items-center gap-1.5">
            {/* Search Toggle / Expandable Input */}
            {searchOpen || searchQuery ? (
              <div className="flex h-9 items-center rounded-full bg-[var(--bg-elevated)] px-3 ring-1 ring-[var(--border-strong)]">
                <Search
                  className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <label htmlFor="band-search-desktop" className="sr-only">
                  Cari band, artis, atau kota konser
                </label>
                <input
                  ref={searchInputRef}
                  id="band-search-desktop"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setFocusedIndex(0);
                  }}
                  placeholder="BTS, Oasis, Hindia..."
                  className="ml-2 w-36 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none xl:w-44"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                    setFocusedIndex(0);
                  }}
                  aria-label="Tutup pencarian"
                  className="ml-1 text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpenPopover(null);
                  setSearchOpen(true);
                }}
                aria-label="Cari band atau artis"
                title="Cari Band / Artis"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)] transition hover:bg-[var(--bg-subtle-hover)]"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {/* Province Icon Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((prev) => (prev === 'province' ? null : 'province'))
                }
                aria-label="Filter berdasarkan provinsi tempat tinggal"
                aria-expanded={openPopover === 'province'}
                title={
                  activeProvince === 'ALL'
                    ? 'Filter Provinsi'
                    : `Provinsi: ${activeProvince}`
                }
                className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                  openPopover === 'province' || activeProvince !== 'ALL'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)] ring-1 ring-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {activeProvince !== 'ALL' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-white"
                  />
                )}
              </button>

              <AnimatePresence>
                {openPopover === 'province' && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    className="tix-popover-glass hud-scroll absolute right-0 mt-3 max-h-72 w-60 overflow-y-auto rounded-[20px] border border-[var(--border-default)] p-2 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-xl"
                  >
                    <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                      Pilih Provinsi
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProvince('ALL');
                        setOpenPopover(null);
                        setFocusedIndex(0);
                      }}
                      className={`flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-xs transition ${
                        activeProvince === 'ALL'
                          ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Semua Provinsi</span>
                      {activeProvince === 'ALL' && (
                        <Check className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                      )}
                    </button>
                    {provinceOptions.map((prov) => {
                      const count = provinceCounts.get(prov) ?? 0;
                      const selected = activeProvince === prov;
                      return (
                        <button
                          key={prov}
                          type="button"
                          onClick={() => {
                            setActiveProvince(prov);
                            setOpenPopover(null);
                            setFocusedIndex(0);
                          }}
                          className={`flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-xs transition ${
                            selected
                              ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                              : count > 0
                                ? 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                                : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-secondary)]'
                          }`}
                        >
                          <span className="truncate">{prov}</span>
                          <span className="ml-2 font-mono text-[10px] tabular-nums opacity-75">
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Month Schedule Icon Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((prev) => (prev === 'month' ? null : 'month'))
                }
                aria-label="Filter bulan jadwal konser"
                aria-expanded={openPopover === 'month'}
                title={
                  activeMonth === 'ALL'
                    ? 'Filter Bulan Jadwal'
                    : `Jadwal: ${formatMonthLabel(activeMonth)}`
                }
                className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                  openPopover === 'month' || activeMonth !== 'ALL'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)] ring-1 ring-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                {activeMonth !== 'ALL' && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-white"
                  />
                )}
              </button>

              <AnimatePresence>
                {openPopover === 'month' && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    className="tix-popover-glass absolute right-0 mt-3 w-52 rounded-[20px] border border-[var(--border-default)] p-2 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-xl"
                  >
                    <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                      Pilih Bulan Jadwal
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMonth('ALL');
                        setOpenPopover(null);
                        setFocusedIndex(0);
                      }}
                      className={`flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-xs transition ${
                        activeMonth === 'ALL'
                          ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Semua Jadwal</span>
                      {activeMonth === 'ALL' && (
                        <Check className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                      )}
                    </button>
                    {monthOptions.map((key) => {
                      const selected = activeMonth === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setActiveMonth(key);
                            setOpenPopover(null);
                            setFocusedIndex(0);
                          }}
                          className={`flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-xs transition ${
                            selected
                              ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          <span>{formatMonthLabel(key)}</span>
                          {selected && (
                            <Check className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Band Schedule Modal Icon Button */}
            <button
              type="button"
              onClick={() => {
                setOpenPopover(null);
                setScheduleOpen(true);
              }}
              aria-label="Lihat jadwal band dan konser"
              title="Jadwal Band & Konser"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-default)] transition hover:bg-[var(--surface-ink)] hover:text-[var(--surface-ink-text)]"
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </button>

            <span
              className="ml-1 h-4 w-px bg-[var(--border-strong)]"
              aria-hidden="true"
            />
          </div>,
          navbarRightEl,
        )}

      {/* Main Scrollable Foreground */}
      <div className="relative z-10 pt-16">
        {/* Mobile/Tablet Fallback Sticky Filter Bar (hidden on lg+ desktop) */}
        <div
          ref={mobileFilterRef}
          className={`sticky top-16 z-30 transition-all duration-300 lg:hidden ${
            isScrolled || searchOpen || Boolean(searchQuery)
              ? 'tix-header-scrolled border-b border-[var(--border-default)] py-2 shadow-[0_12px_28px_rgba(0,0,0,0.16)] backdrop-blur-md'
              : 'bg-transparent py-2.5'
          }`}
        >
          <div className="mx-auto max-w-[1600px] px-4 sm:px-8">
            <div className="flex items-center justify-between gap-2">
              {/* Left: Single-row horizontally scrollable Scope Pills */}
              <div className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto py-0.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => cycleScope(-1)}
                  title="Skala sebelumnya"
                  className="hidden h-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 font-mono text-[10px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] sm:inline-flex"
                >
                  L1
                </button>

                {CONCERT_SCOPES.map((scope) => {
                  const isActive = activeScope === scope.id;
                  return (
                    <button
                      key={scope.id}
                      type="button"
                      onClick={() => {
                        setActiveScope(scope.id);
                        setFocusedIndex(0);
                      }}
                      className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition sm:px-3.5 sm:text-[11px] sm:tracking-[0.12em] ${
                        isActive
                          ? scope.id === 'LOCAL'
                            ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] ring-1 ring-[var(--status-success-border)]'
                            : scope.id === 'FESTIVAL'
                              ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] ring-1 ring-[var(--status-warning-border)]'
                              : scope.id === 'WORLD_TOUR'
                                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                                : 'bg-[var(--surface-ink)] text-[var(--surface-ink-text)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {scope.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => cycleScope(1)}
                  title="Skala berikutnya"
                  className="hidden h-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 font-mono text-[10px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] sm:inline-flex"
                >
                  R1
                </button>
              </div>

              {/* Right: Compact Icon Controls (never squeezes scope pills) */}
              <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
                {activeProvince !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveProvince('ALL');
                      setFocusedIndex(0);
                    }}
                    title="Hapus filter provinsi"
                    className="hidden items-center gap-1 rounded-full bg-[var(--accent-primary-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary-ink)] transition md:inline-flex"
                  >
                    <span>{activeProvince}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}

                {activeMonth !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMonth('ALL');
                      setFocusedIndex(0);
                    }}
                    title="Hapus filter bulan"
                    className="hidden items-center gap-1 rounded-full bg-[var(--accent-primary-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary-ink)] transition md:inline-flex"
                  >
                    <span>{formatMonthLabel(activeMonth)}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}

                {/* Search Toggle Button (opens dedicated full-width search row below) */}
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    if (searchOpen || searchQuery) {
                      setSearchQuery('');
                      setSearchOpen(false);
                      setFocusedIndex(0);
                    } else {
                      setSearchOpen(true);
                    }
                  }}
                  aria-label="Cari band atau artis"
                  aria-expanded={searchOpen || Boolean(searchQuery)}
                  title="Cari Band / Artis"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition ${
                    searchOpen || searchQuery
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                  }`}
                >
                  {searchOpen || searchQuery ? (
                    <X className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Search className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

              {/* Province Icon Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenPopover((prev) => (prev === 'province' ? null : 'province'))
                  }
                  aria-label="Filter berdasarkan provinsi tempat tinggal"
                  aria-expanded={openPopover === 'province'}
                  title={
                    activeProvince === 'ALL'
                      ? 'Filter Provinsi'
                      : `Provinsi: ${activeProvince}`
                  }
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition ${
                    openPopover === 'province' || activeProvince !== 'ALL'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                  }`}
                >
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {activeProvince !== 'ALL' && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-white"
                    />
                  )}
                </button>

                <AnimatePresence>
                  {openPopover === 'province' && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="tix-popover-glass hud-scroll absolute right-0 mt-2 max-h-72 w-60 overflow-y-auto rounded-[20px] border border-[var(--border-default)] p-2 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-xl"
                    >
                      <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                        Pilih Provinsi
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProvince('ALL');
                          setOpenPopover(null);
                          setFocusedIndex(0);
                        }}
                        className={`flex w-full items-center justify-between rounded-[12px] px-2.5 py-2 text-left text-xs transition ${
                          activeProvince === 'ALL'
                            ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>Semua Provinsi</span>
                        {activeProvince === 'ALL' && (
                          <Check className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                        )}
                      </button>
                      {provinceOptions.map((prov) => {
                        const count = provinceCounts.get(prov) ?? 0;
                        const selected = activeProvince === prov;
                        return (
                          <button
                            key={prov}
                            type="button"
                            onClick={() => {
                              setActiveProvince(prov);
                              setOpenPopover(null);
                              setFocusedIndex(0);
                            }}
                            className={`flex w-full items-center justify-between rounded-[12px] px-2.5 py-2 text-left text-xs transition ${
                              selected
                                ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                                : count > 0
                                  ? 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-secondary)]'
                            }`}
                          >
                            <span className="truncate">{prov}</span>
                            <span className="ml-2 font-mono text-[10px] tabular-nums opacity-75">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Month Schedule Icon Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenPopover((prev) => (prev === 'month' ? null : 'month'))
                  }
                  aria-label="Filter bulan jadwal konser"
                  aria-expanded={openPopover === 'month'}
                  title={
                    activeMonth === 'ALL'
                      ? 'Filter Bulan Jadwal'
                      : `Jadwal: ${formatMonthLabel(activeMonth)}`
                  }
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition ${
                    openPopover === 'month' || activeMonth !== 'ALL'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                  }`}
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  {activeMonth !== 'ALL' && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-white"
                    />
                  )}
                </button>

                <AnimatePresence>
                  {openPopover === 'month' && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="tix-popover-glass absolute right-0 mt-2 w-52 rounded-[20px] border border-[var(--border-default)] p-2 text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-xl"
                    >
                      <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                        Pilih Bulan Jadwal
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMonth('ALL');
                          setOpenPopover(null);
                          setFocusedIndex(0);
                        }}
                        className={`flex w-full items-center justify-between rounded-[12px] px-2.5 py-2 text-left text-xs transition ${
                          activeMonth === 'ALL'
                            ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>Semua Jadwal</span>
                        {activeMonth === 'ALL' && (
                          <Check className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                        )}
                      </button>
                      {monthOptions.map((key) => {
                        const selected = activeMonth === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setActiveMonth(key);
                              setOpenPopover(null);
                              setFocusedIndex(0);
                            }}
                            className={`flex w-full items-center justify-between rounded-[12px] px-2.5 py-2 text-left text-xs transition ${
                              selected
                                ? 'bg-[var(--accent-primary-subtle)] font-semibold text-[var(--accent-primary-ink)]'
                                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <span>{formatMonthLabel(key)}</span>
                            {selected && (
                              <Check className="h-3.5 w-3.5 text-[var(--accent-primary-ink)]" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Band Schedule Modal Icon Button */}
              <button
                type="button"
                onClick={() => {
                  setOpenPopover(null);
                  setScheduleOpen(true);
                }}
                aria-label="Lihat jadwal band dan konser"
                title="Jadwal Band & Konser"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] backdrop-blur-md transition hover:bg-[var(--surface-ink)] hover:text-[var(--surface-ink-text)]"
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            </div>

            {/* Dedicated Full-Width Mobile Search Row (prevents crushing category pills) */}
            {(searchOpen || searchQuery) && (
              <div className="mt-2 flex h-10 w-full items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 backdrop-blur-md">
                <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                <label htmlFor="band-search" className="sr-only">
                  Cari band, artis, atau kota konser
                </label>
                <input
                  ref={searchInputRef}
                  id="band-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setFocusedIndex(0);
                  }}
                  placeholder="Cari band, artis, festival, atau kota..."
                  className="ml-2.5 min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFocusedIndex(0);
                    }}
                    aria-label="Hapus kata kunci"
                    className="ml-1.5 text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mx-auto max-w-[1600px] px-4 sm:px-8">
          {/* Desktop Active Filter Chips (keeps top navbar perfectly balanced) */}
          {(activeProvince !== 'ALL' || activeMonth !== 'ALL') && (
            <div className="hidden items-center gap-2 pt-3 lg:flex">
              {activeProvince !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveProvince('ALL');
                    setFocusedIndex(0);
                  }}
                  title="Hapus filter provinsi"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary-subtle)] px-3 py-1 text-[11px] font-medium text-[var(--accent-primary-ink)] transition hover:opacity-85"
                >
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  <span>{activeProvince}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
              {activeMonth !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveMonth('ALL');
                    setFocusedIndex(0);
                  }}
                  title="Hapus filter bulan"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary-subtle)] px-3 py-1 text-[11px] font-medium text-[var(--accent-primary-ink)] transition hover:opacity-85"
                >
                  <CalendarDays className="h-3 w-3" aria-hidden="true" />
                  <span>{formatMonthLabel(activeMonth)}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {isLoading ? (
            <div className="space-y-10 pb-24" aria-hidden="true">
              {/* Hero Skeleton */}
              <div className="flex min-h-[calc(100dvh-10rem)] flex-col items-center justify-center gap-5 px-4 text-center">
                <div className="tix-skeleton h-6 w-64 rounded-full" />
                <div className="flex w-full max-w-2xl flex-col items-center gap-3">
                  <div className="tix-skeleton h-12 w-full max-w-xl rounded-xl sm:h-16" />
                  <div className="tix-skeleton h-12 w-4/5 max-w-md rounded-xl sm:h-16" />
                </div>
                <div className="tix-skeleton h-4 w-full max-w-lg rounded-full" />
                <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                  <div className="tix-skeleton h-11 w-44 rounded-full" />
                  <div className="tix-skeleton h-11 w-40 rounded-full" />
                </div>
              </div>

              {/* 10-Card (2x5) Grid Skeleton */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
                {Array.from({ length: 10 }).map((_, i) => (
                  <ConcertCardSkeleton key={i} />
                ))}
              </div>
            </div>
          ) : error ? (
            <div className="flex min-h-[calc(100dvh-12rem)] items-center">
              <div className="w-full max-w-xl">
                <ErrorBanner
                  title="Gagal Memuat Jadwal Konser"
                  message={error}
                  onRetry={() => void loadEvents()}
                />
              </div>
            </div>
          ) : events.length === 0 ? (
            <div className="flex min-h-[calc(100dvh-12rem)] items-center">
              <div className="w-full max-w-xl">
                <EmptyState
                  title="Belum Ada Konser Tersedia"
                  description="Saat ini belum ada jadwal konser yang dipublikasikan."
                />
              </div>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="flex min-h-[calc(100dvh-12rem)] items-center">
              <div className="w-full max-w-xl">
                <EmptyState
                  title="Belum Ada Konser di Provinsi / Pencarian Ini"
                  description={`Tidak ada jadwal yang cocok dengan filter ${activeScope === 'ALL' ? '' : activeScope + ' • '}${activeProvince === 'ALL' ? 'semua provinsi' : activeProvince}${searchQuery ? ` • "${searchQuery}"` : ''}.`}
                  actionLabel="Reset Semua Filter"
                  onAction={resetAllFilters}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Sticky Pinned Hero Wallpaper (stays fixed while Curtain Sheet glides over) */}
              <section aria-label="Sorotan konser" className="sticky top-16 z-0">
                <div className="relative left-1/2 w-screen -translate-x-1/2">
                  <motion.div
                    style={
                      prefersReducedMotion
                        ? undefined
                        : { scale: heroScale, opacity: heroOpacity, filter: heroFilter }
                    }
                    className="w-full origin-center will-change-transform"
                  >
                    <HeroMosaicWallpaper
                      events={filteredEvents}
                      allEvents={events}
                      activeScope={activeScope}
                      activeProvince={activeProvince}
                      isLight={isLight}
                      onExploreGrid={scrollToAllCards}
                      onOpenSchedule={() => {
                        setOpenPopover(null);
                        setScheduleOpen(true);
                      }}
                    />
                  </motion.div>
                </div>
              </section>

              {/* Seamless Feathered Blur Curtain — 5-Cards-Per-Row Concert Grid glides over Hero */}
              <section
                ref={gridSectionRef}
                aria-label="Daftar konser"
                className="relative left-1/2 z-20 min-h-[calc(100dvh-4rem)] w-screen -translate-x-1/2 scroll-mt-32 bg-[var(--bg-canvas)] pb-24 pt-6 transition-colors duration-300 lg:scroll-mt-16"
              >
                {/* Feathered progressive blur mist lip (no boxed edge or handle) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 -top-32 h-32"
                >
                  <div
                    className="absolute inset-0 backdrop-blur-md"
                    style={{
                      maskImage:
                        'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,1) 100%)',
                      WebkitMaskImage:
                        'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,1) 100%)',
                    }}
                  />
                  <div className="tix-curtain-fade absolute inset-0" />
                </div>
                <div className="mx-auto max-w-[1600px] px-4 sm:px-8">
                  <div
                  onMouseEnter={() => setIsHoveringGrid(true)}
                  onMouseLeave={() => {
                    setIsHoveringGrid(false);
                    if (!isScrolled) {
                      focusSourceRef.current = 'auto';
                      setFocusSource('auto');
                    }
                  }}
                  className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5"
                >
                  {filteredEvents.map((event, idx) => {
                    const isFocused =
                      idx === focusedIndex &&
                      (isHoveringGrid || focusSource === 'keyboard' || focusSource === 'click');
                    const visuals = getEventVisuals(event.title);
                    const province = extractProvince(event.location);
                    const remaining = event.ticketTiers.reduce(
                      (s, t) => s + t.remainingQuota,
                      0,
                    );
                    const hasTiers = event.ticketTiers.length > 0;
                    const lowestPrice = hasTiers
                      ? Math.min(...event.ticketTiers.map((t) => t.price))
                      : null;

                    return (
                      <ScrollReveal
                        key={event.id}
                        delay={(idx % 5) * 0.055}
                        y={28}
                        scale={0.96}
                        skeleton={<ConcertCardSkeleton />}
                        className="min-w-0"
                      >
                        <button
                          ref={(el) => {
                            cardRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => {
                            focusSourceRef.current = 'hover';
                            setFocusSource('hover');
                            setFocusedIndex(idx);
                          }}
                          onFocus={() => {
                            focusSourceRef.current = 'keyboard';
                            setFocusSource('keyboard');
                            setFocusedIndex(idx);
                          }}
                          onClick={() => {
                            focusSourceRef.current = 'click';
                            setFocusSource('click');
                            if (isFocused) {
                              openOverview();
                            } else {
                              setFocusedIndex(idx);
                            }
                          }}
                          className={`keep-dark tix-skeleton group relative block aspect-square w-full overflow-hidden rounded-[2px] text-left transition-all duration-300 ease-out focus-visible:outline-none ${
                            isFocused
                              ? isLight
                                ? 'z-10 -translate-y-2 scale-[1.045] opacity-100 brightness-105 shadow-[0_24px_45px_rgba(28,25,23,0.28)]'
                                : 'z-10 -translate-y-2 scale-[1.045] opacity-100 brightness-105 shadow-[0_24px_55px_rgba(0,0,0,0.9)]'
                              : isLight
                                ? 'opacity-100 md:opacity-90 md:brightness-95 hover:opacity-100 hover:brightness-100'
                                : 'opacity-95 brightness-95 md:opacity-55 md:brightness-75 hover:opacity-100 hover:brightness-100'
                          }`}
                        >
                          <img
                            src={visuals.coverSrc}
                            alt={event.title}
                            loading="lazy"
                            decoding="async"
                            className={`h-full w-full object-cover transition-transform duration-500 ${
                              isFocused ? 'scale-105' : 'scale-100'
                            }`}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#121110]/95 via-[#121110]/35 to-transparent" />

                          {/* Guest Star Count Pill (Festivals only) */}
                          {visuals.lineup && visuals.lineup.length > 0 && (
                            <span className="absolute left-2.5 top-2.5 rounded-full bg-[#121110]/80 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-amber-200 backdrop-blur-sm sm:left-3 sm:top-3 sm:px-2.5 sm:tracking-[0.12em]">
                              {visuals.lineup.length} GUEST STARS
                            </span>
                          )}

                          {/* Poster Overlay */}
                          <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-4">
                            <span
                              className={`text-[9px] font-semibold uppercase tracking-[0.14em] sm:tracking-[0.16em] ${
                                visuals.scope === 'WORLD_TOUR'
                                  ? 'text-indigo-300'
                                  : visuals.scope === 'FESTIVAL'
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                              }`}
                            >
                              {visuals.tag}
                            </span>
                            <p className="mt-0.5 line-clamp-2 font-display text-lg font-bold leading-none tracking-wide text-white sm:mt-1 sm:text-2xl">
                              {visuals.artist}
                            </p>
                            <p className="mt-1 truncate text-[10px] font-medium tabular-nums text-stone-300 sm:text-[11px]">
                              {formatShortDate(event.eventDate)}
                            </p>
                            {lowestPrice !== null && (
                              <p className="mt-0.5 font-mono text-[11px] font-bold leading-tight tabular-nums text-white sm:text-xs">
                                {formatCurrency(lowestPrice)}
                              </p>
                            )}
                          </div>

                          {/* Quota Status Dot */}
                          {hasTiers && (
                            <span
                              aria-hidden="true"
                              className={`absolute right-3 top-3 h-2 w-2 rounded-full ${
                                remaining > 0
                                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                                  : 'bg-rose-400'
                              }`}
                            />
                          )}

                          {/* Subtle borderless bottom accent bar on active card */}
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] transition-opacity duration-200 ${
                              visuals.scope === 'WORLD_TOUR'
                                ? 'bg-indigo-400 shadow-[0_0_12px_rgba(99,102,241,0.9)]'
                                : visuals.scope === 'FESTIVAL'
                                  ? 'bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.9)]'
                                  : 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]'
                            } ${isFocused ? 'opacity-100' : 'opacity-0'}`}
                          />
                        </button>

                        {/* Province Label Underneath Every Card */}
                        <div className="mt-2 flex items-center justify-between gap-2 px-0.5 sm:mt-2.5">
                          <span
                            className={`min-w-0 truncate text-[10px] font-semibold uppercase tracking-[0.1em] transition-colors sm:tracking-[0.14em] ${
                              isFocused
                                ? 'text-[var(--text-primary)]'
                                : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {province}
                          </span>
                          {hasTiers && (
                            <span
                              className={`shrink-0 font-mono text-[10px] font-medium tabular-nums transition-colors ${
                                isFocused
                                  ? 'text-[var(--status-success-text)]'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {remaining} sisa
                            </span>
                          )}
                        </div>
                      </ScrollReveal>
                    );
                  })}

                  {/* Quick Utility Card (borderless lift highlight) */}
                  <ScrollReveal
                    delay={(filteredEvents.length % 5) * 0.055}
                    y={28}
                    scale={0.96}
                    skeleton={<ConcertCardSkeleton />}
                    className="min-w-0"
                  >
                    <Link
                      href={utilityCard.href}
                      className="group flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-[2px] bg-[var(--bg-surface)] p-4 text-center text-[var(--text-primary)] ring-1 ring-[var(--border-default)] transition-all duration-300 ease-out hover:-translate-y-2 hover:scale-[1.045] hover:shadow-[var(--shadow-card)]"
                    >
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-primary-subtle)] text-[var(--accent-primary-ink)] transition group-hover:scale-105">
                        <UtilityIcon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="font-display text-xl font-bold uppercase tracking-wide text-[var(--text-primary)]">
                          {utilityCard.label}
                        </p>
                        <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
                          {utilityCard.sub}
                        </p>
                      </div>
                    </Link>
                    <div className="mt-2.5 h-4 px-0.5">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                        AKUN
                      </span>
                    </div>
                  </ScrollReveal>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Fixed Bottom Console Control Legend (compact 1-row bar on mobile, full keyboard dock on md+) */}
      {!isLoading && !error && filteredEvents.length > 0 && (
        <div className="tix-header-scrolled fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-default)] px-4 py-2 text-[var(--text-secondary)] backdrop-blur-md transition-colors duration-300 sm:px-8 sm:py-2.5">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 text-[10px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em]">
            <button
              type="button"
              onClick={isScrolled ? scrollToTopHero : scrollToAllCards}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)] transition hover:bg-[var(--surface-ink)] hover:text-[var(--surface-ink-text)]"
            >
              {isScrolled ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Kembali ke Hero
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  Semua Card ({filteredEvents.length})
                </>
              )}
            </button>

            <div className="flex items-center gap-4 sm:gap-5">
              <div className="flex items-center gap-2.5">
                <span className="font-mono tabular-nums text-[var(--text-muted)]">
                  {focusedIndex + 1} / {filteredEvents.length} KONSER
                </span>
              </div>

              <div className="hidden items-center gap-4 md:flex">
                <button
                  type="button"
                  onClick={() => {
                    focusSourceRef.current = 'keyboard';
                    setFocusedIndex((prev) => (prev + 1) % filteredEvents.length);
                  }}
                  className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <span className="inline-flex h-5 items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-1.5 font-mono text-[9px] font-medium text-[var(--text-primary)]">
                    ←/→
                  </span>
                  NAVIGATE
                </button>
                <button
                  type="button"
                  onClick={openOverview}
                  className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <span className="inline-flex h-5 items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-1.5 font-mono text-[9px] font-medium text-[var(--text-primary)]">
                    ENTER
                  </span>
                  DETAILS
                </button>
                <button
                  type="button"
                  onClick={openSplit}
                  className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <span className="inline-flex h-5 items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-1.5 font-mono text-[9px] font-medium text-[var(--text-primary)]">
                    B
                  </span>
                  PILIH TIKET
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Tour & Band Schedule Modal (Glossy Translucent Glass) */}
      <AnimatePresence>
        {scheduleOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="schedule-modal-title"
            onClick={() => setScheduleOpen(false)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ y: 20, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 16, opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="tix-modal-glass flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-[var(--border-strong)] text-[var(--text-primary)] shadow-[var(--shadow-elevated)] backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-default)] px-6 py-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent-primary-ink)]">
                    Kalender Konser &amp; Tur
                  </p>
                  <h2
                    id="schedule-modal-title"
                    className="mt-0.5 font-display text-2xl font-bold uppercase tracking-wide text-[var(--text-primary)]"
                  >
                    Jadwal Band &amp; Konser ({filteredEvents.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setScheduleOpen(false)}
                  aria-label="Tutup jadwal konser"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle-hover)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="hud-scroll flex-1 divide-y divide-[var(--border-default)] overflow-y-auto px-4 py-2 sm:px-6">
                {filteredEvents.length === 0 ? (
                  <p className="py-10 text-center text-sm text-[var(--text-secondary)]">
                    Tidak ada jadwal konser sesuai filter saat ini.
                  </p>
                ) : (
                  filteredEvents.map((ev, idx) => {
                    const visuals = getEventVisuals(ev.title);
                    const province = extractProvince(ev.location);
                    const hasTiers = ev.ticketTiers.length > 0;
                    const lowestPrice = hasTiers
                      ? Math.min(...ev.ticketTiers.map((t) => t.price))
                      : null;
                    const remaining = ev.ticketTiers.reduce(
                      (s, t) => s + t.remainingQuota,
                      0,
                    );
                    const total = ev.ticketTiers.reduce((s, t) => s + t.totalQuota, 0);

                    return (
                      <div
                        key={ev.id}
                        className="flex flex-col gap-4 rounded-2xl px-2 py-4 transition hover:bg-[var(--bg-subtle)] sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-start gap-4">
                          <img
                            src={visuals.coverSrc}
                            alt={ev.title}
                            className="h-16 w-24 shrink-0 rounded-xl object-cover shadow-sm"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em]">
                              <span
                                className={
                                  visuals.scope === 'WORLD_TOUR'
                                    ? 'text-[var(--accent-primary-ink)]'
                                    : visuals.scope === 'FESTIVAL'
                                      ? 'text-[var(--status-warning-text)]'
                                      : 'text-[var(--status-success-text)]'
                                }
                              >
                                {visuals.scopeLabel}
                              </span>
                              <span className="text-[var(--text-muted)]">
                                • {province}
                              </span>
                            </div>
                            <p className="mt-0.5 font-display text-xl font-bold tracking-wide text-[var(--text-primary)]">
                              {ev.title}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              {formatShortDate(ev.eventDate)} — {ev.location}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-2">
                          <div className="text-left sm:text-right">
                            <p className="font-mono text-sm font-semibold tabular-nums text-[var(--accent-primary-ink)]">
                              {lowestPrice !== null ? formatCurrency(lowestPrice) : 'TBA'}
                            </p>
                            {hasTiers && (
                              <div className="mt-1">
                                <QuotaBadge
                                  remainingQuota={remaining}
                                  totalQuota={total}
                                />
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              window.scrollTo({ top: 0 });
                              setFocusedIndex(idx);
                              setScheduleOpen(false);
                              setActiveTab('tiers');
                              setStage('split');
                            }}
                            className="inline-flex h-9 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)] transition hover:border-[var(--accent-primary)] hover:bg-[var(--accent-primary)] hover:text-[var(--accent-primary-text)]"
                          >
                            Pilih Tiket ▸
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
