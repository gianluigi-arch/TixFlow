'use client';

import { useMemo, useRef, type CSSProperties, type MouseEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, CalendarClock } from 'lucide-react';
import { ConcertScopeFilter, getEventVisuals } from '@/lib/eventVisuals';
import type { EventItem } from '@/types/api';

interface HeroMosaicWallpaperProps {
  events: EventItem[];
  allEvents: EventItem[];
  activeScope: ConcertScopeFilter;
  activeProvince: string;
  isLight: boolean;
  onExploreGrid: () => void;
  onOpenSchedule: () => void;
}

const ARCHIVE_PREFIXES = ['DOC', 'LIVE', 'TOUR', 'STAGE'] as const;
const TOTAL_TILES = 30;
const QUADRANT_INDICES = [0, 1, 2, 3, 4, 5] as const;

const MICRO_LABELS = [
  { text: 'DOC_01.JPG', className: 'left-6 top-6' },
  { text: 'STAGE_04.JPG', className: 'left-[22%] top-8 hidden md:block' },
  { text: 'LIVE_11.JPG', className: 'right-[24%] top-7 hidden md:block' },
  { text: 'TOUR_08.JPG', className: 'right-6 top-6' },
  { text: 'DOC_14.JPG', className: 'left-7 top-1/2 -translate-y-1/2 hidden lg:block' },
  { text: 'STAGE_19.JPG', className: 'right-7 top-1/2 -translate-y-1/2 hidden lg:block' },
  { text: 'LIVE_23.JPG', className: 'left-6 bottom-8' },
  { text: 'TOUR_31.JPG', className: 'right-6 bottom-8' },
] as const;

const FEATHER_MASK =
  'radial-gradient(ellipse 74% 72% at 50% 50%, rgba(0,0,0,1) 32%, rgba(0,0,0,0.72) 58%, rgba(0,0,0,0.22) 80%, rgba(0,0,0,0) 98%)';

const SPOTLIGHT_MASK =
  'radial-gradient(circle 280px at var(--mx, 50%) var(--my, 50%), rgba(0,0,0,1) 0%, rgba(0,0,0,0.72) 45%, rgba(0,0,0,0) 100%)';

