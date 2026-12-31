'use client';

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Check, Clock, Loader2, X } from 'lucide-react';
import {
  buildStadiumLayout,
  type StadiumSection,
} from '@/lib/stadiumLayouts';
import { formatCurrency } from '@/lib/format';
import type { BookedSeatItem, EventItem, HeldSeatItem } from '@/types/api';

export interface SelectedSeatInfo {
  tierId: string;
  sectionCode: string;
  seatNumber: string;
}

interface StadiumSeatingMapProps {
  event: EventItem;
  bookedSeats: BookedSeatItem[];
  heldSeats?: HeldSeatItem[];
  isLoadingSeats: boolean;
  selectedTierId: string | null;
  selectedSeat: SelectedSeatInfo | null;
  onSelectTier: (tierId: string) => void;
  onSelectSeat: (selection: SelectedSeatInfo | null) => void;
  hidePricingBar?: boolean;
}

export function StadiumSeatingMap({
  event,
  bookedSeats,
  heldSeats = [],
  isLoadingSeats,
  selectedTierId,
  selectedSeat,
  onSelectTier,
  onSelectSeat,
  hidePricingBar = false,
}: StadiumSeatingMapProps) {
  const layout = useMemo(() => buildStadiumLayout(event), [event]);
  const [activeSectionCode, setActiveSectionCode] = useState<string | null>(null);
  const [hoveredSectionCode, setHoveredSectionCode] = useState<string | null>(null);

  // Reset zoomed section when switching concerts
  useEffect(() => {
    setActiveSectionCode(null);
    setHoveredSectionCode(null);
  }, [event.id]);

  // Fast lookup sets keyed by `${tierId}::${seatNumber}`
  const bookedSet = useMemo(() => {
    const s = new Set<string>();
    for (const item of bookedSeats) {
      s.add(`${item.tierId}::${item.seatNumber.toUpperCase()}`);
    }
    return s;
  }, [bookedSeats]);

  const heldSet = useMemo(() => {
    const s = new Set<string>();
    for (const item of heldSeats) {
      s.add(`${item.tierId}::${item.seatNumber.toUpperCase()}`);
    }
    return s;
  }, [heldSeats]);

  const sectionStats = useMemo(() => {
    const map = new Map<string, { booked: number; held: number; available: number; total: number }>();
    for (const sec of layout.sections) {
      let booked = 0;
      let held = 0;
      for (const seat of sec.seats) {
        const key = `${sec.tierId}::${seat.toUpperCase()}`;
        if (bookedSet.has(key)) {
          booked++;
        } else if (heldSet.has(key)) {
          held++;
        }
      }
      map.set(sec.code, {
        booked,
        held,
        available: Math.max(0, sec.seats.length - booked - held),
        total: sec.seats.length,
      });
    }
    return map;
  }, [layout.sections, bookedSet, heldSet]);

  const totalStats = useMemo(() => {
    let total = 0;
    let booked = 0;
    let held = 0;
    for (const st of Array.from(sectionStats.values())) {
      total += st.total;
      booked += st.booked;
      held += st.held;
    }
    return { total, booked, held, available: Math.max(0, total - booked - held) };
  }, [sectionStats]);

  const activeSection: StadiumSection | null = useMemo(
    () => layout.sections.find((s) => s.code === activeSectionCode) ?? null,
    [layout.sections, activeSectionCode],
  );

  const hoveredSection: StadiumSection | null = useMemo(
    () => layout.sections.find((s) => s.code === hoveredSectionCode) ?? null,
    [layout.sections, hoveredSectionCode],
  );

  const siblingSections = useMemo(() => {
    if (!activeSection) return [];
    return layout.sections.filter((s) => s.tierId === activeSection.tierId);
  }, [layout.sections, activeSection]);

  const handleOpenSection = (section: StadiumSection) => {
    setActiveSectionCode(section.code);
    onSelectTier(section.tierId);
  };

  const handleTierLegendClick = (tierId: string) => {
    onSelectTier(tierId);
    if (activeSection && activeSection.tierId !== tierId) {
      setActiveSectionCode(null);
    }
  };

  const handleSeatClick = (section: StadiumSection, seatNumber: string) => {
    const key = `${section.tierId}::${seatNumber.toUpperCase()}`;
    if (bookedSet.has(key) || heldSet.has(key)) return;

    if (
      selectedSeat &&
      selectedSeat.tierId === section.tierId &&
      selectedSeat.seatNumber === seatNumber
    ) {
      onSelectSeat(null);
      return;
    }

    onSelectTier(section.tierId);
    onSelectSeat({
      tierId: section.tierId,
      sectionCode: section.code,
      seatNumber,
    });
  };

  if (layout.sections.length === 0) {
    return null;
  }

  return (
    <div className="keep-dark overflow-hidden rounded-[26px] bg-[#10141F] text-white shadow-[0_20px_55px_rgba(0,0,0,0.4)] ring-1 ring-white/[0.06]">
      {/* Top Venue Map Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#141926]/80 px-4 py-3.5 sm:px-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2 sm:items-center">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.85)] sm:mt-0" />
            <p className="text-[10px] font-bold uppercase leading-snug tracking-[0.14em] text-blue-300 sm:tracking-[0.18em]">
              {layout.venueType === 'SYMPHONY_HALL'
                ? 'HALL SEATING PLAN'
                : layout.venueType === 'GBK_OVAL'
                  ? 'GBK 360° STADIUM PLAN'
                  : layout.venueType === 'JIS_HORSESHOE'
                    ? 'JIS STADIUM SEATING PLAN'
                    : 'STADIUM SEATING PLAN'}
              {' • '}
              {layout.venueName}
            </p>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {isLoadingSeats ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                Memuat status kursi real-time...
              </span>
            ) : (
              <>
                <span className="font-mono font-semibold text-emerald-300">
                  {totalStats.available}
                </span>{' '}
                tersedia
                <span className="mx-1.5 text-white/25">•</span>
                <span className="font-mono font-semibold text-slate-300">
                  {totalStats.booked}
                </span>{' '}
                sudah dibooking
                {totalStats.held > 0 && (
                  <>
                    <span className="mx-1.5 text-white/25">•</span>
                    <span className="font-mono font-semibold text-amber-300">
                      {totalStats.held}
                    </span>{' '}
                    hold bayar
                  </>
                )}
                {selectedSeat && (
                  <>
                    <span className="mx-1.5 text-white/25">•</span>
                    <span className="font-mono font-bold text-white">
                      Dipilih: {selectedSeat.seatNumber}
                    </span>
                  </>
                )}
              </>
            )}
          </p>
        </div>

        {activeSection ? (
          <button
            type="button"
            onClick={() => setActiveSectionCode(null)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/[0.15]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Denah Stadion
          </button>
        ) : (
          <>
            <span className="rounded-full bg-white/[0.06] px-3 py-1 text-[10px] font-medium text-slate-300 sm:hidden">
              Geser denah &amp; ketuk blok
            </span>
            <span className="hidden rounded-full bg-white/[0.05] px-3 py-1 text-[10px] font-medium text-slate-400 sm:inline">
              Klik blok untuk pilih kursi
            </span>
          </>
        )}
      </div>

      {/* Main Interactive Viewport */}
      <div className="keep-dark relative bg-[#070A0F]">
        <AnimatePresence mode="wait">
          {!activeSection ? (
            /* ================= MODE 1: FULL STADIUM / HALL SVG OVERVIEW ================= */
            <motion.div
              key="stadium-overview"
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.02 }}
              transition={{ duration: 0.22 }}
              className="relative px-2 py-3 sm:px-4 sm:py-4"
            >
              <div className="hud-scroll overflow-x-auto pb-2 sm:overflow-visible sm:pb-0">
              <svg
                viewBox={layout.viewBox}
                role="img"
                aria-label={`Denah tempat duduk ${layout.venueName}`}
                className="mx-auto block h-auto min-w-[600px] w-full max-w-[780px] select-none sm:min-w-0"
              >
                <defs>
                  <radialGradient id="stadiumAmbient" cx="50%" cy="46%" r="54%">
                    <stop offset="0%" stopColor="#1E293B" stopOpacity="0.48" />
                    <stop offset="65%" stopColor="#0D121D" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#070A0F" stopOpacity="0" />
                  </radialGradient>
                  <linearGradient id="stageDeck" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#F1F5F9" />
                    <stop offset="100%" stopColor="#94A3B8" />
                  </linearGradient>
                  <filter id="sectionGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor="#FFFFFF" floodOpacity="0.42" />
                  </filter>
                </defs>

                {/* Subtle stadium ambient glow */}
                <ellipse cx="420" cy="270" rx="400" ry="285" fill="url(#stadiumAmbient)" />

                {layout.venueType === 'GBK_OVAL' ? (
                  /* ================= GBK FULL 360° OVAL SHELL ================= */
                  <g>
                    <ellipse
                      cx="420"
                      cy="285"
                      rx="358"
                      ry="254"
                      fill="#0A0E17"
                      stroke="rgba(255,255,255,0.13)"
                      strokeWidth="1.5"
                    />
                    <ellipse
                      cx="420"
                      cy="285"
                      rx="340"
                      ry="240"
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="1"
                      strokeDasharray="6 6"
                    />
                    <ellipse
                      cx="420"
                      cy="285"
                      rx="259"
                      ry="178"
                      fill="none"
                      stroke="rgba(255,255,255,0.07)"
                      strokeWidth="1"
                    />
                    {/* Inner Running Track & Pitch Field */}
                    <ellipse
                      cx="420"
                      cy="285"
                      rx="186"
                      ry="122"
                      fill="#0D121B"
                      stroke="rgba(255,255,255,0.1)"
                      strokeWidth="1.2"
                    />
                    <rect
                      x="286"
                      y="206"
                      width="268"
                      height="158"
                      rx="6"
                      fill="none"
                      stroke="rgba(255,255,255,0.07)"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    <line
                      x1="420"
                      y1="206"
                      x2="420"
                      y2="364"
                      stroke="rgba(255,255,255,0.06)"
                      strokeWidth="1"
                    />

                    {/* 12 Radial Architectural Aisles */}
                    {Array.from({ length: 12 }, (_, i) => -90 + i * 30).map((deg) => {
                      const rad = (deg * Math.PI) / 180;
                      return (
                        <line
                          key={deg}
                          x1={420 + 194 * Math.cos(rad)}
                          y1={285 + 128 * Math.sin(rad)}
                          x2={420 + 356 * Math.cos(rad)}
                          y2={285 + 252 * Math.sin(rad)}
                          stroke="rgba(255,255,255,0.05)"
                          strokeWidth="1"
                        />
                      );
                    })}

                    {/* 360° Center Octagonal Stage */}
                    <path
                      d="M 398 250 L 442 250 L 458 266 L 458 304 L 442 320 L 398 320 L 382 304 L 382 266 Z"
                      fill="url(#stageDeck)"
                      stroke="#FFFFFF"
                      strokeOpacity="0.65"
                      strokeWidth="1.4"
                    />
                    <text
                      x="420"
                      y="281"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#0D1017"
                      fontSize="10"
                      fontWeight="800"
                      letterSpacing="0.14em"
                    >
                      STAGE
                    </text>
                    <text
                      x="420"
                      y="293"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#334155"
                      fontSize="7.5"
                      fontWeight="800"
                      letterSpacing="0.1em"
                    >
                      360°
                    </text>

                    {/* 4 Corner FOH / Delay Tower Markers */}
                    {[
                      { x: 288, y: 214 },
                      { x: 532, y: 214 },
                      { x: 288, y: 336 },
                      { x: 532, y: 336 },
                    ].map((pt, i) => (
                      <g key={i} opacity="0.72">
                        <rect
                          x={pt.x}
                          y={pt.y}
                          width="20"
                          height="20"
                          rx="2"
                          fill="#0F172A"
                          stroke="rgba(255,255,255,0.32)"
                          strokeWidth="1"
                        />
                        <line x1={pt.x + 3} y1={pt.y + 3} x2={pt.x + 17} y2={pt.y + 17} stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
                        <line x1={pt.x + 17} y1={pt.y + 3} x2={pt.x + 3} y2={pt.y + 17} stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
                      </g>
                    ))}

                    {/* Symmetrical 360° Red ENTRANCE / EXIT Gate Markers */}
                    {[
                      { x: 420, y: 31, rot: 0 },
                      { x: 778, y: 285, rot: 90 },
                      { x: 420, y: 539, rot: 0 },
                      { x: 62, y: 285, rot: 90 },
                      { x: 162, y: 112, rot: -38 },
                      { x: 678, y: 112, rot: 38 },
                      { x: 162, y: 458, rot: 38 },
                      { x: 678, y: 458, rot: -38 },
                    ].map((gate, i) => (
                      <rect
                        key={i}
                        x={gate.x - 12}
                        y={gate.y - 3}
                        width="24"
                        height="6"
                        rx="1"
                        fill="#EF4444"
                        transform={`rotate(${gate.rot} ${gate.x} ${gate.y})`}
                      />
                    ))}

                    {/* Bottom Key */}
                    <g transform="translate(80, 568)">
                      <rect x="0" y="0" width="14" height="6" rx="1" fill="#EF4444" />
                      <text x="20" y="5" fill="#94A3B8" fontSize="8" fontWeight="600" letterSpacing="0.08em">
                        ENTRANCE / EXIT (PINTU GBK)
                      </text>
                    </g>
                    <g transform="translate(650, 564)">
                      <rect x="0" y="0" width="12" height="12" rx="1" fill="#0F172A" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <line x1="2" y1="2" x2="10" y2="10" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <line x1="10" y1="2" x2="2" y2="10" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <text x="18" y="9" fill="#94A3B8" fontSize="8" fontWeight="600" letterSpacing="0.08em">
                        FOH / DELAY
                      </text>
                    </g>
                  </g>
                ) : layout.venueType === 'JIS_HORSESHOE' ? (
                  /* ================= JIS FLAT-TOP HORSESHOE + FLARED WINGS SHELL ================= */
                  <g>
                    {/* Flat-Top Architectural U-Bowl Outer Shell */}
                    <path
                      d="M 28 124 L 116 98 L 724 98 L 812 124 L 788 258 C 756 446 616 520 420 520 C 224 520 84 446 52 258 Z"
                      fill="#0A0E17"
                      stroke="rgba(255,255,255,0.13)"
                      strokeWidth="1.5"
                    />
                    {/* Inner Roof Fascia Line */}
                    <path
                      d="M 122 112 L 718 112"
                      stroke="rgba(255,255,255,0.14)"
                      strokeWidth="1"
                      strokeDasharray="6 6"
                    />
                    {/* Inner Rectangular Floor Pit Frame */}
                    <rect
                      x="266"
                      y="120"
                      width="308"
                      height="176"
                      rx="10"
                      fill="#0D121B"
                      stroke="rgba(255,255,255,0.1)"
                      strokeWidth="1.2"
                    />
                    {/* Tier 1 / Tier 2 Separation Arc */}
                    <path
                      d="M 186 122 A 234 198 0 0 0 654 122"
                      fill="none"
                      stroke="rgba(255,255,255,0.06)"
                      strokeWidth="1"
                    />

                    {/* Main Stage + Center T-Runway + B-Stage */}
                    <path
                      d="M 318 62 L 522 62 L 522 108 Q 522 114 516 114 L 432 114 L 432 198 L 446 206 L 446 232 L 432 240 L 408 240 L 394 232 L 394 206 L 408 198 L 408 114 L 324 114 Q 318 114 318 108 Z"
                      fill="url(#stageDeck)"
                      stroke="#FFFFFF"
                      strokeOpacity="0.65"
                      strokeWidth="1.2"
                    />
                    <text
                      x="420"
                      y="89"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#0D1017"
                      fontSize="14"
                      fontWeight="800"
                      letterSpacing="0.22em"
                    >
                      STAGE
                    </text>
                    <text
                      x="420"
                      y="219"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#0D1017"
                      fontSize="6.8"
                      fontWeight="800"
                      letterSpacing="0.08em"
                    >
                      B-STAGE
                    </text>

                    {/* Centered FOH + Flanking DELAY Markers (JIS Reference) */}
                    <g opacity="0.88">
                      <rect
                        x="396"
                        y="269"
                        width="48"
                        height="22"
                        rx="2"
                        fill="#0F172A"
                        stroke="rgba(255,255,255,0.38)"
                        strokeWidth="1"
                      />
                      <text
                        x="420"
                        y="281"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#E2E8F0"
                        fontSize="7.5"
                        fontWeight="800"
                        letterSpacing="0.14em"
                      >
                        FOH
                      </text>

                      {[312, 504].map((x, idx) => (
                        <g key={idx}>
                          <rect
                            x={x}
                            y="268"
                            width="24"
                            height="24"
                            rx="2"
                            fill="#0F172A"
                            stroke="rgba(255,255,255,0.34)"
                            strokeWidth="1"
                          />
                          <line x1={x + 3} y1="271" x2={x + 21} y2="289" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                          <line x1={x + 21} y1="271" x2={x + 3} y2="289" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                        </g>
                      ))}
                    </g>

                    {/* Restricted View Micro-Tags above Flared Wings W1 / W2 */}
                    <g opacity="0.9">
                      <rect x="40" y="96" width="76" height="14" rx="2" fill="#DC2626" />
                      <text
                        x="78"
                        y="104"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#FFFFFF"
                        fontSize="6.5"
                        fontWeight="800"
                        letterSpacing="0.09em"
                      >
                        RESTRICTED VIEW
                      </text>
                      <rect x="724" y="96" width="76" height="14" rx="2" fill="#DC2626" />
                      <text
                        x="762"
                        y="104"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#FFFFFF"
                        fontSize="6.5"
                        fontWeight="800"
                        letterSpacing="0.09em"
                      >
                        RESTRICTED VIEW
                      </text>
                    </g>

                    {/* Red ENTRANCE / EXIT Gate Markers along bottom U-bowl */}
                    {[
                      { x: 168, y: 440, rot: 40 },
                      { x: 290, y: 503, rot: 18 },
                      { x: 420, y: 518, rot: 0 },
                      { x: 550, y: 503, rot: -18 },
                      { x: 672, y: 440, rot: -40 },
                    ].map((gate, i) => (
                      <rect
                        key={i}
                        x={gate.x - 12}
                        y={gate.y - 3}
                        width="24"
                        height="6"
                        rx="1"
                        fill="#EF4444"
                        transform={`rotate(${gate.rot} ${gate.x} ${gate.y})`}
                      />
                    ))}

                    {/* Bottom Key */}
                    <g transform="translate(80, 548)">
                      <rect x="0" y="0" width="14" height="6" rx="1" fill="#EF4444" />
                      <text x="20" y="5" fill="#94A3B8" fontSize="8" fontWeight="600" letterSpacing="0.08em">
                        ENTRANCE / EXIT (GATE JIS)
                      </text>
                    </g>
                    <g transform="translate(650, 544)">
                      <rect x="0" y="0" width="12" height="12" rx="1" fill="#0F172A" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <line x1="2" y1="2" x2="10" y2="10" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <line x1="10" y1="2" x2="2" y2="10" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <text x="18" y="9" fill="#94A3B8" fontSize="8" fontWeight="600" letterSpacing="0.08em">
                        DELAY TOWER
                      </text>
                    </g>
                  </g>
                ) : layout.venueType === 'MADYA_OVAL' ? (
                  <g>
                    {/* Outer Architectural Stadium Shell */}
                    <ellipse
                      cx="420"
                      cy="265"
                      rx="368"
                      ry="276"
                      fill="#0A0E17"
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth="1.5"
                    />
                    <ellipse
                      cx="420"
                      cy="265"
                      rx="344"
                      ry="258"
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="1"
                      strokeDasharray="6 6"
                    />
                    <ellipse
                      cx="420"
                      cy="265"
                      rx="252"
                      ry="186"
                      fill="none"
                      stroke="rgba(255,255,255,0.07)"
                      strokeWidth="1"
                    />
                    {/* Inner Pitch Field Boundary */}
                    <rect
                      x="252"
                      y="102"
                      width="336"
                      height="268"
                      rx="22"
                      fill="#0D121B"
                      stroke="rgba(255,255,255,0.1)"
                      strokeWidth="1"
                    />

                    {/* Subtle Structural Radial Aisles */}
                    {[-10, 30, 70, 110, 150, 190].map((deg) => {
                      const rad = (deg * Math.PI) / 180;
                      const x1 = 420 + 250 * Math.cos(rad);
                      const y1 = 265 + 185 * Math.sin(rad);
                      const x2 = 420 + 365 * Math.cos(rad);
                      const y2 = 265 + 274 * Math.sin(rad);
                      return (
                        <line
                          key={deg}
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke="rgba(255,255,255,0.06)"
                          strokeWidth="1"
                        />
                      );
                    })}

                    {/* Red RESTRICTED VIEW Wing Tags (Left & Right) */}
                    <g opacity="0.92">
                      <rect x="44" y="168" width="16" height="92" rx="2" fill="#DC2626" />
                      <text
                        x="52"
                        y="214"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform="rotate(-90 52 214)"
                        fill="#FFFFFF"
                        fontSize="7"
                        fontWeight="800"
                        letterSpacing="0.12em"
                      >
                        RESTRICTED VIEW
                      </text>
                      <rect x="780" y="168" width="16" height="92" rx="2" fill="#DC2626" />
                      <text
                        x="788"
                        y="214"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform="rotate(90 788 214)"
                        fill="#FFFFFF"
                        fontSize="7"
                        fontWeight="800"
                        letterSpacing="0.12em"
                      >
                        RESTRICTED VIEW
                      </text>
                    </g>

                    {/* Red ENTRANCE / EXIT Gate Markers */}
                    {[
                      { x: 162, y: 468, rot: 40 },
                      { x: 288, y: 526, rot: 20 },
                      { x: 420, y: 540, rot: 0 },
                      { x: 552, y: 526, rot: -20 },
                      { x: 678, y: 468, rot: -40 },
                    ].map((gate, i) => (
                      <rect
                        key={i}
                        x={gate.x - 12}
                        y={gate.y - 3}
                        width="24"
                        height="6"
                        rx="1"
                        fill="#EF4444"
                        transform={`rotate(${gate.rot} ${gate.x} ${gate.y})`}
                      />
                    ))}

                    {/* Main Stage + T-Runway + Octagon B-Stage */}
                    <path
                      d="M 310 86 L 530 86 L 530 134 Q 530 142 522 142 L 432 142 L 432 246 L 444 256 L 444 276 L 432 286 L 432 346 L 408 346 L 408 286 L 396 276 L 396 256 L 408 246 L 408 142 L 318 142 Q 310 142 310 134 Z"
                      fill="url(#stageDeck)"
                      stroke="#FFFFFF"
                      strokeOpacity="0.6"
                      strokeWidth="1.2"
                    />
                    <text
                      x="420"
                      y="114"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#0D1017"
                      fontSize="14"
                      fontWeight="800"
                      letterSpacing="0.22em"
                    >
                      STAGE
                    </text>
                    <text
                      x="420"
                      y="266"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#0D1017"
                      fontSize="7"
                      fontWeight="800"
                      letterSpacing="0.1em"
                    >
                      B-STAGE
                    </text>

                    {/* FOH & DELAY TOWER Technical Markers */}
                    <g opacity="0.8">
                      <rect x="266" y="284" width="32" height="32" rx="2" fill="#0F172A" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                      <line x1="270" y1="288" x2="294" y2="312" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                      <line x1="294" y1="288" x2="270" y2="312" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                      <text x="282" y="328" textAnchor="middle" fill="#94A3B8" fontSize="6.5" fontWeight="700" letterSpacing="0.08em">
                        FOH
                      </text>

                      <rect x="542" y="284" width="32" height="32" rx="2" fill="#0F172A" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                      <line x1="546" y1="288" x2="570" y2="312" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                      <line x1="570" y1="288" x2="546" y2="312" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                      <text x="558" y="328" textAnchor="middle" fill="#94A3B8" fontSize="6.5" fontWeight="700" letterSpacing="0.08em">
                        DELAY
                      </text>
                    </g>

                    {/* Small Bottom Map Key (Entrance / Delay Tower) */}
                    <g transform="translate(80, 562)">
                      <rect x="0" y="0" width="14" height="6" rx="1" fill="#EF4444" />
                      <text x="20" y="5" fill="#94A3B8" fontSize="8" fontWeight="600" letterSpacing="0.08em">
                        ENTRANCE / EXIT
                      </text>
                    </g>
                    <g transform="translate(650, 558)">
                      <rect x="0" y="0" width="12" height="12" rx="1" fill="#0F172A" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <line x1="2" y1="2" x2="10" y2="10" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <line x1="10" y1="2" x2="2" y2="10" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
                      <text x="18" y="9" fill="#94A3B8" fontSize="8" fontWeight="600" letterSpacing="0.08em">
                        DELAY TOWER
                      </text>
                    </g>
                  </g>
                ) : (
                  /* ================= SYMPHONY HALL ARCHITECTURAL FRAME ================= */
                  <g>
                    <rect
                      x="64"
                      y="34"
                      width="712"
                      height="466"
                      rx="18"
                      fill="#0A0E17"
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M 160 64 Q 420 40 680 64 L 660 124 Q 420 140 180 124 Z"
                      fill="url(#stageDeck)"
                      stroke="#FFFFFF"
                      strokeOpacity="0.6"
                      strokeWidth="1.2"
                    />
                    <text
                      x="420"
                      y="94"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#0D1017"
                      fontSize="14"
                      fontWeight="800"
                      letterSpacing="0.2em"
                    >
                      SYMPHONY STAGE
                    </text>
                    <rect x="374" y="468" width="92" height="18" rx="2" fill="#111827" stroke="rgba(255,255,255,0.28)" />
                    <text x="420" y="479" textAnchor="middle" fill="#94A3B8" fontSize="7.5" fontWeight="700" letterSpacing="0.12em">
                      FOH / SOUND
                    </text>
                    <rect x="92" y="472" width="22" height="6" rx="1" fill="#EF4444" />
                    <text x="122" y="478" fill="#94A3B8" fontSize="8" fontWeight="600" letterSpacing="0.08em">
                      ENTRANCE / EXIT
                    </text>
                  </g>
                )}

                {/* ================= INTERACTIVE CLICKABLE SECTIONS ================= */}
                {layout.sections.map((section) => {
                  const stats = sectionStats.get(section.code) ?? {
                    booked: 0,
                    available: section.seats.length,
                    total: section.seats.length,
                  };
                  const isSoldOut = stats.total > 0 && stats.available === 0;
                  const isTierFocused = !selectedTierId || selectedTierId === section.tierId;
                  const isHovered = hoveredSectionCode === section.code;
                  const hasSelectedSeatHere = selectedSeat?.sectionCode === section.code;

                  const fillOpacity = isSoldOut
                    ? 0.25
                    : isHovered || hasSelectedSeatHere
                      ? 0.96
                      : isTierFocused
                        ? 0.82
                        : 0.32;

                  return (
                    <g
                      key={section.code}
                      role="button"
                      tabIndex={0}
                      aria-label={`${section.label} — ${section.tierName}, ${stats.available} dari ${stats.total} kursi tersedia`}
                      onClick={() => handleOpenSection(section)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenSection(section);
                        }
                      }}
                      onMouseEnter={() => setHoveredSectionCode(section.code)}
                      onMouseLeave={() => setHoveredSectionCode(null)}
                      className="cursor-pointer focus:outline-none"
                      filter={isHovered || hasSelectedSeatHere ? 'url(#sectionGlow)' : undefined}
                    >
                      <path
                        d={section.svgPath}
                        fill={isSoldOut ? '#334155' : section.color}
                        fillOpacity={fillOpacity}
                        stroke={
                          hasSelectedSeatHere || isHovered
                            ? '#FFFFFF'
                            : 'rgba(13,16,23,0.9)'
                        }
                        strokeWidth={hasSelectedSeatHere ? 2.4 : isHovered ? 2 : 1.4}
                        className="transition-all duration-150"
                      />

                      {/* Section Code */}
                      <text
                        x={section.labelX}
                        y={section.labelY - 4}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={isTierFocused || isHovered || hasSelectedSeatHere ? '#FFFFFF' : 'rgba(255,255,255,0.68)'}
                        fontSize={
                          section.zoneType === 'STANDING_PIT'
                            ? '12'
                            : section.zoneType === 'VIP_FLOOR'
                              ? '11'
                              : '9.5'
                        }
                        fontWeight="800"
                        letterSpacing="0.06em"
                        className="pointer-events-none"
                      >
                        {section.code}
                      </text>

                      {/* Mini Live Availability Counter */}
                      <text
                        x={section.labelX}
                        y={section.labelY + 8}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={isSoldOut ? '#FCA5A5' : 'rgba(255,255,255,0.88)'}
                        fontSize="7.2"
                        fontWeight="700"
                        className="pointer-events-none"
                      >
                        {isSoldOut ? 'FULL' : `${stats.available}/${stats.total}`}
                      </text>

                      {/* Indicator ring when the user's selected seat is inside this block */}
                      {hasSelectedSeatHere && (
                        <circle
                          cx={section.labelX + (section.zoneType === 'STANDING_PIT' ? 28 : 18)}
                          cy={section.labelY - 12}
                          r="4"
                          fill="#FFFFFF"
                          stroke="#0D1017"
                          strokeWidth="1.5"
                          className="pointer-events-none"
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
              </div>

              {/* Floating Hover / Hint HUD Bar inside Map */}
              <div className="mt-2.5 flex min-h-[42px] flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#141926] px-4 py-2 text-[11px] ring-1 ring-white/[0.06]">
                {hoveredSection ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: hoveredSection.color }}
                      />
                      <span className="font-bold uppercase tracking-[0.08em] text-white">
                        {hoveredSection.label}
                      </span>
                      <span className="text-white/25">•</span>
                      <span className="text-slate-300">{hoveredSection.tierName}</span>
                      <span className="text-white/25">•</span>
                      <span className="font-mono font-semibold text-blue-300">
                        {formatCurrency(hoveredSection.price)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-emerald-300">
                        {sectionStats.get(hoveredSection.code)?.available ?? 0}/
                        {sectionStats.get(hoveredSection.code)?.total ?? 0} kosong
                      </span>
                      <span className="hidden text-[10px] uppercase tracking-[0.12em] text-white/60 sm:inline">
                        Klik blok →
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-slate-300 sm:hidden">
                      Geser denah ke samping lalu ketuk blok stadion untuk memilih nomor kursi satuan.
                    </p>
                    <p className="hidden text-slate-400 sm:block">
                      Arahkan kursor ke blok stadion untuk cek sisa kursi, lalu klik blok untuk memilih nomor kursi satuan.
                    </p>
                  </>
                )}
              </div>
            </motion.div>
          ) : (
            /* ================= MODE 2: ZOOMED SECTOR SEAT GRID PICKER ================= */
            <motion.div
              key={`sector-${activeSection.code}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="p-4 sm:p-5"
            >
              {/* Sector Info + Sibling Block Switcher */}
              <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-[1px]"
                      style={{ backgroundColor: activeSection.color }}
                    />
                    <h3 className="font-display text-xl font-bold uppercase tracking-wide text-white sm:text-2xl">
                      {activeSection.label}
                    </h3>
                    <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-300">
                      {activeSection.tierName}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-blue-300">
                      {formatCurrency(activeSection.price)}
                    </span>
                    <span className="mx-2 text-white/25">•</span>
                    <span className="font-mono text-emerald-300">
                      {sectionStats.get(activeSection.code)?.available ?? 0} tersedia
                    </span>
                    <span className="mx-1.5 text-white/25">/</span>
                    <span className="font-mono text-slate-400">
                      {sectionStats.get(activeSection.code)?.booked ?? 0} sudah dibooking
                    </span>
                  </p>
                </div>

                {/* Sibling Section Quick Pills */}
                {siblingSections.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {siblingSections.map((sib) => {
                      const isCurrent = sib.code === activeSection.code;
                      return (
                        <button
                          key={sib.code}
                          type="button"
                          onClick={() => setActiveSectionCode(sib.code)}
                          className={`rounded-full px-3 py-1 font-mono text-[11px] font-bold transition ${
                            isCurrent
                              ? 'bg-white text-[#0A0D14] shadow-sm'
                              : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] hover:text-white'
                          }`}
                        >
                          {sib.code}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Stage Orientation Banner */}
              <div className="mx-auto mt-4 flex max-w-md items-center justify-center rounded-full bg-white/[0.07] py-1.5 text-[10px] font-bold uppercase tracking-[0.26em] text-slate-200">
                ▲&nbsp;&nbsp;ARAH PANGGUNG / STAGE&nbsp;&nbsp;▲
              </div>

              {/* Individual Seats Grid */}
              <div
                className="mt-5 grid gap-2 sm:gap-2.5"
                style={{
                  gridTemplateColumns: `repeat(auto-fill, minmax(56px, 1fr))`,
                }}
                role="listbox"
                aria-label={`Daftar kursi blok ${activeSection.code}`}
              >
                {activeSection.seats.map((seatNumber) => {
                  const key = `${activeSection.tierId}::${seatNumber.toUpperCase()}`;
                  const isBooked = bookedSet.has(key);
                  const isHeld = !isBooked && heldSet.has(key);
                  const isUnavailable = isBooked || isHeld;
                  const isSelected =
                    selectedSeat?.tierId === activeSection.tierId &&
                    selectedSeat?.seatNumber === seatNumber;
                  const shortCode = seatNumber.split('-')[1] ?? seatNumber;

                  return (
                    <button
                      key={seatNumber}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={isUnavailable}
                      onClick={() => handleSeatClick(activeSection, seatNumber)}
                      title={
                        isBooked
                          ? `Kursi ${seatNumber} • Sudah dibooking`
                          : isHeld
                            ? `Kursi ${seatNumber} • Sedang dipesan pembeli lain (hold 10 menit)`
                            : isSelected
                              ? `Kursi ${seatNumber} • Dipilih (klik untuk batal)`
                              : `Kursi ${seatNumber} • Tersedia`
                      }
                      aria-label={
                        isBooked
                          ? `Kursi ${seatNumber} sudah dibooking`
                          : isHeld
                            ? `Kursi ${seatNumber} sedang menunggu pembayaran`
                            : isSelected
                              ? `Kursi ${seatNumber} dipilih`
                              : `Pilih kursi ${seatNumber}`
                      }
                      style={
                        !isUnavailable && !isSelected
                          ? {
                              backgroundColor: `${activeSection.color}30`,
                              borderColor: `${activeSection.color}B8`,
                            }
                          : undefined
                      }
                      className={`group relative flex h-12 flex-col items-center justify-center rounded-xl border font-mono text-xs transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white ${
                        isBooked
                          ? 'cursor-not-allowed border-white/[0.06] bg-[#141923] text-slate-600'
                          : isHeld
                            ? 'cursor-not-allowed border-amber-400/40 bg-amber-500/15 text-amber-300'
                            : isSelected
                              ? 'scale-[1.06] border-white bg-white font-extrabold text-[#0A0D14] shadow-[0_0_22px_rgba(255,255,255,0.55)]'
                              : 'font-bold text-white hover:-translate-y-0.5 hover:brightness-125'
                      }`}
                    >
                      <span className="leading-none">{shortCode}</span>
                      {isBooked ? (
                        <X className="mt-0.5 h-2.5 w-2.5 text-slate-600" aria-hidden="true" />
                      ) : isHeld ? (
                        <Clock className="mt-0.5 h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
                      ) : isSelected ? (
                        <Check className="mt-0.5 h-2.5 w-2.5 text-[#0D1017]" aria-hidden="true" />
                      ) : (
                        <span className="mt-0.5 text-[8px] font-medium tracking-wider text-white/70">
                          {activeSection.code}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Seat Status Legend */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-3.5 w-3.5 rounded-[2px] border"
                      style={{
                        backgroundColor: `${activeSection.color}40`,
                        borderColor: activeSection.color,
                      }}
                    />
                    Tersedia
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] border border-white/10 bg-[#141923] text-slate-500">
                      <X className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                    Sudah Dibooking
                  </span>
                  {totalStats.held > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-amber-300">
                      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] border border-amber-400/50 bg-amber-500/20">
                        <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                      </span>
                      Hold Bayar
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-white">
                    <span className="h-3.5 w-3.5 rounded-[2px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.6)]" />
                    Dipilih
                  </span>
                </div>
                {selectedSeat && (
                  <span className="font-mono text-xs font-bold text-white">
                    KURSI: {selectedSeat.seatNumber}
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* NestFest-Style Bottom PRICING Legend Bar (optional) */}
      {!hidePricingBar && (
        <div className="border-t border-white/[0.06] bg-[#121622] px-4 py-3.5 sm:px-5">
          <p className="mb-2.5 text-center text-[10px] font-bold uppercase tracking-[0.26em] text-slate-400">
            PRICING
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {layout.tierLegend.map((item) => {
              const isActive = selectedTierId === item.tierId;
              return (
                <button
                  key={item.tierId}
                  type="button"
                  onClick={() => handleTierLegendClick(item.tierId)}
                  className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left transition ${
                    isActive
                      ? 'bg-white/[0.1] ring-1 ring-white/30'
                      : 'bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  <span
                    className="h-6 w-2.5 shrink-0 rounded-full"
                    style={{
                      background: item.secondaryColor
                        ? `linear-gradient(180deg, ${item.color} 0%, ${item.secondaryColor} 100%)`
                        : item.color,
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-300">
                      {item.tierName}
                    </span>
                    <span className="block font-mono text-xs font-bold tabular-nums text-white">
                      {formatCurrency(item.price)}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400">
                    {item.remainingQuota}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
