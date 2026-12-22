import { describe, expect, it } from 'vitest';
import type { TierItem, TierRow } from '../../types';
import {
  buildQuiz,
  duelRanking,
  duelTarget,
  guessPoints,
  hotTakes,
  listleClues,
  listleSearch,
  moveItemsToTiers,
  nextDuel,
  recordDuel,
  spreadOverTiers,
  type DuelCard,
} from '../games';
import { parseHashRoute } from '../hashRoute';
import { yorozuyaComment } from '../yorozuya';

const tiers = ['S', 'A', 'B', 'C', 'D', 'F'].map(
  (label, position) => ({ id: label, label, position }) as TierRow,
);
const item = (id: string, over: Partial<TierItem> = {}) =>
  ({
    id,
    title: `Show ${id}`,
    tier_id: null,
    position: 0,
    user_score: 0,
    cover_url: 'x',
    watch_status: 'completed',
    ...over,
  }) as TierItem;

describe('moveItemsToTiers', () => {
  it('appends in order, renumbers, and keeps every other card', () => {
    const items = [
      item('a', { tier_id: 'S', position: 0 }),
      item('b', { tier_id: 'S', position: 1 }),
      item('c', { position: 0 }),
      item('d', { position: 1 }),
    ];
    const next = moveItemsToTiers(items, tiers, [
      { itemId: 'd', tierId: 'S' },
      { itemId: 'a', tierId: 'S' },
      { itemId: 'deleted-by-a-friend', tierId: 'S' },
    ]);
    const at = (tier: string | null) =>
      next.filter((i) => i.tier_id === tier).map((i) => `${i.id}${i.position}`);
    expect(at('S')).toEqual(['b0', 'd1', 'a2']);
    expect(at(null)).toEqual(['c0']);
  });
});

describe('spreadOverTiers', () => {
  it('gives every card a tier, in order, with one on top', () => {
    for (const tierCount of [1, 2, 6, 7, 60]) {
      for (const count of [1, 2, 10, 33, 240]) {
        const spread = spreadOverTiers(count, tierCount);
        expect(spread).toHaveLength(count);
        expect(spread[0]).toBe(0);
        expect([...spread].sort((a, b) => a - b)).toEqual(spread);
        expect(spread[count - 1]).toBeLessThan(tierCount);
      }
    }
    expect(spreadOverTiers(32, 6).filter((t) => t === 0)).toHaveLength(1);
  });
});

describe('This or That', () => {
  const play = (count: number) => {
    let cards: DuelCard[] = Array.from({ length: count }, (_, i) => ({
      item: item(String(i)),
      rating: 1000,
      picks: 0,
    }));
    let met = new Set<string>();
    for (let n = 0; n < duelTarget(count); n++) {
      const pair = nextDuel(cards, met);
      if (!pair) throw new Error('ran out of pairs too early');
      const better = Number(pair[0].item.id) < Number(pair[1].item.id);
      ({ cards, met } = recordDuel(cards, met, pair, better ? 1 : 0));
    }
    return { ranking: duelRanking(cards).map((i) => Number(i.id)), cards, met };
  };

  it('never repeats a pair and ends when everyone has met', () => {
    const { cards, met } = play(4);
    expect(met.size).toBe(6);
    expect(nextDuel(cards, met)).toBeNull();
  });

  it('puts cards close to the tier they deserve', () => {
    for (const count of [12, 40, 200]) {
      const spread = spreadOverTiers(count, 6);
      const { ranking } = play(count);
      expect(ranking).toHaveLength(count);
      const off = ranking.reduce((sum, id, rank) => sum + Math.abs(spread[rank] - spread[id]), 0);
      expect(off / count).toBeLessThan(0.7);
    }
  });
});

