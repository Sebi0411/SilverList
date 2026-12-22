import type { TierItem, TierRow } from '../types';
import { shuffleArray } from './wheelUtils';

export interface CardMove {
  itemId: string;
  tierId: string | null;
}

/** Moves cards to the end of their new tiers, in the given order, and renumbers every card. */
export function moveItemsToTiers(
  items: readonly TierItem[],
  tiers: readonly TierRow[],
  moves: readonly CardMove[],
): TierItem[] {
  const tierIds = new Set(tiers.map((t) => t.id));
  const movedIds = new Set(moves.map((m) => m.itemId));
  const byId = new Map(items.map((i) => [i.id, i]));
  const groups = new Map<string | null, TierItem[]>();
  const add = (item: TierItem) => {
    const key = item.tier_id && tierIds.has(item.tier_id) ? item.tier_id : null;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  };

  for (const item of [...items].sort((a, b) => a.position - b.position)) {
    if (!movedIds.has(item.id)) add(item);
  }
  for (const { itemId, tierId } of moves) {
    const item = byId.get(itemId);
    if (item) add({ ...item, tier_id: tierId });
  }
  return [...groups.values()].flatMap((group) =>
    group.map((item, position) => ({ ...item, position })),
  );
}

/** Tier index for each rank, best first: few at both ends, most in the middle, always one on top. */
export function spreadOverTiers(count: number, tierCount: number): number[] {
  const result: number[] = [];
  const total = 2 ** (tierCount - 1);
  let share = 1;
  let sum = 0;
  for (let tier = 0; tier < tierCount; tier++) {
    sum += share;
    const end = tier === tierCount - 1 ? count : Math.min(count, Math.ceil((count * sum) / total));
    while (result.length < end) result.push(tier);
    share = (share * (tierCount - 1 - tier)) / (tier + 1);
  }
  return result;
}

// ---- This or That ----

export interface DuelCard {
  item: TierItem;
  rating: number;
  picks: number;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function duelTarget(count: number): number {
  return Math.min(Math.ceil(count * 2.5), (count * (count - 1)) / 2);
}

/** The card shown least often against the closest-rated card it has not met, or null when all have met. */
export function nextDuel(
  cards: readonly DuelCard[],
  met: ReadonlySet<string>,
): [DuelCard, DuelCard] | null {
  const byPicks = shuffleArray(cards).sort((a, b) => a.picks - b.picks);
  for (const card of byPicks) {
    let rival: DuelCard | null = null;
    for (const other of byPicks) {
      if (other === card || met.has(pairKey(card.item.id, other.item.id))) continue;
      if (
        !rival ||
        Math.abs(other.rating - card.rating) < Math.abs(rival.rating - card.rating)
      ) {
        rival = other;
      }
    }
    if (rival) return [card, rival];
  }
  return null;
}

/** Applies one pick with Elo ratings. `score` is 1 if the first card won, 0 if it lost, 0.5 for a tie. */
export function recordDuel(
  cards: readonly DuelCard[],
  met: ReadonlySet<string>,
  [a, b]: readonly [DuelCard, DuelCard],
  score: 0 | 0.5 | 1,
): { cards: DuelCard[]; met: Set<string> } {
  const expected = 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
  const change = 64 * (score - expected);
  return {
    cards: cards.map((c) => {
      if (c === a) return { ...c, rating: c.rating + change, picks: c.picks + 1 };
      if (c === b) return { ...c, rating: c.rating - change, picks: c.picks + 1 };
      return c;
    }),
    met: new Set(met).add(pairKey(a.item.id, b.item.id)),
  };
}

/** Cards that were in at least one duel, best first. */
export function duelRanking(cards: readonly DuelCard[]): TierItem[] {
  return cards
    .filter((c) => c.picks > 0)
    .sort((a, b) => b.rating - a.rating)
    .map((c) => c.item);
}

// ---- Hot take meter ----

export interface RatedCard {
  item: TierItem;
  /** Index of the tier the card is in, 0 is the top. */
  tier: number;
  /** AniList's average score, 0-100. */
  average: number;
}

export interface HotTake extends RatedCard {
  /** Tier the card would be in if AniList filled the same tiers with the same number of cards. */
  worldTier: number;
}

/** `heat` is 0 when the list agrees with AniList and 100 when it looks unrelated to it (or worse). */
export function hotTakes(cards: readonly RatedCard[]): { heat: number; worst: HotTake[] } {
  const slots = cards.map((c) => c.tier).sort((a, b) => a - b);
  // Equal averages keep this list's order, so a tie never counts as a hot take.
  const takes = [...cards]
    .sort((a, b) => b.average - a.average || a.tier - b.tier)
    .map((card, i) => ({ ...card, worldTier: slots[i] }));

  const gap = (t: HotTake) => Math.abs(t.tier - t.worldTier);
  let randomSum = 0;
  for (const a of slots) for (const b of slots) randomSum += Math.abs(a - b);
  const random = randomSum / (slots.length || 1);
  const sum = takes.reduce((n, t) => n + gap(t), 0);

  const mean = takes.reduce((n, t) => n + t.average, 0) / (takes.length || 1);
  return {
    heat: random > 0 ? Math.min(100, Math.round((100 * sum) / random)) : 0,
    worst: takes
      .filter((t) => gap(t) > 0)
      .sort((a, b) => gap(b) - gap(a) || Math.abs(b.average - mean) - Math.abs(a.average - mean))
      .slice(0, 3),
  };
}

export function heatTitle(heat: number): string {
  if (heat < 15) return 'Certified normie';
  if (heat < 35) return 'Law-abiding citizen of Edo';
  if (heat < 55) return 'Person of interest';
  if (heat < 80) return 'Menace of Kabukicho';
  return 'Wanted by the Shinsengumi';
}

// ---- Guess my tiers ----

/** 2 points for the right tier, 1 for a neighbour. */
export function guessPoints(guess: number, actual: number): number {
  return Math.max(0, 2 - Math.abs(guess - actual));
}

// ---- Guess the anime ----

export interface QuizRound {
  answer: TierItem;
  options: TierItem[];
}

/** Rounds with four different titles each. Empty when there are fewer than four usable cards. */
export function buildQuiz(items: readonly TierItem[], rounds: number): QuizRound[] {
  const byTitle = new Map(items.filter((i) => i.cover_url).map((i) => [i.title, i]));
  const usable = [...byTitle.values()];
  if (usable.length < 4) return [];
  return shuffleArray(usable)
    .slice(0, rounds)
    .map((answer) => ({
      answer,
      options: shuffleArray([
        answer,
        ...shuffleArray(usable.filter((i) => i !== answer)).slice(0, 3),
      ]),
    }));
}
