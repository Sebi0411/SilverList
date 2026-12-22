import type { WheelEntry } from '../types';
import { generateLocalId } from './sampleData';

// Curated rich jewel-toned Edo dark-mode slice palette (high contrast with crisp light text).
// First 10 indices are preserved; additional shades maximize distinctness for larger wheels.
export const SLICE_PALETTE = [
  '#b91c1c', // Edo crimson
  '#1d4ed8', // Indigo sapphire
  '#0f766e', // Deep jade teal
  '#b45309', // Kintsugi ochre
  '#7e22ce', // Royal wisteria
  '#0369a1', // Haori cerulean
  '#be185d', // Plum blossom
  '#15803d', // Pine emerald
  '#4338ca', // Midnight iris
  '#c2410c', // Vermilion lantern
  '#0e7490', // Deep cyan lacquer
  '#a16207', // Antique bronze
  '#9333ea', // Amethyst ink
  '#047857', // Moss jade
  '#9f1239', // Dark sakura wine
  '#2563eb', // Cobalt wave
  '#6d28d9', // Violet dusk
  '#3f6212', // Matcha forest
  '#86198f', // Deep orchid
  '#9a3412', // Copper rust
  '#155e75', // Slate harbor
  '#4f46e5', // Twilight indigo
  '#881337', // Burgundy silk
  '#334155', // Steel slate
];

/** Returns a new shuffled copy using an unbiased Fisher–Yates shuffle. */
export function shuffleArray<T>(items: readonly T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export const MAX_SHARED_ENTRIES = 60;

const ANILIST_COVER_PREFIX = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/';

/** Builds the `#/wheel?items=<base64>` hash. AniList cover links lose their common prefix to keep it short. */
export function buildSharedWheelHash(entries: readonly WheelEntry[]): string {
  const compact = entries.slice(0, MAX_SHARED_ENTRIES).map((e) => ({
    l: e.label,
    ...(e.weight > 1 ? { w: e.weight } : {}),
    ...(e.anilist_id ? { a: e.anilist_id } : {}),
    ...(e.cover_url ? { c: e.cover_url.replace(ANILIST_COVER_PREFIX, '') } : {}),
  }));
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(compact))));
  return `#/wheel?items=${encodeURIComponent(encoded)}`;
}

/** Parses shared Wheel entries from a `#/wheel?items=<base64>` hash string. */
export function parseSharedEntriesFromHash(
  hash: string = typeof window !== 'undefined' ? window.location.hash : '',
): WheelEntry[] | null {
  try {
    const match = hash.match(/^#\/wheel\?(.*)$/);
    if (!match) return null;
    const params = new URLSearchParams(match[1]);
    const encoded = params.get('items');
    if (!encoded) return null;
    const decoded = decodeURIComponent(escape(atob(encoded)));
    const parsed = JSON.parse(decoded);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const entries = parsed
      .filter((item): item is { l: string; w?: unknown; a?: unknown; c?: unknown } =>
        Boolean(item && typeof item === 'object' && typeof item.l === 'string' && item.l.trim().length > 0),
      )
      .slice(0, MAX_SHARED_ENTRIES)
      .map((item, idx) => {
        const rawWeight = Number(item.w);
        const weight = Number.isFinite(rawWeight) ? Math.min(5, Math.max(1, rawWeight)) : 1;
        const rawAniListId = Number(item.a);
        const anilist_id =
          Number.isFinite(rawAniListId) && rawAniListId > 0 ? rawAniListId : undefined;
        return {
          id: generateLocalId(),
          label: item.l.slice(0, 120),
          color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
          weight,
          anilist_id,
          // Older links carry the full cover URL.
          cover_url:
            typeof item.c === 'string'
              ? /^[a-z]+:/i.test(item.c)
                ? item.c
                : ANILIST_COVER_PREFIX + item.c
              : null,
        };
      });
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}