describe('hotTakes', () => {
  const card = (id: string, tier: number, average: number) => ({ item: item(id), tier, average });

  it('is 0 when the list agrees with AniList, ties included', () => {
    const { heat, worst } = hotTakes([card('a', 0, 90), card('b', 1, 80), card('c', 2, 80)]);
    expect(heat).toBe(0);
    expect(worst).toEqual([]);
  });

  it('finds the worst crimes of a list that is upside down', () => {
    const { heat, worst } = hotTakes([
      card('a', 5, 90),
      card('b', 2, 75),
      card('c', 2, 74),
      card('d', 0, 50),
    ]);
    expect(heat).toBe(100);
    expect(worst.map((t) => [t.item.id, t.tier, t.worldTier])).toEqual([
      ['d', 0, 5],
      ['a', 5, 0],
    ]);
  });

  it('handles one tier and no cards', () => {
    expect(hotTakes([card('a', 1, 90), card('b', 1, 10)]).heat).toBe(0);
    expect(hotTakes([]).heat).toBe(0);
  });
});

describe('guessing games', () => {
  it('scores tier guesses', () => {
    expect([guessPoints(2, 2), guessPoints(1, 2), guessPoints(5, 2)]).toEqual([2, 1, 0]);
  });

  it('builds rounds with four different titles, the answer among them', () => {
    const items = [...'abcdef'].map((id) => item(id));
    const twin = item('twin', { title: 'Show a' });
    const rounds = buildQuiz([...items, twin, item('no-cover', { cover_url: null })], 10);
    expect(rounds).toHaveLength(6);
    for (const { answer, options } of rounds) {
      expect(new Set(options.map((o) => o.title)).size).toBe(4);
      expect(options).toContain(answer);
    }
    expect(buildQuiz(items.slice(0, 3), 10)).toEqual([]);
  });

  it('reads the challenge link', () => {
    expect(parseHashRoute('#/list/abc?play=guess')).toMatchObject({ listId: 'abc', playGuess: true });
    expect(parseHashRoute('#/list/abc?share=x')).toMatchObject({ shareCode: 'x', playGuess: false });
  });
});

describe('Listle', () => {
  const stats = {
    average: 80,
    popularity: 400_000,
    year: 2010,
    studios: ['Sunrise'],
    episodes: 24,
    genres: [],
    romaji: null,
  };

  it('marks right, close and wrong facts and points at the answer', () => {
    const guess = {
      ...stats,
      average: 78,
      popularity: 900_000,
      year: 2010,
      studios: ['bones', 'Sunrise'],
      episodes: null,
    };
    expect(listleClues(guess, stats).map((c) => [c.value, c.match, c.arrow])).toEqual([
      ['78%', 'close', 'up'],
      ['900K', 'far', 'down'],
      ['2010', 'same', null],
      ['bones, Sunrise', 'same', null],
      ['?', 'far', null],
    ]);
  });

  it('finds titles in both languages, best match first, without earlier guesses', () => {
    const card = (title: string, romaji: string) => ({
      item: item(title, { title }),
      stats: { ...stats, romaji },
    });
    const titan = card('Attack on Titan', 'Shingeki no Kyojin');
    const cards = [card('Big Attack', 'x'), titan, card('Bleach', 'BLEACH')];
    const search = (q: string, guessed = [] as typeof cards) =>
      listleSearch(cards, q, guessed).map((c) => c.item.title);
    expect(search('attack')).toEqual(['Attack on Titan', 'Big Attack']);
    expect(search('shingeki')).toEqual(['Attack on Titan']);
    expect(search('attack', [titan])).toEqual(['Big Attack']);
    expect(search(' ')).toEqual([]);
  });
});

describe('yorozuyaComment', () => {
  const move = (over: Partial<TierItem>, to: string | null) => {
    const card = item('a', over);
    return yorozuyaComment([card], [{ ...card, tier_id: to }], tiers);
  };

  it('comments on crimes only', () => {
    expect(move({ user_score: 9 }, 'F')).toMatch(/9\/10/);
    expect(move({ title: 'Gintama' }, 'A')).not.toBeNull();
    expect(move({ watch_status: 'planning' }, 'B')).not.toBeNull();
    expect(move({ user_score: 9 }, 'S')).toBeNull();
    expect(move({ user_score: 9, tier_id: 'F' }, null)).toBeNull();
  });

  it('stays quiet when many cards move at once', () => {
    const before = [item('a', { user_score: 9 }), item('b', { user_score: 9 })];
    expect(yorozuyaComment(before, before.map((i) => ({ ...i, tier_id: 'F' })), tiers)).toBeNull();
  });
});
