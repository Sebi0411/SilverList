import { describe, expect, it } from 'vitest';
import { cardCoverUrl } from '../cardDisplay';

describe('cardCoverUrl', () => {
  const base = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover';

  it('swaps the large AniList cover for the smaller one and leaves other URLs alone', () => {
    expect(cardCoverUrl(`${base}/large/bx1-a.png`)).toBe(`${base}/medium/bx1-a.png`);
    expect(cardCoverUrl(`${base}/medium/bx1-a.png`)).toBe(`${base}/medium/bx1-a.png`);
    expect(cardCoverUrl('https://example.com/large/x.png')).toBe('https://example.com/large/x.png');
  });
});
