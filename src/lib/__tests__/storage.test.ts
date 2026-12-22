import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { TierItem } from '../../types';
import { fetchAllItems, skipCardsMovedByOthers } from '../storage';

const SERVER_MAX_ROWS = 1000;

/** Real Supabase client talking to a fake server that caps responses like the hosted one. */
function clientWithRows(total: number) {
  const rows = Array.from({ length: total }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    position: total - i,
  }));
  const requests: string[] = [];
  const supabase = createClient('http://localhost', 'key', {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url.search);
        const afterId = url.searchParams.get('id')?.replace('gt.', '') ?? '';
        const matching = rows.filter((r) => r.id > afterId);
        const page = matching.slice(0, SERVER_MAX_ROWS);
        return new Response(JSON.stringify(page), {
          status: page.length < matching.length ? 206 : 200,
          headers: { 'content-range': `0-${page.length - 1}/${matching.length}` },
        });
      },
    },
  });
  return { supabase, requests };
}

describe('fetchAllItems', () => {
  it('loads every card past the server row cap, once each and sorted by position', async () => {
    const { supabase, requests } = clientWithRows(2300);
    const items = await fetchAllItems(supabase, 'list');
    expect(new Set(items.map((i) => i.id)).size).toBe(2300);
    expect(items.map((i) => i.position)).toEqual(Array.from({ length: 2300 }, (_, i) => i + 1));
    expect(requests).toHaveLength(3);
  });

  it('needs only one request for lists that fit, including empty and exactly full ones', async () => {
    for (const total of [0, 5, SERVER_MAX_ROWS]) {
      const { supabase, requests } = clientWithRows(total);
      expect(await fetchAllItems(supabase, 'list')).toHaveLength(total);
      expect(requests).toHaveLength(1);
    }
  });
});

describe('skipCardsMovedByOthers', () => {
  it('keeps my moves and plain renumbering, but not cards a friend moved or removed', async () => {
    const card = (id: string, tier_id: string | null, position = 0) =>
      ({ id, list_id: 'list', tier_id, position }) as TierItem;
    const onServer = [card('mine', 'S'), card('friend', 'B'), card('same', 'S')];
    const supabase = createClient('http://localhost', 'key', {
      global: {
        fetch: async () =>
          new Response(JSON.stringify(onServer), { headers: { 'content-range': '0-2/3' } }),
      },
    });
    const before = [card('mine', 'S'), card('friend', 'S'), card('same', 'S'), card('gone', 'S')];
    const toSave = [card('mine', 'A'), card('friend', 'S', 1), card('same', 'S', 2), card('gone', 'S', 3)];

    const kept = await skipCardsMovedByOthers(supabase, before, toSave);
    expect(kept.map((i) => i.id)).toEqual(['mine', 'same']);
  });
});