export function HeroMosaicWallpaper({
  events,
  allEvents,
  activeScope,
  activeProvince,
  isLight,
  onExploreGrid,
  onOpenSchedule,
}: HeroMosaicWallpaperProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
    el.style.setProperty('--spot-opacity', '1');
  };

  const handleMouseLeave = () => {
    const el = containerRef.current;
    if (!el) return;
    el.style.setProperty('--spot-opacity', '0');
  };

  const tiles = useMemo(() => {
    const unique: string[] = [];
    const seen = new Set<string>();

    const collectFrom = (list: EventItem[]) => {
      for (const ev of list) {
        const visuals = getEventVisuals(ev.title);
        const candidates: string[] = [
          visuals.coverSrc,
          ...visuals.gallery.map((g) => g.src),
        ];
        if (activeScope === 'FESTIVAL' && visuals.lineup) {
          for (const member of visuals.lineup) {
            candidates.push(member.photoSrc);
          }
        }
        for (const src of candidates) {
          if (src && !seen.has(src)) {
            seen.add(src);
            unique.push(src);
          }
        }
      }
    };

    collectFrom(events);
    if (unique.length < 24) {
      collectFrom(allEvents);
    }

    if (unique.length === 0) return [];

    const result: Array<{ src: string; code: string }> = [];
    let cursor = 0;
    for (let i = 0; i < TOTAL_TILES; i++) {
      let src = unique[cursor % unique.length];
      if (unique.length > 1 && i > 0 && result[i - 1].src === src) {
        cursor += 1;
        src = unique[cursor % unique.length];
      }
      const prefix = ARCHIVE_PREFIXES[i % ARCHIVE_PREFIXES.length];
      const num = String(i + 1).padStart(2, '0');
      result.push({ src, code: `${prefix}_${num}.JPG` });
      cursor += 1;
    }
    return result;
  }, [events, allEvents, activeScope]);

  const eyebrowText =
    activeProvince !== 'ALL'
      ? `LIVE 2027 • ${activeProvince.toUpperCase()} • ${events.length} KONSER`
      : activeScope === 'WORLD_TOUR'
        ? `WORLD TOUR SERIES • ${events.length} KONSER`
        : activeScope === 'FESTIVAL'
          ? `MUSIC FESTIVALS • ${events.length} FESTIVAL`
          : activeScope === 'LOCAL'
            ? `KONSER LOKAL • ${events.length} KONSER`
            : `LIVE 2027 • ${allEvents.length} KONSER • 16 PROVINSI`;

  const headline =
    activeScope === 'WORLD_TOUR'
      ? { line1: 'WORLD TOUR', line2: 'STADIUM SERIES' }
      : activeScope === 'FESTIVAL'
        ? { line1: 'FESTIVAL MUSIK', line2: 'MULTI-ARTIS' }
        : activeScope === 'LOCAL'
          ? { line1: 'PANGGUNG LOKAL', line2: '16 PROVINSI' }
          : { line1: 'WORLD TOUR, FESTIVAL', line2: '& KONSER INDONESIA' };

  const leadCopy =
    activeScope === 'WORLD_TOUR'
      ? 'Pilih kursi langsung di denah stadion interaktif GBK, JIS, Madya & ICE BSD dengan hold pembayaran 10 menit dan E-Ticket QR.'
      : activeScope === 'FESTIVAL'
        ? 'Jelajahi lineup puluhan guest star lintas genre dalam panggung festival multi-stage dengan akses masuk QR anti-duplikasi.'
        : activeScope === 'LOCAL'
          ? 'Temukan jadwal tur musisi kebanggaan Indonesia di kota dan provinsimu — lengkap, terjangkau, dan langsung terhubung ke tiket resmi.'
          : 'Pilih kursi langsung di denah stadion GBK, JIS, Madya & ICE BSD, jelajahi lineup festival multi-artis, dan amankan E-Ticket QR anti-duplikasi.';

  const scopeGlowClass = isLight
    ? activeScope === 'WORLD_TOUR'
      ? 'bg-indigo-500/10'
      : activeScope === 'FESTIVAL'
        ? 'bg-amber-500/10'
        : activeScope === 'LOCAL'
          ? 'bg-emerald-500/10'
          : 'bg-amber-300/15'
    : activeScope === 'WORLD_TOUR'
      ? 'bg-indigo-500/15'
      : activeScope === 'FESTIVAL'
        ? 'bg-amber-500/15'
        : activeScope === 'LOCAL'
          ? 'bg-emerald-500/15'
          : 'bg-indigo-500/15';

  const scopeDotClass = isLight
    ? activeScope === 'WORLD_TOUR'
      ? 'bg-indigo-600 shadow-[0_0_8px_rgba(67,56,202,0.65)]'
      : activeScope === 'FESTIVAL'
        ? 'bg-amber-600 shadow-[0_0_8px_rgba(217,119,6,0.65)]'
        : activeScope === 'LOCAL'
          ? 'bg-emerald-600 shadow-[0_0_8px_rgba(5,150,105,0.65)]'
          : 'bg-[#242320]'
    : activeScope === 'WORLD_TOUR'
      ? 'bg-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.95)]'
      : activeScope === 'FESTIVAL'
        ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.95)]'
        : activeScope === 'LOCAL'
          ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)]'
          : 'bg-[#F3EEE8] shadow-[0_0_10px_rgba(243,238,232,0.85)]';

  const matrixOverlayStyle: CSSProperties = isLight
    ? {
        backgroundImage:
          'radial-gradient(circle at 1.5px 1.5px, rgba(28,25,23,0.11) 0.9px, transparent 1.1px), linear-gradient(to right, rgba(243,238,232,0.48) 1px, transparent 1px), linear-gradient(to bottom, rgba(243,238,232,0.48) 1px, transparent 1px)',
        backgroundSize: '5px 5px, 5px 5px, 5px 5px',
      }
    : {
        backgroundImage:
          'radial-gradient(circle at 1.5px 1.5px, rgba(243,238,232,0.15) 1px, transparent 1.1px), linear-gradient(to right, rgba(18,17,16,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(18,17,16,0.45) 1px, transparent 1px)',
        backgroundSize: '5px 5px, 5px 5px, 5px 5px',
      };

  const renderMosaicGrid = (layerKey: string, filterStyle: CSSProperties, opacityClass: string) => (
    <div
      className={`animate-mosaic-drift-135 pointer-events-none absolute left-0 top-0 grid h-[2160px] w-[3240px] grid-cols-3 grid-rows-2 ${opacityClass}`}
      style={filterStyle}
    >
      {QUADRANT_INDICES.map((quadrant) => (
        <div
          key={`${layerKey}-q-${quadrant}`}
          className="grid h-[1080px] w-[1080px] grid-cols-5 grid-rows-6 gap-[10px] p-[5px]"
        >
          {tiles.map((tile, idx) => (
            <div
              key={`${layerKey}-q-${quadrant}-${tile.code}-${idx}`}
              className={`relative overflow-hidden rounded-[6px] ${
                isLight ? 'bg-transparent' : 'bg-[#1B1A18]'
              }`}
            >
              <img
                src={tile.src}
                alt=""
                aria-hidden="true"
                loading="eager"
                decoding="async"
                className="h-full w-full object-cover object-center"
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative h-[calc(100dvh-9.5rem)] max-h-[680px] min-h-[450px] w-full overflow-hidden sm:h-[calc(100dvh-7.5rem)] sm:max-h-[700px] sm:min-h-[500px]"
    >
      {/* Layer 1: Gaussian-Feathered LED Pixel Matrix + Interactive Saturation Reveal */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          maskImage: FEATHER_MASK,
          WebkitMaskImage: FEATHER_MASK,
        }}
      >
        {/* 1a. Base Low-Saturation Blurred Mosaic (30% saturation) */}
        {renderMosaicGrid(
          'base',
          {
            filter: isLight
              ? 'blur(4.5px) saturate(0.30) brightness(1.03)'
              : 'blur(4px) saturate(0.30) brightness(0.78)',
          },
          isLight ? 'opacity-[0.48]' : 'opacity-75',
        )}

        {/* 1b. Cursor Spotlight Mosaic (boosts saturation to 65% where cursor passes) */}
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-500 ease-out"
          style={{
            opacity: 'var(--spot-opacity, 0)' as CSSProperties['opacity'],
            maskImage: SPOTLIGHT_MASK,
            WebkitMaskImage: SPOTLIGHT_MASK,
          }}
        >
          {renderMosaicGrid(
            'spot',
            {
              filter: isLight
                ? 'blur(3px) saturate(0.65) brightness(1.04)'
                : 'blur(2.5px) saturate(0.65) brightness(0.95)',
            },
            isLight ? 'opacity-[0.78]' : 'opacity-100',
          )}
        </div>

        {/* 1c. Concert LED Pixel Matrix Overlay (5px micro dot-grid) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={matrixOverlayStyle}
        />

        {/* 1d. Subtle Cursor-Tracking LED Phosphor Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500 ease-out"
          style={{
            opacity: 'var(--spot-opacity, 0)' as CSSProperties['opacity'],
            background: isLight
              ? 'radial-gradient(circle 220px at var(--mx, 50%) var(--my, 50%), rgba(255,248,235,0.18) 0%, rgba(255,248,235,0) 100%)'
              : 'radial-gradient(circle 220px at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.08) 0%, rgba(255,255,255,0) 100%)',
          }}
        />
      </div>

      {/* Layer 2: Subtle Contact-Sheet Archive Micro-Labels */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] hidden p-4 sm:block"
      >
        {MICRO_LABELS.map((label) => (
          <span
            key={label.text}
            className={`absolute select-none font-mono text-[8px] tracking-[0.18em] ${
              isLight ? 'text-[#1E1D1B]/30' : 'text-white/25'
            } ${label.className}`}
          >
            {label.text}
          </span>
        ))}
      </div>

      {/* Layer 3: Theme-Matched Edge Feathering & Center Gaussian Cushion */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 z-[3] h-28 bg-gradient-to-b to-transparent ${
          isLight ? 'from-[#F3EEE8]' : 'from-[#121110]'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 z-[3] h-32 bg-gradient-to-t to-transparent ${
          isLight ? 'from-[#F3EEE8]' : 'from-[#121110]'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 z-[3] w-20 bg-gradient-to-r to-transparent sm:w-40 ${
          isLight ? 'from-[#F3EEE8]' : 'from-[#121110]'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 z-[3] w-20 bg-gradient-to-l to-transparent sm:w-40 ${
          isLight ? 'from-[#F3EEE8]' : 'from-[#121110]'
        }`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3]"
        style={{
          background: isLight
            ? 'radial-gradient(ellipse 46% 46% at 50% 50%, rgba(243, 238, 232, 0.90) 0%, rgba(243, 238, 232, 0.68) 46%, rgba(243, 238, 232, 0.22) 74%, rgba(243, 238, 232, 0) 100%)'
            : 'radial-gradient(ellipse 48% 48% at 50% 50%, rgba(18, 17, 16, 0.84) 0%, rgba(18, 17, 16, 0.54) 52%, rgba(18, 17, 16, 0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 top-1/2 z-[3] h-[280px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[110px] transition-colors duration-500 ${scopeGlowClass}`}
      />

      {/* Layer 4: Crisp Overlaid Typography & Actions */}
      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-5 px-4 pb-20 pt-4 text-center sm:justify-between sm:gap-0 sm:px-10 sm:pb-24 sm:pt-10">
        {/* Top Eyebrow Pill */}
        <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)] backdrop-blur-md sm:px-3.5 sm:text-[10px] sm:tracking-[0.16em]">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300 ${scopeDotClass}`}
          />
          <span className="truncate">{eyebrowText}</span>
        </div>

        {/* Center Editorial Headline Block */}
        <motion.div
          key={`${activeScope}-${activeProvince}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="max-w-4xl"
        >
          <h1
            className={`font-display text-4xl font-bold uppercase leading-[0.94] tracking-[0.02em] sm:text-6xl lg:text-[72px] ${
              isLight
                ? 'text-[#1E1D1B]'
                : 'text-[#F3EEE8] drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]'
            }`}
          >
            {headline.line1}
            <br />
            {headline.line2}
          </h1>

          <p className="mx-auto mt-3 max-w-2xl text-xs font-medium leading-relaxed text-[var(--text-secondary)] sm:mt-4 sm:text-[15px]">
            {leadCopy}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:mt-6 sm:gap-3">
            <button
              type="button"
              onClick={onExploreGrid}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--surface-ink)] px-5 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--surface-ink-text)] shadow-[var(--shadow-card)] transition hover:scale-[1.03] hover:bg-[var(--surface-ink-hover)] sm:h-11 sm:px-6 sm:text-xs"
            >
              <span>Jelajahi {events.length} Konser</span>
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenSchedule}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-primary)] backdrop-blur-md transition hover:bg-[var(--bg-subtle)] sm:h-11 sm:px-5 sm:text-xs"
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              <span>Jadwal Band &amp; Tur</span>
            </button>
          </div>
        </motion.div>

        {/* Bottom Editorial Meta Strip */}
        <div className="hidden items-center justify-center gap-5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[var(--text-secondary)] sm:flex">
          <span>{allEvents.length} Konser &amp; Festival</span>
          <span aria-hidden="true" className="text-[var(--text-muted)]">
            •
          </span>
          <span>4 Denah Stadion Interaktif</span>
          <span aria-hidden="true" className="text-[var(--text-muted)]">
            •
          </span>
          <span>E-Ticket QR Anti-Duplikasi</span>
        </div>
      </div>
    </div>
  );
}
