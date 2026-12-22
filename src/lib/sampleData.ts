import type { AniListAnimeEntry, TierRow } from '../types';

export const TIER_COLOR_PRESETS = [
  '#f87171', // red
  '#fb923c', // orange
  '#facc15', // yellow
  '#4ade80', // green
  '#38bdf8', // sky
  '#818cf8', // indigo
  '#c084fc', // purple
  '#f472b6', // pink
  '#94a3b8', // slate
];

export function createDefaultManualTiers(listId: string): Omit<TierRow, 'id'>[] {
  return [
    { list_id: listId, label: 'S', color: '#f87171', position: 0, score_min: null, score_max: null },
    { list_id: listId, label: 'A', color: '#fb923c', position: 1, score_min: null, score_max: null },
    { list_id: listId, label: 'B', color: '#facc15', position: 2, score_min: null, score_max: null },
    { list_id: listId, label: 'C', color: '#4ade80', position: 3, score_min: null, score_max: null },
    { list_id: listId, label: 'D', color: '#38bdf8', position: 4, score_min: null, score_max: null },
    { list_id: listId, label: 'F', color: '#94a3b8', position: 5, score_min: null, score_max: null },
  ];
}

export function createDefaultScoreTiers(listId: string): Omit<TierRow, 'id'>[] {
  return [
    { list_id: listId, label: 'S', color: '#f87171', position: 0, score_min: 10, score_max: 10 },
    { list_id: listId, label: 'A', color: '#fb923c', position: 1, score_min: 9, score_max: 9 },
    { list_id: listId, label: 'B', color: '#facc15', position: 2, score_min: 8, score_max: 8 },
    { list_id: listId, label: 'C', color: '#4ade80', position: 3, score_min: 7, score_max: 7 },
    { list_id: listId, label: 'D', color: '#38bdf8', position: 4, score_min: 6, score_max: 6 },
    { list_id: listId, label: 'E', color: '#818cf8', position: 5, score_min: 5, score_max: 5 },
    { list_id: listId, label: 'F', color: '#c084fc', position: 6, score_min: 1, score_max: 4 },
  ];
}

export const SAMPLE_ANIME_ENTRIES: AniListAnimeEntry[] = [
  {
    anilist_id: 154587,
    title: 'Frieren: Beyond Journey’s End',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-gHSraOSa0nBG.jpg',
    user_score: 10,
    watch_status: 'completed',
    episodes_watched: 28,
    total_episodes: 28,
  },
  {
    anilist_id: 5114,
    title: 'Fullmetal Alchemist: Brotherhood',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx5114-KJTQz9AIm6Wk.jpg',
    user_score: 10,
    watch_status: 'completed',
    episodes_watched: 64,
    total_episodes: 64,
  },
  {
    anilist_id: 9253,
    title: 'Steins;Gate',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx9253-7pdcVzQSkKxT.jpg',
    user_score: 9,
    watch_status: 'completed',
    episodes_watched: 24,
    total_episodes: 24,
  },
  {
    anilist_id: 11061,
    title: 'Hunter x Hunter (2011)',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx11061-sIpBprNRfzCe.png',
    user_score: 9,
    watch_status: 'completed',
    episodes_watched: 148,
    total_episodes: 148,
  },
  {
    anilist_id: 16498,
    title: 'Attack on Titan',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-73IhOXpJZiMF.jpg',
    user_score: 8,
    watch_status: 'completed',
    episodes_watched: 25,
    total_episodes: 25,
  },
  {
    anilist_id: 21519,
    title: 'Your Name.',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21519-SUo3ZQuCbYhJ.png',
    user_score: 8,
    watch_status: 'completed',
    episodes_watched: 1,
    total_episodes: 1,
  },
  {
    anilist_id: 1,
    title: 'Cowboy Bebop',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1-CXtrrkMpJ8Zq.png',
    user_score: 9,
    watch_status: 'completed',
    episodes_watched: 26,
    total_episodes: 26,
  },
  {
    anilist_id: 113415,
    title: 'JUJUTSU KAISEN',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-bbBWj4pEFseh.jpg',
    user_score: 7,
    watch_status: 'completed',
    episodes_watched: 24,
    total_episodes: 24,
  },
  {
    anilist_id: 101922,
    title: 'Demon Slayer: Kimetsu no Yaiba',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg',
    user_score: 7,
    watch_status: 'completed',
    episodes_watched: 26,
    total_episodes: 26,
  },
  {
    anilist_id: 116674,
    title: 'BLEACH: Thousand-Year Blood War',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx116674-p3zK4PUX2Aag.jpg',
    user_score: 8,
    watch_status: 'current',
    episodes_watched: 10,
    total_episodes: 13,
  },
  {
    anilist_id: 140960,
    title: 'SPY x FAMILY',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx140960-Kb6R5nYQfjmP.jpg',
    user_score: 7,
    watch_status: 'completed',
    episodes_watched: 12,
    total_episodes: 12,
  },
  {
    anilist_id: 127230,
    title: 'Chainsaw Man',
    cover_url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx127230-DdP4vAdssLoz.png',
    user_score: 0,
    watch_status: 'planning',
    episodes_watched: 0,
    total_episodes: 12,
  },
];

export function matchTierIdForScore(score: number, tiers: TierRow[]): string | null {
  if (!score || score <= 0) return null;
  for (const tier of tiers) {
    if (tier.score_min !== null && tier.score_max !== null) {
      if (score >= tier.score_min && score <= tier.score_max) {
        return tier.id;
      }
    }
  }
  return null;
}

/**
 * Ensures all default score tiers (S=10 .. F=1-4) exist in canonical order,
 * preserving custom labels/colors on surviving score tiers and keeping any custom
 * non-score tiers at the bottom. Returns the full next tier list plus only the
 * rows that need to be inserted or have their position updated.
 */
export function reconcileDefaultScoreTiers(
  listId: string,
  currentTiers: TierRow[],
): { tiers: TierRow[]; changed: TierRow[]; restoredCount: number } {
  const defaults = createDefaultScoreTiers(listId);
  const usedIds = new Set<string>();
  const nextTiers: TierRow[] = [];
  const changed: TierRow[] = [];
  let restoredCount = 0;

  defaults.forEach((def, idx) => {
    const existing = currentTiers.find(
      (t) => !usedIds.has(t.id) && t.score_min === def.score_min && t.score_max === def.score_max,
    );
    if (existing) {
      usedIds.add(existing.id);
      const updated = existing.position === idx ? existing : { ...existing, position: idx };
      nextTiers.push(updated);
      if (updated !== existing) changed.push(updated);
    } else {
      const created: TierRow = {
        ...def,
        id: generateLocalId(),
        position: idx,
      };
      nextTiers.push(created);
      changed.push(created);
      restoredCount += 1;
    }
  });

  currentTiers.forEach((t) => {
    if (usedIds.has(t.id)) return;
    const pos = nextTiers.length;
    const updated = t.position === pos ? t : { ...t, position: pos };
    nextTiers.push(updated);
    if (updated !== t) changed.push(updated);
  });

  return { tiers: nextTiers, changed, restoredCount };
}

export function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function generateShareCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
