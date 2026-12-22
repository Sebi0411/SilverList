import { describe, expect, it } from 'vitest';
import { buildSharedWheelHash, parseSharedEntriesFromHash, shuffleArray } from '../wheelUtils';

function encodeWheelHash(payload: unknown): string {
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  return `#/wheel?items=${encodeURIComponent(encoded)}`;
}

describe('parseSharedEntriesFromHash', () => {
  it('returns null for non-wheel or empty hashes', () => {
    expect(parseSharedEntriesFromHash('')).toBeNull();
    expect(parseSharedEntriesFromHash('#/wheel')).toBeNull();
    expect(parseSharedEntriesFromHash('#/list/123?share=abc')).toBeNull();
    expect(parseSharedEntriesFromHash('#/wheel?items=not-valid-base64!!!')).toBeNull();
    expect(parseSharedEntriesFromHash(encodeWheelHash([]))).toBeNull();
  });

  it('parses valid entries including unicode labels, weights, and AniList metadata', () => {
    const hash = encodeWheelHash([
      { l: '銀魂 / Gintama', w: 3, a: 918, c: 'https://example.com/g.jpg' },
      { l: 'Odd Taxi' },
    ]);
    const parsed = parseSharedEntriesFromHash(hash);
    expect(parsed).toHaveLength(2);
    expect(parsed?.[0]).toMatchObject({
      label: '銀魂 / Gintama',
      weight: 3,
      anilist_id: 918,
      cover_url: 'https://example.com/g.jpg',
    });
    expect(parsed?.[1]).toMatchObject({
      label: 'Odd Taxi',
      weight: 1,
      anilist_id: undefined,
      cover_url: null,
    });
  });

  it('falls back to weight 1 for non-numeric weights and clamps out-of-range weights', () => {
    const hash = encodeWheelHash([
      { l: 'NaN weight', w: 'abc' },
      { l: 'Zero weight', w: 0 },
      { l: 'Huge weight', w: 99 },
      { l: 'Invalid AniList id', a: 'nope' },
    ]);
    const parsed = parseSharedEntriesFromHash(hash);
    expect(parsed?.map((e) => e.weight)).toEqual([1, 1, 5, 1]);
    expect(parsed?.[3].anilist_id).toBeUndefined();
  });

  it('filters blank entries and caps the list at 60 items', () => {
    const items = [
      { l: '' },
      { l: '   ' },
      ...Array.from({ length: 70 }, (_, i) => ({ l: `Show ${i}` })),
    ];
    const parsed = parseSharedEntriesFromHash(encodeWheelHash(items));
    expect(parsed).toHaveLength(60);
    expect(parsed?.[0].label).toBe('Show 0');
    expect(parsed?.[59].label).toBe('Show 59');
  });
});

describe('buildSharedWheelHash', () => {
  const entry = { id: 'x', label: '銀魂', color: '#000', weight: 2, anilist_id: 918 };
  const cover = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx918-abc.png';

  it('round-trips entries and leaves the common AniList cover prefix out of the link', () => {
    const other = 'https://example.com/g.jpg';
    const hash = buildSharedWheelHash([
      { ...entry, cover_url: cover },
      { ...entry, cover_url: other },
      { ...entry, cover_url: null },
    ]);
    expect(atob(decodeURIComponent(hash.split('items=')[1]))).not.toContain('s4.anilist.co');
    const parsed = parseSharedEntriesFromHash(hash);
    expect(parsed?.map((e) => e.cover_url)).toEqual([cover, other, null]);
    expect(parsed?.[0]).toMatchObject({ label: '銀魂', weight: 2, anilist_id: 918 });
  });

  it('still reads older links that carry the full cover URL', () => {
    const parsed = parseSharedEntriesFromHash(encodeWheelHash([{ l: 'Gintama', c: cover }]));
    expect(parsed?.[0].cover_url).toBe(cover);
  });
});

describe('shuffleArray', () => {
  it('preserves all elements without mutating the source array', () => {
    const source = [1, 2, 3, 4, 5, 6, 7, 8];
    const copy = [...source];
    const shuffled = shuffleArray(source);
    expect(source).toEqual(copy);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(source);
  });
});
