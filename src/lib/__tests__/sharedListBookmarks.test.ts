import { describe, expect, it } from 'vitest';
import {
  removeSharedBookmark,
  updateSharedBookmarkTitle,
  upsertSharedBookmark,
  type SharedListBookmark,
} from '../sharedListBookmarks';

const sample: SharedListBookmark = {
  listId: 'list-1',
  shareCode: 'abc123',
  title: 'Friends Ranking',
  mode: 'manual',
  savedAt: '2026-12-22T10:00:00.000Z',
};

describe('sharedListBookmarks', () => {
  it('upserts new entries at the front and replaces existing entries for the same listId', () => {
    const withOne = upsertSharedBookmark([], sample);
    expect(withOne).toHaveLength(1);

    const withTwo = upsertSharedBookmark(withOne, {
      listId: 'list-2',
      shareCode: 'def456',
      title: 'Score List',
      mode: 'anilist_score',
      savedAt: '2026-12-22T11:00:00.000Z',
    });
    expect(withTwo.map((b) => b.listId)).toEqual(['list-2', 'list-1']);

    const updated = upsertSharedBookmark(withTwo, {
      listId: 'list-1',
      shareCode: 'newcode',
      title: 'Renamed Friends',
      mode: 'manual',
      savedAt: '2026-12-22T12:00:00.000Z',
    });
    expect(updated).toHaveLength(2);
    expect(updated[0]).toMatchObject({
      listId: 'list-1',
      shareCode: 'newcode',
      title: 'Renamed Friends',
    });
  });

  it('caps saved bookmarks at 20', () => {
    let list: SharedListBookmark[] = [];
    for (let i = 0; i < 25; i++) {
      list = upsertSharedBookmark(list, {
        listId: `list-${i}`,
        shareCode: `code-${i}`,
        title: `List ${i}`,
        mode: 'manual',
        savedAt: `2026-12-22T10:${String(i).padStart(2, '0')}:00.000Z`,
      });
    }
    expect(list).toHaveLength(20);
    expect(list[0].listId).toBe('list-24');
  });

  it('updates cached title only when changed', () => {
    const list = [sample];
    expect(updateSharedBookmarkTitle(list, 'list-1', 'Friends Ranking')).toBe(list);
    expect(updateSharedBookmarkTitle(list, 'missing', 'Other')).toBe(list);

    const renamed = updateSharedBookmarkTitle(list, 'list-1', 'Peak Anime');
    expect(renamed[0].title).toBe('Peak Anime');
  });

  it('removes a bookmark by listId without touching others', () => {
    const list = upsertSharedBookmark([sample], {
      listId: 'list-2',
      shareCode: 'xyz',
      title: 'Second',
      mode: 'manual',
    });
    const after = removeSharedBookmark(list, 'list-1');
    expect(after).toHaveLength(1);
    expect(after[0].listId).toBe('list-2');
    expect(removeSharedBookmark(after, 'missing')).toBe(after);
  });
});
