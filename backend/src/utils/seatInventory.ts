import { AppError } from './appError';
const GBK_SECTION_CODES: string[][] = [
  ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'],
  ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8'],
  ['Z1A', 'Z2A', 'Z3A', 'Z4A', 'Z5A', 'Z6A', 'Z7A', 'Z8A', 'Z9A', 'Z10A', 'Z11A', 'Z12A'],
];

const JIS_SECTION_CODES: string[][] = [
  ['VF1', 'VF2', 'VC1', 'VC2'],
  ['FL', 'FR', 'T1W', 'T1SW', 'T1SE', 'T1E'],
  ['W1', 'T2W', 'T2SW', 'T2SE', 'T2E', 'T3W', 'T3SW', 'T3SE', 'T3E', 'W2'],
];

const MADYA_SECTION_CODES: string[][] = [
  ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'],
  ['SL', 'SR', 'E1A', 'E1B', 'E1C', 'E1D', 'E1E', 'E1F'],
  ['S2B', 'S2A', 'E2A', 'E2B', 'E2C', 'E2D', 'E2E', 'E2F', 'N2A', 'N2B'],
];

const SYMPHONY_SECTION_CODES: string[][] = [
  ['F1', 'F2'],
  ['G1', 'G2', 'G3'],
  ['S1', 'S2', 'S3', 'S4'],
];

function getSectionGroupsForConcert(title: string, location: string): string[][] {
  const loc = location.toLowerCase();
  const t = title.toLowerCase();
  if (loc.includes('ice bsd')) {
    return SYMPHONY_SECTION_CODES;
  }
  if (loc.includes('jakarta international stadium') || loc.includes('jis')) {
    return JIS_SECTION_CODES;
  }
  if (loc.includes('stadion madya') || loc.includes('madya')) {
    return MADYA_SECTION_CODES;
  }
  if (loc.includes('gelora bung karno') || loc.includes('gbk')) {
    return GBK_SECTION_CODES;
  }
  return MADYA_SECTION_CODES;
}

function generateSeatsForTier(sectionCodes: string[], totalQuota: number): string[] {
  const base = Math.floor(totalQuota / sectionCodes.length);
  const rem = totalQuota % sectionCodes.length;
  const seats: string[] = [];

  for (let i = 0; i < sectionCodes.length; i++) {
    const code = sectionCodes[i];
    const count = base + (i < rem ? 1 : 0);
    for (let n = 1; n <= count; n++) {
      seats.push(`${code}-${String(n).padStart(2, '0')}`);
    }
  }

  return seats;
}

export function requiresSeat(title: string): boolean {
  const n = title.toLowerCase();
  if (n.includes('bts') || n.includes('bangtan')) return true;
  if (n.includes('my chemical romance') || n.includes('mcr') || n.includes('black parade')) return true;
  if (n.includes('avenged sevenfold') || n.includes('a7x') || n.includes('deathbat')) return true;
  if (n.includes('oasis') || n.includes('gallagher') || n.includes('wonderwall')) return true;
  if (n.includes('tulus')) return false;
  if (n.includes('padi')) return false;
  if (n.includes('iwan fals')) return false;
  if (n.includes('denny caknan') || n.includes('happy asmara')) return false;
  if (n.includes('bali sunset') || /\bbali\b/.test(n)) return false;
  if (n.includes('jogja') || n.includes('yogyakarta') || n.includes('indie')) return false;
  if (n.includes('sampoerna fest') || n.includes('sampoerna')) return false;
  if (n.includes('pestapora')) return false;
  if (n.includes('synchronize')) return false;
  if (n.includes('we the fest') || n.includes('wtf')) return false;
  if (n.includes('soundrenaline')) return false;
  if (n.includes('prambanan')) return false;
  if (n.includes('bandung soundwave') || n.includes('soundwave')) return false;
  if (n.includes('surabaya loud')) return false;
  if (n.includes('coldplay') || n.includes('spheres')) return true;
  if (n.includes('linkin park') || n.includes('from zero')) return true;
  if (n.includes('blackpink') || n.includes('born pink')) return true;
  if (n.includes('green day') || n.includes('saviors')) return true;
  if (n.includes('bruno mars') || n.includes('24k magic')) return true;
  if (n.includes('john mayer') || n.includes('continuum')) return true;
  if (n.includes('sheila on 7') || n.includes('sheila')) return false;
  if (n.includes('dewa 19') || n.includes('dewa19')) return false;
  if (n.includes('noah') || n.includes('peterpan')) return false;
  if (n.includes('slank')) return false;
  if (n.includes('raisa')) return false;
  if (n.includes('afgan')) return false;
  if (n.includes('jkt48')) return false;
  if (n.includes('kahitna')) return false;
  if (n.includes('gigi') || n.includes('armand maulana')) return false;
  return ['world tour', 'stadium tour', 'global tour'].some((term) => n.includes(term));
}

export interface SeatingEvent {
  title: string; location: string;
  ticketTiers: { id: string; price: number; totalQuota: number }[];
}
export function inventoryForTier(event: SeatingEvent, tierId: string): string[] {
  if (!requiresSeat(event.title)) return [];
  const tiers = [...event.ticketTiers].sort((a, b) => b.price - a.price || a.id.localeCompare(b.id));
  const groups = getSectionGroupsForConcert(event.title, event.location);
  return groups.flatMap((codes, index) => {
    const tier = tiers[Math.min(index, tiers.length - 1)];
    return tier?.id === tierId ? generateSeatsForTier(codes, tier.totalQuota) : [];
  });
}
export function validateSeat(event: SeatingEvent, tierId: string, seat: string | null, quantity: number): void {
  if (!requiresSeat(event.title)) {
    if (seat) throw new AppError(400, 'Tier ini tidak menggunakan nomor kursi.');
    return;
  }
  if (!seat) throw new AppError(400, 'Pilih kursi untuk konser dengan tempat duduk.');
  if (quantity !== 1) throw new AppError(400, 'Satu kursi hanya dapat dipesan untuk satu tiket.');
  if (!inventoryForTier(event, tierId).includes(seat)) {
    throw new AppError(400, 'Kursi tidak tersedia dalam inventaris tier ini.');
  }
}
