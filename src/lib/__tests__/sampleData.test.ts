import { describe, expect, it } from 'vitest';
import {
  createDefaultScoreTiers,
  matchTierIdForScore,
  reconcileDefaultScoreTiers,
} from '../sampleData';
import type { TierRow } from '../../types';

function makeScoreTiers(listId = 'list-1'): TierRow[] {
  return createDefaultScoreTiers(listId).map((t, i) => ({ ...t, id: `tier-${i}` }));
}

describe('matchTierIdForScore', () => {
  const tiers = makeScoreTiers();

  it('returns null for unrated (0) or negative scores', () => {
    expect(matchTierIdForScore(0, tiers)).toBeNull();
    expect(matchTierIdForScore(-1, tiers)).toBeNull();
  });

  it('maps each score 1-10 to the expected default tier', () => {
    expect(matchTierIdForScore(10, tiers)).toBe('tier-0'); // S
    expect(matchTierIdForScore(9, tiers)).toBe('tier-1'); // A
    expect(matchTierIdForScore(8, tiers)).toBe('tier-2'); // B
    expect(matchTierIdForScore(7, tiers)).toBe('tier-3'); // C
    expect(matchTierIdForScore(6, tiers)).toBe('tier-4'); // D
    expect(matchTierIdForScore(5, tiers)).toBe('tier-5'); // E
    expect(matchTierIdForScore(4, tiers)).toBe('tier-6'); // F (1-4)
    expect(matchTierIdForScore(1, tiers)).toBe('tier-6'); // F (1-4)
  });

  it('ignores tiers without score bounds and returns null if none match', () => {
    const manualOnly: TierRow[] = [
      { id: 'm1', list_id: 'l1', label: 'S', color: '#fff', position: 0, score_min: null, score_max: null },
    ];
    expect(matchTierIdForScore(10, manualOnly)).toBeNull();
    expect(matchTierIdForScore(11, tiers)).toBeNull();
  });
});

describe('reconcileDefaultScoreTiers', () => {
  it('restores missing default score tiers while preserving custom labels/colors and trailing custom tiers', () => {
    const existing: TierRow[] = [
      { id: 'keep-s', list_id: 'l1', label: 'Peak', color: '#111111', position: 4, score_min: 10, score_max: 10 },
      { id: 'custom-row', list_id: 'l1', label: 'Guilty Pleasure', color: '#ff00ff', position: 0, score_min: null, score_max: null },
    ];

    const result = reconcileDefaultScoreTiers('l1', existing);

    expect(result.restoredCount).toBe(6); // A, B, C, D, E, F restored
    expect(result.tiers).toHaveLength(8); // 7 score tiers + 1 custom row
    expect(result.tiers[0]).toMatchObject({
      id: 'keep-s',
      label: 'Peak',
      color: '#111111',
      position: 0,
    });
    expect(result.tiers[7]).toMatchObject({
      id: 'custom-row',
      label: 'Guilty Pleasure',
      position: 7,
    });
    expect(result.changed.some((t) => t.id === 'keep-s')).toBe(true);
    expect(result.changed.some((t) => t.id === 'custom-row')).toBe(true);
  });

  it('makes no changes when default score tiers are already intact and ordered', () => {
    const tiers = makeScoreTiers('l1');
    const result = reconcileDefaultScoreTiers('l1', tiers);
    expect(result.restoredCount).toBe(0);
    expect(result.changed).toEqual([]);
  });
});
