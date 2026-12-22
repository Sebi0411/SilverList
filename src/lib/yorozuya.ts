import type { TierItem, TierRow } from '../types';

export const YOROZUYA_WORD = 'gintama';
const YOROZUYA_KEY = 'silverlist_yorozuya_mode_v1';

export function readYorozuyaMode(): boolean {
  try {
    return localStorage.getItem(YOROZUYA_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveYorozuyaMode(on: boolean): void {
  try {
    localStorage.setItem(YOROZUYA_KEY, on ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

/** Lines for a questionable move, or none if the move is fine. */
function linesFor(item: TierItem, tier: number, tierCount: number, topCount: number): string[] {
  const top = tier === 0;
  const bottom = tierCount > 2 && tier >= tierCount - 2;
  if (/gintama/i.test(item.title)) {
    return top
      ? ['Gin: Finally, someone with taste. Lend me 300 yen.']
      : [
          'Gin: Below the top tier? I know where you live. I need somewhere to eat.',
          'Shinpachi: You put US down there?! In our own app?!',
        ];
  }
  if (item.watch_status === 'planning') {
    return [
      "Shinpachi: You haven't even watched it! You can't rank it off the poster!",
      'Gin: Judging by the cover. Bold. I do it with parfaits.',
    ];
  }
  if (top && item.watch_status === 'dropped') {
    return ['Shinpachi: You DROPPED it and it goes on top?! Pick a side!'];
  }
  if (bottom && item.user_score >= 8) {
    return [
      `Kagura: You gave it ${item.user_score}/10 and threw it in the trash, yes?`,
      `Shinpachi: ${item.user_score}/10 is a good score! Do you know how numbers work?!`,
    ];
  }
  if (top && item.user_score > 0 && item.user_score <= 5) {
    return [
      `Gin: ${item.user_score}/10 and top tier. That's not a ranking, that's a cry for help.`,
      'Kagura: Even Sadaharu has better taste, and he eats people.',
    ];
  }
  if (top && topCount > 10) {
    return [`Gin: ${topCount} shows in the top tier. When everything is special, nothing is.`];
  }
  return [];
}

/** What the Yorozuya have to say when exactly one card changed tier, or null for no comment. */
export function yorozuyaComment(
  before: readonly TierItem[],
  after: readonly TierItem[],
  tiers: readonly TierRow[],
): string | null {
  const tierBefore = new Map(before.map((i) => [i.id, i.tier_id]));
  const moved = after.filter((i) => tierBefore.has(i.id) && tierBefore.get(i.id) !== i.tier_id);
  if (moved.length !== 1) return null;
  const tier = tiers.findIndex((t) => t.id === moved[0].tier_id);
  if (tier < 0) return null;
  const topCount = after.filter((i) => i.tier_id === tiers[0].id).length;
  const lines = linesFor(moved[0], tier, tiers.length, topCount);
  return lines[Math.floor(Math.random() * lines.length)] ?? null;
}
