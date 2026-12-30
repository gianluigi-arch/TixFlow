import type { EventItem, TicketTier } from '@/types/api';

export type VenueLayoutType =
  | 'GBK_OVAL'
  | 'JIS_HORSESHOE'
  | 'MADYA_OVAL'
  | 'SYMPHONY_HALL';

export interface StadiumSection {
  code: string;
  label: string;
  tierId: string;
  tierName: string;
  price: number;
  color: string;
  accentGlow: string;
  zoneType: 'VIP_FLOOR' | 'STANDING_PIT' | 'LOWER_BOWL' | 'UPPER_BOWL' | 'HALL_SEATED';
  seats: string[];
  svgPath: string;
  labelX: number;
  labelY: number;
  cols: number;
}

export interface StadiumTierLegend {
  tierId: string;
  tierName: string;
  price: number;
  color: string;
  secondaryColor?: string;
  totalSeats: number;
  remainingQuota: number;
}

export interface StadiumLayout {
  venueType: VenueLayoutType;
  venueName: string;
  viewBox: string;
  sections: StadiumSection[];
  tierLegend: StadiumTierLegend[];
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function polarPt(cx: number, cy: number, rx: number, ry: number, deg: number): [number, number] {
  const rad = toRad(deg);
  return [cx + rx * Math.cos(rad), cy + ry * Math.sin(rad)];
}

/**
 * Generates an annular elliptical wedge path sweeping between startDeg and endDeg.
 * In SVG screen coords (+y down): 0°=East, 90°=South, 180°=West, 270°/-90°=North.
 */
function describeEllipticalWedge(
  cx: number,
  cy: number,
  rxInner: number,
  ryInner: number,
  rxOuter: number,
  ryOuter: number,
  startDeg: number,
  endDeg: number,
): { d: string; labelX: number; labelY: number } {
  const minDeg = Math.min(startDeg, endDeg);
  const maxDeg = Math.max(startDeg, endDeg);
  const [ox1, oy1] = polarPt(cx, cy, rxOuter, ryOuter, minDeg);
  const [ox2, oy2] = polarPt(cx, cy, rxOuter, ryOuter, maxDeg);
  const [ix2, iy2] = polarPt(cx, cy, rxInner, ryInner, maxDeg);
  const [ix1, iy1] = polarPt(cx, cy, rxInner, ryInner, minDeg);
  const largeArc = maxDeg - minDeg > 180 ? 1 : 0;

  const d = [
    `M ${ox1.toFixed(1)} ${oy1.toFixed(1)}`,
    `A ${rxOuter} ${ryOuter} 0 ${largeArc} 1 ${ox2.toFixed(1)} ${oy2.toFixed(1)}`,
    `L ${ix2.toFixed(1)} ${iy2.toFixed(1)}`,
    `A ${rxInner} ${ryInner} 0 ${largeArc} 0 ${ix1.toFixed(1)} ${iy1.toFixed(1)}`,
    'Z',
  ].join(' ');

  const midDeg = (minDeg + maxDeg) / 2;
  const [labelX, labelY] = polarPt(
    cx,
    cy,
    (rxInner + rxOuter) / 2,
    (ryInner + ryOuter) / 2,
    midDeg,
  );

  return { d, labelX, labelY };
}

function roundedRectPath(x: number, y: number, w: number, h: number, r = 5): string {
  return [
    `M ${x + r} ${y}`,
    `L ${x + w - r} ${y}`,
    `Q ${x + w} ${y} ${x + w} ${y + r}`,
    `L ${x + w} ${y + h - r}`,
    `Q ${x + w} ${y + h} ${x + w - r} ${y + h}`,
    `L ${x + r} ${y + h}`,
    `Q ${x} ${y + h} ${x} ${y + h - r}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    'Z',
  ].join(' ');
}

/**
 * Deterministic seat distribution matching backend/prisma/seed.ts verbatim.
 */
function distributeSeats(sectionCodes: string[], totalQuota: number): Record<string, string[]> {
  const safeQuota = Math.max(0, totalQuota);
  const base = Math.floor(safeQuota / sectionCodes.length);
  const rem = safeQuota % sectionCodes.length;
  const result: Record<string, string[]> = {};

  for (let i = 0; i < sectionCodes.length; i++) {
    const code = sectionCodes[i];
    const count = base + (i < rem ? 1 : 0);
    const list: string[] = [];
    for (let n = 1; n <= count; n++) {
      list.push(`${code}-${String(n).padStart(2, '0')}`);
    }
    result[code] = list;
  }

  return result;
}

export function detectVenueLayout(event: EventItem): VenueLayoutType {
  const loc = event.location.toLowerCase();
  const title = event.title.toLowerCase();
  if (loc.includes('ice bsd')) {
    return 'SYMPHONY_HALL';
  }
  if (loc.includes('jakarta international stadium') || loc.includes('jis')) {
    return 'JIS_HORSESHOE';
  }
  if (loc.includes('stadion madya') || loc.includes('madya')) {
    return 'MADYA_OVAL';
  }
  if (loc.includes('gelora bung karno') || loc.includes('gbk')) {
    return 'GBK_OVAL';
  }
  return 'MADYA_OVAL';
}

function extractShortVenueName(location: string): string {
  const parts = location.split(',');
  return (parts[0] || location).trim().toUpperCase();
}

function assignTier(tiersDesc: TicketTier[], groupIndex: number): TicketTier {
  return tiersDesc[Math.min(groupIndex, tiersDesc.length - 1)];
}

function dedupeLegend(items: StadiumTierLegend[]): StadiumTierLegend[] {
  return items.filter(
    (item, index, arr) => arr.findIndex((other) => other.tierId === item.tierId) === index,
  );
}

export function buildStadiumLayout(event: EventItem): StadiumLayout {
  const venueType = detectVenueLayout(event);
  const venueName = extractShortVenueName(event.location);
  const tiersDesc = [...event.ticketTiers].sort((a, b) => b.price - a.price || a.id.localeCompare(b.id));

  if (tiersDesc.length === 0) {
    return {
      venueType,
      venueName,
      viewBox:
        venueType === 'SYMPHONY_HALL'
          ? '0 0 840 540'
          : venueType === 'JIS_HORSESHOE'
            ? '0 0 840 580'
            : '0 0 840 600',
      sections: [],
      tierLegend: [],
    };
  }

  const sections: StadiumSection[] = [];

  // ================= 1. GBK FULL 360° OVAL (12-Zona Concentric Rings) =================
  if (venueType === 'GBK_OVAL') {
    const vipTier = assignTier(tiersDesc, 0);
    const midTier = assignTier(tiersDesc, 1);
    const outerTier = assignTier(tiersDesc, 2);

    // VIP Floor Blocks (V1..V6) symmetrically surrounding the 360° Center Stage
    const vipCodes = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
    const vipSeatsMap = distributeSeats(vipCodes, vipTier.totalQuota);
    const vipGeom = [
      { code: 'V1', label: 'VIP North-West V1', x: 330, y: 198, w: 82, h: 42, color: '#EA580C' },
      { code: 'V2', label: 'VIP North-East V2', x: 428, y: 198, w: 82, h: 42, color: '#EA580C' },
      { code: 'V3', label: 'VIP West Wing V3', x: 292, y: 256, w: 76, h: 58, color: '#DC2626' },
      { code: 'V4', label: 'VIP East Wing V4', x: 472, y: 256, w: 76, h: 58, color: '#DC2626' },
      { code: 'V5', label: 'VIP South-West V5', x: 330, y: 330, w: 82, h: 42, color: '#B91C1C' },
      { code: 'V6', label: 'VIP South-East V6', x: 428, y: 330, w: 82, h: 42, color: '#B91C1C' },
    ];
    for (const g of vipGeom) {
      sections.push({
        code: g.code,
        label: g.label,
        tierId: vipTier.id,
        tierName: vipTier.name,
        price: vipTier.price,
        color: g.color,
        accentGlow: 'rgba(220,38,38,0.55)',
        zoneType: 'VIP_FLOOR',
        seats: vipSeatsMap[g.code] ?? [],
        svgPath: roundedRectPath(g.x, g.y, g.w, g.h, 5),
        labelX: g.x + g.w / 2,
        labelY: g.y + g.h / 2,
        cols: 5,
      });
    }

    // Lower 360° Bowl Ring (Z1..Z8) — 8 curved segments sweeping full 360°
    const innerCodes = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8'];
    const innerSeatsMap = distributeSeats(innerCodes, midTier.totalQuota);
    const innerPalette = [
      '#D49A48',
      '#5F8D7B',
      '#5F8D7B',
      '#C88A55',
      '#D49A48',
      '#5F8D7B',
      '#5F8D7B',
      '#C88A55',
    ];
    const innerStep = 360 / innerCodes.length; // 45°
    const innerGap = 2.4;

    innerCodes.forEach((code, idx) => {
      const startDeg = -90 + idx * innerStep + innerGap / 2;
      const endDeg = -90 + (idx + 1) * innerStep - innerGap / 2;
      const { d, labelX, labelY } = describeEllipticalWedge(
        420,
        285,
        196,
        130,
        254,
        174,
        startDeg,
        endDeg,
      );
      sections.push({
        code,
        label: `GBK Tier 1 Zona ${code}`,
        tierId: midTier.id,
        tierName: midTier.name,
        price: midTier.price,
        color: innerPalette[idx],
        accentGlow: 'rgba(212,154,72,0.5)',
        zoneType: 'LOWER_BOWL',
        seats: innerSeatsMap[code] ?? [],
        svgPath: d,
        labelX,
        labelY,
        cols: 5,
      });
    });

    // Upper 360° 12-Zona Ring (Z1A..Z12A) — 12 curved segments matching GBK's signature 12 zones
    const outerCodes = [
      'Z1A', 'Z2A', 'Z3A', 'Z4A', 'Z5A', 'Z6A',
      'Z7A', 'Z8A', 'Z9A', 'Z10A', 'Z11A', 'Z12A',
    ];
    const outerSeatsMap = distributeSeats(outerCodes, outerTier.totalQuota);
    const outerPalette = [
      '#60A5FA', '#38BDF8', '#4F7CF0', '#6366F1',
      '#4F7CF0', '#38BDF8', '#60A5FA', '#38BDF8',
      '#4F7CF0', '#6366F1', '#4F7CF0', '#38BDF8',
    ];
    const outerStep = 360 / outerCodes.length; // 30°
    const outerGap = 1.9;

    outerCodes.forEach((code, idx) => {
      const startDeg = -90 + idx * outerStep + outerGap / 2;
      const endDeg = -90 + (idx + 1) * outerStep - outerGap / 2;
      const { d, labelX, labelY } = describeEllipticalWedge(
        420,
        285,
        264,
        182,
        332,
        232,
        startDeg,
        endDeg,
      );
      sections.push({
        code,
        label: `GBK Upper Tribune ${code}`,
        tierId: outerTier.id,
        tierName: outerTier.name,
        price: outerTier.price,
        color: outerPalette[idx],
        accentGlow: 'rgba(96,165,250,0.5)',
        zoneType: 'UPPER_BOWL',
        seats: outerSeatsMap[code] ?? [],
        svgPath: d,
        labelX,
        labelY,
        cols: 5,
      });
    });

    return {
      venueType,
      venueName,
      viewBox: '0 0 840 600',
      sections,
      tierLegend: dedupeLegend([
        {
          tierId: vipTier.id,
          tierName: vipTier.name,
          price: vipTier.price,
          color: '#DC2626',
          secondaryColor: '#EA580C',
          totalSeats: vipTier.totalQuota,
          remainingQuota: vipTier.remainingQuota,
        },
        {
          tierId: midTier.id,
          tierName: midTier.name,
          price: midTier.price,
          color: '#5F8D7B',
          secondaryColor: '#D49A48',
          totalSeats: midTier.totalQuota,
          remainingQuota: midTier.remainingQuota,
        },
        {
          tierId: outerTier.id,
          tierName: outerTier.name,
          price: outerTier.price,
          color: '#60A5FA',
          secondaryColor: '#6366F1',
          totalSeats: outerTier.totalQuota,
          remainingQuota: outerTier.remainingQuota,
        },
      ]),
    };
  }

  // ================= 2. JIS FLAT-TOP HORSESHOE + FLARED WINGS =================
  if (venueType === 'JIS_HORSESHOE') {
    const vipTier = assignTier(tiersDesc, 0);
    const midTier = assignTier(tiersDesc, 1);
    const outerTier = assignTier(tiersDesc, 2);

    // VIP Blocks: Front flanking T-stage (VF1, VF2) + Center prime box behind FOH (VC1, VC2)
    const vipCodes = ['VF1', 'VF2', 'VC1', 'VC2'];
    const vipSeatsMap = distributeSeats(vipCodes, vipTier.totalQuota);
    const jisVipGeom = [
      { code: 'VF1', label: 'VIP Stage Front Left VF1', x: 280, y: 128, w: 116, h: 46, color: '#EA580C' },
      { code: 'VF2', label: 'VIP Stage Front Right VF2', x: 444, y: 128, w: 116, h: 46, color: '#EA580C' },
      { code: 'VC1', label: 'VIP Center Stand VC1', x: 324, y: 304, w: 91, h: 38, color: '#B91C1C' },
      { code: 'VC2', label: 'VIP Center Stand VC2', x: 425, y: 304, w: 91, h: 38, color: '#B91C1C' },
    ];
    for (const g of jisVipGeom) {
      sections.push({
        code: g.code,
        label: g.label,
        tierId: vipTier.id,
        tierName: vipTier.name,
        price: vipTier.price,
        color: g.color,
        accentGlow: 'rgba(220,38,38,0.6)',
        zoneType: 'VIP_FLOOR',
        seats: vipSeatsMap[g.code] ?? [],
        svgPath: roundedRectPath(g.x, g.y, g.w, g.h, 4),
        labelX: g.x + g.w / 2,
        labelY: g.y + g.h / 2,
        cols: 5,
      });
    }

    // Mid Tier: Festival Standing Pits (FL, FR) + Inner Steep U-Stand (T1W, T1SW, T1SE, T1E)
    const midCodes = ['FL', 'FR', 'T1W', 'T1SW', 'T1SE', 'T1E'];
    const midSeatsMap = distributeSeats(midCodes, midTier.totalQuota);

    sections.push({
      code: 'FL',
      label: 'Lantai Tengah Kiri (FL)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#5F8D7B',
      accentGlow: 'rgba(95,141,123,0.55)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.FL ?? [],
      svgPath: roundedRectPath(280, 184, 104, 80, 5),
      labelX: 332,
      labelY: 224,
      cols: 5,
    });
    sections.push({
      code: 'FR',
      label: 'Lantai Tengah Kanan (FR)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#5F8D7B',
      accentGlow: 'rgba(95,141,123,0.55)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.FR ?? [],
      svgPath: roundedRectPath(456, 184, 104, 80, 5),
      labelX: 508,
      labelY: 224,
      cols: 5,
    });

    // Steep left & right straight inner walls hugging the floor pit
    sections.push({
      code: 'T1W',
      label: 'Tier 1 West Stand (T1W)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#C88A55',
      accentGlow: 'rgba(200,138,85,0.5)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.T1W ?? [],
      svgPath: 'M 218 120 L 258 120 L 258 290 L 222 290 Z',
      labelX: 239,
      labelY: 205,
      cols: 5,
    });
    sections.push({
      code: 'T1E',
      label: 'Tier 1 East Stand (T1E)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#C88A55',
      accentGlow: 'rgba(200,138,85,0.5)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.T1E ?? [],
      svgPath: 'M 582 120 L 622 120 L 618 290 L 582 290 Z',
      labelX: 601,
      labelY: 205,
      cols: 5,
    });

    const t1sw = describeEllipticalWedge(420, 188, 178, 162, 224, 198, 92, 130);
    sections.push({
      code: 'T1SW',
      label: 'Tier 1 South-West (T1SW)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#D49A48',
      accentGlow: 'rgba(212,154,72,0.5)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.T1SW ?? [],
      svgPath: t1sw.d,
      labelX: t1sw.labelX,
      labelY: t1sw.labelY,
      cols: 5,
    });

    const t1se = describeEllipticalWedge(420, 188, 178, 162, 224, 198, 50, 88);
    sections.push({
      code: 'T1SE',
      label: 'Tier 1 South-East (T1SE)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#D49A48',
      accentGlow: 'rgba(212,154,72,0.5)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.T1SE ?? [],
      svgPath: t1se.d,
      labelX: t1se.labelX,
      labelY: t1se.labelY,
      cols: 5,
    });

    // Outer Tier: Middle U-Bowl (T2*) + Deep Outer U-Bowl (T3*) + Iconic Flared Side Wings (W1, W2)
    const outerCodes = ['W1', 'T2W', 'T2SW', 'T2SE', 'T2E', 'T3W', 'T3SW', 'T3SE', 'T3E', 'W2'];
    const outerSeatsMap = distributeSeats(outerCodes, outerTier.totalQuota);

    // Flared Side Wings (trapezoid wings sticking out top-left & top-right like JIS CAT 7A / 7B)
    sections.push({
      code: 'W1',
      label: 'JIS West Wing (W1 • Restricted)',
      tierId: outerTier.id,
      tierName: outerTier.name,
      price: outerTier.price,
      color: '#4F46E5',
      accentGlow: 'rgba(99,102,241,0.5)',
      zoneType: 'UPPER_BOWL',
      seats: outerSeatsMap.W1 ?? [],
      svgPath: 'M 42 134 L 110 116 L 116 226 L 62 242 Z',
      labelX: 84,
      labelY: 180,
      cols: 5,
    });

    const t2Defs: Array<{ code: string; label: string; low: number; high: number; color: string }> = [
      { code: 'T2W', label: 'Tier 2 West (T2W)', low: 143, high: 195, color: '#38BDF8' },
      { code: 'T2SW', label: 'Tier 2 South-West (T2SW)', low: 91, high: 141, color: '#60A5FA' },
      { code: 'T2SE', label: 'Tier 2 South-East (T2SE)', low: 39, high: 89, color: '#60A5FA' },
      { code: 'T2E', label: 'Tier 2 East (T2E)', low: -15, high: 37, color: '#38BDF8' },
    ];
    for (const seg of t2Defs) {
      const { d, labelX, labelY } = describeEllipticalWedge(
        420,
        188,
        248,
        208,
        298,
        252,
        seg.low,
        seg.high,
      );
      sections.push({
        code: seg.code,
        label: seg.label,
        tierId: outerTier.id,
        tierName: outerTier.name,
        price: outerTier.price,
        color: seg.color,
        accentGlow: 'rgba(96,165,250,0.5)',
        zoneType: 'UPPER_BOWL',
        seats: outerSeatsMap[seg.code] ?? [],
        svgPath: d,
        labelX,
        labelY,
        cols: 5,
      });
    }

    const t3Defs: Array<{ code: string; label: string; low: number; high: number; color: string }> = [
      { code: 'T3W', label: 'Tier 3 West (T3W)', low: 130, high: 168, color: '#6366F1' },
      { code: 'T3SW', label: 'Tier 3 South-West (T3SW)', low: 91, high: 128, color: '#4F7CF0' },
      { code: 'T3SE', label: 'Tier 3 South-East (T3SE)', low: 52, high: 89, color: '#4F7CF0' },
      { code: 'T3E', label: 'Tier 3 East (T3E)', low: 12, high: 50, color: '#6366F1' },
    ];
    for (const seg of t3Defs) {
      const { d, labelX, labelY } = describeEllipticalWedge(
        420,
        188,
        308,
        262,
        358,
        310,
        seg.low,
        seg.high,
      );
      sections.push({
        code: seg.code,
        label: seg.label,
        tierId: outerTier.id,
        tierName: outerTier.name,
        price: outerTier.price,
        color: seg.color,
        accentGlow: 'rgba(99,102,241,0.5)',
        zoneType: 'UPPER_BOWL',
        seats: outerSeatsMap[seg.code] ?? [],
        svgPath: d,
        labelX,
        labelY,
        cols: 5,
      });
    }

    sections.push({
      code: 'W2',
      label: 'JIS East Wing (W2 • Restricted)',
      tierId: outerTier.id,
      tierName: outerTier.name,
      price: outerTier.price,
      color: '#4F46E5',
      accentGlow: 'rgba(99,102,241,0.5)',
      zoneType: 'UPPER_BOWL',
      seats: outerSeatsMap.W2 ?? [],
      svgPath: 'M 730 116 L 798 134 L 778 242 L 724 226 Z',
      labelX: 756,
      labelY: 180,
      cols: 5,
    });

    return {
      venueType,
      venueName,
      viewBox: '0 0 840 580',
      sections,
      tierLegend: dedupeLegend([
        {
          tierId: vipTier.id,
          tierName: vipTier.name,
          price: vipTier.price,
          color: '#DC2626',
          secondaryColor: '#EA580C',
          totalSeats: vipTier.totalQuota,
          remainingQuota: vipTier.remainingQuota,
        },
        {
          tierId: midTier.id,
          tierName: midTier.name,
          price: midTier.price,
          color: '#5F8D7B',
          secondaryColor: '#D49A48',
          totalSeats: midTier.totalQuota,
          remainingQuota: midTier.remainingQuota,
        },
        {
          tierId: outerTier.id,
          tierName: outerTier.name,
          price: outerTier.price,
          color: '#60A5FA',
          secondaryColor: '#4F46E5',
          totalSeats: outerTier.totalQuota,
          remainingQuota: outerTier.remainingQuota,
        },
      ]),
    };
  }

  // ================= 3. MADYA GBK OVAL (End-Stage T-Runway) =================
  if (venueType === 'MADYA_OVAL') {
    const vipTier = assignTier(tiersDesc, 0);
    const midTier = assignTier(tiersDesc, 1);
    const outerTier = assignTier(tiersDesc, 2);

    const vipCodes = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'];
    const vipSeatsMap = distributeSeats(vipCodes, vipTier.totalQuota);
    const vipGeom = [
      { code: 'A1', label: 'VIP Front Left A1', x: 268, y: 152, w: 62, h: 46, color: '#EA580C' },
      { code: 'A2', label: 'VIP Stage Left A2', x: 336, y: 152, w: 64, h: 46, color: '#DC2626' },
      { code: 'A3', label: 'VIP Stage Right A3', x: 440, y: 152, w: 64, h: 46, color: '#DC2626' },
      { code: 'A4', label: 'VIP Front Right A4', x: 510, y: 152, w: 62, h: 46, color: '#EA580C' },
      { code: 'A5', label: 'VIP Runway Left A5', x: 288, y: 205, w: 112, h: 44, color: '#B91C1C' },
      { code: 'A6', label: 'VIP Runway Right A6', x: 440, y: 205, w: 112, h: 44, color: '#B91C1C' },
    ];
    for (const g of vipGeom) {
      sections.push({
        code: g.code,
        label: g.label,
        tierId: vipTier.id,
        tierName: vipTier.name,
        price: vipTier.price,
        color: g.color,
        accentGlow: 'rgba(220,38,38,0.55)',
        zoneType: 'VIP_FLOOR',
        seats: vipSeatsMap[g.code] ?? [],
        svgPath: roundedRectPath(g.x, g.y, g.w, g.h, 5),
        labelX: g.x + g.w / 2,
        labelY: g.y + g.h / 2,
        cols: 5,
      });
    }

    const midCodes = ['SL', 'SR', 'E1A', 'E1B', 'E1C', 'E1D', 'E1E', 'E1F'];
    const midSeatsMap = distributeSeats(midCodes, midTier.totalQuota);
    sections.push({
      code: 'SL',
      label: 'Lantai Tengah Kiri (SL)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#5F8D7B',
      accentGlow: 'rgba(95,141,123,0.55)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.SL ?? [],
      svgPath: roundedRectPath(306, 266, 94, 72, 6),
      labelX: 353,
      labelY: 302,
      cols: 6,
    });
    sections.push({
      code: 'SR',
      label: 'Lantai Tengah Kanan (SR)',
      tierId: midTier.id,
      tierName: midTier.name,
      price: midTier.price,
      color: '#5F8D7B',
      accentGlow: 'rgba(95,141,123,0.55)',
      zoneType: 'LOWER_BOWL',
      seats: midSeatsMap.SR ?? [],
      svgPath: roundedRectPath(440, 266, 94, 72, 6),
      labelX: 487,
      labelY: 302,
      cols: 6,
    });

    const e1Codes = ['E1A', 'E1B', 'E1C', 'E1D', 'E1E', 'E1F'];
    const e1Palette = ['#C88A55', '#D49A48', '#C88A55', '#D49A48', '#C88A55', '#D49A48'];
    const e1Start = 160;
    const e1End = 20;
    const e1Step = (e1Start - e1End) / e1Codes.length;
    const e1Gap = 1.6;
    e1Codes.forEach((code, idx) => {
      const segHigh = e1Start - idx * e1Step - e1Gap / 2;
      const segLow = e1Start - (idx + 1) * e1Step + e1Gap / 2;
      const { d, labelX, labelY } = describeEllipticalWedge(
        420,
        265,
        192,
        140,
        248,
        182,
        segLow,
        segHigh,
      );
      sections.push({
        code,
        label: `Lower Bowl ${code}`,
        tierId: midTier.id,
        tierName: midTier.name,
        price: midTier.price,
        color: e1Palette[idx],
        accentGlow: 'rgba(212,154,72,0.5)',
        zoneType: 'LOWER_BOWL',
        seats: midSeatsMap[code] ?? [],
        svgPath: d,
        labelX,
        labelY,
        cols: 6,
      });
    });

    const outerCodes = ['S2B', 'S2A', 'E2A', 'E2B', 'E2C', 'E2D', 'E2E', 'E2F', 'N2A', 'N2B'];
    const outerSeatsMap = distributeSeats(outerCodes, outerTier.totalQuota);
    const outerPalette = [
      '#6366F1', '#6366F1', '#4F7CF0', '#38BDF8', '#60A5FA',
      '#60A5FA', '#38BDF8', '#4F7CF0', '#6366F1', '#6366F1',
    ];
    const outerStart = 190;
    const outerEnd = -10;
    const outerStep = (outerStart - outerEnd) / outerCodes.length;
    const outerGap = 1.6;
    outerCodes.forEach((code, idx) => {
      const segHigh = outerStart - idx * outerStep - outerGap / 2;
      const segLow = outerStart - (idx + 1) * outerStep + outerGap / 2;
      const { d, labelX, labelY } = describeEllipticalWedge(
        420,
        265,
        258,
        192,
        330,
        248,
        segLow,
        segHigh,
      );
      sections.push({
        code,
        label: `Upper Tribune ${code}`,
        tierId: outerTier.id,
        tierName: outerTier.name,
        price: outerTier.price,
        color: outerPalette[idx],
        accentGlow: 'rgba(96,165,250,0.5)',
        zoneType: 'UPPER_BOWL',
        seats: outerSeatsMap[code] ?? [],
        svgPath: d,
        labelX,
        labelY,
        cols: 6,
      });
    });

    return {
      venueType,
      venueName,
      viewBox: '0 0 840 600',
      sections,
      tierLegend: dedupeLegend([
        {
          tierId: vipTier.id,
          tierName: vipTier.name,
          price: vipTier.price,
          color: '#DC2626',
          secondaryColor: '#EA580C',
          totalSeats: vipTier.totalQuota,
          remainingQuota: vipTier.remainingQuota,
        },
        {
          tierId: midTier.id,
          tierName: midTier.name,
          price: midTier.price,
          color: '#5F8D7B',
          secondaryColor: '#D49A48',
          totalSeats: midTier.totalQuota,
          remainingQuota: midTier.remainingQuota,
        },
        {
          tierId: outerTier.id,
          tierName: outerTier.name,
          price: outerTier.price,
          color: '#60A5FA',
          secondaryColor: '#6366F1',
          totalSeats: outerTier.totalQuota,
          remainingQuota: outerTier.remainingQuota,
        },
      ]),
    };
  }

  // ================= 4. SYMPHONY HALL (ICE BSD — Indoor Arena Seated) =================
  const vipTier = assignTier(tiersDesc, 0);
  const goldTier = assignTier(tiersDesc, 1);
  const silverTier = assignTier(tiersDesc, 2);

  const vipCodes = ['F1', 'F2'];
  const vipSeatsMap = distributeSeats(vipCodes, vipTier.totalQuota);
  for (const b of [
    { code: 'F1', label: 'Anthology Front Left F1', x: 205, y: 164, w: 200, h: 62, color: '#DC2626' },
    { code: 'F2', label: 'Anthology Front Right F2', x: 435, y: 164, w: 200, h: 62, color: '#B91C1C' },
  ]) {
    sections.push({
      code: b.code,
      label: b.label,
      tierId: vipTier.id,
      tierName: vipTier.name,
      price: vipTier.price,
      color: b.color,
      accentGlow: 'rgba(220,38,38,0.55)',
      zoneType: 'VIP_FLOOR',
      seats: vipSeatsMap[b.code] ?? [],
      svgPath: roundedRectPath(b.x, b.y, b.w, b.h, 6),
      labelX: b.x + b.w / 2,
      labelY: b.y + b.h / 2,
      cols: 5,
    });
  }

  const goldCodes = ['G1', 'G2', 'G3'];
  const goldSeatsMap = distributeSeats(goldCodes, goldTier.totalQuota);
  for (const b of [
    { code: 'G1', label: 'Gold Seated Left G1', x: 140, y: 252, w: 165, h: 78, color: '#C88A55' },
    { code: 'G2', label: 'Gold Seated Center G2', x: 325, y: 252, w: 190, h: 78, color: '#D49A48' },
    { code: 'G3', label: 'Gold Seated Right G3', x: 535, y: 252, w: 165, h: 78, color: '#C88A55' },
  ]) {
    sections.push({
      code: b.code,
      label: b.label,
      tierId: goldTier.id,
      tierName: goldTier.name,
      price: goldTier.price,
      color: b.color,
      accentGlow: 'rgba(212,154,72,0.5)',
      zoneType: 'HALL_SEATED',
      seats: goldSeatsMap[b.code] ?? [],
      svgPath: roundedRectPath(b.x, b.y, b.w, b.h, 6),
      labelX: b.x + b.w / 2,
      labelY: b.y + b.h / 2,
      cols: 6,
    });
  }

  const silverCodes = ['S1', 'S2', 'S3', 'S4'];
  const silverSeatsMap = distributeSeats(silverCodes, silverTier.totalQuota);
  for (const b of [
    { code: 'S1', label: 'Silver Seated S1', x: 105, y: 360, w: 145, h: 88, color: '#6366F1' },
    { code: 'S2', label: 'Silver Seated S2', x: 266, y: 360, w: 146, h: 88, color: '#60A5FA' },
    { code: 'S3', label: 'Silver Seated S3', x: 428, y: 360, w: 146, h: 88, color: '#60A5FA' },
    { code: 'S4', label: 'Silver Seated S4', x: 590, y: 360, w: 145, h: 88, color: '#6366F1' },
  ]) {
    sections.push({
      code: b.code,
      label: b.label,
      tierId: silverTier.id,
      tierName: silverTier.name,
      price: silverTier.price,
      color: b.color,
      accentGlow: 'rgba(96,165,250,0.5)',
      zoneType: 'UPPER_BOWL',
      seats: silverSeatsMap[b.code] ?? [],
      svgPath: roundedRectPath(b.x, b.y, b.w, b.h, 6),
      labelX: b.x + b.w / 2,
      labelY: b.y + b.h / 2,
      cols: 6,
    });
  }

  return {
    venueType,
    venueName,
    viewBox: '0 0 840 540',
    sections,
    tierLegend: dedupeLegend([
      {
        tierId: vipTier.id,
        tierName: vipTier.name,
        price: vipTier.price,
        color: '#DC2626',
        totalSeats: vipTier.totalQuota,
        remainingQuota: vipTier.remainingQuota,
      },
      {
        tierId: goldTier.id,
        tierName: goldTier.name,
        price: goldTier.price,
        color: '#D49A48',
        totalSeats: goldTier.totalQuota,
        remainingQuota: goldTier.remainingQuota,
      },
      {
        tierId: silverTier.id,
        tierName: silverTier.name,
        price: silverTier.price,
        color: '#60A5FA',
        secondaryColor: '#6366F1',
        totalSeats: silverTier.totalQuota,
        remainingQuota: silverTier.remainingQuota,
      },
    ]),
  };
}
