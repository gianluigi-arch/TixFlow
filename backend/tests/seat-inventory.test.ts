import { describe, expect, it } from 'vitest';
import { inventoryForTier, requiresSeat, validateSeat } from '../src/utils/seatInventory';
import { buildStadiumLayout } from '../../frontend/src/lib/stadiumLayouts';
import { getEventVisuals } from '../../frontend/src/lib/eventVisuals';
import type { EventItem } from '../../frontend/src/types/api';
const tiers = [0, 1, 2].map((i) => ({ id: `tier-${i}`, eventId: 'event', name: 'Tier', price: 300 - i * 100, totalQuota: 25 + i, remainingQuota: 25 + i }));
const event = { id: 'event', title: 'BTS', location: 'GBK', ticketTiers: tiers } as EventItem;
describe('Authoritative seat validation and UI compatibility', () => {
  it.each(['GBK', 'JIS', 'Madya', 'ICE BSD', 'Unknown venue'])('matches every rendered seat for %s', (location) => {
    for (const count of [1, 2, 3]) {
      const input = { ...event, location, ticketTiers: tiers.slice(0, count) };
      const layout = buildStadiumLayout(input);
      for (const tier of input.ticketTiers) {
        expect(inventoryForTier(input, tier.id).sort()).toEqual(layout.sections.filter(s => s.tierId === tier.id).flatMap(s => s.seats).sort());
      }
    }
  });
  it.each(['BTS', 'MCR', 'A7X', 'Oasis', 'Coldplay', 'BLACKPINK', 'Linkin Park', 'Green Day', 'Bruno Mars', 'John Mayer', 'Tulus', 'Pestapora', 'New World Tour', 'Local event'])('matches seating mode of %s', (title) => {
    expect(requiresSeat(title)).toBe(getEventVisuals(title).scope === 'WORLD_TOUR');
  });
  it('rejects missing, invented, out-of-range, wrong-tier seats and multi-ticket seats', () => {
    for (const seat of [null, 'FAKE-01', 'V1-999', 'Z1-01']) expect(() => validateSeat(event, 'tier-0', seat, 1)).toThrow();
    expect(() => validateSeat(event, 'tier-0', 'V1-01', 2)).toThrow();
    expect(() => validateSeat(event, 'tier-0', 'V1-01', 1)).not.toThrow();
  });
  it('preserves general admission quantities but rejects seat injection', () => {
    const local = { ...event, title: 'Tulus' };
    expect(() => validateSeat(local, 'tier-0', null, 4)).not.toThrow();
    expect(() => validateSeat(local, 'tier-0', 'V1-01', 1)).toThrow();
  });
});
