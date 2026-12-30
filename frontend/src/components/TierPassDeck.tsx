'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Armchair, Ticket } from 'lucide-react';
import type { SelectedSeatInfo } from '@/components/StadiumSeatingMap';
import { ConcertScope, getTierAccessLabel } from '@/lib/eventVisuals';
import { formatCurrency } from '@/lib/format';
import type { TicketTier } from '@/types/api';

interface TierPassDeckProps {
  tiers: TicketTier[];
  selectedIndex: number;
  scope: ConcertScope;
  isWorldTour: boolean;
  selectedSeat: SelectedSeatInfo | null;
  onSelectTier: (tierId: string) => void;
}

const TIER_GRADIENTS = [
  'from-violet-600 via-indigo-500 to-blue-500',
  'from-emerald-600 via-teal-500 to-cyan-500',
  'from-rose-600 via-orange-500 to-amber-500',
] as const;

function getTierCardGradient(index: number, total: number): string {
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

export function TierPassDeck({
  tiers,
  selectedIndex,
  scope,
  isWorldTour,
  selectedSeat,
  onSelectTier,
}: TierPassDeckProps) {
  const prefersReducedMotion = useReducedMotion();
  const prevIndexRef = useRef(selectedIndex);
  const [shuffle, setShuffle] = useState<{
    outgoingIndex: number | null;
    direction: 1 | -1;
    tick: number;
  }>({
    outgoingIndex: null,
    direction: 1,
    tick: 0,
  });

  useEffect(() => {
    const prev = prevIndexRef.current;
    if (prev !== selectedIndex) {
      const direction: 1 | -1 = selectedIndex > prev ? 1 : -1;
      setShuffle((s) => ({
        outgoingIndex: prev,
        direction,
        tick: s.tick + 1,
      }));
      prevIndexRef.current = selectedIndex;
    }
  }, [selectedIndex]);

  if (tiers.length === 0) {
    return (
      <div className="keep-dark flex h-[200px] w-full flex-col items-center justify-center rounded-[22px] bg-gradient-to-br from-slate-700 to-slate-900 p-5 text-center text-white">
        <Ticket className="h-6 w-6 text-white/60" aria-hidden="true" />
        <p className="mt-2 font-display text-xl font-bold uppercase tracking-wide">
          Belum Ada Kategori
        </p>
      </div>
    );
  }

  return (
    <div className="relative mx-auto h-[222px] w-full overflow-hidden rounded-[22px] px-4 py-2">
      {tiers.map((tier, idx) => {
        const isActive = idx === selectedIndex;
        const isOutgoing =
          shuffle.outgoingIndex === idx && shuffle.outgoingIndex !== selectedIndex;
        const offset = idx - selectedIndex;
        const absOffset = Math.abs(offset);
        const clampedOffset = Math.max(-2, Math.min(2, offset));
        const pct = calcRemainingPct(tier.remainingQuota, tier.totalQuota);
        const gradient = getTierCardGradient(idx, tiers.length);

        const restX = isActive ? 0 : clampedOffset * (absOffset >= 2 ? 8 : 9);
        const restY = isActive ? 0 : absOffset * 2;
        const restRotate = isActive ? 0 : clampedOffset * 2.2;
        const restScale = isActive ? 1 : Math.max(0.88, 1 - absOffset * 0.045);
        const restZ = isActive ? 30 : 20 - absOffset;
        const restOpacity = absOffset > 2 ? 0 : isActive ? 1 : 0.96;

        const animateTarget =
          !prefersReducedMotion && isOutgoing
            ? {
                x: [0, -shuffle.direction * 44, restX],
                y: [0, 0, restY],
                rotate: [0, -shuffle.direction * 4.5, restRotate],
                scale: [1, 0.94, restScale],
                zIndex: [35, 35, restZ],
                opacity: [1, 1, restOpacity],
              }
            : {
                x: restX,
                y: restY,
                rotate: restRotate,
                scale: restScale,
                zIndex: restZ,
                opacity: restOpacity,
              };

        const transition = prefersReducedMotion
          ? { duration: 0.01 }
          : isOutgoing
            ? {
                duration: 0.44,
                times: [0, 0.42, 1],
                ease: [0.22, 1, 0.36, 1] as const,
              }
            : {
                duration: 0.38,
                ease: [0.22, 1, 0.36, 1] as const,
              };

        const accessText = isWorldTour
          ? selectedSeat && selectedSeat.tierId === tier.id
            ? `${selectedSeat.seatNumber} (${selectedSeat.sectionCode})`
            : 'Belum dipilih'
          : getTierAccessLabel(scope, tier);

        return (
          <motion.div
            key={tier.id}
            initial={false}
            animate={animateTarget}
            transition={transition}
            onClick={() => {
              if (!isActive) onSelectTier(tier.id);
            }}
            role={isActive ? undefined : 'button'}
            tabIndex={isActive ? undefined : 0}
            aria-label={isActive ? undefined : `Pilih kategori ${tier.name}`}
            onKeyDown={(e) => {
              if (!isActive && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onSelectTier(tier.id);
              }
            }}
            style={{ transformOrigin: 'center center' }}
            className={`keep-dark absolute inset-x-4 top-2 overflow-hidden rounded-[22px] bg-gradient-to-br p-5 text-white shadow-[0_18px_38px_rgba(15,23,42,0.30)] will-change-transform ${gradient} ${
              isActive ? 'cursor-default' : 'cursor-pointer hover:brightness-105'
            }`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/20 blur-2xl"
            />
            <div className="relative flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/90">
                <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                {isActive ? 'Tiket Terpilih' : 'Kategori Tiket'}
              </span>
              <span className="rounded-full bg-black/25 px-2.5 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-sm">
                {tier.remainingQuota}/{tier.totalQuota}
              </span>
            </div>

            <p className="relative mt-4 truncate font-display text-2xl font-bold uppercase tracking-wide text-white">
              {tier.name}
            </p>
            <p className="relative mt-0.5 font-mono text-lg font-extrabold tabular-nums text-white/95">
              {formatCurrency(tier.price)}
            </p>

            <div className="relative mt-4 flex items-center justify-between rounded-xl bg-black/25 px-3 py-2 text-[11px] backdrop-blur-sm">
              <span className="inline-flex items-center gap-1.5 font-medium text-white/85">
                <Armchair className="h-3.5 w-3.5" aria-hidden="true" />
                {isWorldTour ? 'Kursi' : 'Akses'}
              </span>
              <span className="font-mono font-bold text-white">{accessText}</span>
            </div>

            <div className="relative mt-3 flex items-center justify-between text-[10px] font-medium text-white/85">
              <span>Sisa kuota kategori</span>
              <span className="font-mono font-bold">{pct}%</span>
            </div>
            <div className="relative mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/25">
              <div
                className="h-full rounded-full bg-white transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
