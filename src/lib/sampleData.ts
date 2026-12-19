import type { MalAnimeEntry, TierRow } from '../types';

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
    { list_id: listId, label: '10 — Masterpiece', color: '#f87171', position: 0, score_min: 10, score_max: 10 },
    { list_id: listId, label: '9 — Great', color: '#fb923c', position: 1, score_min: 9, score_max: 9 },
    { list_id: listId, label: '8 — Very Good', color: '#fbbf24', position: 2, score_min: 8, score_max: 8 },
    { list_id: listId, label: '7 — Good', color: '#4ade80', position: 3, score_min: 7, score_max: 7 },
    { list_id: listId, label: '6 — Fine', color: '#38bdf8', position: 4, score_min: 6, score_max: 6 },
    { list_id: listId, label: '5 — Average', color: '#818cf8', position: 5, score_min: 5, score_max: 5 },
    { list_id: listId, label: '1–4 — Below Avg', color: '#c084fc', position: 6, score_min: 1, score_max: 4 },
  ];
}

export const SAMPLE_ANIME_ENTRIES: MalAnimeEntry[] = [
  {
    mal_id: 52991,
    title: 'Sousou no Frieren',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1015/138006l.jpg',
    user_score: 10,
    watch_status: 'completed',
    episodes_watched: 28,
    total_episodes: 28,
  },
  {
    mal_id: 5114,
    title: 'Fullmetal Alchemist: Brotherhood',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1208/94745l.jpg',
    user_score: 10,
    watch_status: 'completed',
    episodes_watched: 64,
    total_episodes: 64,
  },
  {
    mal_id: 9253,
    title: 'Steins;Gate',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1935/127974l.jpg',
    user_score: 9,
    watch_status: 'completed',
    episodes_watched: 24,
    total_episodes: 24,
  },
  {
    mal_id: 11061,
    title: 'Hunter x Hunter (2011)',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1337/99013l.jpg',
    user_score: 9,
    watch_status: 'completed',
    episodes_watched: 148,
    total_episodes: 148,
  },
  {
    mal_id: 16498,
    title: 'Shingeki no Kyojin',
    cover_url: 'https://cdn.myanimelist.net/images/anime/10/47347l.jpg',
    user_score: 8,
    watch_status: 'completed',
    episodes_watched: 25,
    total_episodes: 25,
  },
  {
    mal_id: 32281,
    title: 'Kimi no Na wa.',
    cover_url: 'https://cdn.myanimelist.net/images/anime/5/87048l.jpg',
    user_score: 8,
    watch_status: 'completed',
    episodes_watched: 1,
    total_episodes: 1,
  },
  {
    mal_id: 1,
    title: 'Cowboy Bebop',
    cover_url: 'https://cdn.myanimelist.net/images/anime/4/19644l.jpg',
    user_score: 9,
    watch_status: 'completed',
    episodes_watched: 26,
    total_episodes: 26,
  },
  {
    mal_id: 40748,
    title: 'Jujutsu Kaisen',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1171/109222l.jpg',
    user_score: 7,
    watch_status: 'completed',
    episodes_watched: 24,
    total_episodes: 24,
  },
  {
    mal_id: 38000,
    title: 'Kimetsu no Yaiba',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1286/99889l.jpg',
    user_score: 7,
    watch_status: 'completed',
    episodes_watched: 26,
    total_episodes: 26,
  },
  {
    mal_id: 41467,
    title: 'Bleach: Sennen Kessen-hen',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1908/135431l.jpg',
    user_score: 8,
    watch_status: 'watching',
    episodes_watched: 10,
    total_episodes: 13,
  },
  {
    mal_id: 50265,
    title: 'Spy x Family',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1441/122795l.jpg',
    user_score: 7,
    watch_status: 'completed',
    episodes_watched: 12,
    total_episodes: 12,
  },
  {
    mal_id: 44511,
    title: 'Chainsaw Man',
    cover_url: 'https://cdn.myanimelist.net/images/anime/1806/126216l.jpg',
    user_score: 0,
    watch_status: 'plan_to_watch',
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
